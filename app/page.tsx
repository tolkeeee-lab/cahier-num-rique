'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Play,
  Plus,
} from 'lucide-react'

const PEN_HIGHLIGHTS = [
  { label: 'Vente cash', cls: 'stabilo-sky' },
  { label: 'Dépense', cls: 'stabilo-pink' },
  { label: 'Stock cash', cls: 'stabilo-mint' },
  { label: 'Stock crédit', cls: 'stabilo-violet' },
  { label: 'Crédit client', cls: 'stabilo-yellow' },
] as const

export default function LandingPage() {
  const [authError, setAuthError] = useState<string | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const err = params.get('auth_error')
    if (err) setAuthError(decodeURIComponent(err))
  }, [])

  return (
    <div className="min-h-screen paper-grid text-stone-900 font-sans antialiased overflow-x-hidden relative">
      {/* Ligne de marge rouge pointillée continue, comme sur le cahier Kraft */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-y-0 left-3 sm:left-8 lg:left-12 border-l-[1.5px] border-dashed border-rose-700/55 z-10"
      />

      {/* Bandeau d'erreur d'invitation — visible si ?auth_error= est présent dans l'URL */}
      {authError && (
        <div className="relative z-20 bg-rose-50 border-b border-rose-300 px-6 py-4 pl-10 sm:pl-16">
          <div className="max-w-5xl mx-auto flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-700 flex-shrink-0 mt-0.5" strokeWidth={1.75} />
            <div>
              <p className="text-sm font-semibold text-rose-900">
                Lien d&apos;invitation invalide ou expiré
              </p>
              <p className="text-xs text-rose-800/90 mt-1 leading-relaxed">
                {authError.includes('expired') || authError.includes('invalid')
                  ? "Ce lien d'invitation a expiré ou est invalide. Demandez à votre gérant de vous en renvoyer un nouveau depuis les réglages de la boutique."
                  : `Détail : ${authError}. Contactez votre gérant pour un nouveau lien.`}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Navigation éditoriale Kraft */}
      <header className="relative z-20 border-b border-[#221d17]/20 bg-[#dcd0b5]/90 backdrop-blur-xs">
        <nav className="max-w-6xl mx-auto pl-7 pr-4 sm:pl-14 sm:pr-6 py-3.5 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-md bg-[#064e3b] text-[#fde047] flex items-center justify-center border border-stone-900/20">
              <BookOpen className="w-4 h-4" strokeWidth={1.75} />
            </span>
            <span className="font-editorial text-lg font-semibold text-stone-950 tracking-tight">
              Cahier Numérique
            </span>
          </Link>

          <div className="flex items-center gap-2.5 sm:gap-4">
            <Link
              href="/presentation"
              className="text-xs font-mono font-medium text-stone-700 hover:text-stone-950 transition-colors flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-stone-900/15 bg-white/80 hover:bg-white"
            >
              <Play className="w-3 h-3 text-[#064e3b]" strokeWidth={2} />
              <span>Démo</span>
            </Link>
            <Link
              href="/journal"
              className="px-3.5 py-1.5 bg-[#161b2e] hover:bg-[#064e3b] text-white text-xs font-mono font-semibold rounded-md transition-colors active:scale-[0.97] flex items-center gap-1.5"
            >
              <span>Ouvrir mon cahier</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </Link>
          </div>
        </nav>
      </header>

      {/* Hero Éditorial — façon Jadual sur feuille quadrillée */}
      <section className="relative z-20 max-w-6xl mx-auto pl-7 pr-4 sm:pl-14 sm:pr-6 pt-10 pb-12 sm:pt-14 sm:pb-16">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-stone-900/15">
          <div className="space-y-4 max-w-2xl">
            <div className="flex flex-wrap items-center gap-1.5">
              {PEN_HIGHLIGHTS.map((pen) => (
                <span
                  key={pen.label}
                  className={`px-2 py-0.5 rounded-[4px] text-[10px] font-mono font-semibold border border-stone-900/15 ${pen.cls}`}
                >
                  {pen.label}
                </span>
              ))}
            </div>

            <h1 className="font-editorial text-4xl sm:text-5xl md:text-[56px] font-normal leading-[1.04] text-stone-950">
              Toute votre boutique, sur une seule feuille.
            </h1>

            <p className="text-stone-700 text-sm sm:text-base leading-relaxed max-w-xl">
              Écrivez vos ventes, vos stocks et vos crédits comme dans un vrai cahier physique. Le cahier calcule vos totaux, protège votre tiroir-caisse et fonctionne sans connexion internet.
            </p>
          </div>

          {/* Bandeau Stabilo jaune d'action rapide (façon Jadual) */}
          <div className="flex flex-col items-stretch sm:items-end gap-3 flex-shrink-0">
            <Link
              href="/journal"
              className="group flex items-center justify-between gap-4 px-4 py-3 rounded-lg stabilo-yellow border-[1.5px] border-stone-950 shadow-[2px_2px_0_#18181b] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0_#18181b] transition-all"
            >
              <div className="flex items-center gap-2.5">
                <span className="px-2 py-1 rounded-[4px] bg-[#161b2e] text-white font-mono text-[11px] font-bold">
                  FCFA
                </span>
                <div className="text-left">
                  <div className="text-xs font-bold text-stone-950 leading-tight">
                    Prêt au comptoir en 10 s
                  </div>
                  <div className="text-[11px] font-mono text-stone-800">
                    Hors-ligne · PC &amp; Mobile
                  </div>
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-stone-950 flex items-center gap-1">
                <span>Ouvrir</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" strokeWidth={2} />
              </span>
            </Link>
          </div>
        </div>

        {/* 3 Feuilles Mobiles côte à côte (façon présentation Jadual) */}
        <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Feuille 1 : Mon Cahier */}
          <div className="flex flex-col space-y-3">
            <div className="rounded-2xl border-[1.5px] border-stone-900/25 paper-grid overflow-hidden shadow-[0_14px_30px_-14px_rgba(24,24,27,0.22)] relative">
              <div className="absolute inset-y-0 left-3.5 w-[1px] bg-rose-400/50 pointer-events-none" />
              <div className="p-4 pl-6 space-y-3">
                <div className="flex items-baseline justify-between border-b border-stone-900/15 pb-2">
                  <div>
                    <div className="text-[10px] font-mono text-stone-500">MAFRO · Aujourd&apos;hui</div>
                    <div className="font-editorial text-3xl text-stone-950 tabular-nums leading-none mt-0.5">
                      33 500 F
                    </div>
                  </div>
                  <span className="px-1.5 py-0.5 rounded-[4px] stabilo-mint font-mono text-[10px] font-semibold border border-stone-900/15">
                    Tiroir cash
                  </span>
                </div>

                {/* Écritures en bandeaux Stabilo bordés d'encre noire (façon Jadual Kraft) */}
                <div className="space-y-1.5 text-xs">
                  <div className="p-2 rounded-md stabilo-sky border-[1.5px] border-[#221d17] flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded-[3px] bg-[#1f1a15] text-[#8ec5f8] font-mono text-[9px] font-bold">
                        VENTE
                      </span>
                      <span className="font-semibold text-[#1f1a15] truncate">3 sacs riz 12 000</span>
                    </div>
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-[3px] bg-[#1f1a15] text-white tabular-nums">+36 000</span>
                  </div>

                  <div className="p-2 rounded-md stabilo-peach border-[1.5px] border-[#221d17] flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded-[3px] bg-[#1f1a15] text-[#f9b17a] font-mono text-[9px] font-bold">
                        CARTON
                      </span>
                      <span className="font-semibold text-[#1f1a15] truncate">1 ctn Likeur (50 pcs)</span>
                    </div>
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-[3px] bg-[#1f1a15] text-white tabular-nums">+4 500</span>
                  </div>

                  <div className="p-2 rounded-md stabilo-pink border-[1.5px] border-[#221d17] flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded-[3px] bg-[#1f1a15] text-[#f6a6c1] font-mono text-[9px] font-bold">
                        DÉPENSE
                      </span>
                      <span className="font-semibold text-[#1f1a15] truncate">Sachets boutique</span>
                    </div>
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-[3px] bg-[#1f1a15] text-white tabular-nums">-2 500</span>
                  </div>

                  <div className="p-2 rounded-md stabilo-mint border-[1.5px] border-[#221d17] flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded-[3px] bg-[#1f1a15] text-[#92e6c0] font-mono text-[9px] font-bold">
                        STOCK
                      </span>
                      <span className="font-semibold text-[#1f1a15] truncate">Réassort Savon BF</span>
                    </div>
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-[3px] bg-[#1f1a15] text-white tabular-nums">-8 000</span>
                  </div>
                </div>

                {/* Mini barre basse façon Jadual */}
                <div className="pt-2 border-t border-stone-900/15 flex items-center justify-between text-[9px] font-mono text-stone-600">
                  <span className="px-2 py-0.5 rounded-[4px] stabilo-yellow font-bold">Cahier</span>
                  <span>Stock</span>
                  <span>Dettes</span>
                  <span>Bilan</span>
                  <span className="w-5 h-5 rounded-full bg-[#161b2e] text-white flex items-center justify-center">
                    <Plus className="w-3 h-3" />
                  </span>
                </div>
              </div>
            </div>
            <div className="px-1">
              <h2 className="font-editorial text-xl text-stone-950">1. Aujourd&apos;hui</h2>
              <p className="text-xs text-stone-600 leading-relaxed">
                Un stylo par type d&apos;opération. Zéro calculette, tiroir-caisse toujours juste.
              </p>
            </div>
          </div>

          {/* Feuille 2 : Stock & Paliers */}
          <div className="flex flex-col space-y-3">
            <div className="rounded-2xl border-[1.5px] border-stone-900/25 paper-grid overflow-hidden shadow-[0_14px_30px_-14px_rgba(24,24,27,0.22)] relative">
              <div className="absolute inset-y-0 left-3.5 w-[1px] bg-rose-400/50 pointer-events-none" />
              <div className="p-4 pl-6 space-y-3">
                <div className="flex items-center justify-between border-b border-stone-900/15 pb-2">
                  <span className="font-editorial text-2xl text-stone-950">Paliers</span>
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded-[4px] bg-white border border-stone-900/15 text-stone-700">
                    Likeur · 41 pcs
                  </span>
                </div>

                {/* Puces de conditionnement carrées nettes */}
                <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
                  <div className="p-2 rounded-[5px] bg-white border border-stone-900/20 flex items-center justify-between">
                    <span className="text-stone-600">1 pièce</span>
                    <span className="font-bold text-stone-950">100 F</span>
                  </div>
                  <div className="p-2 rounded-[5px] stabilo-yellow border border-stone-900/20 flex items-center justify-between">
                    <span className="font-semibold">Lot de 3</span>
                    <span className="font-bold">50 F</span>
                  </div>
                  <div className="p-2 rounded-[5px] bg-white border border-stone-900/20 flex items-center justify-between">
                    <span className="text-stone-600">1/2 ctn</span>
                    <span className="font-bold text-stone-950">2 250 F</span>
                  </div>
                  <div className="p-2 rounded-[5px] bg-[#161b2e] text-white border border-[#161b2e] flex items-center justify-between">
                    <span className="text-stone-300">Carton</span>
                    <span className="font-bold text-amber-300">4 500 F</span>
                  </div>
                </div>

                {/* Règle des lots sans division */}
                <div className="p-2.5 rounded-[5px] bg-white/90 border border-stone-900/15 space-y-1 font-mono text-[10px]">
                  <div className="flex justify-between text-stone-600">
                    <span>Coût d&apos;achat carton</span>
                    <span className="font-semibold text-stone-900">4 000 F</span>
                  </div>
                  <div className="flex justify-between text-emerald-800 font-semibold">
                    <span>Bénéfice / carton</span>
                    <span>+1 000 F (20 %)</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-stone-900/15 flex items-center justify-between text-[9px] font-mono text-stone-600">
                  <span>Cahier</span>
                  <span className="px-2 py-0.5 rounded-[4px] stabilo-mint font-bold">Stock</span>
                  <span>Dettes</span>
                  <span>Bilan</span>
                </div>
              </div>
            </div>
            <div className="px-1">
              <h2 className="font-editorial text-xl text-stone-950">2. Stock &amp; Paliers</h2>
              <p className="text-xs text-stone-600 leading-relaxed">
                Détail, lots (ex : 1 à 25 F, 3 à 50 F), quarts, demis et cartons — vos vrais prix, zéro arrondi caché.
              </p>
            </div>
          </div>

          {/* Feuille 3 : Dettes & Bilan */}
          <div className="flex flex-col space-y-3">
            <div className="rounded-2xl border-[1.5px] border-stone-900/25 paper-grid overflow-hidden shadow-[0_14px_30px_-14px_rgba(24,24,27,0.22)] relative">
              <div className="absolute inset-y-0 left-3.5 w-[1px] bg-rose-400/50 pointer-events-none" />
              <div className="p-4 pl-6 space-y-3">
                <div className="flex items-center justify-between border-b border-stone-900/15 pb-2">
                  <span className="font-editorial text-2xl text-stone-950">Dettes</span>
                  <span className="font-mono text-[10px] text-stone-500">Suivi FIFO</span>
                </div>

                {/* 3 colonnes chiffres éditoriaux façon Jadual */}
                <div className="grid grid-cols-3 border-b border-stone-900/15 pb-2.5 divide-x divide-stone-900/15 text-center">
                  <div className="pr-1">
                    <div className="text-[9px] font-mono text-stone-500">CLIENTS</div>
                    <div className="font-editorial text-xl text-rose-800 tabular-nums">12 500</div>
                  </div>
                  <div className="px-1">
                    <div className="text-[9px] font-mono text-stone-500">GROSSISTES</div>
                    <div className="font-editorial text-xl text-violet-900 tabular-nums">3 000</div>
                  </div>
                  <div className="pl-1">
                    <div className="text-[9px] font-mono text-stone-500">ENCAISSÉ</div>
                    <div className="font-editorial text-xl text-emerald-800 tabular-nums">18 000</div>
                  </div>
                </div>

                {/* Fiches dettes surlignées */}
                <div className="space-y-2 text-[11px]">
                  <div className="flex items-center justify-between pb-1.5 border-b border-stone-900/10">
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded-[3px] stabilo-violet font-mono text-[9px] font-bold">
                        FOURN.
                      </span>
                      <span className="font-semibold text-stone-900">Dadjè</span>
                    </div>
                    <span className="font-mono font-semibold text-violet-950 tabular-nums">3 000 F</span>
                  </div>
                  <div className="flex items-center justify-between pb-1.5 border-b border-stone-900/10">
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded-[3px] stabilo-pink font-mono text-[9px] font-bold">
                        CLIENT
                      </span>
                      <span className="font-semibold text-stone-900">Mamadou</span>
                    </div>
                    <span className="font-mono font-semibold text-rose-900 tabular-nums">12 500 F</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded-[3px] stabilo-mint font-mono text-[9px] font-bold">
                        SOLDÉ
                      </span>
                      <span className="text-stone-500 line-through">Awa Diallo</span>
                    </div>
                    <span className="font-mono text-emerald-800 tabular-nums">0 F</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-stone-900/15 flex items-center justify-between text-[9px] font-mono text-stone-600">
                  <span>Cahier</span>
                  <span>Stock</span>
                  <span className="px-2 py-0.5 rounded-[4px] stabilo-pink font-bold">Dettes</span>
                  <span>Bilan</span>
                </div>
              </div>
            </div>
            <div className="px-1">
              <h2 className="font-editorial text-xl text-stone-950">3. Dettes &amp; Relances</h2>
              <p className="text-xs text-stone-600 leading-relaxed">
                Chaque acompte met à jour le solde immédiatement. Relance client et relevé de compte en 1 clic sur WhatsApp.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Bandeau 3 garanties sur traits fins (zéro soupe de cartes) */}
      <section className="relative z-20 border-y border-[#221d17]/20 bg-[#dcd0b5]/85">
        <div className="max-w-6xl mx-auto pl-7 pr-4 sm:pl-14 sm:pr-6 grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-stone-900/15">
          <div className="py-8 md:pr-6 space-y-2">
            <span className="inline-block px-2 py-0.5 rounded-[4px] stabilo-sky font-mono text-[10px] font-bold">
              01 · HORS-LIGNE
            </span>
            <h3 className="font-editorial text-2xl text-stone-950">
              Continue sans internet
            </h3>
            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
              Vos ventes et mouvements de stock s&apos;enregistrent localement sur le téléphone et se synchronisent dès que le réseau revient.
            </p>
          </div>

          <div className="py-8 md:px-6 space-y-2">
            <span className="inline-block px-2 py-0.5 rounded-[4px] stabilo-mint font-mono text-[10px] font-bold">
              02 · CAISSE PROTÉGÉE
            </span>
            <h3 className="font-editorial text-2xl text-stone-950">
              Aucun franc perdu
            </h3>
            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
              Clôture de caisse Z avec billetage, séparation des rôles patron / caissier et bénéfice net calculé sur vos vrais prix d&apos;achat.
            </p>
          </div>

          <div className="py-8 md:pl-6 space-y-2">
            <span className="inline-block px-2 py-0.5 rounded-[4px] stabilo-yellow font-mono text-[10px] font-bold">
              03 · MULTI-APPAREILS
            </span>
            <h3 className="font-editorial text-2xl text-stone-950">
              PC et téléphone en temps réel
            </h3>
            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
              Ouvrez votre boutique sur téléphone au comptoir et suivez la caisse en direct sur ordinateur, avec mises à jour automatiques.
            </p>
          </div>
        </div>
      </section>

      {/* CTA Final */}
      <section className="relative z-20 max-w-4xl mx-auto pl-7 pr-4 sm:pl-14 sm:pr-6 py-16 text-center space-y-5">
        <h2 className="font-editorial text-3xl sm:text-4xl text-stone-950">
          Ouvrez votre cahier maintenant.
        </h2>
        <p className="text-stone-600 text-sm max-w-md mx-auto leading-relaxed">
          Aucune installation lourde. Ajoutez l&apos;icône sur votre écran d&apos;accueil et commencez à noter vos ventes dès aujourd&apos;hui.
        </p>
        <div className="pt-1 flex items-center justify-center gap-3 flex-wrap">
          <Link
            href="/journal"
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#161b2e] hover:bg-[#064e3b] text-white font-mono text-xs sm:text-sm font-semibold rounded-md transition-colors active:scale-[0.97]"
          >
            <span>Ouvrir mon cahier de caisse</span>
            <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
          </Link>
          <Link
            href="/presentation"
            className="inline-flex items-center gap-2 px-5 py-3 bg-white hover:bg-stone-50 text-stone-900 border border-stone-900/20 font-mono text-xs sm:text-sm font-medium rounded-md transition-colors active:scale-[0.97]"
          >
            <Play className="w-3.5 h-3.5 text-[#064e3b]" strokeWidth={2} />
            <span>Voir la démo</span>
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-20 border-t border-[#221d17]/20 bg-[#dcd0b5]/80 py-6 pl-7 pr-4 sm:pl-14 sm:pr-6 text-center text-xs font-mono text-[#221d17]/75">
        © {new Date().getFullYear()} Cahier Numérique · Conçu pour les commerçants d&apos;Afrique de l&apos;Ouest
      </footer>
    </div>
  )
}
