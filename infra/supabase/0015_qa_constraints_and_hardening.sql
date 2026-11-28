-- 0015_qa_constraints_and_hardening.sql
-- Additive QA hardening migration:
-- 1. Expands CHECK constraints on business_waitlist and custom_requests to match live API options
--    ('wedding_bespoke', travel/love/festival/portfolio occasions, 1499/2499/2999 budgets, >= 499 quote).
-- 2. Updates settle_order_payment_tx to require non-null exact amount_paise, update payments.status
--    to 'captured' on conflict, mark drafts.converted_order_id, and sync assets.expires_at.

-- 1a. business_waitlist category CHECK constraint
ALTER TABLE public.business_waitlist
  DROP CONSTRAINT IF EXISTS business_waitlist_category_check;

ALTER TABLE public.business_waitlist
  ADD CONSTRAINT business_waitlist_category_check
  CHECK (category IN ('coaching', 'medical', 'ecommerce', 'custom_business', 'wedding_bespoke'));

-- 1b. custom_requests occasion, budget_tier, and quoted_amount_inr CHECK constraints
ALTER TABLE public.custom_requests
  DROP CONSTRAINT IF EXISTS custom_requests_occasion_check;

ALTER TABLE public.custom_requests
  ADD CONSTRAINT custom_requests_occasion_check
  CHECK (
    occasion IN (
      'wedding',
      'travel',
      'birthday',
      'love',
      'anniversary',
      'family',
      'festival',
      'portfolio',
      'business',
      'other'
    )
  );

ALTER TABLE public.custom_requests
  DROP CONSTRAINT IF EXISTS custom_requests_budget_tier_check;

ALTER TABLE public.custom_requests
  ADD CONSTRAINT custom_requests_budget_tier_check
  CHECK (
    budget_tier IN (
      '1499',
      '1999',
      '2499',
      '2999',
      '3499',
      '5999',
      '2999-4999',
      '5000-9999',
      '10000+'
    )
  );

ALTER TABLE public.custom_requests
  DROP CONSTRAINT IF EXISTS custom_requests_quoted_amount_inr_check;

ALTER TABLE public.custom_requests
  ADD CONSTRAINT custom_requests_quoted_amount_inr_check
  CHECK (quoted_amount_inr IS NULL OR quoted_amount_inr >= 499);

