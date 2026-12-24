'use client'

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { Coffee, CupSoda, Plus, Trash2, Check, AlertTriangle, Sparkles, Search } from 'lucide-react'
import {
  getOfflineProducts,
  saveOfflineProduct,
  deleteOfflineProduct,
  replaceOfflineProducts,
  markProductAsSynced,
  generateOfflineId,
  OfflineProduct,
} from '@/lib/offlineDb'
import { broadcastInstantSync } from '@/lib/realtimeSync'
import { formatPrice } from '@/components/stock/stockUtils'

interface CafeteriaMenuManagerProps {
  shopId: string
  isEmployee?: boolean
}

const STARTER_MENU: Array<{ name: string; price: number }> = [
  { name: 'Café noir', price: 200 },
  { name: 'Café au lait', price: 300 },
  { name: 'Thé', price: 150 },
  { name: 'Pain omelette', price: 400 },
  { name: 'Spaghetti', price: 500 },
]

export function CafeteriaMenuManager({ shopId, isEmployee = false }: CafeteriaMenuManagerProps) {
  const [section, setSection] = useState<'carte' | 'boissons'>('carte')
  const [products, setProducts] = useState<OfflineProduct[]>([])
  const [search, setSearch] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  // Formulaire rapide
  const [name, setName] = useState('')
  const [unitPrice, setUnitPrice] = useState('')
  const [unitCost, setUnitCost] = useState('')
  const [initialStock, setInitialStock] = useState('')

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
      // Mode hors-ligne : on conserve le cache local
    }
  }, [shopId])

  useEffect(() => {
    loadProducts()
  }, [loadProducts])

  const isMenuDish = (p: OfflineProduct) => p.stock_tracked === false || p.is_unlimited === true

  const carteItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products
      .filter(isMenuDish)
      .filter(p => !q || (p.name || '').toLowerCase().includes(q))
  }, [products, search])

  const drinkItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products
      .filter(p => !isMenuDish(p))
      .filter(p => !q || (p.name || '').toLowerCase().includes(q))
  }, [products, search])

  const lowStockDrinks = useMemo(
    () => drinkItems.filter(p => (p.current_stock ?? p.initial_stock ?? 0) <= (p.alert_threshold || 5)).length,
    [drinkItems]
  )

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
    const priceNum = Math.max(0, Number(unitPrice) || 0)
    if (!cleanName || priceNum <= 0 || !shopId) return

    setIsSaving(true)
    try {
      const isCarte = section === 'carte'
      const qtyNum = isCarte ? 0 : Math.max(0, Number(initialStock) || 0)
      const costNum = isCarte ? 0 : Math.max(0, Number(unitCost) || 0)

      const newItem: OfflineProduct = {
        id: generateOfflineId(),
        shop_id: shopId,
        name: cleanName,
        unit_price: priceNum,
        unit_cost: costNum,
        initial_stock: qtyNum,
        current_stock: qtyNum,
        alert_threshold: isCarte ? 0 : 5,
        category: isCarte ? 'Carte & Plats' : 'Boissons',
        unit: 'unité',
        stock_tracked: !isCarte,
        is_unlimited: isCarte,
        created_at: new Date().toISOString(),
        is_synced: false,
      }

      await persistProduct(newItem)
      setName('')
      setUnitPrice('')
      setUnitCost('')
      setInitialStock('')
      notify(isCarte ? `« ${cleanName} » ajouté à la carte.` : `« ${cleanName} » ajouté au stock frigo.`)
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

  const handleQuickStockDelta = async (item: OfflineProduct, delta: number) => {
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
          notes: 'Ajustement rapide frigo cafétéria',
        }),
      })
    } catch {}
  }

  return (
    <div className="p-3 sm:p-5 bg-[#faf5e8] min-h-full space-y-4 font-sans text-stone-900 pb-10">
      {/* Entête & Sélecteur Carte vs Boissons */}
      <div className="bg-white border border-amber-300/80 rounded-2xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-amber-950 font-mono flex items-center gap-2">
            <Coffee className="w-5 h-5 text-emerald-800" strokeWidth={1.75} />
            <span>Menu &amp; Boissons (Cafétéria / Resto)</span>
          </h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Plats préparés sans stock négatif d&apos;un côté, boissons au frigo suivies de l&apos;autre.
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-amber-100/80 p-1 rounded-xl border border-amber-300 font-mono text-xs self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSection('carte')}
            className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer active:scale-[0.97] ${
              section === 'carte'
                ? 'bg-[#064e3b] text-[#f59e0b] shadow-xs'
                : 'text-amber-950 hover:bg-amber-200/70'
            }`}
          >
            <Coffee className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>La Carte ({carteItems.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('boissons')}
            className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer active:scale-[0.97] ${
              section === 'boissons'
                ? 'bg-[#064e3b] text-[#f59e0b] shadow-xs'
                : 'text-amber-950 hover:bg-amber-200/70'
            }`}
          >
            <CupSoda className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Boissons &amp; Frigo ({drinkItems.length})</span>
            {lowStockDrinks > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                {lowStockDrinks}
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

      {/* Formulaire d'ajout adapté à la section */}
      {!isEmployee && (
        <form
          onSubmit={handleAdd}
          className="bg-white border border-amber-300/80 rounded-2xl p-4 shadow-xs space-y-3"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-mono font-bold uppercase text-amber-950">
              {section === 'carte'
                ? 'Ajouter un plat ou café à la carte (sans stock)'
                : 'Ajouter une boisson au frigo (stock suivi)'}
            </span>
            {section === 'carte' && carteItems.length === 0 && (
              <button
                type="button"
                onClick={handleSeedStarterMenu}
                disabled={isSaving}
                className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer active:scale-[0.97] transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-700" strokeWidth={1.75} />
                <span>Pré-remplir carte Cafétéria type</span>
              </button>
            )}
          </div>

          <div className={`grid gap-2.5 ${section === 'carte' ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-5'}`}>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={section === 'carte' ? 'ex: Café au lait, Pain omelette...' : 'ex: Eau Possotomè, Jus Youki...'}
              className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs sm:text-sm font-semibold text-stone-900 focus:outline-none focus:border-amber-500"
              required
            />

            {section === 'boissons' && (
              <>
                <input
                  type="number"
                  min={0}
                  value={initialStock}
                  onChange={(e) => setInitialStock(e.target.value)}
                  placeholder="Qté au frigo"
                  className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs sm:text-sm font-mono font-semibold text-stone-900 focus:outline-none focus:border-amber-500"
                />
                <input
                  type="number"
                  min={0}
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                  placeholder="Prix achat (F)"
                  className="px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-xs sm:text-sm font-mono font-semibold text-stone-900 focus:outline-none focus:border-amber-500"
                />
              </>
            )}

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
              className="px-4 py-2 bg-[#064e3b] hover:bg-[#075e47] text-[#f59e0b] text-xs sm:text-sm font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.97] transition-colors disabled:opacity-50"
            >
              <Plus className="w-4 h-4" strokeWidth={2} />
              <span>Ajouter</span>
            </button>
          </div>
        </form>
      )}

      {/* Recherche rapide */}
      <div className="relative">
        <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={section === 'carte' ? 'Rechercher un plat ou café...' : 'Rechercher une boisson au frigo...'}
          className="w-full pl-10 pr-4 py-2.5 bg-white border border-amber-300/80 rounded-xl text-xs sm:text-sm text-stone-900 placeholder-stone-400 focus:outline-none focus:border-amber-500"
        />
      </div>

      {/* Liste des articles */}
      {section === 'carte' ? (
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
      ) : drinkItems.length === 0 ? (
        <div className="bg-white border border-amber-200 rounded-2xl p-8 text-center space-y-2">
          <CupSoda className="w-8 h-8 text-emerald-700/60 mx-auto" strokeWidth={1.5} />
          <p className="text-sm font-semibold text-stone-800">Aucune boisson suivie au frigo</p>
          <p className="text-xs text-stone-500">
            Ajoutez vos bouteilles et canettes (Eau, Jus, Soda, Bière) pour suivre les quantités restantes au comptoir.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {drinkItems.map((item) => {
            const qty = item.current_stock ?? item.initial_stock ?? 0
            const isLow = qty <= (item.alert_threshold || 5)
            return (
              <div
                key={item.id}
                className={`rounded-xl p-3.5 border flex items-center justify-between gap-3 shadow-2xs ${
                  isLow ? 'bg-rose-50/70 border-rose-200' : 'bg-white border-amber-200'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-stone-900 truncate flex items-center gap-1.5">
                    <span>{item.name}</span>
                    {isLow && <AlertTriangle className="w-3.5 h-3.5 text-rose-600 flex-shrink-0" />}
                  </div>
                  <div className="text-[11px] font-mono text-stone-600 mt-0.5 tabular-nums">
                    Vente : <strong className="text-emerald-900">{formatPrice(item.unit_price)}</strong>
                    {item.unit_cost > 0 && ` • Achat : ${formatPrice(item.unit_cost)}`}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {!isEmployee && (
                    <button
                      type="button"
                      onClick={() => handleQuickStockDelta(item, -1)}
                      className="w-7 h-7 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 font-mono font-bold text-sm cursor-pointer active:scale-[0.95]"
                      title="Retirer 1"
                    >
                      −
                    </button>
                  )}
                  <span
                    className={`px-2.5 py-1 rounded-lg font-mono text-xs font-bold tabular-nums ${
                      isLow ? 'bg-rose-100 text-rose-800 border border-rose-300' : 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                    }`}
                  >
                    {qty} en stock
                  </span>
                  {!isEmployee && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleQuickStockDelta(item, 1)}
                        className="w-7 h-7 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 font-mono font-bold text-sm cursor-pointer active:scale-[0.95]"
                        title="Ajouter 1"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer active:scale-[0.97]"
                        title="Supprimer"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
