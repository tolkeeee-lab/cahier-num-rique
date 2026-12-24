'use client'

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Coffee, CupSoda, CookingPot, Plus, Trash2, Check, AlertTriangle, Sparkles, Search, Package } from 'lucide-react'
import {
  getOfflineProducts,
  saveOfflineProduct,
  deleteOfflineProduct,
  replaceOfflineProducts,
  markProductAsSynced,
  saveOfflineSale,
  markAsSynced,
  generateOfflineId,
  OfflineProduct,
  OfflineSale,
} from '@/lib/offlineDb'
import { getTodayDateString } from '@/lib/dateUtils'
import { broadcastInstantSync } from '@/lib/realtimeSync'
import { formatPrice, getItemPurchaseValue } from '@/components/stock/stockUtils'

interface CafeteriaMenuManagerProps {
  shopId: string
  isEmployee?: boolean
  onRefreshJournal?: () => void
}

type CafeteriaSection = 'carte' | 'boissons' | 'provisions'
type FinancialMode = 'existing' | 'cash' | 'credit'

const STARTER_MENU: Array<{ name: string; price: number }> = [
  { name: 'Café noir', price: 200 },
  { name: 'Café au lait', price: 300 },
  { name: 'Thé', price: 150 },
  { name: 'Pain omelette', price: 400 },
  { name: 'Spaghetti', price: 500 },
]

const STARTER_PROVISIONS: Array<{ name: string; unit: string; qty: number; cost: number; alert: number }> = [
  { name: 'Œufs', unit: 'plateau', qty: 4, cost: 2500, alert: 2 },
  { name: 'Spaghetti', unit: 'paquet', qty: 12, cost: 450, alert: 4 },
  { name: 'Viande', unit: 'kg', qty: 3, cost: 3500, alert: 1 },
  { name: 'Lait concentré', unit: 'boîte', qty: 10, cost: 650, alert: 3 },
  { name: 'Huile cuisine', unit: 'litre', qty: 5, cost: 1300, alert: 2 },
]

