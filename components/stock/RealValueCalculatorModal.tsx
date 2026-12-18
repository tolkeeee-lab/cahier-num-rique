'use client'

import React, { useState, useMemo, useEffect } from 'react'
import {
  X,
  Calculator,
  Package,
  Coins,
  Check,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
} from 'lucide-react'
import {
  calculateInfallibleValuation,
  generateInfalliblePriceTiers,
  InfallibleTier,
} from '@/lib/stock/infallibleValuation'
import { formatPrice } from '@/lib/penUtils'
import { audioFeedback } from '@/lib/audioFeedback'
import { StockItem } from './types'

export interface RealValueCalculatorModalProps {
  isOpen: boolean
  onClose: () => void
  product?: StockItem | null
  onSaveProduct?: (updated: {
    multiplier: number
    unit_cost: number
    package_cost?: number
    unit_price: number
    current_stock: number
    wholesale_price?: number
    half_package_price?: number
    quarter_package_price?: number
    eighth_package_price?: number
    lot_quantity?: number
    lot_price?: number
  }) => Promise<void> | void
}

export function RealValueCalculatorModal({
  isOpen,
  onClose,
  product,
  onSaveProduct,
}: RealValueCalculatorModalProps) {
  // ── 4 Données Physiques du Commerçant ─────────────────────────────────────
  const [cartonCostInput, setCartonCostInput] = useState<string>('')
  const [multiplierInput, setMultiplierInput] = useState<string>('24')
  const [unitSalePriceInput, setUnitSalePriceInput] = useState<string>('')
  const [currentStockInput, setCurrentStockInput] = useState<string>('0')

  // Paliers personnalisés par l'utilisateur (stockés en string pour permettre d'effacer et retaper librement)
  const [customTierPrices, setCustomTierPrices] = useState<Record<string, string>>({})
  const [lotSizeInput, setLotSizeInput] = useState<string>('3')
  const [showTiersAccordion, setShowTiersAccordion] = useState<boolean>(true)
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)

  // Pré-remplissage dès l'ouverture avec le produit sélectionné
  useEffect(() => {
    if (!isOpen) return

    const initialMult = product?.multiplier && product.multiplier > 1 ? product.multiplier : 24
    const initialUnitCost = product?.unit_cost || 0
    const initialSalePrice = product?.unit_price || 0
    const initialStock = product?.current_stock ?? 0
    const savedPkgCost = (product as any)?.package_cost || 0
    const initialCartonCost = savedPkgCost > 0 ? savedPkgCost : (initialUnitCost > 0 ? initialUnitCost * initialMult : '')

    setMultiplierInput(String(initialMult))
    setUnitSalePriceInput(initialSalePrice > 0 ? String(initialSalePrice) : '')
    setCurrentStockInput(String(initialStock))
    setCartonCostInput(initialCartonCost ? String(initialCartonCost) : '')
    setLotSizeInput(product?.lot_quantity && product.lot_quantity > 1 ? String(product.lot_quantity) : '3')

    // Paliers existants
    const existing: Record<string, string> = {}
    if (product?.wholesale_price) existing.carton = String(product.wholesale_price)
    if (product?.half_package_price) existing.half = String(product.half_package_price)
    if (product?.quarter_package_price) existing.quarter = String(product.quarter_package_price)
    if ((product as any)?.eighth_package_price) existing.lot6 = String((product as any).eighth_package_price)
    if (product?.lot_price) existing.lot3 = String(product.lot_price)
    setCustomTierPrices(existing)
  }, [isOpen, product])

  // Conversion en nombres sécurisés
  const cartonCost = parseFloat(cartonCostInput) || 0
  const multiplier = Math.max(1, parseInt(multiplierInput) || 1)
  const unitSalePrice = parseFloat(unitSalePriceInput) || 0
  const currentStock = Math.max(0, parseFloat(currentStockInput) || 0)
  const lotSize = Math.max(0, parseInt(lotSizeInput) || 0)

  // ── Calculs Infaillibles ──────────────────────────────────────────────────
  const valuation = useMemo(() => {
    return calculateInfallibleValuation(cartonCost, multiplier, unitSalePrice, currentStock)
  }, [cartonCost, multiplier, unitSalePrice, currentStock])

  const autoTiers = useMemo(() => {
    return generateInfalliblePriceTiers(cartonCost, multiplier, unitSalePrice)
  }, [cartonCost, multiplier, unitSalePrice])

  // Paliers fusionnés avec les surcharges de l'utilisateur + vérification stricte de dégressivité
  const activeTiers: InfallibleTier[] = useMemo(() => {
    const rawUnitCost = multiplier > 0 ? cartonCost / multiplier : 0

    // Garantir la présence du palier Lot personnalisable même pour les produits à l'unité (multiplier = 1)
    const baseTiers = autoTiers.some(t => t.id === 'lot3')
      ? autoTiers
      : [
          ...autoTiers,
          {
            id: 'lot3' as const,
            label: `Lot de ${lotSize > 1 ? lotSize : 3} pièces`,
            pieces: lotSize > 1 ? lotSize : 3,
            suggestedPrice: unitSalePrice * (lotSize > 1 ? lotSize : 3),
            realCost: Math.round(rawUnitCost * (lotSize > 1 ? lotSize : 3)),
            netProfit: 0,
            marginPercent: 0,
            unitEquivalentPrice: unitSalePrice,
            isLoss: false,
            isInconsistent: false,
          },
        ]

    const merged = baseTiers.map(tier => {
      let effectiveTier = tier

      // Palier Lot personnalisable (taille libre : 2, 3, 4, 5, 6… ou 0 = pas de lot)
      if (tier.id === 'lot3') {
        if (lotSize <= 1) {
          return {
            ...tier,
            pieces: 0,
            label: 'Lot personnalisé (aucun)',
            realCost: 0,
            suggestedPrice: 0,
            netProfit: 0,
            marginPercent: 0,
            unitEquivalentPrice: 0,
            isLoss: false,
            isInconsistent: false,
          }
        }
        const customRealCost = Math.round(rawUnitCost * lotSize)
        const defaultLotPrice = lotSize === 3 ? tier.suggestedPrice : Math.round(lotSize * unitSalePrice)
        effectiveTier = {
          ...tier,
          pieces: lotSize,
          label: `Lot de ${lotSize} pièces`,
          realCost: customRealCost,
          suggestedPrice: defaultLotPrice,
          netProfit: defaultLotPrice - customRealCost,
          marginPercent: defaultLotPrice > 0 ? Math.round(((defaultLotPrice - customRealCost) / defaultLotPrice) * 100) : 0,
          unitEquivalentPrice: Math.round(defaultLotPrice / lotSize),
        }
      }

      const hasCustom = Object.prototype.hasOwnProperty.call(customTierPrices, effectiveTier.id)
      if (hasCustom) {
        const rawStr = customTierPrices[effectiveTier.id]
        const customPrice = rawStr === '' ? 0 : (parseFloat(rawStr) || 0)
        const profit = customPrice - effectiveTier.realCost
        const unitEq = effectiveTier.pieces > 0 ? Math.round(customPrice / effectiveTier.pieces) : 0
        return {
          ...effectiveTier,
          suggestedPrice: customPrice,
          netProfit: profit,
          marginPercent: customPrice > 0 ? Math.round((profit / customPrice) * 100) : 0,
          unitEquivalentPrice: unitEq,
          isLoss: customPrice > 0 && customPrice < effectiveTier.realCost,
          isInconsistent: customPrice > 0 && unitEq > unitSalePrice,
        }
      }
      return effectiveTier
    })

    // Vérifier qu'un plus gros palier n'est jamais plus cher à la pièce qu'un palier plus petit
    let prevUnitPrice = unitSalePrice || Infinity
    return merged.map((tier, idx) => {
      if (tier.pieces <= 0 || tier.suggestedPrice <= 0) {
        return { ...tier, isInconsistent: false }
      }
      const exactUnit = tier.suggestedPrice / tier.pieces
      const breaksDegressivity = idx > 0 && exactUnit > prevUnitPrice + 0.5
      if (exactUnit > 0) {
        prevUnitPrice = Math.min(prevUnitPrice, exactUnit)
      }
      return {
        ...tier,
        isInconsistent: tier.isInconsistent || breaksDegressivity,
      }
    })
  }, [autoTiers, customTierPrices, unitSalePrice, lotSize, cartonCost, multiplier])

  if (!isOpen) return null

  const handleTierPriceChange = (tierId: string, val: string) => {
    if (tierId === 'detail') {
      setUnitSalePriceInput(val)
    }
    setCustomTierPrices(prev => ({
      ...prev,
      [tierId]: val,
    }))
  }

  const handleApplyQuickMultiplier = (m: number) => {
    audioFeedback.playTick()
    setMultiplierInput(String(m))
  }

  const handleSave = async () => {
    audioFeedback.playInkStamp()
    setIsSubmitting(true)
    try {
      if (onSaveProduct) {
        const cartonTier = activeTiers.find(t => t.id === 'carton')
        const halfTier = activeTiers.find(t => t.id === 'half')
        const quarterTier = activeTiers.find(t => t.id === 'quarter')
        const lot6Tier = activeTiers.find(t => t.id === 'lot6')
        const lot3Tier = activeTiers.find(t => t.id === 'lot3')
        const detailTier = activeTiers.find(t => t.id === 'detail')
        const finalUnitPrice = (detailTier?.suggestedPrice && detailTier.suggestedPrice > 0) ? detailTier.suggestedPrice : unitSalePrice
        const lotPriceVal = lot3Tier?.suggestedPrice || 0
        // N'enregistrer un tarif lot que s'il existe vraiment (taille >= 2 et prix lot inférieur au tarif détail)
        const hasRealLot = Boolean(
          lotSize > 1 &&
          lotPriceVal > 0 &&
          (finalUnitPrice <= 0 || lotPriceVal < lotSize * finalUnitPrice)
        )

        await onSaveProduct({
          multiplier,
          unit_cost: valuation.unitCost,
          package_cost: cartonCost,
          unit_price: finalUnitPrice,
          current_stock: currentStock,
          wholesale_price: cartonTier?.suggestedPrice,
          half_package_price: halfTier?.suggestedPrice,
          quarter_package_price: quarterTier?.suggestedPrice,
          eighth_package_price: lot6Tier?.suggestedPrice,
          lot_quantity: hasRealLot ? lotSize : 0,
          lot_price: hasRealLot ? lotPriceVal : 0,
        })
      }
      onClose()
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-stone-950/50 backdrop-blur-xs transition-opacity duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="w-full sm:max-w-2xl bg-[#f5efe0] border-t sm:border border-[#e2d6be] rounded-t-2xl sm:rounded-2xl shadow-[0_20px_48px_-12px_rgba(28,25,23,0.28)] flex flex-col max-h-[94vh] sm:max-h-[90vh] overflow-hidden animate-in fade-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
      >
        {/* En-tête */}
        <div className="flex-shrink-0 flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-[#e2d6be] bg-[#faf5e8]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-700/10 border border-emerald-700/15 flex items-center justify-center text-emerald-800">
              <Calculator className="w-4 h-4" strokeWidth={1.5} />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-semibold tracking-[-0.015em] text-stone-900">
                Calculateur de valeur et tarification
              </h3>
              <p className="text-[11px] text-stone-500">
                {product?.name ? `Article : ${product.name}` : 'Rentabilité réelle et paliers dégressifs'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              audioFeedback.playTick()
              onClose()
            }}
            className="w-8 h-8 rounded-lg hover:bg-stone-200/70 text-stone-600 hover:text-stone-900 flex items-center justify-center transition-colors active:scale-[0.97] cursor-pointer"
            title="Fermer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Contenu défilant */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4">
          {/* 1. Les 4 chiffres clés */}
          <div className="bg-[#faf5e8] border border-[#e2d6be] rounded-2xl p-3.5 sm:p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-emerald-700" strokeWidth={1.5} />
                <span>Paramètres du carton</span>
              </span>
              <span className="text-[11px] font-mono text-stone-500 bg-white border border-stone-200 px-2 py-0.5 rounded-md">
                Arrondis FCFA
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Case 1 : Prix d'achat carton */}
              <div className="p-2.5 bg-white border border-stone-200 rounded-xl space-y-1.5">
                <label className="text-[11px] font-medium text-stone-700 flex items-center justify-between">
                  <span>1. Prix d&apos;achat carton</span>
                  <span className="text-stone-400">Fournisseur</span>
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={cartonCostInput}
                    onChange={(e) => setCartonCostInput(e.target.value)}
                    placeholder="Ex : 20000"
                    className="w-full pr-12 pl-3 py-1.5 bg-[#faf5e8]/60 border border-[#e2d6be] rounded-lg text-sm font-mono font-semibold text-stone-900 tabular-nums focus:outline-none focus:border-emerald-700"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono text-stone-400">
                    FCFA
                  </span>
                </div>
              </div>

              {/* Case 2 : Contenance du carton */}
              <div className="p-2.5 bg-white border border-stone-200 rounded-xl space-y-1.5">
                <label className="text-[11px] font-medium text-stone-700 flex items-center justify-between">
                  <span>2. Pièces par carton</span>
                  <span className="text-stone-400">Contenance</span>
                </label>
                <div className="flex gap-1.5 items-center">
                  <input
                    type="number"
                    min="1"
                    value={multiplierInput}
                    onChange={(e) => setMultiplierInput(e.target.value)}
                    placeholder="24"
                    className="w-16 flex-shrink-0 px-2 py-1.5 bg-[#faf5e8]/60 border border-[#e2d6be] rounded-lg text-sm font-mono font-semibold text-stone-900 tabular-nums focus:outline-none focus:border-emerald-700 text-center"
                  />
                  <div className="flex gap-1 flex-1 min-w-0 justify-end">
                    {[12, 24, 48, 50, 100].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => handleApplyQuickMultiplier(num)}
                        className={`px-1.5 py-1.5 rounded-lg text-[11px] font-mono tabular-nums font-medium border transition-colors active:scale-[0.97] cursor-pointer ${
                          multiplier === num
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-[#faf5e8] border-[#e2d6be] text-stone-700 hover:bg-[#efe6d1]'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Case 3 : Prix de vente détail */}
              <div className="p-2.5 bg-white border border-stone-200 rounded-xl space-y-1.5">
                <label className="text-[11px] font-medium text-stone-700 flex items-center justify-between">
                  <span>3. Prix vente détail (1 pc)</span>
                  <span className="text-emerald-700">Au comptoir</span>
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    step="25"
                    value={unitSalePriceInput}
                    onChange={(e) => setUnitSalePriceInput(e.target.value)}
                    placeholder="Ex : 500"
                    className="w-full pr-12 pl-3 py-1.5 bg-[#faf5e8]/60 border border-[#e2d6be] rounded-lg text-sm font-mono font-semibold text-stone-900 tabular-nums focus:outline-none focus:border-emerald-700"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono text-stone-400">
                    FCFA
                  </span>
                </div>
              </div>

              {/* Case 4 : Reste en rayon */}
              <div className="p-2.5 bg-white border border-stone-200 rounded-xl space-y-1.5">
                <label className="text-[11px] font-medium text-stone-700 flex items-center justify-between">
                  <span>4. Stock en rayon</span>
                  <span className="text-stone-400">Disponible</span>
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    value={currentStockInput}
                    onChange={(e) => setCurrentStockInput(e.target.value)}
                    placeholder="Ex : 24"
                    className="w-full pr-14 pl-3 py-1.5 bg-[#faf5e8]/60 border border-[#e2d6be] rounded-lg text-sm font-mono font-semibold text-stone-900 tabular-nums focus:outline-none focus:border-emerald-700"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono text-stone-400">
                    pièces
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 2. Indicateurs de rentabilité (repères couleurs métier francs et lisibles) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 bg-white border border-stone-300/90 rounded-xl space-y-1 shadow-2xs">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-stone-600">
                <span className="w-2 h-2 rounded-full bg-stone-500" />
                <span>Coût de revient</span>
              </div>
              <div className="text-base font-mono font-semibold text-stone-900 tabular-nums">
                {formatPrice(valuation.unitCost)}
              </div>
              <div className="text-[10px] text-stone-500">par pièce</div>
            </div>

            <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-xl space-y-1 shadow-2xs">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-900">
                <span className="w-2 h-2 rounded-full bg-emerald-600" />
                <span>Marge nette</span>
              </div>
              <div className="text-base font-mono font-semibold text-emerald-800 tabular-nums">
                +{formatPrice(valuation.unitMargin)}
              </div>
              <div className="inline-block text-[10px] text-emerald-800 bg-emerald-100 border border-emerald-200 px-1.5 py-0.5 rounded font-mono font-medium tabular-nums">
                {valuation.unitMarginPercent > 0 ? `+${valuation.unitMarginPercent} %` : '0 %'}
              </div>
            </div>

            <div className="p-3 bg-[#064e3b] text-white border border-[#064e3b] rounded-xl space-y-1 shadow-xs">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-200">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                <span>Bénéfice / carton</span>
              </div>
              <div className="text-base font-mono font-semibold text-white tabular-nums">
                +{formatPrice(valuation.cartonNetProfitDetail)}
              </div>
              <div className="text-[10px] text-emerald-200/90">si vendu au détail</div>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-300 rounded-xl space-y-1 shadow-2xs">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-blue-900">
                <span className="w-2 h-2 rounded-full bg-blue-600" />
                <span>Valeur en rayon</span>
              </div>
              <div className="text-base font-mono font-semibold text-blue-950 tabular-nums">
                {formatPrice(valuation.immobilizedPurchaseValue)}
              </div>
              <div className="text-[10px] text-blue-800 font-mono tabular-nums">
                {valuation.fullCartons > 0 ? `${valuation.fullCartons} ctn + ${valuation.loosePieces} pcs` : `${valuation.loosePieces} pcs`}
              </div>
            </div>
          </div>

          {/* Alerte vente à perte */}
          {unitSalePrice > 0 && unitSalePrice < valuation.unitCost && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs font-medium text-rose-800">
              <ShieldAlert className="w-4 h-4 flex-shrink-0 text-rose-600" strokeWidth={1.75} />
              <span>
                Vente à perte : votre prix ({formatPrice(unitSalePrice)}) est inférieur au coût d&apos;achat ({formatPrice(valuation.unitCost)}).
              </span>
            </div>
          )}

          {/* 3. Grille des paliers */}
          <div className="border border-[#e2d6be] rounded-2xl overflow-hidden bg-[#faf5e8]">
            <button
              type="button"
              onClick={() => {
                audioFeedback.playTick()
                setShowTiersAccordion(!showTiersAccordion)
              }}
              className="w-full flex items-center justify-between p-3.5 bg-[#faf5e8] text-left border-b border-[#e2d6be] hover:bg-[#efe6d1]/60 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-emerald-700" strokeWidth={1.5} />
                <span className="text-xs sm:text-sm font-semibold text-stone-900">
                  Grille des paliers dégressifs ({activeTiers.length} paliers)
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-stone-600 font-medium">
                <span>{showTiersAccordion ? 'Masquer' : 'Afficher'}</span>
                {showTiersAccordion ? <ChevronUp className="w-4 h-4" strokeWidth={1.5} /> : <ChevronDown className="w-4 h-4" strokeWidth={1.5} />}
              </div>
            </button>

            {showTiersAccordion && (
              <div className="p-3.5 space-y-2.5 bg-white">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className="text-[11px] text-stone-500">
                    Saisissez librement votre prix sur chaque palier, ou utilisez le calcul automatique.
                  </p>
                  {Object.keys(customTierPrices).length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        audioFeedback.playTick()
                        setCustomTierPrices({})
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#faf5e8] hover:bg-[#efe6d1] border border-[#e2d6be] text-stone-800 text-[11px] font-medium cursor-pointer transition-colors active:scale-[0.97]"
                    >
                      Recalculer auto
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {activeTiers.map((tier) => (
                    <div
                      key={tier.id}
                      className={`flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 p-2.5 rounded-xl border transition-colors ${
                        tier.isLoss
                          ? 'bg-rose-50 border-rose-200 text-rose-900'
                          : tier.isInconsistent
                          ? 'bg-amber-50/80 border-amber-300 text-amber-950'
                          : tier.id === 'carton'
                          ? 'bg-[#faf5e8] border-[#e2d6be]'
                          : 'bg-white border-stone-200'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        {tier.id === 'lot3' ? (
                          <input
                            type="number"
                            min="0"
                            max={multiplier}
                            value={lotSizeInput}
                            onChange={(e) => setLotSizeInput(e.target.value)}
                            title="Nombre de pièces du lot (0 = pas de lot)"
                            className="w-9 h-7 rounded-lg border border-amber-300 bg-amber-50 text-center text-[11px] font-semibold font-mono tabular-nums text-amber-950 focus:outline-none focus:border-emerald-700"
                          />
                        ) : (
                          <div
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center text-[11px] font-semibold font-mono tabular-nums ${
                              tier.id === 'carton'
                                ? 'bg-[#064e3b] border-[#064e3b] text-white'
                                : tier.id === 'half' || tier.id === 'quarter'
                                ? 'bg-amber-100 border-amber-300 text-amber-950'
                                : tier.id === 'detail'
                                ? 'bg-blue-50 border-blue-200 text-blue-900'
                                : 'bg-[#f5efe0] border-[#e2d6be] text-stone-800'
                            }`}
                          >
                            {tier.pieces}
                          </div>
                        )}
                        <div>
                          <div className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                            <span>{tier.label}</span>
                            {tier.id === 'lot3' && (
                              <span className="text-[10px] font-normal text-stone-400">(0 = aucun)</span>
                            )}
                            {tier.isLoss && (
                              <span className="px-1.5 py-0.5 bg-rose-100 text-rose-800 text-[10px] font-medium rounded">
                                À perte
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-stone-500 font-mono tabular-nums">
                            {tier.pieces > 0 ? `Coût réel : ${formatPrice(tier.realCost)}` : 'Aucun tarif lot actif'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3">
                        <div className="text-right">
                          <div className={`text-[11px] font-mono font-medium tabular-nums ${tier.netProfit < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                            {tier.netProfit >= 0 ? '+' : ''}{formatPrice(tier.netProfit)} ({tier.marginPercent} %)
                          </div>
                          <div className="text-[10px] text-stone-500 font-mono tabular-nums">
                            ~{formatPrice(tier.unitEquivalentPrice)}/pc
                          </div>
                        </div>

                        <div className="relative w-28">
                          <input
                            type="number"
                            step="25"
                            value={
                              Object.prototype.hasOwnProperty.call(customTierPrices, tier.id)
                                ? customTierPrices[tier.id]
                                : (tier.suggestedPrice || '')
                            }
                            onChange={(e) => handleTierPriceChange(tier.id, e.target.value)}
                            className="w-full pl-2 pr-7 py-1.5 bg-[#faf5e8]/60 border border-[#e2d6be] rounded-lg text-xs font-mono font-semibold text-stone-900 tabular-nums focus:outline-none focus:border-emerald-700 text-right"
                          />
                          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-stone-400">
                            F
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Pied de page */}
        <div className="flex-shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-t border-[#e2d6be] bg-[#faf5e8]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white hover:bg-stone-50 border border-stone-200 text-stone-700 rounded-xl text-xs font-medium transition-colors active:scale-[0.97] cursor-pointer"
          >
            Annuler
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={isSubmitting || unitSalePrice <= 0}
            className="flex-1 max-w-xs flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs sm:text-sm font-semibold transition-[background-color,transform] duration-150 active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-[inset_0_1px_0_0_rgba(255,255,255,0.16)]"
          >
            <Check className="w-4 h-4" strokeWidth={2} />
            <span>Enregistrer la tarification</span>
          </button>
        </div>
      </div>
    </div>
  )
}
