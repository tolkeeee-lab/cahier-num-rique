'use client'

import React, { useEffect, useRef, useMemo } from 'react'
import { formatPrice } from '@/lib/penUtils'
import { getOfflineProducts } from '@/lib/offlineDb'
import { AlertTriangle, Printer, Trash2, PlusCircle, Calculator, X, Edit3, MoreVertical, Share2, Coins, Lightbulb, Calendar, TrendingUp, ArrowDownRight, Package, Clock, CreditCard, Ruler } from 'lucide-react'

// ─── Types ─────────────────────────────────────────────────────────────────

interface SaleItem {
  id: string
  date: string
  time: string
  client: string
  articles: Array<{
    name: string
    quantity: number
    unit_price: number
  }>
  total: number
  paid: number
  debt: number
  status: 'paid' | 'debt' | 'crossed_out'
  type: string
  pen_color: string
  notes: string
  category?: string
}

interface NotebookPageProps {
  sales: SaleItem[]
  onCrossOutSale: (saleId: string) => void
  onPrintReceipt?: (sale: SaleItem) => void
  onShareWhatsAppReceipt?: (sale: SaleItem) => void
  onAddArticleToSale?: (saleId: string, clientName: string) => void
  onEditSale?: (sale: SaleItem) => void
  searchQuery?: string
  currentDateStr: string
  activeFilter?: string
  shopId?: string
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function formatLongDateFr(dateStr?: string): string {
  if (!dateStr) {
    const now = new Date()
    const formatted = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now)
    return formatted.charAt(0).toUpperCase() + formatted.slice(1)
  }
  try {
    const parts = dateStr.split('-').map(Number)
    if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
      const dateObj = new Date(parts[0], parts[1] - 1, parts[2])
      const formatted = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(dateObj)
      return formatted.charAt(0).toUpperCase() + formatted.slice(1)
    }
    const dateObj = new Date(dateStr)
    if (!isNaN(dateObj.getTime())) {
      const formatted = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(dateObj)
      return formatted.charAt(0).toUpperCase() + formatted.slice(1)
    }
    return dateStr
  } catch {
    return dateStr
  }
}

function getPenInkClass(penId: string) {
  switch (penId) {
    case 'red':    return 'ink-red'
    case 'green':  return 'ink-green'
    case 'purple': return 'ink-purple'
    case 'yellow': return 'ink-yellow'
    default:       return 'ink-blue'
  }
}

function getBadgeClass(penId: string, type?: string, notes?: string) {
  if (type === 'client_request') return 'bg-amber-100/95 text-amber-950 border-amber-300 shadow-2xs font-semibold'
  if (type === 'kitchen_prep') return 'bg-amber-100/95 text-amber-950 border-amber-300'
  if (type === 'cash_adjustment') {
    const isOut = (notes || '').toLowerCase().includes('retrait') || penId === 'red'
    return isOut
      ? 'bg-rose-100/90 text-rose-800 border-rose-300'
      : 'bg-teal-100/90 text-teal-800 border-teal-300'
  }
  switch (penId) {
    case 'red':    return 'bg-rose-100/90 text-rose-800 border-rose-300'
    case 'green':  return 'bg-emerald-100/90 text-emerald-800 border-emerald-300'
    case 'purple': return 'bg-fuchsia-100/90 text-fuchsia-800 border-fuchsia-300'
    case 'yellow': return 'bg-amber-100/90 text-amber-800 border-amber-300'
    default:       return 'bg-blue-100/90 text-blue-800 border-blue-300'
  }
}

function getPenLabel(penId: string, type?: string, notes?: string) {
  if (type === 'client_request') return 'DEMANDE'
  if (type === 'kitchen_prep') return 'SORTIE CUISINE'
  if (type === 'cash_adjustment') {
    const isOut = (notes || '').toLowerCase().includes('retrait') || penId === 'red'
    return isOut ? 'RETRAIT CAISSE' : 'APPORT CAISSE'
  }
  if (type === 'payment_client') return 'RÈGLEMENT REÇU'
  if (type === 'payment_supplier') return 'RÈGLEMENT PAYÉ'
  switch (penId) {
    case 'red':    return 'DÉPENSE'
    case 'green':  return 'ACHAT STOCK'
    case 'purple': return 'ACHAT CRÉDIT'
    case 'yellow': return 'VENTE CRÉDIT'
    default:       return 'VENTE CASH'
  }
}

// ─── Composant ─────────────────────────────────────────────────────────────

