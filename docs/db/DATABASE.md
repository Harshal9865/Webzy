# Webzy Database, Migrations & Storage Audit (A6 — Read-Only)

- **Branch:** `ai/orchestrator/prod-readiness` (base commit `84af5a3`)
- **Date:** 2026-11-28
- **Scope:** Static audit of `infra/supabase/0000..0015`, `infra/supabase/*.ts`, `infra/backup/check-migrations.mjs`, and `.github/workflows/db-backup.yml`. No live database mutations were performed.

---

## 1. Migration Inventory (`infra/supabase/`)

Running `npm run check:migrations` on `main` (`84af5a3`) passed structural additive checks across `14` SQL migration files (`0001..0008`, `0010..0015`; `0000` is a notes placeholder). Notice the numbering gap at `0009` (no `0009_*.sql` exists in git history/tree).

| File | Primary Responsibility | Verified Notes / Drift |
|---|---|---|
| `0000_phase0_notes.sql` | Phase 0 comment placeholder | Informational only. |
| `0001_initial_schema.sql` | Core tables: `profiles`, `themes`, `theme_versions`, `drafts`, `orders`, `payments` (`event_id NOT NULL`, `raw_event`), `invoices`, `sites`, `site_versions`, `assets`, `events`, `audit_logs`, triggers & RLS baseline | Canonical columns for `payments`: `id`, `order_id`, `provider_payment_id`, `status`, `raw_event`, `event_id`, `created_at`. |
| `0002_seed_themes_and_assets.sql` | Seeds original themes & `webzy-media` bucket | Includes `our-year-01`, `harvest-greeting-01`, `business-greeting-01` (retired in `launchThemes.ts`). |
| `0003_phase3_backend_hardening.sql` | Rate limits, privacy/asset hardening, `assets.expires_at` (`DEFAULT now() + interval '30 days'`), RPC helpers | Adds 30-day asset default expiry. |
| `0004_phase4_payments_and_mock.sql` | Payment & checkout functions, adds `payments.{amount_paise, currency, updated_at}`, `free_edit_until` (`24 hours` initial), `issue_invoice_for_order` | Establishes atomic order -> payment -> site/invoice primitives. |
| `0005_phase5_receiver_and_prices.sql` | Reprices several themes (`29`, `79`, `99`) and updates receiver features | Updates prices including retired IDs `our-year-01`, `harvest-greeting-01`, `business-greeting-01`. |
| `0006_phase6_moderation_and_requests.sql` | Takedowns, abuse reports, moderation logs, custom requests tables/policies | — |
| `0007_phase8_waitlist_and_analytics.sql` | Waitlist + lightweight event analytics | — |
| `0008_studio_custom_builds_checklist.sql` | Studio custom-made checklist / workflow columns | — |
| `0010_seed_wedding_themes.sql` | Seeds `wedding-emerald-01` & `wedding-royal-red-01` (`₹499`) | **Incomplete:** Misses 4 newer wedding themes added later in `launchThemes.ts`. |
| `0011_security_scalability_indexes.sql` | Composite indexes & security hardening | — |
| `0012_lifecycle_capacity_and_lifetime.sql` | Adds lifetime hosting (`sites.expires_at = NULL` for lifetime), extends `free_edit_until` to `48 hours`, defines 10-arg `settle_order_payment_tx` | Canonical RPC called by `infra/supabase/payments.ts:210-221`. |
| `0013_portfolio_and_small_business_themes.sql` | Seeds `portfolio-01`, `small-business-01` | — |
| `0014_travel_cafe_creative_themes.sql` | Seeds `travel-voyage-01`, `cafe-artisan-01`, `creative-voxel-01` | — |
| `0015_qa_constraints_and_hardening.sql` | QA hardening pass; attempts to redefine `settle_order_payment_tx` with 8 args | **CRITICAL BUG:** See §2 below. |

> **Documentation Drift:** `infra/supabase/README.md` and `docs/GO_LIVE_CHECKLIST.md` only reference migrations through `0004`/`0006`, omitting `0007..0015`.

---

## 2. Critical & High Database Findings

### DB-C01 (Critical): `0015` Breaks `settle_order_payment_tx` (Overload + Non-Existent Columns + Missing Invoice)
1. **PostgreSQL Function Overload:** `infra/supabase/0012` defined a **10-argument** `public.settle_order_payment_tx(p_order_id, p_provider_payment_id, p_event_id, p_amount_paise, p_raw_event, p_slug, p_fy, p_validity_days, p_auto_publish, p_is_lifetime)`, which returns `(already_settled, order_status, site_slug, invoice_no)` and is actively called by `infra/supabase/payments.ts:210-221`. Because `0015_qa_constraints_and_hardening.sql:68-77` uses `CREATE OR REPLACE FUNCTION` with an **8-argument** parameter list `(p_order_id, p_provider, p_provider_payment_id, p_amount_paise, p_raw_payload, p_slug, p_validity_days, p_is_lifetime)`, Postgres leaves **both overloads** installed instead of replacing `0012`.
2. **Broken SQL Inside `0015` (`lines 128-146`):**
   - `INSERT INTO public.payments (order_id, provider, provider_payment_id, status, amount_paise, raw_payload)` uses column names `provider` and `raw_payload` that do **not exist** in `public.payments` (`0001_initial_schema.sql:203-211` has `raw_event` and `event_id NOT NULL`).
   - Calling `0015`'s signature also omits `issue_invoice_for_order` and drops `ON CONFLICT (order_id) DO NOTHING` on `public.sites` insert.
   - `0015:183` sets lifetime `sites.expires_at = v_now + interval '100 years'`, diverging from `0012` (`NULL` when `is_lifetime = true`). Note `infra/supabase/lifecycle.ts:98` filters `is_lifetime = false` when sweeping expired sites, so `NULL` vs `+100 years` creates mixed DB representations for the same state.
   - `0015:230` extends `assets.expires_at` only inside `IF v_order.draft_id IS NOT NULL` using `COALESCE(..., v_expires_at + interval '30 days')`, whereas `v_expires_at` is `v_now + 100 years` for lifetime sites.

