import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft, BookOpen } from 'lucide-react'

export const metadata: Metadata = {
  title: "Conditions Générales d'Utilisation (CGU) — Cahier Numérique",
  description: "Conditions Générales d'Utilisation de l'application Cahier Numérique pour commerçants et boutiques.",
}

export default function CguPage() {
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
              href="/mentions-legales"
              className="text-stone-600 hover:text-stone-950 font-medium transition-colors"
            >
              Mentions légales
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
            Conditions Générales d&apos;Utilisation (CGU)
          </h1>
          <p className="text-xs font-mono text-stone-500">
            Dernière mise à jour : décembre 2026
          </p>
        </div>

        <div className="bg-[#faf5e8] border border-[#e2d6be] rounded-2xl p-6 sm:p-8 space-y-8 text-sm text-stone-700 leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950">
              Article 1 — Objet
            </h2>
            <p>
              Les présentes Conditions Générales d&apos;Utilisation (ci-après « CGU ») encadrent l&apos;accès et l&apos;utilisation de l&apos;application <strong>Cahier Numérique</strong>, un outil numérique de gestion de caisse, de suivi de stock, de gestion des crédits clients/fournisseurs et de bilan destiné aux commerçants, boutiquiers, restaurateurs, prestataires et gestionnaires de points de vente.
            </p>
            <p>
              Toute création de compte ou utilisation de l&apos;application vaut acceptation pleine et entière des présentes CGU.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950">
              Article 2 — Accès au service, comptes et rôles
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Compte Propriétaire (Patron) :</strong> l&apos;utilisateur principal crée sa boutique à l&apos;aide d&apos;une adresse e-mail valide et d&apos;un mot de passe personnel. Il dispose de l&apos;accès complet au tiroir-caisse, au stock, aux prix d&apos;achat, aux dettes grossistes, à la comptabilité et aux réglages.
              </li>
              <li>
                <strong>Comptes Collaborateurs (Caissier / Employé) :</strong> le propriétaire peut inviter des employés sur sa boutique avec des droits restreints (masquage des prix d&apos;achat, marges, dettes grossistes et réglages sensibles). Le propriétaire reste seul responsable des accès qu&apos;il accorde ou révoque.
              </li>
              <li>
                <strong>Confidentialité des identifiants :</strong> chaque utilisateur est responsable de la confidentialité de ses identifiants de connexion et de son appareil.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950">
              Article 3 — Fonctionnement hors-ligne et synchronisation
            </h2>
            <p>
              Cahier Numérique est conçu selon une architecture <strong>hors-ligne d&apos;abord (Offline-First)</strong>. Les opérations enregistrées sans connexion internet sont stockées localement sur votre appareil puis synchronisées automatiquement vers nos serveurs dès le retour du réseau.
            </p>
            <p>
              L&apos;utilisateur est invité à vérifier régulièrement que l&apos;indicateur affiche <strong>« En ligne »</strong> et qu&apos;aucune écriture n&apos;est en attente avant de vider les données de son navigateur ou de changer d&apos;appareil.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950">
              Article 4 — Exactitude des données et responsabilité
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                L&apos;utilisateur demeure seul responsable de la véracité des ventes, prix d&apos;achat, prix de vente, stocks, dépenses et règlements de dettes qu&apos;il saisit.
              </li>
              <li>
                Les calculs automatiques (tiroir-caisse, bénéfice net, valorisation du stock, clôture Z et synthèses SYSCOHADA) constituent une aide à la gestion et ne remplacent pas les contrôles physiques de caisse ni l&apos;accompagnement d&apos;un comptable agréé.
              </li>
              <li>
                L&apos;éditeur s&apos;engage à mettre en œuvre tous les moyens raisonnables pour assurer la disponibilité et la sécurité du service (obligation de moyens), sans pouvoir être tenu responsable des pertes indirectes liées à une coupure réseau locale, un vol/perte d&apos;appareil non synchronisé ou une erreur de saisie.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950">
              Article 5 — Propriété et portabilité des données
            </h2>
            <p>
              Toutes les données saisies dans votre boutique vous appartiennent intégralement. Vous pouvez à tout moment exporter vos ventes, votre inventaire ou une sauvegarde complète (CSV, PDF, JSON) depuis l&apos;application.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950">
              Article 6 — Tarification et abonnements
            </h2>
            <p>
              Cahier Numérique peut proposer un accès gratuit, une période d&apos;essai ou des formules d&apos;abonnement payantes donnant accès à des fonctionnalités étendues (multi-boutiques, synchronisation avancée, équipe). Les tarifs en vigueur (en FCFA) et conditions de renouvellement sont communiqués clairement avant toute souscription.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950">
              Article 7 — Usage loyal, suspension et résiliation
            </h2>
            <p>
              L&apos;utilisateur s&apos;engage à utiliser l&apos;application de manière licite et loyale, sans tenter de contourner les mécanismes de sécurité ou d&apos;accéder aux données d&apos;autres boutiques. En cas d&apos;abus caractérisé, l&apos;éditeur se réserve le droit de suspendre l&apos;accès concerné.
            </p>
            <p>
              L&apos;utilisateur peut cesser d&apos;utiliser le service et demander la suppression définitive de son compte et de ses données à tout moment en contactant{' '}
              <span className="font-mono text-xs text-stone-900">tolkeeee@gmail.com</span>.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-stone-950">
              Article 8 — Évolution des CGU et droit applicable
            </h2>
            <p>
              L&apos;éditeur peut faire évoluer les présentes CGU pour refléter les améliorations du service ou les exigences réglementaires. La date de mise à jour figure en haut de cette page.
            </p>
            <p>
              En cas de différend relatif à l&apos;interprétation ou l&apos;exécution des présentes CGU, les parties privilégieront une résolution amiable avant tout recours devant les juridictions compétentes de l&apos;espace OHADA.
            </p>
          </section>
        </div>

        <footer className="pt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-500">
          <span>© {new Date().getFullYear()} Cahier Numérique</span>
          <div className="flex items-center gap-4">
            <Link href="/mentions-legales" className="underline hover:text-stone-900">
              Mentions légales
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
