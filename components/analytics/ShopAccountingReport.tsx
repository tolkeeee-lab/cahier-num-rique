'use client'

import React, { useState, useMemo, useEffect } from 'react'
import { 
  Package, 
  FileSpreadsheet, 
  Share2,
  Coins,
  ArrowDownRight,
  TrendingUp,
  Scale,
  FileText,
  Landmark
} from 'lucide-react'
import { getOfflineProducts, OfflineProduct } from '@/lib/offlineDb'
import { getItemPurchaseValue } from '@/components/stock/stockUtils'
import { exportSalesToCSV, exportSalesToPDF, generateWhatsAppPerformanceReport } from '@/lib/exportUtils'
import { reconcileDebts } from '@/hooks/useJournalData'

interface Sale {
  id: string
  date: string
  time: string
  client: string
  total: number
  paid: number
  debt: number
  status: string
  type: string
  pen_color: string
  notes: string
  category?: string
  articles?: Array<{ name: string; quantity: number; unit_price: number; category?: string }>
}

interface ShopAccountingReportProps {
  sales: Sale[]
  shopId: string
  shopName?: string
  shopActivity?: string
}

function formatPrice(amount: number): string {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(amount)) + ' F'
}

export function ShopAccountingReport({
  sales,
  shopId,
  shopName = 'Ma Boutique',
}: ShopAccountingReportProps) {
  const [period, setPeriod] = useState<'all' | 'month' | '7days' | 'today'>('all')
  const [products, setProducts] = useState<OfflineProduct[]>([])

  // Charger le catalogue et les niveaux de stock
  useEffect(() => {
    if (!shopId) return
    const local = getOfflineProducts(shopId)
    setProducts(local || [])

    fetch('/api/stock', {
      headers: { 'x-shop-id': shopId },
    })
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data?.products && data.products.length > 0) {
          setProducts(data.products)
        }
      })
      .catch(() => {})
  }, [shopId])

  // Filtrer les ventes selon la période
  const filteredSales = useMemo(() => {
    const valid = sales.filter(s => s.status !== 'crossed_out')
    if (period === 'all') return valid

    const now = new Date()
    const todayStr = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Africa/Porto-Novo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)

    if (period === 'today') {
      return valid.filter(s => s.date === todayStr)
    }

    if (period === '7days') {
      const sevenDaysAgo = new Date(now)
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)
      const cutoffStr = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Africa/Porto-Novo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(sevenDaysAgo)
      return valid.filter(s => s.date >= cutoffStr)
    }

    if (period === 'month') {
      const currentMonth = todayStr.slice(0, 7)
      return valid.filter(s => s.date && s.date.startsWith(currentMonth))
    }

    return valid
  }, [sales, period])

  // Calculs Comptables Complets
  const accounting = useMemo(() => {
    let totalSalesCa = 0           // CA Total (Ventes au comptant + Crédits accordés)
    let totalCashReceived = 0      // Argent réel encaissé en caisse
    let totalCustomerDebts = 0     // Dettes clients (crédits dehors)
    let totalStockPurchases = 0    // Achats de marchandises / Réapprovisionnement (Stylo Vert / Violet)
    let totalGeneralExpenses = 0   // Dépenses générales / Charges d'exploitation (Stylo Rouge hors règlement fournisseur)
    let totalSupplierPayments = 0  // Règlements fournisseurs (flux trésorerie, déjà comptés dans l'achat à crédit)

    const expenseCategoryMap: Record<string, number> = {}

    filteredSales.forEach(s => {
      // 0. Règlements Fournisseurs : remboursement d'une dette déjà enregistrée à l'achat (ne pas double-compter en charge)
      if (s.type === 'payment_supplier') {
        totalSupplierPayments += (s.paid || s.total || 0)
        return
      }

      // 0b. Ajustement manuel de caisse / fond d'ouverture : n'est pas du chiffre d'affaires
      if (s.type === 'cash_adjustment') {
        return
      }

      // 1. Dépenses d'exploitation (loyer, électricité, transport, etc.)
      if (s.pen_color === 'red' || s.type === 'cash_out') {
        const amt = s.total || s.paid || 0
        totalGeneralExpenses += amt
        const cat = s.category || 'Charges diverses'
        expenseCategoryMap[cat] = (expenseCategoryMap[cat] || 0) + amt
        return
      }

      // 2. Achats de Marchandises / Stock (Cash ou Crédit Grossiste)
      if (s.pen_color === 'green' || s.pen_color === 'purple' || s.type === 'purchase_cash' || s.type === 'purchase_credit' || s.type === 'stock_cash') {
        const amt = s.total || s.paid || s.debt || 0
        totalStockPurchases += amt
        expenseCategoryMap['Achats Marchandises'] = (expenseCategoryMap['Achats Marchandises'] || 0) + amt
        return
      }

      // 3. Encaissements de créances clients (Règlement dette)
      if (s.type === 'payment_client') {
        totalCashReceived += (s.paid || s.total || 0)
        return
      }

      // 4. Ventes Clients (Cash ou Crédit)
      if (s.type !== 'client_request') {
        totalSalesCa += (s.total || 0)
        totalCashReceived += (s.paid || 0)
        totalCustomerDebts += (s.debt || 0)
      }
    })

    // Coût réel des marchandises vendues (COGS) — uniquement sur les articles dont le prix d'achat est renseigné
    let costOfGoodsSold = 0
    let trackedSalesCa = 0
    filteredSales.forEach(s => {
      const isClientSale = ['cash_in', 'sale', 'sale_cash', 'sale_credit'].includes(s.type) || s.pen_color === 'blue' || s.pen_color === 'yellow'
      if (isClientSale && s.type !== 'client_request' && s.type !== 'payment_client' && s.type !== 'cash_adjustment') {
        s.articles?.forEach(art => {
          const prod = products.find(p => p.name.toLowerCase().trim() === art.name.toLowerCase().trim())
          const unitCost = prod?.unit_cost || 0
          if (unitCost > 0) {
            const qty = art.quantity || 1
            costOfGoodsSold += unitCost * qty
            trackedSalesCa += (art.unit_price || 0) * qty
          }
        })
      }
    })

    const untrackedSalesCa = Math.max(0, totalSalesCa - trackedSalesCa)

    // Bénéfice Net Réalisé = (Ventes avec prix d'achat connu - Coût d'achat exact) - Dépenses d'exploitation
    // Ne jamais compter à 100 % de bénéfice un article sans prix d'achat renseigné en stock
    const profitBaseCa = trackedSalesCa > 0 ? trackedSalesCa : totalSalesCa
    const realProfit = trackedSalesCa > 0
      ? Math.round(trackedSalesCa - costOfGoodsSold - totalGeneralExpenses)
      : Math.round(totalSalesCa - totalStockPurchases - totalGeneralExpenses)
    const profitMarginPercent = profitBaseCa > 0 ? Math.round((realProfit / profitBaseCa) * 100) : 0

    // ── Valorisation Actuelle du Stock en Magasin (au franc exact pour zéro écart comptable) ──
    let totalStockPurchaseValue = 0  // Valeur d'Achat du stock immobilisé
    let totalStockSalesValue = 0     // Valeur Marchande de Revente du stock
    let totalUnitsInStock = 0        // Nombre total d'unités physiques en magasin

    products.forEach(p => {
      const stockQty = Math.max(0, p.current_stock ?? p.initial_stock ?? 0)
      if (stockQty > 0 && stockQty < 999900 && !p.is_unlimited) {
        totalUnitsInStock += stockQty
        totalStockPurchaseValue += getItemPurchaseValue(p as any)
        totalStockSalesValue += stockQty * (p.unit_price || 0)
      }
    })

    const expectedStockProfit = Math.max(0, totalStockSalesValue - totalStockPurchaseValue)

    // Dettes clients totales non soldées (toute période confondue, réconciliées FIFO, hors dettes fournisseurs)
    const reconciledAll = reconcileDebts(sales as any)
    const allTimeUnpaidDebts = reconciledAll
      .filter(s =>
        s.status !== 'crossed_out' &&
        s.type !== 'purchase_credit' &&
        s.pen_color !== 'purple' &&
        s.type !== 'payment_client' &&
        s.type !== 'payment_supplier'
      )
      .reduce((sum, s) => sum + Math.max(0, Number(s.debt || 0)), 0)

    return {
      totalSalesCa,
      totalCashReceived,
      totalCustomerDebts,
      totalStockPurchases,
      totalGeneralExpenses,
      totalSupplierPayments,
      totalAllExpenses: totalStockPurchases + totalGeneralExpenses,
      costOfGoodsSold,
      trackedSalesCa,
      untrackedSalesCa,
      realProfit,
      profitMarginPercent,
      totalStockPurchaseValue,
      totalStockSalesValue,
      expectedStockProfit,
      totalUnitsInStock,
      allTimeUnpaidDebts,
      expenseCategoryBreakdown: Object.entries(expenseCategoryMap).map(([cat, amt]) => ({
        category: cat,
        amount: amt,
        percentage: (totalStockPurchases + totalGeneralExpenses) > 0 
          ? Math.round((amt / (totalStockPurchases + totalGeneralExpenses)) * 100) 
          : 0
      })).sort((a, b) => b.amount - a.amount),
    }
  }, [filteredSales, products, sales])

  // Partager le rapport WhatsApp
  const handleShareWhatsApp = () => {
    const periodLabel = period === 'all' ? 'À vie (Depuis création)' : period === 'month' ? 'Ce mois' : period === '7days' ? '7 derniers jours' : 'Aujourd\'hui'
    const url = generateWhatsAppPerformanceReport(filteredSales as any, periodLabel, shopName)
    if (typeof window !== 'undefined') {
      window.open(url, '_blank')
    }
  }

  return (
    <div className="space-y-4 font-sans text-stone-900 pb-8">
      {/* ── 1. Entête & Sélecteur de Période ── */}
      <div className="bg-white border border-amber-300/80 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-amber-950 flex items-center gap-2 font-mono">
              <Landmark className="w-5 h-5 text-amber-800" strokeWidth={1.75} />
              <span>Comptabilité & Bilan : {shopName}</span>
            </h2>
          </div>
          <p className="text-xs text-stone-500 font-mono mt-0.5">
            Pilotage financier certifié, chiffre d'affaires, dépenses et valorisation du stock
          </p>
        </div>

        {/* Boutons de Période */}
        <div className="flex items-center gap-1 bg-amber-100/80 p-1 rounded-xl border border-amber-300 font-mono text-xs w-full sm:w-auto flex-wrap sm:flex-nowrap">
          <button
            type="button"
            onClick={() => setPeriod('all')}
            className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              period === 'all' ? 'bg-amber-900 text-white shadow-xs' : 'text-amber-950 hover:bg-amber-200/70'
            }`}
          >
            Tout
          </button>
          <button
            type="button"
            onClick={() => setPeriod('month')}
            className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              period === 'month' ? 'bg-amber-900 text-white shadow-xs' : 'text-amber-950 hover:bg-amber-200/70'
            }`}
          >
            Ce Mois
          </button>
          <button
            type="button"
            onClick={() => setPeriod('7days')}
            className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              period === '7days' ? 'bg-amber-900 text-white shadow-xs' : 'text-amber-950 hover:bg-amber-200/70'
            }`}
          >
            7 Jours
          </button>
          <button
            type="button"
            onClick={() => setPeriod('today')}
            className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              period === 'today' ? 'bg-amber-900 text-white shadow-xs' : 'text-amber-950 hover:bg-amber-200/70'
            }`}
          >
            Aujourd&apos;hui
          </button>
        </div>
      </div>

      {/* ── 2. Les 4 Piliers Financiers Majeurs (Style Kraft Stabilo) ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* CA Total */}
        <div className="stabilo-sky border-[1.5px] border-[#221d17] shadow-[0_2px_0_rgba(34,29,23,0.14)] rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[#1f1a15] font-mono text-xs font-bold">
            <span>Chiffre d&apos;affaires</span>
            <span className="p-1.5 bg-[#1f1a15] text-[#8ec5f8] rounded-md">
              <Coins className="w-4 h-4" />
            </span>
          </div>
          <div className="font-editorial text-2xl sm:text-3xl font-bold text-[#1f1a15] tabular-nums">
            {formatPrice(accounting.totalSalesCa)}
          </div>
          <div className="text-[11px] text-[#1f1a15]/80 font-mono flex items-center justify-between pt-1 border-t border-[#221d17]/20">
            <span>Encaissé réel :</span>
            <span className="font-bold tabular-nums">{formatPrice(accounting.totalCashReceived)}</span>
          </div>
        </div>

        {/* Dépenses Totales */}
        <div className="stabilo-pink border-[1.5px] border-[#221d17] shadow-[0_2px_0_rgba(34,29,23,0.14)] rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[#1f1a15] font-mono text-xs font-bold">
            <span>Dépenses &amp; achats</span>
            <span className="p-1.5 bg-[#1f1a15] text-[#f6a6c1] rounded-md">
              <ArrowDownRight className="w-4 h-4" />
            </span>
          </div>
          <div className="font-editorial text-2xl sm:text-3xl font-bold text-[#1f1a15] tabular-nums">
            {formatPrice(accounting.totalAllExpenses)}
          </div>
          <div className="text-[11px] text-[#1f1a15]/80 font-mono flex items-center justify-between pt-1 border-t border-[#221d17]/20">
            <span>Achats stock : {formatPrice(accounting.totalStockPurchases)}</span>
          </div>
        </div>

        {/* Bénéfice Net Réalisé (Chiffre phare encre noire + accent jaune Kraft) */}
        <div className={`rounded-xl p-4 space-y-1.5 border-[1.5px] border-[#221d17] shadow-[0_2px_0_rgba(34,29,23,0.18)] ${
          accounting.realProfit >= 0
            ? 'bg-[#1f1a15] text-white'
            : 'bg-rose-950 text-white'
        }`}>
          <div className={`flex items-center justify-between font-mono text-xs font-bold ${
            accounting.realProfit >= 0 ? 'text-[#f5e272]' : 'text-rose-200'
          }`}>
            <span>Bénéfice net réel</span>
            <span className={`p-1.5 rounded-md ${
              accounting.realProfit >= 0 ? 'bg-[#f5e272] text-[#1f1a15]' : 'bg-white/15 text-rose-200'
            }`}>
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="font-editorial text-2xl sm:text-3xl font-bold text-white tabular-nums">
            {accounting.realProfit >= 0 ? `+${formatPrice(accounting.realProfit)}` : formatPrice(accounting.realProfit)}
          </div>
          <div className={`text-[11px] font-mono flex items-center justify-between pt-1 border-t ${
            accounting.realProfit >= 0 ? 'text-stone-300 border-white/15' : 'text-rose-200 border-white/15'
          }`}>
            <span>Marge nette :</span>
            <span className="font-bold tabular-nums text-[#92e6c0]">{accounting.profitMarginPercent}%</span>
          </div>
          {accounting.trackedSalesCa > 0 && accounting.untrackedSalesCa > 0 && (
            <div className="text-[10px] font-mono text-stone-400">
              Hors {formatPrice(accounting.untrackedSalesCa)} sans prix d&apos;achat
            </div>
          )}
        </div>

        {/* Valeur du Stock en Magasin */}
        <div className="stabilo-peach border-[1.5px] border-[#221d17] shadow-[0_2px_0_rgba(34,29,23,0.14)] rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[#1f1a15] font-mono text-xs font-bold">
            <span>Valeur stock en rayon</span>
            <span className="p-1.5 bg-[#1f1a15] text-[#f9b17a] rounded-md">
              <Package className="w-4 h-4" />
            </span>
          </div>
          <div className="font-editorial text-2xl sm:text-3xl font-bold text-[#1f1a15] tabular-nums">
            {formatPrice(accounting.totalStockPurchaseValue)}
          </div>
          <div className="text-[11px] text-[#1f1a15]/80 font-mono flex items-center justify-between pt-1 border-t border-[#221d17]/20">
            <span>Revente potentielle :</span>
            <span className="font-bold tabular-nums">{formatPrice(accounting.totalStockSalesValue)}</span>
          </div>
        </div>
      </div>

      {/* ── 3. Section Valorisation Complète du Stock ── */}
      <div className="bg-white border border-amber-300/80 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between border-b border-amber-200 pb-2.5">
          <div className="flex items-center gap-2 text-amber-950 font-semibold font-mono text-sm">
            <Package className="w-4 h-4 text-amber-800" />
            <span>Inventaire & Valorisation Détaillée du Stock :</span>
          </div>
          <span className="text-xs text-amber-900 font-mono font-bold bg-amber-100 px-2.5 py-1 rounded-xl border border-amber-300">
            {products.length} références ({accounting.totalUnitsInStock} unités au total)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono">
          <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl space-y-1">
            <span className="text-[11px] text-amber-800 font-bold">Valeur d'Achat Immobilisée :</span>
            <div className="text-lg font-semibold text-amber-950 tabular-nums">{formatPrice(accounting.totalStockPurchaseValue)}</div>
            <p className="text-[10px] text-gray-500">Ce que ces marchandises ont coûté chez le fournisseur</p>
          </div>

          <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl space-y-1">
            <span className="text-[11px] text-blue-800 font-bold">Valeur Marchande (Revente) :</span>
            <div className="text-lg font-semibold text-blue-950 tabular-nums">{formatPrice(accounting.totalStockSalesValue)}</div>
            <p className="text-[10px] text-gray-500">Chiffre d'affaires attendu une fois tout le stock vendu</p>
          </div>

          <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-1">
            <span className="text-[11px] text-emerald-800 font-bold">Bénéfice Futur en Magasin :</span>
            <div className="text-lg font-semibold text-emerald-900 tabular-nums">+{formatPrice(accounting.expectedStockProfit)}</div>
            <p className="text-[10px] text-gray-500">Gain net prévisionnel enfermé dans les rayons</p>
          </div>
        </div>
      </div>

      {/* ── 4. Ventilation des Dépenses & Dettes Dehors ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 font-mono">
        {/* Dépenses par poste */}
        <div className="bg-white border border-amber-300/80 rounded-2xl p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-amber-200 pb-2">
            <h3 className="text-xs font-semibold text-amber-950 uppercase flex items-center gap-1.5">
              <ArrowDownRight className="w-4 h-4 text-rose-700" />
              <span>Où est parti l'argent (Dépenses) :</span>
            </h3>
            <span className="text-xs font-bold text-rose-800 tabular-nums">{formatPrice(accounting.totalAllExpenses)}</span>
          </div>

          {accounting.expenseCategoryBreakdown.length > 0 ? (
            <div className="space-y-2">
              {accounting.expenseCategoryBreakdown.map((item, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="flex justify-between text-xs font-bold text-stone-800">
                    <span>{item.category}</span>
                    <span className="text-rose-800 tabular-nums">{formatPrice(item.amount)} ({item.percentage}%)</span>
                  </div>
                  <div className="w-full bg-stone-100 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-rose-600 h-full rounded-full transition-[width] duration-300"
                      style={{ width: `${Math.min(100, item.percentage)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-4 text-center text-xs text-gray-400 italic">
              Aucune dépense enregistrée sur cette période.
            </div>
          )}
        </div>

        {/* Trésorerie & Dettes Clients */}
        <div className="bg-white border border-amber-300/80 rounded-2xl p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-amber-200 pb-2">
            <h3 className="text-xs font-semibold text-amber-950 uppercase flex items-center gap-1.5">
              <Scale className="w-4 h-4 text-amber-800" />
              <span>Trésorerie & Crédits Clients :</span>
            </h3>
          </div>

          <div className="space-y-2.5">
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-emerald-950">Cash Réel Encaissé en Caisse :</span>
                <p className="text-[10px] text-emerald-800">Paiements reçus sur la période</p>
              </div>
              <span className="text-base font-semibold text-emerald-900 tabular-nums">{formatPrice(accounting.totalCashReceived)}</span>
            </div>

            {accounting.totalSupplierPayments > 0 && (
              <div className="p-2.5 bg-violet-50 border border-violet-200 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-violet-950">Règlements fournisseurs versés :</span>
                  <p className="text-[10px] text-violet-800">Sortis du tiroir pour solder nos dettes</p>
                </div>
                <span className="text-base font-semibold text-violet-900 tabular-nums">-{formatPrice(accounting.totalSupplierPayments)}</span>
              </div>
            )}

            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-amber-950">Crédits Accordés sur la période :</span>
                <p className="text-[10px] text-amber-800">Ventes non payées de la période</p>
              </div>
              <span className="text-base font-semibold text-amber-900 tabular-nums">{formatPrice(accounting.totalCustomerDebts)}</span>
            </div>

            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-rose-950">Total Dettes Dehors (À vie) :</span>
                <p className="text-[10px] text-rose-800">Argent à recouvrer auprès des clients</p>
              </div>
              <span className="text-base font-semibold text-rose-900 tabular-nums">{formatPrice(accounting.allTimeUnpaidDebts)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── 5. Actions d'Exportation & Partage ── */}
      <div className="bg-amber-100/60 border border-amber-300 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
        <span className="text-amber-950 font-bold flex items-center gap-1.5">
          <FileText className="w-4 h-4 text-amber-900" />
          <span>Rapports Comptables & Partage :</span>
        </span>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportSalesToCSV(filteredSales as any, `Bilan_${shopName}_${period}`)}
            className="px-3 py-2 bg-white hover:bg-amber-50 border border-amber-300 text-amber-950 rounded-xl font-bold transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-[0.97]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            <span>Excel / CSV</span>
          </button>

          <button
            type="button"
            onClick={() => exportSalesToPDF(filteredSales as any, `Bilan_${shopName}_${period}`, shopName)}
            className="px-3 py-2 bg-white hover:bg-amber-50 border border-amber-300 text-amber-950 rounded-xl font-bold transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-[0.97]"
          >
            <FileText className="w-3.5 h-3.5 text-rose-700" />
            <span>PDF</span>
          </button>

          <button
            type="button"
            onClick={handleShareWhatsApp}
            className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-semibold transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-[0.97]"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Rapport WhatsApp</span>
          </button>
        </div>
      </div>
    </div>
  )
}
