import { NextRequest, NextResponse } from 'next/server'
import { supabase, isBackendSupabaseConfigured } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const buildId = process.env.NEXT_PUBLIC_BUILD_ID || 'dev'
  const isKeepAlive = request.nextUrl.searchParams.get('keepalive') === '1'
  let db: 'alive' | 'skipped' | 'unreachable' = 'skipped'

  if (isKeepAlive && isBackendSupabaseConfigured()) {
    try {
      // Requête PostgreSQL minimale (HEAD uniquement, aucune donnée privée lue ni exposée)
      const { error } = await supabase
        .from('shops')
        .select('id', { head: true, count: 'exact' })
      db = error ? 'unreachable' : 'alive'
    } catch {
      db = 'unreachable'
    }
  }

  return NextResponse.json(
    isKeepAlive ? { buildId, db } : { buildId },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      },
    }
  )
}
