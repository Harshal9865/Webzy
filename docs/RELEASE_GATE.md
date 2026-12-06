# Webzy Production-Readiness Release Gate (`docs/RELEASE_GATE.md`)

**Branch:** `ai/orchestrator/prod-readiness`  
**Audit Date:** 2026-12-06  
**Automated Suite Verified After Final Edit:** `npm run typecheck`, `npm run lint`, `npm test` (68/68), `npm run check:migrations` (16/16), `npm run test:e2e` (3/4 runnable, 1 intentionally gated on live two-account staging secrets).

> **Honest Evidence Standard:** Items marked `PASS (CODE/LOCAL)` have been verified directly by code inspection and automated checks run in this workspace. Items marked `UNVERIFIED (STAGING HANDOFF)` require live external credentials/services not available inside this local machine and include exact manual steps below.

---

## Finish Line Scorecard (10 Criteria)

| # | Criterion | Status | Evidence & Exact Remaining Manual Steps |
|---|---|---|---|
| **1** | **Real authentication** (managed provider, no custom passwords/fake login) | `PASS (CODE/LOCAL)` / `Google OAuth LIVE UNVERIFIED` | Supabase Auth (`@supabase/ssr`) Email/Password, Magic Link, Google OAuth (`GoogleOAuthButton.tsx` -> `/auth/callback`), Admin AAL2 TOTP 2FA (`apps/admin`). **Manual:** Enable Google OAuth provider & Client ID/Secret in Supabase Dashboard. |
| **2** | **Authorization verified** (Account A vs Account B isolation) | `PASS (UNAUTH/CSRF)` / `2-ACCOUNT LIVE UNVERIFIED` | Server ownership checks across `/api/orders`, `/api/drafts/[token]`, `/api/sites/*`, `/api/privacy/*`; `auth-isolation.spec.ts` passes unauth (`401`/`503`) + CSRF (`403`) checks. **Manual:** Supply `E2E_USER_A_COOKIE`, `E2E_USER_B_COOKIE`, `E2E_USER_A_SITE_ID` against staging and run `npm run test:e2e`. |
| **3** | **Payments** (Razorpay test mode E2E, signed webhook, idempotent, refunds, server pricing) | `PASS (UNIT/MOCK)` / `LIVE RZP TEST UNVERIFIED` | `RazorpayPaymentProvider` REST + HMAC-SHA256 (`payments.ts`), `CheckoutClient.tsx` modal, `/api/payments/verify`, `/api/payments/webhook`, `/api/orders/[id]/refund` (idempotent + AAL2), canonical SQL `0016` RPC, `payments.test.ts` passes. **Manual:** Add `PAYMENT_PROVIDER=razorpay` + `RAZORPAY_KEY_ID=rzp_test_*`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` on staging + run a ₹1/₹49 test checkout & refund. |
| **4** | **Database** (migrations in code, constraints/indexes, least privilege, backups, restore tested) | `PASS (SQL VERIFIED)` / `LIVE RESTORE UNVERIFIED` | Migrations `0001`–`0017` verified (`npm run check:migrations` passes 16 additive migrations); `0017` revokes `PUBLIC/anon/authenticated` execute on all 7 server-only `SECURITY DEFINER` RPCs (`SEC-C01`); outside-in probe `infra/supabase/verify-rls-outside-in.mjs` ready; nightly `.github/workflows/db-backup.yml` (R2 daily + Sunday weekly). **Manual:** Apply `0016` & `0017` to staging Supabase, run `verify-rls-outside-in.mjs`, add `SUPABASE_DB_URL` + `R2_*` GitHub secrets, trigger `db-backup.yml`, and run a restore dry-run once on a disposable DB. |
| **5** | **CI/CD** (lint, typecheck, tests, build, secret scan, dep scan, staging/prod separation, rollback) | `PASS (WORKFLOW)` | `.github/workflows/ci.yml` runs secret grep, migration guard, lint, typecheck, unit tests, production build, dependency audit (`DEC-010`), and Playwright E2E (`playwright-e2e`). Staging (`staging`) & Production (`production`) kept separate; rollbacks documented in `docs/runbook.md`. **Manual:** Enable GitHub branch protection on `main` requiring CI + test rollback once on staging Vercel project. |
| **6** | **Security** (headers, CSP, safe cookies, rate limits, validated uploads, sanitized content, clean git) | `PASS (CODE/LOCAL)` / `ZAP UNVERIFIED` | Strict CSP (zero `'unsafe-eval'` in prod, zero `dangerouslySetInnerHTML`, Cloudflare/Razorpay/Sentry allowlisted), HSTS, `noindex`, HMAC cookies, rate limits (`rate_limits`), EXIF stripping + 12 MB fair-use cap (`/api/uploads`), scam/XSS sanitization, 0 live secrets in git history (`w1_scan_out.txt`). **Manual:** Run OWASP ZAP Docker baseline against deployed staging URL. |
| **7** | **Observability** (error tracking, uptime monitoring, health endpoint, PII-safe logs, runbook, maintenance) | `PASS (CODE/LOCAL)` / `EXTERNAL MONITORS UNVERIFIED` | Structured PII-scrubbing logger (`packages/core/src/logger.ts`), Sentry HTTP ingest + `/api/client-error` (`infra/sentry/monitor.ts`), `/api/health`, `/api/cron/watchdog`, `/api/cron/lifecycle`, maintenance mode (`PAY_BUTTON_DISABLED` / capacity pause), `docs/runbook.md`. **Manual:** Set `SENTRY_DSN`, `CRON_SECRET`, and configure UptimeRobot external pings to `/api/health` on staging/prod. |
| **8** | **Trust, safety & compliance** (Terms, Privacy, Refund, Contact, Grievance, Takedown, Export, Deletion — **DRAFTS**) | `PASS (DRAFTS READY)` | `/terms`, `/privacy` (aligned to 30d grace), `/refund`, `/contact`, `/takedown` (all labeled `DRAFT — VERIFY WITH LAWYER / CA`), moderation reports UI in `apps/admin`, `/api/privacy/purge-photos`, `/api/privacy/export`, `/api/privacy/delete-account`. **Manual:** Lawyer & CA sign-off before paid launch (`WEBZY_GSTIN` / invoice wording). |
| **9** | **Quality** (mobile + slow 4G E2E pass, zero placeholders/debug waste, consistent local assets) | `PASS` | Playwright `390x844` Slow-4G E2E passes across 8 routes (0 overflow, 0 console/page errors); 0 `unsplash.com` URLs; 0 `console.*` in API routes; 48h free edit copy & 30d delete grace standardized. |
| **10** | **Founder Documentation** (Auth, Payments, Database explained simply + Glossary) | `PASS` | Written in plain language in [FOUNDER_MANUAL.md](docs/FOUNDER_MANUAL.md), [GLOSSARY.md](docs/GLOSSARY.md), [DECISIONS.md](docs/DECISIONS.md), and [00-stack-map.md](docs/00-stack-map.md). |

---

## Pre-Production Founder Checklist (Exact Steps to Clear All `UNVERIFIED` Items)

1. **Apply Database Migrations `0016` & `0017`:** Run [0016_fix_rpc_and_seed_weddings.sql](../infra/supabase/0016_fix_rpc_and_seed_weddings.sql) and [0017_revoke_public_rpc_execute.sql](../infra/supabase/0017_revoke_public_rpc_execute.sql) in your **staging** Supabase SQL Editor first, then verify with `node infra/supabase/verify-rls-outside-in.mjs` before ever applying to **production**.
2. **Configure Environment Secrets (Vercel Staging First, Never Commit `.env`):**
   - Generate strong 32+ char secrets for `PIN_COOKIE_SECRET`, `RATE_LIMIT_SALT`, `CRON_SECRET`, `MOCK_WEBHOOK_SECRET`.
   - Enable Google OAuth in Supabase (`Authentication -> Providers -> Google`) with callback URL `https://<staging-domain>/auth/callback`.
   - Add Razorpay **TEST** keys (`rzp_test_*`) and webhook secret (`PAYMENT_PROVIDER=razorpay`, webhook URL `https://<staging-domain>/api/payments/webhook` listening on `payment.captured`, `payment.failed`, `refund.processed`).
   - Add `SENTRY_DSN`, `RESEND_API_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY`.
3. **Run Staging Live Verification:**
   - Complete one test purchase & refund using Razorpay TEST UPI/card.
   - Run two-account Playwright check with `E2E_USER_A_COOKIE`, `E2E_USER_B_COOKIE`, and `E2E_USER_A_SITE_ID`.
   - Trigger `.github/workflows/db-backup.yml` manually (`workflow_dispatch`) and test `pg_restore` onto a temporary branch/project.
4. **Approve Legal & Tax Drafts:** Have your **CA / Lawyer** review `terms`, `privacy`, `refund`, `contact`, GST treatment (`GST_REGISTERED`, SAC `998314`), and DPDP anonymized-ledger retention (`DEC-008`).
5. **Merge & Deploy Only After Gate Approval:** Never push live `rzp_live_*` keys until all items above are green on staging and you explicitly approve merging `ai/orchestrator/prod-readiness` into `main`.
