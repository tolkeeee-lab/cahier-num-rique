'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { BookOpen, Lock, CheckCircle2, AlertTriangle, ArrowRight, Eye, EyeOff } from 'lucide-react'
import { supabaseClient, isSupabaseClientConfigured } from '@/lib/supabaseClient'

export default function ResetPasswordPage() {
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    if (!isSupabaseClientConfigured()) {
      setReady(true)
      return
    }

    // Détecter la session de récupération renvoyée par Supabase (hash #access_token=... ou ?code=...)
    const checkSession = async () => {
      try {
        const params = new URLSearchParams(window.location.search)
        const code = params.get('code')
        if (code) {
          await supabaseClient.auth.exchangeCodeForSession(code).catch(() => {})
        }
        const { data: { session } } = await supabaseClient.auth.getSession()
        if (session) {
          setReady(true)
        }
      } catch {}
    }
    checkSession()

    const { data: { subscription } } = supabaseClient.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN' || session) {
        setReady(true)
      }
    })

    // Ne jamais bloquer indéfiniment si l'utilisateur ouvre la page directement
    const timer = setTimeout(() => setReady(true), 1200)
    return () => {
      clearTimeout(timer)
      subscription.unsubscribe()
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (password.length < 6) {
      setError('Le nouveau mot de passe doit contenir au moins 6 caractères.')
      return
    }
    if (password !== confirmPassword) {
      setError('Les deux mots de passe ne correspondent pas.')
      return
    }

    setLoading(true)
    try {
      const { error: updateErr } = await supabaseClient.auth.updateUser({ password })
      if (updateErr) throw updateErr

      setSuccess(true)
      setTimeout(() => {
        router.push('/journal')
      }, 1500)
    } catch (err: any) {
      const msg = err?.message || ''
      if (msg.toLowerCase().includes('session') || msg.toLowerCase().includes('auth')) {
        setError('Ce lien de réinitialisation a expiré ou a déjà été utilisé. Demandez un nouveau lien depuis la page de connexion.')
      } else {
        setError(msg || 'Impossible de modifier le mot de passe. Réessayez.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#f5efe0] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#faf5e8] border border-[#e2d6be] rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="text-center space-y-2">
          <div className="w-11 h-11 mx-auto rounded-xl bg-[#064e3b] text-[#faf5e8] flex items-center justify-center shadow-[inset_0_1px_0_0_rgba(255,255,255,0.16)]">
            <BookOpen className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <h1 className="text-lg font-semibold tracking-[-0.02em] text-stone-900">
            Nouveau mot de passe
          </h1>
          <p className="text-xs text-stone-600">
            Choisissez un nouveau mot de passe pour accéder à votre Cahier Numérique.
          </p>
        </div>

        {success ? (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-2 text-center">
            <CheckCircle2 className="w-6 h-6 text-emerald-700 mx-auto" strokeWidth={1.75} />
            <p className="font-semibold">Mot de passe mis à jour avec succès !</p>
            <p className="text-emerald-800">Ouverture de votre cahier en cours...</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="block text-stone-700 font-medium mb-1.5">
                Nouveau mot de passe (6 caractères min.)
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" strokeWidth={1.5} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  minLength={6}
                  required
                  className="w-full pl-9 pr-10 py-2.5 bg-white border border-stone-200 rounded-xl text-stone-900 placeholder-stone-400 focus:outline-none focus:border-emerald-700"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
                  aria-label={showPassword ? 'Masquer' : 'Afficher'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" strokeWidth={1.5} /> : <Eye className="w-4 h-4" strokeWidth={1.5} />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-stone-700 font-medium mb-1.5">
                Confirmer le nouveau mot de passe
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" strokeWidth={1.5} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  minLength={6}
                  required
                  className="w-full pl-9 pr-3 py-2.5 bg-white border border-stone-200 rounded-xl text-stone-900 placeholder-stone-400 focus:outline-none focus:border-emerald-700"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !ready || password.length < 6}
              className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-medium rounded-xl active:scale-[0.98] transition-colors disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{loading ? 'Enregistrement...' : 'Enregistrer le nouveau mot de passe'}</span>
              <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </form>
        )}

        <div className="text-center pt-1">
          <Link href="/journal" className="text-xs text-stone-600 hover:text-emerald-800 underline underline-offset-2">
            Retour à la connexion
          </Link>
        </div>
      </div>
    </div>
  )
}
