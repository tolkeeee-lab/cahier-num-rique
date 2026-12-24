'use client'

import React, { useEffect, useState } from 'react'
import { Building2, Store, Utensils, Scissors, ArrowRight, RefreshCw } from 'lucide-react'
import { supabaseClient, isSupabaseClientConfigured } from '@/lib/supabaseClient'
import { getOfflineSales } from '@/lib/offlineDb'
import { getTodayDateString } from '@/lib/dateUtils'
import { getItemCashDelta } from '@/lib/sales/cashDrawerCalculator'
import { getDualShopIds } from '@/lib/shopCodeUtils'
import { reconcileDebts } from '@/hooks/useJournalData'

interface ShopItem {
  id: string
  name: string
  activity: string
}

interface MultiShopOverviewCardProps {
  shops: ShopItem[]
  activeShopId: string
  onSelectShop?: (shopId: string) => void
}

interface ShopSummary {
  id: string
  name: string
  activity: string
  cashDrawer: number
  todayCa: number
  clientDebts: number
  operationsCount: number
}

function formatF(amount: number): string {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(amount)) + ' F'
}

function getActivityLabel(act: string): string {
  switch ((act || '').toLowerCase()) {
    case 'resto':
      return 'Cafétéria / Resto'
    case 'prestations':
      return 'Service'
    default:
      return 'Boutique'
  }
}

