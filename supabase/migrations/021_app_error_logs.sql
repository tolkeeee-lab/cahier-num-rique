-- ============================================================================
-- Migration 021 : Table centralisée des logs d'erreurs (Radar Super-Admin)
-- ============================================================================
-- Permet de remonter silencieusement les erreurs critiques (HTTP 4xx/5xx,
-- crash runtime, échecs de sync Supabase) vers Supabase afin que le fondateur
-- détecte les incidents clients en temps réel sans dépendre d'un appel client.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.app_error_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  app_name VARCHAR(60) NOT NULL DEFAULT 'cahier-num-rique',
  shop_id VARCHAR(255),
  user_id UUID,
  user_email VARCHAR(255),
  category VARCHAR(50) NOT NULL DEFAULT 'runtime',
  status_code INTEGER,
  url TEXT,
  message TEXT NOT NULL,
  stack TEXT,
  context_json JSONB,
  user_agent TEXT
);

CREATE INDEX IF NOT EXISTS idx_app_error_logs_created_at ON public.app_error_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_app_error_logs_shop_id ON public.app_error_logs(shop_id);
CREATE INDEX IF NOT EXISTS idx_app_error_logs_category ON public.app_error_logs(category);

ALTER TABLE public.app_error_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_error_logs_insert_authenticated" ON public.app_error_logs;
DROP POLICY IF EXISTS "app_error_logs_select_super_admin" ON public.app_error_logs;

-- Tout utilisateur connecté peut envoyer un rapport d'incident (jamais lire ceux des autres)
CREATE POLICY "app_error_logs_insert_authenticated"
ON public.app_error_logs
FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() IS NOT NULL
);

-- Seul le Super-Admin (ou service_role) peut consulter tous les logs
CREATE POLICY "app_error_logs_select_super_admin"
ON public.app_error_logs
FOR SELECT
TO authenticated
USING (
  auth.jwt()->>'role' = 'service_role'
  OR LOWER(TRIM(COALESCE(auth.jwt()->>'email', ''))) IN (
    'tolkeeee@gmail.com',
    'tolkeeeee@gmail.com',
    'admin@cahier.com'
  )
);
