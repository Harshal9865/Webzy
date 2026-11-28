# Webzy Code, Secret & Dependency Audit (A2)

- **Branch:** `ai/orchestrator/prod-readiness` (base commit `main` `84af5a3`)
- **Date:** 2026-11-28
- **Scope:** Read-only code, security, git-history, hygiene, and dependency audit across `apps/web`, `apps/admin`, `packages/core`, `packages/themes`, `packages/jobs`, `infra/`, and `.github/workflows/`.
- **Compliance Notice:** Privacy, legal, tax, and compliance recommendations below are engineering notes — **DRAFT — VERIFY WITH LAWYER / CA**.

---

## 1. Automated Scan Summary (Directly Executed)

| Check | Target / Command | Verified Result | Notes |
|---|---|---|---|
| Git history secret & `.env` check | All `33` commits in git history | **PASS (`0` secrets)** | Only `.env.example` (keys only) has ever been tracked in git history. |
| Working-tree hygiene grep | `apps/`, `packages/`, `infra/`, `.github/` | **Mixed (see below)** | `0` `TODO`/`FIXME`; `0` `Lorem`/`John Doe`/`Acme` placeholders; `0` Unicode emojis (`U+1F300..U+1FAFF`). |
| `console.log` / `console.warn` | `apps/`, `packages/`, `infra/` | **`1` `console.log`, `6` `console.warn`** | `console.log` is in CLI script `apps/web/scripts/sync-wedding-art.mjs:211`; `console.warn` appears in refund & custom-request API routes and scripts/logger. |
| External image URLs | `packages/`, `apps/` | **`60` Unsplash URLs** | Found in 4 `small-business` themes and `packages/themes/src/weddings/mockData.ts`. |
| `dangerouslySetInnerHTML` | `apps/`, `packages/` | **`1` occurrence** | `packages/themes/src/weddings/shared/WeddingScroll.tsx:551` (renders static `WEDDING_KEYFRAMES_CSS` constant, not user input). |
| Production dependency audit | `npm audit --omit=dev` | **FAIL (`2` vulns)** | `postcss <=8.5.22` (`1 high`, `1 moderate`) via `next@15.1.6` (`GHSA-qx2v-qp2m-jg93`, `GHSA-6g55-p6wh-862q`, `GHSA-fxqj-rqcc-2cmp`, `GHSA-r28c-9q8g-f849`). Fix suggests major `next@16.4.6`. |
| Baseline checks on `main` (`84af5a3`) | `typecheck`, `lint`, `test`, `check:migrations` | **PASS (unit/build layer)** | 5 workspaces typecheck/lint cleanly; `11` Vitest files / `43` unit tests pass; `14` additive SQL files pass check. Live HTTP, DB, and browser E2E not tested. |

---

## 2. Critical Findings (Launch Blockers)

### C-01 — Broken `settle_order_payment_tx` SQL RPC in Migration `0015`
- **Where:** `infra/supabase/0015_qa_constraints_and_hardening.sql:68-85, 128-146` vs `infra/supabase/0012_lifecycle_capacity_and_lifetime.sql` & `infra/supabase/payments.ts:210-221`
- **Root Cause:**
  1. `0015` creates an **8-argument** function `public.settle_order_payment_tx(p_order_id, p_provider, p_provider_payment_id, p_amount_paise, p_raw_payload, p_slug, p_validity_days, p_is_lifetime)` without dropping `0012`'s **10-argument** function `(p_order_id, p_provider_payment_id, p_event_id, p_amount_paise, p_raw_event, p_slug, p_fy, p_validity_days, p_auto_publish, p_is_lifetime)`. In PostgreSQL, differing argument lists create an **overloaded function** instead of replacing `0012`.
  2. Inside `0015` lines `128-134`, `INSERT INTO public.payments` references columns `provider` and `raw_payload` which do **not** exist in `public.payments` (`0001_initial_schema.sql:203-211` defines `raw_event` and `NOT NULL` `event_id`; `0004` adds `amount_paise`, `currency`, `updated_at`).
  3. `0015` also drops `issue_invoice_for_order`, drops `ON CONFLICT (order_id) DO NOTHING` on `sites`, sets `expires_at` for lifetime sites to `+ 100 years` instead of `NULL`, and extends `assets.expires_at` only when `v_order.draft_id IS NOT NULL`.
