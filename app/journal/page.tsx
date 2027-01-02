'use client'

import React, { useState, useEffect, useMemo } from 'react'
import dynamic from 'next/dynamic'

// ── Composants chargés à la demande (allège massivement le 1er chargement mobile) ──
const TabSkeleton = () => (
  <div className="p-4 space-y-3 animate-pulse">
    <div className="h-20 rounded-xl bg-[#f3ecda] border border-[#e2d6be]" />
    <div className="h-32 rounded-xl bg-[#f3ecda] border border-[#e2d6be]" />
  </div>
)

const DebtsBook = dynamic(() => import('@/components/DebtsBook').then((m) => m.DebtsBook), { ssr: false, loading: TabSkeleton })
const AnalyticsDashboard = dynamic(() => import('@/components/AnalyticsDashboard').then((m) => m.AnalyticsDashboard), { ssr: false, loading: TabSkeleton })
const ShoppingListManager = dynamic(() => import('@/components/ShoppingListManager').then((m) => m.ShoppingListManager), { ssr: false, loading: TabSkeleton })
const RequestedProductsManager = dynamic(() => import('@/components/RequestedProductsManager').then((m) => m.RequestedProductsManager), { ssr: false, loading: TabSkeleton })
const StockManager = dynamic(() => import('@/components/StockManager').then((m) => m.StockManager), { ssr: false, loading: TabSkeleton })
const CafeteriaMenuManager = dynamic(() => import('@/components/stock/CafeteriaMenuManager').then((m) => m.CafeteriaMenuManager), { ssr: false, loading: TabSkeleton })
const SettingsManager = dynamic(() => import('@/components/SettingsManager').then((m) => m.SettingsManager), { ssr: false, loading: TabSkeleton })
const ParticulierDashboard = dynamic(() => import('@/components/ParticulierDashboard').then((m) => m.ParticulierDashboard), { ssr: false, loading: TabSkeleton })
const SalesHistory = dynamic(() => import('@/components/SalesHistory').then((m) => m.SalesHistory), { ssr: false, loading: TabSkeleton })
const AuthScreen = dynamic(() => import('@/components/AuthScreen').then((m) => m.AuthScreen), { ssr: false })

import { JournalHeader } from '@/components/journal/JournalHeader'
import { JournalTabs, JournalTab } from '@/components/journal/JournalTabs'
import { NotebookToolbar } from '@/components/journal/NotebookToolbar'
import { NotebookPage } from '@/components/journal/NotebookPage'
import { JournalPostIt } from '@/components/journal/JournalPostIt'
import { StockSuggestionsBubble, StockSuggestionItem, SelectedTierPayload } from '@/components/journal/StockSuggestionsBubble'
import { AddToExistingSaleBar } from '@/components/journal/AddToExistingSaleBar'
import { QuickCashierReceiptBanner } from '@/components/journal/QuickCashierReceiptBanner'

// Modales secondaires chargées uniquement à l'ouverture
const NotebookModals = dynamic(() => import('@/components/journal/NotebookModals').then((m) => m.NotebookModals), { ssr: false })
const NewShopModal = dynamic(() => import('@/components/journal/NewShopModal').then((m) => m.NewShopModal), { ssr: false })
const CashAdjustmentModal = dynamic(() => import('@/components/journal/CashAdjustmentModal').then((m) => m.CashAdjustmentModal), { ssr: false })
const TactileSaleSheet = dynamic(() => import('@/components/journal/TactileSaleSheet').then((m) => m.TactileSaleSheet), { ssr: false })
const TactileMenuModal = dynamic(() => import('@/components/journal/TactileMenuModal').then((m) => m.TactileMenuModal), { ssr: false })
const StockWizardModal = dynamic(() => import('@/components/journal/StockWizardModal').then((m) => m.StockWizardModal), { ssr: false })
const StockConfirmationModal = dynamic(() => import('@/components/journal/StockConfirmationModal').then((m) => m.StockConfirmationModal), { ssr: false })
const PriceChangeDialog = dynamic(() => import('@/components/journal/PriceChangeDialog').then((m) => m.PriceChangeDialog), { ssr: false })
const EditSaleModal = dynamic(() => import('@/components/journal/EditSaleModal').then((m) => m.EditSaleModal), { ssr: false })
const ReceiptShareModal = dynamic(() => import('@/components/sales/ReceiptShareModal').then((m) => m.ReceiptShareModal), { ssr: false })

// ── Hooks ─────────────────────────────────────────────────────────────────────
import { useShopManager } from '@/hooks/useShopManager'
import { useJournalData } from '@/hooks/useJournalData'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { useSaleCreation } from '@/hooks/useSaleCreation'
import { useTactileMenu } from '@/hooks/useTactileMenu'
import { useOfflineSync } from '@/hooks/useOfflineSync'
import { useInputPipeline, StockConfirmationData, PriceChangeData, WizardPrefill } from '@/hooks/useInputPipeline'
import { saveOfflineProduct, getOfflineProducts, saveOfflineSale, markAsSynced, generateOfflineId, getOfflineCashClosings, OfflineSale } from '@/lib/offlineDb'
import { broadcastInstantSync } from '@/lib/realtimeSync'

// ── Utils ─────────────────────────────────────────────────────────────────────
import { exportFullBackupJSON } from '@/lib/exportUtils'
import { supabaseClient, isSupabaseClientConfigured } from '@/lib/supabaseClient'
import { getPens } from '@/lib/penUtils'
import { getTodayDateString } from '@/lib/dateUtils'
import { isEmployeeRole } from '@/lib/roleUtils'
import { findShopIdByCode, isRealUuid, formatShortShopCode } from '@/lib/shopCodeUtils'
import { Send, Loader, Zap, ScanLine, Clock, Share2, X, ShieldCheck, Ban, MessageCircle, RefreshCw, LogOut } from 'lucide-react'

// ─────────────────────────────────────────────────────────────────────────────

