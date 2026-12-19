-- ============================================================================
-- Migration 020 : Contrôle abonnements, revenus mensuels (MRR) et suspension
-- ============================================================================

ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS subscription_status TEXT NOT NULL DEFAULT 'trial',
  ADD COLUMN IF NOT EXISTS subscription_plan TEXT NOT NULL DEFAULT 'trial',
  ADD COLUMN IF NOT EXISTS monthly_revenue_fcfa INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS suspended_reason TEXT;

-- Accès à vie garanti pour le compte fondateur tolkeeee@gmail.com
UPDATE public.shops s
SET
  subscription_status = 'lifetime',
  subscription_plan = 'lifetime',
  monthly_revenue_fcfa = 0,
  suspended_reason = NULL
FROM auth.users u
WHERE s.owner_id = u.id
  AND lower(u.email) IN ('tolkeeee@gmail.com', 'tolkeeeee@gmail.com', 'admin@cahier.com');
