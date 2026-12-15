import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft, BookOpen, ShieldCheck } from 'lucide-react'

export const metadata: Metadata = {
  title: 'Mentions légales — Cahier Numérique',
  description: 'Mentions légales, hébergement, propriété intellectuelle et protection des données de Cahier Numérique.',
}

export default function MentionsLegalesPage() {
  return (
    <div className="min-h-screen bg-[#f5efe0] text-stone-900 font-sans antialiased">
      <header className="border-b border-[#e2d6be] bg-[#faf5e8]/90 backdrop-blur-xs sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-5 py-3.5 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-lg bg-[#064e3b] text-[#faf5e8] flex items-center justify-center">
              <BookOpen className="w-4 h-4" strokeWidth={1.75} />
            </span>
            <span className="font-semibold text-sm tracking-[-0.01em] text-stone-900">
              Cahier Numérique
            </span>
          </Link>

          <div className="flex items-center gap-3 text-xs">
            <Link
              href="/cgu"
              className="text-stone-600 hover:text-stone-950 font-medium transition-colors"
            >
              CGU
            </Link>
            <Link
              href="/journal"
              className="px-3.5 py-1.5 bg-[#064e3b] hover:bg-[#075e47] text-white font-semibold rounded-lg transition-colors"
            >
              Mon cahier
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-5 py-10 sm:py-14 space-y-8">
        <div className="space-y-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 hover:text-emerald-950 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Retour à l&apos;accueil</span>
          </Link>

          <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.025em] text-stone-950">
            Mentions légales
          </h1>
          <p className="text-xs font-mono text-stone-500">
            Dernière mise à jour : décembre 2026
          </p>
        </div>

        <div className="bg-[#faf5e8] border border-[#e2d6be] rounded-2xl p-6 sm:p-8 space-y-8 text-sm text-stone-700 leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950">
              1. Éditeur de l&apos;application
            </h2>
            <p>
              L&apos;application web et PWA <strong>Cahier Numérique</strong> (accessible à l&apos;adresse{' '}
              <span className="font-mono text-xs text-stone-900">https://cahier-num-rique.vercel.app</span>) est éditée par :
            </p>
            <ul className="list-disc pl-5 space-y-1 text-stone-700">
              <li><strong>Nom / Raison sociale :</strong> Cahier Numérique (Éditeur indépendant — Afrique de l&apos;Ouest)</li>
              <li><strong>Responsable de publication :</strong> L&apos;équipe Cahier Numérique</li>
              <li><strong>Contact &amp; Support :</strong> <span className="font-mono text-xs text-stone-900">tolkeeee@gmail.com</span></li>
              <li><strong>Zone d&apos;activité :</strong> Espace UEMOA / OHADA (FCFA)</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950">
              2. Hébergement &amp; Infrastructure technique
            </h2>
            <p>
              L&apos;application et ses interfaces sont hébergées sur l&apos;infrastructure cloud sécurisée de :
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>Vercel Inc.</strong> — 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis (<span className="font-mono text-xs">vercel.com</span>).
              </li>
              <li>
                <strong>Base de données &amp; Authentification :</strong> <strong>Supabase Inc.</strong> (région Europe / <span className="font-mono text-xs">eu-west-1</span>), avec chiffrement des échanges en transit (HTTPS/TLS) et cloisonnement strict par boutique (Row Level Security).
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950">
              3. Propriété intellectuelle
            </h2>
            <p>
              L&apos;ensemble des éléments constituant l&apos;application Cahier Numérique (code source, interface, logo, graphismes, textes, structure et fonctionnalités) est protégé par les lois applicables relatives à la propriété intellectuelle. Toute reproduction, représentation, modification ou exploitation non autorisée est interdite.
            </p>
            <p>
              Les données commerciales saisies par chaque utilisateur (ventes, produits, prix, clients, dettes et bilans) restent la <strong>propriété exclusive</strong> du commerçant qui les a enregistrées.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950">
              4. Protection des données personnelles &amp; confidentialité
            </h2>
            <p>
              Cahier Numérique collecte uniquement les données strictement nécessaires au fonctionnement de votre boutique (adresse e-mail de connexion, nom de boutique, écritures de caisse, stock et suivi de dettes).
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Vos données ne sont <strong>jamais revendues</strong> à des tiers.</li>
              <li>Chaque boutique est isolée techniquement des autres comptes (architecture multi-tenant avec contrôle d&apos;accès par utilisateur et par boutique).</li>
              <li>En mode hors-ligne, une copie locale est conservée dans le navigateur de votre appareil (IndexedDB / localStorage) afin de vous permettre de travailler sans connexion internet.</li>
              <li>Vous pouvez exporter vos données (CSV, PDF, JSON) ou demander la suppression complète de votre compte à tout moment en écrivant à <span className="font-mono text-xs text-stone-900">tolkeeee@gmail.com</span>.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950">
              5. Avertissement comptable et fiscal
            </h2>
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs leading-relaxed flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-amber-800 flex-shrink-0 mt-0.5" strokeWidth={1.75} />
              <p>
                Cahier Numérique est un outil d&apos;aide à la gestion quotidienne de caisse, de stock et de suivi des créances. Les synthèses, marges et exports (y compris au format indicatif SYSCOHADA SMT) dépendent de l&apos;exactitude des montants saisis par l&apos;utilisateur et ne se substituent pas à un expert-comptable agréé ni aux obligations fiscales légales propres à chaque pays.
              </p>
            </div>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950">
              6. Cookies et stockage local
            </h2>
            <p>
              Cahier Numérique n&apos;utilise aucun cookie publicitaire ni traceur marketing tiers. Seuls des stockages techniques indispensables (session d&apos;authentification, cache hors-ligne PWA et préférences locales de la boutique) sont utilisés.
            </p>
          </section>
        </div>

        <footer className="pt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-500">
          <span>© {new Date().getFullYear()} Cahier Numérique</span>
          <div className="flex items-center gap-4">
            <Link href="/cgu" className="underline hover:text-stone-900">
              Conditions Générales d&apos;Utilisation (CGU)
            </Link>
            <Link href="/" className="hover:text-stone-900">
              Accueil
            </Link>
          </div>
        </footer>
      </main>
    </div>
  )
}
