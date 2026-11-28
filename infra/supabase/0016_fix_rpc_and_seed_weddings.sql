-- =============================================================================
-- Webzy Migration 0016: Fix Broken 0015 RPC Overload + Seed Missing Wedding Themes
-- DEC-007 (GATE A): SITE_DELETE_GRACE_DAYS aligned to 30 days in app code.
-- Strictly additive migration (safe on live Supabase databases).
-- =============================================================================

-- 1. Drop the broken 8-argument overload of settle_order_payment_tx created by 0015.
--    The correct 10-argument version from 0012 remains intact and is the only
--    signature called by infra/supabase/payments.ts.
DROP FUNCTION IF EXISTS public.settle_order_payment_tx(
  uuid, text, text, integer, jsonb, text, integer, boolean
);

-- 2. Enhance the canonical 10-argument settle_order_payment_tx with hardening
--    features that 0015 attempted (amount strictness, lifetime detection from
--    addons_json/pricing_breakdown, drafts.converted_order_id marking,
--    assets.expires_at sync) while keeping correct column names, invoice
--    generation, and ON CONFLICT safety.
CREATE OR REPLACE FUNCTION public.settle_order_payment_tx(
  p_order_id uuid,
  p_provider_payment_id text,
  p_event_id text,
  p_amount_paise integer,
  p_raw_event jsonb,
  p_slug text,
  p_fy text,
  p_validity_days integer DEFAULT 30,
  p_auto_publish boolean DEFAULT true,
  p_is_lifetime boolean DEFAULT false
)
RETURNS TABLE(
  already_settled boolean,
  order_status text,
  site_slug text,
  invoice_no text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_existing_site public.sites%ROWTYPE;
  v_invoice public.invoices%ROWTYPE;
  v_reveal_at timestamptz;
  v_tz text := 'Asia/Kolkata';
  v_site_status text := 'live';
  v_is_lifetime boolean := false;
  v_now timestamptz := now();
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found.', p_order_id;
  END IF;

  -- Strict amount verification (enhanced from 0015: reject NULL or mismatch)
  IF p_amount_paise IS NULL OR p_amount_paise <> v_order.amount_paise THEN
    RAISE EXCEPTION 'AMOUNT_MISMATCH: expected %, got %', v_order.amount_paise, p_amount_paise;
  END IF;

  -- Insert payment row using CORRECT column names (event_id, raw_event from 0001+0004)
  IF p_provider_payment_id IS NOT NULL AND p_provider_payment_id <> '' THEN
    INSERT INTO public.payments (order_id, provider_payment_id, status, amount_paise, raw_event, event_id)
    VALUES (v_order.id, p_provider_payment_id, 'captured', v_order.amount_paise, COALESCE(p_raw_event, '{}'::jsonb), COALESCE(p_event_id, 'direct'))
    ON CONFLICT (provider_payment_id) DO NOTHING;
  END IF;

  -- If already published, return idempotently
  SELECT * INTO v_existing_site FROM public.sites WHERE order_id = v_order.id;
  IF v_order.status = 'published' AND FOUND THEN
    RETURN QUERY SELECT true, v_order.status, v_existing_site.slug, COALESCE(v_order.invoice_no, '');
    RETURN;
  END IF;

  -- Do not resurrect refunded or cancelled orders (enhanced from 0015)
  IF v_order.status IN ('refunded', 'cancelled', 'refund_requested', 'partially_refunded') THEN
    RETURN QUERY SELECT true, v_order.status, COALESCE(v_existing_site.slug, ''), COALESCE(v_order.invoice_no, '');
    RETURN;
  END IF;

  -- Transition draft / payment_pending / failed -> paid
  IF v_order.status IN ('draft', 'payment_pending', 'failed') THEN
    UPDATE public.orders
    SET status = 'paid',
        paid_at = COALESCE(paid_at, v_now)
    WHERE id = v_order.id;
  END IF;

  -- Issue atomic sequential invoice (preserved from 0012; 0015 incorrectly dropped this)
  SELECT * INTO v_invoice FROM public.issue_invoice_for_order(v_order.id, v_order.is_test, p_fy);

  IF NOT p_auto_publish THEN
    RETURN QUERY SELECT false, 'paid'::text, ''::text, v_invoice.number;
    RETURN;
  END IF;

  -- Inherit scheduled reveal if draft had one
  IF v_order.draft_id IS NOT NULL THEN
    SELECT d.reveal_at, COALESCE(d.timezone, 'Asia/Kolkata')
    INTO v_reveal_at, v_tz
    FROM public.drafts d
    WHERE d.id = v_order.draft_id;
  END IF;

  IF v_reveal_at IS NOT NULL AND v_reveal_at > v_now THEN
    v_site_status := 'scheduled';
  END IF;

  -- Detect lifetime from explicit param, addons_json, or pricing_breakdown (enhanced from 0015)
  v_is_lifetime := COALESCE(p_is_lifetime, false)
    OR COALESCE(v_order.pricing_breakdown->>'isLifetime', 'false') = 'true'
    OR (v_order.addons_json IS NOT NULL AND v_order.addons_json ? 'lifetime');

  INSERT INTO public.sites (
    slug,
    order_id,
    user_id,
    theme_version_id,
    content_json,
    status,
    reveal_at,
    timezone,
    expires_at,
    is_lifetime,
    addons_json,
    published_at,
    free_edit_until
  )
  VALUES (
    p_slug,
    v_order.id,
    v_order.user_id,
    v_order.theme_version_id,
    v_order.content_snapshot,
    v_site_status,
    v_reveal_at,
    v_tz,
    CASE
      WHEN v_is_lifetime THEN NULL
      ELSE v_now + make_interval(days => GREATEST(1, p_validity_days))
    END,
    v_is_lifetime,
    v_order.addons_json,
    v_now,
    v_now + interval '48 hours'
  )
  ON CONFLICT (order_id) DO NOTHING;

  SELECT * INTO v_existing_site FROM public.sites WHERE order_id = v_order.id;

  -- Attach draft assets and sync expires_at (new from 0015, with correct lifetime handling)
  IF v_order.draft_id IS NOT NULL AND FOUND THEN
    UPDATE public.assets
    SET site_id = v_existing_site.id,
        user_id = COALESCE(user_id, v_order.user_id),
        expires_at = CASE
          WHEN v_is_lifetime THEN v_now + interval '100 years'
          ELSE GREATEST(
            COALESCE(expires_at, v_now + make_interval(days => GREATEST(1, p_validity_days) + 30)),
            v_now + make_interval(days => GREATEST(1, p_validity_days) + 30)
          )
        END
    WHERE draft_id = v_order.draft_id
      AND site_id IS NULL
      AND deleted_at IS NULL;

    -- Mark draft as converted (new from 0015)
    UPDATE public.drafts
    SET converted_order_id = COALESCE(converted_order_id, v_order.id)
    WHERE id = v_order.draft_id;
  END IF;

  UPDATE public.orders
  SET status = 'published',
      published_at = COALESCE(published_at, v_now)
  WHERE id = v_order.id;

  RETURN QUERY SELECT false, 'published'::text, v_existing_site.slug, v_invoice.number;
END;
$$;

-- Re-apply access control for the canonical 10-arg function
REVOKE ALL ON FUNCTION public.settle_order_payment_tx(
  uuid, text, text, integer, jsonb, text, text, integer, boolean, boolean
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.settle_order_payment_tx(
  uuid, text, text, integer, jsonb, text, text, integer, boolean, boolean
) TO service_role;

-- 3. Seed the 4 missing wedding themes (royal-blue, temple-gold, rose-ivory, christian-ivory)
--    Pattern matches 0010_seed_wedding_themes.sql (ON CONFLICT DO NOTHING for idempotency).
INSERT INTO public.themes (id, mode, occasion, languages, price_inr, status) VALUES
  ('wedding-royal-blue-01', 'ready-made', 'wedding', '["hinglish","hi","en"]'::jsonb, 499, 'active'),
  ('wedding-temple-gold-01', 'ready-made', 'wedding', '["hinglish","hi","en"]'::jsonb, 499, 'active'),
  ('wedding-rose-ivory-01', 'ready-made', 'wedding', '["hinglish","hi","en"]'::jsonb, 499, 'active'),
  ('wedding-christian-ivory-01', 'ready-made', 'wedding', '["hinglish","hi","en"]'::jsonb, 499, 'active')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.theme_versions (theme_id, version, field_schema, addons, status) VALUES
  ('wedding-royal-blue-01', '1.0.0', '["receiverName","senderName","message"]'::jsonb, '["pin","video","extend"]'::jsonb, 'active'),
  ('wedding-temple-gold-01', '1.0.0', '["receiverName","senderName","message"]'::jsonb, '["pin","video","extend"]'::jsonb, 'active'),
  ('wedding-rose-ivory-01', '1.0.0', '["receiverName","senderName","message"]'::jsonb, '["pin","video","extend"]'::jsonb, 'active'),
  ('wedding-christian-ivory-01', '1.0.0', '["receiverName","senderName","message"]'::jsonb, '["pin","video","extend"]'::jsonb, 'active')
ON CONFLICT (theme_id, version) DO NOTHING;