export function CafeteriaMenuManager({ shopId, isEmployee = false, onRefreshJournal }: CafeteriaMenuManagerProps) {
  const [section, setSection] = useState<CafeteriaSection>('carte')
  const [products, setProducts] = useState<OfflineProduct[]>([])
  const [search, setSearch] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  // Impact financier à l'ajout / réapprovisionnement (Boissons & Provisions)
  const [financialMode, setFinancialMode] = useState<FinancialMode>('existing')
  const [supplierName, setSupplierName] = useState('')

  // Champs communs
  const [name, setName] = useState('')
  const [unitPrice, setUnitPrice] = useState('')
  const [unitCost, setUnitCost] = useState('')
  const [initialStock, setInitialStock] = useState('')

  // Boissons : achat au pack / carton / casier
  const [buyByPack, setBuyByPack] = useState(true)
  const [packCount, setPackCount] = useState('1')
  const [unitsPerPack, setUnitsPerPack] = useState('12')
  const [packCost, setPackCost] = useState('')
  const [packLabel, setPackLabel] = useState('Pack')

  // Provisions cuisine : achat par carton ou à l'unité + seuil d'alerte
  const [provisionByPack, setProvisionByPack] = useState(true)
  const [provisionPackCount, setProvisionPackCount] = useState('1')
  const [provisionUnitsPerPack, setProvisionUnitsPerPack] = useState('20')
  const [provisionPackCost, setProvisionPackCost] = useState('')
  const [provisionPackLabel, setProvisionPackLabel] = useState('Carton')
  const [provisionUnit, setProvisionUnit] = useState('paquet')
  const [provisionAlert, setProvisionAlert] = useState('4')

  const notify = (msg: string) => {
    setFeedback(msg)
    setTimeout(() => setFeedback(null), 2800)
  }

  const loadProducts = useCallback(async () => {
    if (!shopId) return
    const local = getOfflineProducts(shopId)
    setProducts(local || [])

    try {
      const res = await fetch('/api/stock', { headers: { 'x-shop-id': shopId } })
      if (!res.ok) return
      const data = await res.json()
      if (Array.isArray(data?.products)) {
        const unsynced = (local || []).filter(p => p.is_synced === false)
        const cloudIds = new Set(data.products.map((p: any) => p.id))
        const merged = [
          ...data.products.map((p: any) => ({ ...p, is_synced: true })),
          ...unsynced.filter(u => !cloudIds.has(u.id)),
        ]
        setProducts(merged)
        replaceOfflineProducts(shopId, merged)
      }
    } catch {
      // Hors-ligne : on conserve le cache local
    }
  }, [shopId])

  useEffect(() => {
    loadProducts()
  }, [loadProducts])

  const isProvision = (p: OfflineProduct) => {
    const cat = (p.category || '').toLowerCase()
    return cat.includes('provision') || cat.includes('cuisine')
  }

  const isMenuDish = (p: OfflineProduct) => {
    if (isProvision(p)) return false
    const cat = (p.category || '').toLowerCase()
    if (cat.includes('carte') || cat.includes('plat')) return true
    if (p.stock_tracked === false || p.is_unlimited === true) return true
    // Rattrapage propre pour les plats créés avant ce correctif (0 stock, 0 prix d'achat, hors boisson)
    const qty = Number(p.current_stock ?? p.initial_stock ?? 0)
    const cost = Number(p.unit_cost || 0)
    if (!cat.includes('boisson') && qty === 0 && cost === 0 && Number(p.unit_price || 0) > 0) {
      return true
    }
    return false
  }

  const carteItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products
      .filter(isMenuDish)
      .filter(p => !q || (p.name || '').toLowerCase().includes(q))
  }, [products, search])

  const drinkItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products
      .filter(p => !isMenuDish(p) && !isProvision(p))
      .filter(p => !q || (p.name || '').toLowerCase().includes(q))
  }, [products, search])

  const provisionItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products
      .filter(isProvision)
      .filter(p => !q || (p.name || '').toLowerCase().includes(q))
  }, [products, search])

  const lowStockDrinks = useMemo(
    () => drinkItems.filter(p => (p.current_stock ?? p.initial_stock ?? 0) <= (p.alert_threshold || 5)).length,
    [drinkItems]
  )

  const drinksFinancials = useMemo(() => {
    let purchaseValue = 0
    let salesValue = 0
    let totalBottles = 0
    for (const item of drinkItems) {
      const qty = Math.max(0, Number(item.current_stock ?? item.initial_stock ?? 0))
      if (qty <= 0) continue
      totalBottles += qty
      purchaseValue += getItemPurchaseValue(item as any)
      salesValue += qty * Math.max(0, Number(item.unit_price || 0))
    }
    const expectedProfit = Math.max(0, Math.round(salesValue - purchaseValue))
    const marginPct = salesValue > 0 ? Math.round((expectedProfit / salesValue) * 100) : 0
    return {
      totalBottles,
      purchaseValue: Math.round(purchaseValue),
      salesValue: Math.round(salesValue),
      expectedProfit,
      marginPct,
    }
  }, [drinkItems])

  const lowStockProvisions = useMemo(
    () => provisionItems.filter(p => (p.current_stock ?? p.initial_stock ?? 0) <= (p.alert_threshold || 2)).length,
    [provisionItems]
  )

  const provisionsTotalValue = useMemo(() => {
    let total = 0
    for (const item of provisionItems) {
      const qty = Math.max(0, Number(item.current_stock ?? item.initial_stock ?? 0))
      if (qty > 0) total += getItemPurchaseValue(item as any)
    }
    return Math.round(total)
  }, [provisionItems])

  const recordFinancialPurchase = async (params: {
    itemName: string
    qtyLabel: string
    amount: number
    mode: FinancialMode
    supplier?: string
  }) => {
    const { itemName, qtyLabel, amount, mode, supplier } = params
    if (mode === 'existing' || amount <= 0 || !shopId) return

    const isCredit = mode === 'credit'
    const cleanSupplier = (supplier || '').trim() || 'Fournisseur'
    const now = new Date()
    const timeStr = new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'Africa/Porto-Novo',
      hour: '2-digit',
      minute: '2-digit',
    }).format(now)
    const saleId = generateOfflineId()
    const notesText = isCredit
      ? `Achat Crédit Fournisseur (${cleanSupplier}) : ${itemName} (${qtyLabel})`
      : `Achat Stock Cash : ${itemName} (${qtyLabel})`

    const finSale: OfflineSale = {
      id: saleId,
      shop_id: shopId,
      date: getTodayDateString(),
      time: timeStr,
      client: isCredit ? cleanSupplier : 'Fournisseur',
      articles: [{ name: itemName, quantity: 1, unit_price: amount }],
      total: amount,
      paid: isCredit ? 0 : amount,
      debt: isCredit ? amount : 0,
      status: isCredit ? 'debt' : 'paid',
      type: isCredit ? 'purchase_credit' : 'purchase_cash',
      pen_color: isCredit ? 'purple' : 'green',
      notes: notesText,
      category: 'Approvisionnement Cuisine',
      created_at: now.toISOString(),
      is_synced: false,
    }

    saveOfflineSale(shopId, finSale)
    broadcastInstantSync(shopId, 'sales')
    onRefreshJournal?.()

    try {
      const res = await fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-shop-id': shopId },
        body: JSON.stringify({
          id: saleId,
          shop_id: shopId,
          text: notesText,
          penColor: finSale.pen_color,
          date: finSale.date,
          time: finSale.time,
          category: finSale.category,
          overrideData: {
            total_amount: finSale.total,
            paid_amount: finSale.paid,
            debt_amount: finSale.debt,
            client_name: finSale.client,
            notes: finSale.notes,
            status: finSale.status,
            type: finSale.type,
            articles: finSale.articles,
          },
        }),
      })
      if (res.ok) {
        markAsSynced(shopId, saleId)
        onRefreshJournal?.()
      }
    } catch {
      // Reste synchronisable hors-ligne
    }
  }

  const persistProduct = async (item: OfflineProduct) => {
    saveOfflineProduct(shopId, item)
    setProducts(prev => {
      const exists = prev.some(p => p.id === item.id)
      return exists ? prev.map(p => (p.id === item.id ? item : p)) : [item, ...prev]
    })
    broadcastInstantSync(shopId, 'stock')

    try {
      const res = await fetch('/api/stock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-shop-id': shopId },
        body: JSON.stringify({
          id: item.id,
          name: item.name,
          unit_price: item.unit_price,
          unit_cost: item.unit_cost,
          initial_stock: item.initial_stock,
          alert_threshold: item.alert_threshold,
          category: item.category,
          unit: item.unit || 'unité',
          multiplier: item.multiplier || 1,
          packaging_name: item.packaging_name || '',
          package_cost: item.package_cost || 0,
          stock_tracked: item.stock_tracked,
          is_unlimited: item.is_unlimited,
        }),
      })
      if (res.ok) {
        const saved = await res.json()
        const serverId = saved?.product?.id || item.id
        markProductAsSynced(shopId, item.id, serverId)
      }
    } catch {
      // Reste synchronisable au retour réseau
    }
  }

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanName = name.trim()
    if (!cleanName || !shopId) return

    setIsSaving(true)
    try {
      if (section === 'carte') {
        const priceNum = Math.max(0, Number(unitPrice) || 0)
        if (priceNum <= 0) return
        await persistProduct({
          id: generateOfflineId(),
          shop_id: shopId,
          name: cleanName,
          unit_price: priceNum,
          unit_cost: 0,
          initial_stock: 0,
          current_stock: 0,
          alert_threshold: 0,
          category: 'Carte & Plats',
          unit: 'unité',
          stock_tracked: false,
          is_unlimited: true,
          created_at: new Date().toISOString(),
          is_synced: false,
        })
        notify(`« ${cleanName} » ajouté à la carte.`)
      } else if (section === 'boissons') {
        const priceNum = Math.max(0, Number(unitPrice) || 0)
        if (priceNum <= 0) return

        const mult = buyByPack ? Math.max(1, Number(unitsPerPack) || 12) : 1
        const totalUnits = buyByPack
          ? Math.max(0, Number(packCount) || 1) * mult
          : Math.max(0, Number(initialStock) || 0)
        const pkgCostNum = buyByPack ? Math.max(0, Number(packCost) || 0) : 0
        const computedUnitCost = buyByPack
          ? (pkgCostNum > 0 ? Math.round(pkgCostNum / mult) : 0)
          : Math.max(0, Number(unitCost) || 0)

        await persistProduct({
          id: generateOfflineId(),
          shop_id: shopId,
          name: cleanName,
          unit_price: priceNum,
          unit_cost: computedUnitCost,
          initial_stock: totalUnits,
          current_stock: totalUnits,
          alert_threshold: Math.max(4, Math.round(mult / 2)),
          category: 'Boissons',
          unit: 'bouteille',
          multiplier: mult,
          packaging_name: buyByPack ? packLabel : '',
          package_cost: pkgCostNum,
          stock_tracked: true,
          is_unlimited: false,
          created_at: new Date().toISOString(),
          is_synced: false,
        })
        const totalPurchaseAmount = buyByPack
          ? Math.round(pkgCostNum * Math.max(0, Number(packCount) || 1))
          : Math.round(computedUnitCost * totalUnits)

        await recordFinancialPurchase({
          itemName: cleanName,
          qtyLabel: buyByPack ? `${packCount} ${packLabel.toLowerCase()}(s) • ${totalUnits} btles` : `${totalUnits} btles`,
          amount: totalPurchaseAmount,
          mode: financialMode,
          supplier: supplierName,
        })

        const finSuffix =
          financialMode === 'cash' && totalPurchaseAmount > 0
            ? ` • -${formatPrice(totalPurchaseAmount)} déduits de la caisse`
            : financialMode === 'credit' && totalPurchaseAmount > 0
            ? ` • +${formatPrice(totalPurchaseAmount)} en dette fournisseur`
            : ''

        notify(
          (buyByPack
            ? `« ${cleanName} » ajouté (${totalUnits} btles)`
            : `« ${cleanName} » ajouté au frigo`) + finSuffix
        )
      } else {
        // Provisions cuisine (spaghetti en carton de 20, œufs, viande, lait, huile...)
        const mult = provisionByPack ? Math.max(1, Number(provisionUnitsPerPack) || 20) : 1
        const totalQty = provisionByPack
          ? Math.max(0, Number(provisionPackCount) || 1) * mult
          : Math.max(0, Number(initialStock) || 0)
        const pkgCostNum = provisionByPack ? Math.max(0, Number(provisionPackCost) || 0) : 0
        const computedUnitCost = provisionByPack
          ? (pkgCostNum > 0 ? Math.round(pkgCostNum / mult) : 0)
          : Math.max(0, Number(unitCost) || 0)
        const alertNum = Math.max(1, Number(provisionAlert) || (provisionByPack ? Math.max(2, Math.round(mult / 4)) : 2))

        await persistProduct({
          id: generateOfflineId(),
          shop_id: shopId,
          name: cleanName,
          unit_price: 0,
          unit_cost: computedUnitCost,
          initial_stock: totalQty,
          current_stock: totalQty,
          alert_threshold: alertNum,
          category: 'Provisions Cuisine',
          unit: provisionUnit || 'paquet',
          multiplier: mult,
          packaging_name: provisionByPack ? provisionPackLabel : '',
          package_cost: pkgCostNum,
          stock_tracked: true,
          is_unlimited: false,
          created_at: new Date().toISOString(),
          is_synced: false,
        })

        const totalPurchaseAmount = provisionByPack
          ? Math.round(pkgCostNum * Math.max(0, Number(provisionPackCount) || 1))
          : Math.round(computedUnitCost * totalQty)

        await recordFinancialPurchase({
          itemName: cleanName,
          qtyLabel: provisionByPack ? `${provisionPackCount} ${provisionPackLabel.toLowerCase()}(s) • ${totalQty} ${provisionUnit}s` : `${totalQty} ${provisionUnit}`,
          amount: totalPurchaseAmount,
          mode: financialMode,
          supplier: supplierName,
        })

        const finSuffix =
          financialMode === 'cash' && totalPurchaseAmount > 0
            ? ` • -${formatPrice(totalPurchaseAmount)} déduits de la caisse`
            : financialMode === 'credit' && totalPurchaseAmount > 0
            ? ` • +${formatPrice(totalPurchaseAmount)} en dette fournisseur`
            : ''

        notify(
          (provisionByPack
            ? `« ${cleanName} » ajouté (${totalQty} ${provisionUnit}s)`
            : `« ${cleanName} » (${totalQty} ${provisionUnit}) ajouté`) + finSuffix
        )
      }

      setName('')
      setUnitPrice('')
      setUnitCost('')
      setInitialStock('')
      setPackCost('')
      setProvisionPackCost('')
    } finally {
      setIsSaving(false)
    }
  }

  const handleSeedStarterMenu = async () => {
    if (!shopId || isSaving) return
    setIsSaving(true)
    try {
      const existingNames = new Set(products.map(p => (p.name || '').trim().toLowerCase()))
      let added = 0
      for (const item of STARTER_MENU) {
        if (existingNames.has(item.name.toLowerCase())) continue
        await persistProduct({
          id: generateOfflineId(),
          shop_id: shopId,
          name: item.name,
          unit_price: item.price,
          unit_cost: 0,
          initial_stock: 0,
          current_stock: 0,
          alert_threshold: 0,
          category: 'Carte & Plats',
          unit: 'unité',
          stock_tracked: false,
          is_unlimited: true,
          created_at: new Date().toISOString(),
          is_synced: false,
        })
        added++
      }
      notify(added > 0 ? `${added} plats types ajoutés à la carte.` : 'La carte type est déjà présente.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleSeedStarterProvisions = async () => {
    if (!shopId || isSaving) return
    setIsSaving(true)
    try {
      const existingNames = new Set(products.map(p => (p.name || '').trim().toLowerCase()))
      let added = 0
      for (const item of STARTER_PROVISIONS) {
        if (existingNames.has(item.name.toLowerCase())) continue
        await persistProduct({
          id: generateOfflineId(),
          shop_id: shopId,
          name: item.name,
          unit_price: 0,
          unit_cost: item.cost,
          initial_stock: item.qty,
          current_stock: item.qty,
          alert_threshold: item.alert,
          category: 'Provisions Cuisine',
          unit: item.unit,
          stock_tracked: true,
          is_unlimited: false,
          created_at: new Date().toISOString(),
          is_synced: false,
        })
        added++
      }
      notify(added > 0 ? `${added} provisions cuisine pré-remplies.` : 'Les provisions types sont déjà présentes.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async (item: OfflineProduct) => {
    deleteOfflineProduct(shopId, item.id)
    setProducts(prev => prev.filter(p => p.id !== item.id))
    broadcastInstantSync(shopId, 'stock')

    try {
      await fetch(`/api/stock?id=${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
        headers: { 'x-shop-id': shopId },
      })
    } catch {}
    notify(`« ${item.name} » retiré.`)
  }

  const handleQuickStockDelta = async (item: OfflineProduct, delta: number, label?: string, deductIfPurchase = false) => {
    const nextQty = Math.max(0, (item.current_stock ?? item.initial_stock ?? 0) + delta)
    const updated: OfflineProduct = {
      ...item,
      current_stock: nextQty,
      initial_stock: nextQty,
      is_synced: false,
    }
    saveOfflineProduct(shopId, updated)
    setProducts(prev => prev.map(p => (p.id === item.id ? updated : p)))
    broadcastInstantSync(shopId, 'stock')

    try {
      await fetch('/api/stock/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-shop-id': shopId },
        body: JSON.stringify({
          productId: item.id,
          quantity: Math.abs(delta),
          type: delta >= 0 ? 'in' : 'out',
          reason: 'inventory_correction',
          notes: label || 'Ajustement rapide cafétéria',
        }),
      })
    } catch {}

    // Si réapprovisionnement +1 Carton / Pack et mode caisse ou crédit actif → déduction automatique !
    if (deductIfPurchase && delta > 0 && financialMode !== 'existing') {
      const mult = Number(item.multiplier || 1)
      const pkgCost = Number(item.package_cost || 0)
      const amount = mult > 1 && pkgCost > 0
        ? Math.round(pkgCost * (delta / mult))
        : Math.round(Number(item.unit_cost || 0) * delta)
      if (amount > 0) {
        await recordFinancialPurchase({
          itemName: item.name,
          qtyLabel: label || `+${delta} ${item.unit || 'unités'}`,
          amount,
          mode: financialMode,
          supplier: supplierName,
        })
        notify(
          financialMode === 'cash'
            ? `+1 ${item.packaging_name || 'Carton'} ${item.name} • -${formatPrice(amount)} déduits de la caisse`
            : `+1 ${item.packaging_name || 'Carton'} ${item.name} • +${formatPrice(amount)} en dette fournisseur`
        )
      }
    }
  }

  const computedPreviewQty = Math.max(0, Number(packCount) || 0) * Math.max(1, Number(unitsPerPack) || 1)
  const computedPreviewUnitCost =
    Number(packCost) > 0 && Number(unitsPerPack) > 0
      ? Math.round(Number(packCost) / Number(unitsPerPack))
      : 0
  const computedPreviewUnitProfit =
    computedPreviewUnitCost > 0 && Number(unitPrice) > 0
      ? Math.round(Number(unitPrice) - computedPreviewUnitCost)
      : 0
  const computedPreviewPackProfit =
    computedPreviewUnitProfit !== 0 && Number(unitsPerPack) > 0
      ? Math.round(computedPreviewUnitProfit * Number(unitsPerPack))
      : 0

  const provPreviewQty = Math.max(0, Number(provisionPackCount) || 0) * Math.max(1, Number(provisionUnitsPerPack) || 1)
  const provPreviewUnitCost =
    Number(provisionPackCost) > 0 && Number(provisionUnitsPerPack) > 0
      ? Math.round(Number(provisionPackCost) / Number(provisionUnitsPerPack))
      : 0

  const currentFormPurchaseTotal =
    section === 'boissons'
      ? (buyByPack
          ? Math.round((Number(packCost) || 0) * Math.max(0, Number(packCount) || 0))
          : Math.round((Number(unitCost) || 0) * Math.max(0, Number(initialStock) || 0)))
      : section === 'provisions'
      ? (provisionByPack
          ? Math.round((Number(provisionPackCost) || 0) * Math.max(0, Number(provisionPackCount) || 0))
          : Math.round((Number(unitCost) || 0) * Math.max(0, Number(initialStock) || 0)))
      : 0

  return (
    <div className="p-3 sm:p-5 bg-[#faf5e8] min-h-full space-y-4 font-sans text-stone-900 pb-10">
      {/* Entête & 3 Sous-onglets : Carte / Boissons / Provisions */}
      <div className="bg-white border border-amber-300/80 rounded-2xl p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-amber-950 font-mono flex items-center gap-2">
            <Coffee className="w-5 h-5 text-emerald-800" strokeWidth={1.75} />
            <span>Menu, Boissons &amp; Provisions (Cafétéria / Resto)</span>
          </h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Plats sans stock négatif • Boissons par carton/pack au frigo • Réserve provisions cuisine (œufs, spaghetti, viande…)
          </p>
        </div>

        <div className="flex items-center gap-1 bg-amber-100/80 p-1 rounded-xl border border-amber-300 font-mono text-xs flex-wrap">
          <button
            type="button"
            onClick={() => setSection('carte')}
            className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer active:scale-[0.97] ${
              section === 'carte' ? 'bg-[#064e3b] text-[#f59e0b] shadow-xs' : 'text-amber-950 hover:bg-amber-200/70'
            }`}
          >
            <Coffee className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>La Carte ({carteItems.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSection('boissons')}
            className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer active:scale-[0.97] ${
              section === 'boissons' ? 'bg-[#064e3b] text-[#f59e0b] shadow-xs' : 'text-amber-950 hover:bg-amber-200/70'
            }`}
          >
            <CupSoda className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Boissons ({drinkItems.length})</span>
            {lowStockDrinks > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                {lowStockDrinks}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSection('provisions')}
            className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer active:scale-[0.97] ${
              section === 'provisions' ? 'bg-[#064e3b] text-[#f59e0b] shadow-xs' : 'text-amber-950 hover:bg-amber-200/70'
            }`}
          >
            <CookingPot className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Provisions ({provisionItems.length})</span>
            {lowStockProvisions > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                {lowStockProvisions}
              </span>
            )}
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-mono font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-700 flex-shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Formulaire d'ajout selon la section */}
      {!isEmployee && (
        <form onSubmit={handleAdd} className="bg-white border border-amber-300/80 rounded-2xl p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-mono font-bold uppercase text-amber-950">
              {section === 'carte'
                ? 'Ajouter un plat ou café à la carte (sans stock)'
                : section === 'boissons'
                ? 'Ajouter une boisson (achat par carton/pack ou à l’unité)'
                : 'Ajouter une provision en réserve cuisine (œufs, spaghetti, viande…)'}
            </span>

            {section === 'carte' && carteItems.length === 0 && (
              <button
                type="button"
                onClick={handleSeedStarterMenu}
                disabled={isSaving}
                className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer active:scale-[0.97]"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-700" strokeWidth={1.75} />
                <span>Pré-remplir carte Cafétéria type</span>
              </button>
            )}

            {section === 'provisions' && (
              <div className="flex items-center gap-2 flex-wrap">
                {provisionItems.length === 0 && (
                  <button
                    type="button"
                    onClick={handleSeedStarterProvisions}
                    disabled={isSaving}
                    className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer active:scale-[0.97]"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-700" strokeWidth={1.75} />
                    <span>Pré-remplir provisions types</span>
                  </button>
                )}
                <div className="flex items-center gap-1 bg-stone-100 p-0.5 rounded-lg border border-stone-200 text-[11px] font-mono">
                  <button
                    type="button"
                    onClick={() => setProvisionByPack(true)}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                      provisionByPack ? 'bg-[#064e3b] text-white' : 'text-stone-600'
                    }`}
                  >
                    Par Carton / Sac
                  </button>
                  <button
                    type="button"
                    onClick={() => setProvisionByPack(false)}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                      !provisionByPack ? 'bg-[#064e3b] text-white' : 'text-stone-600'
                    }`}
                  >
                    À l&apos;unité / kg
                  </button>
                </div>
              </div>
            )}

            {section === 'boissons' && (
              <div className="flex items-center gap-1 bg-stone-100 p-0.5 rounded-lg border border-stone-200 text-[11px] font-mono">
                <button
                  type="button"
                  onClick={() => setBuyByPack(true)}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    buyByPack ? 'bg-[#064e3b] text-white' : 'text-stone-600'
                  }`}
                >
                  Par Carton / Pack
                </button>
                <button
                  type="button"
                  onClick={() => setBuyByPack(false)}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    !buyByPack ? 'bg-[#064e3b] text-white' : 'text-stone-600'
                  }`}
                >
                  À l&apos;unité
                </button>
              </div>
            )}
          </div>

          {section === 'carte' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ex: Café au lait, Pain omelette, Spaghetti..."
                className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs sm:text-sm font-semibold text-stone-900 focus:outline-none focus:border-amber-500"
                required
              />
              <input
                type="number"
                min={1}
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                placeholder="Prix de vente (F)"
                className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs sm:text-sm font-mono font-semibold text-stone-900 focus:outline-none focus:border-amber-500"
                required
              />
              <button
                type="submit"
                disabled={isSaving || !name.trim() || !unitPrice}
                className="px-4 py-2 bg-[#064e3b] hover:bg-[#075e47] text-[#f59e0b] text-xs sm:text-sm font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.97] disabled:opacity-50"
              >
                <Plus className="w-4 h-4" strokeWidth={2} />
                <span>Ajouter à la carte</span>
              </button>
            </div>
          )}

          {section === 'boissons' && (
            <div className="space-y-2.5">
              <div className={`grid gap-2.5 ${buyByPack ? 'grid-cols-1 sm:grid-cols-6' : 'grid-cols-1 sm:grid-cols-5'}`}>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="ex: Eau Possotomè, Youki..."
                  className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs sm:text-sm font-semibold text-stone-900 focus:outline-none focus:border-amber-500"
                  required
                />

                {buyByPack ? (
                  <>
                    <select
                      value={packLabel}
                      onChange={(e) => setPackLabel(e.target.value)}
                      className="px-2.5 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs font-mono font-semibold text-stone-900 cursor-pointer"
                    >
                      <option value="Pack">Pack</option>
                      <option value="Carton">Carton</option>
                      <option value="Casier">Casier</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={packCount}
                      onChange={(e) => setPackCount(e.target.value)}
                      placeholder="Nb cartons/packs"
                      className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs font-mono font-semibold text-stone-900"
                      title="Nombre de cartons/packs"
                    />
                    <input
                      type="number"
                      min={1}
                      value={unitsPerPack}
                      onChange={(e) => setUnitsPerPack(e.target.value)}
                      placeholder="Btles / carton (ex: 12)"
                      className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs font-mono font-semibold text-stone-900"
                      title="Nombre de bouteilles par carton/pack"
                    />
                    <input
                      type="number"
                      min={0}
                      value={packCost}
                      onChange={(e) => setPackCost(e.target.value)}
                      placeholder="Prix 1 carton (F)"
                      className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs font-mono font-semibold text-stone-900"
                    />
                  </>
                ) : (
                  <>
                    <input
                      type="number"
                      min={0}
                      value={initialStock}
                      onChange={(e) => setInitialStock(e.target.value)}
                      placeholder="Qté au frigo"
                      className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs font-mono font-semibold text-stone-900"
                    />
                    <input
                      type="number"
                      min={0}
                      value={unitCost}
                      onChange={(e) => setUnitCost(e.target.value)}
                      placeholder="Prix achat (F)"
                      className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs font-mono font-semibold text-stone-900"
                    />
                  </>
                )}

                <input
                  type="number"
                  min={1}
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  placeholder="Vente 1 btle (F)"
                  className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs font-mono font-semibold text-stone-900"
                  required
                />
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                {buyByPack ? (
                  <span className="text-[11px] font-mono text-emerald-900 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                    = <strong>{computedPreviewQty} btles</strong>
                    {computedPreviewUnitCost > 0 && ` • Revient ${formatPrice(computedPreviewUnitCost)}/btle`}
                    {computedPreviewUnitProfit > 0 && (
                      <> • Gain : <strong>+{formatPrice(computedPreviewUnitProfit)}/btle</strong> (+{formatPrice(computedPreviewPackProfit)}/{packLabel.toLowerCase()})</>
                    )}
                  </span>
                ) : (
                  <span className="text-[11px] font-mono text-stone-500">Suivi unitaire direct au frigo</span>
                )}

                <button
                  type="submit"
                  disabled={isSaving || !name.trim() || !unitPrice}
                  className="px-4 py-2 bg-[#064e3b] hover:bg-[#075e47] text-[#f59e0b] text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer active:scale-[0.97] disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" strokeWidth={2} />
                  <span>Ajouter au frigo</span>
                </button>
              </div>
            </div>
          )}

          {section === 'provisions' && (
            <div className="space-y-2.5">
              <div className={`grid gap-2.5 ${provisionByPack ? 'grid-cols-1 sm:grid-cols-6' : 'grid-cols-1 sm:grid-cols-5'}`}>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="ex: Spaghetti, Œufs, Lait, Viande..."
                  className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs sm:text-sm font-semibold text-stone-900"
                  required
                />

                {provisionByPack ? (
                  <>
                    <select
                      value={provisionPackLabel}
                      onChange={(e) => setProvisionPackLabel(e.target.value)}
                      className="px-2.5 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs font-mono font-semibold text-stone-900 cursor-pointer"
                    >
                      <option value="Carton">Carton</option>
                      <option value="Sac">Sac</option>
                      <option value="Pack">Pack</option>
                      <option value="Bidon">Bidon</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={provisionPackCount}
                      onChange={(e) => setProvisionPackCount(e.target.value)}
                      placeholder="Nb cartons (ex: 1)"
                      className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs font-mono font-semibold text-stone-900"
                      title="Nombre de cartons/sacs achetés"
                    />
                    <input
                      type="number"
                      min={1}
                      value={provisionUnitsPerPack}
                      onChange={(e) => setProvisionUnitsPerPack(e.target.value)}
                      placeholder="Contenu (ex: 20)"
                      className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs font-mono font-semibold text-stone-900"
                      title="Nombre d'unités dans 1 carton"
                    />
                    <select
                      value={provisionUnit}
                      onChange={(e) => setProvisionUnit(e.target.value)}
                      className="px-2.5 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs font-mono font-semibold text-stone-900 cursor-pointer"
                    >
                      <option value="paquet">paquet(s)</option>
                      <option value="boîte">boîte(s)</option>
                      <option value="plateau">plateau(x)</option>
                      <option value="kg">kg</option>
                      <option value="litre">litre(s)</option>
                      <option value="pièce">pièce(s)</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      value={provisionPackCost}
                      onChange={(e) => setProvisionPackCost(e.target.value)}
                      placeholder="Prix 1 carton (ex: 7000)"
                      className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs font-mono font-semibold text-stone-900"
                    />
                  </>
                ) : (
                  <>
                    <input
                      type="number"
                      min={0}
                      value={initialStock}
                      onChange={(e) => setInitialStock(e.target.value)}
                      placeholder="Qté en réserve"
                      className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs font-mono font-semibold text-stone-900"
                      required
                    />
                    <select
                      value={provisionUnit}
                      onChange={(e) => setProvisionUnit(e.target.value)}
                      className="px-2.5 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs font-mono font-semibold text-stone-900 cursor-pointer"
                    >
                      <option value="plateau">plateau(x)</option>
                      <option value="kg">kg</option>
                      <option value="paquet">paquet(s)</option>
                      <option value="boîte">boîte(s)</option>
                      <option value="litre">litre(s)</option>
                      <option value="sac">sac(s)</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      value={unitCost}
                      onChange={(e) => setUnitCost(e.target.value)}
                      placeholder="Prix achat (F)"
                      className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs font-mono font-semibold text-stone-900"
                    />
                    <input
                      type="number"
                      min={1}
                      value={provisionAlert}
                      onChange={(e) => setProvisionAlert(e.target.value)}
                      placeholder="Alerte min"
                      className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs font-mono font-semibold text-stone-900"
                      title="Seuil d'alerte pour racheter"
                    />
                  </>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                {provisionByPack ? (
                  <span className="text-[11px] font-mono text-emerald-900 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                    = <strong>{provPreviewQty} {provisionUnit}s</strong> en réserve
                    {provPreviewUnitCost > 0 && ` • Revient : ${formatPrice(provPreviewUnitCost)} / ${provisionUnit}`}
                  </span>
                ) : (
                  <span className="text-[11px] font-mono text-stone-500">Suivi direct en {provisionUnit}</span>
                )}

                <button
                  type="submit"
                  disabled={isSaving || !name.trim() || (!provisionByPack && initialStock === '')}
                  className="px-4 py-2 bg-[#064e3b] hover:bg-[#075e47] text-[#f59e0b] text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer active:scale-[0.97] disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" strokeWidth={2} />
                  <span>Ajouter aux provisions</span>
                </button>
              </div>
            </div>
          )}

          {/* Sélecteur Impact Caisse (Boissons & Provisions) */}
          {(section === 'boissons' || section === 'provisions') && (
            <div className="pt-2.5 border-t border-amber-200/80 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-mono font-bold text-amber-950 uppercase">
                  Impact caisse à l&apos;ajout / +1 Carton :
                </span>
                <div className="flex items-center gap-1.5 flex-wrap font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={() => setFinancialMode('existing')}
                    className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer active:scale-[0.97] ${
                      financialMode === 'existing'
                        ? 'bg-stone-800 text-white border-stone-800'
                        : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                    }`}
                  >
                    Déjà en réserve (0 F)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFinancialMode('cash')}
                    className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer active:scale-[0.97] ${
                      financialMode === 'cash'
                        ? 'bg-emerald-800 text-white border-emerald-900'
                        : 'bg-white text-emerald-900 border-emerald-300 hover:bg-emerald-50'
                    }`}
                  >
                    Déduire caisse{currentFormPurchaseTotal > 0 ? ` (-${formatPrice(currentFormPurchaseTotal)})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFinancialMode('credit')}
                    className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer active:scale-[0.97] ${
                      financialMode === 'credit'
                        ? 'bg-purple-800 text-white border-purple-900'
                        : 'bg-white text-purple-900 border-purple-300 hover:bg-purple-50'
                    }`}
                  >
                    Crédit fournisseur
                  </button>
                </div>
              </div>

              {financialMode === 'credit' && (
                <input
                  type="text"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="Nom du fournisseur (ex: Grossiste MHF, Boulangerie...)"
                  className="w-full sm:w-80 px-3 py-1.5 bg-purple-50/60 border border-purple-300 rounded-lg text-xs font-semibold text-stone-900 focus:outline-none focus:border-purple-500"
                />
              )}
            </div>
          )}
        </form>
      )}

      {/* Recherche rapide */}
      <div className="relative">
        <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            section === 'carte'
              ? 'Rechercher un plat ou café...'
              : section === 'boissons'
              ? 'Rechercher une boisson au frigo...'
              : 'Rechercher une provision cuisine (œufs, spaghetti, viande)...'
          }
          className="w-full pl-10 pr-4 py-2.5 bg-white border border-amber-300/80 rounded-xl text-xs sm:text-sm text-stone-900 placeholder-stone-400 focus:outline-none focus:border-amber-500"
        />
      </div>

      {/* SECTION 1 : LA CARTE */}
      {section === 'carte' && (
        carteItems.length === 0 ? (
          <div className="bg-white border border-amber-200 rounded-2xl p-8 text-center space-y-2">
            <Coffee className="w-8 h-8 text-amber-700/60 mx-auto" strokeWidth={1.5} />
            <p className="text-sm font-semibold text-stone-800">Votre carte est encore vide</p>
            <p className="text-xs text-stone-500">
              Ajoutez vos cafés, omelettes, spaghettis et plats (Nom + Prix uniquement, sans gestion de stock).
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {carteItems.map((item) => (
              <div
                key={item.id}
                className="bg-white border border-amber-200 rounded-xl p-3.5 flex items-center justify-between gap-2 shadow-2xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-stone-900 truncate">{item.name}</div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="font-mono font-bold text-sm text-emerald-800 tabular-nums">
                      {formatPrice(item.unit_price)}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                      Sans stock
                    </span>
                  </div>
                </div>
                {!isEmployee && (
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    className="p-2 rounded-lg text-stone-400 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer active:scale-[0.97]"
                    title="Retirer de la carte"
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {/* SECTION 2 : BOISSONS & FRIGO (avec rentabilité exacte & boutons +1 Pack / Carton) */}
      {section === 'boissons' && (
        drinkItems.length === 0 ? (
          <div className="bg-white border border-amber-200 rounded-2xl p-8 text-center space-y-2">
            <CupSoda className="w-8 h-8 text-emerald-700/60 mx-auto" strokeWidth={1.5} />
            <p className="text-sm font-semibold text-stone-800">Aucune boisson suivie au frigo</p>
            <p className="text-xs text-stone-500">
              Ajoutez vos cartons/packs de boissons (Eau, Jus, Soda, Bière) — les bouteilles et votre bénéfice exact sont calculés automatiquement.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Bilan Rentabilité Fixe des Boissons au Frigo */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 font-mono">
              <div className="p-3 rounded-xl bg-white border border-amber-200">
                <div className="text-[10px] uppercase font-bold text-stone-500">Coût stock frigo ({drinksFinancials.totalBottles} btles)</div>
                <div className="text-base font-bold text-stone-900 tabular-nums mt-0.5">{formatPrice(drinksFinancials.purchaseValue)}</div>
              </div>
              <div className="p-3 rounded-xl bg-blue-50/80 border border-blue-200">
                <div className="text-[10px] uppercase font-bold text-blue-800">Revente attendue (CA frigo)</div>
                <div className="text-base font-bold text-blue-950 tabular-nums mt-0.5">{formatPrice(drinksFinancials.salesValue)}</div>
              </div>
              <div className="p-3 rounded-xl bg-[#064e3b] text-white">
                <div className="text-[10px] uppercase font-bold text-emerald-200 flex items-center justify-between">
                  <span>Bénéfice net boissons</span>
                  {drinksFinancials.marginPct > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-[#f59e0b] text-stone-950 text-[10px] font-extrabold">
                      {drinksFinancials.marginPct}% marge
                    </span>
                  )}
                </div>
                <div className="text-base font-bold text-[#fbbf24] tabular-nums mt-0.5">+{formatPrice(drinksFinancials.expectedProfit)}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {drinkItems.map((item) => {
              const qty = item.current_stock ?? item.initial_stock ?? 0
              const isLow = qty <= (item.alert_threshold || 5)
              const mult = Number(item.multiplier || 1)
              const pkgName = item.packaging_name || 'Pack'
              const fullPacks = mult > 1 ? Math.floor(qty / mult) : 0
              const looseUnits = mult > 1 ? qty % mult : qty
              const unitProfit = item.unit_cost > 0 ? Math.round((item.unit_price || 0) - item.unit_cost) : 0
              const packProfit = mult > 1 && unitProfit !== 0 ? Math.round(unitProfit * mult) : 0
              const stockProfit = item.unit_cost > 0 ? Math.max(0, Math.round(qty * (item.unit_price || 0) - getItemPurchaseValue(item as any))) : 0
              return (
                <div
                  key={item.id}
                  className={`rounded-xl p-3.5 border flex flex-col gap-2.5 shadow-2xs ${
                    isLow ? 'bg-rose-50/70 border-rose-200' : 'bg-white border-amber-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-stone-900 truncate flex items-center gap-1.5">
                        <span>{item.name}</span>
                        {isLow && <AlertTriangle className="w-3.5 h-3.5 text-rose-600 flex-shrink-0" />}
                      </div>
                      <div className="text-[11px] font-mono text-stone-600 mt-0.5 tabular-nums">
                        Vente : <strong className="text-emerald-900">{formatPrice(item.unit_price)}</strong>
                        {item.unit_cost > 0 && ` • Achat : ${formatPrice(item.unit_cost)}`}
                        {mult > 1 && ` • ${pkgName} de ${mult}`}
                      </div>
                      {unitProfit > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap mt-1">
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 tabular-nums">
                            Gain : +{formatPrice(unitProfit)}/btle
                            {packProfit > 0 ? ` (+${formatPrice(packProfit)}/${pkgName.toLowerCase()})` : ''}
                          </span>
                          {qty > 0 && (
                            <span className="text-[10px] font-mono font-semibold text-stone-600 tabular-nums">
                              Stock : +{formatPrice(stockProfit)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-lg font-mono text-xs font-bold tabular-nums flex-shrink-0 ${
                        isLow ? 'bg-rose-100 text-rose-800 border border-rose-300' : 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                      }`}
                    >
                      {qty} btles{mult > 1 ? ` (${fullPacks} ${pkgName.toLowerCase()}${fullPacks > 1 ? 's' : ''}${looseUnits > 0 ? ` + ${looseUnits}` : ''})` : ''}
                    </span>
                  </div>

                  {!isEmployee && (
                    <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-stone-200/70 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleQuickStockDelta(item, -1, 'Sortie 1 bouteille')}
                          className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 font-mono font-bold text-xs cursor-pointer active:scale-[0.95]"
                        >
                          −1
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickStockDelta(item, 1, 'Ajout 1 bouteille')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 font-mono font-bold text-xs cursor-pointer active:scale-[0.95]"
                        >
                          +1
                        </button>
                        {mult > 1 && (
                          <button
                            type="button"
                            onClick={() => handleQuickStockDelta(item, mult, `Réappro +1 ${pkgName} (${mult} btles)`, true)}
                            className="px-2.5 py-1 rounded-lg bg-[#064e3b] hover:bg-[#075e47] text-[#f59e0b] font-mono font-semibold text-xs flex items-center gap-1 cursor-pointer active:scale-[0.95]"
                          >
                            <Package className="w-3 h-3" />
                            <span>+1 {pkgName} ({mult})</span>
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Supprimer"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
            </div>
          </div>
        )
      )}

      {/* SECTION 3 : PROVISIONS CUISINE (Cartons de spaghetti, œufs, viande, lait, huile...) */}
      {section === 'provisions' && (
        provisionItems.length === 0 ? (
          <div className="bg-white border border-amber-200 rounded-2xl p-8 text-center space-y-2">
            <CookingPot className="w-8 h-8 text-amber-700/60 mx-auto" strokeWidth={1.5} />
            <p className="text-sm font-semibold text-stone-800">Aucune provision cuisine enregistrée</p>
            <p className="text-xs text-stone-500">
              Enregistrez vos cartons de spaghetti (ex: 1 carton de 20 à 7 000 F), plateaux d&apos;œufs, viande, lait et huile pour contrôler la cuisine.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {provisionsTotalValue > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 flex items-center justify-between font-mono text-xs">
                <span className="font-bold text-amber-950 uppercase">Valeur totale de la réserve cuisine</span>
                <span className="text-sm font-bold text-emerald-900 tabular-nums">{formatPrice(provisionsTotalValue)}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {provisionItems.map((item) => {
                const qty = item.current_stock ?? item.initial_stock ?? 0
                const unit = item.unit || 'paquet'
                const mult = Number(item.multiplier || 1)
                const pkgName = item.packaging_name || 'Carton'
                const fullPacks = mult > 1 ? Math.floor(qty / mult) : 0
                const looseUnits = mult > 1 ? qty % mult : qty
                const isLow = qty <= (item.alert_threshold || 2)
                const stockVal = Math.round(getItemPurchaseValue(item as any))
                return (
                  <div
                    key={item.id}
                    className={`rounded-xl p-3.5 border flex flex-col gap-2.5 shadow-2xs ${
                      isLow ? 'bg-rose-50/75 border-rose-300' : 'bg-white border-amber-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-stone-900 truncate flex items-center gap-1.5">
                          <span>{item.name}</span>
                          {isLow && (
                            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-rose-600 text-white">
                              À racheter
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-stone-600 mt-0.5 tabular-nums">
                          {item.unit_cost > 0 ? `${formatPrice(item.unit_cost)} / ${unit}` : 'Réserve cuisine'}
                          {mult > 1 && ` • ${pkgName} de ${mult}`}
                          {stockVal > 0 && ` • Valeur : ${formatPrice(stockVal)}`}
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-lg font-mono text-xs font-bold tabular-nums flex-shrink-0 ${
                          isLow ? 'bg-rose-100 text-rose-800 border border-rose-300' : 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                        }`}
                      >
                        {qty} {unit}{qty > 1 && !unit.endsWith('s') && unit !== 'kg' ? 's' : ''}
                        {mult > 1 ? ` (${fullPacks} ${pkgName.toLowerCase()}${fullPacks > 1 ? 's' : ''}${looseUnits > 0 ? ` + ${looseUnits}` : ''})` : ''}
                      </span>
                    </div>

                    {!isEmployee && (
                      <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-stone-200/70 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleQuickStockDelta(item, -1, `Sortie cuisine : 1 ${unit} ${item.name}`)}
                            className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 font-mono font-bold text-xs cursor-pointer active:scale-[0.95]"
                            title={`Sortir 1 ${unit} pour la cuisine`}
                          >
                            −1 {unit}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickStockDelta(item, 1, `Entrée marché : +1 ${unit} ${item.name}`)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 font-mono font-bold text-xs cursor-pointer active:scale-[0.95]"
                          >
                            +1
                          </button>
                          {mult > 1 && (
                            <button
                              type="button"
                              onClick={() => handleQuickStockDelta(item, mult, `Réappro +1 ${pkgName} (${mult} ${unit}s)`, true)}
                              className="px-2.5 py-1 rounded-lg bg-[#064e3b] hover:bg-[#075e47] text-[#f59e0b] font-mono font-semibold text-xs flex items-center gap-1 cursor-pointer active:scale-[0.95]"
                            >
                              <Package className="w-3 h-3" />
                              <span>+1 {pkgName} ({mult})</span>
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="p-1.5 rounded-lg text-stone-400 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Supprimer"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )
      )}
    </div>
  )
}
