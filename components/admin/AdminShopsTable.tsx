'use client'

import React, { useMemo, useState } from 'react'
import { formatPrice } from '@/lib/penUtils'
import { Search, Eye, Users, X, MessageCircle, Download, ArrowUpDown, Ban, CheckCircle2, Crown, Loader } from 'lucide-react'

export type AdminSubscriptionPlan =
  | 'trial'
  | 'solo'
  | 'pro'
  | 'multi'
  | 'solo_annual'
  | 'pro_annual'
  | 'multi_annual'
  | 'lifetime'

export interface AdminShopBillingPatch {
  subscription_status?: 'trial' | 'active' | 'lifetime' | 'suspended'
  subscription_plan?: AdminSubscriptionPlan
  monthly_revenue_fcfa?: number
  suspended_reason?: string | null
}

export interface AdminShop {
  shop_id: string
  name: string
  owner_email: string
  transactions_count: number
  products_count?: number
  total_sales: number
  cash_balance: number
  employees_count: number
  created_at: string
  last_sale_at?: string | null
  has_shop_record?: boolean
  sync_status?: 'active' | 'idle' | 'warning'
  subscription_status?: 'trial' | 'active' | 'lifetime' | 'suspended'
  subscription_plan?: AdminSubscriptionPlan
  monthly_revenue_fcfa?: number
  suspended_reason?: string | null
}

const PLAN_OPTIONS: Array<{
  value: AdminSubscriptionPlan
  label: string
  mrr: number
  annualTotal?: number
  status: 'trial' | 'active' | 'lifetime'
}> = [
  { value: 'trial', label: 'Essai · 0 F', mrr: 0, status: 'trial' },
  { value: 'solo', label: 'Solo · 2 500 F/mois', mrr: 2500, status: 'active' },
  { value: 'pro', label: 'Pro · 5 000 F/mois', mrr: 5000, status: 'active' },
  { value: 'multi', label: 'Multi · 10 000 F/mois', mrr: 10000, status: 'active' },
  { value: 'solo_annual', label: 'Solo Annuel · 25 000 F/an', mrr: 2083, annualTotal: 25000, status: 'active' },
  { value: 'pro_annual', label: 'Pro Annuel · 50 000 F/an', mrr: 4167, annualTotal: 50000, status: 'active' },
  { value: 'multi_annual', label: 'Multi Annuel · 100 000 F/an', mrr: 8333, annualTotal: 100000, status: 'active' },
  { value: 'lifetime', label: 'Accès à vie', mrr: 0, status: 'lifetime' },
]

const LIFETIME_OWNER_EMAILS = new Set([
  'tolkeeee@gmail.com',
  'tolkeeeee@gmail.com',
  'admin@cahier.com',
])

type AdminFilterMode = 'all' | 'active7d' | 'paying' | 'suspended' | 'followup'
type AdminSortMode = 'volume_desc' | 'mrr_desc' | 'recent_activity' | 'tx_desc' | 'newest'

function formatRelativeSync(isoDate?: string | null): string {
  if (!isoDate) return 'Aucune vente reçue'
  const diffMs = Date.now() - new Date(isoDate).getTime()
  if (isNaN(diffMs) || diffMs < 0) return "À l'instant"
  const mins = Math.floor(diffMs / 60_000)
  if (mins < 2) return "À l'instant"
  if (mins < 60) return `Il y a ${mins} min`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `Il y a ${hours} h`
  const days = Math.floor(hours / 24)
  return `Il y a ${days} j`
}

function getTrialBadge(createdAt?: string): { label: string; tone: string; daysLeft: number } {
  if (!createdAt) {
    return { label: 'N/A', tone: 'bg-stone-100 text-stone-600 border-stone-200', daysLeft: 0 }
  }
  const createdMs = new Date(createdAt).getTime()
  if (isNaN(createdMs)) {
    return { label: 'N/A', tone: 'bg-stone-100 text-stone-600 border-stone-200', daysLeft: 0 }
  }
  const daysElapsed = Math.max(0, Math.floor((Date.now() - createdMs) / 86_400_000))
  const daysLeft = Math.max(0, 14 - daysElapsed)
  if (daysLeft > 3) {
    return { label: `Essai · J-${daysLeft}`, tone: 'bg-emerald-50 text-emerald-800 border-emerald-200', daysLeft }
  }
  if (daysLeft > 0) {
    return { label: `Fin proche · J-${daysLeft}`, tone: 'bg-amber-50 text-amber-900 border-amber-300', daysLeft }
  }
  return { label: 'Essai terminé', tone: 'bg-rose-50 text-rose-800 border-rose-200', daysLeft: 0 }
}

