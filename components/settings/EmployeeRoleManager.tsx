'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { Users, UserPlus, Shield, Trash2, Copy, Check, MessageCircle, XCircle } from 'lucide-react'
import { formatShortShopCode } from '@/lib/shopCodeUtils'
import { supabaseClient, isSupabaseClientConfigured } from '@/lib/supabaseClient'

interface Employee {
  id: string
  name: string
  role: 'admin' | 'employee'
  email?: string
}

interface PendingInvite {
  id: string
  name: string
  phone: string
  role: 'admin' | 'employee'
  code: string
  inviteUrl: string
  createdAt: string
}

interface EmployeeRoleManagerProps {
  employees: Employee[]
  shopId?: string
  shopName?: string
  onInviteEmployee?: (name: string, email: string, role: string) => Promise<any>
  onRemoveEmployee?: (id: string) => Promise<void>
}

export const EmployeeRoleManager: React.FC<EmployeeRoleManagerProps> = ({
  employees,
  shopId,
  shopName,
  onInviteEmployee,
  onRemoveEmployee,
}) => {
  const [nameInput, setNameInput] = useState('')
  const [phoneInput, setPhoneInput] = useState('')
  const [roleInput, setRoleInput] = useState<'admin' | 'employee'>('employee')
  const [pendingInvites, setPendingInvites] = useState<PendingInvite[]>([])
  const [isGenerating, setIsGenerating] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  // Option secondaire : ajout manuel par e-mail
  const [showEmailForm, setShowEmailForm] = useState(false)
  const [emailInput, setEmailInput] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null)

  const shopCode = useMemo(() => (shopId ? formatShortShopCode(shopId) : ''), [shopId])
  const storageKey = shopId ? `cahier_pending_invites_${shopId}` : ''

  const buildInviteUrl = (code: string, name: string) => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://cahier-num-rique.vercel.app'
    const params = new URLSearchParams()
    params.set('mode', 'signup')
    if (code) params.set('invite', code)
    if (name.trim()) params.set('name', name.trim())
    return `${origin}/journal?${params.toString()}`
  }

  useEffect(() => {
    if (!shopId || typeof window === 'undefined') return
    // 1. Chargement local rapide
    try {
      const raw = storageKey ? localStorage.getItem(storageKey) : null
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) setPendingInvites(parsed)
      } else {
        setPendingInvites([])
      }
    } catch {
      setPendingInvites([])
    }

    // 2. Source de vérité Supabase `shop_invites` (révocable en base + synchro PC/iPhone)
    if (isSupabaseClientConfigured()) {
      supabaseClient
        .from('shop_invites')
        .select('id, code, invitee_name, invitee_phone, role, status, created_at')
        .eq('shop_id', shopId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .then(({ data, error }) => {
          if (!error && Array.isArray(data)) {
            const mapped: PendingInvite[] = data.map((row: any) => ({
              id: row.id,
              name: row.invitee_name || 'Vendeur',
              phone: row.invitee_phone || '',
              role: row.role === 'admin' ? 'admin' : 'employee',
              code: row.code,
              inviteUrl: buildInviteUrl(row.code, row.invitee_name || ''),
              createdAt: row.created_at || new Date().toISOString(),
            }))
            persistInvites(mapped)
          }
        })
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shopId, storageKey])

  const persistInvites = (next: PendingInvite[]) => {
    setPendingInvites(next)
    if (storageKey && typeof window !== 'undefined') {
      try {
        localStorage.setItem(storageKey, JSON.stringify(next))
      } catch {}
    }
  }

  // Filtrer automatiquement les invitations en attente déjà devenues actives
  const activeNamesLower = useMemo(
    () => new Set(employees.map((e) => (e.name || '').trim().toLowerCase()).filter(Boolean)),
    [employees]
  )
  const visiblePending = useMemo(
    () => pendingInvites.filter((inv) => !activeNamesLower.has(inv.name.trim().toLowerCase())),
    [pendingInvites, activeNamesLower]
  )

  const handleGenerateInvite = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanName = nameInput.trim()
    if (!cleanName || !shopId) return

    setIsGenerating(true)
    setFeedback(null)

    const randomDigits = Math.floor(1000 + Math.random() * 9000)
    const uniqueCode = `INV-${randomDigits}`
    let finalId = `inv_${Date.now()}`
    let finalCode = shopCode

    try {
      if (isSupabaseClientConfigured()) {
        const { data: { session } } = await supabaseClient.auth.getSession()
        const { data, error } = await supabaseClient
          .from('shop_invites')
          .insert([
            {
              shop_id: shopId,
              code: uniqueCode,
              invitee_name: cleanName,
              invitee_phone: phoneInput.trim() || null,
              role: roleInput,
              status: 'pending',
              created_by: session?.user?.id || null,
            },
          ])
          .select('id, code')
          .single()

        if (!error && data?.code) {
          finalId = data.id
          finalCode = data.code
        } else if (error) {
          console.warn('[ShopInvites] Table shop_invites indisponible, repli code boutique:', error.message)
        }
      }

      const newInvite: PendingInvite = {
        id: finalId,
        name: cleanName,
        phone: phoneInput.trim(),
        role: roleInput,
        code: finalCode,
        inviteUrl: buildInviteUrl(finalCode, cleanName),
        createdAt: new Date().toISOString(),
      }

      persistInvites([newInvite, ...pendingInvites])
      setNameInput('')
      setPhoneInput('')
      setFeedback({
        type: 'success',
        msg: finalCode.startsWith('INV-')
          ? `Code sécurisé à usage unique ${finalCode} généré pour ${cleanName}.`
          : `Lien généré pour ${cleanName}. Exécutez la migration 022 pour activer les codes INV-XXXX à usage unique.`,
      })
    } finally {
      setIsGenerating(false)
    }
  }

  const handleRevokePending = async (id: string) => {
    const target = pendingInvites.find((inv) => inv.id === id)
    persistInvites(pendingInvites.filter((inv) => inv.id !== id))
    if (isSupabaseClientConfigured() && target && target.code.startsWith('INV-')) {
      try {
        await supabaseClient
          .from('shop_invites')
          .update({ status: 'revoked', updated_at: new Date().toISOString() })
          .eq('id', id)
      } catch {}
    }
  }

  const handleCopyInvite = async (inv: PendingInvite) => {
    try {
      await navigator.clipboard.writeText(inv.inviteUrl)
      setCopiedId(inv.id)
      setTimeout(() => setCopiedId((prev) => (prev === inv.id ? null : prev)), 2500)
    } catch {
      setFeedback({ type: 'error', msg: 'Impossible de copier le lien automatiquement.' })
    }
  }

  const handleWhatsAppInvite = (inv: PendingInvite) => {
    const cleanPhone = inv.phone.replace(/[^\d]/g, '')
    const waPhone =
      cleanPhone.length === 8
        ? `22901${cleanPhone}`
        : cleanPhone.length === 10 && cleanPhone.startsWith('01')
          ? `229${cleanPhone}`
          : cleanPhone
    const message =
      `Bonjour ${inv.name} !\n` +
      `Je t'invite à rejoindre *${shopName || 'ma boutique'}* sur *Cahier Numérique* (code : *${inv.code}*).\n\n` +
      `Clique sur ce lien direct pour créer ton accès vendeur en 20 secondes :\n${inv.inviteUrl}`

    const url = waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const handleEmailInvite = async (e: React.FormEvent) => {
    e.preventDefault()
    const email = emailInput.trim()
    if (!email) return

    const name = nameInput.trim() || email.split('@')[0]

    setIsSubmitting(true)
    setFeedback(null)
    try {
      let data: any = null
      if (onInviteEmployee) {
        data = await onInviteEmployee(name, email, roleInput)
      } else {
        const reqHeaders: Record<string, string> = {
          'Content-Type': 'application/json',
          'x-shop-id': shopId || '',
          'x-shop-name': shopName || 'Ma Boutique',
        }
        const res = await fetch('/api/employees', {
          method: 'POST',
          headers: reqHeaders,
          body: JSON.stringify({ name, email, role: roleInput }),
        })
        data = await res.json()
        if (!res.ok) throw new Error(data.error || "Erreur lors de l'invitation")
      }

      setFeedback({
        type: 'success',
        msg: data?.inviteSent
          ? `Invitation envoyée à ${email} (vérifiez aussi les Spams).`
          : `Employé enregistré pour ${email}.`,
      })
      setEmailInput('')
    } catch (err: any) {
      setFeedback({ type: 'error', msg: err?.message || "Erreur lors de l'invitation" })
    } finally {
      setIsSubmitting(false)
    }
  }

  const totalCount = visiblePending.length + employees.length

  return (
    <div className="bg-white/90 p-5 rounded-2xl border border-amber-300/80 space-y-4 shadow-sm">
      <div className="flex items-center justify-between gap-2 border-b border-amber-200 pb-3 flex-wrap">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-amber-700" strokeWidth={1.75} />
          <h4 className="text-sm font-semibold text-gray-900">
            Équipe & Vendeurs ({totalCount})
          </h4>
        </div>
        {shopCode && (
          <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 font-mono text-[11px] font-semibold text-amber-950">
            Code : {shopCode}
          </span>
        )}
      </div>

      {/* Formulaire Générer code (identique à Sukulu) */}
      <form onSubmit={handleGenerateInvite} className="space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Nom du vendeur (ex : Koffi)..."
            required
            className="px-3 py-2 bg-amber-50/50 border border-amber-300/80 rounded-xl text-xs text-gray-900 font-medium placeholder-gray-400 focus:outline-none focus:border-emerald-700"
          />
          <input
            type="tel"
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            placeholder="Téléphone WhatsApp (ex : 0197...)..."
            className="px-3 py-2 bg-amber-50/50 border border-amber-300/80 rounded-xl text-xs text-gray-900 font-medium placeholder-gray-400 focus:outline-none focus:border-emerald-700"
          />
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="flex items-center gap-1.5 flex-1">
            <button
              type="button"
              onClick={() => setRoleInput('employee')}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                roleInput === 'employee'
                  ? 'bg-[#064e3b] text-white border-[#064e3b]'
                  : 'bg-emerald-50/60 text-emerald-950 border-emerald-200 hover:bg-emerald-100/70'
              }`}
            >
              Vendeur / Employé
            </button>
            <button
              type="button"
              onClick={() => setRoleInput('admin')}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                roleInput === 'admin'
                  ? 'bg-[#064e3b] text-white border-[#064e3b]'
                  : 'bg-emerald-50/60 text-emerald-950 border-emerald-200 hover:bg-emerald-100/70'
              }`}
            >
              Gérant / Admin
            </button>
          </div>
          <button
            type="submit"
            disabled={!nameInput.trim() || !shopId || isGenerating}
            className="px-4 py-2 bg-[#064e3b] hover:bg-[#075e47] active:scale-[0.97] text-white text-xs font-semibold rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-4 h-4 text-amber-300" strokeWidth={1.75} />
            <span>{isGenerating ? 'Création...' : 'Générer code'}</span>
          </button>
        </div>

        {feedback && (
          <p className={`text-xs font-semibold px-3 py-1.5 rounded-lg ${
            feedback.type === 'success' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'
          }`}>
            {feedback.msg}
          </p>
        )}
      </form>

      {/* Cartes En attente (façon Sukulu : WhatsApp · Copier · Révoquer) */}
      <div className="space-y-2.5 pt-1">
        {visiblePending.map((inv) => (
          <div
            key={inv.id}
            className="p-3.5 bg-[#faf5e8] rounded-xl border border-amber-300/90 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-xs text-stone-900">{inv.name}</p>
                <p className="text-[11px] text-stone-600">
                  {inv.role === 'admin' ? 'Gérant' : 'Vendeur'}
                  {inv.phone ? ` · ${inv.phone}` : ''}
                </p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                En attente · {inv.code}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => handleWhatsAppInvite(inv)}
                className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-[11px] font-semibold flex items-center gap-1.5 active:scale-[0.97] transition-colors cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                <span>WhatsApp</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopyInvite(inv)}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-stone-50 border border-stone-200 text-stone-800 text-[11px] font-semibold flex items-center gap-1.5 active:scale-[0.97] transition-colors cursor-pointer"
              >
                {copiedId === inv.id ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" strokeWidth={2} />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-stone-500" strokeWidth={1.75} />
                )}
                <span>{copiedId === inv.id ? 'Copié' : 'Copier'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleRevokePending(inv.id)}
                className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-semibold flex items-center gap-1 active:scale-[0.97] transition-colors cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Révoquer</span>
              </button>
            </div>
          </div>
        ))}

        {/* Liste des comptes actifs */}
        {employees.map((emp) => (
          <div
            key={emp.id}
            className="flex items-center justify-between gap-2 p-3.5 bg-amber-50/70 rounded-xl border border-amber-200 text-xs"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Shield className="w-4 h-4 text-emerald-800 shrink-0" strokeWidth={1.75} />
              <div className="min-w-0">
                <p className="font-semibold text-gray-900 truncate">{emp.name}</p>
                <p className="text-[11px] text-gray-600 truncate">
                  {emp.role === 'admin' ? 'Gérant' : emp.role} · {emp.email}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-900 border border-emerald-200">
                Compte actif
              </span>
              {onRemoveEmployee && (
                <button
                  type="button"
                  onClick={() => onRemoveEmployee(emp.id)}
                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 hover:text-rose-800 active:scale-[0.97] transition-colors cursor-pointer"
                  title="Retirer l'employé"
                >
                  <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Option secondaire : ajout par e-mail */}
      <div className="pt-1 border-t border-amber-200/70">
        <button
          type="button"
          onClick={() => setShowEmailForm((v) => !v)}
          className="text-[11px] text-emerald-800 hover:underline font-medium cursor-pointer"
        >
          {showEmailForm ? 'Masquer l’ajout par e-mail' : 'Ou pré-enregistrer par e-mail'}
        </button>

        {showEmailForm && (
          <form onSubmit={handleEmailInvite} className="mt-2 flex flex-col sm:flex-row gap-2">
            <input
              type="email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="E-mail du vendeur..."
              required
              className="flex-grow px-3 py-2 bg-amber-50/50 border border-amber-300/80 rounded-xl text-xs text-gray-900 placeholder-gray-400 focus:outline-none focus:border-emerald-700"
            />
            <button
              type="submit"
              disabled={!emailInput.trim() || isSubmitting}
              className="px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold rounded-xl disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{isSubmitting ? 'Envoi...' : 'Ajouter'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
