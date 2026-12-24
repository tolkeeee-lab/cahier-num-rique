'use client'

/**
 * useSaleCreation.ts
 * 
 * Responsabilité unique : gérer tout le cycle de vie de la création d'une vente.
 * 
 * - Sauvegarde locale immédiate (garantie d'affichage instantané)
 * - Sync API en arrière-plan (silencieux)
 * - Détection auto-apprentissage (nouveau produit inconnu du catalogue)
 * - Pas de logique UI — expose uniquement des données et des handlers
 */

import { useState, useRef, FormEvent, Dispatch, SetStateAction } from 'react'
import { getTodayDateString } from '@/lib/dateUtils'
import {
  generateOfflineId,
  saveOfflineSale,
  getOfflineProducts,
  markAsSynced,
  OfflineSale,
} from '@/lib/offlineDb'
import { supabaseClient, isSupabaseClientConfigured } from '@/lib/supabaseClient'
import { parseTextLocally, detectExpenseIntent } from '@/lib/sales/offlineSaleParser'

import {
  parseRequestedProductFromNotebookText,
  recordRequestedProductInStorage,
} from '@/lib/requestedProductsUtils'
import { broadcastInstantSync } from '@/lib/realtimeSync'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface UseSaleCreationOptions {
  shopId: string
  selectedPen: string
  extraShopIds?: string[]
  onSaleCreated: () => void          // Appelé après chaque vente pour rafraîchir l'affichage
  onAfterSale?: (sale: OfflineSale) => void  // Optionnel : pour le bandeau caisse, monnaie & reçu WhatsApp
  onError?: (msg: string) => void
}

