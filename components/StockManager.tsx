'use client'

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { StockAlertBanner } from '@/components/stock/StockAlertBanner'
import { StockToolbar, StockSortOption } from '@/components/stock/StockToolbar'
import { StockTable, ProductPerformanceStats } from '@/components/stock/StockTable'
import { ProductModal } from '@/components/stock/ProductModal'
import { RestockAdvisorModal } from '@/components/stock/RestockAdvisorModal'
import { ProductMergeModal } from '@/components/stock/ProductMergeModal'
import { SmartProductQuickAdd, FinancialImpactOption } from '@/components/stock/SmartProductQuickAdd'
import { RealValueCalculatorModal } from '@/components/stock/RealValueCalculatorModal'
import { ExpressAdjustmentModal } from '@/components/stock/ExpressAdjustmentModal'
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal'
import { StockFormState } from '@/components/stock/types'
import { getItemPurchaseValue, formatPrice } from '@/components/stock/stockUtils'
import { CheckCircle2, History, Package, Plus, Tag, TrendingUp, Wallet, X } from 'lucide-react'
import { exportProductsToCSV } from '@/lib/exportUtils'
import {
  clearOfflineProducts,
  saveOfflineProduct,
  markProductAsSynced,
  deleteOfflineProduct,
  getOfflineSales,
  getOfflineProducts,
  replaceOfflineProducts,
  saveOfflineSale,
  markAsSynced,
  generateOfflineId,
  OfflineSale,
  getOfflineShoppingList,
  saveOfflineShoppingItem,
} from '@/lib/offlineDb'
import { getTodayDateString } from '@/lib/dateUtils'
import { audioFeedback } from '@/lib/audioFeedback'
import { findDuplicateCandidates } from '@/lib/productUtils'
import { broadcastInstantSync } from '@/lib/realtimeSync'
import type { OfflineShoppingItem } from '@/lib/indexedDb'

interface Product {
  id: string
  name: string
  initial_stock: number
  current_stock?: number
  alert_threshold: number
  unit_cost: number
  unit_price: number
  category?: string
  unit?: string
  multiplier?: number
  packaging_name?: string
  lot_quantity?: number
  lot_price?: number
  barcode?: string
  trade_type?: 'retail' | 'semi_wholesale' | 'wholesale'
  wholesale_price?: number
  half_package_price?: number
  quarter_package_price?: number
  package_cost?: number
  shop_id?: string
  stock_tracked?: boolean
}

interface StockManagerProps {
  shopId?: string
  isEmployee?: boolean
  sales?: Array<{
    type?: string
    status?: string
    pen_color?: string
    date?: string
    created_at?: string
    notes?: string
    total?: number
    total_amount?: number
    paid?: number
    debt?: number
    articles?: Array<{
      name?: string
      quantity?: number
      unit_price?: number
      pieces_count?: number
    }>
  }>
  onError?: (err: string) => void
}

const defaultFormData: StockFormState = {
  name: '',
  initial_stock: 0,
  unit_cost: 0,
  unit_price: 0,
  alert_threshold: 5,
  category: 'Divers',
  unit: 'unité',
  multiplier: 1,
  packaging_name: '',
  lot_quantity: 0,
  lot_price: 0,
  barcode: '',
  trade_type: 'retail',
}

