import { NextRequest, NextResponse } from 'next/server'
import { supabase, isBackendSupabaseConfigured } from '@/lib/supabase'
import { getItemCashDelta } from '@/lib/sales/cashDrawerCalculator'

const isSupabaseConfigured = isBackendSupabaseConfigured
const LIFETIME_OWNER_EMAILS = ['admin@cahier.com', 'tolkeeee@gmail.com', 'tolkeeeee@gmail.com']

const PLAN_MRR_DEFAULTS: Record<string, number> = {
  trial: 0,
  solo: 2500,
  pro: 5000,
  multi: 10000,
  solo_annual: 2083,
  pro_annual: 4167,
  multi_annual: 8333,
  lifetime: 0,
}

async function authorizeAdminRequest(request: NextRequest): Promise<{ isAuthorized: boolean; authenticatedEmail: string }> {
  const authHeader = request.headers.get('authorization') || ''
  const token = authHeader.replace(/^Bearer\s+/i, '').trim()
  const headerAdminEmail = (request.headers.get('x-admin-email') || '').toLowerCase().trim()

  if (isSupabaseConfigured() && token) {
    const { data: { user }, error: authErr } = await supabase.auth.getUser(token)
    if (!authErr && user) {
      const authenticatedEmail = (user.email || '').toLowerCase().trim()
      const role = user.app_metadata?.role
      const isEmailConfirmed = Boolean(user.email_confirmed_at || (user as { confirmed_at?: string | null }).confirmed_at)
      if (isEmailConfirmed && (role === 'super_admin' || LIFETIME_OWNER_EMAILS.includes(authenticatedEmail))) {
        return { isAuthorized: true, authenticatedEmail }
      }
    }
  } else if (process.env.NODE_ENV === 'development' && !isSupabaseConfigured()) {
    if (LIFETIME_OWNER_EMAILS.includes(headerAdminEmail) || headerAdminEmail.endsWith('@cahier.admin')) {
      return { isAuthorized: true, authenticatedEmail: headerAdminEmail }
    }
  }
  return { isAuthorized: false, authenticatedEmail: '' }
}

