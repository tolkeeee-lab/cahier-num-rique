'use client'

import React, { useMemo, useState } from 'react'
import { Users, UserPlus, Shield, Trash2, Copy, Check, MessageCircle, Link2 } from 'lucide-react'
import { formatShortShopCode } from '@/lib/shopCodeUtils'

interface Employee {
  id: string
  name: string
  role: 'admin' | 'employee'
  email?: string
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
  const [copiedLink, setCopiedLink] = useState(false)

  // Option secondaire : ajout manuel par e-mail
  const [showEmailForm, setShowEmailForm] = useState(false)
  const [emailInput, setEmailInput] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null)

  const shopCode = useMemo(() => (shopId ? formatShortShopCode(shopId) : ''), [shopId])

  const inviteUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://cahier-num-rique.vercel.app'
    const params = new URLSearchParams()
    params.set('mode', 'signup')
    if (shopCode) params.set('invite', shopCode)
    if (nameInput.trim()) params.set('name', nameInput.trim())
    return `${origin}/journal?${params.toString()}`
  }, [shopCode, nameInput])

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl)
      setCopiedLink(true)
      setTimeout(() => setCopiedLink(false), 2500)
    } catch {
      setFeedback({ type: 'error', msg: 'Impossible de copier le lien automatiquement.' })
    }
  }

  const handleWhatsAppInvite = () => {
    const cleanPhone = phoneInput.replace(/[^\d]/g, '')
    const waPhone = cleanPhone.length === 8 ? `22901${cleanPhone}` : cleanPhone.length === 10 && cleanPhone.startsWith('01') ? `229${cleanPhone}` : cleanPhone
    const greeting = nameInput.trim() ? `Bonjour ${nameInput.trim()} !` : 'Bonjour !'
    const message =
      `${greeting}\n` +
      `Je t'invite à rejoindre *${shopName || 'ma boutique'}* sur *Cahier Numérique* (code : *${shopCode}*).\n\n` +
      `Clique sur ce lien direct pour créer ton accès vendeur en 20 secondes :\n${inviteUrl}`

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
          : `Employé enregistré pour ${email}. Envoyez-lui le lien WhatsApp ci-dessus.`,
      })
      setEmailInput('')
    } catch (err: any) {
      setFeedback({ type: 'error', msg: err?.message || "Erreur lors de l'invitation" })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="bg-white/90 p-5 rounded-2xl border border-amber-300/80 space-y-4 shadow-sm">
      <div className="flex items-center justify-between gap-2 border-b border-amber-200 pb-3 flex-wrap">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-amber-700" strokeWidth={1.75} />
          <h4 className="text-sm font-semibold text-gray-900">Connecter un Vendeur / Employé</h4>
        </div>
        {shopCode && (
          <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 font-mono text-[11px] font-semibold text-amber-950">
            Code : {shopCode}
          </span>
        )}
      </div>

      {/* Invitation 1-clic WhatsApp / Lien direct (façon Sukulu) */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Nom du vendeur (ex : Koffi)..."
            className="px-3 py-2 bg-amber-50/50 border border-amber-300/80 rounded-xl text-xs text-gray-900 font-medium placeholder-gray-400 focus:outline-none focus:border-emerald-700"
          />
          <input
            type="tel"
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            placeholder="Téléphone WhatsApp (optionnel)..."
            className="px-3 py-2 bg-amber-50/50 border border-amber-300/80 rounded-xl text-xs text-gray-900 font-medium placeholder-gray-400 focus:outline-none focus:border-emerald-700"
          />
        </div>

        <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center gap-2 text-[11px] text-emerald-950">
          <Link2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" strokeWidth={1.75} />
          <span className="font-mono truncate flex-1">{inviteUrl}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleWhatsAppInvite}
            disabled={!shopCode}
            className="px-4 py-2.5 bg-[#064e3b] hover:bg-[#075e47] active:scale-[0.97] text-white text-xs font-semibold rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            <MessageCircle className="w-4 h-4 text-amber-300" strokeWidth={1.75} />
            <span>Envoyer sur WhatsApp</span>
          </button>
          <button
            type="button"
            onClick={handleCopyInvite}
            disabled={!shopCode}
            className="px-4 py-2.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 active:scale-[0.97] text-amber-950 text-xs font-semibold rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            {copiedLink ? <Check className="w-4 h-4 text-emerald-700" strokeWidth={2} /> : <Copy className="w-4 h-4 text-amber-700" strokeWidth={1.75} />}
            <span>{copiedLink ? 'Lien copié !' : 'Copier le lien direct'}</span>
          </button>
        </div>

        <p className="text-[11px] text-stone-600 leading-relaxed">
          Le vendeur clique sur le lien : son <strong>Code Boutique ({shopCode})</strong> et son nom sont déjà pré-remplis. Il choisit son e-mail + mot de passe et entre directement avec uniquement ses 3 onglets vendeur.
        </p>

        {/* Option secondaire : ajout par e-mail */}
        <div>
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
              <select
                value={roleInput}
                onChange={(e) => setRoleInput(e.target.value as 'admin' | 'employee')}
                className="px-3 py-2 bg-amber-50/50 border border-amber-300/80 rounded-xl text-xs text-gray-900 font-mono font-semibold focus:outline-none cursor-pointer"
              >
                <option value="employee">Vendeur / Employé</option>
                <option value="admin">Gérant / Admin</option>
              </select>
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

        {feedback && (
          <p className={`text-xs font-semibold px-3 py-1.5 rounded-lg ${
            feedback.type === 'success' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'
          }`}>
            {feedback.msg}
          </p>
        )}
      </div>

      {/* Liste de l'équipe */}
      <div className="space-y-2 pt-2">
        {employees.map((emp) => (
          <div
            key={emp.id}
            className="flex items-center justify-between p-3 bg-amber-50/70 rounded-xl border border-amber-200 font-mono text-xs"
          >
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-amber-700" strokeWidth={1.75} />
              <div>
                <p className="font-semibold text-gray-900">{emp.name}</p>
                <p className="text-[11px] text-gray-600 font-sans">{emp.email}</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] uppercase font-semibold bg-amber-100 text-amber-900 border border-amber-300">
                {emp.role}
              </span>
              {onRemoveEmployee && (
                <button
                  type="button"
                  onClick={() => onRemoveEmployee(emp.id)}
                  className="p-1 text-rose-600 hover:text-rose-800 active:scale-[0.97] transition-colors duration-100 ease-out cursor-pointer"
                  title="Retirer l'employé"
                >
                  <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