**Required Wave 2 Fix:** Author additive migration `0016` that drops the broken 8-arg `settle_order_payment_tx`, verifies/hardens the canonical 10-arg function (`ON CONFLICT`, `issue_invoice_for_order`, `payments` constraint checks), and execute a real transaction test on staging Supabase.

### DB-H01 (High): Incomplete Theme Seeding in Migrations (`4` Missing Wedding Suites)
Out of `17` active themes in `packages/themes/src/data/launchThemes.ts`:
- `13` themes are seeded in `0002..0014` (`birthday-confetti-01`, `birthday-ashirwad-01`, `will-you-01`, `our-timeline-01`, `maan-jao-01`, `make-them-smile-01`, `portfolio-01`, `small-business-01`, `travel-voyage-01`, `cafe-artisan-01`, `creative-voxel-01`, `wedding-emerald-01`, `wedding-royal-red-01`).
- **`4` wedding themes are missing from ALL SQL migrations:** `wedding-royal-blue-01`, `wedding-temple-gold-01`, `wedding-rose-ivory-01`, `wedding-christian-ivory-01`. Currently `apps/web/src/app/api/drafts/route.ts` auto-upserts theme metadata on draft creation, which fails or drifts if another flow inserts an order directly or if `service_role` upsert is removed for least privilege.

### DB-H02 (High): Retention & Storage Policy Mismatch (`webzy-media` & `SITE_DELETE_GRACE_DAYS`)
- **Code enforcement (`packages/core/src/pricing.ts:29`, `infra/supabase/lifecycle.ts:209-225`):** Soft-deleted and expired non-lifetime sites are permanently purged (along with linked storage media paths) **`7` days** (`SITE_DELETE_GRACE_DAYS = 7`) after soft-delete/expiry.
- **UI & Privacy copy:** `ProfileClient.tsx:384,934`, `AccountClient.tsx:595`, and `CreateWizardClient.tsx:1142` state uploaded photos / expired data stay for **30 days**.
- **Risk:** Customer photos may be permanently purged 23 days earlier than the UI promised (`DEC-007` resolves this either to 7d everywhere or 30d everywhere).

---

## 3. Backups, Constraints & RLS Verification Plan

### Backups & Restore Status (`UNVERIFIED`)
- **Automation defined:** `.github/workflows/db-backup.yml` runs scheduled `pg_dump` -> gzip -> upload to Cloudflare R2 and retention pruning.
- **Verification status:** `UNVERIFIED` — no staging DB backup artifact or restore test has been executed yet. In Wave 2/3, we will test restoring a dump into an isolated local Postgres / staging Supabase branch and run row-count + FK sanity checks.

### Two-Account RLS & Authorization Matrix (To Execute Against Live Staging in Wave 3)
With synthetic accounts **`Account A`** and **`Account B`** (`0` admin privileges) plus **`Admin A`** (`aal2` MFA verified vs `aal1` unverified):

| Table / Resource | Account A own row | Account A reading/editing Account B row (Direct DB RLS & API) | Public (Anon) | Admin (`aal1` vs `aal2`) |
|---|---|---|---|---|
| `profiles` | `SELECT`/`UPDATE` own allowed; cannot elevate `role` | **MUST DENY (`403` / 0 rows)** | **DENY** | Read via `aal2` only |
| `drafts` | Full CRUD own (`user_id` or matching hashed `edit_token`) | **MUST DENY (`403` / 0 rows)** | Token-scoped only | Read via `aal2` only |
| `orders` & `payments` | Read own orders; cannot forge `status='paid'` or `amount_paise` | **MUST DENY (`403` / 0 rows)** | **DENY** | Read & Refund via `aal2` only |
| `sites` (public vs PIN-locked vs expired vs removed) | Edit within `free_edit_until` (`48h`), soft-delete/restore within `7d` grace | **MUST DENY edit/delete/PIN-bypass** | Read `published` & non-expired only; PIN gates locked sites via signed `HttpOnly` cookie | Moderate/takedown via `aal2` only |
| `assets` / `webzy-media` | Upload/read within own prefix + EXIF stripped | **MUST DENY delete/overwrite** | Published image URLs only (via signed or bucket policy) | Purge/delete via `aal2` only |
| `audit_logs` & `takedowns` | Cannot read other users' takedowns/logs | **MUST DENY** | Create report/takedown (rate-limited) only; zero read | Read/action via `aal2` only |