interface AdminShopsTableProps {
  shops: AdminShop[]
  searchQuery: string
  onSearchChange: (q: string) => void
  onInspectShop: (shopId: string, shopName: string) => void
  onUpdateShopBilling?: (shop: AdminShop, patch: AdminShopBillingPatch) => Promise<void>
  updatingShopId?: string | null
}

export const AdminShopsTable: React.FC<AdminShopsTableProps> = ({
  shops,
  searchQuery,
  onSearchChange,
  onInspectShop,
  onUpdateShopBilling,
  updatingShopId,
}) => {
  const [filterMode, setFilterMode] = useState<AdminFilterMode>('all')
  const [sortMode, setSortMode] = useState<AdminSortMode>('volume_desc')

  const now = Date.now()
  const sevenDaysMs = 7 * 86_400_000

  const isLifetimeShop = (s: AdminShop) =>
    s.subscription_status === 'lifetime' ||
    s.subscription_plan === 'lifetime' ||
    LIFETIME_OWNER_EMAILS.has((s.owner_email || '').toLowerCase().trim())

  const isSuspendedShop = (s: AdminShop) => !isLifetimeShop(s) && s.subscription_status === 'suspended'

  const isPayingShop = (s: AdminShop) => !isSuspendedShop(s) && Number(s.monthly_revenue_fcfa || 0) > 0

  const isActive7d = (s: AdminShop) => {
    if (!s.last_sale_at) return false
    const t = new Date(s.last_sale_at).getTime()
    return !isNaN(t) && now - t <= sevenDaysMs
  }

  const isNeedsFollowUp = (s: AdminShop) => !isSuspendedShop(s) && !isActive7d(s)

  const filteredAndSortedShops = useMemo(() => {
    const filtered = shops.filter((s) => {
      if (filterMode === 'active7d' && !isActive7d(s)) return false
      if (filterMode === 'paying' && !isPayingShop(s)) return false
      if (filterMode === 'suspended' && !isSuspendedShop(s)) return false
      if (filterMode === 'followup' && !isNeedsFollowUp(s)) return false

      if (!searchQuery.trim()) return true
      const q = searchQuery.toLowerCase()
      return (
        s.name.toLowerCase().includes(q) ||
        (s.owner_email || '').toLowerCase().includes(q) ||
        s.shop_id.toLowerCase().includes(q)
      )
    })

    return [...filtered].sort((a, b) => {
      if (sortMode === 'mrr_desc') {
        const mrrA = isSuspendedShop(a) ? -1 : Number(a.monthly_revenue_fcfa || 0)
        const mrrB = isSuspendedShop(b) ? -1 : Number(b.monthly_revenue_fcfa || 0)
        return (mrrB - mrrA) || (b.total_sales - a.total_sales)
      }
      if (sortMode === 'volume_desc') return (b.total_sales - a.total_sales) || (b.transactions_count - a.transactions_count)
      if (sortMode === 'tx_desc') return b.transactions_count - a.transactions_count
      if (sortMode === 'newest') {
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      }
      const timeA = a.last_sale_at ? new Date(a.last_sale_at).getTime() : 0
      const timeB = b.last_sale_at ? new Date(b.last_sale_at).getTime() : 0
      return (timeB - timeA) || (b.transactions_count - a.transactions_count)
    })
  }, [shops, searchQuery, filterMode, sortMode])

  const handleExportCsv = () => {
    const headers = ['Boutique', 'Email', 'ID', 'Plan', 'Statut Abonnement', 'Revenu Mensuel (FCFA)', 'Transactions', 'Articles', 'Ventes Cumulees (FCFA)', 'Tiroir Caisse (FCFA)', 'Equipe', 'Derniere Activite', 'Date Inscription']
    const rows = filteredAndSortedShops.map((s) => {
      const statusLabel = isLifetimeShop(s)
        ? 'Accès à vie'
        : isSuspendedShop(s)
        ? 'Suspendue'
        : s.subscription_status === 'active'
        ? 'Abonnée'
        : getTrialBadge(s.created_at).label
      return [
        `"${(s.name || '').replace(/"/g, '""')}"`,
        `"${(s.owner_email || '').replace(/"/g, '""')}"`,
        `"${s.shop_id}"`,
        `"${s.subscription_plan || (isLifetimeShop(s) ? 'lifetime' : 'trial')}"`,
        `"${statusLabel}"`,
        isSuspendedShop(s) ? 0 : Number(s.monthly_revenue_fcfa || 0),
        s.transactions_count,
        s.products_count ?? 0,
        s.total_sales,
        s.cash_balance,
        s.employees_count,
        `"${formatRelativeSync(s.last_sale_at)}"`,
        `"${s.created_at ? new Date(s.created_at).toLocaleDateString('fr-FR') : ''}"`,
      ].join(',')
    })
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Boutiques_Cahier_Numerique_${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleFollowUpWhatsApp = (shop: AdminShop) => {
    const suspended = isSuspendedShop(shop)
    const active = isActive7d(shop)
    const msg = suspended
      ? `Bonjour ! L'accès de votre boutique *${shop.name}* sur Cahier Numérique est actuellement suspendu en attente de règlement de votre abonnement mensuel. Envoyez votre paiement Mobile Money et nous réactivons immédiatement votre cahier.`
      : shop.transactions_count === 0
        ? `Bonjour ! J'ai vu que votre boutique *${shop.name}* est créée sur Cahier Numérique. Avez-vous besoin d'un coup de main de 3 minutes pour saisir vos 5 premiers produits et démarrer ?`
        : !active
        ? `Bonjour ! Petit coucou de l'équipe Cahier Numérique concernant *${shop.name}*. Tout se passe bien avec votre cahier de caisse ? N'hésitez pas si vous avez une question.`
        : `Bonjour ! Merci pour votre confiance sur Cahier Numérique avec *${shop.name}*. Je reste disponible si vous avez besoin d'aide ou pour activer votre formule.`
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank')
  }

  const handlePlanChange = async (shop: AdminShop, nextPlan: AdminSubscriptionPlan) => {
    if (!onUpdateShopBilling) return
    const opt = PLAN_OPTIONS.find((p) => p.value === nextPlan)
    if (!opt) return
    await onUpdateShopBilling(shop, {
      subscription_plan: opt.value,
      subscription_status: opt.status,
      monthly_revenue_fcfa: opt.mrr,
      suspended_reason: null,
    })
  }

  const handleToggleSuspend = async (shop: AdminShop) => {
    if (!onUpdateShopBilling || isLifetimeShop(shop)) return
    const currentlySuspended = isSuspendedShop(shop)
    if (!currentlySuspended) {
      const ok = window.confirm(
        `Suspendre l'accès de "${shop.name}" (${shop.owner_email || shop.shop_id}) ?\n\nLa boutique verra un écran "Compte suspendu" jusqu'à réactivation.`
      )
      if (!ok) return
      await onUpdateShopBilling(shop, {
        subscription_status: 'suspended',
        suspended_reason: 'Abonnement non réglé',
      })
    } else {
      const restoredStatus = Number(shop.monthly_revenue_fcfa || 0) > 0 ? 'active' : 'trial'
      await onUpdateShopBilling(shop, {
        subscription_status: restoredStatus,
        suspended_reason: null,
      })
    }
  }

  const activeCount = shops.filter(isActive7d).length
  const payingCount = shops.filter(isPayingShop).length
  const suspendedCount = shops.filter(isSuspendedShop).length
  const followUpCount = shops.filter(isNeedsFollowUp).length

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" strokeWidth={1.5} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  onSearchChange('')
                }
              }}
              placeholder="Boutique, e-mail ou ID"
              className="w-full pl-9 pr-9 py-2 bg-[#faf5e8] border border-[#e2d6be] rounded-xl text-xs text-stone-900 placeholder-stone-400 focus:outline-none focus:border-emerald-700"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 transition-colors cursor-pointer"
                title="Effacer la recherche"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            )}
          </div>

          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-[#faf5e8] border border-[#e2d6be] flex-wrap">
            {(
              [
                { id: 'all', label: `Toutes (${shops.length})` },
                { id: 'active7d', label: `Actives 7j (${activeCount})` },
                { id: 'paying', label: `Abonnées (${payingCount})` },
                { id: 'suspended', label: `Suspendues (${suspendedCount})` },
                { id: 'followup', label: `À relancer (${followUpCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors active:scale-[0.97] cursor-pointer ${
                  filterMode === tab.id
                    ? 'bg-[#064e3b] text-white shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900 hover:bg-white/70'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative inline-flex items-center">
            <ArrowUpDown className="w-3.5 h-3.5 text-stone-500 absolute left-2.5 pointer-events-none" strokeWidth={1.75} />
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as AdminSortMode)}
              className="pl-7 pr-3 py-1.5 bg-[#faf5e8] border border-[#e2d6be] rounded-xl text-xs text-stone-800 font-medium focus:outline-none focus:border-emerald-700 cursor-pointer"
            >
              <option value="volume_desc">Classement : Volume CA</option>
              <option value="mrr_desc">Classement : Revenu (MRR)</option>
              <option value="recent_activity">Tri : Dernière activité</option>
              <option value="tx_desc">Tri : Plus de transactions</option>
              <option value="newest">Tri : Plus récentes</option>
            </select>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredAndSortedShops.length === 0}
            className="px-3 py-1.5 rounded-xl bg-[#faf5e8] hover:bg-white border border-[#e2d6be] text-stone-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors active:scale-[0.97] cursor-pointer disabled:opacity-40"
            title="Exporter la liste des boutiques en CSV"
          >
            <Download className="w-3.5 h-3.5 text-stone-600" strokeWidth={1.75} />
            <span>CSV</span>
          </button>
        </div>
      </div>

      <div className="bg-[#faf5e8] rounded-2xl border border-[#e2d6be] overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#f5efe0] border-b border-[#e2d6be] text-xs font-medium text-stone-600">
                <th className="px-4 py-3">Boutique / Gérant</th>
                <th className="px-4 py-3">Formule &amp; Revenu</th>
                <th className="px-4 py-3">Sync cloud</th>
                <th className="px-4 py-3 text-center">Ventes</th>
                <th className="px-4 py-3 text-right">Volume CA</th>
                <th className="px-4 py-3 text-right">Tiroir caisse</th>
                <th className="px-4 py-3 text-center">Équipe</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e2d6be]/60 text-xs">
              {filteredAndSortedShops.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-stone-500">
                    Aucune boutique ne correspond à ce filtre.
                  </td>
                </tr>
              )}
              {filteredAndSortedShops.map((shop, index) => {
                const status = shop.sync_status || (shop.transactions_count > 0 ? 'active' : 'idle')
                const statusUi = status === 'warning'
                  ? { label: 'Fiche à vérifier', dot: 'bg-rose-600', pill: 'bg-rose-50 text-rose-800 border-rose-200' }
                  : status === 'active'
                    ? { label: 'Synchronisé', dot: 'bg-emerald-600', pill: 'bg-emerald-50 text-emerald-800 border-emerald-200' }
                    : { label: 'En attente', dot: 'bg-amber-500', pill: 'bg-amber-50 text-amber-800 border-amber-200' }
                const trial = getTrialBadge(shop.created_at)
                const lifetime = isLifetimeShop(shop)
                const suspended = isSuspendedShop(shop)
                const isUpdating = updatingShopId === shop.shop_id
                const currentPlan = lifetime ? 'lifetime' : (shop.subscription_plan || 'trial')
                const showRank = sortMode === 'volume_desc' || sortMode === 'mrr_desc'

                return (
                <tr
                  key={shop.shop_id}
                  className={`transition-colors ${suspended ? 'bg-rose-50/45 hover:bg-rose-50/70' : 'hover:bg-white/60'}`}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-start gap-2">
                      {showRank && (
                        <span className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold font-mono tabular-nums flex-shrink-0 ${
                          index === 0
                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                            : 'bg-stone-100 text-stone-600 border border-stone-200'
                        }`}>
                          #{index + 1}
                        </span>
                      )}
                      <div>
                        <p className={`font-semibold text-sm ${suspended ? 'text-rose-950 line-through decoration-rose-400' : 'text-stone-900'}`}>
                          {shop.name}
                        </p>
                        <p className="text-[11px] text-stone-500">{shop.owner_email || 'Boutique sans e-mail'}</p>
                      </div>
                    </div>
                  </td>

                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-1 items-start">
                      {lifetime ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-950 border border-amber-300 text-[11px] font-semibold">
                          <Crown className="w-3 h-3 text-amber-700" strokeWidth={2} />
                          <span>Accès à vie</span>
                        </span>
                      ) : (
                        <>
                          <select
                            value={currentPlan}
                            disabled={isUpdating || !onUpdateShopBilling}
                            onChange={(e) => handlePlanChange(shop, e.target.value as AdminSubscriptionPlan)}
                            className="px-2 py-1 rounded-lg bg-white border border-stone-200 text-[11px] font-medium text-stone-800 focus:outline-none focus:border-emerald-700 cursor-pointer disabled:opacity-50"
                            title="Définir la formule mensuelle ou annuelle de cette boutique"
                          >
                            {PLAN_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          {suspended ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-900 border border-rose-300 text-[10px] font-semibold">
                              <Ban className="w-2.5 h-2.5" strokeWidth={2} />
                              <span>Suspendue</span>
                            </span>
                          ) : Number(shop.monthly_revenue_fcfa || 0) > 0 ? (
                            (() => {
                              const matchedOpt = PLAN_OPTIONS.find((p) => p.value === currentPlan)
                              if (matchedOpt?.annualTotal) {
                                return (
                                  <span className="text-[11px] font-mono tabular-nums font-semibold text-emerald-700">
                                    {formatPrice(matchedOpt.annualTotal)}/an <span className="text-[10px] text-stone-500 font-normal">(≈ {formatPrice(Number(shop.monthly_revenue_fcfa || 0))}/m)</span>
                                  </span>
                                )
                              }
                              return (
                                <span className="text-[11px] font-mono tabular-nums font-semibold text-emerald-700">
                                  +{formatPrice(Number(shop.monthly_revenue_fcfa || 0))}/mois
                                </span>
                              )
                            })()
                          ) : (
                            <span className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[10px] font-medium font-mono tabular-nums ${trial.tone}`}>
                              {trial.label}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </td>

                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-1 items-start">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium ${statusUi.pill}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${statusUi.dot}`} />
                        <span>{statusUi.label}</span>
                      </span>
                      <span className="text-[11px] text-stone-500 font-mono tabular-nums">
                        {formatRelativeSync(shop.last_sale_at)} · {shop.products_count ?? 0} art.
                      </span>
                    </div>
                  </td>

                  <td className="px-4 py-3 text-center text-stone-700">
                    <span className="px-2 py-0.5 rounded-md bg-white border border-stone-200 font-mono tabular-nums">
                      {shop.transactions_count}
                    </span>
                  </td>

                  <td className="px-4 py-3 text-right font-semibold text-stone-900 font-mono tabular-nums">
                    {formatPrice(shop.total_sales)}
                  </td>

                  <td className="px-4 py-3 text-right text-emerald-700 font-semibold font-mono tabular-nums">
                    {formatPrice(shop.cash_balance)}
                  </td>

                  <td className="px-4 py-3 text-center text-stone-600">
                    <span className="inline-flex items-center justify-center gap-1 font-mono tabular-nums">
                      <Users className="w-3.5 h-3.5 text-stone-400" strokeWidth={1.5} />
                      <span>{shop.employees_count}</span>
                    </span>
                  </td>

                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5 justify-end">
                      {!lifetime && onUpdateShopBilling && (
                        <button
                          type="button"
                          disabled={isUpdating}
                          onClick={() => handleToggleSuspend(shop)}
                          className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 active:scale-[0.97] transition-colors cursor-pointer disabled:opacity-50 ${
                            suspended
                              ? 'bg-emerald-700 hover:bg-emerald-800 text-white border-emerald-800'
                              : 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-200'
                          }`}
                          title={suspended ? `Réactiver ${shop.name}` : `Suspendre ${shop.name} pour impayé`}
                        >
                          {isUpdating ? (
                            <Loader className="w-3 h-3 animate-spin" />
                          ) : suspended ? (
                            <CheckCircle2 className="w-3 h-3" strokeWidth={1.75} />
                          ) : (
                            <Ban className="w-3 h-3" strokeWidth={1.75} />
                          )}
                          <span>{suspended ? 'Réactiver' : 'Suspendre'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleFollowUpWhatsApp(shop)}
                        className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 active:scale-[0.97] transition-colors cursor-pointer"
                        title={`Relancer / contacter ${shop.name} sur WhatsApp`}
                      >
                        <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onInspectShop(shop.shop_id, shop.name)}
                        className="px-2.5 py-1.5 rounded-lg bg-white text-stone-800 border border-stone-200 hover:bg-stone-50 active:scale-[0.97] transition-colors font-medium text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-stone-500" strokeWidth={1.5} />
                        <span>Cahier</span>
                      </button>
                    </div>
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