export default function JournalPage() {
  const isConfigured = isSupabaseClientConfigured()
  const [mounted, setMounted] = useState(false)
  const [initialAuthMode, setInitialAuthMode] = useState<'login' | 'signup'>('login')
  const [initialInviteCode, setInitialInviteCode] = useState('')
  const [initialInviteName, setInitialInviteName] = useState('')

  useEffect(() => {
    setMounted(true)
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const inv = (params.get('invite') || '').trim().toUpperCase()
      const invName = (params.get('name') || '').trim()
      if (inv) {
        setInitialInviteCode(inv)
        setInitialAuthMode('signup')
      }
      if (invName) {
        setInitialInviteName(invName)
      }
      if (params.get('mode') === 'signup' || params.get('signup') === '1') {
        setInitialAuthMode('signup')
      }
    }
  }, [])

  // ── Utilisateur connecté & Session Supabase synchronisée ────────────────────
  const [user, setUser] = useState<any>(() => {
    if (typeof window === 'undefined') return null
    const loggedOut = localStorage.getItem('cahier_logged_out_flag') === 'true'
    if (!loggedOut) {
      const cached = localStorage.getItem('cahier_last_active_user') || localStorage.getItem('cahier_mock_session')
      if (cached) { try { return JSON.parse(cached) } catch { return null } }
    }
    return null
  })
  const [authLoading, setAuthLoading] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)

  // Écoute de session Supabase pour synchronisation cross-device temps réel
  useEffect(() => {
    if (!isConfigured) return

    // 1. Récupération de la session active Supabase
    supabaseClient.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        const u = session.user
        localStorage.removeItem('cahier_logged_out_flag')
        localStorage.setItem('cahier_last_active_user', JSON.stringify(u))
        setUser(u)
      } else if (typeof navigator !== 'undefined' && navigator.onLine) {
        // En ligne sans session Supabase réelle : purger toute fausse session locale (ex: id non-UUID "swiftche01_gmail_com" ou mock)
        // afin d'obliger une vraie authentification JWT Supabase et éviter les 401/RLS.
        try {
          const rawCached = localStorage.getItem('cahier_last_active_user') || localStorage.getItem('cahier_mock_session')
          const parsedCached = rawCached ? JSON.parse(rawCached) : null
          const cachedId = String(parsedCached?.id || '')
          if (!cachedId || !isRealUuid(cachedId)) {
            localStorage.removeItem('cahier_last_active_user')
            localStorage.removeItem('cahier_mock_session')
            setUser(null)
          }
        } catch {
          localStorage.removeItem('cahier_last_active_user')
          localStorage.removeItem('cahier_mock_session')
          setUser(null)
        }
      }
    }).catch(() => {})

    // 2. Écouteur de changement d'état d'authentification
    const { data: { subscription } } = supabaseClient.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        if (session?.user) {
          const u = session.user
          localStorage.removeItem('cahier_logged_out_flag')
          localStorage.setItem('cahier_last_active_user', JSON.stringify(u))
          setUser(u)
        }
      } else if (event === 'SIGNED_OUT') {
        localStorage.setItem('cahier_logged_out_flag', 'true')
        localStorage.removeItem('cahier_last_active_user')
        localStorage.removeItem('cahier_mock_session')
    if (typeof window !== 'undefined' && 'caches' in window) {
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).catch(() => {})
    }
        setUser(null)
      }
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [isConfigured])

  const handleLogin = async (email: string, password?: string) => {
    setAuthLoading(true)
    setAuthError(null)
    try {
      if (isConfigured) {
        if (!password || !password.trim()) {
          throw new Error('Veuillez saisir votre mot de passe (ou utilisez « Connexion sans mot de passe »).')
        }
        const { data, error } = await supabaseClient.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (error) throw error
        if (data.user) {
          localStorage.removeItem('cahier_logged_out_flag')
          localStorage.setItem('cahier_last_active_user', JSON.stringify(data.user))
          setUser(data.user)
        }
      } else {
        const localUser = { id: email.replace(/[^a-zA-Z0-9]/g, '_'), email, role: 'owner' }
        localStorage.removeItem('cahier_logged_out_flag')
        localStorage.setItem('cahier_last_active_user', JSON.stringify(localUser))
        setUser(localUser)
      }
    } catch (err: any) {
      if (err.message?.toLowerCase().includes('email not confirmed')) {
        setAuthError('E-mail non confirmé. Veuillez valider le lien reçu par e-mail, ou cliquez sur "Connexion sans mot de passe (Magic Link)" ci-dessous.')
      } else {
        setAuthError(err?.message || 'Erreur de connexion. Vérifiez vos identifiants.')
      }
    } finally {
      setAuthLoading(false)
    }
  }


  const handleSignup = async (
    name: string,
    email: string,
    password?: string,
    shopName?: string,
    role: 'owner' | 'employee' = 'owner',
    shopCode?: string
  ) => {
    setAuthLoading(true)
    setAuthError(null)
    try {
      const cleanEmail = email.trim().toLowerCase()
      const cleanName = name.trim()

      let assignedShopId = ''
      let assignedShopName = shopName?.trim() || 'Mon Point de Vente'

      if (role === 'employee') {
        const rawCode = (shopCode || '').trim().toUpperCase()
        if (!rawCode) throw new Error('Le code boutique ou code d’invitation du propriétaire est obligatoire.')

        // Pour un code sécurisé à usage unique `INV-XXXX`, la résolution et validation atomique
        // se font côté serveur via la RPC `join_shop_by_code` juste après la création du compte.
        if (!rawCode.startsWith('INV-')) {
          assignedShopId = await findShopIdByCode(rawCode)
          if (!assignedShopId || !isRealUuid(assignedShopId)) {
            throw new Error('Code boutique introuvable ou incorrect. Demandez à votre patron de vérifier le Code Équipe affiché dans ses Paramètres.')
          }

          try {
            const { data: sRow } = await supabaseClient.from('shops').select('name').eq('id', assignedShopId).maybeSingle()
            if (sRow?.name) assignedShopName = sRow.name
          } catch {}
        }
      }

      if (isConfigured && password) {
        // Flux dédié et atomique pour les invitations uniques INV-XXXX :
        // crée/confirme le compte côté serveur, consomme le code et connecte immédiatement
        // l'employé avec un vrai JWT (zéro blocage "email non confirmé" ni "Authentification requise").
        if (role === 'employee' && (shopCode || '').trim().toUpperCase().startsWith('INV-')) {
          const inviteCode = (shopCode || '').trim().toUpperCase()
          const res = await fetch('/api/auth/accept-invite', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              inviteCode,
              name: cleanName,
              email: cleanEmail,
              password,
            }),
          })

          const payload = await res.json().catch(() => ({}))
          if (!res.ok) {
            throw new Error(payload?.error || "Ce code d'invitation est invalide, expiré ou révoqué.")
          }

          const { data: signInData, error: signInErr } = await supabaseClient.auth.signInWithPassword({
            email: cleanEmail,
            password,
          })
          if (signInErr || !signInData?.user) {
            throw new Error(signInErr?.message || 'Compte activé ! Connectez-vous maintenant avec votre e-mail et votre mot de passe.')
          }

          localStorage.removeItem('cahier_logged_out_flag')
          localStorage.setItem('cahier_last_active_user', JSON.stringify(signInData.user))
          setUser(signInData.user)
          return
        }

        let signUpUser: any = null
        try {
          const { data, error } = await supabaseClient.auth.signUp({
            email: cleanEmail,
            password,
            options: {
              data: {
                full_name: cleanName,
                shop_name: assignedShopName,
                shop_id: assignedShopId || undefined,
                role: role,
              }
            }
          })

          if (error) {
            if (error.message?.toLowerCase().includes('rate limit') || error.message?.toLowerCase().includes('exceeded')) {
              console.warn('Limite d\'emails Supabase atteinte. Connexion/Création directe...')
              const { data: signInData } = await supabaseClient.auth.signInWithPassword({ email: cleanEmail, password })
              if (signInData?.user) {
                signUpUser = signInData.user
              } else {
                const fallbackId = 'usr_' + cleanEmail.replace(/[^a-zA-Z0-9]/g, '_')
                signUpUser = {
                  id: fallbackId,
                  email: cleanEmail,
                  user_metadata: {
                    full_name: cleanName,
                    shop_name: assignedShopName,
                    shop_id: assignedShopId || fallbackId,
                    role: role
                  }
                }
              }
            } else {
              throw error
            }
          } else {
            signUpUser = data.user
          }
        } catch (err: any) {
          if (err.message?.toLowerCase().includes('rate limit') || err.message?.toLowerCase().includes('exceeded')) {
            const fallbackId = 'usr_' + cleanEmail.replace(/[^a-zA-Z0-9]/g, '_')
            signUpUser = {
              id: fallbackId,
              email: cleanEmail,
              user_metadata: {
                full_name: cleanName,
                shop_name: assignedShopName,
                shop_id: assignedShopId || fallbackId,
                role: role
              }
            }
          } else {
            throw err
          }
        }

        if (signUpUser) {
          const targetShopId = role === 'employee' ? (assignedShopId || signUpUser.id) : signUpUser.id
          try {
            if (role === 'employee') {
              // Utiliser la RPC SECURITY DEFINER pour valider INV-XXXX (usage unique) ou BTQ-XXXXX en toute sécurité
              const joinCode = (shopCode || '').trim().toUpperCase() || targetShopId
              const { error: joinErr } = await supabaseClient.rpc('join_shop_by_code', {
                p_shop_code: joinCode,
                p_name: cleanName,
              })
              if (joinErr) {
                if (joinCode.startsWith('INV-')) {
                  // Un code INV-XXXX révoqué, expiré ou déjà utilisé doit bloquer l'accès immédiatement
                  await supabaseClient.auth.signOut().catch(() => {})
                  throw new Error(joinErr.message || "Ce code d'invitation est invalide, expiré ou révoqué.")
                }
                console.warn('[Signup] RPC join_shop_by_code indisponible, fallback upsert:', joinErr.message)
                await supabaseClient.from('employees').upsert([
                  {
                    id: signUpUser.id,
                    user_id: signUpUser.id,
                    shop_id: targetShopId,
                    name: cleanName,
                    email: cleanEmail,
                    role: 'employee',
                  }
                ], { onConflict: 'id' })
              }
            } else {
              await supabaseClient.from('employees').delete().eq('email', cleanEmail)
              await supabaseClient.from('employees').upsert([
                {
                  id: signUpUser.id,
                  user_id: signUpUser.id,
                  shop_id: targetShopId,
                  name: cleanName,
                  email: cleanEmail,
                  role: role,
                }
              ], { onConflict: 'id' })

              const code = formatShortShopCode(signUpUser.id)
              await supabaseClient.from('shops').upsert([
                {
                  id: signUpUser.id,
                  owner_id: signUpUser.id,
                  name: assignedShopName,
                  shop_code: code,
                  activity: 'boutique',
                  updated_at: new Date().toISOString(),
                }
              ], { onConflict: 'id' })
            }
          } catch (e) {
            if (role === 'employee' && (shopCode || '').trim().toUpperCase().startsWith('INV-')) {
              throw e
            }
            console.warn('Erreur insertion employés/patron/shops:', e)
          }


          localStorage.removeItem('cahier_logged_out_flag')
          localStorage.setItem('cahier_last_active_user', JSON.stringify(signUpUser))
          setUser(signUpUser)
        }
      } else {
        const localUser = {
          id: cleanEmail.replace(/[^a-zA-Z0-9]/g, '_'),
          email: cleanEmail,
          name: cleanName,
          role,
          shop_id: assignedShopId || undefined,
          shop_name: assignedShopName
        }
        localStorage.removeItem('cahier_logged_out_flag')
        localStorage.setItem('cahier_last_active_user', JSON.stringify(localUser))
        setUser(localUser)
      }
    } catch (err: any) {
      if (err.message?.toLowerCase().includes('rate limit') || err.message?.toLowerCase().includes('exceeded')) {
        setAuthError('Limite d\'envoi d\'emails Supabase atteinte. Réessayez avec la Connexion Directe ou changez d\'email.')
      } else {
        setAuthError(err?.message || 'Erreur lors de la création du compte.')
      }
    } finally {
      setAuthLoading(false)
    }

  }



  const handleMagicLink = async (email: string) => {
    setAuthLoading(true)
    setAuthError(null)
    try {
      if (isConfigured) {
        const { error } = await supabaseClient.auth.signInWithOtp({
          email: email.trim(),
          options: { emailRedirectTo: typeof window !== 'undefined' ? window.location.origin + '/journal' : undefined }
        })
        if (error) throw error
        alert('Un lien de connexion magique a été envoyé à votre adresse e-mail !')
      }
    } catch (err: any) {
      setAuthError(err?.message || "Erreur lors de l'envoi du lien magique.")
    } finally {
      setAuthLoading(false)
    }
  }

  const handleResetPassword = async (email: string): Promise<boolean> => {
    setAuthLoading(true)
    setAuthError(null)
    try {
      if (!isConfigured) {
        setAuthError('Réinitialisation indisponible hors-ligne.')
        return false
      }
      const { error } = await supabaseClient.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: typeof window !== 'undefined' ? `${window.location.origin}/auth/reset-password` : undefined,
      })
      if (error) throw error
      return true
    } catch (err: any) {
      const msg = err?.message || ''
      if (msg.toLowerCase().includes('rate limit')) {
        setAuthError('Trop de demandes récentes. Patientez quelques minutes ou utilisez la connexion sans mot de passe.')
      } else {
        setAuthError(msg || "Impossible d'envoyer le lien de réinitialisation.")
      }
      return false
    } finally {
      setAuthLoading(false)
    }
  }

  const handleLogout = async () => {
    if (isConfigured) {
      await supabaseClient.auth.signOut().catch(() => {})
    }
    localStorage.setItem('cahier_logged_out_flag', 'true')
    localStorage.removeItem('cahier_last_active_user')
    localStorage.removeItem('cahier_mock_session')
    if (typeof window !== 'undefined' && 'caches' in window) {
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).catch(() => {})
    }
    setUser(null)
  }

  const mappedUser = useMemo(() => {
    if (!user) return null
    const meta = user.user_metadata || {}
    // IMPORTANT: user.role dans Supabase Auth vaut toujours "authenticated".
    // Le rôle applicatif ('owner' ou 'employee') se trouve dans user_metadata.role ou user.app_role.
    const rawRole = meta.role || user.app_role || (user.role && user.role !== 'authenticated' ? user.role : null) || 'owner'
    return {
      id: user.id,
      email: user.email,
      name: meta.full_name || user.full_name || 'Utilisateur',
      role: rawRole,
      shop_id: meta.shop_id || user.shop_id || user.id || '',
      shop_name: meta.shop_name || user.shop_name,
    }
  }, [user])


  // ── Onglets & UI locale ────────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<JournalTab>('cahier')
  const [selectedPen, setSelectedPen] = useState('blue')
  const [activeFilter, setActiveFilter] = useState('all')
  const [postItMessage, setPostItMessage] = useState<string | null>(null)
  const [receiptSale, setReceiptSale] = useState<any>(null)
  // Mode ajout d'article à une vente existante
  const [addingToSaleId, setAddingToSaleId] = useState<string | null>(null)
  const [addingToSaleClient, setAddingToSaleClient] = useState<string>('')
  const [addArticleInput, setAddArticleInput] = useState('')
  const [isAddingArticle, setIsAddingArticle] = useState(false)

  // Modales secondaires
  const [showCashAdjustment, setShowCashAdjustment] = useState(false)
  const [showCashClosing, setShowCashClosing] = useState(false)
  const [dismissedEveningReminder, setDismissedEveningReminder] = useState(false)
  const [dismissedTrialBanner, setDismissedTrialBanner] = useState(false)
  const [shopSubscription, setShopSubscription] = useState<{
    status: 'trial' | 'active' | 'lifetime' | 'suspended'
    reason?: string | null
  } | null>(null)
  const [showAssistantModal, setShowAssistantModal] = useState(false)
  const [showBarcodeScannerModal, setShowBarcodeScannerModal] = useState(false)
  const [showSyscohadaModal, setShowSyscohadaModal] = useState(false)
  const [showReceiptModal, setShowReceiptModal] = useState(false)
  const [shareReceiptSale, setShareReceiptSale] = useState<any>(null)
  const [showShareReceiptModal, setShowShareReceiptModal] = useState(false)
  const [activeCashierSale, setActiveCashierSale] = useState<OfflineSale | null>(null)

  // Pipeline interceptions
  const [stockConfirmationData, setStockConfirmationData] = useState<StockConfirmationData | null>(null)
  const [priceChangeData, setPriceChangeData] = useState<PriceChangeData | null>(null)
  const [wizardPrefill, setWizardPrefill] = useState<WizardPrefill | null>(null)
  const [showStockWizard, setShowStockWizard] = useState(false)

  // État de modification d'une vente & modale menu tactile
  const [editingSale, setEditingSale] = useState<any | null>(null)
  const [showTactileMenuModal, setShowTactileMenuModal] = useState(false)
  const [tactileSheetProduct, setTactileSheetProduct] = useState<StockSuggestionItem | null>(null)

  const shopManager = useShopManager(mappedUser)
  const effectiveRole = shopManager.employeeRole || mappedUser?.role || 'owner'

  // Vérification du statut d'abonnement / suspension de la boutique active (jamais bloqué pour les comptes fondateur / accès à vie)
  useEffect(() => {
    if (!isConfigured || !shopManager.shopId || !isRealUuid(shopManager.shopId)) {
      setShopSubscription(null)
      return
    }
    const userEmail = (mappedUser?.email || '').toLowerCase().trim()
    if (['admin@cahier.com', 'tolkeeee@gmail.com', 'tolkeeeee@gmail.com'].includes(userEmail)) {
      setShopSubscription({ status: 'lifetime', reason: null })
      return
    }
    let cancelled = false
    const checkStatus = async () => {
      try {
        const { data, error } = await supabaseClient
          .from('shops')
          .select('subscription_status, suspended_reason')
          .eq('id', shopManager.shopId)
          .maybeSingle()
        if (cancelled || error || !data) return
        const rawStatus = (data as any).subscription_status
        if (rawStatus === 'suspended' || rawStatus === 'active' || rawStatus === 'lifetime' || rawStatus === 'trial') {
          setShopSubscription({ status: rawStatus, reason: (data as any).suspended_reason || null })
        }
      } catch {
        // Si les colonnes n'existent pas encore en base, on ne bloque jamais l'utilisateur
      }
    }
    checkStatus()
    return () => {
      cancelled = true
    }
  }, [isConfigured, shopManager.shopId, mappedUser?.email])
  const { isOnline, pendingCount, syncStatus, setSyncStatus, refreshPendingCount } = useNetworkStatus(shopManager.shopId)
  // Isolation stricte Multi-Boutiques :
  // - Ne JAMAIS mélanger les autres boutiques (userShops) dans extraShopIds !
  // - Seule la boutique principale historique peut inclure l'alias legacy mappedUser.id / mappedUser.shop_id
  //   pour retrouver d'anciennes écritures pré-multi-boutiques.
  const extraShopIds = useMemo(() => {
    const ids = new Set<string>()
    const primaryShopId = shopManager.userShops[0]?.id || mappedUser?.shop_id || mappedUser?.id
    const isPrimaryShop =
      !shopManager.shopId ||
      shopManager.shopId === primaryShopId ||
      shopManager.shopId === mappedUser?.id ||
      shopManager.shopId === mappedUser?.shop_id

    if (isPrimaryShop) {
      if (mappedUser?.id && mappedUser.id !== shopManager.shopId) ids.add(mappedUser.id)
      if (mappedUser?.shop_id && mappedUser.shop_id !== shopManager.shopId) ids.add(mappedUser.shop_id)
    }
    return Array.from(ids)
  }, [mappedUser?.id, mappedUser?.shop_id, shopManager.shopId, shopManager.userShops])

  const journalData = useJournalData(shopManager.shopId, isOnline, extraShopIds)

  // ── Protection d'accès aux onglets pour les employés ────────────────────────
  useEffect(() => {
    if (isEmployeeRole(effectiveRole) && !['cahier', 'history', 'dettes'].includes(activeTab)) {
      setActiveTab('cahier')
    }
  }, [effectiveRole, activeTab])

  // ── Enregistrement auto du Propriétaire dans employees pour le Code Boutique ─
  useEffect(() => {
    if (!isConfigured || !mappedUser?.id || mappedUser?.role === 'employee') return

    const ownerShopId = shopManager.shopId || mappedUser.shop_id || mappedUser.id

    const syncOwner = async () => {
      try {
        await supabaseClient
          .from('employees')
          .upsert([
            {
              id: mappedUser.id,
              shop_id: ownerShopId,
              name: mappedUser.name || 'Propriétaire',
              email: (mappedUser.email || '').toLowerCase().trim(),
              role: 'owner',
            }
          ], { onConflict: 'id' })
      } catch (e) {}
    }
    syncOwner()
  }, [isConfigured, mappedUser?.id, mappedUser?.role, shopManager.shopId, mappedUser?.name, mappedUser?.email])


  // ── Gestion des Employés ───────────────────────────────────────────────────


  const [employees, setEmployees] = useState<any[]>([])

  const fetchEmployees = async () => {
    if (!shopManager.shopId) return
    try {
      const res = await fetch('/api/employees', { headers: { 'x-shop-id': shopManager.shopId } })
      const data = await res.json()
      if (res.ok) setEmployees(data.employees || [])
    } catch (err) {
      console.error('Erreur chargement employés:', err)
    }
  }

  useEffect(() => {
    fetchEmployees()
  }, [shopManager.shopId])

  const handleInviteEmployee = async (name: string, email: string, role: string) => {
    const res = await fetch('/api/employees', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-shop-id': shopManager.shopId,
        'x-shop-name': shopManager.currentShop?.name || 'Ma Boutique'
      },
      body: JSON.stringify({ name, email, role })
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || 'Erreur inconnue')
    await fetchEmployees()
    return data
  }

  const handleRemoveEmployee = async (id: string) => {
    if (!confirm('Voulez-vous vraiment retirer cet employé ?')) return
    try {
      const res = await fetch(`/api/employees?id=${id}`, {
        method: 'DELETE',
        headers: { 'x-shop-id': shopManager.shopId }
      })
      if (!res.ok) throw new Error('Erreur de suppression')
      await fetchEmployees()
    } catch (err) {
      console.error('Erreur:', err)
      alert('Impossible de supprimer cet employé')
    }
  }

  // Synchronisation automatique au retour en ligne
  const { syncNow } = useOfflineSync({
    shopId: shopManager.shopId,
    shopActivity: shopManager.shopActivity,
    isOnline,
    setSyncStatus,
    refreshPendingCount,
    onSyncComplete: journalData.reloadData,
  })

  const saleCreation = useSaleCreation({
    shopId: shopManager.shopId,
    selectedPen,
    extraShopIds,
    onSaleCreated: journalData.reloadData,
    onAfterSale: (sale) => setActiveCashierSale(sale),
    onError: setPostItMessage,
  })

  const tactileMenu = useTactileMenu({
    shopId: shopManager.shopId,
    shopActivity: shopManager.shopActivity,
    input: saleCreation.input,
    setInput: saleCreation.setInput,
  })

  // ── Pipeline de saisie intelligent ────────────────────────────────────────
  const { processInput } = useInputPipeline({
    shopId: shopManager.shopId,
    selectedPen,
    journalMenuItems: tactileMenu.menuItems,
    onSubmit: async (text, penColor) => {
      await saleCreation.submitText(text, penColor)
    },
    onShowStockConfirmation: (data) => setStockConfirmationData(data),
    onShowStockWizard: (prefill) => {
      setWizardPrefill(prefill)
      setShowStockWizard(true)
    },
    onShowPriceChangeDialog: (data) => setPriceChangeData(data),
    onKitchenPrep: async ({ product, quantity, unitLabel }) => {
      const prevQty = Number(product.current_stock ?? product.initial_stock ?? 0)
      const nextQty = Math.max(0, prevQty - quantity)
      const updatedProd = {
        ...product,
        current_stock: nextQty,
        initial_stock: nextQty,
        is_synced: false,
      }
      saveOfflineProduct(shopManager.shopId, updatedProd)

      fetch('/api/stock/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-shop-id': shopManager.shopId },
        body: JSON.stringify({
          productId: product.id,
          quantity,
          type: 'out',
          reason: 'kitchen_prep',
          notes: `Sortie cuisine : ${quantity} ${unitLabel} ${product.name}`,
        }),
      }).catch(() => {})

      const now = new Date()
      const dateStr = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Africa/Porto-Novo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
      const timeStr = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Porto-Novo', hour: '2-digit', minute: '2-digit' }).format(now)
      const saleId = generateOfflineId()
      const pluralUnit = quantity > 1 && !unitLabel.endsWith('s') && unitLabel !== 'kg' ? `${unitLabel}s` : unitLabel
      const notesText = `${quantity} ${pluralUnit} ${product.name} préparé (Reste : ${nextQty})`

      const prepSale: OfflineSale = {
        id: saleId,
        shop_id: shopManager.shopId,
        date: dateStr,
        time: timeStr,
        client: 'Cuisine',
        articles: [{ name: product.name, quantity, unit_price: 0 }],
        total: 0,
        paid: 0,
        debt: 0,
        status: 'paid',
        type: 'kitchen_prep',
        pen_color: 'green',
        notes: notesText,
        category: 'Sortie Cuisine',
        created_at: now.toISOString(),
        is_synced: false,
      }
      saveOfflineSale(shopManager.shopId, prepSale)
      journalData.reloadData()

      fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-shop-id': shopManager.shopId },
        body: JSON.stringify({
          id: saleId,
          shop_id: shopManager.shopId,
          text: notesText,
          penColor: 'green',
          date: dateStr,
          time: timeStr,
          category: 'Sortie Cuisine',
          overrideData: {
            total_amount: 0,
            paid_amount: 0,
            debt_amount: 0,
            client_name: 'Cuisine',
            notes: notesText,
            status: 'paid',
            type: 'kitchen_prep',
            articles: prepSale.articles,
          },
        }),
      })
        .then((res) => {
          if (res.ok) markAsSynced(shopManager.shopId, saleId)
        })
        .catch(() => {})
    },
    onWarning: (msg) => saleCreation.setPostItWarning(msg),
  })

  const handlePipelineSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!saleCreation.input.trim()) return
    const success = await processInput(saleCreation.input)
    if (success) {
      saleCreation.setInput('')
    }
  }

  // ── Suggestions prédictives (dernier fragment tapé) ────────────────────────
  const stockSuggestions = useMemo(() => {
    const text = saleCreation.input
    if (!text.trim()) return []

    const parts = text.split(/(?:,|\+|\bet\b)/i)
    const lastPart = parts[parts.length - 1] || ''
    const cleanTerm = lastPart.replace(/^\s*\d+\s*/, '').trim().toLowerCase()
    if (cleanTerm.length < 2) return []

    return (getOfflineProducts(shopManager.shopId) || [])
      .filter(p => !(p as any).is_orphan && p.name.toLowerCase().includes(cleanTerm))
      .slice(0, 4)
      .map(p => ({
        id: p.id,
        name: p.name,
        price: p.unit_price || 0,
        category: p.category,
        stock: (p as any).current_stock ?? p.initial_stock,
        multiplier: p.multiplier,
        packaging_name: p.packaging_name,
        unit: p.unit,
        wholesale_price: (p as any).wholesale_price,
        half_package_price: (p as any).half_package_price,
        quarter_package_price: (p as any).quarter_package_price,
        lot_quantity: (p as any).lot_quantity,
        lot_price: (p as any).lot_price,
      }))
  }, [saleCreation.input, shopManager.shopId])

  const activeQty = useMemo(() => {
    const parts = saleCreation.input.split(/(?:,|\+|\bet\b)/i)
    const lastPart = parts[parts.length - 1] || ''
    const m = lastPart.match(/^\s*(\d+)\s*/)
    return m ? parseInt(m[1], 10) : 1
  }, [saleCreation.input])

  const handleAppendStockSuggestion = (item: StockSuggestionItem, tier?: SelectedTierPayload) => {
    const parts = saleCreation.input.split(/(?:,|\+|\bet\b)/i)
    parts.pop()
    const prefix = parts.join(', ').trim()
    const entry = tier?.inputText || `${activeQty} ${item.name} à ${item.price * activeQty}`
    saleCreation.setInput(prefix ? `${prefix}, ${entry}` : entry)
  }

  // ── Nombre de créances en attente pour le badge de l'onglet ───────────────
  const pendingDebtsCount = useMemo(() => {
    const hideSupplierDebts = isEmployeeRole(effectiveRole)
    const debtMap = new Map<string, number>()
    journalData.allSales.forEach(s => {
      if (s.status === 'crossed_out') return
      const isSupplierOp =
        s.type === 'purchase_credit' ||
        s.type === 'payment_supplier' ||
        s.pen_color === 'purple'
      if (hideSupplierDebts && isSupplierOp) return

      const name = (s.client || (s as any).client_name || '').trim().toLowerCase()
      if (!name) return
      const key = `${isSupplierOp ? 'supplier' : 'client'}:${name}`
      const current = debtMap.get(key) || 0
      if (s.type === 'sale_credit' || s.type === 'purchase_credit' || (s.debt || 0) > 0) {
        debtMap.set(key, current + Number(s.debt || s.total || 0))
      } else if (s.type === 'payment_client' || s.type === 'payment_supplier') {
        debtMap.set(key, Math.max(0, current - Number(s.paid || s.total || 0)))
      }
    })
    let count = 0
    debtMap.forEach(val => {
      if (val > 0) count++
    })
    return count
  }, [journalData.allSales, effectiveRole])


  // ── Écouteurs globaux de vente créée ──────────────────────────────────────
  const { reloadData } = journalData
  useEffect(() => {
    const handleSaleCreated = () => {
      reloadData()
    }
    window.addEventListener('cahier_sale_created', handleSaleCreated)
    return () => {
      window.removeEventListener('cahier_sale_created', handleSaleCreated)
    }
  }, [reloadData])

  const pens = getPens(shopManager.shopActivity)

  // Handler pour ajouter un article à une vente existante
  const handleAddArticleToSale = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!addArticleInput.trim() || !addingToSaleId || isAddingArticle) return
    setIsAddingArticle(true)
    try {
      await journalData.addArticleToSale(addingToSaleId, addArticleInput.trim(), 'blue')
    } catch (err: any) {
      saleCreation.setPostItWarning(err?.message || "Erreur lors de l'ajout d'article")
    } finally {
      setAddArticleInput('')
      setAddingToSaleId(null)
      setAddingToSaleClient('')
      setIsAddingArticle(false)
    }
  }

  // Handler pour insertion automatique par code-barres (Multi-Scan Panier)
  const handleBarcodeDetected = (formattedSaleText: string) => {
    if (!formattedSaleText.trim()) return
    saleCreation.setInput(prev => prev.trim() ? `${prev}, ${formattedSaleText}` : formattedSaleText)
    setPostItMessage('Articles scannés ajoutés à la vente !')
  }

  // Enregistrer un nouveau produit découvert par code-barres
  const handleSaveNewProduct = async (name: string, price: number, barcode: string) => {
    const newProd = {
      id: `stk_${Date.now()}`,
      shop_id: shopManager.shopId,
      name,
      unit_price: price,
      unit_cost: 0,
      initial_stock: 0,
      current_stock: 0,
      alert_threshold: 5,
      category: 'Divers',
      unit: 'unité',
      barcode,
      created_at: new Date().toISOString(),
    }
    saveOfflineProduct(shopManager.shopId, newProd as any)
    try {
      await fetch('/api/stock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-shop-id': shopManager.shopId },
        body: JSON.stringify(newProd),
      })
    } catch {}
    setPostItMessage(`Produit enregistré : ${name} (${price} F)`)
  }

  // Associer un code-barres à un produit du stock
  const handleAssociateBarcode = (productId: string, barcode: string) => {
    const products = getOfflineProducts(shopManager.shopId) || []
    const prod = products.find(p => p.id === productId)
    if (prod) {
      saveOfflineProduct(shopManager.shopId, { ...prod, barcode } as any)
      fetch('/api/stock', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-shop-id': shopManager.shopId },
        body: JSON.stringify({ id: productId, barcode }),
      }).catch(() => {})
      setPostItMessage(`Code-barres lié à ${prod.name}`)
    }
  }

  // ── Garde SSR / Hydratation ───────────────────────────────────────────────
  if (!mounted) {
    return (
      <div className="min-h-screen bg-[#f5efe0] flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-stone-600 font-mono text-xs">
          <Loader className="w-6 h-6 animate-spin text-emerald-700" />
          <span className="font-medium">Chargement du cahier...</span>
        </div>
      </div>
    )
  }

  // ── Garde d'authentification (toujours exigée si aucun compte actif) ───────
  if (!user) {
    return (
      <AuthScreen
        initialMode={initialAuthMode}
        initialInviteCode={initialInviteCode}
        initialName={initialInviteName}
        onLogin={handleLogin}
        onSignup={handleSignup}
        onMagicLink={handleMagicLink}
        onResetPassword={handleResetPassword}
        loading={authLoading}
        error={authError}
        onBypass={(role) => setUser({ id: 'demo', email: 'demo@cahier.app', role })}
        onLoginSuccess={(usr) => setUser(usr)}
      />
    )
  }

  // ── Garde de suspension (impayé) ───────────────────────────────────────────
  if (shopSubscription?.status === 'suspended') {
    const waNumber = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '2290192901817').replace(/[^\d]/g, '')
    const msg = `Bonjour ! Ma boutique *${shopManager.shopName || 'Ma Boutique'}* (${formatShortShopCode(shopManager.shopId)}) est suspendue. Je souhaite régler mon abonnement Mobile Money pour la réactiver.`
    const waUrl = `https://wa.me/${waNumber}?text=${encodeURIComponent(msg)}`

    return (
      <div className="min-h-screen bg-[#f5efe0] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#faf5e8] border border-[#e2d6be] rounded-2xl p-6 shadow-md space-y-5 text-center">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-100 border border-rose-200 flex items-center justify-center">
            <Ban className="w-6 h-6 text-rose-700" strokeWidth={1.75} />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-semibold text-stone-900">Accès temporairement suspendu</h1>
            <p className="text-xs text-stone-600">
              Boutique : <span className="font-semibold text-stone-900">{shopManager.shopName || 'Ma Boutique'}</span>
              {' · '}
              <span className="font-mono tabular-nums">{formatShortShopCode(shopManager.shopId)}</span>
            </p>
            <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 mt-2">
              {shopSubscription.reason || "Votre abonnement mensuel n'est pas encore réglé. Vos données et votre historique restent 100 % sauvegardés."}
            </p>
          </div>
          <div className="space-y-2.5">
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-4 rounded-xl bg-[#064e3b] hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
            >
              <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
              <span>Réactiver par Mobile Money (WhatsApp)</span>
            </a>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex-1 py-2 px-3 rounded-xl bg-white hover:bg-stone-50 border border-stone-200 text-stone-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer active:scale-[0.98]"
              >
                <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Vérifier l&apos;accès</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer active:scale-[0.98]"
              >
                <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Quitter</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ─────────────────────────────────────────────────────────────────────────

  return (
    <div className="h-screen w-screen max-h-screen max-w-screen bg-[#ede4ce] text-[#1e1a18] font-sans p-0 sm:p-2 md:p-2.5 lg:p-3 antialiased flex flex-col justify-between overflow-hidden select-none">

      {/* ── Chassis Principal du Cahier Ouvert ── */}
      <div className="flex-1 min-h-0 bg-[#faf5e8] rounded-none sm:rounded-2xl md:rounded-3xl border-0 sm:border border-amber-950/20 shadow-2xl flex relative z-0 overflow-hidden w-full max-w-[1550px] mx-auto flex-row">

        {/* Reliure Cuir Émeraude (FIXE) */}
        <div className="hidden sm:flex w-10 md:w-16 notebook-cover-left flex-col items-center justify-between py-6 md:py-10 z-10 flex-shrink-0 select-none h-full">
          <div className="brass-screw" />
          <div className="font-semibold text-[8px] md:text-[10px] text-[#f59e0b] tracking-[0.3em] uppercase select-none my-auto whitespace-nowrap [writing-mode:vertical-lr] rotate-180 text-center opacity-90">
            CAHIER DE CAISSE INTELLIGENT
          </div>
          <div className="w-8 h-8 md:w-10 md:h-10 rounded-full brass-medallion flex flex-col items-center justify-center text-[8px] md:text-[9px] font-bold font-mono my-2 shadow-md">
            <span className="scale-[0.8] md:scale-100">200</span>
            <span className="text-[5px] uppercase tracking-tighter -mt-0.5">PAGES</span>
          </div>
          <div className="brass-screw" />
        </div>

        {/* Anneaux Spirales (FIXES) */}
        <div className="hidden sm:flex absolute left-[28px] md:left-[48px] top-0 bottom-0 w-4 md:w-5 flex-col items-center justify-around py-4 z-20 pointer-events-none">
          {Array.from({ length: 15 }).map((_, i) => (
            <div key={i} className="w-5 md:w-7 h-2.5 spiral-ring shadow-md rounded-sm" />
          ))}
        </div>

        {/* ── Page Seyes ── */}
        <div className="flex-1 min-w-0 flex flex-col h-full bg-[#faf5e8] relative overflow-hidden">

          {/* En-tête + KPIs (FIXE) */}
          <div className="flex-shrink-0 z-30 relative">
            <JournalHeader
              user={mappedUser}
              currentShopName={shopManager.shopName}
              activity={shopManager.shopActivity}
              shops={shopManager.userShops}
              selectedShopId={shopManager.shopId}
              userRole={effectiveRole}
              onSelectShopId={(id) => shopManager.setSelectedShopId(id)}
              onOpenNewShopModal={() => shopManager.setShowNewShopModal(true)}
              soldeDuJour={journalData.soldeDuJour}
              tiroirCaisse={journalData.tiroirCaisse}
              argentDehors={journalData.argentDehors}
              nosDettes={journalData.nosDettes}
              isOnline={isOnline}
              pendingSyncCount={pendingCount}
              isSyncing={syncStatus === 'syncing'}
              onSyncClick={() => { syncNow() }}
              onOpenSettings={() => setActiveTab('settings')}
              onOpenCashAdjustment={() => setShowCashAdjustment(true)}
              onOpenCashClosing={() => setShowCashClosing(true)}
              onOpenBarcodeScanner={() => setShowBarcodeScannerModal(true)}
              onOpenBoutiqueAssistant={() => setShowAssistantModal(true)}
              onOpenSyscohada={() => setShowSyscohadaModal(true)}
              onLogout={handleLogout}
            />
          </div>

          {/* Onglets (FIXES) */}
          <div className="flex-shrink-0 z-10">
            <JournalTabs
              activeTab={activeTab}
              onTabChange={setActiveTab}
              activity={shopManager.shopActivity}
              userRole={effectiveRole}
              pendingDebtsCount={pendingDebtsCount}
            />
          </div>


          {/* Corps principal — Hauteur Maximisée */}
          <div className="p-1 sm:p-2 md:p-2.5 flex-1 min-h-0 flex flex-col justify-between overflow-hidden space-y-1">
            <JournalPostIt
              message={postItMessage || saleCreation.postItWarning}
              onDismiss={() => {
                setPostItMessage(null)
                saleCreation.setPostItWarning(null)
              }}
            />

            {/* Bandeau discret Essai 14 jours & Activation Mobile Money (patron uniquement, hors admin/actif) */}
            {(() => {
              const email = (mappedUser?.email || '').toLowerCase().trim()
              const isAdminUser = ['admin@cahier.com', 'tolkeeee@gmail.com', 'tolkeeeee@gmail.com'].includes(email)
              const isSubscribed =
                (user as any)?.user_metadata?.subscription_status === 'active' ||
                shopSubscription?.status === 'active' ||
                shopSubscription?.status === 'lifetime'
              const createdAtRaw = (user as any)?.created_at
              if (dismissedTrialBanner || isEmployeeRole(effectiveRole) || isAdminUser || isSubscribed || !createdAtRaw) {
                return null
              }
              const daysElapsed = Math.max(0, Math.floor((Date.now() - new Date(createdAtRaw).getTime()) / 86400000))
              const daysLeft = Math.max(0, 14 - daysElapsed)
              const isUrgent = daysLeft <= 3
              const waNumber = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '2290192901817').replace(/[^\d]/g, '')
              const msg = `Bonjour ! Je souhaite activer mon abonnement Cahier Numérique par Mobile Money.\nBoutique : ${shopManager.shopName || 'Ma Boutique'} (Code : ${formatShortShopCode(shopManager.shopId)})\nCompte : ${email || 'non précisé'}`
              const waUrl = `https://wa.me/${waNumber}?text=${encodeURIComponent(msg)}`

              return (
                <div
                  className={`flex-shrink-0 flex items-center justify-between gap-2 flex-wrap px-3 py-1.5 rounded-xl border text-xs ${
                    isUrgent
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-[#faf5e8] border-[#e2d6be] text-stone-700'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <ShieldCheck className={`w-3.5 h-3.5 flex-shrink-0 ${isUrgent ? 'text-amber-700' : 'text-emerald-700'}`} strokeWidth={1.75} />
                    <span className="truncate">
                      {daysLeft > 0 ? (
                        <>
                          Essai gratuit : <strong className="font-mono tabular-nums">{daysLeft} jour{daysLeft > 1 ? 's' : ''}</strong> restant{daysLeft > 1 ? 's' : ''}
                        </>
                      ) : (
                        <strong>Essai gratuit terminé</strong>
                      )}
                      <span className="hidden sm:inline text-stone-500"> · À partir de 2 500 FCFA/mois</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-[#064e3b] hover:bg-[#075e47] text-white text-[11px] font-semibold transition-colors active:scale-[0.97]"
                    >
                      Activer (Mobile Money)
                    </a>
                    {daysLeft > 0 && (
                      <button
                        type="button"
                        onClick={() => setDismissedTrialBanner(true)}
                        className="p-1 rounded-md text-stone-400 hover:text-stone-700 cursor-pointer"
                        title="Masquer pour cette session"
                      >
                        <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                    )}
                  </div>
                </div>
              )
            })()}

            {/* Rappel automatique de Clôture Z le soir (dès 19h00 si non faite) + Bilan WhatsApp 1-clic */}
            {(() => {
              if (dismissedEveningReminder || isEmployeeRole(effectiveRole) || !shopManager.shopId) return null
              const nowHour = new Date().getHours()
              if (nowHour < 19) return null
              const todayStr = getTodayDateString()
              const todaySalesCount = (journalData.sales || []).filter((s) => s.status !== 'crossed_out').length
              if (todaySalesCount === 0) return null
              const hasClosedToday = getOfflineCashClosings(shopManager.shopId).some((c) => c.date === todayStr)
              if (hasClosedToday) return null

              const handleShareEveningRecap = () => {
                const todayCa = (journalData.sales || [])
                  .filter(
                    (s) =>
                      s.status !== 'crossed_out' &&
                      (['cash_in', 'sale', 'sale_cash', 'sale_credit'].includes(s.type || '') ||
                        s.pen_color === 'blue' ||
                        s.pen_color === 'yellow') &&
                      s.type !== 'client_request' &&
                      s.type !== 'payment_client' &&
                      s.type !== 'cash_adjustment'
                  )
                  .reduce((sum, s) => sum + Number(s.total || 0), 0)
                const lowStockCount = (getOfflineProducts(shopManager.shopId) || []).filter((p) => {
                  const curr = (p as any).current_stock ?? p.initial_stock ?? 0
                  return curr <= (p.alert_threshold ?? 5)
                }).length
                const dateFr = new Date().toLocaleDateString('fr-FR')
                const fmt = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} FCFA`
                const recap = `*BILAN DU SOIR — ${shopManager.shopName || 'Ma Boutique'}*\nDate : ${dateFr}\n\n• Ventes du jour (CA) : *${fmt(todayCa)}*\n• Tiroir-caisse actuel : *${fmt(journalData.tiroirCaisse)}*\n• Crédits clients dehors : ${fmt(journalData.argentDehors)}\n• Nos dettes fournisseurs : ${fmt(journalData.nosDettes)}${lowStockCount > 0 ? `\n• Alertes stock faible : *${lowStockCount} produit(s)*` : ''}\n\n_Envoyé via Cahier Numérique_`
                window.open(`https://wa.me/?text=${encodeURIComponent(recap)}`, '_blank')
              }

              return (
                <div className="flex-shrink-0 flex items-center justify-between gap-2 flex-wrap px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Clock className="w-3.5 h-3.5 text-amber-700 flex-shrink-0" strokeWidth={1.75} />
                    <span className="truncate">
                      <strong>Fin de journée</strong> · Pensez à votre Clôture Z ({todaySalesCount} opération{todaySalesCount > 1 ? 's' : ''})
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowCashClosing(true)}
                      className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-stone-950 text-[11px] font-semibold transition-colors active:scale-[0.97] cursor-pointer"
                    >
                      Faire la clôture
                    </button>
                    <button
                      type="button"
                      onClick={handleShareEveningRecap}
                      className="px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100/70 text-amber-950 border border-amber-300 text-[11px] font-medium flex items-center gap-1 transition-colors active:scale-[0.97] cursor-pointer"
                    >
                      <Share2 className="w-3 h-3" strokeWidth={1.75} />
                      <span>Bilan WhatsApp</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDismissedEveningReminder(true)}
                      className="p-1 rounded-md text-amber-700/70 hover:text-amber-950 cursor-pointer"
                      title="Masquer ce soir"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              )
            })()}

            {activeTab === 'cahier' && (
              <div className="flex-1 min-h-0 flex flex-col space-y-1 overflow-hidden">

                {/* Stylos Bic 4-Couleurs avec Totaux (FIXE) */}
                <div className="flex-shrink-0 z-10">
                  <NotebookToolbar
                    pens={pens}
                    selectedPen={selectedPen}
                    onSelectPen={setSelectedPen}
                    sales={journalData.sales}
                    activeFilter={activeFilter}
                    onSelectFilter={setActiveFilter}
                  />
                </div>

                {/* Page Seyes — SEUL ÉLÉMENT QUI DÉFILE */}
                <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
                  <NotebookPage
                    sales={journalData.sales}
                    onCrossOutSale={journalData.crossOutSale}
                    onPrintReceipt={(sale) => { setReceiptSale(sale); setShowReceiptModal(true) }}
                    onShareWhatsAppReceipt={(sale) => { setShareReceiptSale(sale); setShowShareReceiptModal(true) }}
                    onAddArticleToSale={(saleId, clientName) => {
                      setAddingToSaleId(saleId)
                      setAddingToSaleClient(clientName)
                      setAddArticleInput('')
                    }}
                    onEditSale={(sale) => setEditingSale(sale)}
                    currentDateStr={getTodayDateString()}
                    activeFilter={activeFilter}
                    shopId={shopManager.shopId}
                  />
                </div>

                {/* Barre ajout à vente existante — remplace la barre normale */}
                {addingToSaleId && (
                  <AddToExistingSaleBar
                    clientName={addingToSaleClient}
                    value={addArticleInput}
                    onChange={setAddArticleInput}
                    onSubmit={handleAddArticleToSale}
                    onCancel={() => { setAddingToSaleId(null); setAddArticleInput('') }}
                    isSubmitting={isAddingArticle}
                  />
                )}

                {/* Expérience Caisse : Bandeau Rendu de Monnaie & Reçu WhatsApp 1-Clic */}
                {activeCashierSale && (
                  <div className="flex-shrink-0 pb-1.5 relative z-30">
                    <QuickCashierReceiptBanner
                      sale={activeCashierSale}
                      shopName={shopManager.userShops?.find(s => s.id === shopManager.shopId)?.name || 'Ma Boutique'}
                      shopPhone={(mappedUser as any)?.user_metadata?.phone || (mappedUser as any)?.phone || (typeof window !== 'undefined' ? localStorage.getItem(`cahier_shop_phone_${shopManager.shopId}`) || '' : '')}
                      shopAddress={(mappedUser as any)?.user_metadata?.address || (mappedUser as any)?.address || (typeof window !== 'undefined' ? localStorage.getItem(`cahier_shop_address_${shopManager.shopId}`) || '' : '')}
                      onDismiss={() => setActiveCashierSale(null)}
                      onOpenFullReceiptModal={(saleWithChange) => {
                        setShareReceiptSale(saleWithChange)
                        setShowShareReceiptModal(true)
                      }}
                    />
                  </div>
                )}

                {/* Barre de saisie WhatsApp (FIXE EN BAS) */}
                {!addingToSaleId && (
                <div className="flex-shrink-0 pt-1 sm:pt-2 pb-[max(env(safe-area-inset-bottom),0.25rem)] sm:pb-0 relative z-20">
                  <form onSubmit={handlePipelineSubmit} className="relative flex items-center gap-1 sm:gap-2 bg-amber-100/50 backdrop-blur-md p-1 sm:p-1.5 rounded-xl sm:rounded-2xl border border-amber-300/80 shadow-md">
                    <StockSuggestionsBubble
                      suggestions={stockSuggestions}
                      activeQty={activeQty}
                      onSelectSuggestion={handleAppendStockSuggestion}
                      onOpenTactileSheet={(item) => setTactileSheetProduct(item)}
                    />

                    <button
                      type="button"
                      onClick={() => setShowTactileMenuModal(true)}
                      className="px-2 sm:px-3 py-1.5 sm:py-2 bg-[#faf5e8] hover:bg-white border border-[#e2d6be] text-stone-800 rounded-xl text-xs font-medium transition-colors flex items-center gap-1 flex-shrink-0 cursor-pointer active:scale-[0.97]"
                      title="Ouvrir le menu des raccourcis 1-tap"
                    >
                      <Zap className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.75} />
                      <span className="hidden sm:inline text-xs">Raccourcis</span>
                      {tactileMenu.menuItems.length > 0 && (
                        <span className="bg-stone-900 text-white text-[10px] px-1.5 py-0.2 rounded-md font-mono font-medium tabular-nums">
                          {tactileMenu.menuItems.length}
                        </span>
                      )}
                    </button>

                    {/* Pilule Mode à cycle 1-tap (inspirée de Gesté : Vente -> Dépense -> Stock -> Crédit -> Grossiste) */}
                    {(() => {
                      const penModes = [
                        { id: 'blue', label: shopManager.shopActivity === 'resto' ? 'Plat' : 'Vente', dot: '#2563eb', bg: 'bg-blue-50 text-blue-900 border-blue-300' },
                        { id: 'red', label: 'Dépense', dot: '#e11d48', bg: 'bg-rose-50 text-rose-900 border-rose-300' },
                        { id: 'green', label: shopManager.shopActivity === 'resto' ? 'Marché' : 'Stock', dot: '#059669', bg: 'bg-emerald-50 text-emerald-900 border-emerald-300' },
                        { id: 'yellow', label: 'Crédit', dot: '#d97706', bg: 'bg-amber-50 text-amber-950 border-amber-300' },
                        { id: 'purple', label: 'Grossiste', dot: '#9333ea', bg: 'bg-purple-50 text-purple-900 border-purple-300' },
                      ].filter((m) => pens.some((p) => p.id === m.id))
                      const currentIdx = Math.max(0, penModes.findIndex((m) => m.id === selectedPen))
                      const currentMode = penModes[currentIdx] || penModes[0]
                      const nextMode = penModes[(currentIdx + 1) % penModes.length] || penModes[0]
                      return (
                        <button
                          type="button"
                          onClick={() => setSelectedPen(nextMode.id)}
                          className={`px-2.5 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-mono font-bold transition-colors flex items-center gap-1.5 flex-shrink-0 cursor-pointer active:scale-[0.96] border shadow-2xs ${currentMode.bg}`}
                          title={`Mode actif : ${currentMode.label} — Cliquer pour passer en ${nextMode.label}`}
                        >
                          <span
                            className="w-2 h-2 rounded-full flex-shrink-0"
                            style={{ backgroundColor: currentMode.dot }}
                          />
                          <span>{currentMode.label}</span>
                        </button>
                      )
                    })()}

                    <div className="relative flex-grow min-w-0">
                      <input
                        type="text"
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        data-lpignore="true"
                        value={saleCreation.input}
                        onChange={(e) => saleCreation.setInput(e.target.value)}
                        placeholder={pens.find(p => p.id === selectedPen)?.placeholder || 'Écrivez une vente...'}
                        className="w-full pl-3 pr-8 py-2 sm:py-2.5 bg-white border border-amber-300/90 rounded-xl text-xs sm:text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#064e3b] focus:ring-2 focus:ring-emerald-600/20 font-handwritten shadow-inner font-bold"
                      />
                      <button
                        type="button"
                        onClick={() => setShowBarcodeScannerModal(true)}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-stone-400 hover:text-stone-700 rounded-lg transition-colors cursor-pointer active:scale-[0.95]"
                        title="Scanner un code-barres avec la caméra"
                      >
                        <ScanLine className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={!saleCreation.input.trim() || saleCreation.isSubmitting}
                      className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white flex items-center justify-center active:scale-[0.97] transition-colors disabled:opacity-40 flex-shrink-0 cursor-pointer"
                    >
                      {saleCreation.isSubmitting
                        ? <Loader className="w-3.5 h-3.5 animate-spin" />
                        : <Send className="w-3.5 h-3.5 -mr-0.5 text-white" />
                      }
                    </button>
                  </form>
                </div>
                )}
              </div>
            )}

            {/* Autres onglets */}
            {activeTab === 'history' && (
              <div className="flex-1 min-h-0 overflow-y-auto">
                <SalesHistory
                  sales={journalData.allSales}
                  shopId={shopManager.shopId}
                  shopName={shopManager.shopName}
                  shopPhone={(mappedUser as any)?.user_metadata?.phone || (mappedUser as any)?.phone || (typeof window !== 'undefined' ? localStorage.getItem(`cahier_shop_phone_${shopManager.shopId}`) || '' : '')}
                  shopAddress={(mappedUser as any)?.user_metadata?.address || (mappedUser as any)?.address || (typeof window !== 'undefined' ? localStorage.getItem(`cahier_shop_address_${shopManager.shopId}`) || '' : '')}
                  onSaleCrossedOut={journalData.crossOutSale}
                  onUpdateSale={async (saleId: string, articles: any[], clientName?: string) => {
                    await journalData.updateSale(saleId, articles, clientName)
                  }}
                  onAddArticle={async (saleId: string, text: string) => {
                    await journalData.addArticleToSale(saleId, text, 'blue')
                  }}
                  onUpdateCategory={async (saleId: string, cat: string) => {
                    await journalData.updateCategory(saleId, cat)
                  }}
                  onSettleDebt={async (_saleId, amount, notes, clientName, isSupplier) => {
                    await journalData.settleDebt(clientName || '', amount, isSupplier, notes)
                  }}
                />
              </div>
            )}
            {activeTab === 'dettes' && (
              <div className="flex-1 min-h-0 overflow-y-auto">
                <DebtsBook 
                  shopId={shopManager.shopId} 
                  sales={journalData.allSales} 
                  currentCash={journalData.tiroirCaisse}
                  isEmployee={isEmployeeRole(effectiveRole)}
                  onSettleDebt={async (_debtId, amount, notes, clientName, isSupplier) => {
                    await journalData.settleDebt(clientName || '', amount, isSupplier, notes)
                  }}
                  shopName={shopManager.userShops?.find(s => s.id === shopManager.shopId)?.name || 'Ma Boutique'}
                  onRefreshTotals={journalData.reloadData} 
                  onError={setPostItMessage} 
                />
              </div>
            )}
            {activeTab === 'stock' && (
              <div className="flex-1 min-h-0 overflow-y-auto">
                {shopManager.shopActivity === 'resto' ? (
                  <CafeteriaMenuManager
                    shopId={shopManager.shopId}
                    isEmployee={isEmployeeRole(effectiveRole)}
                    onRefreshJournal={journalData.reloadData}
                  />
                ) : (
                  <StockManager 
                    shopId={shopManager.shopId} 
                    isEmployee={isEmployeeRole(effectiveRole)}
                    sales={journalData.allSales}
                  />
                )}
              </div>
            )}
            {activeTab === 'analytics' && (
              <div className="flex-1 min-h-0 overflow-y-auto">
                <AnalyticsDashboard 
                  sales={journalData.allSales} 
                  shopId={shopManager.shopId} 
                  userShops={shopManager.userShops}
                  userRole={effectiveRole}
                  currentShopActivity={shopManager.shopActivity}
                  onSelectShop={(id) => {
                    shopManager.handleSwitchShop(id)
                    setActiveTab('cahier')
                  }}
                />
              </div>
            )}
            {activeTab === 'settings' && (
              <div className="flex-1 min-h-0 overflow-y-auto">
                {['admin@cahier.com', 'tolkeeee@gmail.com', 'tolkeeeee@gmail.com'].includes((mappedUser?.email || '').toLowerCase().trim()) && (
                  <div className="mb-3 p-3.5 rounded-2xl bg-[#faf5e8] border border-[#e2d6be] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-stone-900">Espace Administration réseau</p>
                      <p className="text-[11px] text-stone-600">Suivez la synchronisation et les ventes de toutes vos boutiques clientes à distance.</p>
                    </div>
                    <a
                      href="/admin"
                      className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex-shrink-0 transition-[background-color,transform] duration-150 active:scale-[0.97]"
                    >
                      Ouvrir Admin
                    </a>
                  </div>
                )}
                <SettingsManager
                  shopId={shopManager.shopId}
                  shopName={shopManager.shopName}
                  activity={shopManager.shopActivity}
                  phone={(mappedUser as any)?.user_metadata?.phone || (mappedUser as any)?.phone || (typeof window !== 'undefined' ? localStorage.getItem(`cahier_shop_phone_${shopManager.shopId}`) || '' : '')}
                  address={(mappedUser as any)?.user_metadata?.address || (mappedUser as any)?.address || (typeof window !== 'undefined' ? localStorage.getItem(`cahier_shop_address_${shopManager.shopId}`) || '' : '')}
                  userEmail={mappedUser?.email}
                  userRole={effectiveRole}
                  userShops={shopManager.userShops}
                  onSaveProfile={shopManager.handleUpdateShopProfile}
                  onResetData={() => {
                    journalData.reloadData()
                  }}
                  onUpdateShopActivity={(sId, act) => {
                    shopManager.setUserShops(shopManager.userShops.map(s => s.id === sId ? { ...s, activity: act } : s))
                  }}
                  employees={employees}
                  onInviteEmployee={handleInviteEmployee}
                  onRemoveEmployee={handleRemoveEmployee}
                  onExportBackup={() => exportFullBackupJSON(
                    shopManager.shopId,
                    shopManager.shopName,
                    journalData.allSales
                  )}
                />

              </div>
            )}
            {activeTab === 'shopping' && (
              <div className="flex-1 min-h-0 overflow-y-auto">
                <ShoppingListManager
                  shopId={shopManager.shopId}
                  onConvertToStockPurchase={async (text: string) => {
                    saleCreation.setInput(text)
                    setSelectedPen('green')
                    setActiveTab('cahier')
                    setPostItMessage('Bon de commande transféré dans le cahier (Stylo Vert Stock) !')
                  }}
                />
              </div>
            )}
            {activeTab === 'demandes' && (
              <div className="flex-1 min-h-0 overflow-y-auto">
                <RequestedProductsManager shopId={shopManager.shopId} sales={journalData.allSales} />
              </div>
            )}
            {activeTab === 'particulier' && (
              <div className="flex-1 min-h-0 overflow-y-auto">
                <ParticulierDashboard sales={journalData.sales} allSales={journalData.allSales} shopId={shopManager.shopId} />
              </div>
            )}
          </div>

        </div>
      </div>

      {/* ── Modales ── */}
      <NotebookModals
        showAssistantModal={showAssistantModal}
        onCloseAssistantModal={() => setShowAssistantModal(false)}
        showCashClosingModal={showCashClosing}
        onCloseCashClosingModal={() => setShowCashClosing(false)}
        showBarcodeScannerModal={showBarcodeScannerModal}
        onCloseBarcodeScannerModal={() => setShowBarcodeScannerModal(false)}
        onBarcodeDetected={handleBarcodeDetected}
        onAssociateBarcode={handleAssociateBarcode}
        onSaveNewProduct={handleSaveNewProduct}
        showSyscohadaModal={showSyscohadaModal}
        onCloseSyscohadaModal={() => setShowSyscohadaModal(false)}
        showReceiptModal={showReceiptModal}
        onCloseReceiptModal={() => setShowReceiptModal(false)}
        sales={journalData.allSales}
        products={getOfflineProducts(shopManager.shopId)}
        currentShopName={shopManager.currentShop?.name || 'Cahier Numérique'}
        receiptSale={receiptSale}
        shopId={shopManager.shopId}
      />

      <NewShopModal
        isOpen={shopManager.showNewShopModal}
        onClose={() => shopManager.setShowNewShopModal(false)}
        newShopName={shopManager.newShopName}
        onNameChange={shopManager.setNewShopName}
        newShopActivity={shopManager.newShopActivity}
        onActivityChange={shopManager.setNewShopActivity}
        onCreate={shopManager.handleCreateShop}
      />

      <CashAdjustmentModal
        isOpen={showCashAdjustment}
        onClose={() => setShowCashAdjustment(false)}
        currentCash={journalData.tiroirCaisse}
        onSaveAdjustment={(data) => {
          const shopId = shopManager.shopId
          if (!shopId) return

          let isOut = false
          let amount = 0
          let notes = ''

          if (data.type === 'flow') {
            isOut = data.direction === 'out'
            amount = Math.round(data.amount || 0)
            notes = data.notes?.trim() || (isOut ? 'Retrait de caisse' : 'Apport fond de caisse')
          } else {
            const diff = Math.round((data.physicalAmount || 0) - journalData.tiroirCaisse)
            if (diff === 0) return
            isOut = diff < 0
            amount = Math.abs(diff)
            notes = `${data.notes?.trim() || 'Comptage physique'} (Écart: ${diff > 0 ? '+' : ''}${diff} F)`
          }

          if (amount <= 0) return

          const now = new Date()
          const penColor = isOut ? 'red' : 'blue'
          const clientLabel = isOut ? 'Retrait de caisse' : 'Apport fond de caisse'
          const adjSale: OfflineSale = {
            id: generateOfflineId(),
            shop_id: shopId,
            date: getTodayDateString(),
            time: now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
            client: clientLabel,
            articles: [{ name: notes, quantity: 1, unit_price: amount, category: 'Ajustement Caisse' }],
            total: amount,
            paid: amount,
            debt: 0,
            status: 'paid',
            type: 'cash_adjustment',
            pen_color: penColor,
            notes,
            category: 'Ajustement Caisse',
            created_at: now.toISOString(),
            is_synced: false,
          }

          saveOfflineSale(shopId, adjSale)
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('cahier_sales_updated'))
            broadcastInstantSync(shopId, 'sales', adjSale)
          }
          journalData.reloadData()

          fetch('/api/sales', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-shop-id': shopId },
            body: JSON.stringify({
              id: adjSale.id,
              created_at: adjSale.created_at,
              date: adjSale.date,
              time: adjSale.time,
              text: notes,
              type: 'cash_adjustment',
              penColor,
              pen_color: penColor,
              shop_id: shopId,
              overrideData: {
                id: adjSale.id,
                date: adjSale.date,
                time: adjSale.time,
                client: clientLabel,
                client_name: clientLabel,
                articles: adjSale.articles,
                total: amount,
                total_amount: amount,
                paid: amount,
                paid_amount: amount,
                debt: 0,
                debt_amount: 0,
                status: 'paid',
                type: 'cash_adjustment',
                notes,
                category: 'Ajustement Caisse',
                created_at: adjSale.created_at,
              },
            }),
          })
            .then((res) => {
              if (res.ok) markAsSynced(shopId, adjSale.id)
            })
            .catch(() => {})
        }}
      />

      {/* ── Pipeline Interception Modals ── */}

      <StockConfirmationModal
        isOpen={!!stockConfirmationData}
        product={stockConfirmationData?.product || { name: '', unit: 'pièce', unit_cost: 0, unit_price: 0 }}
        quantity={stockConfirmationData?.quantity || 1}
        packaging={stockConfirmationData?.packaging || 'unité'}
        multiplier={stockConfirmationData?.multiplier || 1}
        unit={stockConfirmationData?.unit || 'pièce'}
        onConfirm={async () => {
          if (!stockConfirmationData) return
          const { product, quantity, packaging, multiplier, unit } = stockConfirmationData
          const lotPrice = product.unit_cost * multiplier
          const salePrice = product.unit_price
          const isUnit = packaging === 'unité' || !packaging
          const text = isUnit
            ? `stock de ${quantity} ${product.name} à ${lotPrice} prix de vente à l'unité ${salePrice}`
            : `stock de ${quantity} ${packaging} de ${product.name} de ${multiplier} ${unit} à ${lotPrice} prix de vente à l'unité ${salePrice}`
          await saleCreation.submitText(text, 'green')
          setStockConfirmationData(null)
        }}
        onModify={() => {
          if (!stockConfirmationData) return
          setWizardPrefill({
            productName: stockConfirmationData.product.name,
            quantity: stockConfirmationData.quantity,
            packaging: stockConfirmationData.packaging,
            multiplier: String(stockConfirmationData.multiplier),
            unit: stockConfirmationData.unit,
          })
          setStockConfirmationData(null)
          setShowStockWizard(true)
        }}
        onCancel={() => setStockConfirmationData(null)}
      />

      <PriceChangeDialog
        isOpen={!!priceChangeData}
        productName={priceChangeData?.product?.name || ''}
        oldLotPrice={priceChangeData?.oldLotPrice || 0}
        newLotPrice={priceChangeData?.newLotPrice || 0}
        packaging={priceChangeData?.product?.packaging_name || 'unité'}
        onAcceptNewPrice={async () => {
          if (!priceChangeData) return
          // Enregistrer avec le nouveau prix
          await saleCreation.submitText(
            priceChangeData.rawText,
            priceChangeData.penColor
          )
          // Mettre à jour le catalogue offline avec le nouveau prix
          const product = priceChangeData.product
          const newUnitCost = Math.round(priceChangeData.newLotPrice / (product.multiplier || 1))
          saveOfflineProduct(shopManager.shopId, { ...product, unit_cost: newUnitCost })
          // Si en ligne : synchro API
          if (isOnline) {
            fetch('/api/stock', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json', 'x-shop-id': shopManager.shopId },
              body: JSON.stringify({ id: product.id, unit_cost: newUnitCost }),
            }).catch(console.error)
          }
          setPriceChangeData(null)
        }}
        onKeepOldPrice={async () => {
          if (!priceChangeData) return
          // Enregistre avec le texte original mais remet l'ancien prix en catalogue
          const product = priceChangeData.product
          const isUnit = !product.packaging_name || product.packaging_name === 'unité'
          const safeText = isUnit
            ? `stock de 1 ${product.name} à ${priceChangeData.oldLotPrice}`
            : `stock de 1 ${product.packaging_name} de ${product.name} à ${priceChangeData.oldLotPrice}`
          await saleCreation.submitText(
            safeText,
            priceChangeData.penColor
          )
          setPriceChangeData(null)
        }}
        onCancel={() => setPriceChangeData(null)}
      />

      <StockWizardModal
        isOpen={showStockWizard}
        shopActivity={shopManager.shopActivity}
        prefillName={wizardPrefill?.productName || ''}
        onClose={() => { setShowStockWizard(false); setWizardPrefill(null) }}
        onComplete={async (product) => {
          const qty = wizardPrefill?.quantity || 1
          const isUnit = product.packaging === 'unité'
          const mult = product.multiplier || 1
          const unitCost = isUnit ? product.purchasePrice : Math.round(product.purchasePrice / mult)

          // 1. Enregistrer le nouveau produit directement dans le catalogue stock
          const newProductItem = {
            id: `stk_${Date.now()}`,
            shop_id: shopManager.shopId,
            name: product.name,
            category: product.category || 'Général',
            unit: product.unit || 'unité',
            alert_threshold: product.alertThreshold || 5,
            initial_stock: 0,
            unit_cost: unitCost,
            unit_price: product.salePrice,
            multiplier: mult,
            packaging_name: product.packaging || 'unité',
            created_at: new Date().toISOString(),
          }
          saveOfflineProduct(shopManager.shopId, newProductItem as any)
          fetch('/api/stock', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-shop-id': shopManager.shopId },
            body: JSON.stringify(newProductItem),
          }).catch(() => {})

          // 2. Enregistrer l'opération d'approvisionnement dans le cahier
          const text = isUnit
            ? `stock de ${qty} ${product.name} à ${product.purchasePrice} prix de vente à l'unité ${product.salePrice}`
            : `stock de ${qty} ${product.packaging} de ${product.name} de ${product.multiplier} ${product.unit} à ${product.purchasePrice} prix de vente à l'unité ${product.salePrice}`
          await saleCreation.submitText(text, 'green')
          setShowStockWizard(false)
          setWizardPrefill(null)
        }}
      />
      <EditSaleModal
        isOpen={!!editingSale}
        sale={editingSale}
        onClose={() => setEditingSale(null)}
        onSave={async (saleId, articles, clientName) => {
          await journalData.updateSale(saleId, articles, clientName)
        }}
        onDelete={async (saleId) => {
          await journalData.crossOutSale(saleId)
        }}
      />
      <TactileMenuModal
        isOpen={showTactileMenuModal}
        onClose={() => setShowTactileMenuModal(false)}
        items={tactileMenu.menuItems}
        isLoading={tactileMenu.isLoadingMenu}
        shopActivity={shopManager.shopActivity}
        onTapItem={tactileMenu.handleTapItem}
        onDeleteItem={tactileMenu.handleDeleteItem}
        onAddItem={tactileMenu.handleAddItem}
      />
      <ReceiptShareModal
        isOpen={showShareReceiptModal}
        shopPhone={(mappedUser as any)?.user_metadata?.phone || (mappedUser as any)?.phone || (typeof window !== 'undefined' ? localStorage.getItem(`cahier_shop_phone_${shopManager.shopId}`) || '' : '')}
        shopAddress={(mappedUser as any)?.user_metadata?.address || (mappedUser as any)?.address || (typeof window !== 'undefined' ? localStorage.getItem(`cahier_shop_address_${shopManager.shopId}`) || '' : '')}
        onClose={() => { setShowShareReceiptModal(false); setShareReceiptSale(null) }}
        sale={shareReceiptSale}
        shopName={shopManager.userShops?.find(s => s.id === shopManager.shopId)?.name || 'Ma Boutique'}
      />
      <TactileSaleSheet
        isOpen={Boolean(tactileSheetProduct)}
        product={tactileSheetProduct}
        initialQty={activeQty}
        onClose={() => setTactileSheetProduct(null)}
        onConfirmSale={async (text) => {
          await processInput(text)
        }}
      />
    </div>
  )
}
