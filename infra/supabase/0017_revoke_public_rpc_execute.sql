-- =============================================================================
-- Webzy Migration 0017: Revoke PUBLIC/anon/authenticated EXECUTE on Privileged
-- SECURITY DEFINER RPCs & Drop Legacy 9-Arg settle_order_payment_tx Overload
-- =============================================================================
-- Audit Finding (Playbook Phase 18.4 / SEC-C01):
-- PostgreSQL grants EXECUTE on newly created functions to PUBLIC by default.
-- In Supabase, PUBLIC includes PostgREST `anon` and `authenticated` roles.
-- Migrations 0003 and 0004 created five SECURITY DEFINER RPCs without revoking
-- PUBLIC execute grants, including the legacy 9-arg settle_order_payment_tx
-- overload. Every one of these RPCs is invoked exclusively server-side via
-- createSupabaseAdminClient() (`service_role`).
-- =============================================================================

-- 1. Drop legacy 9-arg settle_order_payment_tx overload from 0004.
--    Canonical 10-arg signature from 0016 (with p_is_lifetime DEFAULT false)
--    handles both 9-arg and 10-arg server RPC calls safely.
DROP FUNCTION IF EXISTS public.settle_order_payment_tx(
  uuid, text, text, integer, jsonb, text, text, integer, boolean
);

-- 2. Lock down all server-only SECURITY DEFINER RPCs to service_role only.
REVOKE ALL ON FUNCTION public.consume_rate_limit(text, integer, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer, integer)
  TO service_role;

REVOKE ALL ON FUNCTION public.claim_anonymous_draft(text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_anonymous_draft(text, uuid)
  TO service_role;

REVOKE ALL ON FUNCTION public.issue_invoice_for_order(uuid, boolean, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_invoice_for_order(uuid, boolean, text)
  TO service_role;

REVOKE ALL ON FUNCTION public.claim_jobs(text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_jobs(text, integer, integer)
  TO service_role;

REVOKE ALL ON FUNCTION public.settle_order_payment_tx(
  uuid, text, text, integer, jsonb, text, text, integer, boolean, boolean
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_order_payment_tx(
  uuid, text, text, integer, jsonb, text, text, integer, boolean, boolean
) TO service_role;

REVOKE ALL ON FUNCTION public.append_wedding_rsvp(uuid, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.append_wedding_rsvp(uuid, jsonb)
  TO service_role;

REVOKE ALL ON FUNCTION public.get_admin_order_metrics()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_order_metrics()
  TO service_role;
