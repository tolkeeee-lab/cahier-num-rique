'use client'

import { useState, useEffect, useCallback } from 'react'
import { getTodayDateString } from '@/lib/dateUtils'
import {
  getOfflineSales,
  getOfflineProducts,
  saveOfflineSale,
  replaceOfflineSales,
  OfflineSale,
} from '@/lib/offlineDb'
import { supabaseClient, isSupabaseClientConfigured } from '@/lib/supabaseClient'
import { logAuditEvent } from '@/lib/auditLogger'
import { setupRealtimeSync, broadcastInstantSync, reconnectRealtimeSync } from '@/lib/realtimeSync'
import { getDualShopIds } from '@/lib/shopCodeUtils'

import { parseTextLocally } from '@/lib/sales/offlineSaleParser'
import { getItemCashDelta } from '@/lib/sales/cashDrawerCalculator'

export interface Sale {
  id: string
  shop_id?: string
  date: string
  time: string
  client: string
  articles: Array<{
    name: string
    quantity: number
    unit_price: number
    category?: string
  }>
  total: number
  paid: number
  debt: number
  status: 'paid' | 'debt' | 'crossed_out'
  type: string
  pen_color: string
  notes: string
  category?: string
  created_at?: string
  is_synced?: boolean
}

// Réconciliation chronologique (FIFO) : alloue les paiements reçus/émis aux ventes/achats à crédit
export function reconcileDebts(salesList: Sale[]): Sale[] {
  const clientRepayments = new Map<string, number>()
  const supplierRepayments = new Map<string, number>()

  salesList.forEach(s => {
    if (s.status === 'crossed_out') return
    const name = (s.client || '').trim().toLowerCase()
    if (!name) return
    const p = Number(s.paid || s.total || 0)
    if (s.type === 'payment_client') {
      clientRepayments.set(name, (clientRepayments.get(name) || 0) + p)
    } else if (s.type === 'payment_supplier') {
      supplierRepayments.set(name, (supplierRepayments.get(name) || 0) + p)
    }
  })

  if (clientRepayments.size === 0 && supplierRepayments.size === 0) {
    return salesList
  }

  const remainingClientRepay = new Map(clientRepayments)
  const remainingSuppRepay = new Map(supplierRepayments)

  // Du plus ancien au plus récent pour apurer les dettes les plus anciennes (sécurisé Safari/WebKit)
  const safeTimestamp = (d?: string) => {
    if (!d) return 0
    const normalized = d.includes(' ') && !d.includes('T') ? d.replace(' ', 'T') : d
    const t = new Date(normalized).getTime()
    return isNaN(t) ? 0 : t
  }
  const sortedOldestFirst = [...salesList].sort((a, b) => 
    safeTimestamp(a.created_at || a.date) - safeTimestamp(b.created_at || b.date)
  )

  const updatedSalesMap = new Map<string, { debt: number; initialDebt: number; status: 'paid' | 'debt' }>()

  for (const s of sortedOldestFirst) {
    if (s.status === 'crossed_out') continue
    const name = (s.client || '').trim().toLowerCase()
    if (!name) continue

    const isSupp = s.type === 'purchase_credit' || s.pen_color === 'purple'
    const isClientCredit = s.type === 'sale_credit' || s.pen_color === 'yellow' || (Number(s.debt || 0) > 0 && s.type !== 'payment_client' && s.type !== 'payment_supplier')

    if (isSupp) {
      const availableRepay = remainingSuppRepay.get(name) || 0
      // Idempotence : toujours repartir de la dette initiale avant déduction FIFO
      const baseDebt = Number((s as any)._initial_debt ?? s.debt ?? s.total ?? 0)
      if (baseDebt > 0) {
        const deduction = Math.min(baseDebt, availableRepay)
        const newDebt = Math.max(0, baseDebt - deduction)
        remainingSuppRepay.set(name, Math.max(0, availableRepay - deduction))
        updatedSalesMap.set(s.id, { debt: newDebt, initialDebt: baseDebt, status: newDebt <= 0 ? 'paid' : 'debt' })
      }
    } else if (isClientCredit) {
      const availableRepay = remainingClientRepay.get(name) || 0
      const baseDebt = Number((s as any)._initial_debt ?? s.debt ?? s.total ?? 0)
      if (baseDebt > 0) {
        const deduction = Math.min(baseDebt, availableRepay)
        const newDebt = Math.max(0, baseDebt - deduction)
        remainingClientRepay.set(name, Math.max(0, availableRepay - deduction))
        updatedSalesMap.set(s.id, { debt: newDebt, initialDebt: baseDebt, status: newDebt <= 0 ? 'paid' : 'debt' })
      }
    }
  }

  return salesList.map(s => {
    const update = updatedSalesMap.get(s.id)
    if (update) {
      return {
        ...s,
        debt: update.debt,
        status: update.status,
        _initial_debt: update.initialDebt,
      } as Sale
    }
    return s
  })
}

