/**
 * useInputPipeline.ts
 *
 * Cerveau intelligent entre la saisie utilisateur et submitTransaction.
 *
 * Pipeline (dans l'ordre) :
 * 1. Nettoyage séparateurs milliers (12 000 → 12000)
 * 2. Résolution automatique des prix depuis le catalogue offline
 * 3. Alerte produit inconnu sans prix
 * 4. Interception stock connu → StockConfirmationModal
 * 5. Interception nouveau produit sans prix → StockWizardModal
 * 6. Alerte changement de prix si écart > 5F → PriceChangeDialog
 */

import { useCallback } from 'react'
import { getOfflineProducts } from '@/lib/offlineDb'
import { computeExactBundleTotal, detectExpenseIntent } from '@/lib/sales/offlineSaleParser'

// ─── Types ─────────────────────────────────────────────────────────────────

export interface PipelineCallbacks {
  shopId: string
  selectedPen: string
  journalMenuItems: Array<{ id: string; name: string; price: number; category: string }>

  // Résultat final si tout est bon
  onSubmit: (text: string, penColor: string) => Promise<void>

  // Interceptions
  onShowStockConfirmation: (data: StockConfirmationData) => void
  onShowStockWizard: (data: WizardPrefill) => void
  onShowPriceChangeDialog: (data: PriceChangeData) => void
  onKitchenPrep?: (data: KitchenPrepData) => Promise<void>
  onWarning: (msg: string) => void
}

export interface KitchenPrepData {
  product: any
  quantity: number
  unitLabel: string
  rawText: string
}

export interface StockConfirmationData {
  product: any
  quantity: number
  packaging: string
  multiplier: number
  unit: string
  rawText: string
}

export interface PriceChangeData {
  product: any
  newLotPrice: number
  oldLotPrice: number
  rawText: string
  penColor: string
}

export interface WizardPrefill {
  productName: string
  quantity: number
  packaging: string
  multiplier: string
  unit: string
}

// ─── Utilitaires purs ──────────────────────────────────────────────────────

/** Nettoie les séparateurs de milliers : "12 000" ou "12.000" → "12000" */
export function cleanThousandSeparators(text: string): string {
  let result = text.trim()
  let prev = ''
  while (result !== prev) {
    prev = result
    result = result.replace(/(\d)[.,\s]+(\d{3})(?!\d)/g, '$1$2')
  }
  return result.replace(/[\s,;]+$/, '').trim()
}

/** Vérifie si un prix est explicitement écrit dans la saisie */
export function checkIfInputHasPrice(text: string): boolean {
  if (!text || !text.trim()) return false

  // 1. Séparateurs explicites : "à 500", "a 500", "@ 500", ": 500", "= 500"
  if (text.match(/\b(?:à|a|@|:|=)\s*\d+/i) || text.match(/\b\d+\s*(?:à|a|@|:|=)\s*\d+/i)) {
    return true
  }

  // 2. Mots-clés de prix / total : "prix 500", "pour 500", "total 500", "payé 500", "500f", "500cfa"
  if (
    text.match(/\b(?:prix|total|montant|somme|pour|lot|payé|paye)\s*\d+/i) ||
    text.match(/\d+\s*(?:f|fcfa|cfa|francs)\b/i)
  ) {
    return true
  }

  // 3. Analyse des nombres dans la chaîne (en excluant les fractions de conditionnement 1/2, 1/4, 3/4)
  const textWithoutFractions = text.replace(/\b\d+\/\d+\b/g, '')
  const numbers = textWithoutFractions.match(/\d+/g)
  if (!numbers) return false

  // Plus d'un nombre (ex: "2 flag 600" ou "3 oeufs 275") -> au moins l'un est le prix
  if (numbers.length >= 2) return true

  // Un seul nombre : si >= 50 FCFA, c'est très probablement un prix (ex: "beaufort 600", "transport 2000", "5000")
  if (numbers.length === 1) {
    const num = parseInt(numbers[0], 10)
    if (num >= 50) return true
  }

  return false
}

