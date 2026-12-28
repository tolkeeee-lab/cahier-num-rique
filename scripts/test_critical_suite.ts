import { reconcileDebts, Sale } from '../hooks/useJournalData'
import { normalizeProductName } from '../lib/productUtils'
import { calculateCash, getItemCashDelta } from '../lib/sales/cashDrawerCalculator'
import { calculateInfallibleValuation } from '../lib/stock/infallibleValuation'
import { parseTextLocally } from '../lib/sales/offlineSaleParser'
import { stockAdjustSchema, validatePayload } from '../lib/validations'

console.log('🧪 ============================================================')
console.log('       SUITE DE TESTS UNITAIRES CRITIQUES (NON-RÉGRESSION)     ')
console.log('============================================================\n')

let passes = 0
let failures = 0

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`✅ [PASS] ${message}`)
    passes++
  } else {
    console.error(`❌ [FAIL] ${message}`)
    failures++
  }
}

// ── TEST 1 : Normalisation des noms de produits (Stock) ──
console.log('--- 1. TEST NORMALISATION NOMS DE PRODUITS ---')
assert(normalizeProductName('Riz 25kg') === 'Riz 25kg', 'Nom standard préservé')
assert(normalizeProductName('  riz   25kg  ') === 'Riz 25kg', 'Espaces et minuscules normalisés')
assert(normalizeProductName('COCA COLA 33CL') === 'Coca Cola 33cl', 'Majuscules excessives formatées')
assert(normalizeProductName('') === '', 'Chaîne vide gérée')

// ── TEST 2 : Réconciliation FIFO des Dettes Clients ──
console.log('\n--- 2. TEST RÉCONCILIATION FIFO DES DETTES CLIENTS ---')
const testSales: Sale[] = [
  {
    id: 's1',
    date: '2026-10-01',
    time: '08:00',
    client: 'Moussa',
    articles: [{ name: 'Riz', quantity: 1, unit_price: 3000 }],
    total: 3000,
    paid: 0,
    debt: 3000,
    status: 'debt',
    type: 'sale_credit',
    pen_color: 'yellow',
    notes: 'Vente crédit',
    created_at: '2026-10-01T08:00:00Z',
  },
  {
    id: 's2',
    date: '2026-10-02',
    time: '10:00',
    client: 'Moussa',
    articles: [{ name: 'Sucre', quantity: 1, unit_price: 2000 }],
    total: 2000,
    paid: 0,
    debt: 2000,
    status: 'debt',
    type: 'sale_credit',
    pen_color: 'yellow',
    notes: 'Deuxième crédit',
    created_at: '2026-10-02T10:00:00Z',
  },
  {
    id: 'p1',
    date: '2026-10-03',
    time: '12:00',
    client: 'Moussa',
    articles: [],
    total: 3500,
    paid: 3500,
    debt: 0,
    status: 'paid',
    type: 'payment_client',
    pen_color: 'blue',
    notes: 'Remboursement partiel Moussa',
    created_at: '2026-10-03T12:00:00Z',
  },
]

const reconciled = reconcileDebts(testSales)
const s1 = reconciled.find(s => s.id === 's1')
const s2 = reconciled.find(s => s.id === 's2')

assert(s1?.status === 'paid', 'La première dette (s1 - 3000 F) est totalement apurée')
assert(s1?.debt === 0, 'Le solde restant de s1 est de 0 F')
assert(s2?.status === 'debt', 'La deuxième dette (s2 - 2000 F) reste partiellement impayée')
assert(s2?.debt === 1500, 'Le solde restant de s2 est de 1500 F (2000 - 500 F d\'excédent)')

// ── TEST 3 : Réconciliation Fournisseurs ──
console.log('\n--- 3. TEST RÉCONCILIATION FOURNISSEURS ---')
const supplierSales: Sale[] = [
  {
    id: 'sup1',
    date: '2026-10-01',
    time: '08:00',
    client: 'Grossiste A',
    articles: [{ name: 'Carton Savon', quantity: 1, unit_price: 10000 }],
    total: 10000,
    paid: 0,
    debt: 10000,
    status: 'debt',
    type: 'purchase_credit',
    pen_color: 'purple',
    notes: 'Achat à crédit',
    created_at: '2026-10-01T08:00:00Z',
  },
  {
    id: 'suppay1',
    date: '2026-10-02',
    time: '09:00',
    client: 'Grossiste A',
    articles: [],
    total: 10000,
    paid: 10000,
    debt: 0,
    status: 'paid',
    type: 'payment_supplier',
    pen_color: 'red',
    notes: 'Paiement fournisseur',
    created_at: '2026-10-02T09:00:00Z',
  },
]

const reconciledSupp = reconcileDebts(supplierSales)
const sup1 = reconciledSupp.find(s => s.id === 'sup1')

