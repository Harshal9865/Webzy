# Webzy Architecture & Route Authorization Matrix (`docs/ARCHITECTURE.md`)

> Playbook Phase 4 & Phase 18.3 #1 deliverable — verified directly against all **49 API route files** (`33` in `apps/web`, `16` in `apps/admin`) and migrations `0001..0016` on branch `ai/orchestrator/prod-readiness`.

## 1. Stack Summary & Free-Tier / Lock-In Profile

| Layer | Choice | Free-Tier Limits (Verify Official Pricing) | Lock-In Risk | Upgrade Trigger |
|---|---|---|---|---|
| **Web & Admin Apps** | Next.js 15 + React 19 + Tailwind CSS (`apps/web`, `apps/admin`) | Vercel Hobby is **non-commercial**; Vercel Pro ~$20/mo (`1 TB` bandwidth, commercial use) | Low (standard Next.js; portable to Cloudflare / Fly / Node) | First live paid order (switch to commercial hosting) |
| **Database & Auth** | Supabase PostgreSQL + Supabase Auth (`@supabase/ssr`) | Free: `500 MB` DB, `50,000` MAUs, `5 GB` egress, pauses after 7d inactivity | Low–Medium (standard Postgres + SQL migrations `0001..0016`) | First paid launch (Pro `$25/mo`: `8 GB` DB, `250 GB` egress, no pause) |
| **Media Storage** | Supabase Private Bucket (`webzy-media`) | Free: `1 GB` storage (`12 MB` fair-use cap per site in code) | Low (S3-compatible object paths) | `> 700 MB` stored (~150–300 photo-heavy sites) |
| **Payments** | Pluggable `PaymentProvider` (`mock` active / `RazorpayPaymentProvider` ready) | No monthly fee; ~2% + 18% GST (`~2.36%`) per settled transaction | Low (abstracted behind `PaymentProvider` interface) | Staging `rzp_test_*` -> live `rzp_live_*` after gates |
| **Transactional Email** | Resend REST API (`infra/email/resend.ts`) | Free: `3,000` emails/month (`100/day`) | Low (plain REST wrapper) | `> 70` orders/day or `> 2,100` emails/month |
| **AI Assistant** | Gemini Flash REST (`apps/web/src/app/api/ai/draft/route.ts`) | Free tier rate-limited; paid token billing tiny at `maxOutputTokens: 160` | Very Low (single helper + curated non-AI fallback) | Global daily call circuit breaker hit |
| **Backups & Bot Guard** | Cloudflare R2 + Cloudflare Turnstile + GitHub Actions | R2: `10 GB` storage free; Turnstile: generous free tier; GHA: `2,000` min/mo | Low | `> 7 GB` backups or `> 1,400` CI minutes/mo |
| **Error Monitoring** | Sentry HTTP Ingest (`infra/sentry/monitor.ts`) | Free: `5,000` error events/month | Very Low (lightweight HTTP envelope) | `> 3,500` error events/month |

---

## 2. Monorepo Folder Map

| Path | Responsibility |
|---|---|
| `apps/web` | Public storefront, 4-step builder, watermarked preview, checkout, buyer account, unlisted receiver micro-sites (`/s/[slug]`, `/i/[slug]`), DPDP self-service, cron endpoints |
| `apps/admin` | Isolated Founder Operations Console (`role='admin'` + `aal2` TOTP MFA): orders, refunds, moderation/takedowns, capacity, waitlist, custom requests, CSV exports |
| `packages/core` | Shared pure TypeScript business logic: server pricing (`pricing.ts`), payment providers (`payments.ts`), DPDP privacy helpers (`privacy.ts`), scam/XSS filter, PII-scrubbing logger (`logger.ts`), config & i18n |
| `packages/themes` | 17 self-contained themes (11 celebrations + 6 wedding suites), typed manifests, React renderers, and local bundled artwork |
| `packages/jobs` | Typed job contracts for lifecycle/publish/watchdog flows |
| `infra` | Supabase SSR/Admin clients, SQL migrations `0001..0016`, `requestGuard` (Origin/CSRF/rate-limit/Turnstile), Resend email wrapper, Sentry HTTP monitor, migration guard script |
| `tests/e2e` | Playwright mobile (`390x844` Slow-4G) storefront suite & unauth/CSRF/2-account isolation tests |
| `docs` | Project Brief, PRD, UX Map, Design System, Architecture, Cost Model, Audit/Security Reports, Founder Manual, Runbook, Decisions, Glossary, Release Gate |

