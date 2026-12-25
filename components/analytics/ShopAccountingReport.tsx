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
  Landmark,
  CookingPot,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Lightbulb,
  ClipboardCheck
} from 'lucide-react'
import {
  getOfflineProducts,
  getOfflineCashClosings,
  getOfflineCashClosingsAsync,
  OfflineProduct,
  OfflineCashClosing,
} from '@/lib/offlineDb'
import { getItemPurchaseValue } from '@/components/stock/stockUtils'
import { PhysicalInventoryModal } from '@/components/stock/PhysicalInventoryModal'
import {
  exportSalesToCSV,
  exportMonthlyAccountingPDF,
  exportInventoryToPDF,
  generateWhatsAppPerformanceReport,
} from '@/lib/exportUtils'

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

function getCurrentMonthKey(): string {
  return new Intl.DateTimeFormat('fr-CA', {
    timeZone: 'Africa/Porto-Novo',
    year: 'numeric',
    month: '2-digit',
  }).format(new Date())
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split('-')
  const d = new Date(Number(yStr) || 2026, (Number(mStr) || 1) - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-')
  const d = new Date(Number(yStr) || 2026, (Number(mStr) || 1) - 1, 1)
  const label = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(d)
  return label.charAt(0).toUpperCase() + label.slice(1)
}

export function ShopAccountingReport({
  sales,
  shopId,
  shopName = 'Ma Boutique',
  shopActivity = 'boutique',
}: ShopAccountingReportProps) {
  const isResto = (shopActivity || 'boutique').toLowerCase() === 'resto'
  const currentMonthKey = useMemo(() => getCurrentMonthKey(), [])
  const [period, setPeriod] = useState<'all' | 'month' | '7days' | 'today'>('month')
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthKey())
  const [products, setProducts] = useState<OfflineProduct[]>([])
  const [cashClosings, setCashClosings] = useState<OfflineCashClosing[]>([])
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false)
  const [isGeneratingInvPdf, setIsGeneratingInvPdf] = useState(false)
  const [showInventoryModal, setShowInventoryModal] = useState(false)

  // Liste des mois disponibles (mois courant + mois sélectionné + tous les mois ayant des écritures)
  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentMonthKey, selectedMonth])
    sales.forEach((s) => {
      if (s.date && /^\d{4}-\d{2}/.test(s.date)) {
        set.add(s.date.slice(0, 7))
      }
    })
    return Array.from(set).sort((a, b) => b.localeCompare(a))
  }, [sales, currentMonthKey, selectedMonth])

  // Charger le catalogue, les niveaux de stock et les clôtures Z
  useEffect(() => {
    if (!shopId) return
    const local = getOfflineProducts(shopId)
    setProducts(local || [])

    const localClosings = getOfflineCashClosings(shopId)
    setCashClosings(localClosings || [])
    getOfflineCashClosingsAsync(shopId)
      .then((rows) => {
        if (rows && rows.length > 0) setCashClosings(rows)
      })
      .catch(() => {})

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
      return valid.filter(s => s.date && s.date.startsWith(selectedMonth))
    }

    return valid
  }, [sales, period, selectedMonth])

  // Comparaison automatique avec le mois précédent (M-1) lorsque la vue mensuelle est active
  const previousMonthKey = useMemo(() => shiftMonthKey(selectedMonth, -1), [selectedMonth])
  const previousMonthSummary = useMemo(() => {
    if (period !== 'month') return null
    const prevSales = sales.filter(
      (s) => s.status !== 'crossed_out' && s.date && s.date.startsWith(previousMonthKey)
    )
    let prevCa = 0
    let prevExpenses = 0
    prevSales.forEach((s) => {
      if (s.type === 'kitchen_prep' || s.type === 'payment_supplier' || s.type === 'cash_adjustment') return
      if (s.pen_color === 'red' || s.type === 'cash_out') {
        prevExpenses += s.total || s.paid || 0
        return
      }
      if (s.pen_color === 'green' || s.pen_color === 'purple' || s.type === 'purchase_cash' || s.type === 'purchase_credit' || s.type === 'stock_cash') {
        prevExpenses += s.total || s.paid || s.debt || 0
        return
      }
      if (s.type !== 'client_request' && s.type !== 'payment_client') {
        prevCa += s.total || 0
      }
    })
    return {
      label: formatMonthLabel(previousMonthKey),
      ca: prevCa,
      profit: Math.round(prevCa - prevExpenses),
      hasData: prevSales.length > 0,
    }
  }, [sales, period, previousMonthKey])

  // Calculs Comptables Complets
  const accounting = useMemo(() => {
    let totalSalesCa = 0           // CA Total (Ventes au comptant + Crédits accordés)
    let totalCashReceived = 0      // Argent réel encaissé en caisse
    let totalCustomerDebts = 0     // Dettes clients (crédits dehors)
    let totalStockPurchases = 0    // Achats de marchandises / Réapprovisionnement (Stylo Vert / Violet)
    let totalGeneralExpenses = 0   // Dépenses générales / Charges d'exploitation (Stylo Rouge hors règlement fournisseur)
    let totalSupplierPayments = 0  // Règlements fournisseurs (flux trésorerie, déjà comptés dans l'achat à crédit)
    let ownerInjections = 0        // Apports fond de caisse / capital du gérant (hors CA)
    let ownerWithdrawals = 0       // Prélèvements / retraits personnels du gérant (hors charges)

    const expenseCategoryMap: Record<string, number> = {}
    const topProductsMap: Record<string, { name: string; qty: number; revenue: number }> = {}
    const kitchenPrepMap: Record<string, { name: string; quantity: number; unit: string; estimatedCost: number }> = {}
    let totalKitchenPrepCost = 0

    filteredSales.forEach(s => {
      // 00. Sorties cuisine (préparation marmite : 0 F caisse, suivi contrôle ingrédients)
      if (s.type === 'kitchen_prep') {
        const arts = Array.isArray(s.articles) ? s.articles : []
        arts.forEach((art) => {
          const rawName = (art?.name || '').trim()
          if (!rawName) return
          const key = rawName.toLowerCase()
          const matchedProd = products.find(p => (p.name || '').toLowerCase().trim() === key)
          const qty = Math.max(0, Number(art.quantity) || 0)
          const unitCost = Number(matchedProd?.unit_cost || 0)
          const cost = Math.round(qty * unitCost)
          const unit = matchedProd?.unit || 'unité'
          totalKitchenPrepCost += cost
          if (!kitchenPrepMap[key]) {
            kitchenPrepMap[key] = { name: matchedProd?.name || rawName, quantity: 0, unit, estimatedCost: 0 }
          }
          kitchenPrepMap[key].quantity += qty
          kitchenPrepMap[key].estimatedCost += cost
        })
        return
      }

      // 0. Règlements Fournisseurs : remboursement d'une dette déjà enregistrée à l'achat (ne pas double-compter en charge)
      if (s.type === 'payment_supplier') {
        totalSupplierPayments += (s.paid || s.total || 0)
        return
      }

      // 0b. Ajustement manuel de caisse / fond d'ouverture : n'est pas du CA ni une charge, suivi en Compte 104
      if (s.type === 'cash_adjustment') {
        const catText = `${s.category || ''} ${s.notes || ''}`.toLowerCase()
        const isRetrait =
          catText.includes('retrait') ||
          catText.includes('sortie') ||
          catText.includes('ecart: -') ||
          catText.includes('écart: -') ||
          s.pen_color === 'red'
        const amt = Math.abs(Number(s.paid || s.total || 0))
        if (isRetrait) ownerWithdrawals += amt
        else ownerInjections += amt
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
        if (Array.isArray(s.articles)) {
          s.articles.forEach((art) => {
            const rawName = (art?.name || '').trim()
            if (!rawName) return
            const key = rawName.toLowerCase()
            if (!topProductsMap[key]) {
              topProductsMap[key] = { name: rawName, qty: 0, revenue: 0 }
            }
            const q = Number(art.quantity || 1)
            const p = Number(art.unit_price || 0)
            topProductsMap[key].qty += q
            topProductsMap[key].revenue += q * p
          })
        }
      }
    })

    // Coût réel des marchandises vendues (COGS) — reconnaît aussi les variantes "(Carton)", "(1/2 carton)", "(Pack)"
    let costOfGoodsSold = 0
    let trackedSalesCa = 0
    const missingCostProductsSet = new Set<string>()

    const resolveArticleUnitCost = (rawArticleName: string): number => {
      const lower = (rawArticleName || '').toLowerCase().trim()
      if (!lower) return 0

      // 1. Correspondance exacte
      const exact = products.find((p) => (p.name || '').toLowerCase().trim() === lower)
      if (exact && Number(exact.unit_cost || 0) > 0) {
        return Number(exact.unit_cost)
      }

      // 2. Correspondance avec suffixe de conditionnement : "(Carton)", "(1/2 carton)", "(1/4 carton)", "(Pack)", "(Sac)"...
      const isQuarterPack = /\((?:1\/4|quart)[\s-]*(?:carton|pack|sac|casier)\)/i.test(lower)
      const isHalfPack = !isQuarterPack && /\((?:1\/2|demi)[\s-]*(?:carton|pack|sac|casier)\)/i.test(lower)
      const isFullPack = !isQuarterPack && !isHalfPack && /\((?:carton|pack|sac|casier|paquet|bo[iî]te)\)/i.test(lower)
      const baseName = lower
        .replace(/\s*\([^)]*\)\s*/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()

      const matched = products.find((p) => {
        const pName = (p.name || '').toLowerCase().trim()
        return pName === baseName || (baseName.length >= 3 && (pName.startsWith(baseName) || baseName.startsWith(pName)))
      })

      if (!matched) return 0
      const baseUnitCost = Number(matched.unit_cost || 0)
      const mult = Math.max(1, Math.round(Number((matched as any).multiplier || 1)))
      const explicitPkgCost = Number((matched as any).package_cost || 0)

      // Calcule le vrai coût d'un carton/pack complet (identique à getItemPurchaseValue dans stockUtils.ts)
      const computeFullPackCost = (): number => {
        if (explicitPkgCost > 0) return explicitPkgCost
        if (mult <= 1 || baseUnitCost <= 0) return 0
        let cartonCost = Math.round(baseUnitCost * mult)
        for (const step of [500, 100, 50, 25, 10, 5]) {
          const candidate = Math.round(cartonCost / step) * step
          if (candidate > 0 && Math.abs(candidate - cartonCost) < mult && Math.round(candidate / mult) === Math.round(baseUnitCost)) {
            cartonCost = candidate
            break
          }
        }
        return cartonCost
      }

      if (isQuarterPack) {
        const full = computeFullPackCost()
        return full > 0 ? Math.round(full / 4) : 0
      }
      if (isHalfPack) {
        const full = computeFullPackCost()
        return full > 0 ? Math.round(full / 2) : 0
      }
      if (isFullPack) {
        return computeFullPackCost()
      }
      return baseUnitCost > 0 ? baseUnitCost : 0
    }

    filteredSales.forEach(s => {
      const isClientSale = ['cash_in', 'sale', 'sale_cash', 'sale_credit'].includes(s.type) || s.pen_color === 'blue' || s.pen_color === 'yellow'
      if (isClientSale && s.type !== 'client_request' && s.type !== 'payment_client' && s.type !== 'cash_adjustment') {
        s.articles?.forEach(art => {
          const unitCost = resolveArticleUnitCost(art.name)
          const qty = art.quantity || 1
          if (unitCost > 0) {
            costOfGoodsSold += unitCost * qty
            trackedSalesCa += (art.unit_price || 0) * qty
          } else if (art.name && (art.unit_price || 0) > 0) {
            missingCostProductsSet.add(art.name.trim())
          }
        })
      }
    })

    const untrackedSalesCa = Math.max(0, totalSalesCa - trackedSalesCa)
    const missingCostProducts = Array.from(missingCostProductsSet)
    const isPartialProfit = !isResto && trackedSalesCa > 0 && untrackedSalesCa > totalSalesCa * 0.1

    // Bénéfice Net Réalisé :
    // - Mode Cafétéria / Resto (transformation d'ingrédients) : Flux global = Ventes - Achats marché/boissons - Charges d'exploitation
    //   (évite de fausser le bénéfice quand les plats préparés comme café/omelette n'ont pas de coût unitaire en stock)
    // - Mode Boutique (achat-revente) : Marge exacte sur articles suivis - Charges d'exploitation
    const profitBaseCa = isResto ? totalSalesCa : (trackedSalesCa > 0 ? trackedSalesCa : totalSalesCa)
    const realProfit = isResto
      ? Math.round(totalSalesCa - totalStockPurchases - totalGeneralExpenses)
      : trackedSalesCa > 0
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

    // Dettes clients totales non soldées (sales est déjà réconcilié FIFO par useJournalData, hors dettes fournisseurs)
    const allTimeUnpaidDebts = sales
      .filter(s =>
        s.status !== 'crossed_out' &&
        s.type !== 'purchase_credit' &&
        s.pen_color !== 'purple' &&
        s.type !== 'payment_client' &&
        s.type !== 'payment_supplier'
      )
      .reduce((sum, s) => sum + Math.max(0, Number(s.debt || 0)), 0)

    // Dettes fournisseurs totales non soldées
    const allTimeSupplierDebts = sales
      .filter(s =>
        s.status !== 'crossed_out' &&
        (s.type === 'purchase_credit' || s.pen_color === 'purple')
      )
      .reduce((sum, s) => sum + Math.max(0, Number(s.debt || 0)), 0)

    const kitchenPrepBreakdown = Object.values(kitchenPrepMap).sort((a, b) => b.estimatedCost - a.estimatedCost || b.quantity - a.quantity)
    const kitchenFoodCostRatio = totalSalesCa > 0 && totalKitchenPrepCost > 0
      ? Math.round((totalKitchenPrepCost / totalSalesCa) * 100)
      : 0

    // Clôtures Z de la période sélectionnée (suivi des écarts de caisse)
    const now = new Date()
    const todayStr = new Intl.DateTimeFormat('fr-CA', {
      timeZone: 'Africa/Porto-Novo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now)
    const sevenDaysAgo = new Date(now)
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)
    const sevenDaysCutoff = new Intl.DateTimeFormat('fr-CA', {
      timeZone: 'Africa/Porto-Novo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(sevenDaysAgo)

    const periodClosings = cashClosings.filter((c) => {
      if (!c.date) return false
      if (period === 'all') return true
      if (period === 'today') return c.date === todayStr
      if (period === '7days') return c.date >= sevenDaysCutoff
      if (period === 'month') return c.date.startsWith(selectedMonth)
      return true
    })
    const closingsCount = periodClosings.length
    const totalCashDifference = periodClosings.reduce((sum, c) => sum + Math.round(Number(c.difference || 0)), 0)
    const topProducts = Object.values(topProductsMap)
      .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
      .slice(0, 5)

    // ── Moteur de Décisions Concrètes (Aide à la décision instantanée, 100 % hors-ligne) ──
    const decisions: Array<{
      level: 'danger' | 'warning' | 'success' | 'info'
      title: string
      action: string
    }> = []

    const topExpense = Object.entries(expenseCategoryMap).sort((a, b) => b[1] - a[1])[0]

    if (totalSalesCa === 0 && filteredSales.length === 0) {
      decisions.push({
        level: 'info',
        title: 'Aucune opération sur cette période',
        action: 'Note tes ventes et dépenses du jour dans Mon Cahier : le diagnostic se mettra à jour automatiquement.',
      })
    } else {
      // 1. Santé du bénéfice (zéro fausse alerte rouge si des prix d'achat manquent)
      if (isPartialProfit && realProfit < 0) {
        const missingList = missingCostProducts.slice(0, 3).join(', ')
        decisions.push({
          level: 'warning',
          title: `Bénéfice incomplet (${formatPrice(untrackedSalesCa)} sans prix d'achat)`,
          action: missingList
            ? `Renseigne le prix d'achat de : ${missingList} dans Stock pour afficher ton vrai bénéfice net.`
            : 'Renseigne le prix d’achat de tes produits dans Stock pour connaître ton vrai bénéfice net.',
        })
      } else if (realProfit < 0) {
        decisions.push({
          level: 'danger',
          title: `Perte nette de ${formatPrice(Math.abs(realProfit))}`,
          action: topExpense
            ? `Tes sorties dépassent tes ventes. Poste n°1 à surveiller : « ${topExpense[0]} » (${formatPrice(topExpense[1])}).`
            : 'Tes sorties dépassent tes ventes : réduis les charges ou ajuste tes prix de vente.',
        })
      } else if (totalSalesCa > 0 && profitMarginPercent < 12) {
        decisions.push({
          level: 'warning',
          title: `Marge nette serrée (${profitMarginPercent}%)`,
          action: topExpense
            ? `Tu vends bien, mais il reste peu de bénéfice. Contrôle « ${topExpense[0]} » (${formatPrice(topExpense[1])}) et négocie tes prix fournisseurs.`
            : 'Tu vends bien, mais il reste peu de bénéfice : surveille les petites dépenses quotidiennes.',
        })
      } else if (realProfit > 0) {
        const safeReserve = Math.round(realProfit * 0.3)
        decisions.push({
          level: 'success',
          title: `Boutique rentable (+${formatPrice(realProfit)} • ${profitMarginPercent}% de marge)`,
          action: `Mets au moins ${formatPrice(safeReserve)} (30%) de côté pour sécuriser ton stock avant tout prélèvement.`,
        })
      }

      // 2. Alerte prélèvements du patron > bénéfice
      if (ownerWithdrawals > 0 && ownerWithdrawals > Math.max(0, realProfit)) {
        decisions.push({
          level: 'danger',
          title: `Prélèvements (${formatPrice(ownerWithdrawals)}) supérieurs au bénéfice`,
          action: 'Tu puises dans ton capital stock. Limite tes retraits personnels pour éviter de vider tes rayons.',
        })
      }

      // 3. Crédits clients qui dorment dehors
      if (allTimeUnpaidDebts > 0 && (totalSalesCa === 0 || allTimeUnpaidDebts >= totalSalesCa * 0.2)) {
        decisions.push({
          level: 'warning',
          title: `${formatPrice(allTimeUnpaidDebts)} dorment en crédits clients`,
          action: 'Ouvre le Livre des Dettes et envoie une relance WhatsApp aux plus gros comptes dès aujourd’hui.',
        })
      }

      // 4. Écart de caisse en Clôture Z
      if (totalCashDifference < 0) {
        decisions.push({
          level: 'danger',
          title: `Manquant de ${formatPrice(Math.abs(totalCashDifference))} sur ${closingsCount} clôture${closingsCount > 1 ? 's' : ''} Z`,
          action: 'Fais un point de comptage caisse avec ton équipe avant la prochaine ouverture.',
        })
      }

      // 5. Contrôle marmite cafétéria
      if (isResto && kitchenFoodCostRatio > 45) {
        decisions.push({
          level: 'warning',
          title: `Coût ingrédients élevé (${kitchenFoodCostRatio}% des ventes)`,
          action: 'Objectif conseillé ≤ 45% : vérifie les portions servies et les pertes en cuisine.',
        })
      }

      // 6. Produit locomotive
      if (topProducts.length > 0 && decisions.length < 4) {
        const star = topProducts[0]
        decisions.push({
          level: 'info',
          title: `Produit star : ${star.name} (${formatPrice(star.revenue)})`,
          action: `${star.qty} vendu${star.qty > 1 ? 's' : ''} sur la période — garde toujours du stock d'avance pour ne jamais rater une vente.`,
        })
      }
    }

    return {
      totalSalesCa,
      totalCashReceived,
      totalCustomerDebts,
      totalStockPurchases,
      totalGeneralExpenses,
      totalSupplierPayments,
      ownerInjections,
      ownerWithdrawals,
      closingsCount,
      totalCashDifference,
      topProducts,
      decisions,
      totalAllExpenses: totalStockPurchases + totalGeneralExpenses,
      costOfGoodsSold,
      trackedSalesCa,
      untrackedSalesCa,
      missingCostProducts,
      isPartialProfit,
      realProfit,
      profitMarginPercent,
      totalStockPurchaseValue,
      totalStockSalesValue,
      expectedStockProfit,
      totalUnitsInStock,
      allTimeUnpaidDebts,
      allTimeSupplierDebts,
      totalKitchenPrepCost,
      kitchenPrepBreakdown,
      kitchenFoodCostRatio,
      expenseCategoryBreakdown: Object.entries(expenseCategoryMap).map(([cat, amt]) => ({
        category: cat,
        amount: amt,
        percentage: (totalStockPurchases + totalGeneralExpenses) > 0 
          ? Math.round((amt / (totalStockPurchases + totalGeneralExpenses)) * 100) 
          : 0
      })).sort((a, b) => b.amount - a.amount),
    }
  }, [filteredSales, products, sales, isResto, cashClosings, period, selectedMonth])

  const activePeriodLabel =
    period === 'all'
      ? 'À vie (Depuis création)'
      : period === 'month'
      ? formatMonthLabel(selectedMonth)
      : period === '7days'
      ? '7 derniers jours'
      : "Aujourd'hui"

  const caEvolutionPct =
    previousMonthSummary && previousMonthSummary.ca > 0
      ? Math.round(((accounting.totalSalesCa - previousMonthSummary.ca) / previousMonthSummary.ca) * 100)
      : null

  // Partager le rapport WhatsApp
  const handleShareWhatsApp = () => {
    const url = generateWhatsAppPerformanceReport(filteredSales as any, activePeriodLabel, shopName)
    if (typeof window !== 'undefined') {
      window.open(url, '_blank')
    }
  }

  // Générer et télécharger directement le vrai fichier PDF A4 "Bilan Comptable"
  const handleExportAccountingPdf = async () => {
    if (isGeneratingPdf) return
    setIsGeneratingPdf(true)
    try {
      await exportMonthlyAccountingPDF({
        shopName,
        periodLabel: activePeriodLabel,
        isResto,
        totalSalesCa: accounting.totalSalesCa,
        totalCashReceived: accounting.totalCashReceived,
        totalCustomerDebts: accounting.totalCustomerDebts,
        totalStockPurchases: accounting.totalStockPurchases,
        totalGeneralExpenses: accounting.totalGeneralExpenses,
        totalSupplierPayments: accounting.totalSupplierPayments,
        costOfGoodsSold: accounting.costOfGoodsSold,
        trackedSalesCa: accounting.trackedSalesCa,
        untrackedSalesCa: accounting.untrackedSalesCa,
        missingCostProducts: accounting.missingCostProducts,
        realProfit: accounting.realProfit,
        profitMarginPercent: accounting.profitMarginPercent,
        totalStockPurchaseValue: accounting.totalStockPurchaseValue,
        totalStockSalesValue: accounting.totalStockSalesValue,
        allTimeUnpaidDebts: accounting.allTimeUnpaidDebts,
        allTimeSupplierDebts: accounting.allTimeSupplierDebts,
        ownerInjections: accounting.ownerInjections,
        ownerWithdrawals: accounting.ownerWithdrawals,
        closingsCount: accounting.closingsCount,
        totalCashDifference: accounting.totalCashDifference,
        topProducts: accounting.topProducts,
        expenseCategoryBreakdown: accounting.expenseCategoryBreakdown,
        previousPeriodLabel: previousMonthSummary?.hasData ? previousMonthSummary.label : undefined,
        previousCa: previousMonthSummary?.hasData ? previousMonthSummary.ca : undefined,
        previousProfit: previousMonthSummary?.hasData ? previousMonthSummary.profit : undefined,
        operationsCount: filteredSales.length,
      })
    } finally {
      setIsGeneratingPdf(false)
    }
  }

  // Télécharger directement la Fiche d'Inventaire PDF (vierge pour comptage papier)
  const handleExportInventoryPdf = async () => {
    if (isGeneratingInvPdf) return
    const countable = products
      .filter((p) => !p.is_unlimited && (p as any).stock_tracked !== false)
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'))
    if (countable.length === 0) return
    setIsGeneratingInvPdf(true)
    try {
      await exportInventoryToPDF({
        shopName,
        isResto,
        hasPhysicalCount: false,
        items: countable.map((p) => {
          const qty = Math.max(0, Number(p.current_stock ?? p.initial_stock ?? 0))
          const unitCost = Number(p.unit_cost || 0)
          const unitPrice = Number(p.unit_price || 0)
          return {
            name: p.name,
            unit: p.unit || undefined,
            theoreticalStock: qty,
            countedStock: null,
            unitCost,
            unitPrice,
            purchaseValue: Math.round(getItemPurchaseValue(p as any)),
            salesValue: Math.round(qty * unitPrice),
          }
        }),
      })
    } finally {
      setIsGeneratingInvPdf(false)
    }
  }

  return (
    <div className="space-y-4 font-sans text-stone-900 pb-8">
      {/* ── 1. Entête & Sélecteur de Période ── */}
      <div className="bg-white border border-amber-300/80 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-amber-950 flex items-center gap-2 font-mono flex-wrap">
              <Landmark className="w-5 h-5 text-amber-800" strokeWidth={1.75} />
              <span>Comptabilité & Bilan : {shopName}</span>
              {isResto && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 uppercase">
                  Mode Cafétéria / Resto
                </span>
              )}
            </h2>
          </div>
          <p className="text-xs text-stone-500 font-mono mt-0.5">
            {isResto
              ? 'Calcul en flux réel : Recettes − Achats marché & boissons − Charges d’exploitation'
              : 'Pilotage financier certifié, chiffre d\'affaires, dépenses et valorisation du stock'}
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
            Par Mois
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

      {/* ── 1b. Barre Sélecteur de Mois Comptable (◀ Décembre 2026 ▶) ── */}
      {period === 'month' && (
        <div className="bg-gradient-to-br from-[#043d2e] to-[#065f46] text-white rounded-2xl p-4 shadow-md flex flex-col gap-3 border border-emerald-900">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="p-2 rounded-xl bg-white/10 text-[#fbbf24] flex-shrink-0">
                <Calendar className="w-4 h-4" strokeWidth={1.75} />
              </span>
              <div className="min-w-0">
                <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-emerald-200 font-semibold">
                  Bilan Comptable Mensuel
                </div>
                <div className="text-base font-bold text-white flex items-center gap-2 flex-wrap">
                  <span>{formatMonthLabel(selectedMonth)}</span>
                  <span className="text-[11px] font-mono text-emerald-200/90 font-normal">
                    ({filteredSales.length} écriture{filteredSales.length > 1 ? 's' : ''})
                  </span>
                </div>
              </div>
            </div>
            {caEvolutionPct !== null && previousMonthSummary && (
              <span
                className={`text-[10px] font-mono font-bold px-2 py-1 rounded-full flex-shrink-0 ${
                  caEvolutionPct >= 0
                    ? 'bg-emerald-400/20 text-emerald-100 border border-emerald-300/40'
                    : 'bg-rose-400/20 text-rose-100 border border-rose-300/40'
                }`}
              >
                {caEvolutionPct >= 0 ? `+${caEvolutionPct}%` : `${caEvolutionPct}%`} vs {previousMonthSummary.label.split(' ')[0]}
              </span>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => shiftMonthKey(m, -1))}
                title="Mois précédent"
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer active:scale-[0.96]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                aria-label="Choisir le mois comptable"
                className="flex-1 sm:flex-none px-3 py-2 rounded-xl bg-[#faf5e8] text-[#064e3b] font-mono text-xs font-bold border border-[#f59e0b] focus:outline-none cursor-pointer"
              >
                {availableMonths.map((mk) => (
                  <option key={mk} value={mk}>
                    {formatMonthLabel(mk)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => shiftMonthKey(m, 1))}
                disabled={selectedMonth >= currentMonthKey}
                title="Mois suivant"
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white transition-colors cursor-pointer disabled:cursor-not-allowed active:scale-[0.96]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportAccountingPdf}
              disabled={isGeneratingPdf}
              className="w-full sm:w-auto px-4 py-2 rounded-xl bg-[#f59e0b] hover:bg-amber-400 text-stone-950 font-mono text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer active:scale-[0.97] transition-colors disabled:opacity-60"
            >
              {isGeneratingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" strokeWidth={2.25} />
              )}
              <span>{isGeneratingPdf ? 'Génération…' : 'Télécharger Bilan PDF'}</span>
            </button>
          </div>
        </div>
      )}

      {/* ── 2. Les 4 Piliers Financiers Majeurs (Grille 2×2 sur mobile) ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        {/* CA Total */}
        <div className="bg-white border border-blue-200 rounded-2xl p-3 sm:p-4 space-y-1.5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.9),0_2px_8px_-2px_rgba(0,0,0,0.06)]">
          <div className="flex items-center justify-between text-blue-900 font-mono text-[11px] font-semibold">
            <span className="truncate">Chiffre d&apos;affaires</span>
            <span className="p-1.5 bg-blue-50 text-blue-800 rounded-lg flex-shrink-0">
              <Coins className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-lg sm:text-2xl font-bold text-blue-950 font-mono tabular-nums tracking-tight">
            {formatPrice(accounting.totalSalesCa)}
          </div>
          <div className="text-[10px] sm:text-[11px] text-stone-600 font-mono flex items-center justify-between pt-1.5 border-t border-stone-100">
            <span>Encaissé :</span>
            <span className="font-semibold text-blue-900 tabular-nums">{formatPrice(accounting.totalCashReceived)}</span>
          </div>
        </div>

        {/* Dépenses Totales */}
        <div className="bg-white border border-rose-200 rounded-2xl p-3 sm:p-4 space-y-1.5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.9),0_2px_8px_-2px_rgba(0,0,0,0.06)]">
          <div className="flex items-center justify-between text-rose-900 font-mono text-[11px] font-semibold">
            <span className="truncate">Dépenses &amp; achats</span>
            <span className="p-1.5 bg-rose-50 text-rose-800 rounded-lg flex-shrink-0">
              <ArrowDownRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-lg sm:text-2xl font-bold text-rose-950 font-mono tabular-nums tracking-tight">
            {formatPrice(accounting.totalAllExpenses)}
          </div>
          <div className="text-[10px] sm:text-[11px] text-stone-600 font-mono truncate pt-1.5 border-t border-stone-100">
            {isResto ? 'Marché' : 'Stock'} : <strong className="text-rose-900 tabular-nums">{formatPrice(accounting.totalStockPurchases)}</strong>
          </div>
        </div>

        {/* Bénéfice Net Réalisé (Chiffre phare — Ambre si partiel au lieu d'une fausse perte rouge) */}
        <div className={`rounded-2xl p-3 sm:p-4 space-y-1.5 border shadow-sm ${
          accounting.isPartialProfit && accounting.realProfit < 0
            ? 'bg-amber-900 border-amber-800 text-white'
            : accounting.realProfit >= 0
            ? 'bg-[#064e3b] border-[#064e3b] text-white'
            : 'bg-rose-900 border-rose-900 text-white'
        }`}>
          <div className={`flex items-center justify-between font-mono text-[11px] font-semibold ${
            accounting.isPartialProfit && accounting.realProfit < 0
              ? 'text-amber-200'
              : accounting.realProfit >= 0
              ? 'text-emerald-200'
              : 'text-rose-200'
          }`}>
            <span className="truncate">
              {accounting.isPartialProfit && accounting.realProfit < 0 ? 'Bénéfice partiel' : 'Bénéfice net'}
            </span>
            <span className={`p-1.5 rounded-lg flex-shrink-0 ${
              accounting.realProfit >= 0 ? 'bg-white/15 text-amber-300' : 'bg-white/15 text-amber-200'
            }`}>
              <TrendingUp className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-lg sm:text-2xl font-bold text-white font-mono tabular-nums tracking-tight">
            {accounting.realProfit >= 0 ? `+${formatPrice(accounting.realProfit)}` : formatPrice(accounting.realProfit)}
          </div>
          <div className={`text-[10px] sm:text-[11px] font-mono flex items-center justify-between pt-1.5 border-t ${
            accounting.isPartialProfit && accounting.realProfit < 0
              ? 'text-amber-200 border-white/15'
              : accounting.realProfit >= 0
              ? 'text-emerald-200 border-white/15'
              : 'text-rose-200 border-white/15'
          }`}>
            <span>{accounting.isPartialProfit && accounting.realProfit < 0 ? 'PA manquant :' : 'Marge :'}</span>
            <span className="font-bold tabular-nums text-[#fbbf24]">
              {accounting.isPartialProfit && accounting.realProfit < 0
                ? formatPrice(accounting.untrackedSalesCa)
                : `${accounting.profitMarginPercent}%`}
            </span>
          </div>
          {!isResto && accounting.trackedSalesCa > 0 && accounting.untrackedSalesCa > 0 && !(accounting.isPartialProfit && accounting.realProfit < 0) && (
            <div className="text-[10px] font-mono text-emerald-200/80 truncate">
              Hors {formatPrice(accounting.untrackedSalesCa)} sans PA
            </div>
          )}
        </div>

        {/* Valeur du Stock en Magasin */}
        <div className="bg-white border border-amber-200 rounded-2xl p-3 sm:p-4 space-y-1.5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.9),0_2px_8px_-2px_rgba(0,0,0,0.06)]">
          <div className="flex items-center justify-between text-amber-900 font-mono text-[11px] font-semibold">
            <span className="truncate">{isResto ? 'Réserves & frigo' : 'Stock en rayon'}</span>
            <span className="p-1.5 bg-amber-50 text-amber-900 rounded-lg flex-shrink-0">
              <Package className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-lg sm:text-2xl font-bold text-amber-950 font-mono tabular-nums tracking-tight">
            {formatPrice(accounting.totalStockPurchaseValue)}
          </div>
          <div className="text-[10px] sm:text-[11px] text-stone-600 font-mono flex items-center justify-between pt-1.5 border-t border-stone-100">
            <span>Revente :</span>
            <span className="font-semibold text-amber-900 tabular-nums">{formatPrice(accounting.totalStockSalesValue)}</span>
          </div>
        </div>
      </div>

      {/* ── 2a. Diagnostic & Décisions à Prendre (Assistant Patron) ── */}
      {accounting.decisions.length > 0 && (
        <div className="bg-white border border-amber-300/80 rounded-2xl p-4 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between gap-2 border-b border-amber-200/80 pb-2">
            <div className="flex items-center gap-2 text-[#064e3b] font-bold font-mono text-xs sm:text-sm uppercase tracking-wide">
              <Lightbulb className="w-4 h-4 text-amber-600" strokeWidth={2} />
              <span>Décisions recommandées ({activePeriodLabel})</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {accounting.decisions.slice(0, 4).map((d, idx) => {
              const style =
                d.level === 'danger'
                  ? 'bg-rose-50/90 border-rose-200 text-rose-950'
                  : d.level === 'warning'
                  ? 'bg-amber-50/90 border-amber-200 text-amber-950'
                  : d.level === 'success'
                  ? 'bg-emerald-50/90 border-emerald-200 text-emerald-950'
                  : 'bg-stone-50 border-stone-200 text-stone-900'
              return (
                <div key={idx} className={`rounded-xl border p-3 flex items-start gap-2.5 ${style}`}>
                  <span className="mt-0.5 flex-shrink-0">
                    {d.level === 'danger' || d.level === 'warning' ? (
                      <AlertTriangle
                        className={`w-4 h-4 ${d.level === 'danger' ? 'text-rose-700' : 'text-amber-700'}`}
                        strokeWidth={2}
                      />
                    ) : d.level === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" strokeWidth={2} />
                    ) : (
                      <Lightbulb className="w-4 h-4 text-[#064e3b]" strokeWidth={2} />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold leading-snug">{d.title}</div>
                    <p className="text-[11px] opacity-85 mt-0.5 leading-relaxed">{d.action}</p>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ── 2b. Contrôle Cuisine (Mode Cafétéria / Resto uniquement) : Ingrédients sortis vs Recettes ── */}
      {isResto && (
        <div className="bg-white border border-amber-300/80 rounded-2xl p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap border-b border-amber-200 pb-2.5">
            <div className="flex items-center gap-2 text-amber-950 font-semibold font-mono text-sm">
              <CookingPot className="w-4 h-4 text-emerald-800" strokeWidth={1.75} />
              <span>Ingrédients sortis en cuisine (Contrôle marmite)</span>
            </div>
            <div className="flex items-center gap-2 font-mono text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 font-bold tabular-nums">
                Coût sorti : {formatPrice(accounting.totalKitchenPrepCost)}
              </span>
              {accounting.kitchenFoodCostRatio > 0 && (
                <span className={`px-2.5 py-1 rounded-lg font-bold tabular-nums border ${
                  accounting.kitchenFoodCostRatio <= 45
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                    : 'bg-rose-50 text-rose-800 border-rose-300'
                }`}>
                  {accounting.kitchenFoodCostRatio}% des ventes
                </span>
              )}
            </div>
          </div>

          {accounting.kitchenPrepBreakdown.length === 0 ? (
            <p className="text-xs text-stone-500 font-mono">
              Aucune sortie cuisine enregistrée sur cette période. Tapez par exemple <strong className="text-stone-800">« 5 spaghetti préparé »</strong> dans Mon Cahier pour suivre le coût réel des ingrédients sortis face à vos recettes.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 font-mono text-xs">
              {accounting.kitchenPrepBreakdown.map((item) => (
                <div
                  key={item.name}
                  className="p-2.5 rounded-xl bg-[#faf5e8] border border-amber-200 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-stone-900 truncate">{item.name}</div>
                    <div className="text-[11px] text-stone-600 tabular-nums">
                      {item.quantity} {item.unit}{item.quantity > 1 && !item.unit.endsWith('s') && item.unit !== 'kg' ? 's' : ''} sorti{item.quantity > 1 ? 's' : ''}
                    </div>
                  </div>
                  <span className="font-bold text-emerald-900 tabular-nums flex-shrink-0">
                    {formatPrice(item.estimatedCost)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── 3. Section Valorisation Complète du Stock + Inventaire Physique ── */}
      <div className="bg-white border border-amber-300/80 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-200 pb-2.5">
          <div className="flex items-center gap-2 text-amber-950 font-semibold font-mono text-sm">
            <Package className="w-4 h-4 text-amber-800" />
            <span>Inventaire &amp; Valorisation du Stock</span>
            <span className="text-[11px] text-amber-900 font-bold bg-amber-100 px-2 py-0.5 rounded-full border border-amber-300">
              {products.length} réf. ({accounting.totalUnitsInStock} u.)
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setShowInventoryModal(true)}
              className="px-3 py-1.5 rounded-xl bg-[#064e3b] hover:bg-[#075e47] text-[#fbbf24] font-mono text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-[0.97] transition-colors"
            >
              <ClipboardCheck className="w-3.5 h-3.5" strokeWidth={2} />
              <span>Faire mon Inventaire</span>
            </button>
            <button
              type="button"
              onClick={handleExportInventoryPdf}
              disabled={isGeneratingInvPdf || products.length === 0}
              className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 font-mono text-xs font-bold flex items-center gap-1.5 cursor-pointer active:scale-[0.97] transition-colors disabled:opacity-50"
            >
              {isGeneratingInvPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Fiche PDF</span>
            </button>
          </div>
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

            {accounting.allTimeSupplierDebts > 0 && (
              <div className="p-2.5 bg-purple-50 border border-purple-200 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-purple-950">Dettes Fournisseurs Restantes :</span>
                  <p className="text-[10px] text-purple-800">Solde à régler à vos grossistes</p>
                </div>
                <span className="text-base font-semibold text-purple-900 tabular-nums">{formatPrice(accounting.allTimeSupplierDebts)}</span>
              </div>
            )}

            {(accounting.ownerInjections > 0 || accounting.ownerWithdrawals > 0) && (
              <div className="p-2.5 bg-stone-50 border border-stone-200 rounded-xl flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-stone-900">Apports / Prélèvements gérant (Hors charges) :</span>
                  <p className="text-[10px] text-stone-600 tabular-nums">
                    Apports : +{formatPrice(accounting.ownerInjections)} • Retraits : -{formatPrice(accounting.ownerWithdrawals)}
                  </p>
                </div>
                <span className="text-sm font-semibold text-stone-900 tabular-nums">
                  {accounting.ownerInjections - accounting.ownerWithdrawals >= 0 ? '+' : ''}
                  {formatPrice(accounting.ownerInjections - accounting.ownerWithdrawals)}
                </span>
              </div>
            )}

            {accounting.closingsCount > 0 && (
              <div className={`p-2.5 rounded-xl flex items-center justify-between gap-2 border ${
                accounting.totalCashDifference < 0
                  ? 'bg-rose-50 border-rose-200'
                  : 'bg-emerald-50/70 border-emerald-200'
              }`}>
                <div>
                  <span className="text-xs font-bold text-stone-900">
                    Contrôle Clôtures Z ({accounting.closingsCount} clôture{accounting.closingsCount > 1 ? 's' : ''}) :
                  </span>
                  <p className="text-[10px] text-stone-600">
                    Écart cumulé entre caisse théorique et espèces comptées
                  </p>
                </div>
                <span className={`text-sm font-bold tabular-nums ${
                  accounting.totalCashDifference < 0 ? 'text-rose-700' : 'text-emerald-800'
                }`}>
                  {accounting.totalCashDifference > 0 ? '+' : ''}
                  {formatPrice(accounting.totalCashDifference)}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── 4b. Plan Comptable Visuel Simplifié (SYSCOHADA Humain) ── */}
      <div className="bg-white border border-amber-300/80 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-4 py-3 bg-[#faf5e8] border-b border-amber-200 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Landmark className="w-4 h-4 text-[#064e3b]" strokeWidth={1.75} />
            <h3 className="text-xs sm:text-sm font-bold text-[#064e3b] font-mono uppercase tracking-wide">
              Plan Comptable Simplifié (OHADA / SYSCOHADA)
            </h3>
          </div>
          <span className="text-[11px] font-mono text-stone-600 font-semibold">
            {activePeriodLabel}
          </span>
        </div>

        <div className="divide-y divide-amber-200/80 text-xs font-mono">
          {/* 1. ACTIFS */}
          <div className="grid grid-cols-1 md:grid-cols-12">
            <div className="md:col-span-4 bg-teal-50/90 p-3.5 md:border-r border-amber-200/80 flex flex-col justify-center">
              <div className="text-sm font-extrabold text-teal-950">1. ACTIFS</div>
              <div className="text-[11px] text-teal-800 font-sans mt-0.5">
                Ce que la boutique possède
              </div>
            </div>
            <div className="md:col-span-8 divide-y divide-stone-100">
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="inline-block w-11 font-bold text-teal-800">57</span>
                  <span className="text-stone-800 font-sans font-medium">Trésorerie (Cash encaissé sur la période)</span>
                </div>
                <span className="font-bold text-stone-900 tabular-nums">{formatPrice(accounting.totalCashReceived)}</span>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="inline-block w-11 font-bold text-teal-800">411</span>
                  <span className="text-stone-800 font-sans font-medium">Clients &amp; créances à recouvrer</span>
                </div>
                <span className="font-bold text-amber-800 tabular-nums">{formatPrice(accounting.allTimeUnpaidDebts)}</span>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="inline-block w-11 font-bold text-teal-800">31</span>
                  <span className="text-stone-800 font-sans font-medium">
                    {isResto ? 'Stocks boissons & provisions (valeur achat)' : 'Stocks marchandises (valeur achat)'}
                  </span>
                </div>
                <span className="font-bold text-stone-900 tabular-nums">{formatPrice(accounting.totalStockPurchaseValue)}</span>
              </div>
            </div>
          </div>

          {/* 2. PASSIFS */}
          <div className="grid grid-cols-1 md:grid-cols-12">
            <div className="md:col-span-4 bg-lime-50/90 p-3.5 md:border-r border-amber-200/80 flex flex-col justify-center">
              <div className="text-sm font-extrabold text-lime-950">2. PASSIFS</div>
              <div className="text-[11px] text-lime-800 font-sans mt-0.5">
                Ce que la boutique doit
              </div>
            </div>
            <div className="md:col-span-8 divide-y divide-stone-100">
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="inline-block w-11 font-bold text-lime-900">401</span>
                  <span className="text-stone-800 font-sans font-medium">Fournisseurs &amp; grossistes à régler</span>
                </div>
                <span className="font-bold text-rose-800 tabular-nums">{formatPrice(accounting.allTimeSupplierDebts)}</span>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="inline-block w-11 font-bold text-lime-900">12</span>
                  <span className="text-stone-800 font-sans font-medium">Résultat net de la période (Capitaux propres)</span>
                </div>
                <span className={`font-bold tabular-nums ${accounting.realProfit >= 0 ? 'text-emerald-800' : 'text-rose-800'}`}>
                  {accounting.realProfit >= 0 ? `+${formatPrice(accounting.realProfit)}` : formatPrice(accounting.realProfit)}
                </span>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="inline-block w-11 font-bold text-lime-900">104</span>
                  <span className="text-stone-800 font-sans font-medium">Apports / Prélèvements de l&apos;exploitant (hors charges)</span>
                </div>
                <span className="font-bold text-stone-800 tabular-nums">
                  {accounting.ownerInjections - accounting.ownerWithdrawals >= 0 ? '+' : ''}
                  {formatPrice(accounting.ownerInjections - accounting.ownerWithdrawals)}
                </span>
              </div>
            </div>
          </div>

          {/* 3. PRODUITS (CLASSE 7) */}
          <div className="grid grid-cols-1 md:grid-cols-12">
            <div className="md:col-span-4 bg-emerald-50/90 p-3.5 md:border-r border-amber-200/80 flex flex-col justify-center">
              <div className="text-sm font-extrabold text-emerald-950">3. PRODUITS</div>
              <div className="text-[11px] text-emerald-800 font-sans mt-0.5">
                Les revenus de la boutique (Classe 7)
              </div>
            </div>
            <div className="md:col-span-8 divide-y divide-stone-100">
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="inline-block w-11 font-bold text-emerald-800">701</span>
                  <span className="text-stone-800 font-sans font-medium">
                    {isResto ? 'Ventes de plats & boissons (CA total)' : 'Ventes de marchandises (CA total)'}
                  </span>
                </div>
                <span className="font-bold text-blue-900 tabular-nums">+{formatPrice(accounting.totalSalesCa)}</span>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="inline-block w-11 font-bold text-emerald-800">70</span>
                  <span className="text-stone-800 font-sans font-medium">Dont crédits accordés sur la période</span>
                </div>
                <span className="font-bold text-amber-800 tabular-nums">{formatPrice(accounting.totalCustomerDebts)}</span>
              </div>
            </div>
          </div>

          {/* 4. CHARGES (CLASSE 6) */}
          <div className="grid grid-cols-1 md:grid-cols-12">
            <div className="md:col-span-4 bg-rose-50/90 p-3.5 md:border-r border-amber-200/80 flex flex-col justify-center">
              <div className="text-sm font-extrabold text-rose-950">4. CHARGES</div>
              <div className="text-[11px] text-rose-800 font-sans mt-0.5">
                Les dépenses pour générer les revenus (Classe 6)
              </div>
            </div>
            <div className="md:col-span-8 divide-y divide-stone-100">
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="inline-block w-11 font-bold text-rose-800">601</span>
                  <span className="text-stone-800 font-sans font-medium">
                    {isResto ? 'Achats marché, provisions & boissons' : 'Achats de marchandises / réapprovisionnement'}
                  </span>
                </div>
                <span className="font-bold text-rose-800 tabular-nums">-{formatPrice(accounting.totalStockPurchases)}</span>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="inline-block w-11 font-bold text-rose-800">62-66</span>
                  <span className="text-stone-800 font-sans font-medium">Charges d&apos;exploitation (Loyer, Énergie, Personnel…)</span>
                </div>
                <span className="font-bold text-rose-800 tabular-nums">-{formatPrice(accounting.totalGeneralExpenses)}</span>
              </div>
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

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => exportSalesToCSV(filteredSales as any, `${activePeriodLabel.replace(/\s+/g, '_')}`, shopName)}
            className="px-3 py-2 bg-white hover:bg-amber-50 border border-amber-300 text-amber-950 rounded-xl font-bold transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-[0.97]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            <span>Excel / CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportAccountingPdf}
            disabled={isGeneratingPdf}
            className="px-3 py-2 bg-white hover:bg-amber-50 border border-amber-300 text-amber-950 rounded-xl font-bold transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-[0.97] disabled:opacity-60"
          >
            {isGeneratingPdf ? (
              <Loader2 className="w-3.5 h-3.5 text-rose-700 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5 text-rose-700" />
            )}
            <span>{isGeneratingPdf ? 'Génération…' : 'Télécharger PDF'}</span>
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
      <PhysicalInventoryModal
        isOpen={showInventoryModal}
        onClose={() => setShowInventoryModal(false)}
        products={products}
        shopId={shopId}
        shopName={shopName}
        isResto={isResto}
        onInventoryApplied={(nextProducts) => setProducts(nextProducts)}
      />
    </div>
  )
}
