-- ============================================================================
-- Migration 020 : Rattachement sécurisé d'un employé par Code Boutique
-- ============================================================================
-- Problème corrigé :
--   La politique RLS `employees_owner_insert` n'autorise que le propriétaire
--   (s.owner_id = auth.uid()) à insérer dans public.employees.
--   Lorsqu'un employé crée son propre compte via le Code Boutique (BTQ-XXXXX),
--   l'upsert client était silencieux/rejeté par RLS -> private.user_shop_ids()
--   restait vide -> l'employé ne voyait pas les ventes/stock du patron.
--
-- Solution :
--   RPC `join_shop_by_code(p_shop_code, p_name)` en SECURITY DEFINER :
--   - Exige un utilisateur authentifié (auth.uid() IS NOT NULL)
--   - Résout le vrai UUID boutique depuis public.shops (code court ou UUID)
--   - Force strictement role = 'employee' (impossible de s'auto-promouvoir owner)
--   - Met à jour ou crée la ligne de l'employé dans public.employees
-- ============================================================================

CREATE OR REPLACE FUNCTION public.join_shop_by_code(
  p_shop_code TEXT,
  p_name TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT := LOWER(TRIM(COALESCE(auth.jwt()->>'email', '')));
  v_clean_code TEXT := UPPER(TRIM(COALESCE(p_shop_code, '')));
  v_short_hex TEXT;
  v_shop RECORD;
  v_final_name TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise pour rejoindre une boutique.';
  END IF;

  IF v_clean_code = '' THEN
    RAISE EXCEPTION 'Code boutique obligatoire.';
  END IF;

  -- Extraire les 5 caractères hexadécimaux après BTQ- / SHOP- si présent
  v_short_hex := LOWER(REGEXP_REPLACE(v_clean_code, '^(BTQ-|SHOP-|CAH-)', ''));

  SELECT s.id, s.name, s.shop_code, s.activity
  INTO v_shop
  FROM public.shops s
  WHERE UPPER(TRIM(COALESCE(s.shop_code, ''))) = v_clean_code
     OR LOWER(s.id::text) = LOWER(v_clean_code)
     OR (LENGTH(v_short_hex) >= 5 AND LOWER(s.id::text) LIKE v_short_hex || '%')
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Code boutique introuvable : %', v_clean_code;
  END IF;

  v_final_name := COALESCE(
    NULLIF(TRIM(p_name), ''),
    NULLIF(TRIM(COALESCE(auth.jwt()->'user_metadata'->>'full_name', '')), ''),
    SPLIT_PART(v_email, '@', 1),
    'Employé'
  );

  -- Nettoyer d'éventuelles invitations résiduelles pour cet e-mail sur cette boutique
  IF v_email <> '' THEN
    DELETE FROM public.employees
    WHERE LOWER(TRIM(email)) = v_email
      AND id <> v_uid
      AND role <> 'owner';
  END IF;

  INSERT INTO public.employees (
    id,
    user_id,
    shop_id,
    shop_code,
    email,
    name,
    role,
    status,
    updated_at
  )
  VALUES (
    v_uid,
    v_uid,
    v_shop.id::text,
    COALESCE(v_shop.shop_code, v_clean_code),
    NULLIF(v_email, ''),
    v_final_name,
    'employee',
    'active',
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    user_id = EXCLUDED.user_id,
    shop_id = EXCLUDED.shop_id,
    shop_code = EXCLUDED.shop_code,
    email = COALESCE(EXCLUDED.email, public.employees.email),
    name = COALESCE(NULLIF(EXCLUDED.name, ''), public.employees.name),
    role = CASE WHEN public.employees.role = 'owner' THEN 'owner' ELSE 'employee' END,
    status = 'active',
    updated_at = NOW();

  RETURN jsonb_build_object(
    'shop_id', v_shop.id::text,
    'shop_name', COALESCE(v_shop.name, 'Ma Boutique'),
    'shop_code', COALESCE(v_shop.shop_code, v_clean_code),
    'activity', COALESCE(v_shop.activity, 'boutique'),
    'role', 'employee'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_shop_by_code(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_shop_by_code(TEXT, TEXT) TO authenticated;
