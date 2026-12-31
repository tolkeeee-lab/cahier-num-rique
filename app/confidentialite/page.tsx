import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft, BookOpen, ShieldCheck, Lock, Database, Trash2, Mail } from 'lucide-react'

export const metadata: Metadata = {
  title: 'Politique de confidentialité — Cahier Numérique',
  description: 'Protection des données personnelles, conformité APDP (Code du Numérique du Bénin) et RGPD pour Cahier Numérique.',
}

export default function ConfidentialitePage() {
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
            <Link href="/mentions-legales" className="text-stone-600 hover:text-stone-950 font-medium transition-colors">
              Mentions légales
            </Link>
            <Link href="/cgu" className="text-stone-600 hover:text-stone-950 font-medium transition-colors">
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
            Politique de confidentialité
          </h1>
          <p className="text-xs font-mono text-stone-500">
            Conforme au Code du Numérique du Bénin (APDP) et aux principes du RGPD · Mise à jour : décembre 2026
          </p>
        </div>

        <div className="bg-[#faf5e8] border border-[#e2d6be] rounded-2xl p-6 sm:p-8 space-y-8 text-sm text-stone-700 leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
              <span>1. Données collectées (principe de minimisation)</span>
            </h2>
            <p>
              <strong>Cahier Numérique</strong> collecte uniquement les données strictement nécessaires au fonctionnement de votre cahier de caisse et à la synchronisation sécurisée entre vos appareils :
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Compte utilisateur :</strong> adresse e-mail, nom complet, rôle (propriétaire ou employé) et mot de passe chiffré (jamais stocké en clair).</li>
              <li><strong>Données commerciales de votre boutique :</strong> nom du commerce, articles en stock, ventes, dépenses, dettes clients/fournisseurs et clôtures de caisse.</li>
              <li><strong>Journaux techniques d&apos;erreurs :</strong> uniquement en cas d&apos;incident technique (code erreur, page concernée) pour corriger rapidement les bugs. Aucun mot de passe ni donnée bancaire n&apos;est journalisé.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950 flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
              <span>2. Stockage, sous-traitants et zéro revente</span>
            </h2>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Vos données vous appartiennent à 100 % :</strong> nous ne vendons, ne louons et ne partageons jamais vos données commerciales ou clients à des tiers ou régies publicitaires.</li>
              <li><strong>Hébergement sécurisé :</strong> interface hébergée sur <strong>Vercel</strong>, base de données et authentification hébergées sur <strong>Supabase</strong> (région Europe <span className="font-mono text-xs">eu-west-1</span>), avec chiffrement HTTPS/TLS en transit.</li>
              <li><strong>Mode hors-ligne :</strong> une copie locale chiffrée par votre navigateur (IndexedDB / localStorage) permet de travailler sans connexion Internet.</li>
              <li><strong>Cookies :</strong> aucun cookie publicitaire ou traceur marketing tiers n&apos;est utilisé dans l&apos;application.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950 flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
              <span>3. Sécurité &amp; isolation des boutiques</span>
            </h2>
            <p>
              Chaque boutique est hermétiquement isolée au niveau de la base de données via <strong>Row Level Security (RLS)</strong>. Un employé ne peut accéder qu&apos;aux opérations autorisées de sa boutique assignée (jamais aux marges, prix d&apos;achat ni bilans comptables du propriétaire). Les reçus partagés par lien utilisent un jeton aléatoire unique n&apos;exposant aucune autre donnée de votre compte.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950 flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
              <span>4. Vos droits (accès, export, suppression)</span>
            </h2>
            <p>
              Conformément au Code du Numérique (APDP) et au RGPD, vous pouvez à tout moment :
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Exporter l&apos;intégralité de vos données</strong> (format JSON / CSV / PDF) directement depuis vos <em>Réglages</em> et votre <em>Bilan</em>.</li>
              <li><strong>Corriger ou supprimer</strong> vos données et demander la clôture définitive de votre compte (traitement sous 72 heures ouvrées).</li>
            </ul>
          </section>

          <section className="space-y-2 pt-2 border-t border-[#e2d6be]">
            <h2 className="text-base font-semibold text-stone-950 flex items-center gap-2">
              <Mail className="w-4 h-4 text-emerald-700" strokeWidth={1.75} />
              <span>5. Contact protection des données</span>
            </h2>
            <p>
              Pour toute question ou demande de suppression de compte, écrivez-nous à{' '}
              <span className="font-mono text-xs text-stone-950 font-semibold">tolkeeee@gmail.com</span>.
            </p>
          </section>
        </div>
      </main>
    </div>
  )
}
