'use client'

import React, { useEffect, useMemo, useState } from 'react'
import {
  Phone,
  MessageCircle,
  Plus,
  Search,
  MapPin,
  Trash2,
  Download,
  CheckCircle2,
  X,
  UserPlus,
} from 'lucide-react'

export type ProspectStatus = 'to_contact' | 'contacted' | 'demo_done' | 'won' | 'lost'

export interface FieldProspect {
  id: string
  name: string
  phone: string
  location: string
  activity: string
  status: ProspectStatus
  notes: string
  created_at: string
  last_contacted_at?: string
}

const STORAGE_KEY = 'cahier_admin_field_prospects_v1'

const STATUS_META: Record<ProspectStatus, { label: string; badge: string }> = {
  to_contact: {
    label: 'À contacter',
    badge: 'bg-stone-100 text-stone-700 border-stone-300',
  },
  contacted: {
    label: 'Contacté',
    badge: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  demo_done: {
    label: 'Démo faite',
    badge: 'bg-amber-50 text-amber-900 border-amber-300',
  },
  won: {
    label: 'Client gagné',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  },
  lost: {
    label: 'Pas intéressé',
    badge: 'bg-rose-50 text-rose-800 border-rose-200',
  },
}

const ACTIVITIES = [
  'Boutique / Alimentation',
  'Boissons / Dépôt',
  'Quincaillerie',
  'Cosmétiques / Mode',
  'Pharmacie / Parapharmacie',
  'Resto / Maquis',
  'Prestations / Services',
  'Autre',
]

function normalizeBeninWhatsApp(rawPhone: string): string {
  const digits = rawPhone.replace(/[^\d]/g, '')
  if (!digits) return ''
  if (digits.startsWith('229') && digits.length >= 11) return digits
  if (digits.startsWith('00229')) return digits.slice(2)
  // Numéro béninois local (8 ou 10 chiffres commençant par 01)
  if (digits.length === 10 && digits.startsWith('01')) return `229${digits}`
  if (digits.length === 8) return `22901${digits}`
  return digits
}

export const AdminProspectsTab: React.FC = () => {
  const [prospects, setProspects] = useState<FieldProspect[]>([])
  const [loaded, setLoaded] = useState(false)

  // Formulaire ajout rapide terrain
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [location, setLocation] = useState('')
  const [activity, setActivity] = useState(ACTIVITIES[0])
  const [notes, setNotes] = useState('')

  // Filtres & recherche
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | ProspectStatus>('all')

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) setProspects(parsed)
      }
    } catch {}
    setLoaded(true)
  }, [])

  useEffect(() => {
    if (!loaded) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prospects))
    } catch {}
  }, [prospects, loaded])

  const handleAddProspect = (e: React.FormEvent) => {
    e.preventDefault()
    const cleanName = name.trim()
    const cleanPhone = phone.trim()
    if (!cleanName || !cleanPhone) return

    const item: FieldProspect = {
      id: `prs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      phone: cleanPhone,
      location: location.trim(),
      activity,
      status: 'to_contact',
      notes: notes.trim(),
      created_at: new Date().toISOString(),
    }

    setProspects((prev) => [item, ...prev])
    setName('')
    setPhone('')
    setLocation('')
    setNotes('')
  }

  const updateStatus = (id: string, status: ProspectStatus) => {
    setProspects((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              status,
              last_contacted_at: status === 'contacted' || status === 'demo_done' ? new Date().toISOString() : p.last_contacted_at,
            }
          : p
      )
    )
  }

  const deleteProspect = (id: string) => {
    setProspects((prev) => prev.filter((p) => p.id !== id))
  }

  const openWhatsAppProspect = (p: FieldProspect, isFollowUp = false) => {
    const waNumber = normalizeBeninWhatsApp(p.phone)
    const message = isFollowUp
      ? `Bonjour ${p.name} ! Petit coucou suite à notre échange sur *Cahier Numérique* 🙂 Si vous voulez tester gratuitement 14 jours sur 2 ou 3 de vos produits, je peux vous aider en 3 minutes aujourd'hui : https://cahier-num-rique.vercel.app`
      : `Bonjour ${p.name} !\nSuite à notre rencontre, voici le lien vers *Cahier Numérique*, l'application simple qui remplace le cahier papier de la boutique (tiroir-caisse exact, stock en temps réel, crédits clients, vrai bénéfice — même sans Internet).\n\nEssai gratuit 14 jours (puis dès 2 500 FCFA/mois par Mobile Money) :\nhttps://cahier-num-rique.vercel.app\n\nRépondez-moi « OK » si vous voulez que je configure vos premiers produits avec vous !`

    if (p.status === 'to_contact') {
      updateStatus(p.id, 'contacted')
    }

    const url = waNumber
      ? `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`
    window.open(url, '_blank')
  }

  const handleExportCsv = () => {
    const headers = ['Nom / Boutique', 'Telephone', 'Quartier / Marche', 'Activite', 'Statut', 'Notes', 'Date ajout']
    const rows = filteredProspects.map((p) =>
      [
        `"${p.name.replace(/"/g, '""')}"`,
        `"${p.phone.replace(/"/g, '""')}"`,
        `"${p.location.replace(/"/g, '""')}"`,
        `"${p.activity.replace(/"/g, '""')}"`,
        `"${STATUS_META[p.status].label}"`,
        `"${p.notes.replace(/"/g, '""')}"`,
        `"${new Date(p.created_at).toLocaleDateString('fr-FR')}"`,
      ].join(',')
    )
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Prospection_Terrain_${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const filteredProspects = useMemo(() => {
    return prospects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false
      if (!searchQuery.trim()) return true
      const q = searchQuery.toLowerCase()
      return (
        p.name.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q) ||
        p.notes.toLowerCase().includes(q)
      )
    })
  }, [prospects, searchQuery, statusFilter])

  const stats = useMemo(() => {
    const total = prospects.length
    const toContact = prospects.filter((p) => p.status === 'to_contact').length
    const demos = prospects.filter((p) => p.status === 'demo_done').length
    const won = prospects.filter((p) => p.status === 'won').length
    const conversion = total > 0 ? Math.round((won / total) * 100) : 0
    return { total, toContact, demos, won, conversion }
  }, [prospects])

  return (
    <div className="space-y-5">
      {/* KPI Prospection */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#faf5e8] p-4 rounded-xl border border-[#e2d6be] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] space-y-1">
          <div className="text-xs font-medium text-stone-600">Total prospects</div>
          <p className="text-xl font-semibold text-stone-900 font-mono tabular-nums">{stats.total}</p>
        </div>
        <div className="bg-amber-50/90 p-4 rounded-xl border border-amber-300/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] space-y-1">
          <div className="text-xs font-medium text-amber-900">À contacter</div>
          <p className="text-xl font-semibold text-amber-950 font-mono tabular-nums">{stats.toContact}</p>
        </div>
        <div className="bg-blue-50/90 p-4 rounded-xl border border-blue-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] space-y-1">
          <div className="text-xs font-medium text-blue-900">Démos faites</div>
          <p className="text-xl font-semibold text-blue-950 font-mono tabular-nums">{stats.demos}</p>
        </div>
        <div className="bg-[#064e3b] p-4 rounded-xl border border-[#064e3b] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-emerald-100/90">
            <span>Clients gagnés</span>
            <span className="font-mono tabular-nums text-[11px] bg-white/15 px-1.5 py-0.5 rounded-full">
              {stats.conversion}%
            </span>
          </div>
          <p className="text-xl font-semibold text-white font-mono tabular-nums">{stats.won}</p>
        </div>
      </div>

      {/* Formulaire d'ajout ultra-rapide sur le terrain (marche hors-ligne) */}
      <form
        onSubmit={handleAddProspect}
        className="bg-[#faf5e8] p-4 rounded-2xl border border-[#e2d6be] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-stone-900">
            <UserPlus className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
            <span>Ajouter un commerçant rencontré sur le terrain</span>
          </div>
          <span className="text-[11px] text-stone-500 hidden sm:inline">Enregistré localement (marche hors-ligne)</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nom boutique / gérant *"
            required
            className="px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs text-stone-900 placeholder-stone-400 focus:outline-none focus:border-emerald-700"
          />
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Téléphone / WhatsApp * (ex: 0197...)"
            required
            className="px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-mono text-stone-900 placeholder-stone-400 focus:outline-none focus:border-emerald-700"
          />
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Quartier / Marché (ex: Dantokpa)"
            className="px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs text-stone-900 placeholder-stone-400 focus:outline-none focus:border-emerald-700"
          />
          <select
            value={activity}
            onChange={(e) => setActivity(e.target.value)}
            className="px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs text-stone-800 focus:outline-none focus:border-emerald-700 cursor-pointer"
          >
            {ACTIVITIES.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[#064e3b] hover:bg-[#075e47] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors active:scale-[0.97] cursor-pointer"
          >
            <Plus className="w-4 h-4" strokeWidth={2} />
            <span>Enregistrer</span>
          </button>
        </div>

        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Note rapide (ex: Vend en gros et détail, repasser jeudi matin...)"
          className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs text-stone-900 placeholder-stone-400 focus:outline-none focus:border-emerald-700"
        />
      </form>

      {/* Barre de recherche, filtres statut & export CSV */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" strokeWidth={1.5} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher nom, numéro, marché..."
              className="w-full pl-9 pr-8 py-2 bg-[#faf5e8] border border-[#e2d6be] rounded-xl text-xs text-stone-900 placeholder-stone-400 focus:outline-none focus:border-emerald-700"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            )}
          </div>

          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-[#faf5e8] border border-[#e2d6be] flex-wrap">
            {(
              [
                { id: 'all', label: `Tous (${prospects.length})` },
                { id: 'to_contact', label: 'À contacter' },
                { id: 'contacted', label: 'Contacté' },
                { id: 'demo_done', label: 'Démo faite' },
                { id: 'won', label: 'Gagnés' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors active:scale-[0.97] cursor-pointer ${
                  statusFilter === f.id
                    ? 'bg-[#064e3b] text-white'
                    : 'text-stone-600 hover:text-stone-900 hover:bg-white/70'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredProspects.length === 0}
          className="px-3 py-1.5 rounded-xl bg-[#faf5e8] hover:bg-white border border-[#e2d6be] text-stone-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors active:scale-[0.97] cursor-pointer disabled:opacity-40 self-start lg:self-auto"
        >
          <Download className="w-3.5 h-3.5 text-stone-600" strokeWidth={1.75} />
          <span>Exporter CSV</span>
        </button>
      </div>

      {/* Liste des fiches prospects */}
      {filteredProspects.length === 0 ? (
        <div className="p-10 text-center bg-[#faf5e8] rounded-2xl border border-[#e2d6be] space-y-1.5">
          <CheckCircle2 className="w-6 h-6 text-stone-400 mx-auto" strokeWidth={1.5} />
          <p className="text-sm font-medium text-stone-800">Aucun prospect enregistré pour le moment</p>
          <p className="text-xs text-stone-500">
            Ajoute les numéros pris sur le terrain ci-dessus pour les contacter sur WhatsApp en 1 clic.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredProspects.map((p) => {
            const meta = STATUS_META[p.status]
            const telHref = `tel:${p.phone.replace(/[^\d+]/g, '')}`

            return (
              <div
                key={p.id}
                className="bg-[#faf5e8] rounded-2xl border border-[#e2d6be] p-4 space-y-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold text-sm text-stone-900 truncate">{p.name}</p>
                    <div className="flex items-center gap-2 flex-wrap text-xs text-stone-600">
                      <span className="font-mono font-semibold text-stone-800 tabular-nums">{p.phone}</span>
                      {p.location && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-stone-500">
                          <MapPin className="w-3 h-3" strokeWidth={1.75} />
                          <span>{p.location}</span>
                        </span>
                      )}
                    </div>
                    <span className="inline-block px-2 py-0.5 rounded-md bg-white border border-stone-200 text-[10px] font-medium text-stone-600">
                      {p.activity}
                    </span>
                  </div>

                  <select
                    value={p.status}
                    onChange={(e) => updateStatus(p.id, e.target.value as ProspectStatus)}
                    className={`px-2 py-1 rounded-lg border text-[11px] font-semibold focus:outline-none cursor-pointer ${meta.badge}`}
                  >
                    {(Object.keys(STATUS_META) as ProspectStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {STATUS_META[st].label}
                      </option>
                    ))}
                  </select>
                </div>

                {p.notes && (
                  <p className="text-xs text-stone-600 bg-white/80 border border-stone-200/80 rounded-lg px-2.5 py-1.5">
                    {p.notes}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#e2d6be]/70">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => openWhatsAppProspect(p, p.status !== 'to_contact')}
                      className="px-2.5 py-1.5 rounded-lg bg-[#064e3b] hover:bg-[#075e47] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors active:scale-[0.97] cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>{p.status === 'to_contact' ? 'WhatsApp' : 'Relancer'}</span>
                    </button>

                    <a
                      href={telHref}
                      className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-stone-50 text-stone-800 border border-stone-200 text-[11px] font-medium inline-flex items-center gap-1 transition-colors active:scale-[0.97]"
                    >
                      <Phone className="w-3.5 h-3.5 text-stone-600" strokeWidth={1.75} />
                      <span>Appeler</span>
                    </a>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono text-stone-400">
                      {new Date(p.created_at).toLocaleDateString('fr-FR')}
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteProspect(p.id)}
                      className="p-1.5 rounded-lg bg-white hover:bg-rose-50 text-stone-400 hover:text-rose-700 border border-stone-200 transition-colors active:scale-[0.97] cursor-pointer"
                      title="Supprimer ce prospect"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