export function useJournalData(shopId: string, isOnline: boolean, extraShopIds: string[] = []) {
  const [sales, setSales] = useState<Sale[]>([])
  const [allSales, setAllSales] = useState<Sale[]>([])
  const [tiroirCaisse, setTiroirCaisse] = useState(0)
  const [argentDehors, setArgentDehors] = useState(0)
  const [nosDettes, setNosDettes] = useState(0)
  const [soldeDuJour, setSoldeDuJour] = useState(0)
  const [isLoading, setIsLoading] = useState(true)

  const calculateSummary = useCallback((all: Sale[], todays: Sale[]) => {
    let cash = 0
    let todayBalance = 0
    let totalClientDebts = 0
    let totalSupplierDebts = 0

    // Les ventes passées dans all étant réconciliées via FIFO, s.debt reflète le solde restant réel
    all.forEach(s => {
      if (s.status === 'crossed_out') return
      const type = s.type

      // Calcul unifié du tiroir-caisse (gestion apports, retraits, ventes, dépenses, règlements)
      cash += getItemCashDelta(s)

      const d = Number(s.debt || 0)
      if (type === 'purchase_credit' || s.pen_color === 'purple') {
        totalSupplierDebts += d
      } else if (type === 'sale_credit' || s.pen_color === 'yellow' || (d > 0 && type !== 'payment_client' && type !== 'payment_supplier')) {
        totalClientDebts += d
      }
    })

    todays.forEach(s => {
      if (s.status === 'crossed_out') return
      if (s.pen_color === 'blue' || s.type === 'sale' || s.type === 'cash_in' || s.type === 'payment_client') {
        todayBalance += Number(s.paid ?? s.total ?? 0)
      } else if (s.pen_color === 'red' || s.type === 'cash_out' || s.type === 'payment_supplier') {
        todayBalance -= Number(s.total ?? s.paid ?? 0)
      }
    })

    setTiroirCaisse(Math.round(cash * 100) / 100)
    setArgentDehors(Math.max(0, Math.round(totalClientDebts * 100) / 100))
    setNosDettes(Math.max(0, Math.round(totalSupplierDebts * 100) / 100))
    setSoldeDuJour(Math.round(todayBalance * 100) / 100)
  }, [])

  const loadJournal = useCallback(async () => {
    const today = getTodayDateString()

    // 0. CHARGEMENT INSTANTANÉ DU CACHE LOCAL (0 ms)
    try {
      const localRaw = getOfflineSales(shopId)
      if (localRaw && localRaw.length > 0) {
        const localClean: Sale[] = localRaw.map(s => ({
          id: s.id,
          shop_id: s.shop_id || shopId,
          date: (s.date || '').split('T')[0] || today,
          time: s.time || '00:00',
          client: s.client || 'Client anonyme',
          articles: (s.articles || []).map(a => ({
            name: a.name || 'Produit',
            quantity: Number(a.quantity) || 1,
            unit_price: Number(a.unit_price) || 0,
          })),
          total: Number(s.total) || 0,
          paid: Number(s.paid) || 0,
          debt: Number(s.debt) || 0,
          status: s.status || 'paid',
          type: s.type || 'sale',
          pen_color: s.pen_color || 'blue',
          notes: s.notes || '',
          category: s.category,
          created_at: s.created_at || new Date().toISOString(),
          is_synced: s.is_synced ?? true,
        }))
        const todaysLocal = localClean.filter(s => s.date === today)
        setAllSales(localClean)
        setSales(todaysLocal)
        calculateSummary(localClean, todaysLocal)
        setIsLoading(false)
      } else {
        // Nouvelle boutique ou boutique sans ventes locales : réinitialiser immédiatement pour éviter d'afficher les chiffres de la boutique précédente
        setAllSales([])
        setSales([])
        calculateSummary([], [])
        setIsLoading(false)
      }
    } catch {}

    try {
      const canQueryCloud = isSupabaseClientConfigured() && (isOnline || (typeof navigator !== 'undefined' && navigator.onLine))
      if (canQueryCloud) {
        const timeoutPromise = new Promise<{ data: null; error: { message: string } }>((resolve) =>
          setTimeout(() => resolve({ data: null, error: { message: 'timeout' } }), 6000)
        )

        // Requête principale multi-alias (unifie UUID boutique, codes courts et alias utilisateur/patron)
        const targetShopIds = Array.from(new Set([
          ...getDualShopIds(shopId),
          ...extraShopIds.flatMap(id => getDualShopIds(id))
        ]))
        let { data, error } = await Promise.race([
          supabaseClient
            .from('sales')
            .select('*, sold_articles(*)')
            .in('shop_id', targetShopIds)
            .order('created_at', { ascending: false }),
          timeoutPromise
        ])

        // Si la jointure sold_articles échoue (400 / table inaccessible),
        // on retente sans la jointure
        if (error && error.message !== 'timeout') {
          console.warn('[Journal] Jointure sold_articles échouée, nouvelle tentative sans:', error.message)
          const fallback = await supabaseClient
            .from('sales')
            .select('*')
            .in('shop_id', targetShopIds)
            .order('created_at', { ascending: false })
          data = fallback.data
          error = fallback.error
        }

        // Requête autoritaire via /api/sales pour garantir zéro perte cross-device
        if (typeof window !== 'undefined') {
          try {
            const { data: sessionData } = await supabaseClient.auth.getSession()
            const token = sessionData?.session?.access_token
            const res = await fetch('/api/sales?date=all', {
              headers: {
                'x-shop-id': shopId,
                ...(token ? { Authorization: `Bearer ${token}` } : {})
              }
            })
            if (res.ok) {
              const json = await res.json()
              if (Array.isArray(json?.sales)) {
                const apiMapped = json.sales.map((s: any) => ({
                  id: s.id,
                  shop_id: s.shop_id || shopId,
                  date: s.date,
                  time: s.time,
                  client_name: s.client || s.client_name,
                  total_amount: s.total ?? s.total_amount,
                  paid_amount: s.paid ?? s.paid_amount,
                  debt_amount: s.debt ?? s.debt_amount,
                  status: s.status,
                  type: s.type,
                  pen_color: s.pen_color,
                  notes: s.notes,
                  category: s.category,
                  created_at: s.created_at,
                  sold_articles: (s.articles || []).map((a: any) => ({
                    product_name: a.name || a.nom,
                    quantity: a.quantity || a.quantite,
                    unit_price: a.unit_price || a.prix_unitaire,
                  }))
                }))

                const existingIds = new Set((data || []).map((item: any) => item.id))
                const missingFromApi = apiMapped.filter((item: any) => !existingIds.has(item.id))
                data = [...(data || []), ...missingFromApi]
                error = null
              }
            }
          } catch (e) {
            console.warn('[Journal] Échec fetch /api/sales:', e)
          }
        }

        if (!error && data) {
          const mappedSales: Sale[] = data.map((item: any) => ({
            id: item.id,
            shop_id: item.shop_id || shopId,
            date: (item.date || '').split('T')[0] || today,
            time: item.time || '00:00',
            client: item.client_name || 'Client anonyme',
            articles: (item.sold_articles || []).map((art: any) => ({
              name: art.product_name || art.name || art.nom || 'Produit',
              quantity: Number(art.quantity || art.quantite) || 1,
              unit_price: Number(art.unit_price || art.prix_unitaire) || 0,
            })),
            total: Number(item.total_amount) || 0,
            paid: Number(item.paid_amount) || 0,
            debt: Number(item.debt_amount) || 0,
            status: item.status || 'paid',
            type: item.type || 'sale',
            pen_color: item.pen_color || 'blue',
            notes: item.notes || '',
            category: item.category,
            created_at: item.created_at || new Date().toISOString(),
            is_synced: true,
          }))

          // Fusion autoritaire Cloud + Ventes locales en attente :
          // Ne conserver en local que les ventes VRAIMENT non synchronisées (is_synced === false).
          // Une vente déjà marquée is_synced: true absente de Supabase a été supprimée/purgée sur le cloud :
          // ne jamais la ressusciter, pour que PC et téléphone affichent exactement les mêmes chiffres.
          const currentLocalSales = getOfflineSales(shopId)
          // Double lecture de sécurité depuis localStorage pour ne jamais perdre une vente hors-ligne pendant l'hydratation
          let lsSales: OfflineSale[] = []
          if (typeof window !== 'undefined') {
            try {
              const rawLs = window.localStorage.getItem(`cahier_offline_sales_${shopId}`)
              if (rawLs) {
                const parsedLs = JSON.parse(rawLs)
                if (Array.isArray(parsedLs)) lsSales = parsedLs
              }
            } catch {}
          }

          const localPendingMap = new Map<string, OfflineSale>()
          for (const s of [...lsSales, ...currentLocalSales]) {
            if (s.id && s.is_synced === false) {
              localPendingMap.set(s.id, s)
            }
          }
          const offlineNotYetInCloud = Array.from(localPendingMap.values())

          const rawCombined = [...mappedSales, ...offlineNotYetInCloud]
          const seenIds = new Set<string>()
          const combinedSales: Sale[] = []

          for (const s of rawCombined) {
            if (s.id && seenIds.has(s.id)) continue
            if (s.id) seenIds.add(s.id)

            const cleanArticles = (s.articles || []).map((art: any) => ({
              name: art.name || art.nom || art.product_name || 'Produit',
              quantity: Number(art.quantity || art.quantite) || 1,
              unit_price: Number(art.unit_price || art.prix_unitaire) || 0,
            }))

            const saleDate = (s.date || '').split('T')[0] || today

            const cleanSale: Sale = {
              id: s.id,
              shop_id: s.shop_id || shopId,
              date: saleDate,
              time: s.time || '00:00',
              client: s.client || (s as any).client_name || 'Client anonyme',
              articles: cleanArticles,
              total: Number(s.total ?? (s as any).total_amount) || 0,
              paid: Number(s.paid ?? (s as any).paid_amount) || 0,
              debt: Number(s.debt ?? (s as any).debt_amount) || 0,
              status: s.status || 'paid',
              type: s.type || 'sale',
              pen_color: s.pen_color || 'blue',
              notes: s.notes || '',
              category: s.category,
              created_at: s.created_at || new Date().toISOString(),
              is_synced: s.is_synced ?? true,
            }

            combinedSales.push(cleanSale)
          }

          combinedSales.sort((a, b) => new Date(b.created_at || b.date).getTime() - new Date(a.created_at || a.date).getTime())
          const reconciledSales = reconcileDebts(combinedSales)

          try {
            const offlineFormatted: OfflineSale[] = reconciledSales.map(cs => ({
              id: cs.id,
              shop_id: cs.shop_id || shopId,
              date: cs.date,
              time: cs.time,
              client: cs.client,
              articles: cs.articles.map(a => ({
                name: a.name,
                quantity: a.quantity,
                unit_price: a.unit_price,
              })),
              total: cs.total,
              paid: cs.paid,
              debt: cs.debt,
              status: cs.status as any,
              type: cs.type,
              pen_color: cs.pen_color,
              notes: cs.notes,
              category: cs.category,
              created_at: cs.created_at || new Date().toISOString(),
              is_synced: cs.is_synced ?? true,
            }))
            replaceOfflineSales(shopId, offlineFormatted)
          } catch {}

          setAllSales(reconciledSales)
          const todays = reconciledSales.filter(s => s.date === today)
          setSales(todays)
          calculateSummary(reconciledSales, todays)
          setIsLoading(false)
          return
        }
      }
    } catch (err) {
      console.warn('Erreur chargement Supabase, repli offline:', err)
    }

    const offlineSales = getOfflineSales(shopId)
    const seenKeys = new Set<string>()
    const cleanOffline: Sale[] = []

    for (const s of offlineSales) {
      const cleanArticles = (s.articles || []).map((art: any) => ({
        name: art.name || art.nom || art.product_name || 'Produit',
        quantity: Number(art.quantity || art.quantite) || 1,
        unit_price: Number(art.unit_price || art.prix_unitaire) || 0,
      }))

      const cleanSale: Sale = {
        id: s.id,
        shop_id: s.shop_id || shopId,
        date: s.date,
        time: s.time || '00:00',
        client: s.client || 'Client anonyme',
        articles: cleanArticles,
        total: Number(s.total) || 0,
        paid: Number(s.paid) || 0,
        debt: Number(s.debt) || 0,
        status: s.status || 'paid',
        type: s.type || 'sale',
        pen_color: s.pen_color || 'blue',
        notes: s.notes || '',
        category: s.category,
        created_at: s.created_at || new Date().toISOString(),
        is_synced: s.is_synced ?? true,
      }

      const dedupKey = `${cleanSale.date}_${cleanSale.time}_${cleanSale.total}_${(cleanSale.notes || '').trim().toLowerCase()}`
      if (seenKeys.has(dedupKey)) continue
      seenKeys.add(dedupKey)
      cleanOffline.push(cleanSale)
    }

    cleanOffline.sort((a, b) => new Date(b.created_at || b.date).getTime() - new Date(a.created_at || a.date).getTime())
    const reconciledOffline = reconcileDebts(cleanOffline)
    setAllSales(reconciledOffline)
    const todays = reconciledOffline.filter(s => s.date === today)
    setSales(todays)
    calculateSummary(reconciledOffline, todays)
    setIsLoading(false)
  }, [shopId, isOnline, calculateSummary, extraShopIds])

  const reloadData = useCallback(() => {
    loadJournal()
  }, [loadJournal])

  // Chargement initial des données
  useEffect(() => {
    loadJournal()
  }, [loadJournal])

  // Canal Realtime Supabase permanent (< 50ms) et polling résilient
  useEffect(() => {
    if (!shopId) return

    // ── Supabase Realtime Channel (< 50ms) + BroadcastChannel W3C ──
    const cleanupRealtime = setupRealtimeSync(shopId, {
      onSalesUpdated: (incomingData?: any) => {
        // ⚡ RÉCEPTION TEMPS RÉEL (0ms) : injection directe en mémoire pour perception instantanée cross-device
        if (incomingData?.crossedOutId) {
          const targetId = incomingData.crossedOutId
          setAllSales(prev => {
            const next = prev.map(s => s.id === targetId ? { ...s, status: 'crossed_out' as const } : s)
            const reconciled = reconcileDebts(next)
            const todays = reconciled.filter(s => s.date === getTodayDateString())
            setSales(todays)
            calculateSummary(reconciled, todays)
            return reconciled
          })
        } else if (incomingData?.id) {
          const today = getTodayDateString()
          const newSale: Sale = {
            id: incomingData.id,
            shop_id: incomingData.shop_id || shopId,
            date: /^\d{4}-\d{2}-\d{2}$/.test(String(incomingData.date || '').split('T')[0]) ? String(incomingData.date).split('T')[0] : today,
            time: /^\d{2}:\d{2}(:\d{2})?$/.test(String(incomingData.time || '')) ? String(incomingData.time) : '00:00',
            client: incomingData.client || incomingData.client_name || 'Client',
            articles: (incomingData.articles || []).map((art: any) => ({
              name: art.name || art.nom || art.product_name || 'Produit',
              quantity: Number(art.quantity || art.quantite) || 1,
              unit_price: Number(art.unit_price || art.prix_unitaire) || 0,
            })),
            total: Number(incomingData.total ?? incomingData.total_amount) || 0,
            paid: Number(incomingData.paid ?? incomingData.paid_amount) || 0,
            debt: Number(incomingData.debt ?? incomingData.debt_amount) || 0,
            status: incomingData.status || 'paid',
            type: incomingData.type || 'sale',
            pen_color: incomingData.pen_color || 'blue',
            notes: incomingData.notes || '',
            category: incomingData.category,
            created_at: incomingData.created_at || new Date().toISOString(),
            is_synced: true,
          }

          // Persistance locale immédiate sur l'appareil receveur — sans jamais écraser is_synced: false d'une vente hors-ligne locale
          try {
            const existingLocal = getOfflineSales(shopId).find(s => s.id === newSale.id)
            const preserveUnsynced = existingLocal?.is_synced === false && incomingData?.is_synced !== true
            saveOfflineSale(shopId, {
              id: newSale.id,
              shop_id: newSale.shop_id || shopId,
              date: newSale.date,
              time: newSale.time,
              client: newSale.client,
              articles: newSale.articles,
              total: newSale.total,
              paid: newSale.paid,
              debt: newSale.debt,
              status: newSale.status as any,
              type: newSale.type,
              pen_color: newSale.pen_color,
              notes: newSale.notes,
              category: newSale.category,
              created_at: newSale.created_at || new Date().toISOString(),
              is_synced: preserveUnsynced ? false : (incomingData?.is_synced ?? true),
            })
          } catch {}

          setAllSales(prev => {
            const existsIdx = prev.findIndex(s => s.id === newSale.id)
            const next = existsIdx >= 0
              ? prev.map((s, idx) => (idx === existsIdx ? newSale : s))
              : [newSale, ...prev]
            const seen = new Set<string>()
            const deduped = next.filter(s => {
              if (!s.id) return true
              if (seen.has(s.id)) return false
              seen.add(s.id)
              return true
            })
            const reconciled = reconcileDebts(deduped)
            const todays = reconciled.filter(s => s.date === today)
            setSales(todays)
            calculateSummary(reconciled, todays)
            return reconciled
          })
        }

        // Convergence autoritaire avec la base de données
        loadJournal()
        setTimeout(() => {
          loadJournal()
        }, 800)
      },
      onStockUpdated: () => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('cahier_stock_updated'))
        }
      },
      onShoppingUpdated: () => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('cahier_shopping_updated'))
        }
      },
    }, extraShopIds)

    // Écouter les événements locaux de mise à jour des ventes
    const handleSalesUpdated = (evt: any) => {
      const incoming = evt?.detail?.data
      if (incoming?.id || incoming?.crossedOutId) {
        // Déjà géré ou immédiat
      }
      loadJournal()
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('cahier_sales_updated', handleSalesUpdated)
    }

    // Polling doux de sécurité (30s) quand l'écran est visible (le temps réel <50ms passe déjà par WebSocket Realtime)
    const pollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        loadJournal()
      }
    }, 30000)

    // Réveil après mise en veille ou retour au premier plan / focus fenêtre
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        loadJournal()
        if (isOnline) reconnectRealtimeSync(shopId)
      }
    }

    const handleOnlineEvent = () => {
      loadJournal()
      reconnectRealtimeSync(shopId)
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange)
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleVisibilityChange)
      window.addEventListener('online', handleOnlineEvent)
    }

    return () => {
      cleanupRealtime()
      clearInterval(pollInterval)
      if (typeof window !== 'undefined') {
        window.removeEventListener('cahier_sales_updated', handleSalesUpdated)
        window.removeEventListener('focus', handleVisibilityChange)
        window.removeEventListener('online', handleOnlineEvent)
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange)
      }
    }
  }, [shopId, isOnline, loadJournal])

  const crossOutSale = useCallback(async (saleId: string) => {
    const updated = allSales.map(s => (s.id === saleId ? { ...s, status: 'crossed_out' as const } : s))
    setAllSales(updated)
    const today = getTodayDateString()
    const todays = updated.filter(s => s.date === today)
    setSales(todays)
    calculateSummary(updated, todays)

    const target = updated.find(s => s.id === saleId)
    if (target) {
      const offlineTarget: OfflineSale = {
        ...target,
        shop_id: target.shop_id || shopId,
        created_at: target.created_at || new Date().toISOString(),
        is_synced: false,
      }
      saveOfflineSale(shopId, offlineTarget)
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cahier_sale_created'))
      window.dispatchEvent(new CustomEvent('cahier_sales_updated'))
    }

    logAuditEvent({
      shopId,
      action: 'sale_crossed_out',
      targetId: saleId,
      details: {
        total: target?.total,
        client: target?.client,
        articles: target?.articles,
      },
    })

    if (isSupabaseClientConfigured() && isOnline) {
      try {
        await supabaseClient
          .from('sales')
          .update({ status: 'crossed_out' })
          .eq('id', saleId)
          .in('shop_id', getDualShopIds(shopId))
        broadcastInstantSync(shopId, 'sales', { crossedOutId: saleId })
      } catch (e) {
        console.warn('Erreur mise à jour status Supabase:', e)
      }
    }
  }, [allSales, calculateSummary, isOnline, shopId])

  const returnSale = useCallback(async (
    originalSaleId: string,
    returnedArticles: Array<{ name: string; quantity: number; unit_price: number }>,
    refundAmount: number,
    notes?: string
  ) => {
    const today = getTodayDateString()
    const now = new Date()
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    const returnSaleId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `ret_${Date.now()}`

    const originalSale = allSales.find(s => s.id === originalSaleId)
    const clientName = originalSale?.client || 'Client anonyme'

    const returnSaleItem: OfflineSale = {
      id: returnSaleId,
      shop_id: shopId,
      date: today,
      time: timeStr,
      client: clientName,
      articles: returnedArticles,
      total: refundAmount,
      paid: refundAmount,
      debt: 0,
      status: 'paid',
      type: 'sale_return',
      pen_color: 'red',
      notes: notes || `Retour marchandise réf #${originalSaleId.slice(0, 8)} - Remboursement`,
      category: 'Retour Marchandise',
      created_at: now.toISOString(),
      is_synced: false,
    }

    saveOfflineSale(shopId, returnSaleItem)

    setAllSales(prev => {
      const updated = [returnSaleItem, ...prev]
      const todays = updated.filter(s => s.date === today)
      setSales(todays)
      calculateSummary(updated, todays)
      return updated
    })

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cahier_sale_created'))
      window.dispatchEvent(new CustomEvent('cahier_sales_updated'))
      window.dispatchEvent(new CustomEvent('cahier_stock_updated'))
    }

    logAuditEvent({
      shopId,
      action: 'sale_returned',
      targetId: returnSaleId,
      details: {
        originalSaleId,
        refundAmount,
        returnedArticles,
      },
    })

    if (isSupabaseClientConfigured() && isOnline) {
      try {
        const res = await fetch('/api/sales', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-shop-id': shopId,
          },
          body: JSON.stringify({
            id: returnSaleId,
            date: today,
            time: timeStr,
            created_at: returnSaleItem.created_at,
            type: 'sale_return',
            status: 'paid',
            category: 'Retour Marchandise',
            text: returnSaleItem.notes,
            penColor: 'red',
            overrideData: {
              type: 'sale_return',
              status: 'paid',
              category: 'Retour Marchandise',
              articles: returnedArticles,
              total_amount: refundAmount,
              paid_amount: refundAmount,
              debt_amount: 0,
              client_name: clientName,
            },
          }),
        })
        if (res.ok) {
          broadcastInstantSync(shopId, 'sales')
        }
      } catch (err) {
        console.warn('Erreur synchronisation retour marchandise:', err)
      }
    }
  }, [allSales, calculateSummary, isOnline, shopId])

  const addArticleToSale = useCallback(async (saleId: string, text: string, penColor?: string) => {
    const activePen = penColor || 'blue'
    const catalog = getOfflineProducts(shopId) || []
    const parsed = parseTextLocally(text, activePen, catalog)

    if (!parsed || !parsed.articles || parsed.articles.length === 0) {
      throw new Error("Saisie d'article non reconnue. Précisez le prix (ex: 1 Huile Dinor à 1500).")
    }

    const resolvedText = parsed.articles
      .map((a) => `${a.quantite} ${a.nom} à ${a.prix_unitaire}`)
      .join(', ')

    const offlineSales = getOfflineSales(shopId)
    const idx = offlineSales.findIndex(s => s.id === saleId)

    if (idx !== -1) {
      const sale = offlineSales[idx]
      const addedAmount = parsed.total_facture || 0
      const newTotal = (sale.total || 0) + addedAmount
      const newPaid = sale.type === 'cash_in' ? newTotal : (sale.paid || 0)
      const newDebt = sale.type === 'sale_credit' ? Math.max(0, newTotal - newPaid) : (sale.debt || 0)

      sale.total = newTotal
      sale.paid = newPaid
      sale.debt = newDebt
      sale.status = newDebt > 0 && sale.type === 'sale_credit' ? 'debt' : 'paid'
      sale.notes = sale.notes ? `${sale.notes}, ${resolvedText}` : resolvedText
      sale.articles = [
        ...(sale.articles || []),
        ...parsed.articles.map(a => ({
          name: a.nom,
          quantity: a.quantite,
          unit_price: a.prix_unitaire,
        }))
      ]
      sale.is_synced = false
      replaceOfflineSales(shopId, offlineSales)
      reloadData()
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('cahier_sale_created'))
        window.dispatchEvent(new CustomEvent('cahier_sales_updated'))
      }
    }

    if (isSupabaseClientConfigured() && isOnline) {
      try {
        const res = await fetch('/api/sales', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'x-shop-id': shopId,
          },
          body: JSON.stringify({
            id: saleId,
            action: 'add_article',
            text: resolvedText,
            penColor: activePen,
          }),
        })
        if (res.ok) {
          broadcastInstantSync(shopId, 'sales')
        }
      } catch (e) {
        console.warn('Erreur PATCH add_article:', e)
      }
    }
  }, [reloadData, isOnline, shopId])

  const updateSale = useCallback(async (
    saleId: string,
    updatedArticles: Array<{ name: string; quantity: number; unit_price: number }>,
    clientName?: string
  ) => {
    const newTotal = updatedArticles.reduce((acc, a) => acc + (a.quantity * a.unit_price), 0)
    const newNotes = updatedArticles.map(a => `${a.quantity} ${a.name} à ${a.unit_price}`).join(', ')

    const offlineSales = getOfflineSales(shopId)
    const idx = offlineSales.findIndex(s => s.id === saleId)

    if (idx !== -1) {
      const sale = offlineSales[idx]
      const isCashIn = sale.type === 'cash_in'
      const newPaid = isCashIn ? newTotal : (sale.paid || 0)
      const newDebt = sale.type === 'sale_credit' ? Math.max(0, newTotal - newPaid) : 0

      sale.total = newTotal
      sale.paid = newPaid
      sale.debt = newDebt
      sale.status = (newDebt > 0 && sale.type === 'sale_credit') ? 'debt' : 'paid'
      sale.notes = newNotes
      if (clientName) sale.client = clientName
      sale.articles = updatedArticles
      sale.is_synced = false
      replaceOfflineSales(shopId, offlineSales)
      reloadData()
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('cahier_sale_created'))
        window.dispatchEvent(new CustomEvent('cahier_sales_updated'))
      }
    }

    if (isSupabaseClientConfigured() && isOnline) {
      try {
        const res = await fetch('/api/sales', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'x-shop-id': shopId,
          },
          body: JSON.stringify({
            id: saleId,
            action: 'update_sale',
            articles: updatedArticles,
            clientName,
          }),
        })
        if (res.ok) {
          broadcastInstantSync(shopId, 'sales')
        }
      } catch (e) {
        console.warn('Erreur PATCH update_sale:', e)
      }
    }
  }, [reloadData, isOnline, shopId])

  const updateCategory = useCallback(async (saleId: string, category: string) => {
    const offlineSales = getOfflineSales(shopId)
    const idx = offlineSales.findIndex(s => s.id === saleId)
    if (idx !== -1) {
      offlineSales[idx].category = category
      offlineSales[idx].is_synced = false
      replaceOfflineSales(shopId, offlineSales)
      reloadData()
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('cahier_sales_updated'))
      }
    }

    if (isSupabaseClientConfigured() && isOnline) {
      try {
        const res = await fetch('/api/sales', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'x-shop-id': shopId,
          },
          body: JSON.stringify({
            id: saleId,
            action: 'update_category',
            category,
          }),
        })
        if (res.ok) {
          broadcastInstantSync(shopId, 'sales')
        }
      } catch (e) {
        console.warn('Erreur PATCH update_category:', e)
      }
    }
  }, [reloadData, isOnline, shopId])

  const settleDebt = useCallback(async (
    clientOrSupplierName: string,
    amount: number,
    isSupplier = false,
    customNotes?: string
  ) => {
    if (!clientOrSupplierName || amount <= 0) return

    const trimmedName = clientOrSupplierName.trim()
    const today = getTodayDateString()
    const now = new Date()
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    const repaymentSaleId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `rep_${Date.now()}`

    const repaymentSale: OfflineSale = {
      id: repaymentSaleId,
      shop_id: shopId,
      date: today,
      time: timeStr,
      client: trimmedName,
      articles: [],
      total: amount,
      paid: amount,
      debt: 0,
      status: 'paid',
      type: isSupplier ? 'payment_supplier' : 'payment_client',
      pen_color: isSupplier ? 'red' : 'blue',
      notes: customNotes || (isSupplier
        ? `Remboursement dette fournisseur (${trimmedName})`
        : `Règlement dette client (${trimmedName})`),
      category: 'Règlement Dette',
      created_at: now.toISOString(),
      is_synced: false,
    }

    // Sauvegarder dans offlineDb
    saveOfflineSale(shopId, repaymentSale)

    // Mettre à jour l'état local allSales & sales en mémoire immédiatement avec réconciliation FIFO
    setAllSales(prev => {
      const combined = [repaymentSale, ...prev.filter(s => s.id !== repaymentSaleId)]
      const reconciled = reconcileDebts(combined)
      const todays = reconciled.filter(s => s.date === today)
      setSales(todays)
      calculateSummary(reconciled, todays)

      // Persister l'apurement de dette dans le cache offlineDb
      try {
        const offlineSales = getOfflineSales(shopId)
        const recMap = new Map(reconciled.map(r => [r.id, r]))
        let changed = false
        for (const os of offlineSales) {
          const rec = recMap.get(os.id)
          if (rec && (os.debt !== rec.debt || os.status !== rec.status)) {
            os.debt = rec.debt
            os.status = rec.status as any
            changed = true
          }
        }
        if (changed) {
          replaceOfflineSales(shopId, offlineSales)
        }
      } catch {}

      return reconciled
    })

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cahier_sale_created'))
      window.dispatchEvent(new CustomEvent('cahier_sales_updated'))
    }

    // Synchronisation en ligne
    try {
      const res = await fetch('/api/debts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-shop-id': shopId,
        },
        body: JSON.stringify({
          id: repaymentSaleId,
          date: today,
          time: timeStr,
          created_at: repaymentSale.created_at,
          name: trimmedName,
          amount,
          type: isSupplier ? 'supplier' : 'client',
          action: 'pay',
          description: repaymentSale.notes,
        }),
      })
      if (res.ok) {
        const currentOffline = getOfflineSales(shopId)
        const match = currentOffline.find(s => s.id === repaymentSaleId)
        if (match) {
          match.is_synced = true
          replaceOfflineSales(shopId, currentOffline)
        }
        broadcastInstantSync(shopId, 'debts')
      }
    } catch (e) {
      console.warn('Règlement enregistré en local (mode hors-ligne):', e)
    }
  }, [calculateSummary, shopId])

  return {
    sales,
    allSales,
    tiroirCaisse,
    argentDehors,
    nosDettes,
    soldeDuJour,
    isLoading,
    reloadData,
    crossOutSale,
    returnSale,
    addArticleToSale,
    updateSale,
    updateCategory,
    settleDebt,
  }
}
