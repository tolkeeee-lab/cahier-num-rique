'use client'

import React, { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { Store, Lock, LogOut, RefreshCw, ArrowLeft, UserPlus } from 'lucide-react'
import { AdminStatsCards } from '@/components/admin/AdminStatsCards'
import { AdminShopsTable, AdminShop, AdminShopBillingPatch } from '@/components/admin/AdminShopsTable'
import { AdminSubscriptionModal } from '@/components/admin/AdminSubscriptionModal'
import { AdminProspectsTab } from '@/components/admin/AdminProspectsTab'
import { supabaseClient, isSupabaseClientConfigured } from '@/lib/supabaseClient'

interface AdminKPIs {
  totalBoutiques: number
  totalUsers: number
  globalTransactions: number
  globalVolumeSales: number
  totalMonthlyRevenue?: number
  suspendedCount?: number
}

export default function SuperAdminPage() {
  const [isAdmin, setIsAdmin] = useState(false)
  const [adminEmail, setAdminEmail] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [kpis, setKpis] = useState<AdminKPIs | null>(null)
  const [shops, setShops] = useState<AdminShop[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [adminTab, setAdminTab] = useState<'network' | 'prospects'>('network')
  const [updatingShopId, setUpdatingShopId] = useState<string | null>(null)
  const [billingNotice, setBillingNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const [selectedShopId, setSelectedShopId] = useState<string | null>(null)
  const [selectedShopName, setSelectedShopName] = useState('')
  const [journalSales, setJournalSales] = useState<any[]>([])
  const [shopModalTab, setShopModalTab] = useState<'journal' | 'analytics'>('journal')
  const [loadingJournal, setLoadingJournal] = useState(false)

  const loadAdminData = useCallback(async (tokenToUse?: string) => {
    setLoading(true)
    setError('')
    try {
      let token = tokenToUse
      if (!token && isSupabaseClientConfigured()) {
        const { data: { session } } = await supabaseClient.auth.getSession()
        token = session?.access_token
      }

      const headers: Record<string, string> = {}
      if (token) {
        headers['Authorization'] = `Bearer ${token}`
      }
      if (adminEmail) {
        headers['x-admin-email'] = adminEmail
      }

      const response = await fetch('/api/admin', { headers })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || "Impossible de récupérer les données d'administration")
      }
      setKpis(data.kpis)
      setShops(data.shops || [])
      setIsAdmin(true)
    } catch (err: any) {
      setError(err.message || 'Erreur de connexion')
      setIsAdmin(false)
    } finally {
      setLoading(false)
    }
  }, [adminEmail])

  useEffect(() => {
    if (isSupabaseClientConfigured()) {
      supabaseClient.auth.getSession().then(({ data: { session } }) => {
        if (session?.user) {
          setAdminEmail(session.user.email || '')
          loadAdminData(session.access_token)
        }
      }).catch(() => {})
    }
  }, [loadAdminData])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    const email = adminEmail.trim().toLowerCase()
    setLoading(true)
    setError('')

    try {
      if (isSupabaseClientConfigured()) {
        const { data, error: signErr } = await supabaseClient.auth.signInWithPassword({
          email,
          password: adminPassword,
        })
        if (signErr) throw signErr
        if (data.session?.access_token) {
          await loadAdminData(data.session.access_token)
          return
        }
      } else {
        const allowedAdmins = ['admin@cahier.com', 'tolkeeee@gmail.com', 'tolkeeeee@gmail.com']
        if (allowedAdmins.includes(email)) {
          await loadAdminData()
          return
        }
      }
      setError('Identifiants administrateur incorrects.')
    } catch (err: any) {
      setError(err?.message || "Erreur d'authentification administrateur.")
    } finally {
      setLoading(false)
    }
  }

  const handleInspectShop = async (shopId: string, shopName: string) => {
    setSelectedShopId(shopId)
    setSelectedShopName(shopName)
    setJournalSales([])
    setLoadingJournal(true)
    try {
      const headers: Record<string, string> = {}
      if (isSupabaseClientConfigured()) {
        const { data: { session } } = await supabaseClient.auth.getSession()
        if (session?.access_token) {
          headers['Authorization'] = `Bearer ${session.access_token}`
        }
      }
      if (adminEmail) {
        headers['x-admin-email'] = adminEmail
      }
      const res = await fetch(`/api/admin?inspectShopId=${encodeURIComponent(shopId)}`, { headers })
      if (res.ok) {
        const data = await res.json()
        setJournalSales(data.sales || [])
      }
    } catch (e) {
      console.error('Erreur chargement journal boutique:', e)
    } finally {
      setLoadingJournal(false)
    }
  }

  const handleUpdateShopBilling = async (shop: AdminShop, patch: AdminShopBillingPatch) => {
    setUpdatingShopId(shop.shop_id)
    setBillingNotice(null)
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (isSupabaseClientConfigured()) {
        const { data: { session } } = await supabaseClient.auth.getSession()
        if (session?.access_token) {
          headers['Authorization'] = `Bearer ${session.access_token}`
        }
      }
      if (adminEmail) {
        headers['x-admin-email'] = adminEmail
      }
      const res = await fetch('/api/admin', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          shop_id: shop.shop_id,
          owner_email: shop.owner_email,
          ...patch,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || 'Mise à jour impossible')
      }
      await loadAdminData()
      setBillingNotice({
        type: 'ok',
        text:
          patch.subscription_status === 'suspended'
            ? `La boutique « ${shop.name} » est maintenant suspendue.`
            : `Formule / statut mis à jour pour « ${shop.name} ».`,
      })
    } catch (err: any) {
      setBillingNotice({ type: 'err', text: err?.message || 'Erreur lors de la mise à jour.' })
    } finally {
      setUpdatingShopId(null)
    }
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#f5efe0] flex items-center justify-center p-4">
        <form onSubmit={handleLogin} className="w-full max-w-sm bg-[#faf5e8] p-6 rounded-2xl border border-[#e2d6be] space-y-4 shadow-sm">
          <div className="flex items-center gap-2.5 border-b border-stone-200 pb-3">
            <Lock className="w-4 h-4 text-stone-700" strokeWidth={1.5} />
            <h2 className="text-base font-semibold text-stone-900">Administration plateforme</h2>
          </div>

          {error && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>
          )}

          <input
            type="email"
            value={adminEmail}
            onChange={(e) => setAdminEmail(e.target.value)}
            placeholder="E-mail administrateur"
            className="w-full px-3 py-2.5 bg-white border border-stone-200 rounded-xl text-xs text-stone-900 placeholder-stone-400 focus:outline-none focus:border-emerald-700"
          />
          <input
            type="password"
            value={adminPassword}
            onChange={(e) => setAdminPassword(e.target.value)}
            placeholder="Mot de passe"
            className="w-full px-3 py-2.5 bg-white border border-stone-200 rounded-xl text-xs text-stone-900 placeholder-stone-400 focus:outline-none focus:border-emerald-700"
          />

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium rounded-xl transition-colors cursor-pointer active:scale-[0.98] disabled:opacity-50"
          >
            {loading ? 'Connexion...' : 'Se connecter'}
          </button>
        </form>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#f5efe0] text-stone-900 p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex items-center justify-between border-b border-[#e2d6be] pb-4">
          <div className="flex items-center gap-2.5">
            <Store className="w-5 h-5 text-emerald-700" strokeWidth={1.5} />
            <h1 className="text-lg font-semibold text-stone-900">Administration réseau</h1>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/journal"
              className="px-3 py-2 rounded-xl bg-[#faf5e8] border border-[#e2d6be] text-stone-700 hover:text-stone-900 text-xs font-medium inline-flex items-center gap-1.5 transition-colors active:scale-[0.97]"
            >
              <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Mon cahier</span>
            </Link>
            <button
              onClick={() => loadAdminData()}
              className="p-2 rounded-xl bg-[#faf5e8] border border-[#e2d6be] text-stone-600 hover:text-stone-900 transition-colors cursor-pointer active:scale-[0.97]"
              title="Rafraîchir"
            >
              <RefreshCw className="w-4 h-4" strokeWidth={1.5} />
            </button>

            <button
              onClick={async () => {
                try {
                  await supabaseClient.auth.signOut()
                } catch {}
                localStorage.removeItem('cahier_admin_email')
                setIsAdmin(false)
              }}
              className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer active:scale-[0.97]"
              title="Déconnexion"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#faf5e8] border border-[#e2d6be]">
          <button
            type="button"
            onClick={() => setAdminTab('network')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors active:scale-[0.97] cursor-pointer ${
              adminTab === 'network'
                ? 'bg-[#064e3b] text-white shadow-2xs'
                : 'text-stone-700 hover:text-stone-950 hover:bg-white/70'
            }`}
          >
            <Store className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Boutiques réseau ({shops.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setAdminTab('prospects')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors active:scale-[0.97] cursor-pointer ${
              adminTab === 'prospects'
                ? 'bg-[#064e3b] text-white shadow-2xs'
                : 'text-stone-700 hover:text-stone-950 hover:bg-white/70'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Prospection terrain</span>
          </button>
        </div>

        {adminTab === 'network' ? (
          <>
            {billingNotice && (
              <div
                className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                  billingNotice.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <span>{billingNotice.text}</span>
                <button
                  type="button"
                  onClick={() => setBillingNotice(null)}
                  className="text-[11px] underline cursor-pointer"
                >
                  Fermer
                </button>
              </div>
            )}

            <AdminStatsCards kpis={kpis} shops={shops} />

            <AdminShopsTable
              shops={shops}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onInspectShop={handleInspectShop}
              onUpdateShopBilling={handleUpdateShopBilling}
              updatingShopId={updatingShopId}
            />
          </>
        ) : (
          <AdminProspectsTab />
        )}

        <AdminSubscriptionModal
          isOpen={!!selectedShopId}
          onClose={() => setSelectedShopId(null)}
          shopId={selectedShopId || ''}
          shopName={selectedShopName}
          sales={journalSales}
          activeTab={shopModalTab}
          onTabChange={setShopModalTab}
          loading={loadingJournal}
        />
      </div>
    </div>
  )
}