export interface UseSaleCreationReturn {
  input: string
  setInput: Dispatch<SetStateAction<string>>
  isSubmitting: boolean
  postItWarning: string | null
  setPostItWarning: Dispatch<SetStateAction<string | null>>
  handleCreateSale: (e: FormEvent) => void
  submitText: (text: string, penColor?: string) => Promise<void>
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useSaleCreation({
  shopId,
  selectedPen,
  extraShopIds = [],
  onSaleCreated,
  onAfterSale,
  onError: _onError,
}: UseSaleCreationOptions): UseSaleCreationReturn {
  const [input, setInput] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [postItWarning, setPostItWarning] = useState<string | null>(null)
  const submittingRef = useRef(false)
  const lastSubmittedRef = useRef<{ text: string; pen: string; at: number } | null>(null)

  // ── Construit et sauvegarde localement une vente à partir du texte libre ──
  const buildLocalSale = (text: string, penOverride?: string): OfflineSale => {
    const activePen = penOverride || selectedPen
    const now = new Date()

    // Détection automatique d'une demande client saisie au cahier
    const reqMatch = parseRequestedProductFromNotebookText(text.trim())
    let isClientRequest = false

    if (reqMatch && reqMatch.isRequestedProduct) {
      recordRequestedProductInStorage(shopId, reqMatch.cleanName, reqMatch.price)
      isClientRequest = true
      setPostItWarning(`✓ Demande client enregistrée pour « ${reqMatch.cleanName} » !`)
    }

    const offlineCatalog = getOfflineProducts(shopId) || []
    let effectivePen = activePen
    let effectiveText = text

    if (!isClientRequest && (activePen === 'blue' || activePen === 'all' || activePen === 'red')) {
      const expenseCheck = detectExpenseIntent(text, offlineCatalog)
      if (expenseCheck.isExpense) {
        effectivePen = 'red'
        effectiveText = expenseCheck.cleanedText || text
      }
    }

    const parsed = parseTextLocally(effectiveText, effectivePen, offlineCatalog)

    let type: OfflineSale['type'] = 'cash_in'
    if (isClientRequest) {
      type = 'client_request'
    } else if (effectivePen === 'red') {
      type = 'cash_out'
    } else if (effectivePen === 'green') {
      type = 'purchase_cash'
    } else if (effectivePen === 'purple') {
      type = 'purchase_credit'
    } else if (effectivePen === 'yellow') {
      type = 'sale_credit'
    } else if (effectivePen === 'blue' && (parsed.montant_dette || 0) > 0) {
      // Paiement partiel ou reste explicite sur stylo bleu -> promouvoir en vente à crédit client
      type = 'sale_credit'
      effectivePen = 'yellow'
    }

    const sale: OfflineSale = {
      id: generateOfflineId(),
      shop_id: shopId,
      date: getTodayDateString(),
      time: now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      client: isClientRequest ? 'Demande Client' : (parsed.nom_client || 'Client'),
      articles: isClientRequest
        ? [{ name: reqMatch?.cleanName || 'Produit demandé', quantity: 1, unit_price: reqMatch?.price || 0 }]
        : (parsed.articles || []).map(a => ({
            name: a.nom,
            quantity: a.quantite,
            unit_price: a.prix_unitaire,
            category: a.categorie,
            packaging_type: a.packaging_type,
            packaging_label: a.packaging_label,
            pieces_count: a.pieces_count,
            canonical_name: a.canonical_name,
          })),
      total: isClientRequest ? 0 : (parsed.total_facture || 0),
      paid: isClientRequest ? 0 : (parsed.montant_paye || 0),
      debt: isClientRequest ? 0 : (parsed.montant_dette || 0),
      status: (!isClientRequest && (parsed.montant_dette || 0) > 0 && (type === 'sale_credit' || type === 'purchase_credit')) ? 'debt' : 'paid',
      type,
      pen_color: effectivePen,
      notes: effectiveText,
      category: isClientRequest ? 'Demande Client' : (parsed.categorie || 'Général'),
      created_at: now.toISOString(),
      is_synced: false,
    }

    // 1. Sauvegarde locale immédiate (0 ms) — fluidité absolue
    saveOfflineSale(shopId, sale)

    // 2. Persistance Cloud garantie en tâche de fond (Dual-Path : API Serveur + Secours Supabase)
    // Note : ne jamais diffuser broadcastInstantSync avant d'être en ligne, sinon un écho local
    // pourrait marquer is_synced: true sur une vente hors-ligne non envoyée au cloud.
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      // Diffusion instantanée WebSocket (< 50ms) uniquement en ligne
      broadcastInstantSync(shopId, 'sales', { ...sale, is_synced: false }, extraShopIds)
      void (async () => {
        try {
          let accessToken: string | null = null
          if (isSupabaseClientConfigured()) {
            const { data: sessionData } = await supabaseClient.auth.getSession()
            accessToken = sessionData.session?.access_token || null
          }

          let savedToCloud = false

          // A. Voie Principale : API Serveur /api/sales (Résout les alias boutique et contourne les restrictions RLS client)
          try {
            const apiRes = await fetch('/api/sales', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-shop-id': shopId,
                ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
              },
              body: JSON.stringify({
                id: sale.id,
                created_at: sale.created_at,
                date: sale.date,
                time: sale.time,
                type: sale.type,
                status: sale.status,
                category: sale.category,
                text: sale.notes || '',
                raw_text: sale.notes || '',
                penColor: sale.pen_color || 'blue',
                overrideData: {
                  type: sale.type,
                  status: sale.status,
                  category: sale.category,
                  articles: (sale.articles || []).map((a: any) => ({
                    name: a.name || a.nom,
                    quantity: a.quantity || a.pieces_count || a.quantite || 1,
                    unit_price: a.unit_price || a.prix_unitaire || 0,
                  })),
                  total_amount: sale.total,
                  paid_amount: sale.paid,
                  debt_amount: sale.debt,
                  client_name: sale.client || 'Client anonyme',
                },
              }),
            })

            if (apiRes.ok) {
              savedToCloud = true
            }
          } catch (apiErr) {
            console.warn('[SaleCreation] Échec API /api/sales, tentative secours direct Supabase:', apiErr)
          }

          // B. Voie de Secours : Supabase Client direct
          if (!savedToCloud && isSupabaseClientConfigured()) {
            try {
              const saleRecord = {
                id: sale.id,
                shop_id: shopId,
                created_at: sale.created_at,
                date: sale.date,
                time: sale.time,
                type: sale.type,
                raw_text: sale.notes || '',
                notes: sale.notes || '',
                total_amount: sale.total,
                paid_amount: sale.paid,
                debt_amount: sale.debt,
                client_name: sale.client || 'Client anonyme',
                status: sale.status,
                category: sale.category || 'Général',
                pen_color: sale.pen_color || 'blue',
              }

              const { error: saleErr } = await supabaseClient.from('sales').upsert([saleRecord], { onConflict: 'id' })
              if (!saleErr) {
                if (sale.articles && sale.articles.length > 0) {
                  const soldArts = sale.articles.map(a => {
                    const qty = Number(a.quantity || a.pieces_count || 1)
                    const price = Number(a.unit_price || 0)
                    return {
                      sale_id: sale.id,
                      shop_id: shopId,
                      product_name: a.name || 'Article',
                      quantity: qty,
                      unit_price: price,
                      subtotal: qty * price,
                    }
                  })
                  await supabaseClient.from('sold_articles').delete().eq('sale_id', sale.id)
                  await supabaseClient.from('sold_articles').insert(soldArts)
                }
                savedToCloud = true
              }
            } catch (dbErr) {
              console.warn('[SaleCreation] Échec secours Supabase direct:', dbErr)
            }
          }

          if (savedToCloud) {
            markAsSynced(shopId, sale.id)
            broadcastInstantSync(shopId, 'sales', sale, extraShopIds)
          } else if (typeof window !== 'undefined') {
            // Relais vers useOfflineSync uniquement si la sauvegarde directe a échoué (évite le double POST concurrent)
            window.dispatchEvent(new CustomEvent('cahier_local_sale_created', { detail: { saleId: sale.id } }))
          }
        } catch {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('cahier_local_sale_created', { detail: { saleId: sale.id } }))
          }
        }
      })()
    } else if (typeof window !== 'undefined') {
      // Mode hors-ligne : notifier useOfflineSync pour mise en file d'attente
      window.dispatchEvent(new CustomEvent('cahier_local_sale_created', { detail: { saleId: sale.id } }))
    }

    // Vérification du stock après vente (Stylo Bleu ou Jaune)
    if (activePen === 'blue' || activePen === 'yellow') {
      const offlineStock = getOfflineProducts(shopId) || []
      const warnings: string[] = []
      
      for (const art of sale.articles || []) {
        const lookup = (art.canonical_name || art.name || '').toLowerCase().trim()
        const stockItem = offlineStock.find((p: any) => {
          const pName = (p.name || '').toLowerCase().trim()
          return pName === lookup || lookup.includes(pName)
        })
        if (stockItem) {
          const cat = (stockItem.category || '').toLowerCase()
          const isUntracked =
            stockItem.stock_tracked === false ||
            stockItem.is_unlimited === true ||
            cat.includes('carte') ||
            cat.includes('plat')
          if (!isUntracked) {
            const currentStock = stockItem.current_stock ?? stockItem.initial_stock ?? 0
            const neededPieces = art.pieces_count || art.quantity || 1
            if (currentStock <= 0) {
              warnings.push(`⚠️ Le produit "${stockItem.name}" est déjà en rupture de stock (0).`)
            } else if (currentStock - neededPieces <= 0) {
              warnings.push(`⚠️ Attention : Le stock de "${stockItem.name}" est maintenant épuisé.`)
            }
          }
        }
      }
      
      if (warnings.length > 0) {
        setPostItWarning(warnings.join('\n'))
      }
    }

    return sale
  }

  // Garde-fou synchrone anti-double-clic / double-Entrée (1,5 s sur texte + stylo identiques)
  const isDuplicateRapidSubmit = (rawText: string, pen: string): boolean => {
    const normalized = rawText.trim().toLowerCase()
    const now = Date.now()
    if (submittingRef.current) return true
    if (
      lastSubmittedRef.current &&
      lastSubmittedRef.current.text === normalized &&
      lastSubmittedRef.current.pen === pen &&
      now - lastSubmittedRef.current.at < 1500
    ) {
      return true
    }
    return false
  }

  // ── submitText : pour le pipeline et les modales d'interception ──
  const submitText = async (text: string, penOverride?: string): Promise<void> => {
    const trimmed = text.trim()
    const activePen = penOverride || selectedPen
    if (!trimmed || isSubmitting || isDuplicateRapidSubmit(trimmed, activePen)) return
    submittingRef.current = true
    lastSubmittedRef.current = { text: trimmed.toLowerCase(), pen: activePen, at: Date.now() }
    setIsSubmitting(true)
    try {
      const localSale = buildLocalSale(trimmed, penOverride)
      onSaleCreated()
      if (onAfterSale && localSale.total > 0) onAfterSale(localSale)
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
    }
  }

  // ── Handler principal de création de vente ──
  const handleCreateSale = async (e: FormEvent) => {
    e.preventDefault()
    const text = input.trim()
    if (!text || isSubmitting || isDuplicateRapidSubmit(text, selectedPen)) return

    submittingRef.current = true
    lastSubmittedRef.current = { text: text.toLowerCase(), pen: selectedPen, at: Date.now() }
    setIsSubmitting(true)
    try {
      // 1. Sauvegarder localement IMMÉDIATEMENT — affichage instantané (0 ms)
      const localSale = buildLocalSale(text)

      // 2. Vider le champ et rafraîchir l'affichage sans attendre le réseau
      setInput('')
      onSaleCreated()

      // 3. Notifier l'expérience caisse & rendu de monnaie si besoin
      if (onAfterSale && localSale.total > 0) {
        onAfterSale(localSale)
      }
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
    }
  }

  return {
    input,
    setInput,
    isSubmitting,
    postItWarning,
    setPostItWarning,
    handleCreateSale,
    submitText,
  }
}
