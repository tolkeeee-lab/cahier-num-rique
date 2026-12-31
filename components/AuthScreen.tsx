'use client'

import React, { useEffect, useState } from 'react'
import { AuthHeader } from './auth/AuthHeader'
import { AuthLoginForm } from './auth/AuthLoginForm'
import { AuthSignupForm } from './auth/AuthSignupForm'

export interface AuthScreenProps {
  initialMode?: 'login' | 'signup'
  initialInviteCode?: string
  initialName?: string
  onLogin?: (email: string, password?: string) => Promise<void>
  onSignup?: (name: string, email: string, password?: string, shopName?: string, role?: 'owner' | 'employee', shopCode?: string) => Promise<void>
  onMagicLink?: (email: string) => Promise<void>
  onResetPassword?: (email: string) => Promise<boolean>
  onBypass?: (role?: any) => void
  onLoginSuccess?: (usr?: any) => void
  loading?: boolean
  error?: string | null
}

export function AuthScreen({
  initialMode = 'login',
  initialInviteCode = '',
  initialName = '',
  onLogin = async () => {},
  onSignup = async () => {},
  onMagicLink,
  onResetPassword,
  loading = false,
  error = null,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode)
  const [shaking, setShaking] = useState(false)

  useEffect(() => {
    if (!error) return
    setShaking(true)
    const t = setTimeout(() => setShaking(false), 420)
    return () => clearTimeout(t)
  }, [error])

  return (
    <div className="min-h-screen bg-[#f5efe0] flex items-center justify-center p-4">
      <div className={`w-full max-w-md bg-[#faf5e8] border border-[#e2d6be] rounded-2xl p-6 sm:p-8 shadow-sm space-y-6 ${shaking ? 'cn-shake' : ''}`}>
        <AuthHeader />

        <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-stone-200 text-xs">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`flex-1 py-2 rounded-lg font-medium transition-colors cursor-pointer ${
              mode === 'login' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Se connecter
          </button>
          <button
            type="button"
            onClick={() => setMode('signup')}
            className={`flex-1 py-2 rounded-lg font-medium transition-colors cursor-pointer ${
              mode === 'signup' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Créer un compte
          </button>
        </div>

        {mode === 'login' ? (
          <AuthLoginForm
            onLogin={onLogin}
            onMagicLink={onMagicLink}
            onResetPassword={onResetPassword}
            loading={loading}
            error={error}
          />
        ) : (
          <AuthSignupForm
            initialInviteCode={initialInviteCode}
            initialName={initialName}
            onSignup={onSignup}
            loading={loading}
            error={error}
          />
        )}
      </div>
    </div>
  )
}