export async function GET(request: NextRequest) {
  try {
    const { isAuthorized } = await authorizeAdminRequest(request)
    if (!isAuthorized) {
      return NextResponse.json({ error: 'Accès non autorisé : session administrateur valide requise.' }, { status: 403 })
    }

    if (isSupabaseConfigured()) {
      // 0. Mode inspection d'une boutique spécifique (strictement réservé au super-admin vérifié ci-dessus)
      const inspectShopId = request.nextUrl.searchParams.get('inspectShopId')?.trim()
      if (inspectShopId) {
        const { data: inspectedSales, error: inspectErr } = await supabase
          .from('sales')
          .select(`
            id, shop_id, date, time, client_name, total_amount, paid_amount, debt_amount,
            status, type, pen_color, notes, category, created_at,
            sold_articles(product_name, quantity, unit_price, category)
          `)
          .eq('shop_id', inspectShopId)
          .order('created_at', { ascending: false })

        if (inspectErr) throw inspectErr
        const formatted = (inspectedSales || []).map((s: any) => ({
          id: s.id,
          date: s.date,
          time: s.time,
          client: s.client_name || 'Client anonyme',
          total: Number(s.total_amount) || 0,
          paid: Number(s.paid_amount) || 0,
          debt: Number(s.debt_amount) || 0,
          status: s.status || 'paid',
          type: s.type || 'sale',
          pen_color: s.pen_color || 'blue',
          notes: s.notes || '',
          category: s.category,
          articles: (s.sold_articles || []).map((a: any) => ({
            name: a.product_name,
            quantity: Number(a.quantity) || 1,
            unit_price: Number(a.unit_price) || 0,
          })),
        }))
        return NextResponse.json({ sales: formatted })
      }

      let users: any[] = []

      // 1. a) Récupérer les comptes authentifiés via l'API Admin de Supabase
      try {
        const { data: authData, error: authError } = await supabase.auth.admin.listUsers()
        if (!authError && authData?.users && authData.users.length > 0) {
          authData.users.forEach(u => {
            const userMeta = u.user_metadata || {}
            const email = u.email || ''
            const shopId = userMeta.shop_id || u.app_metadata?.shop_id || u.id
            const name = userMeta.shop_name || userMeta.full_name || userMeta.name || (email ? email.split('@')[0] : 'Propriétaire')
            const role = userMeta.role || 'owner'

            users.push({
              id: u.id,
              user_id: u.id,
              shop_id: shopId,
              email: email,
              name: name,
              role: role,
              created_at: u.created_at
            })
          })
        }
      } catch (err) {
        console.warn('Avertissement listUsers auth admin:', err)
      }

      // 1. b) Récupérer les employés enregistrés dans la table `employees`
      try {
        const { data: empUsers } = await supabase
          .from('employees')
          .select('*')
          .order('created_at', { ascending: false })

        if (empUsers && empUsers.length > 0) {
          empUsers.forEach(emp => {
            if (!users.some(u => u.email === emp.email)) {
              users.push(emp)
            }
          })
        }
      } catch (err) {
        console.warn('Avertissement table employees:', err)
      }

      // 2. Récupérer les boutiques canoniques, produits et transactions pour agrégations & santé sync
      const [{ data: shopsRows }, { data: productsRows }, { data: sales, error: salesError }] = await Promise.all([
        supabase.from('shops').select('*'),
        supabase.from('products').select('id, shop_id'),
        supabase
          .from('sales')
          .select(`
            id,
            shop_id,
            date,
            time,
            client_name,
            total_amount,
            paid_amount,
            debt_amount,
            status,
            type,
            pen_color,
            notes,
            category,
            created_at,
            sold_articles(
              product_name,
              quantity,
              unit_price,
              category
            )
          `),
      ])

      if (salesError) throw salesError

      // 1. c) Si aucun utilisateur Auth/Employee n'est retourné, créer des gérants virtuels à partir des boutiques des ventes
      if (users.length === 0 && sales && sales.length > 0) {
        const uniqueShops = Array.from(new Set(sales.map(s => s.shop_id || 'default-shop')))
        users = uniqueShops.map((sid, idx) => ({
          id: `user_shop_${idx}`,
          shop_id: sid,
          name: sid === 'default-shop' ? 'Propriétaire Chantal' : `Commerçant #${sid.replace('SHOP-', '')}`,
          email: sid === 'default-shop' ? 'chantal@cahier.com' : `proprio_${sid.toLowerCase().slice(-6)}@cahier.com`,
          role: 'owner',
          created_at: new Date().toISOString()
        }))
      }

      const stats = buildAdminStats(users, sales || [], shopsRows || [], productsRows || [])
      return NextResponse.json(stats)
    }

    return NextResponse.json({ error: 'Supabase non configuré sur le serveur' }, { status: 503 })

  } catch (err) {
    console.error('Erreur GET /api/admin:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erreur inconnue' },
      { status: 500 }
    )
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { isAuthorized } = await authorizeAdminRequest(request)
    if (!isAuthorized) {
      return NextResponse.json({ error: 'Accès non autorisé : session administrateur valide requise.' }, { status: 403 })
    }
    if (!isSupabaseConfigured()) {
      return NextResponse.json({ error: 'Supabase non configuré sur le serveur' }, { status: 503 })
    }

    const body = await request.json()
    const shopId = String(body.shopId || body.shop_id || '').trim()
    if (!shopId) {
      return NextResponse.json({ error: 'Identifiant boutique manquant.' }, { status: 400 })
    }

    const ownerEmail = String(body.ownerEmail || body.owner_email || '').toLowerCase().trim()
    const isProtectedLifetime = LIFETIME_OWNER_EMAILS.includes(ownerEmail)
    if (isProtectedLifetime && body.subscription_status === 'suspended') {
      return NextResponse.json(
        { error: 'Ce compte fondateur dispose d’un accès à vie et ne peut pas être suspendu.' },
        { status: 403 }
      )
    }

    const updates: Record<string, any> = {}
    if (body.subscription_plan !== undefined) {
      const plan = isProtectedLifetime ? 'lifetime' : String(body.subscription_plan)
      updates.subscription_plan = plan
      if (body.monthly_revenue_fcfa === undefined && Object.prototype.hasOwnProperty.call(PLAN_MRR_DEFAULTS, plan)) {
        updates.monthly_revenue_fcfa = PLAN_MRR_DEFAULTS[plan]
      }
      if (body.subscription_status === undefined) {
        updates.subscription_status = plan === 'lifetime' ? 'lifetime' : plan === 'trial' ? 'trial' : 'active'
      }
    }
    if (body.subscription_status !== undefined) {
      updates.subscription_status = isProtectedLifetime ? 'lifetime' : String(body.subscription_status)
      if (updates.subscription_status !== 'suspended') {
        updates.suspended_reason = null
      }
    }
    if (body.monthly_revenue_fcfa !== undefined) {
      updates.monthly_revenue_fcfa = Math.max(0, Math.round(Number(body.monthly_revenue_fcfa) || 0))
    }
    if (body.suspended_reason !== undefined) {
      updates.suspended_reason = body.suspended_reason ? String(body.suspended_reason).trim() : null
    }

    const { data, error } = await (supabase.from('shops') as any)
      .update(updates)
      .eq('id', shopId)
      .select()
      .maybeSingle()

    if (error) {
      const msg = String(error.message || '')
      if (msg.includes('subscription_status') || msg.includes('monthly_revenue_fcfa') || error.code === '42703') {
        return NextResponse.json(
          {
            error:
              'Les colonnes abonnement ne sont pas encore créées sur Supabase. Exécutez la migration 020_shop_subscription_controls.sql dans SQL Editor.',
            needsMigration: true,
          },
          { status: 400 }
        )
      }
      throw error
    }

    return NextResponse.json({ success: true, shop: data })
  } catch (err) {
    console.error('Erreur PATCH /api/admin:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erreur lors de la mise à jour de la boutique.' },
      { status: 500 }
    )
  }
}

