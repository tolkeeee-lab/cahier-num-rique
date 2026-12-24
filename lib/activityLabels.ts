/**
 * activityLabels.ts
 *
 * Centralise les intitulés adaptatifs selon le domaine d'activité de la boutique :
 * - boutique : commerce général / alimentation
 * - resto : maquis, restaurant, bar, cafétéria
 * - prestations : salon de coiffure, couture, atelier, services
 * - particulier : budget du ménage et du foyer
 */

export interface ActivityLabels {
  title: string
  spine: string
  soldeJour: string
  tiroirCash: string
  creditsDehors: string
  nosDettes: string
  tabCahier: string
  tabDettes: string
  tabTrends: string
  tabStock: string
  tabShopping: string
  tabDemandes: string
  clientTitle: string
  newSalePlaceholder: string
  stockUnitLabel: string
}

export function getActivityLabels(activity: string = 'boutique'): ActivityLabels {
  const act = (activity || 'boutique').toLowerCase()

  if (act === 'particulier') {
    return {
      title: 'Cahier du Foyer & Budget',
      spine: 'CAHIER DU FOYER & BUDGET',
      soldeJour: 'Solde du jour',
      tiroirCash: 'Portefeuille / Budget',
      creditsDehors: 'Prêts accordés',
      nosDettes: 'Mes dettes',
      tabCahier: 'Mon Foyer (Budget)',
      tabDettes: 'Prêts & Emprunts',
      tabTrends: 'Analyse Budget',
      tabStock: 'Réserve Foyer',
      tabShopping: 'Liste de Marché',
      tabDemandes: 'Achats Souhaités',
      clientTitle: 'Ménage / Famille',
      newSalePlaceholder: 'ex: 2kg riz à 1200, électricité 5000...',
      stockUnitLabel: 'Articles en réserve',
    }
  }

  if (act === 'resto') {
    return {
      title: 'Cahier de Caisse Cafétéria & Resto',
      spine: 'CAHIER CAFÉTÉRIA & RESTO',
      soldeJour: 'Recette du jour',
      tiroirCash: 'Caisse comptoir',
      creditsDehors: 'Arriérés clients',
      nosDettes: 'Dettes fournisseurs',
      tabCahier: 'Mon Cahier',
      tabDettes: 'Carnet des Dettes',
      tabTrends: 'Analyse Ventes',
      tabStock: 'Menu & Boissons',
      tabShopping: 'Achats Marché & Cuisine',
      tabDemandes: 'Plats & Demandes',
      clientTitle: 'Client / Table',
      newSalePlaceholder: 'ex: 2 cafés au lait à 300, 1 pain omelette à 400...',
      stockUnitLabel: 'Plats & Boissons',
    }
  }

  if (act === 'prestations') {
    return {
      title: 'Cahier des Prestations & Services',
      spine: 'CAHIER DE CAISSE SERVICES',
      soldeJour: 'Recette services',
      tiroirCash: 'Caisse services',
      creditsDehors: 'Reste à payer',
      nosDettes: 'Dettes matériel',
      tabCahier: 'Mes Prestations',
      tabDettes: 'Carnet des Dettes',
      tabTrends: 'Analyse Services',
      tabStock: 'Produits & Matériel',
      tabShopping: 'Achats Fournitures',
      tabDemandes: 'Services Demandés',
      clientTitle: 'Client / Patient',
      newSalePlaceholder: 'ex: Tresses rasta 5000 pour Awa, shampoing 1500...',
      stockUnitLabel: 'Fournitures & Produits',
    }
  }

  // Default: boutique
  return {
    title: 'Cahier de Caisse',
    spine: 'CAHIER DE CAISSE',
    soldeJour: "Aujourd'hui",
    tiroirCash: 'Tiroir cash',
    creditsDehors: 'Crédits dehors',
    nosDettes: 'Nos dettes',
    tabCahier: 'Mon Cahier',
    tabDettes: 'Livre des Dettes',
    tabTrends: 'Analyse Marché',
    tabStock: 'Stock Produits',
    tabShopping: 'Courses & Ravitaillement',
    tabDemandes: 'Produits Demandés',
    clientTitle: 'Client',
    newSalePlaceholder: 'ex: 2 Beaufort à 360, 3 oeufs à 275...',
    stockUnitLabel: "Stock d'articles",
  }
}
