'use client'

/**
 * useOfflineSync.ts
 *
 * Responsabilité unique : synchroniser automatiquement les ventes
 * hors-ligne dès que la connexion revient.
 *
 * - Écoute le retour en ligne via `isOnline`
 * - Envoie les ventes en attente (`getPendingSync`) à l'API
 * - Marque chaque vente comme `synced` ou `error`
 * - Retry automatique toutes les 30s pour les ventes en erreur
 * - Met à jour le badge de sync dans l'UI via callbacks
 */

import { useEffect, useRef, useCallback } from 'react'
import {
  getPendingSync,
  getSyncErrors,
  markAsSynced,
  markSyncError,
  getPendingOfflineProducts,
  markProductAsSynced,
  getOfflineCashClosings,
  saveOfflineCashClosing,
  getOfflineShoppingList,
  replaceOfflineShoppingList,
} from '@/lib/offlineDb'
import { idbGetSyncQueue, idbRemoveSyncItem } from '@/lib/indexedDb'
import { supabaseClient, isSupabaseClientConfigured } from '@/lib/supabaseClient'
import { broadcastInstantSync } from '@/lib/realtimeSync'
import { captureAppError } from '@/lib/errorDiagnostics'
import type { SyncStatus } from '@/hooks/useNetworkStatus'

interface UseOfflineSyncOptions {
  shopId: string
  shopActivity: string
  isOnline: boolean
  setSyncStatus: (s: SyncStatus) => void
  refreshPendingCount: (shopId: string) => void
  onSyncComplete?: () => void // Appelé après sync réussie — pour recharger les données
}