// Fonction de formatage propre des noms de boutiques
function formatShopName(sid: string, ownerName?: string): string {
  if (ownerName && ownerName !== 'Utilisateur' && ownerName !== 'Propriétaire' && !ownerName.startsWith('Commerçant')) {
    return ownerName
  }
  if (sid === 'default-shop') {
    return 'Boutique Chantal'
  }
  if (sid.startsWith('SHOP-')) {
    return `Boutique #${sid.replace('SHOP-', '')}`
  }
  if (sid.length > 15) {
    return `Boutique #${sid.slice(0, 8).toUpperCase()}`
  }
  return `Boutique ${sid}`
}

// Fonction d'agrégation d'indicateurs
function buildAdminStats(users: any[], sales: any[], shopsRows: any[] = [], productsRows: any[] = []) {
  // Table d'alias shop_code -> canonical UUID pour éviter tout doublon dans /admin
  const codeToCanonicalId = new Map<string, string>()
  const canonicalShops = new Map<string, { id: string; name: string; shop_code?: string | null; created_at?: string }>()
  for (const sr of shopsRows) {
    if (!sr?.id) continue
    canonicalShops.set(sr.id, sr)
    if (sr.shop_code) {
      codeToCanonicalId.set(String(sr.shop_code).trim().toLowerCase(), sr.id)
    }
  }
  const resolveCanonicalShopId = (rawId?: string): string => {
    const val = String(rawId || 'default-shop').trim()
    return codeToCanonicalId.get(val.toLowerCase()) || val
  }

  const shopMap: Record<string, {
    shop_id: string
    name: string
    owner_email: string
    transactions_count: number
    products_count: number
    total_sales: number
    cash_balance: number
    employees_count: number
    created_at: string
    last_sale_at: string | null
    has_shop_record: boolean
    sync_status: 'active' | 'idle' | 'warning'
    subscription_status: 'trial' | 'active' | 'lifetime' | 'suspended'
    subscription_plan: 'trial' | 'solo' | 'pro' | 'multi' | 'solo_annual' | 'pro_annual' | 'multi_annual' | 'lifetime'
    monthly_revenue_fcfa: number
    suspended_reason?: string | null
  }> = {}

  // 0. Pré-charger toutes les boutiques officielles de public.shops + mapper owner_id -> email
  const userEmailById = new Map<string, string>()
  for (const u of users) {
    if (u.id && u.email) userEmailById.set(u.id, u.email)
    if (u.user_id && u.email) userEmailById.set(u.user_id, u.email)
  }

  for (const sr of shopsRows) {
    if (!sr?.id) continue
    const ownerEmail = (sr.owner_id && userEmailById.get(sr.owner_id)) || ''
    const isLifetime = LIFETIME_OWNER_EMAILS.includes(ownerEmail.toLowerCase().trim())
    const rawPlan = isLifetime ? 'lifetime' : (sr.subscription_plan || 'trial')
    const rawStatus = isLifetime ? 'lifetime' : (sr.subscription_status || 'trial')
    const rawMrr = isLifetime ? 0 : Number(sr.monthly_revenue_fcfa ?? PLAN_MRR_DEFAULTS[rawPlan] ?? 0)

    shopMap[sr.id] = {
      shop_id: sr.id,
      name: sr.name || formatShopName(sr.id),
      owner_email: ownerEmail,
      transactions_count: 0,
      products_count: 0,
      total_sales: 0,
      cash_balance: 0,
      employees_count: 0,
      created_at: sr.created_at || new Date().toISOString(),
      last_sale_at: null,
      has_shop_record: true,
      sync_status: 'idle',
      subscription_status: rawStatus,
      subscription_plan: rawPlan,
      monthly_revenue_fcfa: Number.isFinite(rawMrr) ? rawMrr : 0,
      suspended_reason: sr.suspended_reason || null,
    }
  }

  // 1. Identifier les boutiques et leurs propriétaires/employés
  users.forEach(u => {
    const sid = resolveCanonicalShopId(u.shop_id)
    const isLifetimeUser = LIFETIME_OWNER_EMAILS.includes((u.email || '').toLowerCase().trim())
    if (!shopMap[sid]) {
      shopMap[sid] = {
        shop_id: sid,
        name: formatShopName(sid, u.role === 'owner' ? u.name : undefined),
        owner_email: u.role === 'owner' ? u.email : '',
        transactions_count: 0,
        products_count: 0,
        total_sales: 0,
        cash_balance: 0,
        employees_count: 0,
        created_at: u.created_at || new Date().toISOString(),
        last_sale_at: null,
        has_shop_record: canonicalShops.has(sid),
        sync_status: canonicalShops.has(sid) ? 'idle' : 'warning',
        subscription_status: isLifetimeUser ? 'lifetime' : 'trial',
        subscription_plan: isLifetimeUser ? 'lifetime' : 'trial',
        monthly_revenue_fcfa: 0,
        suspended_reason: null,
      }
    }
    if (u.role === 'owner') {
      if (!canonicalShops.get(sid)?.name) {
        shopMap[sid].name = formatShopName(sid, u.name)
      }
      shopMap[sid].owner_email = u.email
      if (isLifetimeUser) {
        shopMap[sid].subscription_status = 'lifetime'
        shopMap[sid].subscription_plan = 'lifetime'
        shopMap[sid].monthly_revenue_fcfa = 0
        shopMap[sid].suspended_reason = null
      }
    }
    shopMap[sid].employees_count += 1
  })

  // 1.b Compter les produits synchronisés par boutique
  productsRows.forEach(p => {
    const sid = resolveCanonicalShopId(p.shop_id)
    if (shopMap[sid]) {
      shopMap[sid].products_count += 1
    }
  })

  // 2. Agréger les écritures financières par boutique
  sales.forEach(sale => {
    const sid = resolveCanonicalShopId(sale.shop_id)
    if (!shopMap[sid]) {
      shopMap[sid] = {
        shop_id: sid,
        name: formatShopName(sid),
        owner_email: sid === 'default-shop' ? 'chantal@cahier.com' : `proprio_${sid.toLowerCase().slice(-6)}@cahier.com`,
        transactions_count: 0,
        products_count: 0,
        total_sales: 0,
        cash_balance: 0,
        employees_count: 1,
        created_at: sale.created_at || new Date().toISOString(),
        last_sale_at: null,
        has_shop_record: canonicalShops.has(sid),
        sync_status: canonicalShops.has(sid) ? 'idle' : 'warning',
        subscription_status: 'trial',
        subscription_plan: 'trial',
        monthly_revenue_fcfa: 0,
        suspended_reason: null,
      }
    }

    const item = shopMap[sid]
    if (sale.created_at) {
      if (!item.last_sale_at || new Date(sale.created_at).getTime() > new Date(item.last_sale_at).getTime()) {
        item.last_sale_at = sale.created_at
      }
    }
    if (sale.status !== 'crossed_out') {
      item.transactions_count += 1
      const total = sale.total_amount ?? sale.total ?? 0

      // Calcul du chiffre d'affaires (tous les types de ventes)
      const isSale = ['cash_in', 'sale', 'sale_cash', 'sale_credit'].includes(sale.type) || sale.pen_color === 'blue' || sale.pen_color === 'yellow'
      if (isSale) {
        item.total_sales += total
      }

      // Calcul du solde de caisse réel via le moteur canonique
      item.cash_balance += getItemCashDelta(sale)
    }
  })

  // Calcul du voyant de santé sync (actif < 72h, en attente si OK sans vente récente, alerte si fiche shops absente)
  const nowMs = Date.now()
  const ACTIVE_WINDOW_MS = 72 * 60 * 60 * 1000
  Object.values(shopMap).forEach(item => {
    if (!item.has_shop_record) {
      item.sync_status = 'warning'
    } else if (item.last_sale_at && (nowMs - new Date(item.last_sale_at).getTime()) <= ACTIVE_WINDOW_MS) {
      item.sync_status = 'active'
    } else {
      item.sync_status = 'idle'
    }
  })

  const shopsList = Object.values(shopMap).sort((a, b) => b.transactions_count - a.transactions_count)

  // 3. Calculer le nombre de boutiques distinctes par client (regroupées par e-mail)
  const emailShopsMap: Record<string, Set<string>> = {}

  // A. Récolter depuis la liste des utilisateurs auth/employees
  users.forEach(u => {
    const email = (u.email || '').toLowerCase().trim()
    const sid = u.shop_id || 'default-shop'
    if (email) {
      if (!emailShopsMap[email]) emailShopsMap[email] = new Set()
      emailShopsMap[email].add(sid)
    }
  })

  // B. Récolter depuis les propriétaires enregistrés sur les boutiques
  shopsList.forEach(s => {
    const email = (s.owner_email || '').toLowerCase().trim()
    if (email) {
      if (!emailShopsMap[email]) emailShopsMap[email] = new Set()
      emailShopsMap[email].add(s.shop_id)
    }
  })

  // Formater les utilisateurs avec le nombre de boutiques distinctes et leurs noms
  const formattedUsers = users.map(u => {
    const email = (u.email || '').toLowerCase().trim()
    const ownedSet = emailShopsMap[email] || new Set([u.shop_id || 'default-shop'])
    const distinctShopsCount = ownedSet.size
    const ownedShopNames = Array.from(ownedSet).map(sid => shopMap[sid]?.name || formatShopName(sid))

    return {
      id: u.id,
      shop_id: u.shop_id,
      name: u.name,
      email: u.email,
      role: u.role,
      distinct_shops_count: distinctShopsCount,
      owned_shops: ownedShopNames,
      created_at: u.created_at
    }
  })

  // Indicateurs globaux
  const totalBoutiques = shopsList.length
  const totalUsers = Math.max(users.length, totalBoutiques)
  const globalTransactions = sales.filter(s => s.status !== 'crossed_out').length
  const globalVolumeSales = shopsList.reduce((acc, s) => acc + s.total_sales, 0)
  const totalMonthlyRevenue = shopsList
    .filter(s => s.subscription_status === 'active')
    .reduce((acc, s) => acc + (s.monthly_revenue_fcfa || 0), 0)
  const suspendedCount = shopsList.filter(s => s.subscription_status === 'suspended').length

  const formattedSales = sales.map(s => ({
    id: s.id,
    date: s.date || (s.created_at ? s.created_at.slice(0, 10) : ''),
    time: s.time || '',
    client: s.client_name || s.client || 'Client anonyme',
    total: s.total_amount ?? s.total ?? 0,
    paid: s.paid_amount ?? s.paid ?? 0,
    debt: s.debt_amount ?? s.debt ?? 0,
    status: s.status,
    type: s.type,
    pen_color: s.pen_color || 'blue',
    notes: s.notes || '',
    category: s.category || 'Divers',
    articles: (s.sold_articles || s.articles || []).map((art: any) => ({
      name: art.product_name || art.name,
      quantity: art.quantity,
      unit_price: art.unit_price,
      category: art.category || 'Divers'
    }))
  }))

  return {
    kpis: {
      totalBoutiques,
      totalUsers,
      globalTransactions,
      globalVolumeSales,
      totalMonthlyRevenue,
      suspendedCount,
    },
    shops: shopsList,
    users: formattedUsers,
    allSales: formattedSales
  }
}