/** Parse la saisie stock simple : "2 carton de Flag", "1/2 carton de Beaufort", "demi pack eau fifa" */
export function parseSimpleStockInput(text: string): { qty: number; packaging?: string; productName: string } {
  let cleaned = text.replace(/^(?:stock|achat)\s+de\s+/i, '').replace(/^(?:stock|achat)\s+/i, '').trim()

  let qty = 1
  let packaging: string | undefined = undefined
  let productName = cleaned

  // Gestion des fractions : 1/2 carton, demi carton, 1/4 carton, quart sac, etc.
  if (/^(?:1\/2|demi|demi-carton)\b/i.test(cleaned)) {
    qty = 0.5
    cleaned = cleaned.replace(/^(?:1\/2|demi|demi-carton)\s*(?:de\s+)?/i, '').trim()
    const packMatch = cleaned.match(/^(carton|sac|pack|caisse|fardeau|paquet)\s+(?:de\s+)?(.+)$/i)
    if (packMatch) {
      packaging = packMatch[1].toLowerCase()
      productName = packMatch[2].trim()
    } else {
      packaging = 'carton'
      productName = cleaned
    }
  } else if (/^(?:1\/4|quart)\b/i.test(cleaned)) {
    qty = 0.25
    cleaned = cleaned.replace(/^(?:1\/4|quart)\s*(?:de\s+)?/i, '').trim()
    const packMatch = cleaned.match(/^(carton|sac|pack|caisse|fardeau|paquet)\s+(?:de\s+)?(.+)$/i)
    if (packMatch) {
      packaging = packMatch[1].toLowerCase()
      productName = packMatch[2].trim()
    } else {
      packaging = 'carton'
      productName = cleaned
    }
  } else if (/^(?:3\/4)\b/i.test(cleaned)) {
    qty = 0.75
    cleaned = cleaned.replace(/^(?:3\/4)\s*(?:de\s+)?/i, '').trim()
    const packMatch = cleaned.match(/^(carton|sac|pack|caisse|fardeau|paquet)\s+(?:de\s+)?(.+)$/i)
    if (packMatch) {
      packaging = packMatch[1].toLowerCase()
      productName = packMatch[2].trim()
    } else {
      packaging = 'carton'
      productName = cleaned
    }
  } else {
    const qtyMatch = cleaned.match(/^(\d+(?:[.,]\d+)?)\s+(.+)$/)
    if (qtyMatch) {
      qty = parseFloat(qtyMatch[1].replace(',', '.')) || 1
      const rest = qtyMatch[2].trim()
      const packMatch = rest.match(/^(caissier|carton|sac|pack|fardeau|boite|boîte|paquet|palette|bidon|unité|unite)\s+(?:de\s+)?(.+)$/i)
      if (packMatch) {
        packaging = packMatch[1].toLowerCase()
        productName = packMatch[2].trim()
      } else {
        productName = rest
      }
    } else {
      const packMatch = cleaned.match(/^(caissier|carton|sac|pack|fardeau|boite|boîte|paquet|palette|bidon|unité|unite)\s+(?:de\s+)?(.+)$/i)
      if (packMatch) {
        packaging = packMatch[1].toLowerCase()
        productName = packMatch[2].trim()
      }
    }
  }

  // Retirer d'éventuels suffixes de prix
  productName = productName.split(/\s+(?:à|a|@|vente|prix)\b/i)[0].trim()

  return { qty, packaging, productName }
}

/** Multiplicateurs par défaut selon l'emballage */
function defaultMultiplierForPackaging(packaging: string): { multiplier: string; unit: string } {
  switch (packaging.toLowerCase()) {
    case 'pack': return { multiplier: '6', unit: 'bouteille' }
    case 'fardeau': return { multiplier: '12', unit: 'bouteille' }
    case 'caissier': return { multiplier: '12', unit: 'bouteille' }
    case 'carton': return { multiplier: '24', unit: 'bouteille' }
    case 'sac': return { multiplier: '50', unit: 'kg' }
    default: return { multiplier: '1', unit: 'pièce' }
  }
}

// ─── Résolution des prix depuis le catalogue ────────────────────────────────

