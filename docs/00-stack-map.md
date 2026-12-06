# Webzy Architecture & Stack Map (`docs/00-stack-map.md`)

Updated post-Wave 4 (`ai/orchestrator/prod-readiness`). For the full **49-route Authorization Matrix** and scaling limits, see [ARCHITECTURE.md](./ARCHITECTURE.md) and [COST_MODEL.md](./COST_MODEL.md).

---

## 1. Tech Stack Summary

| Layer | Choice in Code | Version / Notes | Implementation Status |
| :--- | :--- | :--- | :--- |
| **Monorepo** | npm Workspaces | `apps/*`, `packages/*` (`webzy-monorepo`) | Active |
| **Web Frontend & APIs** | Next.js 15 + React 19 + Tailwind CSS | `apps/web` (`@webzy/web`, port `3000`) | Built & verified |
| **Admin Console** | Next.js 15 + React 19 + Tailwind CSS | `apps/admin` (`@webzy/admin`, port `3001`; duplicate `/admin` removed from `apps/web` per `DEC-005`) | Built & isolated |
| **Shared Logic** | TypeScript 5.7 | `packages/core` (`@webzy/core`: pricing, payments, privacy, i18n, scamFilter, logger) | Built & tested |
| **Theme Engine** | React + typed manifests | `packages/themes` (`@webzy/themes`: 11 ready-made + 6 wedding suites = 17 themes, 0 Unsplash URLs) | Built |
| **Jobs Package** | TypeScript contracts | `packages/jobs` (`@webzy/jobs`) | Contract-only (`DEBT-003`; live cron calls Postgres/lifecycle directly) |
| **Database & Storage** | Supabase Postgres + Private Storage (`webzy-media`) | `@supabase/ssr`, `@supabase/supabase-js`, migrations `0000..0016` (`12 MB` fair-use cap) | SQL verified; staging apply & restore pending |
| **Authentication** | Supabase Auth (Email/Password, Magic Link, Google OAuth, Admin TOTP MFA) | Server cookie sessions + `getAuthSessionState()` + DPDP export/delete APIs | Built; Google OAuth provider toggle pending on staging |
| **Payments** | Pluggable `PaymentProvider` (`mock` default / `RazorpayPaymentProvider` ready) | `MockPaymentProvider` active; `RazorpayPaymentProvider` REST + HMAC + Checkout modal built & unit-tested | Mock active; live `rzp_test_*` staging pending |
| **Transactional Email** | Resend REST API wrapper (`infra/email/resend.ts`) | Idempotent receipts & admin alerts | Built; live domain SPF/DKIM/DMARC `UNVERIFIED` |
| **Observability** | Structured JSON logs + Sentry Envelope helper + `/api/client-error` | PII-scrubbed logger (`packages/core/src/logger.ts`) & `infra/sentry/monitor.ts` | Built; live `SENTRY_DSN` & UptimeRobot pending |
| **Bot & Origin Security** | Same-Origin CSRF + DB Rate Limit + Turnstile widget & verifier | `infra/security/requestGuard.ts` + `TurnstileWidget.tsx` | Built; activates via Turnstile env keys |
| **Hosting & Cron** | Vercel (`DEC-005`) + GitHub Actions | `vercel.json`, `.github/workflows/{ci,cron-watchdog,db-backup}.yml` | Consolidated on Vercel; live secrets pending |
| **Testing** | Vitest + Playwright (`@playwright/test@1.65.1`) | 12 unit files + mobile `390x844` Slow-4G & unauth/CSRF E2E suites | Passing locally & wired in CI; 2-account staging creds pending |

---

## 2. System Architecture Diagram

```mermaid
flowchart TD
  User["Customer / Receiver Browser"] -->|"HTTPS + Security Headers"| WebApp["apps/web (Next.js 15 Storefront & Receiver)"]
  Founder["Founder Admin Browser"] -->|"HTTPS + AAL2 TOTP MFA"| AdminApp["apps/admin (Next.js 15 Ops Console)"]

  WebApp --> Core["packages/core & packages/themes"]
  AdminApp --> Core
  WebApp -->|"Auth SSR + Service Role"| SupabaseDB["Supabase Postgres + RLS (0001..0015)"]
  AdminApp -->|"Verified Admin + AAL2"| SupabaseDB
  WebApp -->|"EXIF-Stripped Signed URLs"| Storage["Supabase Private Bucket (webzy-media)"]

  WebApp -->|"Mock Mode Active / Razorpay Pending"| Gateway["Payment Gateway (Mock / Razorpay)"]
  Gateway -->|"POST /api/payments/webhook (HMAC)"| WebApp

  WebApp -->|"Order Receipts & Custom Alerts"| Resend["Resend Email API"]
  WebApp -->|"Error Scrubbing & Reports"| Sentry["Sentry DSN"]
  AdminApp -->|"Error Scrubbing & Reports"| Sentry

  GHA["GitHub Actions (CI, Watchdog 15m, R2 Nightly Backup)"] -->|"Bearer CRON/UPTIME_PING_SECRET"| WebApp
  GHA -->|"pg_dump + aws s3 cp"| R2["Cloudflare R2 Backups"]
```