- **Impact:** Calling `0015`'s RPC fails with SQL column errors; leaving overloaded functions risks settling payments without invoices or failing webhook/verify settlement completely.
- **Fix:** Write `0016` migration (with founder approval at Gate A) that drops the broken 8-arg signature, retains/hardens a single canonical `settle_order_payment_tx` aligned with `infra/supabase/payments.ts` and `public.payments`, and verify against a real Postgres/Supabase database.

### C-02 — Razorpay Checkout & Gateway Implementation Incomplete
- **Where:** `packages/core/src/payments.ts:210-271` and `apps/web/src/app/api/orders/route.ts:315, 435, 489`
- **Root Cause:**
  1. `RazorpayPaymentProvider` currently throws `503 RAZORPAY_NOT_ENABLED_YET` in `createOrder`, `fetchPaymentStatus`, and `refund`.
  2. `POST /api/orders` returns `redirectUrl: '/mock-pay/...'` unconditionally (`lines 315, 435, 489`) regardless of `provider.name`, instead of returning Razorpay order metadata (`keyId`, `razorpayOrderId`, `amountPaise`, `currency`) and opening the Razorpay Checkout modal in `CheckoutClient`.
- **Impact:** Live or Razorpay Test Mode UPI/card checkout, webhook reconciliation, and gateway refunds cannot execute end-to-end.
- **Fix:** Implement `RazorpayPaymentProvider` (Orders API, Payment fetch, Refunds API, HMAC SHA-256 signature verification) against official Razorpay REST docs, wire `CheckoutClient` modal + `/api/payments/verify` + `/api/payments/webhook`, and test end-to-end in Razorpay Test Mode.

### C-03 — High/Moderate Production Dependency Vulnerability (`postcss` via `next@15.1.6`)
- **Where:** `apps/web/package.json:21`, `apps/admin/package.json:18` (`"next": "^15.1.6"`)
- **Root Cause:** `npm audit --omit=dev` flags `postcss <=8.5.22` (`1 high`, `1 moderate` across 4 advisories). `npm audit fix --force` recommends upgrading Next.js (`16.4.6`).
- **Impact:** Known CSS parser/source-map advisories in production dependency tree; `ci.yml` currently ignores `npm audit` failures (`continue-on-error: true`).
- **Fix:** Evaluate Next.js upgrade vs patched Next 15/16 release compatibility with React 19 & Tailwind, test full build/lint/E2E after upgrading, and remove `continue-on-error: true` for High/Critical vulns in CI.

---

## 3. High Findings

### H-01 — Incomplete DPDP Account Deletion, Incomplete JSON Data Export, and Missing Google OAuth
- **Where:**
  - `apps/web/src/components/auth/LoginClient.tsx` (Email/OTP/Password only; no Google OAuth button)
  - `apps/web/src/components/profile/ProfileClient.tsx:377-425`
- **Root Cause:**
  1. `ProfileClient` only offers **photo purge** (`POST /api/privacy/purge-photos`), not full self-service account deletion (`auth.admin.deleteUser` + removing draft/site/profile PII while preserving anonymized financial/invoice audit records for tax disputes).
  2. `handleDownloadData` (`ProfileClient.tsx:404-425`) downloads only client-side profile fields and `consentRecordsCount`, omitting saved drafts, orders, sites, and uploaded media inventory.
  3. Passwordless/magic-link or Email+Password works via Supabase Auth, but one-tap Google OAuth (requested in PRD) is absent.
- **Fix:** Add server-backed `GET /api/privacy/export` (full user export), `POST /api/privacy/delete-account` (with re-auth check + active-order/ledger anonymization), and optional Google OAuth sign-in flow in `LoginClient` (`DEC-008`).

### H-02 — Zero End-to-End (Playwright) & Two-Account Live Isolation Verification
- **Where:** `packages/*/src/__tests__/` (`11` Vitest files, `43` tests); zero tests in `apps/web` or `apps/admin`
- **Root Cause:** Unit tests cover `@webzy/core`, `@webzy/themes`, and `@webzy/jobs` pure functions, but zero tests execute real Next.js routes, Supabase RLS policies, CSP headers, Razorpay test checkout, or Account A vs Account B authorization boundaries across API + UI on mobile/slow-4G.
- **Fix:** Install Playwright (with founder approval), write automated mobile (`390x844`) + slow-4G E2E suites and live HTTP two-account IDOR integration tests against staging.