function findInCatalog(
  nameToSearch: string,
  offlineProducts: any[],
  menuItems: Array<{ name: string; price: number }>
): any | null {
  const sLower = nameToSearch.toLowerCase().trim()
  const p1 = offlineProducts.find(p => p.name.toLowerCase().trim() === sLower)
  if (p1) return p1
  const p2 = menuItems.find(m => m.name.toLowerCase().trim() === sLower)
  if (p2) return { name: p2.name, unit_price: p2.price, unit_cost: p2.price, multiplier: 1 }
  return null
}

function resolveProductPricing(
  product: any,
  packagingType: 'quarter' | 'half' | 'carton' | 'lot' | 'unit',
  isPurchase: boolean,
  lotSize?: number
): number {
  const mult = product.multiplier && product.multiplier > 1 ? product.multiplier : 24

  if (isPurchase) {
    if (packagingType === 'carton') {
      return product.package_cost || (product.unit_cost * mult)
    }
    if (packagingType === 'half') {
      return Math.round((product.package_cost || (product.unit_cost * mult)) * 0.5)
    }
    if (packagingType === 'quarter') {
      return Math.round((product.package_cost || (product.unit_cost * mult)) * 0.25)
    }
    return product.unit_cost || 0
  }

  // Vente
  if (packagingType === 'quarter') {
    if (product.quarter_package_price && product.quarter_package_price > 0) return product.quarter_package_price
    if (product.wholesale_price && product.wholesale_price > 0) return Math.round(product.wholesale_price / 4)
    return Math.round((product.unit_price || 0) * mult * 0.27)
  }

  if (packagingType === 'half') {
    if (product.half_package_price && product.half_package_price > 0) return product.half_package_price
    if (product.wholesale_price && product.wholesale_price > 0) return Math.round(product.wholesale_price / 2)
    return Math.round((product.unit_price || 0) * mult * 0.52)
  }

  if (packagingType === 'carton') {
    if (product.wholesale_price && product.wholesale_price > 0) return product.wholesale_price
    return (product.unit_price || 0) * mult
  }

  if (packagingType === 'lot') {
    if (product.lot_price && product.lot_price > 0) return product.lot_price
    const count = lotSize || product.lot_quantity || 3
    return (product.unit_price || 0) * count
  }

  return product.unit_price || 0
}

/**
 * Résout les prix depuis le catalogue pour un texte sans prix explicite.
 * Retourne null si aucune résolution n'est possible (laisser passer le flux normal).
 */