---

## 3. UI Page Routes

### A. `apps/web` Storefront, Builder, Receiver & Compliance Pages

| Route | Purpose | Dynamic / Auth | Search Indexing |
| :--- | :--- | :--- | :--- |
| `/` | Storefront home (hero, category tabs, theme grid, how it works, wedding & custom cards, FAQ) | Static (`revalidate=300`), Public | Indexed |
| `/themes`, `/themes/[id]` | Full theme catalogue & interactive sample demo view | Static, Public | Indexed |
| `/weddings`, `/weddings/[templateId]`, `/weddings/[templateId]/customize` | Wedding suites landing, live sample demo, and customization flow | Static, Public | Indexed |
| `/pricing`, `/how-it-works`, `/faq`, `/studio`, `/request` | Pricing calculator/tiers, guides, FAQ, Custom Made studio & commission form | Static, Public | Indexed |
| `/terms`, `/privacy`, `/refund`, `/refunds`, `/contact`, `/content-policy`, `/shipping`, `/takedown` | Compliance policy pages and formal takedown/copyright notice form | Static, Public (mostly marked Draft / pending lawyer review) | Indexed |
| `/create/[themeId]` | 4-step schema-driven wizard with photo upload, AI draft helper, and IST reveal scheduler | `force-dynamic`, Optional Auth (checks draft owner if claimed) | `noindex` |
| `/preview/[token]` | Fullscreen watermarked preview gated on draft token (and auth if claimed) | `force-dynamic`, Draft token / Owner | `noindex` |
| `/checkout` | Add-ons selector (PIN, Video, 14d/21d, ₹500 Lifetime), inline login/signup, GST/total summary | `force-dynamic`, Checks draft ownership | `noindex` |
| `/mock-pay/[orderId]` | Simulated UPI/QR payment sandbox page | `force-dynamic`, Auth required (`user_id` match) | `noindex` |
| `/success/[orderId]` | Post-checkout live link, WhatsApp share, QR/copy, personalized `?to=` wedding generator | `force-dynamic`, Auth required (`user_id` match) | `noindex` |
| `/s/[slug]` | Live public/unlisted greeting or wedding link (with PIN gate & scheduled countdown) | `force-dynamic`, Secret PIN cookie if locked | `noindex` via headers |
| `/i/[slug]` | Alternate public wedding/invitation share link route (supports `?to=` family name) | `force-dynamic`, Secret PIN cookie if locked | `noindex` via headers |
| `/login`, `/auth/callback` | Customer Email/Password, Magic Link, Password Reset & OTP callback | `force-dynamic`, Public | `noindex` |
| `/account`, `/orders`, `/profile` | Authenticated customer orders, live site controls, drafts, requests, data export & photo purge | `force-dynamic`, Auth required | `noindex` |
| `/edit/[siteId]` | Post-publish free edit form (`free_edit_until` window, live preview) | `force-dynamic`, Auth required (owner) | `noindex` |
| `/admin` | Embedded mirror of Admin Console inside `@webzy/web` | `force-dynamic`, Admin + `aal2` MFA (plus local dev elevate button) | `noindex` |

### B. `apps/admin` Operations App (`port 3001`)

| Route | Purpose | Auth | Search Indexing |
| :--- | :--- | :--- | :--- |
| `/` | Founder dashboard (orders, live/test revenue metrics, sites, moderation reports/takedowns, refunds, custom builds, waitlist, users, backups) | `force-dynamic`, `role='admin'` + `aal2` MFA (unless `ADMIN_REQUIRE_MFA=false`) | `noindex` |
| `/login`, `/auth/callback` | Admin sign-in & OTP exchange | `force-dynamic` / Public | `noindex` |
| `/mfa` | TOTP authenticator enrollment & challenge gate (`aal2`) | `force-dynamic`, Authenticated Admin (`aal1` -> `aal2`) | `noindex` |

---

