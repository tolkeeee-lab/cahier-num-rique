import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { supabase, isBackendSupabaseConfigured } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

function getAnonAuthClient() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '')
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '')
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim()
  if (!url || !anonKey) return null
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/**
 * POST /api/auth/accept-invite
 *
 * Valide et consomme de façon atomique un code d'invitation unique `INV-XXXX`
 * côté serveur, crée (ou confirme) le compte Auth de l'employé sans mur de
 * confirmation e-mail, puis l'attache à la boutique avec le rôle exact de
 * l'invitation (`employee` ou `admin`).
 */
export async function POST(request: NextRequest) {
  try {
    if (!isBackendSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return NextResponse.json(
        { error: 'Service d’activation directe indisponible sur cet environnement.' },
        { status: 503 }
      )
    }

    const body = await request.json().catch(() => null)
    const inviteCode = String(body?.inviteCode || '').trim().toUpperCase()
    const email = String(body?.email || '').trim().toLowerCase()
    const password = String(body?.password || '')
    const rawName = String(body?.name || '').trim()

    if (!inviteCode || !/^INV-[A-Z0-9]{4,16}$/.test(inviteCode)) {
      return NextResponse.json(
        { error: "Code d'invitation invalide. Format attendu : INV-XXXX." },
        { status: 400 }
      )
    }

    if (!email || !email.includes('@')) {
      return NextResponse.json(
        { error: 'Adresse e-mail invalide.' },
        { status: 400 }
      )
    }

    if (!password || password.length < 6) {
      return NextResponse.json(
        { error: 'Le mot de passe doit contenir au moins 6 caractères.' },
        { status: 400 }
      )
    }

    // 1. Vérifier le code d'invitation AVANT de créer le moindre compte Auth
    const { data: invite, error: inviteErr } = await supabase
      .from('shop_invites')
      .select('id, shop_id, code, invitee_name, role, status, expires_at')
      .eq('code', inviteCode)
      .maybeSingle()

    if (inviteErr) {
      console.error('[accept-invite] Erreur lecture shop_invites:', inviteErr.message)
      return NextResponse.json(
        { error: "Impossible de vérifier le code d'invitation." },
        { status: 500 }
      )
    }

    if (!invite) {
      return NextResponse.json(
        { error: `Code d'invitation introuvable (${inviteCode}). Demandez un nouveau lien au propriétaire.` },
        { status: 404 }
      )
    }

    if (invite.status === 'revoked') {
      return NextResponse.json(
        { error: 'Cette invitation a été révoquée par le propriétaire.' },
        { status: 403 }
      )
    }

    if (invite.status === 'accepted') {
      return NextResponse.json(
        { error: 'Cette invitation a déjà été utilisée. Demandez un nouveau code au propriétaire.' },
        { status: 409 }
      )
    }

    if (invite.expires_at && new Date(invite.expires_at).getTime() < Date.now()) {
      return NextResponse.json(
        { error: 'Cette invitation a expiré. Demandez un nouveau code au propriétaire.' },
        { status: 410 }
      )
    }

    // 2. Récupérer la boutique cible
    const { data: shop, error: shopErr } = await supabase
      .from('shops')
      .select('id, name, shop_code, activity')
      .eq('id', invite.shop_id)
      .maybeSingle()

    if (shopErr || !shop) {
      return NextResponse.json(
        { error: 'Boutique associée introuvable.' },
        { status: 404 }
      )
    }

    const assignedRole = invite.role === 'admin' ? 'admin' : 'employee'
    const finalName = rawName || String(invite.invitee_name || '').trim() || email.split('@')[0] || 'Employé'

    // 3. Créer le compte Auth déjà confirmé (ou rattacher en toute sécurité un compte existant)
    let userId: string | null = null

    const { data: created, error: createErr } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: finalName,
        shop_name: shop.name || 'Ma Boutique',
        shop_id: String(shop.id),
        shop_activity: shop.activity || 'boutique',
        role: assignedRole,
      },
    })

    if (!createErr && created?.user?.id) {
      userId = created.user.id
    } else {
      const errMsg = (createErr?.message || '').toLowerCase()
      const alreadyExists =
        errMsg.includes('already') ||
        errMsg.includes('registered') ||
        errMsg.includes('exists') ||
        createErr?.status === 422

      if (!alreadyExists) {
        console.error('[accept-invite] Erreur createUser:', createErr?.message)
        return NextResponse.json(
          { error: createErr?.message || 'Impossible de créer le compte employé.' },
          { status: 400 }
        )
      }

      // Le compte existe déjà : vérifier si le mot de passe est valide ou s'il s'agit d'un compte orphelin non confirmé
      const anonClient = getAnonAuthClient()
      if (anonClient) {
        const { data: signInData } = await anonClient.auth.signInWithPassword({ email, password })
        if (signInData?.user?.id) {
          userId = signInData.user.id
        }
      }

      if (!userId) {
        // Rechercher l'utilisateur pour voir s'il s'agit d'une tentative précédente non confirmée et sans boutique
        const { data: listed } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 })
        const existingUser = (listed?.users || []).find(
          (u) => (u.email || '').trim().toLowerCase() === email
        )

        if (!existingUser) {
          return NextResponse.json(
            { error: 'Un compte existe déjà avec cet e-mail. Vérifiez votre mot de passe ou connectez-vous.' },
            { status: 409 }
          )
        }

        if (existingUser.email_confirmed_at) {
          return NextResponse.json(
            { error: 'Un compte confirmé existe déjà avec cet e-mail. Utilisez le mot de passe de ce compte ou un autre e-mail.' },
            { status: 409 }
          )
        }

        // Vérifier que cet utilisateur non confirmé n'est déjà propriétaire d'aucune boutique
        const { data: ownedShops } = await supabase
          .from('shops')
          .select('id')
          .eq('owner_id', existingUser.id)
          .limit(1)

        if (ownedShops && ownedShops.length > 0) {
          return NextResponse.json(
            { error: 'Cet e-mail appartient déjà à un compte propriétaire. Utilisez une autre adresse e-mail.' },
            { status: 409 }
          )
        }

        const { error: updateErr } = await supabase.auth.admin.updateUserById(existingUser.id, {
          password,
          email_confirm: true,
          user_metadata: {
            ...(existingUser.user_metadata || {}),
            full_name: finalName,
            shop_name: shop.name || 'Ma Boutique',
            shop_id: String(shop.id),
            shop_activity: shop.activity || 'boutique',
            role: assignedRole,
          },
        })

        if (updateErr) {
          console.error('[accept-invite] Erreur updateUserById:', updateErr.message)
          return NextResponse.json(
            { error: 'Impossible de finaliser le compte existant.' },
            { status: 500 }
          )
        }

        userId = existingUser.id
      }
    }

    if (!userId) {
      return NextResponse.json(
        { error: 'Impossible de résoudre le compte utilisateur.' },
        { status: 500 }
      )
    }

    // 4. Consommer l'invitation de façon atomique (anti double-utilisation concurrente)
    const nowIso = new Date().toISOString()
    const { data: consumed, error: consumeErr } = await supabase
      .from('shop_invites')
      .update({
        status: 'accepted',
        accepted_by: userId,
        updated_at: nowIso,
      })
      .eq('id', invite.id)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle()

    if (consumeErr || !consumed) {
      return NextResponse.json(
        { error: 'Cette invitation vient tout juste d’être utilisée ou révoquée.' },
        { status: 409 }
      )
    }

    // 5. Nettoyer d'éventuelles lignes employé pré-enregistrées avec le même email (non owner)
    await supabase
      .from('employees')
      .delete()
      .ilike('email', email)
      .neq('id', userId)
      .neq('role', 'owner')

    // 6. Rattacher l'employé dans public.employees
    const { error: empErr } = await supabase
      .from('employees')
      .upsert(
        [
          {
            id: userId,
            user_id: userId,
            shop_id: String(shop.id),
            shop_code: shop.shop_code || inviteCode,
            email,
            name: finalName,
            role: assignedRole,
            status: 'active',
            updated_at: nowIso,
          },
        ],
        { onConflict: 'id' }
      )

    if (empErr) {
      console.error('[accept-invite] Erreur upsert employees:', empErr.message)
      return NextResponse.json(
        { error: "Compte créé, mais impossible de rattacher l'employé à la boutique." },
        { status: 500 }
      )
    }

    return NextResponse.json({
      ok: true,
      shopId: String(shop.id),
      shopName: shop.name || 'Ma Boutique',
      shopCode: shop.shop_code || inviteCode,
      role: assignedRole,
    })
  } catch (err: any) {
    console.error('[accept-invite] Exception:', err)
    return NextResponse.json(
      { error: err?.message || "Erreur lors de l'activation de l'invitation." },
      { status: 500 }
    )
  }
}