export function resolveTransactionPricesFromCatalog(
  text: string,
  penColor: string,
  shopId: string,
  menuItems: Array<{ name: string; price: number }>
): { resolvedText: string; articles: any[]; unresolvedNames: string[] } | null {
  if (!text.trim()) return null
  if (text.match(/^(?:apport|monnaie|retrait|caisse|ajustement|remboursement|dette)/i)) return null

  // Préserver les clauses de paiement partiel / crédit / client en fin de phrase
  // ex: "2 Huile Dinor Koffi payé 1000" -> article="2 Huile Dinor", client="Koffi", paiement="payé 1000"
  const paymentClauseRegex = /\s+((?:(?:payé|paye|recu|reçu|donne|donné|avance|reste|dette|credit|crédit|dû|du)\s+\d+(?:\s*(?:f|fcfa|cfa))?)(?:\s+(?:payé|paye|recu|reçu|donne|donné|avance|reste|dette|credit|crédit|dû|du)\s+\d+(?:\s*(?:f|fcfa|cfa))?)*)$/i
  let workingText = text.trim()
  let paymentSuffix = ''
  const payClauseMatch = workingText.match(paymentClauseRegex)
  if (payClauseMatch) {
    paymentSuffix = payClauseMatch[1].trim()
    workingText = workingText.slice(0, payClauseMatch.index).trim()
  }

  let explicitClientName = ''
  // Un nom de client commence toujours par une lettre (jamais "pour 75" qui est un prix de lot !)
  const explicitClientRegex = /\s+(?:client|pour)\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9]*(?:[-'\s][A-Za-zÀ-ÿ0-9]+)*)$/i
  const explicitClientMatch = workingText.match(explicitClientRegex)
  if (explicitClientMatch) {
    explicitClientName = explicitClientMatch[1].trim()
    workingText = workingText.slice(0, explicitClientMatch.index).trim()
  }

  const cleanedText = workingText
    .replace(/^(?:stock|achat)\s+de\s+/i, '')
    .replace(/^(?:stock|achat)\s+/i, '')
    .trim()

  const hasExplicitPrice = checkIfInputHasPrice(cleanedText)
  const parts = cleanedText.split(/\s*(?:\+|,|\bet\b)\s*/i).map(p => p.trim()).filter(Boolean)
  const isSinglePart = parts.length <= 1

  const offlineProducts = getOfflineProducts(shopId) || []
  const isPurchase = ['green', 'purple'].includes(penColor)

  // ─── Produit unique sans prix → recherche catalogue
  if (isSinglePart && !hasExplicitPrice) {
    const part = parts[0]
    if (!part) return null

    let qty = 1
    let rawItem = part
    const qtyMatch = part.match(/^(\d+)\s+(.+)$/)
    if (qtyMatch) { qty = parseInt(qtyMatch[1], 10); rawItem = qtyMatch[2].trim() }

    let packagingType: 'quarter' | 'half' | 'carton' | 'lot' | 'unit' = 'unit'
    let packagingLabel: string | undefined = undefined
    let searchName = rawItem

    // Détection quart de carton
    const quarterMatch = searchName.match(/^(?:1\/4|quart|quart\s+de)\s*(?:cartons?|packs?|sacs?|casiers?|fardeaux?|caisses?|boites?|boîtes?|paquets?)?\s*(?:de\s+)?(.+)$/i)
    if (quarterMatch) {
      packagingType = 'quarter'
      packagingLabel = '1/4 carton'
      searchName = quarterMatch[1].trim()
    } else {
      // Détection demi carton
      const halfMatch = searchName.match(/^(?:1\/2|demi|demi-carton|demi\s+de)\s*(?:cartons?|packs?|sacs?|casiers?|fardeaux?|caisses?|boites?|boîtes?|paquets?)?\s*(?:de\s+)?(.+)$/i)
      if (halfMatch) {
        packagingType = 'half'
        packagingLabel = '1/2 carton'
        searchName = halfMatch[1].trim()
      } else {
        // Détection carton entier
        const cartonMatch = searchName.match(/^(?:cartons?|packs?|sacs?|casiers?|fardeaux?|caisses?|boites?|boîtes?|paquets?)\s*(?:de\s+)?(.+)$/i)
        if (cartonMatch) {
          packagingType = 'carton'
          packagingLabel = 'Carton'
          searchName = cartonMatch[1].trim()
        }
      }
    }

    let product = findInCatalog(searchName, offlineProducts, menuItems)
    let trailingClient = explicitClientName

    // Si "Huile Dinor Koffi" ne correspond pas en bloc, chercher un produit catalogue en préfixe et extraire le nom du client
    if (!product && searchName.includes(' ')) {
      const lowerSearch = searchName.toLowerCase()
      const sortedByLen = [...offlineProducts]
        .filter((p) => p?.name && p.name.trim().length >= 2)
        .sort((a, b) => b.name.length - a.name.length)
      for (const candidate of sortedByLen) {
        const lowerCand = candidate.name.toLowerCase().trim()
        if (lowerSearch.startsWith(`${lowerCand} `)) {
          const remainder = searchName.slice(candidate.name.trim().length).trim()
          if (remainder && !/^\d+$/.test(remainder)) {
            product = candidate
            if (!trailingClient) trailingClient = remainder
            break
          }
        }
      }
    }

    if (!product) return null

    const unitPrice = resolveProductPricing(product, packagingType, isPurchase)
    if (!unitPrice || unitPrice <= 0) return null

    // Règle exacte des lots (ex: 1 bonbon = 25 F, 3 bonbons = 50 F -> "3 bonbon" = 50 F)
    const exactBundleTotal = (!packagingLabel && !isPurchase)
      ? computeExactBundleTotal(qty, unitPrice, product.lot_quantity, product.lot_price)
      : qty * unitPrice
    const usedLotBundle = !packagingLabel && !isPurchase && exactBundleTotal > 0 && exactBundleTotal < qty * unitPrice

    const baseTextOut = packagingLabel
      ? `${qty} ${packagingLabel} de ${product.name} à ${unitPrice}`
      : usedLotBundle
      ? `${qty} ${product.name} pour ${exactBundleTotal}`
      : `${qty} ${product.name} à ${unitPrice}`

    const suffixParts: string[] = []
    if (trailingClient) suffixParts.push(`client ${trailingClient}`)
    if (paymentSuffix) suffixParts.push(paymentSuffix)
    const textOut = suffixParts.length > 0 ? `${baseTextOut} ${suffixParts.join(' ')}` : baseTextOut

    return {
      resolvedText: textOut,
      articles: [{ nom: packagingLabel ? `${product.name} (${packagingLabel})` : product.name, quantite: qty, prix_unitaire: unitPrice }],
      unresolvedNames: [],
    }
  }

  // ─── Produit unique avec prix → laisser passer
  if (hasExplicitPrice && isSinglePart) return null

  // ─── Multi-produits → résolution individuelle
  const resolvedArticles: any[] = []
  const resolvedTextParts: string[] = []
  const unresolvedNames: string[] = []
  let trailingClient = explicitClientName

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    const isLastPart = i === parts.length - 1
    let qty = 1
    let productName = part
    let explicitPrice: number | null = null
    let explicitIsLotTotal = false

    const pourTotalMatch = part.match(
      isLastPart
        ? /\s+(?:pour|lot)\s+(\d+)(?:\s*(?:f|fcfa|cfa))?(?:\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9'-]*(?:\s+[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9'-]*)?))?$/i
        : /\s+(?:pour|lot)\s+(\d+)(?:\s*(?:f|fcfa|cfa))?$/i
    )
    const priceSepMatch = !pourTotalMatch
      ? part.match(
          isLastPart
            ? /\s*(?:à|a|@)\s*(\d+)(?:\s*(?:f|fcfa|cfa))?(?:\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9'-]*(?:\s+[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9'-]*)?))?$/i
            : /\s*(?:à|a|@)\s*(\d+)(?:\s*(?:f|fcfa|cfa))?$/i
        )
      : null

    if (pourTotalMatch) {
      explicitPrice = parseInt(pourTotalMatch[1], 10)
      explicitIsLotTotal = true
      if (isLastPart && pourTotalMatch[2] && !trailingClient) {
        trailingClient = pourTotalMatch[2].trim()
      }
      productName = part.substring(0, pourTotalMatch.index).trim()
    } else if (priceSepMatch) {
      explicitPrice = parseInt(priceSepMatch[1], 10)
      if (isLastPart && priceSepMatch[2] && !trailingClient) {
        trailingClient = priceSepMatch[2].trim()
      }
      productName = part.substring(0, priceSepMatch.index).trim()
    } else {
      const implicitPriceMatch = part.match(/^(\d+)\s+(.+?)\s+(\d+)$/)
      if (implicitPriceMatch) {
        const qtyVal = parseInt(implicitPriceMatch[1], 10)
        const priceVal = parseInt(implicitPriceMatch[3], 10)
        if (priceVal >= 10 && priceVal > qtyVal) {
          explicitPrice = priceVal
          productName = `${qtyVal} ${implicitPriceMatch[2].trim()}`
        }
      }
    }

    const qtyMatch = productName.match(/^(\d+)\s+(.+)$/)
    if (qtyMatch) { qty = parseInt(qtyMatch[1], 10); productName = qtyMatch[2].trim() }

    let searchName = productName
    const packMatch = productName.match(/^(caissier|carton|sac|boite|boîte|paquet|unité|unite)\s+(?:de\s+)?(.+)$/i)
    if (packMatch) searchName = packMatch[2].trim()

    if (explicitPrice !== null) {
      const textOut = packMatch
        ? `${qty} ${packMatch[1]} de ${searchName} ${explicitIsLotTotal ? 'pour' : 'à'} ${explicitPrice}`
        : `${qty} ${searchName} ${explicitIsLotTotal ? 'pour' : 'à'} ${explicitPrice}`
      resolvedTextParts.push(textOut)
      resolvedArticles.push({
        nom: searchName,
        quantite: qty,
        prix_unitaire: explicitIsLotTotal ? Math.round(explicitPrice / Math.max(1, qty)) : explicitPrice,
      })
    } else {
      let product = findInCatalog(searchName, offlineProducts, menuItems)

      // Sur le dernier article, tolérer un nom de client collé en fin (ex: "2 Savon BF Koffi")
      if (!product && isLastPart && searchName.includes(' ')) {
        const lowerSearch = searchName.toLowerCase()
        const sortedByLen = [...offlineProducts]
          .filter((p) => p?.name && p.name.trim().length >= 2)
          .sort((a, b) => b.name.length - a.name.length)
        for (const candidate of sortedByLen) {
          const lowerCand = candidate.name.toLowerCase().trim()
          if (lowerSearch.startsWith(`${lowerCand} `)) {
            const remainder = searchName.slice(candidate.name.trim().length).trim()
            if (remainder && !/^\d+$/.test(remainder)) {
              product = candidate
              if (!trailingClient) trailingClient = remainder
              break
            }
          }
        }
      }

      if (product) {
        let unitPrice = isPurchase
          ? (packMatch ? product.unit_cost * (product.multiplier || 1) : product.unit_cost)
          : (packMatch ? product.unit_price * (product.multiplier || 1) : product.unit_price)
        if (unitPrice && unitPrice > 0) {
          const exactBundleTotal = (!packMatch && !isPurchase)
            ? computeExactBundleTotal(qty, unitPrice, product.lot_quantity, product.lot_price)
            : qty * unitPrice
          const usedLotBundle = !packMatch && !isPurchase && exactBundleTotal > 0 && exactBundleTotal < qty * unitPrice
          const textOut = packMatch
            ? `${qty} ${packMatch[1]} de ${product.name} à ${unitPrice}`
            : usedLotBundle
            ? `${qty} ${product.name} pour ${exactBundleTotal}`
            : `${qty} ${product.name} à ${unitPrice}`
          resolvedTextParts.push(textOut)
          resolvedArticles.push({ nom: product.name, quantite: qty, prix_unitaire: unitPrice })
        } else {
          unresolvedNames.push(productName)
        }
      } else {
        unresolvedNames.push(productName)
      }
    }
  }

  if (resolvedTextParts.length === 0 && unresolvedNames.length === 0) return null

  const multiSuffixParts: string[] = []
  if (trailingClient) multiSuffixParts.push(`client ${trailingClient}`)
  if (paymentSuffix) multiSuffixParts.push(paymentSuffix)
  const finalMultiText = multiSuffixParts.length > 0
    ? `${resolvedTextParts.join(', ')} ${multiSuffixParts.join(' ')}`
    : resolvedTextParts.join(', ')

  return {
    resolvedText: finalMultiText,
    articles: resolvedArticles,
    unresolvedNames,
  }
}