## 4. API Endpoints Inventory

### A. Public & Customer APIs (`apps/web/src/app/api/**`)

| Method(s) | Route | Auth Guard | Rate Limit Bucket | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public (`force-dynamic`) | None | Checks Supabase, payment mode, Sentry config, theme summary |
| `GET` | `/api/capacity` | Public (`force-dynamic`) | None | Public custom wedding/studio capacity availability |
| `POST` | `/api/auth/register` | `guardMutationRequest` (Same-Origin + IP RL) | `auth_register` | Creates confirmed email+password user via Supabase Admin |
| `GET` | `/api/auth/me` | `getAuthSessionState` | None | Returns active session user, profile, banned flag, MFA level |
| `POST` | `/api/auth/attach-draft` | `getAuthSessionState` + `guardMutationRequest` | `auth_attach_draft` | Claims anonymous draft + assets to signed-in user |
| `POST` | `/api/drafts` | `getAuthSessionState` + `guardMutationRequest` | `draft_create` | Creates draft with SHA-256 hashed unguessable token & cookie |
| `GET, PATCH, DELETE` | `/api/drafts/[token]` | Draft token hash + owner check if `user_id` set + `guardMutationRequest` | `draft_get` (`GET`), `draft_patch`, `draft_delete` | Loads, autosaves, or soft-deletes draft + draft-only storage assets |
| `POST, DELETE` | `/api/uploads` | `getAuthSessionState` + `guardMutationRequest` | `upload_post`, `upload_delete` | Validates magic bytes, strips EXIF, stores private WebP/JPEG/PNG |
| `POST` | `/api/uploads/purge` | `getAuthSessionState` + `guardMutationRequest` | `upload_purge` | Deletes unattached draft asset(s) safely |
| `POST` | `/api/ai/draft` | `guardMutationRequest` | `ai_draft` | Generates greeting text suggestions via Gemini or curated templates |
| `POST` | `/api/orders` | `getAuthSessionState` + `guardMutationRequest` | `order_create` | Server-computes price/GST, creates order + gateway order idempotently |
| `GET` | `/api/orders/count` | `getAuthSessionState` | None | Badge count of user orders |
| `POST` | `/api/mock-pay/[orderId]` | `getAuthSessionState` + `guardMutationRequest` + internal mock HMAC | `mock_pay` | Simulates bank capture/failure/delayed webhook on local/staging |
| `POST` | `/api/payments/verify` | `getAuthSessionState` + `guardMutationRequest` | `payment_verify` | Verifies checkout HMAC signature and runs `settle_order_payment_tx` |
| `POST` | `/api/payments/webhook` | Raw-body HMAC signature (`x-razorpay-signature` / `x-webzy-mock-signature`) | DB dedupe (`payment_events`) | Processes gateway webhooks idempotently |
| `PATCH` | `/api/sites/edit` | `getAuthSessionState` + `guardMutationRequest` | `site_edit` | Edits live content, wedding schedule, or purchased PIN within edit window |
| `POST` | `/api/sites/manage` | `getAuthSessionState` + `guardMutationRequest` | `site_manage` | Owner hide, unhide, soft-delete (7d grace), restore |
| `POST` | `/api/sites/[slug]/unlock` | `guardMutationRequest` + DB lockout (`site_pin_attempts`) | `site_pin_unlock` | Verifies 4-digit PIN and sets signed HMAC HttpOnly cookie |
| `POST` | `/api/sites/[slug]/opened` | `guardMutationRequest` + PIN cookie check | `site_opened` | Records `first_opened_at` + transitions scheduled site past `reveal_at` to `live` |
| `POST` | `/api/sites/[slug]/reply` | `guardMutationRequest` + PIN cookie check | `site_reply` | Saves one-time thank-you reply on receiver page |
| `POST` | `/api/sites/[slug]/report` | `guardMutationRequest` | `site_report` | Records guest abuse report with hashed device dedupe |
| `POST` | `/api/weddings/rsvp` | `guardMutationRequest` + PIN cookie check | `wedding_rsvp` | Appends wedding RSVP via atomic `append_wedding_rsvp` RPC |
| `GET, PATCH` | `/api/profile` | `getAuthSessionState` + `guardMutationRequest` | `profile_patch` | Reads/updates user profile & logs checkout consents |
| `POST, DELETE` | `/api/profile/avatar` | `getAuthSessionState` + `guardMutationRequest` | `profile_avatar_post`, `profile_avatar_delete` | Uploads/removes profile avatar |
| `POST` | `/api/privacy/purge-photos` | `getAuthSessionState` + `guardMutationRequest` | `privacy_purge_photos` | Purges user's stored media files & scrubs photo arrays (does NOT delete auth user) |
| `POST` | `/api/requests` | `getAuthSessionState` + `guardMutationRequest` + Turnstile + capacity check | `custom_requests` | Submits custom studio / wedding commission brief |
| `POST` | `/api/waitlist` | `guardMutationRequest` + Turnstile (`GET`/`PATCH` are admin-only) | `business_waitlist` | Joins Studio/Business waitlist (`GET`/`PATCH` in same file require admin) |
| `POST` | `/api/takedown` | `guardMutationRequest` + Turnstile | `takedown_requests` | Public formal copyright/privacy takedown notice |
| `POST` | `/api/client-error` | `guardMutationRequest` | `client_error_web` | Relays browser errors to Sentry/structured log |

