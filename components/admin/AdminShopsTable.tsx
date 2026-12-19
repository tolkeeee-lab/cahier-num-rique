'use client'

import React, { useMemo, useState } from 'react'
import { formatPrice } from '@/lib/penUtils'
import { Search, Eye, Users, X, MessageCircle, Download, ArrowUpDown } from 'lucide-react'

interface AdminShop {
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
}

type AdminFilterMode = 'all' | 'active7d' | 'followup' | 'trial'
type AdminSortMode = 'recent_activity' | 'volume_desc' | 'tx_desc' | 'newest'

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
}

export const AdminShopsTable: React.FC<AdminShopsTableProps> = ({
  shops,
  searchQuery,
  onSearchChange,
  onInspectShop,
}) => {
  const [filterMode, setFilterMode] = useState<AdminFilterMode>('all')
  const [sortMode, setSortMode] = useState<AdminSortMode>('recent_activity')

  const now = Date.now()
  const sevenDaysMs = 7 * 86_400_000

  const isActive7d = (s: AdminShop) => {
    if (!s.last_sale_at) return false
    const t = new Date(s.last_sale_at).getTime()
    return !isNaN(t) && now - t <= sevenDaysMs
  }

  const isNeedsFollowUp = (s: AdminShop) => !isActive7d(s)

  const filteredAndSortedShops = useMemo(() => {
    const filtered = shops.filter((s) => {
      if (filterMode === 'active7d' && !isActive7d(s)) return false
      if (filterMode === 'followup' && !isNeedsFollowUp(s)) return false
      if (filterMode === 'trial' && getTrialBadge(s.created_at).daysLeft <= 0) return false

      if (!searchQuery.trim()) return true
      const q = searchQuery.toLowerCase()
      return (
        s.name.toLowerCase().includes(q) ||
        (s.owner_email || '').toLowerCase().includes(q) ||
        s.shop_id.toLowerCase().includes(q)
      )
    })

    return [...filtered].sort((a, b) => {
      if (sortMode === 'volume_desc') return b.total_sales - a.total_sales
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
    const headers = ['Boutique', 'Email', 'ID', 'Statut Essai', 'Transactions', 'Articles', 'Ventes Cumulees (FCFA)', 'Tiroir Caisse (FCFA)', 'Equipe', 'Derniere Activite', 'Date Inscription']
    const rows = filteredAndSortedShops.map((s) => {
      const trial = getTrialBadge(s.created_at)
      return [
        `"${(s.name || '').replace(/"/g, '""')}"`,
        `"${(s.owner_email || '').replace(/"/g, '""')}"`,
        `"${s.shop_id}"`,
        `"${trial.label}"`,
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
    const active = isActive7d(shop)
    const msg =
      shop.transactions_count === 0
        ? `Bonjour ! J'ai vu que votre boutique *${shop.name}* est créée sur Cahier Numérique. Avez-vous besoin d'un coup de main de 3 minutes pour saisir vos 5 premiers produits et démarrer ?`
        : !active
        ? `Bonjour ! Petit coucou de l'équipe Cahier Numérique concernant *${shop.name}*. Tout se passe bien avec votre cahier de caisse ? N'hésitez pas si vous avez une question.`
        : `Bonjour ! Merci pour votre confiance sur Cahier Numérique avec *${shop.name}*. Je reste disponible si vous avez besoin d'aide ou pour activer votre formule.`
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank')
  }

  const activeCount = shops.filter(isActive7d).length
  const followUpCount = shops.length - activeCount

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative w-full sm:w-72">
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
              placeholder="Rechercher par boutique, e-mail ou ID"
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

          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-[#faf5e8] border border-[#e2d6be]">
            {(
              [
                { id: 'all', label: `Toutes (${shops.length})` },
                { id: 'active7d', label: `Actives 7j (${activeCount})` },
                { id: 'followup', label: `À relancer (${followUpCount})` },
                { id: 'trial', label: 'En essai' },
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
              <option value="recent_activity">Tri : Dernière activité</option>
              <option value="volume_desc">Tri : Plus gros volume CA</option>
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
            <span>Exporter CSV</span>
          </button>
        </div>
      </div>

      <div className="bg-[#faf5e8] rounded-2xl border border-[#e2d6be] overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#f5efe0] border-b border-[#e2d6be] text-xs font-medium text-stone-600">
                <th className="px-4 py-3">Boutique / Gérant</th>
                <th className="px-4 py-3">Essai / Inscription</th>
                <th className="px-4 py-3">Sync cloud</th>
                <th className="px-4 py-3 text-center">Transactions</th>
                <th className="px-4 py-3 text-right">Ventes cumulées</th>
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
              {filteredAndSortedShops.map((shop) => {
                const status = shop.sync_status || (shop.transactions_count > 0 ? 'active' : 'idle')
                const statusUi = status === 'warning'
                  ? { label: 'Fiche à vérifier', dot: 'bg-rose-600', pill: 'bg-rose-50 text-rose-800 border-rose-200' }
                  : status === 'active'
                    ? { label: 'Synchronisé', dot: 'bg-emerald-600', pill: 'bg-emerald-50 text-emerald-800 border-emerald-200' }
                    : { label: 'En attente', dot: 'bg-amber-500', pill: 'bg-amber-50 text-amber-800 border-amber-200' }
                const trial = getTrialBadge(shop.created_at)

                return (
                <tr key={shop.shop_id} className="hover:bg-white/60 transition-colors">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-stone-900 text-sm">{shop.name}</p>
                    <p className="text-[11px] text-stone-500">{shop.owner_email || 'Boutique sans e-mail'}</p>
                  </td>

                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-1 items-start">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium font-mono tabular-nums ${trial.tone}`}>
                        {trial.label}
                      </span>
                      {shop.created_at && (
                        <span className="text-[11px] text-stone-500 font-mono tabular-nums">
                          {new Date(shop.created_at).toLocaleDateString('fr-FR')}
                        </span>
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
                        <span>Voir cahier</span>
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
