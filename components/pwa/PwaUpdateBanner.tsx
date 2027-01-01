'use client'

import React, { useEffect, useState, useCallback, useRef } from 'react'
import { RefreshCw, X } from 'lucide-react'

const CLIENT_BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID || 'dev'

/**
 * PwaUpdateBanner.tsx
 *
 * Pipeline unifié de mise à jour PWA (iOS, Android, PC) :
 * - Détecte les nouvelles versions à la fois via le Service Worker ET via /api/version (buildId).
 * - Purge uniquement CacheStorage (HTML/JS obsolètes) sans jamais toucher IndexedDB ni localStorage.
 * - Élimine le besoin de désinstaller/réinstaller la PWA après chaque déploiement.
 */
export function PwaUpdateBanner() {
  const [updateAvailable, setUpdateAvailable] = useState(false)
  const [isUpdating, setIsUpdating] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const waitingWorkerRef = useRef<ServiceWorker | null>(null)
  const refreshingRef = useRef(false)

  const isUserActivelyTyping = () => {
    if (typeof document === 'undefined') return false
    const el = document.activeElement as HTMLElement | null
    if (!el) return false
    const tag = el.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable) {
      return true
    }
    return false
  }

  const applyUpdate = useCallback(async (targetBuildId?: string) => {
    if (refreshingRef.current) return
    setIsUpdating(true)

    try {
      if (targetBuildId && typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('pwa_auto_updated_build', targetBuildId)
      }
      // 1. Purger tous les caches HTTP/SW (les ventes/stock dans IndexedDB restent 100 % intacts)
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys()
        await Promise.all(keys.map((key) => caches.delete(key)))
      }

      // 2. Désenregistrer les anciens Service Workers (contourne le cache tenace de Chrome Desktop/Android)
      //    Le nouveau /sw.js?v=<buildId> se ré-enregistrera automatiquement dès le rechargement.
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations()
        await Promise.all(regs.map((r) => r.unregister().catch(() => {})))
      }
    } catch {
      // Continuer vers le rechargement propre
    }

    refreshingRef.current = true
    // Sur iOS/iPhone PWA, window.location.reload() peut servir le cache WebKit :
    // ajouter un paramètre de version court force un vrai rechargement réseau propre.
    try {
      const nextUrl = new URL(window.location.href)
      nextUrl.searchParams.set('_u', (targetBuildId || String(Date.now())).slice(0, 8))
      window.location.replace(nextUrl.toString())
    } catch {
      window.location.reload()
    }
  }, [])

  const checkServerVersion = useCallback(async () => {
    if (typeof window === 'undefined' || !navigator.onLine) return
    if (!CLIENT_BUILD_ID || CLIENT_BUILD_ID === 'dev') return
    try {
      const res = await fetch(`/api/version?t=${Date.now()}`, { cache: 'no-store' })
      if (!res.ok) return
      const data = await res.json()
      const remoteBuild = data?.buildId
      if (remoteBuild && remoteBuild !== 'dev' && remoteBuild !== CLIENT_BUILD_ID) {
        const alreadyTried =
          typeof sessionStorage !== 'undefined' &&
          sessionStorage.getItem('pwa_auto_updated_build') === remoteBuild

        // Mise à jour automatique silencieuse si l'utilisateur n'est pas en train de saisir
        if (!alreadyTried && !isUserActivelyTyping()) {
          await applyUpdate(remoteBuild)
          return
        }

        setUpdateAvailable(true)
        setDismissed(false)
        // Demander au navigateur de vérifier /sw.js en parallèle
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.getRegistration().then((reg) => reg?.update().catch(() => {}))
        }
      }
    } catch {
      // Silencieux en mode hors-ligne
    }
  }, [applyUpdate])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const hasSW = 'serviceWorker' in navigator
    // Ne recharger sur controllerchange QUE si un ancien SW contrôlait déjà la page (jamais lors de la 1re installation)
    const hadControllerAtMount = hasSW && Boolean(navigator.serviceWorker.controller)

    const handleControllerChange = () => {
      if (!hadControllerAtMount || refreshingRef.current) return
      refreshingRef.current = true
      window.location.reload()
    }

    if (hasSW) {
      navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange)
    }

    const checkServiceWorker = async () => {
      if (!hasSW) return
      try {
        const reg = await navigator.serviceWorker.getRegistration()
        if (!reg) return

        if (reg.waiting) {
          waitingWorkerRef.current = reg.waiting
          setUpdateAvailable(true)
          return
        }

        reg.addEventListener('updatefound', () => {
          const installingWorker = reg.installing
          if (!installingWorker) return

          installingWorker.addEventListener('statechange', () => {
            if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
              waitingWorkerRef.current = installingWorker
              setUpdateAvailable(true)
              setDismissed(false)
            }
          })
        })

        reg.update().catch(() => {})
      } catch {
        // Silencieux
      }
    }

    const runAllChecks = () => {
      checkServiceWorker()
      checkServerVersion()
    }

    runAllChecks()

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        runAllChecks()
      }
    }
    const handlePageShow = () => {
      runAllChecks()
    }
    const handleFocus = () => {
      runAllChecks()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pageshow', handlePageShow)
    window.addEventListener('focus', handleFocus)

    const handleOnline = () => {
      runAllChecks()
    }
    window.addEventListener('online', handleOnline)

    const updateInterval = setInterval(runAllChecks, 60 * 1000)

    return () => {
      if (hasSW) {
        navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange)
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pageshow', handlePageShow)
      window.removeEventListener('focus', handleFocus)
      window.removeEventListener('online', handleOnline)
      clearInterval(updateInterval)
    }
  }, [checkServerVersion])

  if (!updateAvailable || dismissed) {
    return null
  }

  return (
    <aside
      aria-label="Mise à jour de l'application disponible"
      role="status"
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md pointer-events-auto animate-in fade-in slide-in-from-bottom-5 duration-200"
      style={{
        transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
      }}
    >
      <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-[#faf5e8] border border-[#d8cbb0] text-stone-900 shadow-[0_12px_32px_-8px_rgba(28,25,23,0.22),inset_0_1px_0_rgba(255,255,255,0.85)]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-700/10 border border-emerald-700/20 flex items-center justify-center shrink-0 text-emerald-800">
            <RefreshCw className="w-4 h-4" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs font-semibold text-stone-900 tracking-tight leading-tight">
              Nouvelle version disponible
            </h2>
            <p className="text-[11px] text-stone-600 leading-snug truncate">
              Actualisez en un clic, vos données restent intactes.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => applyUpdate()}
            disabled={isUpdating}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:bg-emerald-900 text-white font-medium text-xs rounded-xl shadow-sm cursor-pointer transition-[background-color,transform] duration-150 active:scale-[0.97]"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isUpdating ? 'animate-spin' : ''}`}
              strokeWidth={1.75}
            />
            <span>{isUpdating ? 'Mise à jour...' : 'Actualiser'}</span>
          </button>

          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Fermer la notification de mise à jour"
            className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-200/60 transition-colors active:scale-[0.95] cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </aside>
  )
}
