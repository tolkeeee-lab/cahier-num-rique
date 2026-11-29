-- Migration 031: Backfill missing public.shops rows for existing owners (e.g. Saizonou / JOHN MARKET SHOP-553426)
-- and normalize legacy SHOP-* codes + user_id in public.employees so multi-device sync & RLS work for 100% of accounts.

-- 1. Backfill missing shops for every owner in auth.users
INSERT INTO public.shops (id, owner_id, name, shop_code, activity, created_at, updated_at)
SELECT
  u.id,
  u.id,
  COALESCE(
    NULLIF(TRIM(u.raw_user_meta_data->>'shop_name'), ''),
    NULLIF(TRIM(u.raw_user_meta_data->>'full_name'), ''),
    'Ma Boutique'
  ),
  COALESCE(
    NULLIF(TRIM(u.raw_user_meta_data->>'shop_id'), ''),
    'BTQ-' || UPPER(SUBSTR(u.id::text, 1, 6))
  ),
  COALESCE(NULLIF(TRIM(u.raw_user_meta_data->>'shop_activity'), ''), 'boutique'),
  COALESCE(u.created_at, NOW()),
  NOW()
FROM auth.users u
WHERE COALESCE(LOWER(u.raw_user_meta_data->>'role'), 'owner') <> 'employee'
  AND NOT EXISTS (
    SELECT 1 FROM public.shops s WHERE s.owner_id = u.id OR s.id = u.id
  )
ON CONFLICT (id) DO NOTHING;

-- 2. Normalize legacy SHOP-* shop_id values in public.employees to canonical shop UUID
UPDATE public.employees e
SET shop_id = s.id::text
FROM public.shops s
WHERE s.shop_code IS NOT NULL
  AND LOWER(TRIM(e.shop_id)) = LOWER(TRIM(s.shop_code))
  AND e.shop_id <> s.id::text;

-- 3. Backfill employees.user_id from auth.users so both user_id and email RLS policies match
UPDATE public.employees e
SET user_id = u.id
FROM auth.users u
WHERE e.user_id IS NULL
  AND LOWER(TRIM(e.email)) = LOWER(TRIM(u.email));