export function StockManager({
  shopId = '',
  isEmployee = false,
  sales,
  onError,
}: StockManagerProps) {
  const [products, setProducts] = useState<Product[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('TOUT')
  const [isLowStockOnly, setIsLowStockOnly] = useState(false)
  const [periodFilter, setPeriodFilter] = useState<'all' | 'month' | '7d' | 'today'>('all')
  const [sortBy, setSortBy] = useState<StockSortOption>('default')
  const [addedToShoppingCount, setAddedToShoppingCount] = useState<number | null>(null)

  // State pour ProductModal
  const [isProductModalOpen, setIsProductModalOpen] = useState(false)
  const [isRestockModalOpen, setIsRestockModalOpen] = useState(false)
  const [isMergeModalOpen, setIsMergeModalOpen] = useState(false)
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false)
  const [calculatorProduct, setCalculatorProduct] = useState<Product | null>(null)
  const [showBarcodeScannerModal, setShowBarcodeScannerModal] = useState(false)
  const [activePairIndex, setActivePairIndex] = useState(0)
  const [merging, setMerging] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [formData, setFormData] = useState<StockFormState>(defaultFormData)
  const [saving, setSaving] = useState(false)
  const [deductPastSales, setDeductPastSales] = useState(false)

  // États pour l'Ajustement Express (Casse, Perte, Conso perso, Achat carton)
  const [expressItem, setExpressItem] = useState<any | null>(null)
  const [expressType, setExpressType] = useState<'in' | 'out'>('out')
  const [expressQty, setExpressQty] = useState<number>(1)
  const [expressReason, setExpressReason] = useState<string>('damage')
  const [expressUnitCost, setExpressUnitCost] = useState<string>('')
  const [expressNotes, setExpressNotes] = useState<string>('')
  const [isAdjustingExpress, setIsAdjustingExpress] = useState<boolean>(false)

  // Références anti-rebond par produit pour ajustements de stock sur réseaux instables
  const debounceTimersRef = useRef<Map<string, NodeJS.Timeout>>(new Map())
  const productsRef = useRef<Product[]>(products)

  useEffect(() => {
    return () => {
      debounceTimersRef.current.forEach((t) => clearTimeout(t))
      debounceTimersRef.current.clear()
    }
  }, [])

  useEffect(() => {
    productsRef.current = products
  }, [products])

  const loadStock = useCallback(async () => {
    if (!shopId) return
    try {
      const res = await fetch('/api/stock', {
        headers: { 'x-shop-id': shopId },
      })
      if (res.ok) {
        const data = await res.json()
        const prods = data.products || []
        setProducts(prods)
        if (prods.length > 0) {
          replaceOfflineProducts(shopId, prods as any)
        }
        return
      }
      // Si la réponse n'est pas ok, repli sur le cache local
      const local = getOfflineProducts(shopId)
      if (local && local.length > 0) setProducts(local as any)
    } catch (err: any) {
      console.warn('Erreur chargement stock distant, repli sur le stockage local:', err)
      const local = getOfflineProducts(shopId)
      if (local && local.length > 0) {
        setProducts(local as any)
      } else if (onError) {
        onError(err.message)
      }
    }
  }, [shopId, onError])

  useEffect(() => {
    loadStock()
  }, [loadStock])

  useEffect(() => {
    const handleStockUpdate = () => {
      loadStock()
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('cahier_stock_updated', handleStockUpdate)
      return () => window.removeEventListener('cahier_stock_updated', handleStockUpdate)
    }
  }, [loadStock])

  const handleOpenAddModal = () => {
    const input = document.getElementById('smart-product-quick-add-input') as HTMLInputElement | null
    if (input) {
      input.scrollIntoView({ behavior: 'smooth', block: 'center' })
      input.focus()
    }
  }

  const handleCreateFromUntracked = (item: { name: string; lastSalePrice: number }) => {
    setEditingProduct(null)
    setFormData({
      ...defaultFormData,
      name: item.name,
      unit_price: item.lastSalePrice || 0,
    })
    setIsProductModalOpen(true)
  }

  const handleOpenEditModal = (p: Product) => {
    setEditingProduct(p)
    const currentOrInitial = p.current_stock ?? p.initial_stock ?? 0
    setFormData({
      name: p.name,
      initial_stock: currentOrInitial,
      unit_cost: p.unit_cost || 0,
      unit_price: p.unit_price || 0,
      alert_threshold: p.alert_threshold || 5,
      category: p.category || 'Divers',
      unit: p.unit || 'unité',
      multiplier: p.multiplier || 1,
      packaging_name: p.packaging_name || '',
      lot_quantity: p.lot_quantity || 0,
      lot_price: p.lot_price || 0,
      barcode: p.barcode || '',
      trade_type: p.trade_type || (
        (p.lot_quantity && p.lot_quantity > 1) || p.packaging_name === 'pack' || p.packaging_name === 'fardeau'
          ? 'semi_wholesale'
          : (p.multiplier && p.multiplier > 1) || p.unit === 'carton' || p.unit === 'sac' || p.packaging_name === 'carton' || p.packaging_name === 'sac'
          ? 'wholesale'
          : 'retail'
      ),
    })
    setIsProductModalOpen(true)
  }

  const handleSaveProduct = async () => {
    setSaving(true)
    try {
      const stockVal = Number(formData.initial_stock) || 0
      const body = {
        id: editingProduct?.id,
        name: formData.name,
        initial_stock: stockVal,
        current_stock: stockVal,
        unit_cost: Number(formData.unit_cost) || 0,
        unit_price: Number(formData.unit_price) || 0,
        alert_threshold: Number(formData.alert_threshold) || 5,
        category: formData.category,
        unit: formData.unit,
        multiplier: Number(formData.multiplier) || 1,
        packaging_name: formData.packaging_name || '',
        lot_quantity: Number(formData.lot_quantity) || 0,
        lot_price: Number(formData.lot_price) || 0,
        barcode: formData.barcode?.trim() || undefined,
        trade_type: formData.trade_type,
      }

      const finalProduct: Product = {
        ...body,
        id: editingProduct?.id || `stk_${Date.now()}`,
        shop_id: shopId,
        stock_tracked: true,
        current_stock: stockVal,
      }

      // 1. Sauvegarde locale immédiate (Offline-First garanti même sans réseau)
      saveOfflineProduct(shopId, finalProduct as any)

      // 2. Mise à jour optimiste immédiate dans la liste affichée
      setProducts(prev => {
        const targetId = editingProduct?.id || finalProduct.id
        const index = prev.findIndex(p => p.id === targetId || (editingProduct && p.name.toLowerCase() === editingProduct.name.toLowerCase()))
        if (index >= 0) {
          const next = [...prev]
          next[index] = { ...next[index], ...finalProduct, current_stock: stockVal }
          return next
        }
        return [finalProduct, ...prev]
      })

      setIsProductModalOpen(false)
      setEditingProduct(null)

      // 3. Synchronisation serveur en arrière-plan si réseau disponible
      try {
        const res = await fetch('/api/stock', {
          method: editingProduct ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json', 'x-shop-id': shopId },
          body: JSON.stringify(body),
        })
        if (res.ok) {
          const savedData = await res.json()
          if (savedData?.product) {
            const syncedProd: Product = {
              ...finalProduct,
              ...savedData.product,
              current_stock: savedData.product.current_stock ?? savedData.product.initial_stock ?? stockVal,
            }
            saveOfflineProduct(shopId, syncedProd as any)
            setProducts(prev => prev.map(p =>
              p.id === finalProduct.id || p.id === syncedProd.id ? syncedProd : p
            ))
          }
        }
      } catch (netErr) {
        console.warn('Mode hors-ligne : produit enregistré localement, synchronisation en attente.', netErr)
      }

      if (typeof window !== 'undefined') {
        broadcastInstantSync(shopId, 'stock')
      }
      } catch (err) {
      console.error('Erreur sauvegarde produit:', err)
    } finally {
      setSaving(false)
    }
  }

  // Gestion de la détection de code-barres caméra
  const handleBarcodeDetected = (codeOrText: string) => {
    setShowBarcodeScannerModal(false)
    const cleanCode = codeOrText.trim()
    if (!cleanCode) return

    // 1. Chercher si un produit en stock a déjà ce code-barres
    const foundByBarcode = products.find(p => p.barcode && p.barcode.trim() === cleanCode)
    if (foundByBarcode) {
      setSearchQuery(foundByBarcode.name)
      audioFeedback.playInkStamp()
      return
    }

    // 2. Chercher par nom si le texte scanné correspond à un produit connu
    const foundByName = products.find(p => p.name.toLowerCase().trim() === cleanCode.toLowerCase())
    if (foundByName) {
      setSearchQuery(foundByName.name)
      audioFeedback.playInkStamp()
      return
    }

    // 3. Produit inconnu : filtrer la liste avec le code pour faciliter l'ajout
    setSearchQuery(cleanCode)
    audioFeedback.playTick()
  }

  // Association rapide d'un code-barres à un produit existant
  const handleAssociateBarcode = (productId: string, barcode: string) => {
    const target = products.find(p => p.id === productId)
    if (!target) return
    const updated = { ...target, barcode }
    setProducts(prev => prev.map(p => p.id === productId ? updated : p))
    saveOfflineProduct(shopId, updated as any)
    try {
      fetch('/api/stock', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-shop-id': shopId },
        body: JSON.stringify({ id: productId, barcode }),
      }).catch(() => {})
    } catch {}
    setShowBarcodeScannerModal(false)
    audioFeedback.playInkStamp()
  }

  // Ajout rapide magique (1 phrase) avec détection de réapprovisionnement automatique et liaison trésorerie
  const handleSmartAddProduct = async (
    productData: StockFormState,
    existingIdToRestock?: string,
    financialImpact?: FinancialImpactOption
  ) => {
    try {
      const existing = existingIdToRestock ? products.find(p => p.id === existingIdToRestock) : null
      const currentStock = existing ? (existing.current_stock ?? existing.initial_stock ?? 0) : 0
      const addedStock = Number(productData.initial_stock) || 0
      const newTotalStock = existing ? currentStock + addedStock : addedStock

      const body = {
        id: existing?.id,
        name: productData.name,
        initial_stock: newTotalStock,
        current_stock: newTotalStock,
        unit_cost: Number(productData.unit_cost) || (existing?.unit_cost || 0),
        package_cost: Number(productData.package_cost) || (existing?.package_cost || 0),
        unit_price: Number(productData.unit_price) || (existing?.unit_price || 0),
        alert_threshold: Number(productData.alert_threshold) || (existing?.alert_threshold || 5),
        category: productData.category || existing?.category || 'Divers',
        unit: productData.unit || existing?.unit || 'unité',
        multiplier: Number(productData.multiplier) || (existing?.multiplier || 1),
        packaging_name: productData.packaging_name || existing?.packaging_name || '',
        lot_quantity: Number(productData.lot_quantity) || (existing?.lot_quantity || 0),
        lot_price: Number(productData.lot_price) || (existing?.lot_price || 0),
        trade_type: productData.trade_type || existing?.trade_type || 'retail',
        wholesale_price: productData.wholesale_price || existing?.wholesale_price || 0,
        half_package_price: productData.half_package_price || existing?.half_package_price || 0,
        quarter_package_price: productData.quarter_package_price || existing?.quarter_package_price || 0,
      }

      const finalProduct: Product = {
        ...body,
        id: existing?.id || `stk_${Date.now()}`,
        shop_id: shopId,
        stock_tracked: true,
        current_stock: newTotalStock,
      }

      // 1. Sauvegarde locale immédiate (Offline-First)
      saveOfflineProduct(shopId, finalProduct as any)

      // 2. Mise à jour optimiste immédiate dans la liste affichée
      setProducts(prev => {
        const targetId = existing?.id || finalProduct.id
        const index = prev.findIndex(p => p.id === targetId || p.name.toLowerCase() === finalProduct.name.toLowerCase())
        if (index >= 0) {
          const next = [...prev]
          next[index] = { ...next[index], ...finalProduct, current_stock: newTotalStock }
          return next
        }
        return [finalProduct, ...prev]
      })

      // 3. Liaison automatique Trésorerie : Sortie de Caisse ou Crédit Fournisseur
      if (financialImpact && financialImpact.type !== 'none' && financialImpact.amount > 0) {
        const isCredit = financialImpact.type === 'supplier_credit'
        const supplier = financialImpact.supplierName?.trim() || 'Fournisseur Grossiste'
        const now = new Date()

        const finSale: OfflineSale = {
          id: generateOfflineId(),
          shop_id: shopId,
          date: getTodayDateString(),
          time: now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
          client: supplier,
          articles: [
            {
              name: productData.name,
              quantity: productData.packages_count || productData.initial_stock,
              unit_price:
                productData.multiplier > 1 && productData.package_cost
                  ? productData.package_cost
                  : productData.unit_cost,
              category: productData.category || 'Approvisionnement',
              packaging_type: productData.multiplier > 1 ? 'carton' : 'unit',
              pieces_count: productData.initial_stock,
            },
          ],
          total: financialImpact.amount,
          paid: isCredit ? 0 : financialImpact.amount,
          debt: isCredit ? financialImpact.amount : 0,
          status: isCredit ? 'debt' : 'paid',
          type: isCredit ? 'purchase_credit' : 'purchase_cash',
          pen_color: isCredit ? 'purple' : 'green',
          notes: isCredit
            ? `Achat Crédit Fournisseur (${supplier}) : ${productData.name} (${productData.initial_stock} pcs)`
            : `Achat Stock Cash : ${productData.name} (${productData.initial_stock} pcs)`,
          category: 'Approvisionnement Stock',
          created_at: now.toISOString(),
          is_synced: false,
        }

        saveOfflineSale(shopId, finSale)

        try {
          fetch('/api/sales', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-shop-id': shopId },
            body: JSON.stringify({
              id: finSale.id,
              created_at: finSale.created_at,
              date: finSale.date,
              time: finSale.time,
              text: finSale.notes,
              penColor: finSale.pen_color,
              pen_color: finSale.pen_color,
              type: finSale.type,
              shop_id: shopId,
              overrideData: {
                id: finSale.id,
                date: finSale.date,
                time: finSale.time,
                client: finSale.client,
                client_name: finSale.client,
                articles: finSale.articles,
                total: finSale.total,
                total_amount: finSale.total,
                paid: finSale.paid,
                paid_amount: finSale.paid,
                debt: finSale.debt,
                debt_amount: finSale.debt,
                status: finSale.status,
                notes: finSale.notes,
                category: finSale.category,
                created_at: finSale.created_at,
              },
            }),
          })
            .then((res) => {
              if (res.ok) markAsSynced(shopId, finSale.id)
            })
            .catch(() => {})
        } catch {}

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('cahier_sale_created'))
          window.dispatchEvent(new CustomEvent('cahier_sales_updated'))
        }
      }

      // 4. Synchronisation serveur du produit puis notification
      try {
        const res = await fetch('/api/stock', {
          method: existing ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json', 'x-shop-id': shopId },
          body: JSON.stringify(body),
        })
        if (res.ok) {
          const savedData = await res.json()
          if (savedData?.product) {
            const syncedProd: Product = {
              ...finalProduct,
              ...savedData.product,
              current_stock: savedData.product.current_stock ?? savedData.product.initial_stock ?? newTotalStock,
            }
            markProductAsSynced(shopId, finalProduct.id, syncedProd)
            setProducts(prev => prev.map(p =>
              p.id === finalProduct.id || p.id === syncedProd.id || p.name.toLowerCase() === syncedProd.name.toLowerCase()
                ? syncedProd
                : p
            ))
          }
        }
      } catch (netErr) {
        console.warn('Mode hors-ligne : produit enregistré localement, synchronisation en attente.', netErr)
      }

      if (typeof window !== 'undefined') {
        broadcastInstantSync(shopId, 'stock')
      }
    } catch (err) {
      console.error('Erreur ajout rapide produit:', err)
      if (onError && err instanceof Error) onError(err.message)
    }
  }

  // Ajustement optimiste fluide avec debounce anti-rebond et ref synchronisée
  const handleAdjustStock = useCallback((id: string, delta: number) => {
    const currentProds = productsRef.current
    const targetProd = currentProds.find(p => p.id === id)
    if (!targetProd) return

    const curr = targetProd.current_stock ?? targetProd.initial_stock ?? 0
    const nextStock = Math.max(0, curr + delta)
    const updatedProd = { ...targetProd, current_stock: nextStock }

    // 1. Mise à jour immédiate de la ref et du state
    productsRef.current = productsRef.current.map(p => p.id === id ? updatedProd : p)
    setProducts(prev => prev.map(p => p.id === id ? updatedProd : p))

    // 2. Sauvegarde immédiate dans le cache local
    saveOfflineProduct(shopId, updatedProd as any)
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cahier_stock_updated'))
    }

    // 3. Debounce individuel par produit pour éviter l'écrasement multi-articles
    const existingTimer = debounceTimersRef.current.get(id)
    if (existingTimer) {
      clearTimeout(existingTimer)
    }

    const timer = setTimeout(async () => {
      debounceTimersRef.current.delete(id)
      const latestProd = productsRef.current.find(p => p.id === id)
      const stockToSend = latestProd?.current_stock ?? nextStock
      try {
        await fetch('/api/stock', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', 'x-shop-id': shopId },
          body: JSON.stringify({ id, name: targetProd.name, current_stock: stockToSend }),
        })
      } catch (err) {
        console.warn('Mode hors-ligne : ajustement stock enregistré localement.', err)
      }
    }, 400)

    debounceTimersRef.current.set(id, timer)
  }, [shopId])

  const handleOpenExpressAdjustment = (product: Product, type: 'in' | 'out') => {
    setExpressItem(product)
    setExpressType(type)
    setExpressQty(1)
    setExpressReason(type === 'in' ? 'purchase' : 'damage')
    setExpressUnitCost(product.unit_cost ? String(product.unit_cost) : '')
    setExpressNotes('')
  }

  const handleSubmitExpressAdjustment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!expressItem || expressQty <= 0) return
    setIsAdjustingExpress(true)

    try {
      const isOut = expressType === 'out'
      const delta = isOut ? -expressQty : expressQty
      const currentStock = expressItem.current_stock ?? expressItem.initial_stock ?? 0
      const nextStock = Math.max(0, currentStock + delta)
      const costNum = parseFloat(expressUnitCost) || expressItem.unit_cost || 0

      // 1. Calcul du stock exact après ajustement
      const updatedProduct = { ...expressItem, current_stock: nextStock }

      // 2. Création de l'écriture comptable correspondante
      let saleType = 'stock_in'
      let penColor = 'green'
      let totalAmount = 0
      let paidAmount = 0

      if (isOut) {
        if (expressReason === 'personal_use') {
          saleType = 'personal_use'
          penColor = 'red'
        } else {
          saleType = 'stock_damage'
          penColor = 'red'
        }
      } else {
        if (expressReason === 'purchase') {
          saleType = 'purchase_cash'
          penColor = 'green'
          totalAmount = Math.round(costNum * expressQty)
          paidAmount = totalAmount
        } else {
          saleType = 'stock_in'
          penColor = 'green'
        }
      }

      const todayIso = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Africa/Porto-Novo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
      const currentTime = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Porto-Novo', hour: '2-digit', minute: '2-digit' }).format(new Date())

      const reasonLabel = expressReason === 'purchase'
        ? 'Achat / Reconstitution de stock'
        : expressReason === 'damage'
        ? 'Casse / Perte / Produit périmé'
        : expressReason === 'personal_use'
        ? 'Consommation personnelle / Équipe'
        : 'Ajustement d\'inventaire'

      const noteFull = `${reasonLabel} : ${expressItem.name} x${expressQty}${expressNotes ? ` (${expressNotes})` : ''}`

      const offlineSaleRecord: OfflineSale = {
        id: generateOfflineId(),
        shop_id: shopId,
        date: todayIso,
        time: currentTime,
        client: isOut ? (expressReason === 'personal_use' ? 'Consommation interne' : 'Avarie / Perte') : 'Fournisseur Stock',
        total: totalAmount,
        paid: paidAmount,
        debt: 0,
        status: 'paid',
        type: saleType,
        pen_color: penColor,
        notes: noteFull,
        category: expressItem.category || 'Stock',
        articles: [{
          name: expressItem.name,
          quantity: expressQty,
          unit_price: costNum || expressItem.unit_price || 0,
          category: expressItem.category
        }],
        created_at: new Date().toISOString(),
        is_synced: false
      }

      saveOfflineSale(shopId, offlineSaleRecord)

      // Appliquer le stock exact APRÈS saveOfflineSale pour éviter toute double déduction locale
      saveOfflineProduct(shopId, updatedProduct as any)
      setProducts(prev => prev.map(p => p.id === expressItem.id ? updatedProduct : p))
      productsRef.current = productsRef.current.map(p => p.id === expressItem.id ? updatedProduct : p)

      // Déclenchement des événements réactifs
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('cahier_stock_updated'))
        window.dispatchEvent(new CustomEvent('cahier_sales_updated'))
      }

      try {
        audioFeedback.playInkStamp()
      } catch {}

      // 3. Synchronisation distante non-bloquante
      fetch('/api/stock', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-shop-id': shopId },
        body: JSON.stringify({ id: expressItem.id, name: expressItem.name, current_stock: nextStock }),
      }).catch(err => console.warn('Sync stock hors ligne:', err))

      if (totalAmount > 0 || isOut) {
        fetch('/api/sales', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-shop-id': shopId },
          body: JSON.stringify({
            id: offlineSaleRecord.id,
            created_at: offlineSaleRecord.created_at,
            date: offlineSaleRecord.date,
            time: offlineSaleRecord.time,
            text: noteFull,
            shop_id: shopId,
            type: saleType,
            penColor: penColor,
            pen_color: penColor,
            overrideData: {
              id: offlineSaleRecord.id,
              date: offlineSaleRecord.date,
              time: offlineSaleRecord.time,
              articles: [{ name: expressItem.name, quantity: expressQty, unit_price: costNum }],
              total: totalAmount,
              total_amount: totalAmount,
              paid: paidAmount,
              paid_amount: paidAmount,
              debt: 0,
              debt_amount: 0,
              client: offlineSaleRecord.client,
              client_name: offlineSaleRecord.client,
              category: expressItem.category || 'Stock',
              type: saleType,
              notes: noteFull,
              created_at: offlineSaleRecord.created_at,
            },
            notes: noteFull
          })
        })
          .then((res) => {
            if (res.ok) markAsSynced(shopId, offlineSaleRecord.id)
          })
          .catch(err => console.warn('Sync vente ajustement hors ligne:', err))
      }

      setExpressItem(null)
    } catch (err: any) {
      console.error('Erreur ajustement express:', err)
      if (onError) onError(err.message)
    } finally {
      setIsAdjustingExpress(false)
    }
  }

  const handleDeleteProduct = async (id: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== id))
    deleteOfflineProduct(shopId, id)
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cahier_stock_updated'))
    }
    try {
      await fetch(`/api/stock?id=${id}`, {
        method: 'DELETE',
        headers: { 'x-shop-id': shopId },
      })
    } catch (err) {
      console.error('Erreur suppression produit distante:', err)
    }
  }

  const handleClearAllStock = async () => {
    if (!window.confirm('Êtes-vous certain de vouloir supprimer TOUS les produits du stock ? Cette action est irréversible et remettra le stock à zéro.')) {
      return
    }
    setProducts([])
    clearOfflineProducts(shopId)
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cahier_stock_updated'))
    }
    try {
      await fetch('/api/stock?all=true', {
        method: 'DELETE',
        headers: { 'x-shop-id': shopId },
      })
    } catch (err) {
      console.error('Erreur reset stock:', err)
    }
  }

  const handleOpenCalculator = (prod?: Product) => {
    setCalculatorProduct(prod || products[0] || null)
    setIsCalculatorOpen(true)
  }

  const handleSaveCalculator = async (updated: any) => {
    if (!calculatorProduct) return
    const updatedProd: Product = {
      ...calculatorProduct,
      ...updated,
    }

    // 1. Sauvegarde locale
    saveOfflineProduct(shopId, updatedProd as any)

    // 2. Mise à jour de la liste
    setProducts((prev) => prev.map((p) => (p.id === calculatorProduct.id ? updatedProd : p)))

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cahier_stock_updated'))
    }

    // 3. Sync distante
    try {
      await fetch('/api/stock', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-shop-id': shopId },
        body: JSON.stringify(updatedProd),
      })
    } catch (err) {
      console.warn('Mode hors-ligne : tarification enregistrée localement', err)
    }

    setIsCalculatorOpen(false)
  }

  // ── Valeurs mémorisées (Zero lag sur mobile) ──
  const categories = useMemo(() => {
    return Array.from(new Set(products.map((p) => p.category || 'Divers')))
  }, [products])

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (searchQuery.trim() && !p.name.toLowerCase().includes(searchQuery.toLowerCase())) {
        return false
      }
      if (categoryFilter !== 'TOUT' && (p.category || 'Divers') !== categoryFilter) {
        return false
      }
      if (isLowStockOnly) {
        const curr = p.current_stock ?? p.initial_stock ?? 0
        if (curr > (p.alert_threshold ?? 5)) return false
      }
      return true
    })
  }, [products, searchQuery, categoryFilter, isLowStockOnly])

  const lowStockCount = useMemo(() => {
    return products.filter((p) => {
      const curr = p.current_stock ?? p.initial_stock ?? 0
      return curr > 0 && curr <= (p.alert_threshold ?? 5)
    }).length
  }, [products])

  const outOfStockCount = useMemo(() => {
    return products.filter((p) => {
      const curr = p.current_stock ?? p.initial_stock ?? 0
      return curr <= 0
    }).length
  }, [products])

  const handleAddLowStockToShoppingList = () => {
    if (!shopId) return
    const lowStockProds = products.filter(p => {
      const curr = p.current_stock ?? p.initial_stock ?? 0
      return curr <= (p.alert_threshold ?? 5)
    })
    if (lowStockProds.length === 0) return

    const existingShopping = getOfflineShoppingList(shopId)
    let added = 0

    for (const p of lowStockProds) {
      const curr = p.current_stock ?? p.initial_stock ?? 0
      const threshold = p.alert_threshold ?? 5
      const mult = p.multiplier && p.multiplier > 1 ? p.multiplier : 1

      const qtyToOrder = mult > 1
        ? (curr <= 0 ? 2 : 1)
        : Math.max(5, (threshold * 2) - Math.max(0, curr))

      const isWholesale = mult > 1
      const unitCost = isWholesale
        ? (p.package_cost || p.unit_cost * mult || 0)
        : (p.unit_cost || 0)

      const alreadyInList = existingShopping.some(
        item => item.name.toLowerCase().trim() === p.name.toLowerCase().trim() && !item.is_checked
      )

      if (!alreadyInList) {
        const item: OfflineShoppingItem = {
          id: generateOfflineId(),
          shop_id: shopId,
          name: isWholesale ? `${p.name} (${p.packaging_name || 'carton'})` : p.name,
          quantity: qtyToOrder,
          unit_cost: unitCost,
          is_wholesale: isWholesale,
          wholesale_qty: isWholesale ? qtyToOrder : undefined,
          wholesale_price: isWholesale ? unitCost : undefined,
          items_per_wholesale: mult,
          is_checked: false,
          category: p.category || 'Stock',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          is_synced: false,
        }
        saveOfflineShoppingItem(shopId, item)
        added++
      }
    }

    audioFeedback.playInkStamp()
    setAddedToShoppingCount(added > 0 ? added : lowStockProds.length)
    setTimeout(() => setAddedToShoppingCount(null), 3500)
  }

  const duplicatePairs = useMemo(() => {
    return findDuplicateCandidates(products.map(p => ({ id: p.id, name: p.name, category: p.category })))
  }, [products])

  const isScopeFiltered = Boolean(searchQuery.trim() || categoryFilter !== 'TOUT' || isLowStockOnly)
  const scopedProducts = isScopeFiltered ? filteredProducts : products

  const stockValuation = useMemo(() => {
    let totalUnits = 0
    let purchaseValue = 0
    let salesValue = 0

    for (const p of scopedProducts) {
      if (p.stock_tracked === false || (p as any).is_unlimited) continue
      const stockQty = Math.max(0, p.current_stock ?? p.initial_stock ?? 0)
      if (stockQty > 0 && stockQty < 999900) {
        totalUnits += stockQty
        purchaseValue += getItemPurchaseValue({ ...p, current_stock: stockQty } as any)
        salesValue += Math.round(stockQty * (p.unit_price || 0))
      }
    }

    const potentialProfit = Math.max(0, salesValue - purchaseValue)
    const marginPercent = salesValue > 0 ? Math.round((potentialProfit / salesValue) * 100) : 0

    return { totalUnits, purchaseValue, salesValue, potentialProfit, marginPercent }
  }, [scopedProducts])

  // Cumul historique des achats + bénéfice réalisé (filtrés par période ET par catégorie/recherche)
  const stockHistoryMetrics = useMemo(() => {
    const sourceSales = sales && sales.length > 0 ? sales : getOfflineSales(shopId)
    const todayStr = getTodayDateString()
    const monthPrefix = todayStr.slice(0, 7)
    const d7 = new Date()
    d7.setDate(d7.getDate() - 6)
    const sevenDaysAgoStr = `${d7.getFullYear()}-${String(d7.getMonth() + 1).padStart(2, '0')}-${String(d7.getDate()).padStart(2, '0')}`

    const scopedNameSet = new Set(scopedProducts.map((p) => p.name.toLowerCase().trim()))

    const matchesPeriod = (s: { date?: string; created_at?: string }) => {
      if (periodFilter === 'all') return true
      const saleDate = (s.date || (s.created_at ? s.created_at.slice(0, 10) : '')).slice(0, 10)
      if (!saleDate) return false
      if (periodFilter === 'today') return saleDate === todayStr
      if (periodFilter === 'month') return saleDate.startsWith(monthPrefix)
      if (periodFilter === '7d') return saleDate >= sevenDaysAgoStr
      return true
    }

    let totalHistoricalPurchases = 0
    let totalCumulativeCa = 0
    let realizedRevenue = 0
    let realizedCost = 0
    const productStats: Record<string, ProductPerformanceStats> = {}

    for (const s of sourceSales) {
      if (s.status === 'crossed_out') continue
      if (!matchesPeriod(s)) continue

      if (
        s.pen_color === 'green' ||
        s.pen_color === 'purple' ||
        s.type === 'purchase_cash' ||
        s.type === 'purchase_credit' ||
        s.type === 'stock_cash'
      ) {
        if (!isScopeFiltered) {
          totalHistoricalPurchases += Number(s.total ?? (s as any).total_amount ?? s.paid ?? s.debt ?? 0)
        } else if (Array.isArray(s.articles) && s.articles.length > 0) {
          const matchingArts = s.articles.filter((a) => scopedNameSet.has((a.name || '').toLowerCase().trim()))
          if (matchingArts.length === s.articles.length) {
            totalHistoricalPurchases += Number(s.total ?? (s as any).total_amount ?? s.paid ?? s.debt ?? 0)
          } else if (matchingArts.length > 0) {
            for (const a of matchingArts) {
              totalHistoricalPurchases += Number(a.unit_price || 0) * Number(a.quantity || 1)
            }
          }
        } else if (s.notes) {
          const lowerNotes = s.notes.toLowerCase()
          const matched = Array.from(scopedNameSet).some((n) => n && lowerNotes.includes(n))
          if (matched) {
            totalHistoricalPurchases += Number(s.total ?? (s as any).total_amount ?? s.paid ?? s.debt ?? 0)
          }
        }
        continue
      }

      const isClientSale =
        ['cash_in', 'sale', 'sale_cash', 'sale_credit'].includes(s.type || '') ||
        s.pen_color === 'blue' ||
        s.pen_color === 'yellow'

      if (
        isClientSale &&
        s.type !== 'client_request' &&
        s.type !== 'payment_client' &&
        s.type !== 'cash_adjustment' &&
        s.type !== 'kitchen_prep'
      ) {
        if (!isScopeFiltered) {
          totalCumulativeCa += Number(s.total ?? (s as any).total_amount ?? 0)
        }

        if (Array.isArray(s.articles)) {
          for (const art of s.articles) {
            const artName = (art.name || '').toLowerCase().trim()
            if (!artName) continue
            const qty = Number(art.quantity || 1)
            const lineRevenue = Number(art.unit_price || 0) * qty

            if (isScopeFiltered && scopedNameSet.has(artName)) {
              totalCumulativeCa += lineRevenue
            }

            const prod = products.find((p) => p.name.toLowerCase().trim() === artName)
            if (!prod) continue

            const piecesSold = Number(art.pieces_count || qty)
            const lineCost = prod.unit_cost > 0
              ? getItemPurchaseValue({ ...prod, current_stock: piecesSold } as any)
              : 0
            const lineProfit = prod.unit_cost > 0 ? Math.round(lineRevenue - lineCost) : 0

            if (!productStats[artName]) {
              productStats[artName] = { qtySold: 0, revenue: 0, profit: 0 }
            }
            productStats[artName].qtySold += piecesSold
            productStats[artName].revenue += lineRevenue
            productStats[artName].profit += lineProfit

            if (prod.unit_cost > 0 && (!isScopeFiltered || scopedNameSet.has(artName))) {
              realizedRevenue += lineRevenue
              realizedCost += lineCost
            }
          }
        }
      }
    }

    const realizedProfit = Math.round(realizedRevenue - realizedCost)
    const realizedMarginPercent =
      realizedRevenue > 0 ? Math.round((realizedProfit / realizedRevenue) * 100) : 0

    return {
      totalHistoricalPurchases,
      totalCumulativeCa,
      realizedProfit,
      realizedMarginPercent,
      productStats,
    }
  }, [sales, shopId, products, scopedProducts, isScopeFiltered, periodFilter])

  const sortedProducts = useMemo(() => {
    if (sortBy === 'default') return filteredProducts
    const statsMap = stockHistoryMetrics.productStats
    return [...filteredProducts].sort((a, b) => {
      if (sortBy === 'stock_desc') {
        const stockA = a.current_stock ?? a.initial_stock ?? 0
        const stockB = b.current_stock ?? b.initial_stock ?? 0
        return stockB - stockA
      }
      const statA = statsMap[a.name.toLowerCase().trim()] || { qtySold: 0, revenue: 0, profit: 0 }
      const statB = statsMap[b.name.toLowerCase().trim()] || { qtySold: 0, revenue: 0, profit: 0 }
      if (sortBy === 'qty_sold_desc') {
        return (statB.qtySold - statA.qtySold) || (statB.revenue - statA.revenue)
      }
      if (sortBy === 'revenue_desc') {
        return (statB.revenue - statA.revenue) || (statB.qtySold - statA.qtySold)
      }
      if (sortBy === 'profit_desc') {
        return (statB.profit - statA.profit) || (statB.revenue - statA.revenue)
      }
      return 0
    })
  }, [filteredProducts, sortBy, stockHistoryMetrics.productStats])

  // Produits vendus dans le cahier qui n'ont pas encore de fiche stock (reconstitution progressive)
  const untrackedSoldItems = useMemo(() => {
    const sourceSales = sales && sales.length > 0 ? sales : getOfflineSales(shopId)
    const catalogNames = products.map((p) => p.name.toLowerCase().trim()).filter(Boolean)
    const catalogSet = new Set(catalogNames)
    const ignored = new Set([
      'article',
      'articles',
      'article(s)',
      'divers',
      'vente',
      'apport',
      'retrait',
      'dépense',
      'depense',
      'transport',
      'loyer',
      'remboursement',
      'acompte',
    ])

    const map = new Map<string, { name: string; totalSold: number; lastSalePrice: number }>()
    for (const s of sourceSales) {
      if (!s || s.status === 'crossed_out') continue
      const isClientSale =
        ['cash_in', 'sale', 'sale_cash', 'sale_credit'].includes(s.type || '') ||
        s.pen_color === 'blue' ||
        s.pen_color === 'yellow'
      if (
        !isClientSale ||
        s.type === 'client_request' ||
        s.type === 'payment_client' ||
        s.type === 'cash_adjustment' ||
        s.type === 'stock_damage' ||
        s.type === 'personal_use' ||
        !Array.isArray(s.articles)
      ) {
        continue
      }

      for (const art of s.articles) {
        const rawName = (art.name || '').replace(/\s*\([^)]*\)\s*$/, '').trim()
        const norm = rawName.toLowerCase()
        if (!norm || norm.length < 2 || ignored.has(norm)) continue
        if (catalogSet.has(norm) || catalogNames.some((c) => norm.startsWith(`${c} `) || c === norm)) continue

        const qty = Number(art.pieces_count || art.quantity || 1)
        const price = Number(art.unit_price || 0)
        const prev = map.get(norm)
        if (prev) {
          prev.totalSold += qty
          if (price > 0) prev.lastSalePrice = price
        } else {
          map.set(norm, { name: rawName, totalSold: qty, lastSalePrice: price })
        }
      }
    }

    return Array.from(map.values())
      .sort((a, b) => b.totalSold - a.totalSold)
      .slice(0, 8)
  }, [sales, shopId, products])

  const handleMergeProducts = async (sourceId: string, targetId: string) => {
    setMerging(true)
    try {
      // 1. Consolidation locale immédiate (Offline-First garanti)
      const sourceProd = products.find(p => p.id === sourceId)
      const targetProd = products.find(p => p.id === targetId)
      if (sourceProd && targetProd) {
        const combinedStock = (targetProd.current_stock ?? targetProd.initial_stock ?? 0) + (sourceProd.current_stock ?? sourceProd.initial_stock ?? 0)
        saveOfflineProduct(shopId, { ...targetProd, current_stock: combinedStock } as any)
        deleteOfflineProduct(shopId, sourceId)
        setProducts(prev => prev.filter(p => p.id !== sourceId).map(p => p.id === targetId ? { ...p, current_stock: combinedStock } : p))
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('cahier_stock_updated'))
        broadcastInstantSync(shopId, 'stock')
      }

      // 2. Synchronisation distante
      try {
        const res = await fetch('/api/stock/merge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-shop-id': shopId },
          body: JSON.stringify({ sourceProductId: sourceId, targetProductId: targetId }),
        })
        if (!res.ok) {
          const err = await res.json().catch(() => ({}))
          console.warn('Sync fusion serveur échouée ou hors-ligne:', err?.error)
        }
      } catch (netErr) {
        console.warn('Mode hors-ligne : fusion effectuée localement.', netErr)
      }

      await loadStock()
      if (activePairIndex + 1 < duplicatePairs.length) {
        setActivePairIndex(prev => prev + 1)
      } else {
        setIsMergeModalOpen(false)
        setActivePairIndex(0)
      }
    } catch (err: any) {
      console.error('Erreur fusion doublons:', err)
      if (onError) onError(err.message)
    } finally {
      setMerging(false)
    }
  }

  return (
    <div className="space-y-4">
      {!isEmployee && (products.length > 0 || stockHistoryMetrics.totalHistoricalPurchases > 0 || periodFilter !== 'all' || isScopeFiltered) && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex items-center gap-0.5 rounded-lg border border-[#e2d6be] bg-[#faf5e8] p-0.5">
              {(
                [
                  { id: 'all', label: 'Tout' },
                  { id: 'month', label: 'Ce mois' },
                  { id: '7d', label: '7 jours' },
                  { id: 'today', label: "Aujourd'hui" },
                ] as const
              ).map((opt) => {
                const active = periodFilter === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPeriodFilter(opt.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors active:scale-[0.97] cursor-pointer ${
                      active
                        ? 'bg-[#064e3b] text-white shadow-2xs'
                        : 'text-stone-600 hover:text-stone-900 hover:bg-white/70'
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>

            {isScopeFiltered && (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/80 bg-amber-50 px-2.5 py-1 text-xs text-amber-950">
                <span className="truncate max-w-[220px]">
                  Filtre :{' '}
                  <strong className="font-semibold">
                    {[
                      categoryFilter !== 'TOUT' ? categoryFilter : null,
                      searchQuery.trim() ? `« ${searchQuery.trim()} »` : null,
                      isLowStockOnly ? 'Stock faible' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter('TOUT')
                    setSearchQuery('')
                    setIsLowStockOnly(false)
                  }}
                  className="p-0.5 rounded hover:bg-amber-200/70 text-amber-800 cursor-pointer"
                  title="Réinitialiser les filtres"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={2} />
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
            <div className="rounded-xl border border-[#d6c7a9] bg-[#faf5e8] px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
              <div className="flex items-center justify-between gap-1.5 text-xs font-medium text-stone-600">
                <span className="flex items-center gap-1.5 truncate">
                  <History className="w-3.5 h-3.5 text-stone-600 flex-shrink-0" strokeWidth={1.75} />
                  <span className="truncate">Achats cumulés</span>
                </span>
                <span className="text-[11px] text-stone-500 whitespace-nowrap hidden xl:inline">
                  {periodFilter === 'all'
                    ? 'Depuis création'
                    : periodFilter === 'month'
                    ? 'Ce mois'
                    : periodFilter === '7d'
                    ? '7 jours'
                    : "Aujourd'hui"}
                </span>
              </div>
              <div className="mt-1 font-mono tabular-nums text-lg font-bold tracking-tight text-stone-900">
                {formatPrice(stockHistoryMetrics.totalHistoricalPurchases)}
              </div>
            </div>

            <div className="rounded-xl border border-amber-300/80 bg-amber-50/90 px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
              <div className="flex items-center justify-between gap-1.5 text-xs font-medium text-amber-900/80">
                <span className="flex items-center gap-1.5 truncate">
                  <Package className="w-3.5 h-3.5 text-amber-700 flex-shrink-0" strokeWidth={1.75} />
                  <span className="truncate">Stock en rayon</span>
                </span>
                <span className="font-mono tabular-nums text-[11px] text-amber-800/80 whitespace-nowrap">
                  {scopedProducts.length} réf. · {stockValuation.totalUnits.toLocaleString('fr-FR')} u
                </span>
              </div>
              <div className="mt-1 font-mono tabular-nums text-lg font-bold tracking-tight text-amber-950">
                {formatPrice(stockValuation.purchaseValue)}
              </div>
            </div>

            <div className="rounded-xl border border-blue-300/80 bg-blue-50/90 px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
              <div className="flex items-center justify-between gap-1.5 text-xs font-medium text-blue-900/80">
                <span className="flex items-center gap-1.5 truncate">
                  <Tag className="w-3.5 h-3.5 text-blue-700 flex-shrink-0" strokeWidth={1.75} />
                  <span className="truncate">Valeur revente</span>
                </span>
                <span className="text-[11px] text-blue-800/75 whitespace-nowrap hidden xl:inline">
                  Restant
                </span>
              </div>
              <div className="mt-1 font-mono tabular-nums text-lg font-bold tracking-tight text-blue-950">
                {formatPrice(stockValuation.salesValue)}
              </div>
            </div>

            <div className="rounded-xl border border-emerald-300/80 bg-emerald-50/90 px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
              <div className="flex items-center justify-between gap-1.5 text-xs font-medium text-emerald-900/85">
                <span className="flex items-center gap-1.5 truncate">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-700 flex-shrink-0" strokeWidth={1.75} />
                  <span className="truncate">Bénéf. potentiel</span>
                </span>
                <span className="rounded-full bg-emerald-200/70 px-1.5 py-0.5 font-mono tabular-nums text-[11px] font-semibold text-emerald-900 whitespace-nowrap">
                  {stockValuation.marginPercent} %
                </span>
              </div>
              <div className="mt-1 font-mono tabular-nums text-lg font-bold tracking-tight text-emerald-950">
                +{formatPrice(stockValuation.potentialProfit)}
              </div>
            </div>

            <div className="rounded-xl border border-teal-300/80 bg-teal-50/90 px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
              <div className="flex items-center justify-between gap-1.5 text-xs font-medium text-teal-900/85">
                <span className="flex items-center gap-1.5 truncate">
                  <Wallet className="w-3.5 h-3.5 text-teal-700 flex-shrink-0" strokeWidth={1.75} />
                  <span className="truncate">CA cumulé</span>
                </span>
                <span className="text-[11px] text-teal-800/75 whitespace-nowrap hidden 2xl:inline">
                  {periodFilter === 'all'
                    ? 'Depuis création'
                    : periodFilter === 'month'
                    ? 'Ce mois'
                    : periodFilter === '7d'
                    ? '7 jours'
                    : "Aujourd'hui"}
                </span>
              </div>
              <div className="mt-1 font-mono tabular-nums text-lg font-bold tracking-tight text-teal-950">
                {formatPrice(stockHistoryMetrics.totalCumulativeCa)}
              </div>
            </div>

            <div
              className={`rounded-xl border px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_2px_8px_-2px_rgba(6,78,59,0.28)] ${
                stockHistoryMetrics.realizedProfit < 0
                  ? 'border-rose-700 bg-rose-700 text-white'
                  : 'border-[#064e3b] bg-[#064e3b] text-white'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 text-xs font-medium text-emerald-100/90">
                <span className="flex items-center gap-1.5 truncate">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 flex-shrink-0" strokeWidth={1.75} />
                  <span className="truncate">Bénéf. réalisé</span>
                </span>
                <span className="rounded-full bg-white/15 px-2 py-0.5 font-mono tabular-nums text-[11px] font-semibold text-emerald-100 whitespace-nowrap">
                  {stockHistoryMetrics.realizedMarginPercent} %
                </span>
              </div>
              <div className="mt-1 font-mono tabular-nums text-lg font-bold tracking-tight text-white">
                {stockHistoryMetrics.realizedProfit >= 0 ? '+' : ''}
                {formatPrice(stockHistoryMetrics.realizedProfit)}
              </div>
            </div>
          </div>
        </div>
      )}

      <StockAlertBanner
        lowStockCount={lowStockCount}
        outOfStockCount={outOfStockCount}
        isFiltered={isLowStockOnly}
        onFilterLowStock={() => setIsLowStockOnly((prev) => !prev)}
        onAddOutOfStockToShoppingList={handleAddLowStockToShoppingList}
        addedCount={addedToShoppingCount}
      />

      {/* Saisie Magique de Produit en 1 seule ligne */}
      {!isEmployee && (
        <SmartProductQuickAdd
          existingProducts={products}
          onAddProduct={handleSmartAddProduct}
          onOpenBarcodeScanner={() => setShowBarcodeScannerModal(true)}
          disabled={saving}
        />
      )}

      {/* Reconstitution progressive : articles déjà vendus au cahier mais sans fiche stock */}
      {!isEmployee && untrackedSoldItems.length > 0 && (
        <div className="rounded-xl border border-blue-200/90 bg-blue-50/70 px-3.5 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-xs font-semibold text-blue-950">
              Vendus sans fiche stock ({untrackedSoldItems.length})
              <span className="font-normal text-blue-900/75 ml-1.5 hidden sm:inline">
                — Créez leur fiche en 1 clic pour suivre le stock et le bénéfice réel
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {untrackedSoldItems.map((item) => (
              <button
                key={item.name}
                type="button"
                onClick={() => handleCreateFromUntracked(item)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white hover:bg-blue-100/70 border border-blue-200 text-xs text-stone-800 transition-colors active:scale-[0.97] cursor-pointer"
                title={`Créer la fiche stock pour ${item.name}`}
              >
                <Plus className="w-3 h-3 text-blue-700" strokeWidth={2} />
                <span className="font-medium">{item.name}</span>
                <span className="font-mono tabular-nums text-[10px] text-stone-500">
                  {item.totalSold} vendu{item.totalSold > 1 ? 's' : ''}
                  {item.lastSalePrice > 0 ? ` · ${formatPrice(item.lastSalePrice)}` : ''}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <StockToolbar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        categoryFilter={categoryFilter}
        onCategoryFilterChange={setCategoryFilter}
        categories={categories}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        onAddProduct={handleOpenAddModal}
        onOpenBarcodeScanner={() => setShowBarcodeScannerModal(true)}
        onOpenRestockAdvisor={() => setIsRestockModalOpen(true)}
        onOpenCalculator={() => handleOpenCalculator()}
        onExportCSV={() => exportProductsToCSV(sortedProducts, `Stock_${shopId}`)}
        onClearAllStock={handleClearAllStock}
        hasProducts={products.length > 0}
        isEmployee={isEmployee}
        duplicateCount={duplicatePairs.length}
        onOpenMergeModal={() => {
          setActivePairIndex(0)
          setIsMergeModalOpen(true)
        }}
      />

      <StockTable
        products={sortedProducts}
        onAdjustStock={handleAdjustStock}
        onEditProduct={handleOpenEditModal}
        onDeleteProduct={handleDeleteProduct}
        onOpenCalculator={handleOpenCalculator}
        onOpenExpressAdjustment={handleOpenExpressAdjustment}
        isEmployee={isEmployee}
        sortBy={sortBy}
        productStats={stockHistoryMetrics.productStats}
      />

      {isCalculatorOpen && (
        <RealValueCalculatorModal
          isOpen={isCalculatorOpen}
          onClose={() => {
            setIsCalculatorOpen(false)
            setCalculatorProduct(null)
          }}
          product={calculatorProduct as any}
          onSaveProduct={handleSaveCalculator}
        />
      )}

      {showBarcodeScannerModal && (
        <BarcodeScannerModal
          isOpen={showBarcodeScannerModal}
          onClose={() => setShowBarcodeScannerModal(false)}
          onDetected={handleBarcodeDetected}
          products={products as any}
          onAssociateBarcode={handleAssociateBarcode}
        />
      )}

      {isProductModalOpen && (
        <ProductModal
          key={editingProduct ? `edit_${editingProduct.id}` : 'new_product_modal'}
          isOpen={isProductModalOpen}
          onClose={() => {
            setIsProductModalOpen(false)
            setEditingProduct(null)
          }}
          editingItem={editingProduct as any}
          formData={formData}
          setFormData={setFormData}
          saving={saving}
          onSave={handleSaveProduct}
          orphanPastSales={0}
          deductPastSales={deductPastSales}
          setDeductPastSales={setDeductPastSales}
        />
      )}

      {isRestockModalOpen && (
        <RestockAdvisorModal
          isOpen={isRestockModalOpen}
          onClose={() => setIsRestockModalOpen(false)}
          products={products}
          sales={getOfflineSales(shopId)}
          shopName="Ma Boutique"
        />
      )}

      {isMergeModalOpen && (
        <ProductMergeModal
          isOpen={isMergeModalOpen}
          onClose={() => setIsMergeModalOpen(false)}
          duplicatePairs={duplicatePairs}
          activePairIndex={activePairIndex}
          merging={merging}
          onMergeProducts={handleMergeProducts}
        />
      )}

      {expressItem && (
        <ExpressAdjustmentModal
          expressItem={expressItem}
          expressType={expressType}
          expressQty={expressQty}
          setExpressQty={setExpressQty}
          expressReason={expressReason}
          setExpressReason={setExpressReason}
          expressUnitCost={expressUnitCost}
          setExpressUnitCost={setExpressUnitCost}
          expressNotes={expressNotes}
          setExpressNotes={setExpressNotes}
          adjusting={isAdjustingExpress}
          onClose={() => setExpressItem(null)}
          onSubmit={handleSubmitExpressAdjustment}
        />
      )}
    </div>
  )
}