---

## 3. Data Model & Personal Data Classification (`infra/supabase/0001..0016`)

```text
auth.users (Supabase) 1──1 profiles (role, is_banned) [PII]
profiles 1──* consent_records [PII]
profiles 1──* drafts (draft_token_hash, content_json, ai_generations_used) [PII]
drafts   1──* assets (storage_path, size_bytes <= 12MB, EXIF stripped) [PII]
profiles 1──* orders (amount_paise INT, idempotency_key, tax_json, status) [PII -> anonymized on delete]
orders   1──* payments (provider_payment_id, event_id UNIQUE, raw_event)
orders   1──1 invoices (invoice_no UNIQUE)
orders   1──* refunds (idempotency_key, reason, actor_id)
orders   1──1 sites (slug UNIQUE, pin_hash, reveal_at UTC, expires_at UTC, deleted_at, is_lifetime) [PII]
sites    1──* site_versions, site_pin_attempts, moderation_reports
public   ──* takedown_requests, custom_requests, business_waitlist [PII]
system   ──* rate_limits, events, audit_logs
```

- **Money:** Stored strictly as integer `*_paise` (`bigint`/`integer`). Never floating-point rupees.
- **Time:** Stored strictly in UTC (`timestamptz`). IST display/scheduling is converted explicitly at the boundary.
- **Migrations:** Additive-only (`0001..0016`), guarded by `npm run check:migrations`.

---

## 4. Route-by-Route Authorization Matrix (All 49 API Routes)

Every mutation route runs `guardMutationRequest` (Same-Origin CSRF check + DB rate limit via `rate_limits`). Every private route reads auth **server-side** via `getAuthSessionState()` or `requireVerifiedAdmin()`—never trusting browser-sent `userId` or `role`.

### A. `apps/web` API Routes (33 Routes)

