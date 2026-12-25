'use client'

import React, { useMemo, useState } from 'react'
import { X, ClipboardCheck, Search, Check, Download, Loader2, AlertTriangle, CheckCircle2 } from 'lucide-react'
import { OfflineProduct, saveOfflineProduct } from '@/lib/offlineDb'
import { exportInventoryToPDF, InventoryPdfItem } from '@/lib/exportUtils'
import { broadcastInstantSync } from '@/lib/realtimeSync'

interface PhysicalInventoryModalProps {
  isOpen: boolean
  onClose: () => void
  products: OfflineProduct[]
  shopId: string
  shopName: string
  isResto?: boolean
  onInventoryApplied: (updatedProducts: OfflineProduct[]) => void
}

function formatPrice(amount: number): string {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(amount)) + ' F'
}

export function PhysicalInventoryModal({
  isOpen,
  onClose,
  products,
  shopId,
  shopName,
  isResto = false,
  onInventoryApplied,
}: PhysicalInventoryModalProps) {
  const [search, setSearch] = useState('')
  const [counts, setCounts] = useState<Record<string, string>>({})
  const [isSaving, setIsSaving] = useState(false)
  const [isExportingPdf, setIsExportingPdf] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  // Uniquement les produits suivis en stock physique (exclut les plats préparés illimités en mode cafétéria)
  const countableProducts = useMemo(() => {
    return products
      .filter((p) => !p.is_unlimited && (p as any).stock_tracked !== false)
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'))
  }, [products])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return countableProducts
    return countableProducts.filter((p) => (p.name || '').toLowerCase().includes(q))
  }, [countableProducts, search])

  // Résumé en temps réel des écarts
  const summary = useMemo(() => {
    let countedItems = 0
    let discrepancyCount = 0
    let netDiffValue = 0

    countableProducts.forEach((p) => {
      const raw = counts[p.id]
      if (raw === undefined || raw.trim() === '') return
      const counted = Number(raw)
      if (!Number.isFinite(counted) || counted < 0) return
      countedItems += 1
      const theo = Math.max(0, Number(p.current_stock ?? p.initial_stock ?? 0))
      const diff = counted - theo
      if (diff !== 0) {
        discrepancyCount += 1
        netDiffValue += Math.round(diff * Number(p.unit_cost || 0))
      }
    })

    return { countedItems, discrepancyCount, netDiffValue }
  }, [countableProducts, counts])

  if (!isOpen) return null

  const buildPdfItems = (): InventoryPdfItem[] =>
    countableProducts.map((p) => {
      const theo = Math.max(0, Number(p.current_stock ?? p.initial_stock ?? 0))
      const raw = counts[p.id]
      const hasCount = raw !== undefined && raw.trim() !== '' && Number.isFinite(Number(raw))
      const counted = hasCount ? Math.max(0, Math.round(Number(raw))) : null
      const effectiveQty = counted !== null ? counted : theo
      const unitCost = Number(p.unit_cost || 0)
      const unitPrice = Number(p.unit_price || 0)
      return {
        name: p.name,
        unit: p.unit || undefined,
        theoreticalStock: theo,
        countedStock: counted,
        unitCost,
        unitPrice,
        purchaseValue: Math.round(effectiveQty * unitCost),
        salesValue: Math.round(effectiveQty * unitPrice),
      }
    })

  const handleDownloadPdf = async () => {
    if (isExportingPdf) return
    setIsExportingPdf(true)
    try {
      await exportInventoryToPDF({
        shopName,
        isResto,
        items: buildPdfItems(),
        hasPhysicalCount: summary.countedItems > 0,
      })
    } finally {
      setIsExportingPdf(false)
    }
  }

  const handleApplyInventory = async () => {
    if (isSaving) return
    const toUpdate = countableProducts
      .map((p) => {
        const raw = counts[p.id]
        if (raw === undefined || raw.trim() === '') return null
        const counted = Math.max(0, Math.round(Number(raw)))
        if (!Number.isFinite(counted)) return null
        const theo = Math.max(0, Number(p.current_stock ?? p.initial_stock ?? 0))
        if (counted === theo) return null
        return { product: p, counted }
      })
      .filter((x): x is { product: OfflineProduct; counted: number } => x !== null)

    if (toUpdate.length === 0) {
      setStatusMessage('Aucun écart à appliquer — votre stock théorique est déjà à jour.')
      return
    }

    setIsSaving(true)
    setStatusMessage(null)

    try {
      const updatedMap = new Map<string, number>()
      toUpdate.forEach(({ product, counted }) => updatedMap.set(product.id, counted))

      // 1. Mise à jour locale immédiate (Offline-First)
      const nextProducts = products.map((p) => {
        if (!updatedMap.has(p.id)) return p
        const newQty = updatedMap.get(p.id)!
        const updated: OfflineProduct = {
          ...p,
          current_stock: newQty,
          initial_stock: newQty,
        }
        saveOfflineProduct(shopId, updated)
        return updated
      })
      onInventoryApplied(nextProducts)

      // 2. Synchronisation Cloud (/api/stock PATCH)
      await Promise.allSettled(
        toUpdate.map(({ product, counted }) =>
          fetch('/api/stock', {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              'x-shop-id': shopId,
            },
            body: JSON.stringify({
              id: product.id,
              current_stock: counted,
            }),
          })
        )
      )

      broadcastInstantSync(shopId, 'stock')
      setStatusMessage(`Inventaire validé : ${toUpdate.length} produit(s) mis à jour.`)
      setCounts({})
    } catch {
      setStatusMessage('Enregistré localement (sera synchronisé dès le retour réseau).')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-[#faf5e8] w-full sm:max-w-2xl max-h-[92vh] rounded-t-3xl sm:rounded-3xl border border-amber-300 shadow-2xl flex flex-col overflow-hidden">
        {/* En-tête */}
        <div className="bg-gradient-to-br from-[#043d2e] to-[#065f46] text-white px-5 py-4 flex items-center justify-between gap-3 border-b-2 border-[#f59e0b]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-2 rounded-xl bg-white/10 text-[#fbbf24]">
              <ClipboardCheck className="w-5 h-5" strokeWidth={1.75} />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold truncate">
                Inventaire Physique — {shopName}
              </h3>
              <p className="text-[11px] font-mono text-emerald-200 truncate">
                Saisissez le stock réel compté en rayon pour détecter les écarts
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            aria-label="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Barre recherche + résumé écarts */}
        <div className="p-3.5 bg-white border-b border-amber-200 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Rechercher parmi ${countableProducts.length} produits…`}
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#faf5e8] border border-amber-300 rounded-xl focus:outline-none focus:border-[#064e3b] font-medium text-stone-900"
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] font-mono flex-wrap">
            <span className="text-stone-600">
              Comptés : <strong className="text-stone-900 tabular-nums">{summary.countedItems} / {countableProducts.length}</strong>
            </span>
            <span className={`font-bold tabular-nums px-2 py-0.5 rounded-full border ${
              summary.netDiffValue < 0
                ? 'bg-rose-50 text-rose-800 border-rose-200'
                : summary.netDiffValue > 0
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-stone-100 text-stone-700 border-stone-200'
            }`}>
              Écart net : {summary.netDiffValue > 0 ? '+' : ''}{formatPrice(summary.netDiffValue)}
            </span>
          </div>

          {statusMessage && (
            <div className="text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 flex-shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}
        </div>

        {/* Liste des produits à compter */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-stone-500 font-mono">
              Aucun produit suivi en stock physique trouvé.
            </div>
          ) : (
            filtered.map((p) => {
              const theo = Math.max(0, Number(p.current_stock ?? p.initial_stock ?? 0))
              const raw = counts[p.id] ?? ''
              const hasVal = raw.trim() !== '' && Number.isFinite(Number(raw))
              const counted = hasVal ? Math.max(0, Math.round(Number(raw))) : null
              const diff = counted !== null ? counted - theo : null
              const diffFcfa = diff !== null ? Math.round(diff * Number(p.unit_cost || 0)) : null

              return (
                <div
                  key={p.id}
                  className={`bg-white border rounded-2xl p-3 flex items-center justify-between gap-2.5 ${
                    diff !== null && diff < 0
                      ? 'border-rose-300 bg-rose-50/30'
                      : diff !== null && diff > 0
                      ? 'border-emerald-300 bg-emerald-50/30'
                      : 'border-amber-200'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs sm:text-sm font-bold text-stone-900 truncate">
                      {p.name}
                    </div>
                    <div className="text-[11px] font-mono text-stone-500 flex items-center gap-2 flex-wrap mt-0.5">
                      <span>
                        Théorique : <strong className="text-stone-800 tabular-nums">{theo}</strong> {p.unit || ''}
                      </span>
                      {Number(p.unit_cost || 0) > 0 && (
                        <span className="text-stone-400">• PA {formatPrice(Number(p.unit_cost))}</span>
                      )}
                    </div>
                    {diff !== null && (
                      <div className={`text-[11px] font-mono font-bold mt-1 flex items-center gap-1 ${
                        diff < 0 ? 'text-rose-700' : diff > 0 ? 'text-emerald-700' : 'text-emerald-800'
                      }`}>
                        {diff < 0 ? (
                          <>
                            <AlertTriangle className="w-3 h-3" />
                            <span>Manquant : {diff} ({formatPrice(diffFcfa || 0)})</span>
                          </>
                        ) : diff > 0 ? (
                          <span>Surplus : +{diff} (+{formatPrice(diffFcfa || 0)})</span>
                        ) : (
                          <span>✓ Stock conforme</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Saisie quantité réelle + bouton "=" rapide */}
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => setCounts((prev) => ({ ...prev, [p.id]: String(theo) }))}
                      title="Confirmer identique au théorique"
                      className="px-2 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-mono font-bold cursor-pointer active:scale-[0.95]"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={raw}
                      onChange={(e) => setCounts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                      placeholder={String(theo)}
                      className="w-20 px-2.5 py-2 text-right font-mono font-bold text-sm bg-[#faf5e8] border border-amber-300 rounded-xl focus:outline-none focus:border-[#064e3b] tabular-nums text-stone-900"
                    />
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Barre d'actions fixe en bas */}
        <div className="p-3.5 bg-white border-t border-amber-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isExportingPdf || countableProducts.length === 0}
            className="px-4 py-2.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 font-mono text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.97] disabled:opacity-50"
          >
            {isExportingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>Fiche Inventaire PDF</span>
          </button>

          <button
            type="button"
            onClick={handleApplyInventory}
            disabled={isSaving || summary.discrepancyCount === 0}
            className="px-4 py-2.5 rounded-xl bg-[#064e3b] hover:bg-[#075e47] text-[#fbbf24] font-mono text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer active:scale-[0.97] disabled:opacity-50"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ClipboardCheck className="w-4 h-4" />}
            <span>
              {isSaving
                ? 'Mise à jour…'
                : summary.discrepancyCount > 0
                ? `Valider (${summary.discrepancyCount} écart${summary.discrepancyCount > 1 ? 's' : ''})`
                : 'Valider l’inventaire'}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