export function useOfflineSync({
  shopId,
  shopActivity,
  isOnline,
  setSyncStatus,
  refreshPendingCount,
  onSyncComplete,
}: UseOfflineSyncOptions) {
  // Évite les double-syncs simultanés
  const isSyncing = useRef(false)
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current)
    }
  }, [])

  const syncOfflineData = useCallback(async (includeErrors = false) => {
    if (!shopId || !isOnline || isSyncing.current) return

    // On récupère les ventes non synchronisées + les ventes en erreur si retry
    const pending = getPendingSync(shopId)
    const errored = includeErrors ? getSyncErrors(shopId) : []

    // Déduplique : évite de réenvoyer ce qui est déjà dans pending
    const pendingIds = new Set(pending.map(s => s.id))
    const toSync = [...pending, ...errored.filter(s => !pendingIds.has(s.id))]
    const pendingProducts = getPendingOfflineProducts(shopId)
    const pendingClosings = getOfflineCashClosings(shopId).filter(c => c.is_synced === false)
    const pendingShopping = getOfflineShoppingList(shopId).filter(i => i.is_synced === false)
    const pendingSyncQueue = await idbGetSyncQueue(shopId)

    if (toSync.length === 0 && pendingProducts.length === 0 && pendingClosings.length === 0 && pendingShopping.length === 0 && pendingSyncQueue.length === 0) return

    isSyncing.current = true
    setSyncStatus('syncing')

    // Les API de synchronisation sont protégées par un Bearer token.
    // La session Supabase persiste côté client même hors ligne ; au retour réseau,
    // on la rafraîchit si nécessaire avant d'envoyer les opérations en attente.
    let accessToken: string | null = null
    if (isSupabaseClientConfigured()) {
      const { data: sessionData } = await supabaseClient.auth.getSession()
      const currentSession = sessionData.session
      const expiresAtMs = (currentSession?.expires_at || 0) * 1000
      const isExpiringSoon = !currentSession?.access_token || (expiresAtMs > 0 && expiresAtMs - Date.now() < 60_000)

      if (isExpiringSoon) {
        const { data: refreshed } = await supabaseClient.auth.refreshSession()
        accessToken = refreshed.session?.access_token ?? currentSession?.access_token ?? null
      } else {
        accessToken = currentSession.access_token
      }

      // Si le refresh immédiat a échoué (ex: reconnexion réseau récente), retenter une fois après 800ms
      if (!accessToken) {
        await new Promise(r => setTimeout(r, 800))
        const { data: retrySession } = await supabaseClient.auth.getSession()
        accessToken = retrySession.session?.access_token ?? null
      }
    }

    if (!accessToken) {
      isSyncing.current = false
      setSyncStatus('error')
      captureAppError('Session utilisateur expirée ou absente : veuillez vous reconnecter pour synchroniser les données avec le serveur distant.', {
        shopId,
        source: 'useOfflineSync',
      })
      return
    }

    const authHeaders = { Authorization: `Bearer ${accessToken}` }

    let successCount = 0
    let errorCount = 0

    // 0. Synchronisation des événements d'audit hors-ligne (anti-fraude)
    const pendingAuditLogs = pendingSyncQueue.filter(item => item.action === 'audit_log')
    for (const auditItem of pendingAuditLogs) {
      try {
        const response = await fetch('/api/audit-logs', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-shop-id': shopId,
            ...authHeaders,
          },
          body: JSON.stringify(auditItem.payload),
        })
        if (response.ok) {
          await idbRemoveSyncItem(auditItem.id)
          successCount++
        }
      } catch (err) {
        console.warn('[OfflineSync] Erreur sync audit log:', err)
      }
    }

    // 1. Synchronisation des Produits créés ou modifiés hors-ligne
    for (const prod of pendingProducts) {
      try {
        const response = await fetch('/api/stock', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'x-shop-id': shopId,
            ...authHeaders,
          },
          body: JSON.stringify(prod),
        })
        if (response.ok) {
          const resData = await response.json()
          if (resData?.product) {
            markProductAsSynced(shopId, prod.id, resData.product)
            successCount++
          }
        }
      } catch (err) {
        console.warn('[OfflineSync] Erreur sync produit hors-ligne:', prod.name, err)
      }
    }

    // 2. Synchronisation des Clôtures de Caisse hors-ligne (Z)
    for (const closing of pendingClosings) {
      try {
        const response = await fetch('/api/cash-closings', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-shop-id': shopId,
            ...authHeaders,
          },
          body: JSON.stringify(closing),
        })
        if (response.ok) {
          saveOfflineCashClosing(shopId, { ...closing, is_synced: true })
          successCount++
        }
      } catch (err) {
        console.warn('[OfflineSync] Erreur sync clôture caisse:', closing.date, err)
      }
    }

    // 3. Synchronisation de la Liste de Courses hors-ligne
    if (pendingShopping.length > 0 && isSupabaseClientConfigured()) {
      try {
        const { error } = await supabaseClient
          .from('shopping_list')
          .upsert(
            pendingShopping.map(item => ({
              id: item.id,
              shop_id: shopId,
              name: item.name,
              quantity: item.quantity,
              unit_cost: item.unit_cost,
              is_wholesale: item.is_wholesale || false,
              wholesale_qty: item.wholesale_qty || 0,
              wholesale_price: item.wholesale_price || 0,
              items_per_wholesale: item.items_per_wholesale || 1,
              is_checked: item.is_checked,
              updated_at: new Date().toISOString(),
            })),
            { onConflict: 'id' }
          )
        if (!error) {
          const currentShopping = getOfflineShoppingList(shopId)
          const updatedShopping = currentShopping.map(item => {
            const wasPending = pendingShopping.some(p => p.id === item.id)
            return wasPending ? { ...item, is_synced: true } : item
          })
          replaceOfflineShoppingList(shopId, updatedShopping)
          successCount++
        }
      } catch (err) {
        console.warn('[OfflineSync] Erreur sync shopping list:', err)
      }
    }

    // 4. Synchronisation des Ventes hors-ligne
    for (const sale of toSync) {
      try {
        const response = await fetch('/api/sales', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-shop-id': shopId,
            'x-shop-activity': shopActivity,
            ...authHeaders,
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
            pen_color: sale.pen_color || 'blue',
            overrideData: {
              type: sale.type,
              status: sale.status,
              category: sale.category,
              articles: (sale.articles || []).map((a: any) => ({
                name: a.name || a.nom,
                quantity: a.quantity || a.quantite,
                unit_price: a.unit_price || a.prix_unitaire,
              })),
              total_amount: sale.total,
              paid_amount: sale.paid,
              debt_amount: sale.debt,
              client_name: sale.client || 'Client anonyme',
            },
          }),
        })

        // Double rempart de sécurité : fonction de persistance directe Supabase
        const persistDirectlyToSupabase = async (): Promise<boolean> => {
          if (!isSupabaseClientConfigured()) return false
          try {
            const saleRecord = {
              id: sale.id,
              shop_id: shopId,
              created_at: sale.created_at || new Date().toISOString(),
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
            const { error: directErr } = await supabaseClient.from('sales').upsert([saleRecord], { onConflict: 'id' })
            if (directErr) return false

            if (sale.articles && sale.articles.length > 0) {
              await supabaseClient.from('sold_articles').delete().eq('sale_id', sale.id)
              await supabaseClient.from('sold_articles').insert(sale.articles.map((a: any) => {
                const qty = Number(a.quantity || a.quantite || 1)
                const price = Number(a.unit_price || a.prix_unitaire || 0)
                return {
                  sale_id: sale.id,
                  shop_id: shopId,
                  product_name: a.name || a.nom || 'Article',
                  quantity: qty,
                  unit_price: price,
                  subtotal: qty * price,
                }
              }))
            }
            return true
          } catch {
            return false
          }
        }

        if (!response.ok) {
          const directOk = await persistDirectlyToSupabase()
          if (directOk) {
            markAsSynced(shopId, sale.id)
            successCount++
            continue
          }

          const err = await response.json().catch(() => ({}))
          throw new Error(err?.error || `HTTP ${response.status}`)
        }

        const resJson = await response.json().catch(() => null)
        if (!resJson || resJson.success !== true) {
          const directOk = await persistDirectlyToSupabase()
          if (directOk) {
            markAsSynced(shopId, sale.id)
            successCount++
            continue
          }
          throw new Error(resJson?.error || 'Réponse serveur invalide lors de la synchro')
        }

        markAsSynced(shopId, sale.id)
        successCount++
      } catch (err) {
        // En cas d'échec réseau sur fetch, tentative directe de secours
        try {
          if (isSupabaseClientConfigured()) {
            const saleRecord = {
              id: sale.id,
              shop_id: shopId,
              created_at: sale.created_at || new Date().toISOString(),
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
            const { error: directErr } = await supabaseClient.from('sales').upsert([saleRecord], { onConflict: 'id' })
            if (!directErr) {
              if (sale.articles && sale.articles.length > 0) {
                await supabaseClient.from('sold_articles').delete().eq('sale_id', sale.id)
                await supabaseClient.from('sold_articles').insert(sale.articles.map((a: any) => {
                  const qty = Number(a.quantity || a.quantite || 1)
                  const price = Number(a.unit_price || a.prix_unitaire || 0)
                  return {
                    sale_id: sale.id,
                    shop_id: shopId,
                    product_name: a.name || a.nom || 'Article',
                    quantity: qty,
                    unit_price: price,
                    subtotal: qty * price,
                  }
                }))
              }
              markAsSynced(shopId, sale.id)
              successCount++
              continue
            }
          }
        } catch {}

        const msg = err instanceof Error ? err.message : 'Erreur inconnue'
        markSyncError(shopId, sale.id, msg)
        errorCount++
      }
    }

    refreshPendingCount(shopId)
    isSyncing.current = false

    if (statusTimerRef.current) clearTimeout(statusTimerRef.current)

    if (errorCount === 0) {
      setSyncStatus('success')
      onSyncComplete?.()
      broadcastInstantSync(shopId, 'all')
      // Réinitialiser le badge après 3s
      statusTimerRef.current = setTimeout(() => setSyncStatus('idle'), 3000)
    } else if (successCount > 0) {
      // Sync partielle : certaines ont réussi, d'autres non
      setSyncStatus('success')
      onSyncComplete?.()
      broadcastInstantSync(shopId, 'all')
      statusTimerRef.current = setTimeout(() => setSyncStatus('idle'), 3000)
    } else {
      setSyncStatus('error')
      statusTimerRef.current = setTimeout(() => setSyncStatus('idle'), 5000)
    }
  }, [shopId, shopActivity, isOnline, setSyncStatus, refreshPendingCount, onSyncComplete])

  // Écouter les créations de vente locales pour déclencher la synchronisation immédiate en arrière-plan
  useEffect(() => {
    if (!shopId) return

    const handleLocalSaleCreated = () => {
      if (isOnline) {
        // Déclencher la synchronisation en tâche de fond 300ms après la saisie
        setTimeout(() => {
          syncOfflineData(false)
        }, 300)
      } else {
        refreshPendingCount(shopId)
      }
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('cahier_local_sale_created', handleLocalSaleCreated)
      return () => {
        window.removeEventListener('cahier_local_sale_created', handleLocalSaleCreated)
      }
    }
  }, [shopId, isOnline, syncOfflineData, refreshPendingCount])

  // Ref stable vers syncOfflineData pour que les re-renders du parent n'annulent jamais le timer de reconnexion
  const syncFnRef = useRef(syncOfflineData)
  useEffect(() => {
    syncFnRef.current = syncOfflineData
  }, [syncOfflineData])

  // Déclencher automatiquement quand on revient en ligne (inclut aussi les erreurs transitoires précédentes)
  useEffect(() => {
    if (isOnline && shopId) {
      // Délai court (800ms) pour laisser le réseau mobile/DNS se stabiliser après reconnexion
      const timer = setTimeout(() => syncFnRef.current(true), 800)
      return () => clearTimeout(timer)
    }
  }, [isOnline, shopId])

  // Retry automatique toutes les 30s pour les ventes bloquées en erreur
  useEffect(() => {
    if (!isOnline || !shopId) return

    const retryInterval = setInterval(() => {
      const errored = getSyncErrors(shopId)
      if (errored.length > 0) {
        syncOfflineData(true) // includeErrors = true
      }
    }, 30_000)

    return () => clearInterval(retryInterval)
  }, [isOnline, shopId, syncOfflineData])

  return { syncNow: () => syncOfflineData(true) }
}