| Method(s) | Route | Auth / Ownership Rule | Rate Limit / Abuse Control |
|---|---|---|---|
| `GET` | `/api/health` | Public health check (no secrets returned) | None |
| `GET` | `/api/capacity` | Public custom-slot availability | None |
| `POST` | `/api/auth/register` | Public signup via Supabase Admin | `guardMutationRequest` (`auth_register`) |
| `GET` | `/api/auth/me` | `getAuthSessionState()` (returns null if unauth) | None |
| `POST` | `/api/auth/attach-draft` | Authenticated user + matching `draftToken` hash | `guardMutationRequest` (`auth_attach_draft`) |
| `POST` | `/api/drafts` | Optional auth; issues unguessable token (SHA-256 stored) | `guardMutationRequest` (`draft_create`) |
| `GET, PATCH, DELETE` | `/api/drafts/[token]` | SHA-256 token hash + must match `draft.user_id` if claimed | `guardMutationRequest` (`draft_get/patch/delete`) |
| `POST, DELETE` | `/api/uploads` | Draft token / Owner; magic-byte + EXIF strip + `12 MB` cap | `guardMutationRequest` (`upload_post/delete`) |
| `POST` | `/api/uploads/purge` | Draft token / Owner | `guardMutationRequest` (`upload_purge`) |
| `POST` | `/api/ai/draft` | Valid draft token (5/draft) OR signed-in user (10/hr) + daily global circuit breaker | `guardMutationRequest` (`ai_draft`) + scam filter |
| `POST` | `/api/orders` | Authenticated owner of draft; **server-side pricing only** | `guardMutationRequest` (`order_create`) + idempotency key |
| `GET` | `/api/orders/count` | `getAuthSessionState()` (returns `{ count: 0 }` if unauth) | None |
| `POST` | `/api/mock-pay/[orderId]` | Authenticated order owner + disabled in prod (`ALLOW_MOCK_IN_PROD=false`) | `guardMutationRequest` (`mock_pay`) + mock HMAC |
| `POST` | `/api/payments/verify` | Authenticated order owner + Razorpay/mock HMAC signature | `guardMutationRequest` (`payment_verify`) |
| `POST` | `/api/payments/webhook` | Raw-body HMAC (`x-razorpay-signature` / `x-webzy-mock-signature`) | DB unique `event_id` idempotency |
| `PATCH` | `/api/sites/edit` | Authenticated site owner + within 48h `free_edit_until` | `guardMutationRequest` (`site_edit`) |
| `POST` | `/api/sites/manage` | Authenticated site owner (hide/unhide/soft-delete/restore 30d) | `guardMutationRequest` (`site_manage`) |
| `POST` | `/api/sites/[slug]/unlock` | Public with 4-digit PIN -> sets HMAC `HttpOnly` cookie | `guardMutationRequest` + `site_pin_attempts` lockout |
| `POST` | `/api/sites/[slug]/opened` | Public (requires PIN cookie if locked) | `guardMutationRequest` (`site_opened`) |
| `POST` | `/api/sites/[slug]/reply` | Public one-time reply (requires PIN cookie if locked) | `guardMutationRequest` (`site_reply`) |
| `POST` | `/api/sites/[slug]/report` | Public abuse report (hashed device dedupe) | `guardMutationRequest` (`site_report`) |
| `POST` | `/api/weddings/rsvp` | Public guest RSVP (requires PIN cookie if locked) | `guardMutationRequest` (`wedding_rsvp`) + atomic RPC |
| `GET, PATCH` | `/api/profile` | Authenticated self only (`session.user.id`) | `guardMutationRequest` (`profile_patch`) |
| `POST, DELETE` | `/api/profile/avatar` | Authenticated self only | `guardMutationRequest` (`profile_avatar_*`) |
| `GET` | `/api/privacy/export` | Authenticated self only (own rows only) | Server auth guard |
| `POST` | `/api/privacy/purge-photos` | Authenticated self only | `guardMutationRequest` (`privacy_purge_photos`) |
| `POST` | `/api/privacy/delete-account` | Authenticated self + confirmation phrase; anonymizes order ledger | `guardMutationRequest` |
| `POST` | `/api/requests` | Optional auth + Turnstile + capacity check | `guardMutationRequest` (`custom_requests`) |
| `POST` | `/api/waitlist` | Public + scam filter + capacity check | `guardMutationRequest` (`business_waitlist`) |
| `POST` | `/api/takedown` | Public formal notice + Turnstile | `guardMutationRequest` (`takedown_requests`) |
| `POST` | `/api/client-error` | Public error relay (PII scrubbed before Sentry) | `guardMutationRequest` (`client_error_web`) |
| `GET, POST` | `/api/cron/watchdog` | Bearer `CRON_SECRET` / `UPTIME_PING_SECRET` (timing-safe) | Secret-gated |
| `GET, POST` | `/api/cron/lifecycle` | Bearer `CRON_SECRET` / `UPTIME_PING_SECRET` (timing-safe) | Secret-gated |

### B. `apps/admin` API Routes (16 Routes)

| Method(s) | Route | Auth / Ownership Rule |
|---|---|---|
| `GET` | `/api/health` | Public health check (no secrets) |
| `POST` | `/api/client-error` | `guardMutationRequest` (PII scrubbed) |
| `POST` | `/api/elevate-local` | **Strictly blocked outside `NODE_ENV=development` + `appEnv=local` + loopback host** (+ optional `ADMIN_LOCAL_ELEVATE_SECRET`) |
| `GET/POST/PATCH` | `/api/capacity`, `/api/custom-requests`, `/api/waitlist`, `/api/sites`, `/api/users`, `/api/moderation/reports`, `/api/moderation/sites`, `/api/orders/[id]/refund`, `/api/lifecycle`, `/api/watchdog`, `/api/export`, `/api/export/orders`, `/api/realtime` | **`requireVerifiedAdmin()`**: Same-Origin + Authenticated + `profiles.role === 'admin'` + `!is_banned` + **`aal2` TOTP MFA** (`ADMIN_REQUIRE_MFA=true`) + `audit_logs` entry |

---

## 5. Failure Modes & Degraded Behavior
- **Supabase down:** `/api/health` reports degraded (alerts via UptimeRobot); mutation APIs return clean `503` without stack traces; static storefront pages continue serving cached HTML.
- **Gemini API down / slow (>5.5s) / daily cap reached:** `/api/ai/draft` automatically returns curated Hinglish/Hindi/English fallback templates (`source: 'fallback'`) so the buyer never gets blocked.
- **Resend email down:** Order settlement still succeeds and publishes the live link on `/success/[orderId]`; email failure is logged cleanly (PII-scrubbed) without crashing checkout.
- **Browser closes mid-payment:** Gateway calls `/api/payments/webhook`, and `/api/cron/watchdog` reconciles stuck pending orders every 15 minutes.