// ─── Hook principal ─────────────────────────────────────────────────────────

export function useInputPipeline(callbacks: PipelineCallbacks) {
  const {
    shopId,
    selectedPen,
    journalMenuItems,
    onSubmit,
    onShowStockConfirmation,
    onShowStockWizard,
    onShowPriceChangeDialog,
    onKitchenPrep,
    onWarning,
  } = callbacks

  /**
   * Point d'entrée principal — à connecter au `onSubmit` du formulaire.
   * Retourne `true` si la vente a été soumise, `false` si une modale ou un avertissement a bloqué la soumission.
   */
  const processInput = useCallback(async (rawInput: string): Promise<boolean> => {
    if (!rawInput.trim()) return false

    // ── Étape 1 : Nettoyage séparateurs milliers ──────────────────────────
    let sanitized = cleanThousandSeparators(rawInput)

    // ── Étape 1b : Sortie cuisine / Préparation ("10 spaghetti préparé", "2 plateaux oeufs cuisinés") ──
    const kitchenPrepRegex = /\b(pr[eé]par[eé]e?s?|pr[eé]parer|cuisin[eé]e?s?|cuisiner|utilis[eé]e?s?|utiliser|sortie\s+cuisine|consomm[eé]e?s?)\b/i
    if (onKitchenPrep && kitchenPrepRegex.test(sanitized) && !checkIfInputHasPrice(sanitized)) {
      const offlineProducts = getOfflineProducts(shopId) || []
      const stripped = sanitized
        .replace(kitchenPrepRegex, ' ')
        .replace(/\s+/g, ' ')
        .trim()

      const qtyMatch = stripped.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/)
      const rawQty = qtyMatch ? Number(qtyMatch[1].replace(',', '.')) : 1
      let rest = (qtyMatch ? qtyMatch[2] : stripped).trim()

      const isCartonWord = /^(cartons?|sacs?|packs?|bidons?)\b/i.test(rest)
      rest = rest
        .replace(/^(cartons?|sacs?|packs?|bidons?|paquets?|plateaux?|bo[iî]tes?|kg|kilos?|litres?|l|pi[eè]ces?)\b\s*/i, '')
        .replace(/^(?:de|d'|du|des)\s+/i, '')
        .trim()

      const lookup = rest.toLowerCase()
      // Priorité aux Provisions Cuisine, puis produits suivis
      const provisions = offlineProducts.filter((p: any) => {
        const cat = (p.category || '').toLowerCase()
        return cat.includes('provision') || cat.includes('cuisine')
      })
      const matchFn = (p: any) => {
        const pName = (p.name || '').toLowerCase().trim()
        return pName === lookup || pName.includes(lookup) || lookup.includes(pName)
      }
      const matched =
        (lookup ? provisions.find(matchFn) : null) ||
        (lookup ? offlineProducts.find((p: any) => p.stock_tracked !== false && !p.is_unlimited && matchFn(p)) : null)

      if (!matched) {
        onWarning(`Provision « ${rest || sanitized} » introuvable en réserve. Ajoutez-la d'abord dans Menu & Boissons → Provisions.`)
        return false
      }

      const mult = isCartonWord && Number(matched.multiplier || 1) > 1 ? Number(matched.multiplier) : 1
      const finalQty = Math.max(1, Math.round(rawQty * mult))
      await onKitchenPrep({
        product: matched,
        quantity: finalQty,
        unitLabel: matched.unit || 'unité',
        rawText: sanitized,
      })
      return true
    }

    // ── Étape 1c : Détection universelle de dépense ("-500 Zémidjan", "dépense ...", "Transport 500") ──
    if (selectedPen === 'red' || selectedPen === 'blue' || selectedPen === 'all') {
      const offlineProducts = getOfflineProducts(shopId) || []
      const expenseIntent = detectExpenseIntent(sanitized, offlineProducts)
      if (selectedPen === 'red' || expenseIntent.isExpense) {
        await onSubmit(expenseIntent.cleanedText || sanitized, 'red')
        return true
      }
    }

    // ── Étape 2 : Résolution automatique des prix depuis catalogue ─────────
    const resolvedResult = resolveTransactionPricesFromCatalog(
      sanitized,
      selectedPen,
      shopId,
      journalMenuItems
    )

    let finalInput = sanitized

    if (resolvedResult) {
      // Des noms non résolus → avertissement et STOP (ne pas effacer la saisie)
      if (resolvedResult.unresolvedNames.length > 0) {
        const productsList = resolvedResult.unresolvedNames.map(n => `« ${n} »`).join(', ')
        onWarning(
          resolvedResult.unresolvedNames.length === 1
            ? `Le produit ${productsList} n'a pas de prix de vente enregistré. Précisez son prix (ex: ${resolvedResult.unresolvedNames[0]} à 350) ou renseignez-le dans Stock Produits.`
            : `Les produits ${productsList} n'ont pas de prix de vente enregistré. Précisez leurs prix (ex: produit à 500).`
        )
        return false
      }

      // Conserver le préfixe "stock (de)" ou "achat (de)" si présent
      const prefixMatch = sanitized.match(/^(?:stock|achat)\s+(?:de\s+)?/i)
      const prefix = prefixMatch ? prefixMatch[0] : ''
      finalInput = prefix + resolvedResult.resolvedText

    } else {
      // ── Étape 3 : Produit inconnu sans prix (quantité + nom mais pas dans catalogue) ──
      const isStockOp = sanitized.match(/^(?:stock|achat)\s+/i) || selectedPen === 'green'
      const qtyProductMatch = sanitized
        .replace(/^(?:stock|achat)\s+(?:de\s+)?/i, '')
        .trim()
        .match(/^(\d+)\s+(.+)$/)
      const hasPrice = checkIfInputHasPrice(sanitized)

      if (qtyProductMatch && !hasPrice && !isStockOp) {
        const productNameClean = qtyProductMatch[2]
          .split(/\s+(?:à|a|@|vente|prix)\b/i)[0]
          .trim()
        onWarning(
          `Le produit « ${productNameClean} » n'a pas été trouvé dans le catalogue. ` +
          `Précisez le prix (ex: ${sanitized} à 600) ou ajoutez-le au stock.`
        )
        return false
      }
    }

    // ── Étape 4 : Interception opération STOCK ─────────────────────────────
    const isMultiple = finalInput.includes(',') || finalInput.includes('+') ||
      (resolvedResult && resolvedResult.articles.length > 1)
    const isStockOp = (finalInput.match(/^(?:stock|achat)\s+/i) || selectedPen === 'green') && !isMultiple

    if (isStockOp) {
      const { qty, packaging, productName } = parseSimpleStockInput(finalInput)

      if (productName && productName !== 'transaction générale') {
        const offlineProducts = getOfflineProducts(shopId) || []
        const existing = offlineProducts.find(
          p => p.name.toLowerCase().trim() === productName.toLowerCase().trim()
        )
        const hasPrice = checkIfInputHasPrice(finalInput)

        if (existing && existing.unit_cost > 0) {
          if (!hasPrice) {
            // ── CAS A : Produit connu, pas de prix → confirmer avec tarifs mémorisés ──
            onShowStockConfirmation({
              product: existing,
              quantity: qty,
              packaging: packaging || existing.packaging_name || 'unité',
              multiplier: existing.multiplier || 1,
              unit: existing.unit || 'pièce',
              rawText: finalInput,
            })
            return false
          } else {
            // ── CAS B : Produit connu, prix écrit → vérifier l'écart ──────────────
            const matchPrice = finalInput.match(/(\d+)\s*(?:à|a|@)\s+(\d+)/i)
            if (matchPrice) {
              const enteredLotPrice = parseInt(matchPrice[2], 10)
              const expectedLotPrice = existing.unit_cost * (existing.multiplier || 1)
              if (Math.abs(enteredLotPrice - expectedLotPrice) > 5) {
                onShowPriceChangeDialog({
                  product: existing,
                  newLotPrice: enteredLotPrice,
                  oldLotPrice: expectedLotPrice,
                  rawText: finalInput,
                  penColor: 'green',
                })
                return false
              }
            }
          }
        } else if (!existing) {
          // ── CAS C : Nouveau produit sans prix → ouvre le wizard ───────────────
          if (!hasPrice) {
            const packDef = packaging ? defaultMultiplierForPackaging(packaging) : { multiplier: '1', unit: 'pièce' }
            onShowStockWizard({
              productName,
              quantity: qty,
              packaging: packaging || 'unité',
              multiplier: packDef.multiplier,
              unit: packDef.unit,
            })
            return false
          }
        }
      }
    }

    // ── Étape 5 : Soumission normale ──────────────────────────────────────
    await onSubmit(finalInput, selectedPen)
    return true
  }, [shopId, selectedPen, journalMenuItems, onSubmit, onShowStockConfirmation, onShowStockWizard, onShowPriceChangeDialog, onWarning])

  return { processInput }
}