export function MultiShopOverviewCard({
  shops,
  activeShopId,
  onSelectShop,
}: MultiShopOverviewCardProps) {
  const [summaries, setSummaries] = useState<ShopSummary[]>([])
  const [isLoading, setIsLoading] = useState(false)

  const loadAllShops = async () => {
    if (!shops || shops.length < 2) return
    setIsLoading(true)
    const today = getTodayDateString()

    try {
      let cloudRows: any[] = []
      if (isSupabaseClientConfigured()) {
        const allIds = Array.from(new Set(shops.flatMap(s => getDualShopIds(s.id))))
        const { data, error } = await supabaseClient
          .from('sales')
          .select('id, shop_id, date, client_name, total_amount, paid_amount, debt_amount, status, type, pen_color, notes, created_at')
          .in('shop_id', allIds)

        if (!error && Array.isArray(data)) {
          cloudRows = data
        }
      }

      const computed: ShopSummary[] = shops.map((shop) => {
        const aliases = new Set(getDualShopIds(shop.id).map(x => x.toLowerCase()))
        const cloudForShop = cloudRows
          .filter(r => r.shop_id && aliases.has(String(r.shop_id).toLowerCase()))
          .map(r => ({
            id: r.id,
            shop_id: r.shop_id,
            date: (r.date || '').split('T')[0] || today,
            time: '',
            client: r.client_name || 'Client anonyme',
            articles: [],
            total: Number(r.total_amount) || 0,
            paid: Number(r.paid_amount) || 0,
            debt: Number(r.debt_amount) || 0,
            status: (r.status || 'paid') as 'paid' | 'debt' | 'crossed_out',
            type: r.type || 'sale',
            pen_color: r.pen_color || 'blue',
            notes: r.notes || '',
            created_at: r.created_at,
          }))

        const localForShop = (getOfflineSales(shop.id) || [])
          .filter(l => l.is_synced === false || cloudForShop.length === 0)
          .map(l => ({
            id: l.id,
            shop_id: l.shop_id || shop.id,
            date: (l.date || '').split('T')[0] || today,
            time: l.time || '',
            client: l.client || 'Client anonyme',
            articles: [],
            total: Number(l.total) || 0,
            paid: Number(l.paid) || 0,
            debt: Number(l.debt) || 0,
            status: (l.status || 'paid') as 'paid' | 'debt' | 'crossed_out',
            type: l.type || 'sale',
            pen_color: l.pen_color || 'blue',
            notes: l.notes || '',
            created_at: l.created_at,
          }))

        const seen = new Set(cloudForShop.map(x => x.id))
        const merged = [...cloudForShop, ...localForShop.filter(x => !seen.has(x.id))]
        const reconciled = reconcileDebts(merged)

        let cashDrawer = 0
        let todayCa = 0
        let clientDebts = 0
        let operationsCount = 0

        for (const s of reconciled) {
          if (s.status === 'crossed_out') continue
          operationsCount++
          cashDrawer += getItemCashDelta(s)

          const isRealSale =
            s.type !== 'client_request' &&
            s.type !== 'payment_client' &&
            s.type !== 'payment_supplier' &&
            s.type !== 'cash_adjustment' &&
            (s.pen_color === 'blue' || s.pen_color === 'yellow' || s.type === 'sale' || s.type === 'cash_in' || s.type === 'sale_credit')

          if (isRealSale && s.date === today) {
            todayCa += Number(s.total || 0)
          }

          const d = Number(s.debt || 0)
          const isSupplier = s.type === 'purchase_credit' || s.pen_color === 'purple'
          if (!isSupplier && d > 0 && s.type !== 'payment_client' && s.type !== 'payment_supplier') {
            clientDebts += d
          }
        }

        return {
          id: shop.id,
          name: shop.name,
          activity: shop.activity,
          cashDrawer: Math.round(cashDrawer),
          todayCa: Math.round(todayCa),
          clientDebts: Math.round(clientDebts),
          operationsCount,
        }
      })

      setSummaries(computed)
    } catch (err) {
      console.warn('[MultiShopOverview] Erreur agrégation:', err)
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    loadAllShops()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shops.map(s => s.id).join(',')])

  if (!shops || shops.length < 2) return null

  const totalCash = summaries.reduce((s, x) => s + x.cashDrawer, 0)
  const totalTodayCa = summaries.reduce((s, x) => s + x.todayCa, 0)
  const totalDebts = summaries.reduce((s, x) => s + x.clientDebts, 0)

  return (
    <div className="bg-white border-2 border-[#064e3b]/25 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#064e3b] text-[#f59e0b] flex items-center justify-center flex-shrink-0">
            <Building2 className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-stone-900">
              Vue Globale de mes Établissements ({shops.length})
            </h3>
            <p className="text-xs text-stone-500">
              Cumul en direct de toutes vos boutiques et cafétérias — sans jamais mélanger leurs données.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadAllShops}
          disabled={isLoading}
          className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer active:scale-[0.97] transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
          <span>Actualiser</span>
        </button>
      </div>

      {/* 3 KPIs consolidés */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 font-mono">
        <div className="p-3.5 rounded-xl bg-[#064e3b] text-white space-y-1">
          <div className="text-[11px] uppercase tracking-wide text-emerald-200 font-semibold">
            Caisse totale cumulée
          </div>
          <div className="text-xl font-bold tabular-nums text-[#fbbf24]">{formatF(totalCash)}</div>
        </div>
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 space-y-1">
          <div className="text-[11px] uppercase tracking-wide text-blue-800 font-semibold">
            CA du jour (tous points)
          </div>
          <div className="text-xl font-bold tabular-nums text-blue-950">+{formatF(totalTodayCa)}</div>
        </div>
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-1">
          <div className="text-[11px] uppercase tracking-wide text-rose-800 font-semibold">
            Crédits clients cumulés
          </div>
          <div className="text-xl font-bold tabular-nums text-rose-950">{formatF(totalDebts)}</div>
        </div>
      </div>

      {/* Tableau par établissement */}
      <div className="divide-y divide-amber-200/70 border border-amber-200 rounded-xl overflow-hidden bg-[#faf5e8]/50">
        {summaries.map((item) => {
          const isCurrent = item.id === activeShopId
          const Icon = item.activity === 'resto' ? Utensils : item.activity === 'prestations' ? Scissors : Store
          return (
            <div
              key={item.id}
              className={`p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                isCurrent ? 'bg-amber-50/90' : 'bg-white'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center justify-center flex-shrink-0">
                  <Icon className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-stone-900 truncate">{item.name}</span>
                    <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 border border-stone-200">
                      {getActivityLabel(item.activity)}
                    </span>
                    {isCurrent && (
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300">
                        Ouvert
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 sm:gap-4 font-mono text-xs flex-wrap justify-between sm:justify-end">
                <div>
                  <span className="text-[10px] text-stone-500 block">Caisse</span>
                  <span className="font-bold text-emerald-900 tabular-nums">{formatF(item.cashDrawer)}</span>
                </div>
                <div>
                  <span className="text-[10px] text-stone-500 block">CA jour</span>
                  <span className="font-bold text-blue-900 tabular-nums">+{formatF(item.todayCa)}</span>
                </div>
                <div>
                  <span className="text-[10px] text-stone-500 block">Crédits</span>
                  <span className="font-bold text-rose-800 tabular-nums">{formatF(item.clientDebts)}</span>
                </div>

                {!isCurrent && onSelectShop && (
                  <button
                    type="button"
                    onClick={() => onSelectShop(item.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#064e3b] hover:bg-[#075e47] text-[#f59e0b] text-xs font-semibold flex items-center gap-1 cursor-pointer active:scale-[0.97] transition-colors"
                  >
                    <span>Ouvrir</span>
                    <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
