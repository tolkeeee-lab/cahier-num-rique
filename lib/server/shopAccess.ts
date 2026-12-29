import { createClient } from '@supabase/supabase-js'
import type { User } from '@supabase/supabase-js'
import { requireAuthenticatedUser } from '@/lib/server/auth'

const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '') || undefined
const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim() || undefined
const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim() || undefined

/**
 * Retourne un client Supabase autorisé pour les opérations serveur :
 * 1. Priorité au Service Role Key si configuré (contourne RLS).
 * 2. Si absent, repli sur l'Anon Key avec le Bearer token de l'utilisateur (respecte RLS 'authenticated').
 */
export function getAuthorizedServerClient(accessToken?: string) {
  if (serviceRoleKey && supabaseUrl) {
    return createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    })
  }

  const key = anonKey
  if (!supabaseUrl || !key) {
    throw new Error('Supabase server authorization is not configured')
  }

  return createClient(supabaseUrl, key, {
    global: {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
}


export type AuthorizedShop = {
  id: string
  shopCode: string | null
  ownerId: string | null
  isPrimaryShop: boolean
  role: string
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function normalizeShopId(value: string) {
  return value.trim()
}

export async function requireShopAccess(
  request: Request,
  requestedShopId: string,
): Promise<{ user: User; shop: AuthorizedShop; accessToken: string; client: any }> {
  const { user, accessToken } = await requireAuthenticatedUser(request)
  const shopId = normalizeShopId(requestedShopId)

  if (!shopId) {
    const error = new Error('Shop identification required')
    ;(error as Error & { status?: number }).status = 400
    throw error
  }

  const client = getAuthorizedServerClient(accessToken)

  let shop: { id: string; shop_code: string | null; owner_id: string | null; name: string | null } | null = null

  // 1. Recherche par UUID exact (uniquement si le format est un UUID valide pour éviter Postgres 22P02)
  if (UUID_REGEX.test(shopId)) {
    const { data, error: shopError } = await client
      .from('shops')
      .select('id, shop_code, owner_id, name')
      .eq('id', shopId)
      .maybeSingle()

    if (shopError) throw shopError
    shop = data
  }

  // 2. Recherche par shop_code (avec ou sans préfixe BTQ- / SHOP-)
  if (!shop) {
    const safeShopId = shopId.replace(/[^a-zA-Z0-9_-]/g, '')
    const rawClean = safeShopId.replace(/^(BTQ-|SHOP-)/i, '').trim()
    if (safeShopId && rawClean) {
      const result = await client
        .from('shops')
        .select('id, shop_code, owner_id, name')
        .or(`shop_code.eq.${safeShopId},shop_code.ilike.%${rawClean}%`)
        .limit(1)
        .maybeSingle()

      shop = result.data
    }
  }

  // 3. Recherche par nom officiel de la boutique (ex: "MAFRO")
  if (!shop) {
    const nameResult = await client
      .from('shops')
      .select('id, shop_code, owner_id, name')
      .ilike('name', shopId)
      .limit(1)
      .maybeSingle()

    shop = nameResult.data
  }

  // 4. Si l'utilisateur est propriétaire, résoudre vers sa boutique principale
  if (!shop && user.id) {
    const ownerResult = await client
      .from('shops')
      .select('id, shop_code, owner_id, name')
      .eq('owner_id', user.id)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle()

    shop = ownerResult.data
  }

  // 5. Si l'utilisateur est un employé, résoudre vers la boutique de son assignation (UUID ou legacy shop_code)
  if (!shop && user.email) {
    const empResult = await client
      .from('employees')
      .select('shop_id')
      .eq('email', user.email.toLowerCase())
      .limit(1)
      .maybeSingle()

    const empShopId = empResult.data?.shop_id?.trim()
    if (empShopId) {
      if (UUID_REGEX.test(empShopId)) {
        const empShopRes = await client
          .from('shops')
          .select('id, shop_code, owner_id, name')
          .eq('id', empShopId)
          .maybeSingle()
        shop = empShopRes.data
      } else {
        const empShopRes = await client
          .from('shops')
          .select('id, shop_code, owner_id, name')
          .ilike('shop_code', empShopId)
          .limit(1)
          .maybeSingle()
        shop = empShopRes.data
      }
    }
  }

  // 6. Auto-provisionnement sécurisé pour un propriétaire authentifié dont la ligne shops manque encore
  const userRole = String(user.user_metadata?.role || 'owner').toLowerCase()
  if (!shop && user.id && userRole !== 'employee') {
    const metaShopCode = typeof user.user_metadata?.shop_id === 'string' && user.user_metadata.shop_id.trim()
      ? user.user_metadata.shop_id.trim()
      : (!UUID_REGEX.test(shopId) && /^(SHOP|BTQ)-/i.test(shopId) ? shopId : `BTQ-${user.id.slice(0, 6).toUpperCase()}`)
    const metaShopName =
      (typeof user.user_metadata?.shop_name === 'string' && user.user_metadata.shop_name.trim()) ||
      (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()) ||
      'Ma Boutique'

    const { data: createdShop } = await client
      .from('shops')
      .upsert(
        {
          id: user.id,
          owner_id: user.id,
          name: metaShopName,
          shop_code: metaShopCode,
          activity: String(user.user_metadata?.shop_activity || 'boutique'),
        },
        { onConflict: 'id' }
      )
      .select('id, shop_code, owner_id, name')
      .maybeSingle()

    if (createdShop) {
      shop = createdShop
    }
  }

  if (!shop) {
    const error = new Error('Shop not found')
    ;(error as Error & { status?: number }).status = 404
    throw error
  }

  // Détermine si cette boutique est la boutique principale historique du propriétaire
  // (afin que patron ET employés retrouvent exactement les mêmes ventes historiques sans mélanger les autres boutiques).
  let isPrimaryShop = Boolean(shop.owner_id && shop.id === shop.owner_id)
  if (!isPrimaryShop && shop.owner_id) {
    try {
      const { data: firstShop } = await client
        .from('shops')
        .select('id')
        .eq('owner_id', shop.owner_id)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle()
      isPrimaryShop = Boolean(firstShop?.id && firstShop.id === shop.id)
    } catch {}
  }

  if (shop.owner_id === user.id) {
    return {
      user,
      accessToken,
      shop: { id: shop.id, shopCode: shop.shop_code, ownerId: shop.owner_id, isPrimaryShop, role: 'owner' },
      client,
    }
  }

  const allowedShopKeys = [shop.id, ...(shop.shop_code ? [shop.shop_code] : [])]

  const employeeById = await client
    .from('employees')
    .select('id, email, role, shop_id')
    .in('shop_id', allowedShopKeys)
    .or(`id.eq.${user.id},user_id.eq.${user.id}`)
    .limit(1)
    .maybeSingle()

  if (employeeById.error) throw employeeById.error

  let employee = employeeById.data

  if (!employee && user.email) {
    const employeeByEmail = await client
      .from('employees')
      .select('id, email, role, shop_id')
      .in('shop_id', allowedShopKeys)
      .eq('email', user.email.toLowerCase())
      .limit(1)
      .maybeSingle()

    if (employeeByEmail.error) throw employeeByEmail.error
    employee = employeeByEmail.data
  }

  if (!employee) {
    const error = new Error('You do not have access to this shop')
    ;(error as Error & { status?: number }).status = 403
    throw error
  }

  return {
    user,
    accessToken,
    shop: {
      id: shop.id,
      shopCode: shop.shop_code,
      ownerId: shop.owner_id,
      isPrimaryShop,
      role: employee.role || 'employee',
    },
    client,
  }
}

export function shopAuthorizationErrorResponse(error: unknown) {
  const status =
    error &&
    typeof error === 'object' &&
    'status' in error &&
    typeof error.status === 'number'
      ? error.status
      : 500

  const message =
    error instanceof Error
      ? error.message
      : error && typeof error === 'object' && 'message' in error && typeof (error as { message?: unknown }).message === 'string'
        ? (error as { message: string }).message
        : 'Authorization failed'

  return Response.json({ error: message }, { status })
}

export async function requireShopOwner(
  request: Request,
  requestedShopId: string,
): Promise<{ user: User; shop: AuthorizedShop; accessToken: string; client: any }> {
  const result = await requireShopAccess(request, requestedShopId)
  if (result.shop.role !== 'owner') {
    const error = new Error('Owner permission required')
    ;(error as Error & { status?: number }).status = 403
    throw error
  }
  return result
}
