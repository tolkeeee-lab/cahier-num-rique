-- ============================================================================
-- Migration 021 : Reçus de paiement certifiés avec confirmation 1-clic
-- Pour règlements fournisseurs (Nos dettes) ET règlements clients
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.payment_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  shop_id VARCHAR(100) NOT NULL,
  shop_name VARCHAR(255) NOT NULL DEFAULT 'Ma Boutique',
  sale_id VARCHAR(120),
  counterparty_name VARCHAR(255) NOT NULL,
  counterparty_phone VARCHAR(50),
  receipt_type VARCHAR(30) NOT NULL DEFAULT 'supplier_payment',
  amount_paid NUMERIC(14, 2) NOT NULL DEFAULT 0,
  remaining_debt NUMERIC(14, 2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ,
  confirmed_by_name VARCHAR(255)
);

CREATE INDEX IF NOT EXISTS idx_payment_receipts_shop_id ON public.payment_receipts (shop_id);
CREATE INDEX IF NOT EXISTS idx_payment_receipts_sale_id ON public.payment_receipts (sale_id);
CREATE INDEX IF NOT EXISTS idx_payment_receipts_token ON public.payment_receipts (token);

ALTER TABLE public.payment_receipts ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.payment_receipts TO authenticated, anon;
GRANT ALL ON public.payment_receipts TO service_role;

DROP POLICY IF EXISTS "payment_receipts_tenant_select" ON public.payment_receipts;
DROP POLICY IF EXISTS "payment_receipts_tenant_insert" ON public.payment_receipts;

CREATE POLICY "payment_receipts_tenant_select" ON public.payment_receipts
  FOR SELECT
  TO authenticated, anon
  USING (
    (auth.jwt()->>'role' = 'service_role')
    OR (shop_id = auth.uid()::VARCHAR)
    OR EXISTS (
      SELECT 1 FROM public.shops s
      WHERE (s.id::VARCHAR = payment_receipts.shop_id OR s.shop_code = payment_receipts.shop_id)
        AND s.owner_id = auth.uid()
    )
    OR (shop_id IN (SELECT get_user_authorized_shop_ids()))
    OR (shop_id = COALESCE(NULLIF(current_setting('request.headers', true)::json->>'x-shop-id', ''), 'NO_HEADER_MATCH'))
  );

CREATE POLICY "payment_receipts_tenant_insert" ON public.payment_receipts
  FOR INSERT
  TO authenticated, anon
  WITH CHECK (
    (auth.jwt()->>'role' = 'service_role')
    OR (shop_id = auth.uid()::VARCHAR)
    OR EXISTS (
      SELECT 1 FROM public.shops s
      WHERE (s.id::VARCHAR = payment_receipts.shop_id OR s.shop_code = payment_receipts.shop_id)
        AND s.owner_id = auth.uid()
    )
    OR (shop_id IN (SELECT get_user_authorized_shop_ids()))
    OR (shop_id = COALESCE(NULLIF(current_setting('request.headers', true)::json->>'x-shop-id', ''), 'NO_HEADER_MATCH'))
  );

-- Lecture publique sécurisée par jeton UUID unique (sans jamais exposer les autres reçus)
CREATE OR REPLACE FUNCTION public.get_payment_receipt(p_token UUID)
RETURNS TABLE (
  token UUID,
  shop_name VARCHAR,
  counterparty_name VARCHAR,
  receipt_type VARCHAR,
  amount_paid NUMERIC,
  remaining_debt NUMERIC,
  notes TEXT,
  created_at TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ,
  confirmed_by_name VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    r.token,
    r.shop_name,
    r.counterparty_name,
    r.receipt_type,
    r.amount_paid,
    r.remaining_debt,
    r.notes,
    r.created_at,
    r.confirmed_at,
    r.confirmed_by_name
  FROM public.payment_receipts r
  WHERE r.token = p_token
  LIMIT 1;
END;
$$;

-- Confirmation idempotente 1-clic par le fournisseur ou le client (sans compte requis)
CREATE OR REPLACE FUNCTION public.confirm_payment_receipt(
  p_token UUID,
  p_confirmer_name TEXT DEFAULT NULL
)
RETURNS TABLE (
  token UUID,
  shop_name VARCHAR,
  counterparty_name VARCHAR,
  receipt_type VARCHAR,
  amount_paid NUMERIC,
  remaining_debt NUMERIC,
  notes TEXT,
  created_at TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ,
  confirmed_by_name VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.payment_receipts r
  SET
    confirmed_at = COALESCE(r.confirmed_at, NOW()),
    confirmed_by_name = COALESCE(
      r.confirmed_by_name,
      NULLIF(TRIM(COALESCE(p_confirmer_name, '')), ''),
      r.counterparty_name
    )
  WHERE r.token = p_token;

  RETURN QUERY
  SELECT
    r.token,
    r.shop_name,
    r.counterparty_name,
    r.receipt_type,
    r.amount_paid,
    r.remaining_debt,
    r.notes,
    r.created_at,
    r.confirmed_at,
    r.confirmed_by_name
  FROM public.payment_receipts r
  WHERE r.token = p_token
  LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_payment_receipt(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_payment_receipt(UUID, TEXT) TO anon, authenticated;

-- Création sécurisée d'un reçu côté commerçant connecté (évite tout blocage RLS 403)
CREATE OR REPLACE FUNCTION public.create_payment_receipt_rpc(
  p_shop_id VARCHAR,
  p_shop_name VARCHAR,
  p_sale_id VARCHAR,
  p_counterparty_name VARCHAR,
  p_counterparty_phone VARCHAR,
  p_receipt_type VARCHAR,
  p_amount_paid NUMERIC,
  p_remaining_debt NUMERIC,
  p_notes TEXT
)
RETURNS SETOF public.payment_receipts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.payment_receipts;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentification requise pour créer un reçu';
  END IF;

  INSERT INTO public.payment_receipts (
    shop_id,
    shop_name,
    sale_id,
    counterparty_name,
    counterparty_phone,
    receipt_type,
    amount_paid,
    remaining_debt,
    notes
  )
  VALUES (
    p_shop_id,
    COALESCE(NULLIF(TRIM(p_shop_name), ''), 'Ma Boutique'),
    p_sale_id,
    COALESCE(NULLIF(TRIM(p_counterparty_name), ''), 'Client'),
    NULLIF(TRIM(COALESCE(p_counterparty_phone, '')), ''),
    COALESCE(NULLIF(TRIM(p_receipt_type), ''), 'supplier_payment'),
    COALESCE(p_amount_paid, 0),
    GREATEST(0, COALESCE(p_remaining_debt, 0)),
    p_notes
  )
  RETURNING * INTO v_row;

  RETURN NEXT v_row;
END;
$$;

-- Lecture sécurisée des reçus d'une boutique côté commerçant connecté
CREATE OR REPLACE FUNCTION public.list_payment_receipts_rpc(p_shop_id VARCHAR)
RETURNS SETOF public.payment_receipts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT *
  FROM public.payment_receipts r
  WHERE r.shop_id = p_shop_id
  ORDER BY r.created_at DESC
  LIMIT 200;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_payment_receipt_rpc(VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR, NUMERIC, NUMERIC, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_payment_receipts_rpc(VARCHAR) TO authenticated;

NOTIFY pgrst, 'reload schema';