export const NotebookPage: React.FC<NotebookPageProps> = ({
  sales,
  onCrossOutSale,
  onPrintReceipt,
  onShareWhatsAppReceipt,
  onAddArticleToSale,
  onEditSale,
  searchQuery = '',
  currentDateStr,
  activeFilter = 'all',
  shopId = '',
}) => {
  const listRef = useRef<HTMLDivElement>(null)
  const [activeChangeSaleId, setActiveChangeSaleId] = React.useState<string | null>(null)
  const [changeReceivedMap, setChangeReceivedMap] = React.useState<Record<string, string>>({})
  const [activeActionMenuSaleId, setActiveActionMenuSaleId] = React.useState<string | null>(null)

  const productCostMap = useMemo(() => {
    const map = new Map<string, number>()
    if (!shopId || typeof window === 'undefined') return map
    try {
      const products = getOfflineProducts(shopId)
      for (const p of products) {
        const key = (p.name || '').toLowerCase().trim()
        if (key && Number(p.unit_cost) > 0) {
          map.set(key, Number(p.unit_cost))
        }
      }
    } catch {}
    return map
  }, [shopId, sales.length])

  useEffect(() => {
    if (listRef.current && sales.length > 0) {
      const el = listRef.current
      setTimeout(() => {
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
      }, 80)
    }
  }, [sales.length])

  // Filtrage combiné (Recherche + Filtre par catégorie de stylo)
  const filteredSales = useMemo(() => {
    return sales.filter((s) => {
      // Filtre par catégorie de stylo cliqué
      if (activeFilter === 'blue' && !(s.pen_color === 'blue' || s.type === 'cash_in' || s.type === 'sale' || s.type === 'sale_cash' || s.type === 'payment_client')) return false
      if (activeFilter === 'red' && !(s.pen_color === 'red' || s.type === 'cash_out' || s.type === 'payment_supplier' || s.type === 'stock_damage')) return false
      if (activeFilter === 'green' && !(s.pen_color === 'green' || s.type === 'purchase_cash' || s.type === 'stock_cash')) return false
      if (activeFilter === 'purple' && !(s.pen_color === 'purple' || s.type === 'purchase_credit' || s.type === 'stock_credit')) return false
      if (activeFilter === 'yellow' && !(s.pen_color === 'yellow' || s.type === 'sale_credit')) return false

      if (!searchQuery.trim()) return true
      const q = searchQuery.toLowerCase()
      return (
        s.client.toLowerCase().includes(q) ||
        (s.notes || '').toLowerCase().includes(q) ||
        (s.articles || []).some((a) => (a.name || '').toLowerCase().includes(q))
      )
    })
  }, [sales, searchQuery, activeFilter])

  const salesByDate = useMemo(() => {
    const map = new Map<string, SaleItem[]>()
    const seenIds = new Set<string>()
    for (const sale of filteredSales) {
      if (sale.id) {
        if (seenIds.has(sale.id)) continue
        seenIds.add(sale.id)
      }
      const d = sale.date || currentDateStr || 'Aujourd\'hui'
      if (!map.has(d)) {
        map.set(d, [])
      }
      map.get(d)!.push(sale)
    }
    if (map.size === 0) {
      map.set(currentDateStr || new Date().toISOString().slice(0, 10), [])
    }
    return Array.from(map.entries())
  }, [filteredSales, currentDateStr])

  return (
    <div className="lined-paper relative pl-5 sm:pl-9 pr-1.5 sm:pr-3.5 py-1 sm:py-2 flex-1 min-h-0 flex flex-col rounded-xl sm:rounded-2xl border border-amber-300/40 shadow-xs overflow-hidden bg-[#faf5e8]">
      <div className="relative z-10 flex flex-col h-full space-y-1 sm:space-y-1.5">

        {/* Liste des écritures avec Bannière Dynamique de Catégorie sur chaque journée */}
        <div
          ref={listRef}
          className="flex-1 min-h-0 overflow-y-auto space-y-2 sm:space-y-3 lined-text-container pr-1 scrollbar-none pb-2"
        >
          {salesByDate.map(([dateKey, dateSales]) => {
            const allDaySales = sales.filter(s => s.date === dateKey && s.status !== 'crossed_out')
            const allDayOperations = allDaySales.filter(s => s.type !== 'client_request')

            const isAdjOut = (s: SaleItem) =>
              s.type === 'cash_adjustment' &&
              ((s.notes || '').toLowerCase().includes('retrait') || s.pen_color === 'red')
            const isAdjIn = (s: SaleItem) => s.type === 'cash_adjustment' && !isAdjOut(s)

            const salesTotal = allDaySales
              .filter(s => s.type !== 'client_request' && s.type !== 'payment_client' && s.type !== 'cash_adjustment' && (s.pen_color === 'blue' || s.type === 'cash_in' || s.type === 'sale_credit' || s.type === 'sale'))
              .reduce((sum, s) => sum + (s.total || 0), 0)

            const cashAdjustmentsIn = allDaySales
              .filter(isAdjIn)
              .reduce((sum, s) => sum + (s.paid || s.total || 0), 0)

            const expensesTotal = allDaySales
              .filter(s => s.pen_color === 'red' || s.type === 'cash_out' || isAdjOut(s))
              .reduce((sum, s) => sum + (s.total || 0), 0)

            const stockCashTotal = allDaySales
              .filter(s => s.pen_color === 'green' || s.type === 'stock_cash' || s.type === 'purchase_cash')
              .reduce((sum, s) => sum + (s.total || 0), 0)

            const purpleCreditTotal = allDaySales
              .filter(s => s.pen_color === 'purple' || s.type === 'stock_credit' || s.type === 'purchase_credit')
              .reduce((sum, s) => sum + Math.max(0, Number(s.debt ?? 0)), 0)

            const yellowCreditTotal = allDaySales
              .filter(s => s.pen_color === 'yellow' || s.type === 'sale_credit')
              .reduce((sum, s) => sum + Math.max(0, Number(s.debt ?? 0)), 0)

            const salesCashTotal = allDaySales
              .filter(s => s.type !== 'cash_adjustment' && (s.pen_color === 'blue' || s.type === 'cash_in' || s.type === 'sale' || s.type === 'sale_cash' || s.type === 'payment_client'))
              .reduce((sum, s) => sum + (s.total || 0), 0)

            const dayNet = salesCashTotal + cashAdjustmentsIn - expensesTotal - stockCashTotal

            // Estimation du bénéfice net du jour (prix de vente - coût d'achat des articles connus en stock)
            let matchedRevenue = 0
            let matchedCost = 0
            for (const s of allDaySales) {
              const isSale =
                s.type !== 'client_request' &&
                s.type !== 'payment_client' &&
                s.type !== 'cash_adjustment' &&
                (s.pen_color === 'blue' || s.pen_color === 'yellow' || s.type === 'cash_in' || s.type === 'sale_credit' || s.type === 'sale')
              if (!isSale || !Array.isArray(s.articles)) continue
              for (const art of s.articles) {
                const key = (art?.name || '').toLowerCase().trim()
                const cost = key ? productCostMap.get(key) : undefined
                if (cost && cost > 0) {
                  const qty = Number(art.quantity) || 1
                  matchedRevenue += qty * (Number(art.unit_price) || 0)
                  matchedCost += qty * cost
                }
              }
            }
            const estimatedProfit = matchedRevenue - matchedCost
            const profitMarginPct = matchedRevenue > 0 ? Math.round((estimatedProfit / matchedRevenue) * 100) : 0

            return (
              <div key={dateKey} className="space-y-1.5">
                {/* ── BANNIÈRE DYNAMIQUE DE CATÉGORIE DU CAHIER ── */}
                {activeFilter === 'blue' ? (
                  <div className="flex items-center justify-between gap-2 py-1 px-2 border border-blue-300 font-mono text-xs text-blue-950 font-bold bg-blue-50/90 rounded-xl shadow-2xs">
                    <div className="flex items-center gap-1.5 font-handwritten text-xs sm:text-sm text-blue-900 font-bold">
                      <Calendar className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>{formatLongDateFr(dateKey)}</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full font-semibold text-xs bg-blue-600 text-white shadow-xs font-mono tabular-nums flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5" />
                      <span>Ventes (CA) : +{formatPrice(salesTotal)}</span>
                    </span>
                  </div>
                ) : activeFilter === 'red' ? (
                  <div className="flex items-center justify-between gap-2 py-1 px-2 border border-rose-300 font-mono text-xs text-rose-950 font-bold bg-rose-50/90 rounded-xl shadow-2xs">
                    <div className="flex items-center gap-1.5 font-handwritten text-xs sm:text-sm text-rose-900 font-bold">
                      <Calendar className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>{formatLongDateFr(dateKey)}</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full font-semibold text-xs bg-rose-600 text-white shadow-xs font-mono tabular-nums flex items-center gap-1.5">
                      <ArrowDownRight className="w-3.5 h-3.5" />
                      <span>Dépenses : -{formatPrice(expensesTotal)}</span>
                    </span>
                  </div>
                ) : activeFilter === 'green' ? (
                  <div className="flex items-center justify-between gap-2 py-1 px-2 border border-emerald-300 font-mono text-xs text-emerald-950 font-bold bg-emerald-50/90 rounded-xl shadow-2xs">
                    <div className="flex items-center gap-1.5 font-handwritten text-xs sm:text-sm text-emerald-900 font-bold">
                      <Calendar className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>{formatLongDateFr(dateKey)}</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full font-semibold text-xs bg-emerald-600 text-white shadow-xs font-mono tabular-nums flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5" />
                      <span>Achats Stock : -{formatPrice(stockCashTotal)}</span>
                    </span>
                  </div>
                ) : activeFilter === 'purple' ? (
                  <div className="flex items-center justify-between gap-2 py-1 px-2 border border-fuchsia-300 font-mono text-xs text-fuchsia-950 font-bold bg-fuchsia-50/90 rounded-xl shadow-2xs">
                    <div className="flex items-center gap-1.5 font-handwritten text-xs sm:text-sm text-fuchsia-900 font-bold">
                      <Calendar className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>{formatLongDateFr(dateKey)}</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full font-semibold text-xs bg-fuchsia-600 text-white shadow-xs font-mono tabular-nums flex items-center gap-1.5">
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>Dettes Fournisseurs : -{formatPrice(purpleCreditTotal)}</span>
                    </span>
                  </div>
                ) : activeFilter === 'yellow' ? (
                  <div className="flex items-center justify-between gap-2 py-1 px-2 border border-amber-300 font-mono text-xs text-amber-950 font-bold bg-amber-50/90 rounded-xl shadow-2xs">
                    <div className="flex items-center gap-1.5 font-handwritten text-xs sm:text-sm text-amber-900 font-bold">
                      <Calendar className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>{formatLongDateFr(dateKey)}</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full font-semibold text-xs bg-amber-600 text-white shadow-xs font-mono tabular-nums flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Crédits Clients : +{formatPrice(yellowCreditTotal)}</span>
                    </span>
                  </div>
                ) : activeFilter === 'total' ? null : (
                  /* ── BANNIÈRE TOUS ── */
                  <div className="flex items-center justify-between gap-2 py-1 px-2 border-b border-dashed border-amber-300/80 font-handwritten text-xs sm:text-sm text-amber-900 select-none font-bold bg-amber-50/60 rounded-xl">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 flex-shrink-0" />
                      <span className="font-semibold text-amber-950">{formatLongDateFr(dateKey)}</span>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono text-[10px] sm:text-xs">
                      <span className="px-2 py-0.5 rounded-full font-semibold bg-blue-50 text-blue-900 border border-blue-200 tabular-nums">
                        CA : +{formatPrice(salesTotal)}
                      </span>
                      <span className="px-2 py-0.5 rounded-full font-semibold bg-amber-200/90 text-amber-950 border border-amber-300 tabular-nums">
                        {allDayOperations.length} écriture(s)
                      </span>
                    </div>
                  </div>
                )}

                {/* ── MODE SOLDE EXCLUSIF : Affiche UNIQUEMENT le Bilan de Caisse ── */}
                {activeFilter === 'total' ? (
                  <div className="py-3 px-3.5 sm:px-4 bg-[#faf5e8] border border-[#e2d6be] rounded-xl font-mono text-xs space-y-3 select-none">
                    <div className="flex items-center justify-between border-b-2 border-dashed border-amber-300 pb-2 font-handwritten font-semibold text-amber-950 text-sm sm:text-base">
                      <div className="flex items-center gap-2">
                        <Calculator className="w-4 h-4 text-emerald-800" />
                        <span className="tracking-wide uppercase">Bilan & Solde de Caisse</span>
                      </div>
                      <span className="font-mono text-xs text-emerald-950 bg-emerald-100 px-2.5 py-0.5 rounded-full font-semibold border border-emerald-300">
                        {formatLongDateFr(dateKey)}
                      </span>
                    </div>

                    {/* Lignes de décomposition arithmétique */}
                    <div className="space-y-1.5 pt-1">
                      {/* Ventes Cash */}
                      <div className="flex justify-between items-center bg-blue-100/70 p-2 rounded-xl border border-blue-300/80">
                        <span className="text-blue-950 font-bold flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-blue-600 inline-block" />
                          <span>Encaissements Ventes</span>
                        </span>
                        <span className="font-semibold text-blue-950 text-sm font-mono tabular-nums">+{formatPrice(salesCashTotal)}</span>
                      </div>

                      {/* Dépenses */}
                      <div className="flex justify-between items-center bg-rose-100/70 p-2 rounded-xl border border-rose-300/80">
                        <span className="text-rose-950 font-bold flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-rose-600 inline-block" />
                          <span>Dépenses Diverses</span>
                        </span>
                        <span className="font-semibold text-rose-950 text-sm font-mono tabular-nums">-{formatPrice(expensesTotal)}</span>
                      </div>

                      {/* Achats Stock */}
                      <div className="flex justify-between items-center bg-emerald-100/70 p-2 rounded-xl border border-emerald-300/80">
                        <span className="text-emerald-950 font-bold flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-600 inline-block" />
                          <span>Achats Marchandises (Cash)</span>
                        </span>
                        <span className="font-semibold text-emerald-950 text-sm font-mono tabular-nums">-{formatPrice(stockCashTotal)}</span>
                      </div>

                      {/* Ligne Maîtresse : Solde Net */}
                      <div className={`mt-3 pt-3 pb-3 px-3 border-2 flex items-center justify-between font-semibold text-sm sm:text-base rounded-xl shadow-xs ${
                        dayNet >= 0
                          ? 'bg-emerald-600 text-white border-emerald-700 ring-2 ring-emerald-300/60'
                          : 'bg-rose-600 text-white border-rose-700 ring-2 ring-rose-300/60'
                      }`}>
                        <span className="flex items-center gap-2 font-handwritten text-base sm:text-lg">
                          <Coins className="w-5 h-5 text-white" />
                          <span>Solde net du jour</span>
                        </span>
                        <span className="font-mono font-semibold text-base sm:text-lg tabular-nums">
                          {dayNet >= 0 ? `+${formatPrice(dayNet)}` : `-${formatPrice(Math.abs(dayNet))}`}
                        </span>
                      </div>

                      {/* Bénéfice net estimé (Ventes - Coût d'achat stock) */}
                      <div className="p-2.5 rounded-xl bg-white border border-stone-200 flex items-center justify-between gap-2">
                        {matchedCost > 0 ? (
                          <>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900">
                                <TrendingUp className="w-3.5 h-3.5 text-emerald-700 flex-shrink-0" strokeWidth={1.75} />
                                <span>Bénéfice net estimé</span>
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-mono tabular-nums">
                                  {profitMarginPct}% marge
                                </span>
                              </div>
                              <p className="text-[10px] text-stone-500 mt-0.5">
                                Calculé sur {formatPrice(matchedRevenue)} de ventes avec prix d&apos;achat renseigné
                              </p>
                            </div>
                            <span className={`font-mono font-semibold text-sm tabular-nums flex-shrink-0 ${estimatedProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                              {estimatedProfit >= 0 ? `+${formatPrice(estimatedProfit)}` : `-${formatPrice(Math.abs(estimatedProfit))}`}
                            </span>
                          </>
                        ) : (
                          <div className="flex items-center gap-2 text-[11px] text-stone-500">
                            <TrendingUp className="w-3.5 h-3.5 text-stone-400 flex-shrink-0" strokeWidth={1.5} />
                            <span>Renseignez le prix d&apos;achat de vos articles dans Stock pour afficher votre bénéfice net estimé du jour.</span>
                          </div>
                        )}
                      </div>

                      {/* Crédits et Dettes */}
                      {(yellowCreditTotal > 0 || purpleCreditTotal > 0) && (
                        <div className="pt-2 border-t border-dashed border-amber-300 flex items-center justify-between text-[11px] font-bold text-gray-700 flex-wrap gap-2">
                          {yellowCreditTotal > 0 && (
                            <span className="text-amber-900 bg-amber-100 px-2.5 py-1 rounded-lg border border-amber-300 flex items-center gap-1 font-mono tabular-nums">
                              <Clock className="w-3.5 h-3.5 text-amber-700" />
                              <span>Crédits clients en cours : +{formatPrice(yellowCreditTotal)}</span>
                            </span>
                          )}
                          {purpleCreditTotal > 0 && (
                            <span className="text-fuchsia-900 bg-fuchsia-100 px-2.5 py-1 rounded-lg border border-fuchsia-300 flex items-center gap-1 font-mono tabular-nums">
                              <CreditCard className="w-3.5 h-3.5 text-fuchsia-700" />
                              <span>Dettes fournisseurs : -{formatPrice(purpleCreditTotal)}</span>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Ventes du jour */}
                    {dateSales.length === 0 ? (
                      <div className="py-4 text-center text-gray-400 handwritten text-sm flex flex-col items-center justify-center">
                        Aucune écriture enregistrée pour cette journée.
                      </div>
                    ) : (
                      dateSales.map((sale) => {
                        const inkClass = getPenInkClass(sale.pen_color)
                        const isCrossedOut = sale.status === 'crossed_out'
                        const canAddArticle = !isCrossedOut && sale.pen_color === 'blue' && !!onAddArticleToSale
                        const isChangeActive = activeChangeSaleId === sale.id

                        const cleanTime = (sale.time || '').slice(0, 5)

                    return (
                      <div
                        key={sale.id}
                        className={`relative group p-2 sm:p-2.5 rounded-xl transition-colors border ${
                          isCrossedOut
                            ? 'opacity-40 bg-gray-200/40 border-gray-300 line-through'
                            : 'bg-white/90 hover:bg-white border-blue-200/70 shadow-2xs hover:shadow-xs'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          {/* Contenu principal */}
                          <div className="flex-grow space-y-0.5 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {/* 1. Type d'écriture tout devant */}
                              <span className={`text-[9px] sm:text-[10px] px-2 py-0.5 rounded-full font-mono uppercase font-semibold border flex-shrink-0 shadow-2xs ${getBadgeClass(sale.pen_color, sale.type, sale.notes)}`}>
                                {getPenLabel(sale.pen_color, sale.type, sale.notes)}
                              </span>

                              {/* 2. Heure propre sans secondes */}
                              {cleanTime && (
                                <span className="text-[10px] sm:text-[11px] font-mono text-gray-400 font-bold flex-shrink-0">
                                  {cleanTime}
                                </span>
                              )}

                              {/* 3. Texte manuscrit de l'écriture */}
                              <span className={`text-xs sm:text-sm font-bold break-words whitespace-normal leading-snug ${inkClass}`}>
                                {sale.notes || sale.client}
                              </span>
                            </div>

                            {/* Reste dû ou dette soldée */}
                            {!isCrossedOut && (
                              sale.debt > 0 ? (
                                <div className="pl-4 text-[11px] text-amber-800 font-bold flex items-center gap-1 font-mono">
                                  <AlertTriangle className="w-3 h-3 text-amber-600" />
                                  <span>Dû : {formatPrice(sale.debt)} — {sale.client}</span>
                                </div>
                              ) : (sale.type === 'sale_credit' || sale.type === 'purchase_credit' || sale.pen_color === 'yellow' || sale.pen_color === 'purple') ? (
                                <div className="pl-4 text-[11px] text-emerald-800 font-bold flex items-center gap-1 font-mono">
                                  <span>✓ Crédit soldé ({sale.client})</span>
                                </div>
                              ) : null
                            )}
                          </div>

                          {/* Montant + Actions */}
                          <div className="flex flex-col items-end gap-1 flex-shrink-0">
                            {sale.type === 'client_request' ? (
                              <span className="text-[10px] sm:text-xs font-semibold px-2 py-0.5 rounded-lg font-mono bg-amber-100/90 text-amber-950 border border-amber-300 shadow-2xs flex items-center gap-1">
                                <Lightbulb className="w-3 h-3 text-amber-800" />
                                <span>Demande</span>
                              </span>
                            ) : (
                              (() => {
                                let badgeClass = 'bg-gray-100 text-gray-800 border-gray-200'
                                let prefix = ''
                                
                                if (sale.pen_color === 'blue' || sale.type === 'sale' || sale.type === 'cash_in' || sale.type === 'payment_client') {
                                  // Rentrée d'argent (Vente cash) - Couleur Bleue, avec +
                                  badgeClass = 'bg-blue-50 text-blue-800 border-blue-200'
                                  prefix = '+'
                                } else if (sale.pen_color === 'yellow' || sale.type === 'sale_credit') {
                                  // Vente à crédit - Couleur Jaune/Ambre, SANS SIGNE
                                  badgeClass = 'bg-amber-50 text-amber-800 border-amber-200'
                                  prefix = ''
                                } else if (sale.pen_color === 'red' || sale.type === 'cash_out' || sale.type === 'payment_supplier' || (sale.type === 'cash_adjustment' && ((sale.notes || '').toLowerCase().includes('retrait') || sale.pen_color === 'red'))) {
                                  // Sortie d'argent (Dépense) - Couleur Rouge, avec -
                                  badgeClass = 'bg-rose-50 text-rose-800 border-rose-200'
                                  prefix = '-'
                                } else if (sale.pen_color === 'green' || sale.type === 'purchase_cash') {
                                  // Achat Stock Cash - Couleur Verte, avec - (car l'argent sort)
                                  badgeClass = 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  prefix = '-'
                                } else if (sale.pen_color === 'purple' || sale.type === 'purchase_credit') {
                                  // Achat Crédit - Couleur Violette, SANS SIGNE
                                  badgeClass = 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200'
                                  prefix = ''
                                }

                                return (
                                  <span className={`text-xs sm:text-sm font-semibold px-2 py-0.5 rounded-lg font-mono tabular-nums border ${badgeClass}`}>
                                    {prefix}{formatPrice(sale.total)}
                                  </span>
                                )
                              })()
                            )}

                            {!isCrossedOut && (
                              <div className="flex items-center gap-1 opacity-90 group-hover:opacity-100 transition-opacity relative">
                                {/* Bouton Reçu WhatsApp Direct 1-Clic */}
                                {onShareWhatsAppReceipt && sale.total > 0 && (sale.pen_color === 'blue' || sale.pen_color === 'yellow' || sale.type === 'cash_in' || sale.type === 'sale' || sale.type === 'sale_cash' || sale.type === 'sale_credit') && (
                                  <button
                                    type="button"
                                    onClick={() => onShareWhatsAppReceipt(sale)}
                                    className="p-1 rounded-lg text-emerald-800 hover:bg-emerald-200/90 bg-emerald-100/90 border border-emerald-300 shadow-2xs transition-colors active:scale-[0.97] cursor-pointer"
                                    title="Reçu WhatsApp direct (1-Clic)"
                                  >
                                    <Share2 className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                                  </button>
                                )}

                                {/* Bouton Trois Points Unique (Actions Rapides) */}
                                <div className="relative">
                                  <button
                                    type="button"
                                    onClick={() => setActiveActionMenuSaleId(activeActionMenuSaleId === sale.id ? null : sale.id)}
                                    className="p-1 rounded-lg text-amber-950 hover:bg-amber-200/90 bg-amber-100/90 border border-amber-300 shadow-2xs transition-colors cursor-pointer"
                                    title="Actions sur cette écriture"
                                  >
                                    <MoreVertical className="w-3.5 h-3.5" />
                                  </button>

                                  {/* Menu Popup d'actions pour cette écriture */}
                                  {activeActionMenuSaleId === sale.id && (
                                    <>
                                      <div
                                        className="fixed inset-0 z-40"
                                        onClick={() => setActiveActionMenuSaleId(null)}
                                      />
                                      <div className="absolute right-0 top-full mt-1 w-52 bg-[#fffdf2] border-2 border-amber-400 rounded-xl shadow-2xl z-50 p-1.5 space-y-0.5 font-mono text-xs animate-in fade-in zoom-in-95">
                                        {canAddArticle && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setActiveActionMenuSaleId(null)
                                              onAddArticleToSale!(sale.id, sale.client)
                                            }}
                                            className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-emerald-50 text-emerald-900 font-bold flex items-center gap-2 transition-colors cursor-pointer"
                                          >
                                            <PlusCircle className="w-3.5 h-3.5 text-emerald-600" />
                                            <span>Ajouter un article</span>
                                          </button>
                                        )}

                                        {onEditSale && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setActiveActionMenuSaleId(null)
                                              onEditSale(sale)
                                            }}
                                            className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-amber-100 text-gray-900 font-bold flex items-center gap-2 transition-colors cursor-pointer"
                                          >
                                            <Edit3 className="w-3.5 h-3.5 text-amber-700" />
                                            <span>Modifier</span>
                                          </button>
                                        )}

                                        {onShareWhatsAppReceipt && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setActiveActionMenuSaleId(null)
                                              onShareWhatsAppReceipt(sale)
                                            }}
                                            className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-emerald-50 text-emerald-900 font-bold flex items-center gap-2 transition-colors cursor-pointer"
                                          >
                                            <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                                            <span>Reçu WhatsApp (1-Clic)</span>
                                          </button>
                                        )}

                                        {onPrintReceipt && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setActiveActionMenuSaleId(null)
                                              onPrintReceipt(sale)
                                            }}
                                            className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-blue-50 text-blue-900 font-bold flex items-center gap-2 transition-colors cursor-pointer"
                                          >
                                            <Printer className="w-3.5 h-3.5 text-blue-700" />
                                            <span>Imprimer le reçu</span>
                                          </button>
                                        )}

                                        <button
                                          type="button"
                                          onClick={() => {
                                            setActiveActionMenuSaleId(null)
                                            setActiveChangeSaleId(sale.id)
                                            if (changeReceivedMap[sale.id] === undefined) {
                                              setChangeReceivedMap(prev => ({ ...prev, [sale.id]: '' }))
                                            }
                                          }}
                                          className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-amber-100 text-amber-900 font-bold flex items-center gap-2 transition-colors cursor-pointer"
                                        >
                                          <Calculator className="w-3.5 h-3.5 text-amber-700" />
                                          <span>Calculer la monnaie</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => {
                                            setActiveActionMenuSaleId(null)
                                            onCrossOutSale(sale.id)
                                          }}
                                          className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-rose-100 text-rose-700 font-bold flex items-center gap-2 transition-colors cursor-pointer border-t border-amber-200 mt-1 pt-1"
                                        >
                                          <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                                          <span>Rayer cette ligne</span>
                                        </button>
                                      </div>
                                    </>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Calculateur de monnaie en ligne */}
                        {isChangeActive && !isCrossedOut && (
                          <div className="mt-1.5 pt-1.5 border-t border-amber-200/80 flex flex-wrap items-center gap-1.5 text-xs font-mono bg-amber-50/70 p-1.5 rounded-lg">
                            <span className="text-amber-900 font-bold text-[10px]">Reçu :</span>
                            <input
                              type="number"
                              placeholder="5000"
                              value={changeReceivedMap[sale.id] || ''}
                              onChange={(e) => setChangeReceivedMap(prev => ({ ...prev, [sale.id]: e.target.value }))}
                              className="w-20 px-1.5 py-0.5 bg-white border border-amber-300 rounded text-xs font-bold text-gray-900 focus:outline-none focus:border-amber-500 shadow-inner"
                              autoFocus
                            />
                            {[500, 1000, 2000, 5000].map(val => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => setChangeReceivedMap(prev => ({ ...prev, [sale.id]: String(val) }))}
                                className="px-1.5 py-0.5 bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold font-mono tabular-nums rounded border border-amber-300 text-[9px] cursor-pointer active:scale-[0.97]"
                              >
                                {val}
                              </button>
                            ))}
                            {Number(changeReceivedMap[sale.id]) > 0 && (
                              <div className="ml-auto flex items-center gap-1 font-bold text-[10px]">
                                {Number(changeReceivedMap[sale.id]) >= sale.total ? (
                                  <span className="text-emerald-700 bg-emerald-100 px-1.5 py-0.5 font-mono tabular-nums rounded border border-emerald-300">
                                    Monnaie : {formatPrice(Number(changeReceivedMap[sale.id]) - sale.total)}
                                  </span>
                                ) : (
                                  <span className="text-rose-700 bg-rose-100 px-1.5 py-0.5 font-mono tabular-nums rounded border border-rose-300">
                                    Manque : {formatPrice(sale.total - Number(changeReceivedMap[sale.id]))}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setActiveChangeSaleId(null)}
                                  className="p-0.5 text-gray-400 hover:text-gray-600 rounded cursor-pointer active:scale-[0.97]"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })
                )}

                {/* ── BILAN MANUSCRIT AU BAS DES ÉCRITURES (Mode TOUS uniquement) ── */}
                {activeFilter === 'all' && (
                  <div className="mt-3 pt-2.5 pb-2 px-3 sm:px-4 bg-[#faf5e8] border border-[#e2d6be] rounded-xl font-mono text-xs space-y-2 select-none">
                  <div className="flex items-center justify-between border-b border-amber-300/80 pb-1 font-handwritten font-semibold text-amber-950 text-xs sm:text-sm">
                    <div className="flex items-center gap-1.5">
                      <Ruler className="w-4 h-4 text-amber-900" />
                      <span>Bilan de caisse du jour</span>
                    </div>
                    <span className="font-mono text-[11px] text-amber-900 bg-amber-200/80 px-2 py-0.5 rounded-full font-bold">
                      {allDaySales.length} opération(s)
                    </span>
                  </div>

                  {/* Lignes de décomposition du calcul */}
                  <div className="space-y-1.5 text-[11px] sm:text-xs">
                    <div className="flex items-center justify-between text-blue-900 font-bold">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-blue-600 inline-block" />
                        <span>(+) Ventes encaissées (CA)</span>
                      </span>
                      <span className="font-semibold text-blue-950 font-mono tabular-nums">+{formatPrice(salesTotal)}</span>
                    </div>

                    <div className="flex items-center justify-between text-rose-900 font-bold">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-rose-600 inline-block" />
                        <span>(-) Dépenses réglées</span>
                      </span>
                      <span className="font-semibold text-rose-950 font-mono tabular-nums">-{formatPrice(expensesTotal)}</span>
                    </div>

                    <div className="flex items-center justify-between text-emerald-900 font-bold">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-600 inline-block" />
                        <span>(-) Achats stock au comptant</span>
                      </span>
                      <span className="font-semibold text-emerald-950 font-mono tabular-nums">-{formatPrice(stockCashTotal)}</span>
                    </div>

                    {/* Ligne de Solde Net */}
                    <div className={`mt-2 pt-2 border-t-2 border-amber-300 flex items-center justify-between font-semibold text-xs sm:text-sm p-2 rounded-xl ${
                      dayNet >= 0
                        ? 'bg-emerald-100/90 text-emerald-950 border border-emerald-300'
                        : 'bg-rose-100/90 text-rose-950 border border-rose-300'
                    }`}>
                      <span className="flex items-center gap-1.5 font-handwritten sm:text-base">
                        <Coins className="w-4 h-4 text-emerald-800 flex-shrink-0" />
                        <span>Solde net du jour</span>
                      </span>
                      <span className="font-mono font-semibold text-sm sm:text-base tabular-nums">
                        {dayNet >= 0 ? `+${formatPrice(dayNet)}` : `-${formatPrice(Math.abs(dayNet))}`}
                      </span>
                    </div>

                    {/* Dettes et Crédits à suivre si présents */}
                    {(yellowCreditTotal > 0 || purpleCreditTotal > 0) && (
                      <div className="pt-1.5 border-t border-dashed border-amber-300/60 flex items-center justify-between text-[10px] sm:text-[11px] font-bold text-gray-700 flex-wrap gap-2">
                        {yellowCreditTotal > 0 && (
                          <span className="text-amber-900 bg-amber-100/90 px-2 py-0.5 rounded-lg border border-amber-300 flex items-center gap-1 font-mono tabular-nums">
                            <Clock className="w-3.5 h-3.5 text-amber-800" />
                            <span>Crédits clients : +{formatPrice(yellowCreditTotal)}</span>
                          </span>
                        )}
                        {purpleCreditTotal > 0 && (
                          <span className="text-fuchsia-900 bg-fuchsia-100/90 px-2 py-0.5 rounded-lg border border-fuchsia-300 flex items-center gap-1 font-mono tabular-nums">
                            <CreditCard className="w-3.5 h-3.5 text-fuchsia-800" />
                            <span>Dettes fournisseurs : -{formatPrice(purpleCreditTotal)}</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                )}
              </>
            )}
          </div>
        )
      })}
        </div>
      </div>
    </div>
  )
}