assert(sup1?.status === 'paid', 'La dette fournisseur (sup1 - 10000 F) est totalement apurée')
assert(sup1?.debt === 0, 'Le solde fournisseur restant est de 0 F')

// ── TEST 4 : Calcul du Tiroir-Caisse (Entrées, Sorties, Ratures, Ajustements) ──
console.log('\n--- 4. TEST CALCUL TIROIR-CAISSE (SOLDE EXACT) ---')
const cashLedger = [
  { type: 'sale_cash', total_amount: 15000, paid_amount: 15000, status: 'paid' },          // +15 000
  { type: 'sale_credit', total_amount: 10000, paid_amount: 3000, status: 'debt' },         // +3 000 (acompte seul)
  { type: 'cash_out', total_amount: 2500, paid_amount: 2500, status: 'paid' },             // -2 500
  { type: 'purchase_cash', total_amount: 4000, paid_amount: 4000, status: 'paid' },        // -4 000
  { type: 'purchase_credit', total_amount: 20000, paid_amount: 1500, status: 'debt' },     // -1 500 (acompte seul)
  { type: 'payment_client', total_amount: 2000, paid_amount: 2000, status: 'paid' },       // +2 000
  { type: 'payment_supplier', total_amount: 1000, paid_amount: 1000, status: 'paid' },     // -1 000
  { type: 'sale_cash', total_amount: 99000, paid_amount: 99000, status: 'crossed_out' },   // 0 (raturé ignoré)
  { type: 'cash_adjustment', total_amount: 5000, paid_amount: 5000, notes: 'Apport fond de caisse', pen_color: 'blue' }, // +5 000
  { type: 'cash_adjustment', total_amount: 2000, paid_amount: 2000, notes: 'Retrait gérant', pen_color: 'red' },         // -2 000
]
assert(getItemCashDelta(cashLedger[7]) === 0, 'Une écriture raturée (crossed_out) vaut strictement 0 F en caisse')
assert(getItemCashDelta(cashLedger[1]) === 3000, 'Une vente à crédit n’ajoute en caisse que l’acompte encaissé')
assert(getItemCashDelta(cashLedger[4]) === -1500, 'Un achat à crédit ne retire de la caisse que l’acompte versé')
assert(calculateCash(cashLedger) === 14000, 'Solde total du tiroir-caisse exact (14 000 FCFA)')

// ── TEST 5 : Valorisation Stock Exacte (Zéro Dérive d'Arrondi FCFA) ──
console.log('\n--- 5. TEST VALORISATION STOCK (ZÉRO DÉRIVE D’ARRONDI) ---')
const valCarton = calculateInfallibleValuation(8800, 24, 500, 24)
assert(valCarton.unitCost === 367, 'Coût unitaire exact d’un carton 8 800 F / 24 = 367 F (jamais arrondi à 375 F)')
assert(valCarton.immobilizedPurchaseValue === 8800, 'Valeur d’achat d’un carton complet = exactement 8 800 F')
assert(valCarton.potentialRevenue === 12000, 'CA potentiel de 24 pièces à 500 F = 12 000 F')
assert(valCarton.potentialNetProfit === 3200, 'Bénéfice net potentiel exact = 3 200 F')

// ── TEST 6 : Parseur de Ventes (Aucune lettre avalée dans les mots) ──
console.log('\n--- 6. TEST PARSEUR VENTES (PRÉSERVATION INTÉGRALE DES MOTS) ---')
const parsedFanta = parseTextLocally('Fanta 500', 'blue')
const parsedSalsa = parseTextLocally('Salsa 500', 'blue')
const parsedGloria = parseTextLocally('Gloria 800', 'blue')
const parsedPasta = parseTextLocally('2 Pasta 1000', 'blue')
const parsedWithSep = parseTextLocally('2 Fanta à 500', 'blue')
assert(parsedFanta.articles[0]?.nom === 'Fanta', `« Fanta 500 » préserve le 'a' final (obtenu: ${parsedFanta.articles[0]?.nom})`)
assert(parsedSalsa.articles[0]?.nom === 'Salsa', `« Salsa 500 » préserve le 'a' final (obtenu: ${parsedSalsa.articles[0]?.nom})`)
assert(parsedGloria.articles[0]?.nom === 'Gloria', `« Gloria 800 » préserve le 'a' final (obtenu: ${parsedGloria.articles[0]?.nom})`)
assert(parsedPasta.articles[0]?.nom === 'Pasta', `« 2 Pasta 1000 » préserve le 'a' final (obtenu: ${parsedPasta.articles[0]?.nom})`)
assert(parsedWithSep.articles[0]?.nom === 'Fanta' && parsedWithSep.total_facture === 1000, '« 2 Fanta à 500 » préserve Fanta et calcule 1 000 F')