### H-03 — Theme Catalog vs Database Migration Drift (`4` Unseeded Weddings + `3` Retired SQL Themes)
- **Where:** `packages/themes/src/data/launchThemes.ts` vs `infra/supabase/0002`, `0005`, `0010`, `0013`, `0014`; `apps/web/src/components/orders/OrdersClient.tsx:137,144,165`; `packages/themes/src/components/ThemeCardArt.tsx:112,119,137`; `ThemeRenderer.tsx:106-114`
- **Root Cause:**
  1. `launchThemes.ts` defines `17` active themes, including `6` weddings (`wedding-emerald-01`, `wedding-royal-red-01`, `wedding-royal-blue-01`, `wedding-temple-gold-01`, `wedding-rose-ivory-01`, `wedding-christian-ivory-01`), whereas `0010_seed_wedding_themes.sql` only seeded `wedding-emerald-01` and `wedding-royal-red-01`. `POST /api/drafts` runtime auto-upserts missing themes as a workaround.
  2. `0002` + `0005` SQL migrations seeded `our-year-01`, `harvest-greeting-01`, and `business-greeting-01` which were removed from `launchThemes.ts` (`pricingSync.test.ts:46-48` explicitly asserts they are absent).
- **Fix:** Add idempotent seed SQL for all 6 wedding themes in Wave 2 migration `0016` and confirm status of retired IDs for any historical orders (`inactive` or render-compat preserved).

### H-04 — `/api/ai/draft` Per-Draft Cap Bypass & Missing IT Rules 2026 AI Label
- **Where:** `apps/web/src/app/api/ai/draft/route.ts:117-140`
- **Root Cause:** Calling `/api/ai/draft` without `draftToken` skips the 5-generation-per-draft quota check and relies solely on IP rate limiting (`15/hr`). Neither the API response nor UI marks AI-assisted text cleanly per IT Rules 2026 synthetic/AI transparency guidelines (**DRAFT — VERIFY WITH LAWYER**).
- **Fix:** Require authenticated session or valid signed/existing `draftToken` + strict server quota counter, return an explicit `aiAssisted: true` notice, and display a subtle badge in the customizer.

---

## 4. Medium Findings

### M-01 — Split Hosting Targets (`vercel.json` vs `netlify.toml`), Cron Overlap & Duplicate Admin Code
- **Where:** `vercel.json`, `infra/hosting/netlify.toml`, `.github/workflows/cron-watchdog.yml`, `apps/web/src/app/admin/`, `apps/web/src/app/api/orders/[id]/refund/route.ts`, `apps/web/src/app/api/custom-requests/route.ts`
- **Details:** `vercel.json` runs `/api/cron/lifecycle` once daily while `cron-watchdog.yml` pings `/api/cron/watchdog` + `/api/cron/lifecycle` every 15 minutes; `netlify.toml` sits alongside Vercel configs; `apps/web` retains a duplicate copy of admin routes (`/admin`, `/api/orders/[id]/refund`, `/api/custom-requests`, `/api/elevate-local`) alongside standalone `apps/admin`.
- **Fix:** Adopt `DEC-005` (Vercel primary, archive Netlify config, consolidate admin UI/APIs into `apps/admin`, align cron schedules).

### M-02 — `60` External Unsplash Image URLs in Production Theme Components
- **Where:** `SmallBusiness3DScrollTheme.tsx:123-128`, `SmallBusinessBakeryTheme.tsx:31-36`, `SmallBusinessBoutiqueTheme.tsx:36-41`, `SmallBusinessStreetwearTheme.tsx:38-43`, `packages/themes/src/weddings/mockData.ts:83-792`
- **Details:** Violates project asset rule (`zero external Unsplash URLs`), slows mobile rendering on Jio/Airtel 4G, and introduces third-party hotlink breakage.
- **Fix:** Replace with locally bundled assets under `apps/web/public/templates/` or SVG/editorial artwork verified in build.

