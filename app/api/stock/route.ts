import { NextResponse } from 'next/server'
import { supabase, Database, isBackendSupabaseConfigured } from '@/lib/supabase'
import { normalizeProductName, sanitizeProductData, CleanableProduct } from '@/lib/productUtils'
import { requireShopAccess, requireShopOwner, shopAuthorizationErrorResponse } from '@/lib/server/shopAccess'
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&')
}
type ProductRow = Database['public']['Tables']['products']['Row'] & { tracking_started_at?: string | null }
type ProductInsert = Database['public']['Tables']['products']['Insert']
type ProductUpdate = Database['public']['Tables']['products']['Update']

interface SoldArticleQueryResult {
  product_name: string | null
  quantity: number
  unit_price: number
}

interface StockMovementItem {
  date: string
  created_at: string
  type: 'in' | 'out'
  quantity: number
  unit_price: number
  notes: string
  sale_type: string
}


// Utilise la configuration backend officielle importée de @/lib/supabase
  const isSupabaseConfigured = isBackendSupabaseConfigured

// ─── GET /api/stock ───────────────────────────────────────────────────────────
// Retourne le catalogue produits + stock calculé depuis les écritures
export async function GET(request: Request) {
  const requestedShopId = request.headers.get('x-shop-id')
  if (!requestedShopId) return NextResponse.json({ error: 'Boutique requise' }, { status: 400 })
  let shopId: string
  let shopRole = 'employee'
  let targetClient: any = supabase
  try {
    const auth = await requireShopAccess(request, requestedShopId)
    shopId = auth.shop.id
    shopRole = auth.shop.role
    targetClient = auth.client || supabase
  } catch (err) {
    return shopAuthorizationErrorResponse(err)
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ products: [], orphans: [], total: 0, offline: true })
  }

  try {
// 1. Catalogue des produits
    const { data: products, error: productsError } = await targetClient
      .from('products')
      .select('*')
      .eq('shop_id', shopId)
      .order('name')

    if (productsError) throw productsError

    // 2. Toutes les ventes avec leurs articles (non rayées)
    const { data: salesData, error: salesError } = await targetClient
      .from('sales')
      .select(`
        id, type, date, notes, status, created_at,
        sold_articles ( product_name, quantity, unit_price )
      `)
      .eq('shop_id', shopId)

    if (salesError) throw salesError

    // 3. Calculer les mouvements de stock par nom de produit
    const stockMap: Record<string, {
      total_in: number
      total_out: number
      movements: StockMovementItem[]
    }> = {}

    for (const sale of salesData || []) {
      if (sale.status === 'crossed_out') continue
      const isIn = ['purchase_cash', 'purchase_credit', 'stock_cash', 'stock_in', 'sale_return'].includes(sale.type)
      const isOut = ['cash_in', 'sale_credit', 'sale', 'sale_cash', 'stock_damage', 'personal_use', 'purchase_return'].includes(sale.type)
      if (!isIn && !isOut) continue

      for (const article of (sale.sold_articles as SoldArticleQueryResult[] | null) || []) {
        const rawName = (article.product_name as string) || ''
        if (!rawName.trim()) continue
        const cleanName = normalizeProductName(rawName)
        const key = cleanName.toLowerCase().trim()
        if (!stockMap[key]) stockMap[key] = { total_in: 0, total_out: 0, movements: [] }

        if (isIn) {
          stockMap[key].total_in += article.quantity
          stockMap[key].movements.push({ 
            date: sale.date, 
            created_at: sale.created_at, 
            type: 'in', 
            quantity: article.quantity, 
            unit_price: article.unit_price, 
            notes: `${article.quantity} ${cleanName} à ${article.unit_price} F`, 
            sale_type: sale.type 
          })
        } else {
          stockMap[key].total_out += article.quantity
          stockMap[key].movements.push({ 
            date: sale.date, 
            created_at: sale.created_at, 
            type: 'out', 
            quantity: article.quantity, 
            unit_price: article.unit_price, 
            notes: `${article.quantity} ${cleanName} à ${article.unit_price} F`, 
            sale_type: sale.type 
          })
        }
      }
    }

    // 4. Fusionner catalogue + niveaux de stock (avec normalisation canonique)
    const stockItems = ((products || []) as ProductRow[]).map(product => {
      const cleanName = normalizeProductName(product.name)
      const key = cleanName.toLowerCase().trim()
      const data = stockMap[key] || { total_in: 0, total_out: 0, movements: [] }
      
      const hasInitialStock = (product.initial_stock || 0) > 0
      const hasPurchases = data.movements.some(m => m.type === 'in')
      const stockTracked = product.stock_tracked || hasInitialStock || hasPurchases

      // Déterminer le timestamp à partir duquel le suivi est actif
      let trackingStart = 0
      if (product.tracking_started_at) {
        trackingStart = new Date(product.tracking_started_at).getTime()
      } else if (hasInitialStock && product.created_at) {
        trackingStart = new Date(product.created_at).getTime()
      }

      // Si le stock N'EST PAS suivi, les anciennes ventes ne réduisent pas le stock
      const filteredMovements = data.movements.filter(m => {
        if (!stockTracked) return false
        if (trackingStart === 0) return true
        const mTime = m.created_at ? new Date(m.created_at).getTime() : new Date(m.date).getTime()
        // Conserver les mouvements strictement postérieurs à la consolidation
        return mTime > trackingStart
      })

      // Recalculer les totaux d'entrées et de sorties après filtrage
      const totalIn = filteredMovements.filter(m => m.type === 'in').reduce((sum, m) => sum + m.quantity, 0)
      const totalOut = filteredMovements.filter(m => m.type === 'out').reduce((sum, m) => sum + m.quantity, 0)

      const mult = product.multiplier || 1
      const isUnlimited = product.is_service || product.category === 'Cuisine'
      
      const rawStock = ((product.initial_stock || 0) + totalIn - totalOut)
      
      const currentStock = isUnlimited 
        ? 0 
        : stockTracked
          ? Math.max(0, rawStock)
          : 0

      // Auto-correction : Si unit_cost a été accidentellement enregistré avec le prix du carton complet (ex: 10000 F au lieu de 333 F)
      let cleanUnitCost = product.unit_cost || 0
      if (mult > 1 && cleanUnitCost > (product.unit_price || 0) && (product.unit_price || 0) > 0) {
        cleanUnitCost = Math.round(cleanUnitCost / mult)
      }
      if (!stockTracked && cleanUnitCost === 0) {
        cleanUnitCost = 0
      }

      return sanitizeProductData({
        ...product,
        name: cleanName,
        unit_cost: shopRole === 'owner' ? cleanUnitCost : 0,
        package_cost: shopRole === 'owner' ? ((product as any).package_cost ?? 0) : 0,
        wholesale_price: shopRole === 'owner' ? ((product as any).wholesale_price ?? 0) : 0,
        total_in: totalIn,
        total_out: stockTracked ? totalOut : 0,
        current_stock: currentStock,
        is_unlimited: isUnlimited,
        stock_tracked: stockTracked,
        movements: data.movements
          .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
          .slice(0, 20),
      })
    })

    // 5. Articles hors-catalogue (présents dans les écritures mais pas dans le catalogue)
    const catalogKeys = new Set(((products || []) as ProductRow[]).map(p => normalizeProductName(p.name).toLowerCase().trim()))
    const orphans = Object.entries(stockMap)
      .filter(([key]) => !catalogKeys.has(key))
      .map(([key, data]) => {
        const cleanName = normalizeProductName(key)
        return {
          id: `orphan_${key}`,
          name: cleanName,
          is_orphan: true,
          total_in: data.total_in,
          total_out: data.total_out,
          current_stock: data.total_in - data.total_out,
          movements: data.movements.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 10),
        }
      })

    return NextResponse.json({
      products: stockItems,
      orphans,
      total: stockItems.length,
    })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : (err && typeof err === 'object' && ('message' in err || 'details' in err) ? String((err as { message?: string; details?: string }).message || (err as { message?: string; details?: string }).details) : String(err))
    console.error('[API/stock GET]', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

function filterProductDbColumns(obj: Record<string, any>): Record<string, any> {
  const allowed = [
    'id',
    'shop_id',
    'name',
    'category',
    'unit',
    'alert_threshold',
    'initial_stock',
    'current_stock',
    'unit_cost',
    'unit_price',
    'multiplier',
    'packaging_name',
    'packages_count',
    'package_cost',
    'wholesale_price',
    'half_package_price',
    'quarter_package_price',
    'eighth_package_price',
    'is_service',
    'lot_quantity',
    'lot_price',
    'stock_tracked',
    'tracking_started_at',
    'barcode',
    'created_at',
  ]
  const filtered: Record<string, any> = {}
  for (const key of allowed) {
    if (obj[key] !== undefined) {
      filtered[key] = obj[key]
    }
  }
  return filtered
}

// ─── POST /api/stock ──────────────────────────────────────────────────────────
// Crée un nouveau produit dans le catalogue
export async function POST(request: Request) {
  const requestedShopId = request.headers.get('x-shop-id')
  if (!requestedShopId) return NextResponse.json({ error: 'Boutique requise' }, { status: 400 })
  let shopId: string
  let targetClient: any = supabase
  try {
    const auth = await requireShopOwner(request, requestedShopId)
    shopId = auth.shop.id
    targetClient = auth.client || supabase
  } catch (err) { return shopAuthorizationErrorResponse(err) }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: 'Base de données non configurée' }, { status: 503 })
  }
  try {
    const body = await request.json()
    const {
      name,
      category,
      unit,
      alert_threshold,
      initial_stock,
      unit_cost,
      unit_price,
      multiplier,
      packaging_name,
      packages_count,
      package_cost,
      wholesale_price,
      half_package_price,
      quarter_package_price,
      eighth_package_price,
      is_service,
      lot_quantity,
      lot_price,
      trade_type,
      barcode,
      created_at,
    } = body

    if (!name?.trim()) {
      return NextResponse.json({ error: 'Le nom du produit est obligatoire' }, { status: 400 })
    }

    const canonicalName = normalizeProductName(name)
const cleanData: Record<string, any> = sanitizeProductData({
      shop_id: shopId,
      name: canonicalName,
      category: category || 'Général',
      unit: unit || 'unité',
      alert_threshold: alert_threshold ?? 5,
      initial_stock: initial_stock ?? 0,
      unit_cost: unit_cost ?? 0,
      unit_price: unit_price ?? 0,
      multiplier: multiplier ?? 1,
      packaging_name: packaging_name || '',
      packages_count: packages_count ?? 0,
      package_cost: package_cost ?? 0,
      wholesale_price: wholesale_price ?? 0,
      half_package_price: half_package_price ?? 0,
      quarter_package_price: quarter_package_price ?? 0,
      eighth_package_price: eighth_package_price ?? 0,
      is_service: is_service ?? false,
      lot_quantity: lot_quantity ?? 0,
      lot_price: lot_price ?? 0,
      trade_type: trade_type,
      barcode: barcode?.trim() || undefined,
    })

    if (created_at) {
      cleanData.created_at = created_at
    }

    // Quand on crée/enregistre un produit avec un stock initial > 0, activer le suivi à partir de maintenant
    // pour éviter que d'anciennes ventes antérieures ne le mettent immédiatement en rupture (stock 0).
    const numericInitialStock = Number(cleanData.initial_stock) || 0
    cleanData.current_stock = numericInitialStock
    if (body.stock_tracked !== undefined) {
      cleanData.stock_tracked = Boolean(body.stock_tracked)
      if (cleanData.stock_tracked) {
        cleanData.tracking_started_at = new Date().toISOString()
      }
    } else if (numericInitialStock > 0) {
      cleanData.stock_tracked = true
      cleanData.tracking_started_at = new Date().toISOString()
    }

    const insertData = filterProductDbColumns(cleanData)

    // Vérifier si le produit existe déjà pour cette boutique
    const { data: existingProd } = await targetClient
      .from('products')
      .select('*')
      .eq('shop_id', shopId)
      .ilike('name', canonicalName)
      .maybeSingle()

    if (existingProd?.id) {
      const updatePayload: ProductUpdate = { ...insertData }
      delete updatePayload.id
      delete updatePayload.created_at
      const { data: updated, error: upErr } = await targetClient
        .from('products')
        .update(updatePayload)
        .eq('id', existingProd.id)
        .select()
        .single()
      if (!upErr && updated) {
        return NextResponse.json({
          product: { ...updated, current_stock: updated.initial_stock ?? numericInitialStock, trade_type: cleanData.trade_type },
        }, { status: 200 })
      }
    }

    let { data, error } = await targetClient
      .from('products')
      .insert(insertData)
      .select()
      .single()

    if (error && (error.message?.includes('barcode') || (error as { details?: string }).details?.includes('barcode'))) {
      delete insertData.barcode
      const retry = await targetClient.from('products').insert(insertData).select().single()
      data = retry.data
      error = retry.error
    }

    if (error) throw error
    return NextResponse.json({
      product: { ...data, current_stock: data.initial_stock ?? numericInitialStock, trade_type: cleanData.trade_type },
    }, { status: 201 })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erreur inconnue'
    console.error('[API/stock POST]', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

// ─── PATCH /api/stock ─────────────────────────────────────────────────────────
// Met à jour un produit existant (ou l'insère s'il a été créé hors-ligne)
export async function PATCH(request: Request) {
  const requestedShopId = request.headers.get('x-shop-id')
  if (!requestedShopId) return NextResponse.json({ error: 'Boutique requise' }, { status: 400 })
  let shopId: string
  let targetClient: any = supabase
  try {
    const auth = await requireShopOwner(request, requestedShopId)
    shopId = auth.shop.id
    targetClient = auth.client || supabase
  } catch (err) { return shopAuthorizationErrorResponse(err) }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: 'Base de données non configurée' }, { status: 503 })
  }

  try {
    const body = await request.json()
    const {
      id,
      name,
      category,
      unit,
      alert_threshold,
      initial_stock,
      unit_cost,
      unit_price,
      multiplier,
      packaging_name,
      packages_count,
      package_cost,
      wholesale_price,
      half_package_price,
      quarter_package_price,
      eighth_package_price,
      is_service,
      lot_quantity,
      lot_price,
      trade_type,
      barcode,
    } = body

    if (!id && !name) {
      return NextResponse.json({ error: 'ID ou nom du produit manquant' }, { status: 400 })
    }
let updates: Record<string, any> = {}
    if (name !== undefined) updates.name = name.trim()
    if (category !== undefined) updates.category = category
    if (unit !== undefined) updates.unit = unit
    if (alert_threshold !== undefined) updates.alert_threshold = alert_threshold
    if (initial_stock !== undefined) {
      updates.initial_stock = initial_stock
      if (initial_stock > 0) {
        updates.stock_tracked = true
        updates.tracking_started_at = new Date().toISOString()
      }
    } else if (body.current_stock !== undefined) {
      updates.initial_stock = body.current_stock
      if (body.current_stock > 0) {
        updates.stock_tracked = true
        updates.tracking_started_at = new Date().toISOString()
      }
    }
    if (body.stock_tracked !== undefined) {
      updates.stock_tracked = body.stock_tracked
      if (body.stock_tracked) {
        updates.tracking_started_at = new Date().toISOString()
      }
    }
    if (unit_cost !== undefined) updates.unit_cost = unit_cost
    if (unit_price !== undefined) updates.unit_price = unit_price
    if (multiplier !== undefined) updates.multiplier = multiplier
    if (packaging_name !== undefined) updates.packaging_name = packaging_name
    if (packages_count !== undefined) updates.packages_count = packages_count
    if (package_cost !== undefined) updates.package_cost = package_cost
    if (wholesale_price !== undefined) updates.wholesale_price = wholesale_price
    if (half_package_price !== undefined) updates.half_package_price = half_package_price
    if (quarter_package_price !== undefined) updates.quarter_package_price = quarter_package_price
    if (eighth_package_price !== undefined) updates.eighth_package_price = eighth_package_price
    if (is_service !== undefined) updates.is_service = is_service
    if (lot_quantity !== undefined) updates.lot_quantity = lot_quantity
    if (lot_price !== undefined) updates.lot_price = lot_price
    if (trade_type !== undefined) updates.trade_type = trade_type
    if (barcode !== undefined) updates.barcode = barcode?.trim() || null

    const providedKeys = new Set(Object.keys(updates))
    const sanitizedUpdates = sanitizeProductData(updates as CleanableProduct)
    // PATCH partiel strict : ne jamais écraser par 0/1 une colonne non fournie (ex: unit_cost, unit_price, multiplier)
    const partialUpdates: Record<string, any> = {}
    for (const key of Object.keys(sanitizedUpdates)) {
      if (providedKeys.has(key)) {
        partialUpdates[key] = (sanitizedUpdates as Record<string, any>)[key]
      }
    }
    const dbUpdates = filterProductDbColumns(partialUpdates)

    // 1. Tenter une mise à jour directe par ID
    let updatedProduct: ProductRow | null = null
    if (id && !id.startsWith('stk_') && !id.startsWith('orphan_')) {
      const { data, error } = await targetClient
        .from('products')
        .update(dbUpdates)
        .eq('id', id)
        .eq('shop_id', shopId)
        .select()
        .maybeSingle()

      if (!error && data) {
        updatedProduct = data
      }
    }

    // 2. Si non trouvé par ID, chercher par nom exact ou canonique pour cette boutique
    if (!updatedProduct && name) {
      const canonicalName = normalizeProductName(name)
      const { data: existingByName } = await targetClient
        .from('products')
        .select('id')
        .eq('shop_id', shopId)
        .ilike('name', canonicalName)
        .maybeSingle()

      if (existingByName?.id) {
        const { data, error } = await targetClient
          .from('products')
          .update(dbUpdates)
          .eq('id', existingByName.id)
          .eq('shop_id', shopId)
          .select()
          .maybeSingle()

        if (!error && data) {
          updatedProduct = data
        }
      }
    }

    // 3. Si le produit n'existe pas encore dans Supabase (créé en local/offline), on l'insère proprement
    if (!updatedProduct) {
      if (!name || !name.trim()) {
        return NextResponse.json({ error: 'Produit introuvable pour mise à jour (nom manquant)' }, { status: 404 })
      }
      const insertData = {
        shop_id: shopId,
        name: normalizeProductName(name),
        category: category || 'Divers',
        unit: unit || 'unité',
        alert_threshold: alert_threshold ?? 5,
        initial_stock: initial_stock ?? 0,
        unit_cost: unit_cost ?? 0,
        unit_price: unit_price ?? 0,
        multiplier: multiplier ?? 1,
        packaging_name: packaging_name || '',
        is_service: is_service ?? false,
        lot_quantity: lot_quantity ?? 0,
        lot_price: lot_price ?? 0,
        stock_tracked: body.stock_tracked !== undefined ? Boolean(body.stock_tracked) : ((initial_stock ?? 0) > 0),
        tracking_started_at: (initial_stock ?? 0) > 0 ? new Date().toISOString() : undefined,
        created_at: new Date().toISOString(),
      }

      const cleanInsert = sanitizeProductData(insertData as CleanableProduct)
      const dbInsert = filterProductDbColumns(cleanInsert) as ProductInsert

      const { data, error } = await targetClient
        .from('products')
        .insert(dbInsert)
        .select()
        .single()

      if (!error && data) {
        updatedProduct = data
      }
    }

    return NextResponse.json({
      product: updatedProduct ? { ...updatedProduct, trade_type: updates.trade_type } : {
        ...updates,
        id: id || `stk_${Date.now()}`,
        shop_id: shopId,
      }
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erreur inconnue'
    console.error('[API/stock PATCH]', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

// ─── DELETE /api/stock ────────────────────────────────────────────────────────
// Supprime un produit du catalogue, un article orphelin, ou tout le catalogue (?all=true)
export async function DELETE(request: Request) {
  const url = new URL(request.url)
  const id = url.searchParams.get('id')
  const productName = url.searchParams.get('name')
  const clearAll = url.searchParams.get('all') === 'true'
  const requestedShopId = request.headers.get('x-shop-id') || url.searchParams.get('shopId')

  if (!requestedShopId) {
    return NextResponse.json({ error: 'Boutique requise' }, { status: 400 })
  }

  let shopId: string
  let targetClient: any = supabase
  try {
    const auth = await requireShopOwner(request, requestedShopId)
    shopId = auth.shop.id
    targetClient = auth.client || supabase
  } catch (err) {
    return shopAuthorizationErrorResponse(err)
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: 'Base de données non configurée' }, { status: 503 })
  }

  if (clearAll) {
    try {
      const { error } = await targetClient
        .from('products')
        .delete()
        .eq('shop_id', shopId)

      if (error) throw error
      return NextResponse.json({ success: true, message: 'Stock produits vidé avec succès' })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur vidage stock'
      console.error('[API/stock DELETE all]', msg)
      return NextResponse.json({ error: msg }, { status: 500 })
    }
  }

  if (!id && !productName) {
    return NextResponse.json({ error: 'ID ou Nom manquant' }, { status: 400 })
  }

  try {
// 1. Cas d'un article orphelin (historique de vente sans fiche produit dans le catalogue)
    if (id && id.startsWith('orphan_')) {
      const orphanName = id.replace(/^orphan_/, '')
      const { data: shopSales } = await targetClient
        .from('sales')
        .select('id')
        .eq('shop_id', shopId)

      const saleIds = (shopSales || []).map((s: { id: string }) => s.id)
      if (saleIds.length > 0) {
        await targetClient
          .from('sold_articles')
          .delete()
          .eq('shop_id', shopId)
          .in('sale_id', saleIds)
          .ilike('product_name', escapeLikePattern(orphanName.trim()))
      }
      return NextResponse.json({ success: true })
    }

    // 2. Traitement d'un produit du catalogue (par son ID ou son Nom)
    let productToDelete: ProductRow | null = null

    if (id) {
      const { data: prod } = await targetClient
        .from('products')
        .select('*')
        .eq('id', id)
        .eq('shop_id', shopId)
        .maybeSingle()
      
      productToDelete = prod
    }

    if (!productToDelete && productName) {
      const { data: prodByName } = await targetClient
        .from('products')
        .select('*')
        .ilike('name', productName.trim())
        .eq('shop_id', shopId)
        .maybeSingle()

      productToDelete = prodByName
    }

    // Si le produit existe dans la table products, on le supprime
    if (productToDelete?.id) {
      const { error: deleteProdErr } = await targetClient
        .from('products')
        .delete()
        .eq('id', productToDelete.id)
        .eq('shop_id', shopId)

      if (deleteProdErr) throw deleteProdErr
    } else if (id && !id.startsWith('stk_')) {
      // Tentative directe par ID au cas où
      await targetClient
        .from('products')
        .delete()
        .eq('id', id)
        .eq('shop_id', shopId)
    }

    // 3. Purger les sold_articles associés au produit pour cette boutique
    const nameToPurge = productToDelete?.name || productName
    if (nameToPurge) {
      const { data: shopSales } = await targetClient
        .from('sales')
        .select('id')
        .eq('shop_id', shopId)

      const saleIds = (shopSales || []).map((s: { id: string }) => s.id)
      if (saleIds.length > 0) {
        await targetClient
          .from('sold_articles')
          .delete()
          .eq('shop_id', shopId)
          .in('sale_id', saleIds)
          .ilike('product_name', escapeLikePattern(nameToPurge.trim()))
      }
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erreur inconnue'
    console.error('[API/stock DELETE]', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