// Client en tête sur crédit / cafétéria (ex: "Moussa 2 Spaghetti Omelette à 500" = 1 000 F, client Moussa)
const parsedMoussa = parseTextLocally('Moussa 2 Spaghetti Omelette à 500', 'yellow')
assert(parsedMoussa.nom_client === 'Moussa', `« Moussa 2 Spaghetti Omelette à 500 » extrait client Moussa (obtenu: ${parsedMoussa.nom_client})`)
assert(parsedMoussa.articles[0]?.quantite === 2 && parsedMoussa.articles[0]?.nom === 'Spaghetti Omelette', `« Moussa 2 Spaghetti Omelette à 500 » extrait qty=2 et Spaghetti Omelette (obtenu: ${parsedMoussa.articles[0]?.quantite} ${parsedMoussa.articles[0]?.nom})`)
assert(parsedMoussa.total_facture === 1000 && parsedMoussa.montant_dette === 1000 && parsedMoussa.montant_paye === 0, `« Moussa 2 Spaghetti Omelette à 500 » calcule 1 000 F de dette (obtenu: total=${parsedMoussa.total_facture}, dette=${parsedMoussa.montant_dette})`)
const parsedOilUnit = parseTextLocally('Huile Dinor 1 litre 1500', 'blue')
assert(parsedOilUnit.nom_client === 'Client anonyme' && parsedOilUnit.total_facture === 1500, '« Huile Dinor 1 litre 1500 » ne confond pas Huile Dinor avec un client')

// ── TEST 7 : Validation Zod des Payloads API ──
console.log('\n--- 7. TEST VALIDATION ZOD DES PAYLOADS API ---')
const invalidAdjust = validatePayload(stockAdjustSchema, { productId: '', quantity: -5, type: 'out' })
const validAdjust = validatePayload(stockAdjustSchema, { productId: '11111111-1111-4111-8111-111111111111', quantity: 2, type: 'out', reason: 'damage' })
assert(!invalidAdjust.success, 'Zod rejette un ajustement de stock avec quantité négative ou ID vide')
assert(validAdjust.success, 'Zod accepte un ajustement de stock valide')

// ── TEST 8 : Règle exacte des lots sans division ni arrondi (ex: 1 bonbon = 25 F, 3 bonbons = 50 F) ──
console.log('\n--- 8. TEST RÈGLE EXACTE DES LOTS (BONBON 1=25F, 3=50F) ---')
const bonbonCatalog = [{ name: 'Bonbon', unit_price: 25, lot_quantity: 3, lot_price: 50 }]
assert(parseTextLocally('1 bonbon', 'blue', bonbonCatalog).total_facture === 25, '« 1 bonbon » = 25 F exact')
assert(parseTextLocally('2 bonbon', 'blue', bonbonCatalog).total_facture === 50, '« 2 bonbon » = 50 F exact (2 x 25 F)')
assert(parseTextLocally('3 bonbon', 'blue', bonbonCatalog).total_facture === 50, '« 3 bonbon » = 50 F exact (1 lot de 3)')
assert(parseTextLocally('4 bonbon', 'blue', bonbonCatalog).total_facture === 75, '« 4 bonbon » = 75 F exact (1 lot de 3 + 1 pièce)')
assert(parseTextLocally('6 bonbon', 'blue', bonbonCatalog).total_facture === 100, '« 6 bonbon » = 100 F exact (2 lots de 3)')

// ── TEST 9 : Idempotence de reconcileDebts (ne jamais soustraire un règlement deux fois) ──
console.log('\n--- 9. TEST IDEMPOTENCE RECONCILE_DEBTS (ZÉRO DOUBLE DÉDUCTION) ---')
const dadjeRaw: any[] = [
  { id: 'd1', client: 'Dadjè', type: 'purchase_credit', pen_color: 'purple', total: 4000, paid: 0, debt: 4000, status: 'debt', date: '2026-11-30', created_at: '2026-11-30T02:34:00Z' },
  { id: 'd2', client: 'Dadjè', type: 'payment_supplier', pen_color: 'red', total: 1000, paid: 1000, debt: 0, status: 'paid', date: '2026-11-30', created_at: '2026-11-30T02:42:00Z' },
]
const once = reconcileDebts(dadjeRaw)
const twice = reconcileDebts(once)
assert(once.find(x => x.id === 'd1')?.debt === 3000, '1er appel reconcileDebts : reste 3 000 F sur 4 000 F après 1 000 F réglés')
assert(twice.find(x => x.id === 'd1')?.debt === 3000, '2e appel reconcileDebts : reste toujours 3 000 F (jamais 2 000 F)')

// ── BILAN ──
console.log('\n============================================================')
console.log(`RÉSULTAT : ${passes} réussi(s), ${failures} échec(s)`)
console.log('============================================================')

if (failures > 0) {
  process.exit(1)
} else {
  process.exit(0)
}