### B. Cron & Operations APIs

- **Cron routes (`apps/web`):** `GET, POST /api/cron/watchdog` and `GET, POST /api/cron/lifecycle` protected by Bearer `UPTIME_PING_SECRET` or `CRON_SECRET`.
- **Admin routes (present in `apps/admin/src/app/api/**` AND mirrored in `apps/web/src/app/api/**`):**
  - `/api/health` (`GET`, public in `apps/admin`)
  - `/api/client-error` (`POST`, `guardMutationRequest`)
  - `/api/elevate-local` (`POST`, strictly local dev + loopback host + optional `ADMIN_LOCAL_ELEVATE_SECRET`)
  - All other ops routes enforce `requireVerifiedAdmin` (`sameOrigin` + `role='admin'` + `aal2` + `!is_banned`):
    - `/api/capacity` (admin also `/api/admin/capacity` on web), `/api/custom-requests` (`PATCH`), `/api/waitlist` (`GET, PATCH`), `/api/sites` (`GET, PATCH`), `/api/users` (`GET, PATCH`), `/api/moderation/reports` (`POST`), `/api/moderation/sites` (`POST`), `/api/orders/[id]/refund` (`POST`), `/api/lifecycle` (`POST`), `/api/watchdog` (`POST`), `/api/export` (`GET`), `/api/export/orders` (`GET`), `/api/realtime` (`GET`).

---

## 5. Environment Variables Inventory

### Defined in `.env.example` (29 keys)
- **App & URLs:** `NEXT_PUBLIC_APP_ENV`, `NEXT_PUBLIC_WEB_URL`, `NEXT_PUBLIC_ADMIN_URL`
- **Supabase:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SEED_ADMIN_EMAIL`
- **Payments:** `PAYMENT_PROVIDER`, `ALLOW_MOCK_IN_PROD`, `MOCK_WEBHOOK_SECRET`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- **Email, Monitoring & Security:** `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` *(not yet referenced in code)*, `UPTIME_PING_SECRET`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` *(not yet referenced in code)*, `TURNSTILE_SECRET_KEY`, `GEMINI_API_KEY`
- **Business, Tax & Feature Flags:** `GST_REGISTERED`, `WEBZY_GSTIN` *(not yet referenced in code)*, `WEBZY_BUSINESS_NAME`, `WEBZY_BUSINESS_ADDRESS`, `WEBZY_SUPPORT_EMAIL`, `WEBZY_SUPPORT_WHATSAPP`, `WEBZY_SUPPORT_HOURS`, `WEBZY_GRIEVANCE_NAME`, `WEBZY_GRIEVANCE_EMAIL`, `DEFAULT_VALIDITY_DAYS`, `FEATURE_SCHEDULED_REVEAL`, `FEATURE_PIN_LOCK`, `FEATURE_OPENED_ALERT`, `FEATURE_OPENED_ALERT_PAID`, `FEATURE_MAAN_JAO`

### Additional Keys Referenced in Code / Workflows (Missing from `.env.example`)
- **Security & Auth:** `PIN_COOKIE_SECRET`, `RATE_LIMIT_SALT`, `ADMIN_REQUIRE_MFA`, `ADMIN_LOCAL_ELEVATE_SECRET`, `TRUST_CLOUDFLARE_IP`
- **Cron, Support & Tooling:** `CRON_SECRET`, `SUPPORT_EMAIL`, `SEED_ADMIN_PASSWORD`, `WEBZY_ART_SOURCE_DIR`
- **GitHub Actions Secrets (`.github/workflows/`):** `PRODUCTION_WEB_URL`, `SUPABASE_DB_URL`, `R2_BUCKET`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`