-- 2. Harden settle_order_payment_tx:
--    - Require exact non-null p_amount_paise match
--    - Transition existing 'authorized' payment rows to 'captured' on conflict
--    - Mark drafts.converted_order_id upon settlement
--    - Sync attached assets.expires_at with site lifetime/expiry
CREATE OR REPLACE FUNCTION public.settle_order_payment_tx(
  p_order_id uuid,
  p_provider text,
  p_provider_payment_id text,
  p_amount_paise integer,
  p_raw_payload jsonb,
  p_slug text,
  p_validity_days integer DEFAULT 7,
  p_is_lifetime boolean DEFAULT false
)
RETURNS TABLE (
  settled boolean,
  already_published boolean,
  site_id uuid,
  site_slug text,
  site_status text,
  order_status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_site public.sites%ROWTYPE;
  v_draft_reveal timestamptz;
  v_draft_tz text;
  v_target_status text;
  v_now timestamptz := now();
  v_effective_days integer := GREATEST(1, COALESCE(p_validity_days, 7));
  v_is_lifetime boolean := COALESCE(p_is_lifetime, false);
  v_expires_at timestamptz;
  v_free_edit_until timestamptz := v_now + interval '48 hours';
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, false, NULL::uuid, NULL::text, NULL::text, 'not_found'::text;
    RETURN;
  END IF;

  IF v_order.status IN ('refunded', 'cancelled') THEN
    RETURN QUERY SELECT false, false, NULL::uuid, NULL::text, NULL::text, v_order.status;
    RETURN;
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <> v_order.amount_paise THEN
    RAISE EXCEPTION 'AMOUNT_MISMATCH: expected %, got %', v_order.amount_paise, p_amount_paise;
  END IF;

  IF NOT v_is_lifetime AND (
    (v_order.addons_json IS NOT NULL AND v_order.addons_json ? 'lifetime')
    OR COALESCE((v_order.pricing_breakdown ->> 'isLifetime')::boolean, false)
  ) THEN
    v_is_lifetime := true;
  END IF;

  INSERT INTO public.payments (
    order_id,
    provider,
    provider_payment_id,
    status,
    amount_paise,
    raw_payload
  ) VALUES (
    v_order.id,
    p_provider,
    p_provider_payment_id,
    'captured',
    v_order.amount_paise,
    COALESCE(p_raw_payload, '{}'::jsonb)
  )
  ON CONFLICT (provider_payment_id) DO UPDATE
    SET status = 'captured',
        raw_payload = COALESCE(EXCLUDED.raw_payload, public.payments.raw_payload)
  WHERE public.payments.status <> 'captured';

  SELECT * INTO v_site
  FROM public.sites
  WHERE order_id = v_order.id
  LIMIT 1;

  IF FOUND THEN
    UPDATE public.orders
    SET status = 'published',
        paid_at = COALESCE(paid_at, v_now)
    WHERE id = v_order.id
      AND status NOT IN ('published', 'refunded', 'cancelled');

    IF v_order.draft_id IS NOT NULL THEN
      UPDATE public.drafts
      SET converted_order_id = COALESCE(converted_order_id, v_order.id)
      WHERE id = v_order.draft_id;
    END IF;

    RETURN QUERY SELECT true, true, v_site.id, v_site.slug, v_site.status, 'published'::text;
    RETURN;
  END IF;

  IF v_order.draft_id IS NOT NULL THEN
    SELECT reveal_at, timezone
    INTO v_draft_reveal, v_draft_tz
    FROM public.drafts
    WHERE id = v_order.draft_id;
  END IF;

  v_target_status := CASE
    WHEN v_draft_reveal IS NOT NULL AND v_draft_reveal > v_now THEN 'scheduled'
    ELSE 'live'
  END;

  v_expires_at := CASE
    WHEN v_is_lifetime THEN v_now + interval '100 years'
    ELSE v_now + make_interval(days => v_effective_days)
  END;

  UPDATE public.orders
  SET status = 'paid',
      paid_at = COALESCE(paid_at, v_now)
  WHERE id = v_order.id
    AND status IN ('draft', 'payment_pending', 'failed');

  INSERT INTO public.sites (
    order_id,
    user_id,
    theme_version_id,
    slug,
    status,
    content_json,
    addons_json,
    reveal_at,
    timezone,
    expires_at,
    is_lifetime,
    free_edit_until,
    hidden
  ) VALUES (
    v_order.id,
    v_order.user_id,
    v_order.theme_version_id,
    p_slug,
    v_target_status,
    COALESCE(v_order.content_snapshot, '{}'::jsonb),
    COALESCE(v_order.addons_json, '[]'::jsonb),
    v_draft_reveal,
    COALESCE(v_draft_tz, 'Asia/Kolkata'),
    v_expires_at,
    v_is_lifetime,
    v_free_edit_until,
    false
  )
  RETURNING * INTO v_site;

  IF v_order.draft_id IS NOT NULL THEN
    UPDATE public.assets
    SET site_id = v_site.id,
        user_id = COALESCE(user_id, v_order.user_id),
        expires_at = CASE
          WHEN v_is_lifetime THEN v_now + interval '100 years'
          ELSE GREATEST(COALESCE(expires_at, v_expires_at + interval '30 days'), v_expires_at + interval '30 days')
        END
    WHERE draft_id = v_order.draft_id
      AND site_id IS NULL
      AND deleted_at IS NULL;

    UPDATE public.drafts
    SET converted_order_id = v_order.id
    WHERE id = v_order.draft_id;
  END IF;

  UPDATE public.orders
  SET status = 'published',
      paid_at = COALESCE(paid_at, v_now)
  WHERE id = v_order.id;

  RETURN QUERY SELECT true, false, v_site.id, v_site.slug, v_site.status, 'published'::text;
END;
$$;
