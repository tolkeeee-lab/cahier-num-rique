-- ============================================================================
-- Migration 022 : Invitations vendeurs sécurisées à usage unique (INV-XXXX)
-- ============================================================================
-- Remplace le code boutique permanent dans les liens d'invitation par un code
-- unique `INV-XXXX` stocké en base, révocable instantanément par le patron,
-- expirant après 7 jours et consommé dès la première utilisation.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.shop_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id VARCHAR(255) NOT NULL,
  code VARCHAR(24) NOT NULL UNIQUE,
  invitee_name VARCHAR(255) NOT NULL,
  invitee_phone VARCHAR(50),
  role VARCHAR(30) NOT NULL DEFAULT 'employee' CHECK (role IN ('employee', 'admin')),
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
  created_by UUID,
  accepted_by UUID,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shop_invites_shop_id ON public.shop_invites(shop_id);
CREATE INDEX IF NOT EXISTS idx_shop_invites_code ON public.shop_invites(code);
CREATE INDEX IF NOT EXISTS idx_shop_invites_status ON public.shop_invites(status);

ALTER TABLE public.shop_invites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "shop_invites_owner_all" ON public.shop_invites;

-- Seul le propriétaire de la boutique peut créer, voir et révoquer ses invitations
CREATE POLICY "shop_invites_owner_all"
ON public.shop_invites
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.shops s
    WHERE s.id::text = shop_invites.shop_id
      AND s.owner_id = (SELECT auth.uid())
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.shops s
    WHERE s.id::text = shop_invites.shop_id
      AND s.owner_id = (SELECT auth.uid())
  )
);

-- ============================================================================
-- Mise à jour de public.join_shop_by_code :
--   1) Code `INV-XXXX` : vérifie statut 'pending' + non expiré, consomme
--      l'invitation ('accepted') de manière atomique et attribue le rôle exact.
--   2) Code `BTQ-XXXXX` / UUID : rétro-compatibilité stricte en role='employee'.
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
  v_invite RECORD;
  v_shop RECORD;
  v_final_name TEXT;
  v_assigned_role TEXT := 'employee';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise pour rejoindre une boutique.';
  END IF;

  IF v_clean_code = '' THEN
    RAISE EXCEPTION 'Code boutique ou code d''invitation obligatoire.';
  END IF;

  -- Cas 1 : Code d'invitation unique INV-XXXX (sécurisé, révocable, usage unique)
  IF v_clean_code LIKE 'INV-%' THEN
    SELECT *
    INTO v_invite
    FROM public.shop_invites
    WHERE UPPER(TRIM(code)) = v_clean_code
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Code d''invitation introuvable (%). Demandez un nouveau lien au propriétaire.', v_clean_code;
    END IF;

    IF v_invite.status = 'revoked' THEN
      RAISE EXCEPTION 'Cette invitation a été révoquée par le propriétaire.';
    END IF;

    IF v_invite.status = 'accepted' THEN
      RAISE EXCEPTION 'Cette invitation a déjà été utilisée. Demandez un nouveau code au propriétaire.';
    END IF;

    IF v_invite.expires_at < NOW() THEN
      RAISE EXCEPTION 'Cette invitation a expiré. Demandez un nouveau code au propriétaire.';
    END IF;

    SELECT s.id, s.name, s.shop_code, s.activity
    INTO v_shop
    FROM public.shops s
    WHERE s.id::text = v_invite.shop_id
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Boutique associée introuvable.';
    END IF;

    v_assigned_role := CASE WHEN v_invite.role = 'admin' THEN 'admin' ELSE 'employee' END;
    v_final_name := COALESCE(
      NULLIF(TRIM(p_name), ''),
      NULLIF(TRIM(v_invite.invitee_name), ''),
      NULLIF(TRIM(COALESCE(auth.jwt()->'user_metadata'->>'full_name', '')), ''),
      SPLIT_PART(v_email, '@', 1),
      'Employé'
    );

    -- Consommer l'invitation (usage unique garanti)
    UPDATE public.shop_invites
    SET status = 'accepted',
        accepted_by = v_uid,
        updated_at = NOW()
    WHERE id = v_invite.id;
  ELSE
    -- Cas 2 : Rétro-compatibilité code boutique BTQ-XXXXX ou UUID (toujours forcé 'employee')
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

    v_assigned_role := 'employee';
    v_final_name := COALESCE(
      NULLIF(TRIM(p_name), ''),
      NULLIF(TRIM(COALESCE(auth.jwt()->'user_metadata'->>'full_name', '')), ''),
      SPLIT_PART(v_email, '@', 1),
      'Employé'
    );
  END IF;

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
    v_assigned_role,
    'active',
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    user_id = EXCLUDED.user_id,
    shop_id = EXCLUDED.shop_id,
    shop_code = EXCLUDED.shop_code,
    email = COALESCE(EXCLUDED.email, public.employees.email),
    name = COALESCE(NULLIF(EXCLUDED.name, ''), public.employees.name),
    role = CASE WHEN public.employees.role = 'owner' THEN 'owner' ELSE EXCLUDED.role END,
    status = 'active',
    updated_at = NOW();

  RETURN jsonb_build_object(
    'shop_id', v_shop.id::text,
    'shop_name', COALESCE(v_shop.name, 'Ma Boutique'),
    'shop_code', COALESCE(v_shop.shop_code, v_clean_code),
    'activity', COALESCE(v_shop.activity, 'boutique'),
    'role', v_assigned_role
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_shop_by_code(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_shop_by_code(TEXT, TEXT) TO authenticated;
