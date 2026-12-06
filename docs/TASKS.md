# Webzy Task Board (`docs/TASKS.md`)

> Playbook Section L memory file — single view of Done, Doing, and Todo across Phases 0–18 (live Razorpay excluded per founder instruction).

## Done
- [x] **Waves 1–4 Production Hardening (`WBZ-001`..`WBZ-014`):** `RazorpayPaymentProvider` + modal, `0016` RPC/wedding seed migration, Google OAuth UI, DPDP export & erasure, Turnstile widget, Playwright mobile/auth E2E, CSP hardening, 12 MB fair-use cap, Founder Manual, Release Gate.
- [x] **Phase 0–3 Playbook Docs:** Market validation defaults (`DEC-012`), `docs/PROJECT_BRIEF.md`, `docs/PRD.md`, `docs/UX_MAP.md`, `docs/DESIGN_SYSTEM.md`.
- [x] **Phase 4–6 Playbook Docs:** `docs/ARCHITECTURE.md` (all 49 API routes authorization matrix), `docs/COST_MODEL.md` (`100/1,000/10,000` users + upgrade triggers), refreshed `docs/00-stack-map.md` & `.env.example`.
- [x] **Phase 9B AI & Grace Copy Hardening:** Upgraded `/api/ai/draft` from shut-down `gemini-2.0-flash` to stable `gemini-3.5-flash-lite` (header key auth, prompt-injection delimiter + sanitizer, global daily circuit breaker `AI_DRAFT_DAILY_GLOBAL_LIMIT`), added 20-case AI safety Vitest suite (`aiSafety.test.ts`), fixed remaining stale `7-day` delete-restore strings to `30-day` (`DEC-007`).
- [x] **Phase 10 QA Plan:** Created `docs/TEST_PLAN.md` (feature matrix, 20 exploratory scenarios, device matrix, regression checklist).
- [x] **Phase 11 + 18.4 Security Audit & Critical RPC Lockdown:** Caught and fixed `SEC-C01` via additive migration `infra/supabase/0017_revoke_public_rpc_execute.sql` (revoked `PUBLIC/anon/authenticated` execute on all 7 server-only `SECURITY DEFINER` RPCs & dropped legacy 9-arg `settle_order_payment_tx`), added runnable outside-in probe `infra/supabase/verify-rls-outside-in.mjs`, wrote `docs/SECURITY_AUDIT.md`.
- [x] **Phase 12 SEO, OG & A11y Pass:** Added `metadataBase`, OpenGraph (`1200x630`), Twitter cards & canonical URL in `apps/web/src/app/layout.tsx`, aligned `robots.ts` (`allow` weddings/studio/faq; `disallow` `/i/`, `/orders`, `/profile`, `/admin`), added Skip-to-Content link + `:focus-visible` ring, wrote `docs/PERF_SEO_A11Y_AUDIT.md`.
- [x] **Phase 13–15 Ops, Compliance & Growth Packs:** Wrote `docs/COMPLIANCE_INDIA.md` (draft), `docs/GROWTH_LAUNCH_PLAN.md`, and upgraded `docs/runbook.md` out of Phase 0 stub.
- [x] **Phase 17.12 & Remaining Non-Manual Engineering Tasks:** Closed `SEC-M02` (Turnstile wired on `StudioWaitlistClient` + `POST /api/waitlist`), added all 6 wedding suites to `sitemap.ts`, built ledger reconciliation engine (`packages/core/src/reconciliation.ts`, `reconciliation.test.ts`, `infra/supabase/reconcile-orders.mjs`), added automated hygiene gate (`npm run check:hygiene` + CI wiring) & `.github/pull_request_template.md`, and added `360x800` + SEO/OG + keyboard a11y + AI guard Playwright suite (`tests/e2e/seo-a11y-mobile360.spec.ts`).

## Doing
- *(None — all local code & doc gates complete on `ai/orchestrator/prod-readiness`.)*

## Todo (Human / Staging Credentials Required — `UNVERIFIED`)
- [ ] Apply `0016` and `0017` migrations to **staging** Supabase and execute `node infra/supabase/verify-rls-outside-in.mjs`.
- [ ] Enable Google OAuth provider in staging Supabase Dashboard and test draft-to-checkout sign-in.
- [ ] Run two-account Playwright test (`E2E_USER_A_COOKIE`, `E2E_USER_B_COOKIE`, `E2E_USER_A_SITE_ID`) against staging.
- [ ] Execute one live `db-backup.yml` restore dry-run into a disposable database (per `docs/runbook.md` §3).
- [ ] Run Mobile Lighthouse (`90+`) and real WhatsApp preview test on deployed staging URL + test on a real low-end Android phone over 4G.
- [ ] Interview 5 non-friend users (Phase 0 questions) and enroll 30–50 private beta waitlist users before public launch.
- [ ] Obtain Lawyer & CA sign-off on `docs/COMPLIANCE_INDIA.md` questions, legal pages, GST/SAC, and commercial hosting (`Vercel Pro` or Cloudflare).
- [ ] *(Explicitly deferred per founder request)* Configure Razorpay `rzp_test_*` sandbox purchase/refund and live `rzp_live_*` go-live.
