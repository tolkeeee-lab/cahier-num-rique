'use client'

import React from 'react'
import { formatPrice } from '@/lib/penUtils'

interface AdminKPIs {
  totalBoutiques: number
  totalUsers: number
  globalTransactions: number
  globalVolumeSales: number
}

interface AdminShopSummary {
  transactions_count: number
  last_sale_at?: string | null
  created_at?: string
}

interface AdminStatsCardsProps {
  kpis: AdminKPIs | null
  shops?: AdminShopSummary[]
}

export const AdminStatsCards: React.FC<AdminStatsCardsProps> = ({ kpis, shops = [] }) => {
  if (!kpis) return null

  const sevenDaysMs = 7 * 86_400_000
  const now = Date.now()
  const active7d = shops.filter((s) => {
    if (!s.last_sale_at) return false
    const t = new Date(s.last_sale_at).getTime()
    return !isNaN(t) && now - t <= sevenDaysMs
  }).length
  const retentionPct = kpis.totalBoutiques > 0 ? Math.round((active7d / kpis.totalBoutiques) * 100) : 0
  const needsFollowUp = shops.filter((s) => {
    if (s.transactions_count === 0 || !s.last_sale_at) return true
    const t = new Date(s.last_sale_at).getTime()
    return !isNaN(t) && now - t > sevenDaysMs
  }).length

  return (
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
      <div className="bg-[#faf5e8] p-4 rounded-xl border border-[#e2d6be] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] space-y-1">
        <div className="flex items-center justify-between gap-1.5 text-xs font-medium text-stone-600">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-stone-500" />
            <span>Boutiques</span>
          </span>
          <span className="font-mono tabular-nums text-[11px] text-emerald-700 font-semibold">
            {active7d} active{active7d > 1 ? 's' : ''} ({retentionPct}%)
          </span>
        </div>
        <p className="text-xl font-semibold text-stone-900 font-mono tabular-nums">
          {kpis.totalBoutiques}
        </p>
      </div>

      <div className="bg-[#faf5e8] p-4 rounded-xl border border-[#e2d6be] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] space-y-1">
        <div className="flex items-center gap-1.5 text-xs font-medium text-stone-600">
          <span className="w-2 h-2 rounded-full bg-emerald-600" />
          <span>Utilisateurs</span>
        </div>
        <p className="text-xl font-semibold text-stone-900 font-mono tabular-nums">
          {kpis.totalUsers}
        </p>
      </div>

      <div className="bg-[#faf5e8] p-4 rounded-xl border border-[#e2d6be] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] space-y-1">
        <div className="flex items-center gap-1.5 text-xs font-medium text-stone-600">
          <span className="w-2 h-2 rounded-full bg-amber-600" />
          <span>Transactions</span>
        </div>
        <p className="text-xl font-semibold text-stone-900 font-mono tabular-nums">
          {kpis.globalTransactions}
        </p>
      </div>

      <div className="bg-[#064e3b] p-4 rounded-xl border border-[#064e3b] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_-4px_rgba(6,78,59,0.35)] space-y-1">
        <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-100/90">
          <span className="w-2 h-2 rounded-full bg-amber-400" />
          <span>Volume réseau</span>
        </div>
        <p className="text-lg font-semibold text-white font-mono truncate tabular-nums">
          {formatPrice(kpis.globalVolumeSales)}
        </p>
      </div>

      <div className={`col-span-2 lg:col-span-1 p-4 rounded-xl border shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] space-y-1 ${
        needsFollowUp > 0
          ? 'bg-amber-50/90 border-amber-300/80'
          : 'bg-emerald-50/90 border-emerald-300/80'
      }`}>
        <div className={`flex items-center gap-1.5 text-xs font-medium ${needsFollowUp > 0 ? 'text-amber-900' : 'text-emerald-900'}`}>
          <span className={`w-2 h-2 rounded-full ${needsFollowUp > 0 ? 'bg-amber-500' : 'bg-emerald-600'}`} />
          <span>À relancer (7j+)</span>
        </div>
        <p className={`text-xl font-semibold font-mono tabular-nums ${needsFollowUp > 0 ? 'text-amber-950' : 'text-emerald-950'}`}>
          {needsFollowUp}
        </p>
      </div>
    </div>
  )
}
