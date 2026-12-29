'use client'

import React, { useState } from 'react'
import { Lock, Mail, ArrowRight, Wand2, CheckCircle2, KeyRound, MessageCircle, Eye, EyeOff } from 'lucide-react'

const SUPPORT_WHATSAPP = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '2290192901817').replace(/[^\d]/g, '')

interface AuthLoginFormProps {
  onLogin: (email: string, password?: string) => Promise<void>
  onMagicLink?: (email: string) => Promise<void>
  onResetPassword?: (email: string) => Promise<boolean>
  loading?: boolean
  error?: string | null
}

export const AuthLoginForm: React.FC<AuthLoginFormProps> = ({
  onLogin,
  onMagicLink,
  onResetPassword,
  loading = false,
  error,
}) => {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [mode, setMode] = useState<'password' | 'magic' | 'reset'>('password')
  const [resetSent, setResetSent] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim()) return

    if (mode === 'reset' && onResetPassword) {
      const ok = await onResetPassword(email.trim())
      if (ok) setResetSent(true)
    } else if (mode === 'magic' && onMagicLink) {
      await onMagicLink(email.trim())
    } else {
      await onLogin(email.trim(), password)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 text-xs">
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}

      {mode === 'reset' && resetSent && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" strokeWidth={1.75} />
          <div>
            <p className="font-semibold">Lien de réinitialisation envoyé !</p>
            <p className="text-emerald-800 mt-0.5">
              Ouvrez votre boîte e-mail (vérifiez aussi les spams) et cliquez sur le lien pour choisir un nouveau mot de passe.
            </p>
          </div>
        </div>
      )}

      <div>
        <label className="block text-stone-700 font-medium mb-1.5">
          Adresse e-mail
        </label>
        <div className="relative">
          <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" strokeWidth={1.5} />
          <input
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              if (resetSent) setResetSent(false)
            }}
            placeholder="votre.email@exemple.com"
            required
            className="w-full pl-9 pr-3 py-2.5 bg-white border border-stone-200 rounded-xl text-stone-900 placeholder-stone-400 focus:outline-none focus:border-emerald-700"
          />
        </div>
      </div>

      {mode === 'password' && (
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-stone-700 font-medium">
              Mot de passe
            </label>
            {onResetPassword && (
              <button
                type="button"
                onClick={() => {
                  setMode('reset')
                  setResetSent(false)
                }}
                className="text-[11px] text-emerald-700 hover:underline font-medium cursor-pointer"
              >
                Mot de passe oublié ?
              </button>
            )}
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" strokeWidth={1.5} />
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              className="w-full pl-9 pr-10 py-2.5 bg-white border border-stone-200 rounded-xl text-stone-900 placeholder-stone-400 focus:outline-none focus:border-emerald-700"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
              aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" strokeWidth={1.5} /> : <Eye className="w-4 h-4" strokeWidth={1.5} />}
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 text-xs pt-0.5 flex-wrap">
        {mode !== 'password' ? (
          <button
            type="button"
            onClick={() => {
              setMode('password')
              setResetSent(false)
            }}
            className="text-emerald-700 hover:underline flex items-center gap-1.5 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Retour à la connexion par mot de passe</span>
          </button>
        ) : (
          onMagicLink && (
            <button
              type="button"
              onClick={() => setMode('magic')}
              className="text-emerald-700 hover:underline flex items-center gap-1.5 cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Connexion sans mot de passe</span>
            </button>
          )
        )}
      </div>

      <button
        type="submit"
        disabled={loading || !email.trim()}
        className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-medium rounded-xl active:scale-[0.98] transition-colors disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
      >
        <span>
          {loading
            ? 'Envoi en cours...'
            : mode === 'reset'
              ? 'Envoyer le lien de réinitialisation'
              : mode === 'magic'
                ? 'Envoyer le lien de connexion'
                : 'Se connecter'}
        </span>
        <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
      </button>

      {mode === 'reset' && SUPPORT_WHATSAPP && (
        <div className="pt-2 border-t border-stone-200/80 text-center">
          <a
            href={`https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(
              `Bonjour, j'ai oublié mon mot de passe Cahier Numérique (${email || 'mon compte'}). Pouvez-vous m'aider ?`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[11px] text-stone-600 hover:text-emerald-800 transition-colors"
          >
            <MessageCircle className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
            <span>Plus accès à votre e-mail ? Contacter le support WhatsApp</span>
          </a>
        </div>
      )}
    </form>
  )
}