### M-03 — Copy vs Code Mismatches & `.env.example` Env Key Drift
- **Where & Details:**
  1. **Free edit window:** UI says **24 hours** (`apps/web/src/app/edit/[siteId]/page.tsx:66`, `packages/core/src/i18n.ts:155`, `packages/core/src/siteCopy.ts:404`) while SQL + API enforce **48 hours** (`0012:142`, `0015:100`, `apps/web/src/app/api/sites/manage/route.ts:207`).
  2. **Expired-site deletion grace:** UI says **30 days** (`ProfileClient.tsx:384,934`, `AccountClient.tsx:595`, `CreateWizardClient.tsx:1142`) while `SITE_DELETE_GRACE_DAYS` in `pricing.ts:29` and `lifecycle.ts:213` purges expired non-lifetime sites after **7 days**.
  3. **Env var mismatch:** Code reads `PIN_COOKIE_SECRET`, `RATE_LIMIT_SALT`, `ADMIN_REQUIRE_MFA`, `ADMIN_LOCAL_ELEVATE_SECRET`, `TRUST_CLOUDFLARE_IP`, `CRON_SECRET`, `SUPPORT_EMAIL` which are missing from `.env.example`; meanwhile `WEBZY_GSTIN`, `NEXT_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` exist in `.env.example` but are unreferenced in code.

### M-04 — Permissive CSP `script-src` & Unwired Turnstile / Browser Sentry
- **Where:** `apps/web/next.config.ts` and `apps/admin/next.config.ts`
- **Details:** `script-src` allows `'unsafe-inline' 'unsafe-eval'`. Browser Sentry (`NEXT_PUBLIC_SENTRY_DSN`) and Cloudflare Turnstile (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`) are configured in `.env.example` only — neither widget nor browser SDK + CSP allowlist is wired yet. `WeddingScroll.tsx:551` uses `dangerouslySetInnerHTML` for a static constant string (`WEDDING_KEYFRAMES_CSS`), which should be converted to regular stylesheet classes so strict CSP can eliminate `'unsafe-inline'`.

### M-05 — Non-Blocking Security/Format Checks in CI
- **Where:** `.github/workflows/ci.yml`
- **Details:** `npm audit` uses `continue-on-error: true` and `format:check` is advisory-only; no gitleaks, Semgrep, or Playwright E2E steps exist in CI yet.

---

## 5. Low Findings

### L-01 — Direct `console.warn` / `console.log` Outside PII-Safe Logger
- **Where:**
  - `apps/web/src/app/api/orders/[id]/refund/route.ts:185` (`console.warn`)
  - `apps/admin/src/app/api/orders/[id]/refund/route.ts:196` (`console.warn`)
  - `apps/web/src/app/api/custom-requests/route.ts:166` (`console.warn`)
  - `apps/admin/src/app/api/custom-requests/route.ts:167` (`console.warn`)
  - `apps/web/scripts/sync-wedding-art.mjs:211,214` (`console.log`, `console.warn` — build script)
  - `infra/supabase/seed-admin.mjs:126` (`console.warn` — admin CLI script)
- **Fix:** Replace API route `console.warn` calls with PII-scrubbed `logEvent('warn', ...)` (`packages/core/src/logger.ts`) and keep logger implementation internal.

### L-02 — Stub Background Job Queue (`@webzy/jobs`)
- **Where:** `packages/jobs/src/index.ts`, `docs/DEBT.md` (`DEBT-003`)
- **Details:** Exports contracts only; lifecycle and cleanup tasks execute synchronously inside HTTP cron route handlers (`apps/web/src/app/api/cron/lifecycle/route.ts`). Safe at early MVP volume (<1,000 rows/run) if timeout-guarded, must paginate/batch before scaling.

---

## 6. Could Not Verify (`UNVERIFIED` — Wave 2/3/4 Targets)

1. **`UNVERIFIED`: Live Supabase Schema, RLS Enforcement, & Staging Restore** — No local staging `.env.local` or Supabase project credentials inspectable offline; live RLS policies and `db-backup.yml` R2 restore have NOT executed yet.
2. **`UNVERIFIED`: Razorpay Test Mode End-to-End** — `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` are not configured locally and provider methods currently throw `503`.
3. **`UNVERIFIED`: Specialized CLI Security & Load Tools** — `gitleaks`, `semgrep`, `osv-scanner`, `k6`, and `@playwright/test` are not installed on this workstation; OWASP ZAP Docker baseline scan has not been run yet (Docker `28.0.4` IS installed and ready for Wave 4 once approved).
