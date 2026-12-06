# Pull Request Summary: `ai/orchestrator/prod-readiness` -> `main`

> **Release Guard:** Do **NOT** merge into `main` until the Staging Handoff items in §4 below are verified on staging and the founder explicitly approves the merge (`AGENTS.md` §1).

## 1. High-Level Summary
End-to-end production hardening, security remediation, mobile performance optimization, Admin Console realtime sync, and Vibe Coding Playbook (Phases 0–18) completion across `@webzy/web`, `@webzy/admin`, `@webzy/core`, `@webzy/themes`, and `infra/`.

## 2. Key Changes Shipped on This Branch
- **Database & BaaS Security (`0016`, `0017`, `SEC-C01`):**
  - Fixed broken `0015` `settle_order_payment_tx` overload and seeded all 4 missing wedding suites in [0016_fix_rpc_and_seed_weddings.sql](../infra/supabase/0016_fix_rpc_and_seed_weddings.sql).
  - Dropped legacy 9-arg `settle_order_payment_tx` and revoked default PostgreSQL `PUBLIC / anon / authenticated` execute grants on all 7 server-only `SECURITY DEFINER` RPCs in [0017_revoke_public_rpc_execute.sql](../infra/supabase/0017_revoke_public_rpc_execute.sql).
  - Added outside-in anonymous RLS & RPC security probe (`npm run check:rls`) and read-only ledger reconciliation CLI (`npm run check:reconcile`).
- **Payments & Product Integrity:**
  - Implemented `RazorpayPaymentProvider` (REST order creation, HMAC-SHA256 verification, status check, idempotent refund) + Razorpay Checkout modal (`PAYMENT_PROVIDER=mock` remains active until staging sandbox drill).
  - Upgraded `₹499` Wedding Suites default validity from `7` days to **`30` days** (`DEC-015`) and suppressed redundant `14d`/`21d` add-ons on weddings.
  - Enforced `12 MB` fair-use storage cap per site (`DEC-011`) and aligned `48h` free-edit & `30d` delete-restore grace across backend, UI, and all 5 languages (`DEC-006`, `DEC-007`).
- **Auth, Privacy (DPDP) & Anti-Abuse:**
  - Added Google OAuth (`GoogleOAuthButton.tsx` -> `/auth/callback` draft claim), DPDP JSON export (`GET /api/privacy/export`), and full account erasure preserving anonymized tax ledgers (`POST /api/privacy/delete-account`, `DEC-008`).
  - Wired Cloudflare Turnstile onto Custom Request, Takedown, and Studio Waitlist (`SEC-M02`).
  - Upgraded `/api/ai/draft` from shut-down `gemini-2.0-flash` to stable `gemini-3.5-flash-lite` (`DEC-013`), moved key to `x-goog-api-key` header, added prompt-injection sanitization + 20-case safety test suite, and added a global daily spend circuit breaker (`AI_DRAFT_DAILY_GLOBAL_LIMIT=500`).
- **Performance, SEO, Accessibility & UX:**
  - Fixed `@webzy/themes` tree-shaking (`sideEffects: false` + removed eager occasion barrel exports), cutting `@webzy/web` First Load JS by **43%–57%** across core routes (`/` `507 kB -> 266 kB`, `/s/[slug]` & `/i/[slug]` `476 kB -> 216 kB`, `/studio` `582 kB -> 251 kB`).
  - Removed all 60 external Unsplash URLs (`WBZ-008`), stripped `dangerouslySetInnerHTML` + prod `'unsafe-eval'` CSP (`WBZ-013`), added WhatsApp OpenGraph/canonical tags, wedding routes in `/sitemap.xml`, private route disallows in `/robots.txt`, keyboard skip-link, `:focus-visible` rings, and `360px` mobile comfort polish.
- **Admin Console Deep Sync (`apps/admin`):**
  - Removed duplicate `/admin` from `apps/web` (`DEC-005`).
  - Integrated live `reconcileOrdersLedger()` health into SSR + `/api/realtime`, added `payments`, `refunds`, and `platform_settings` to Realtime WebSocket, fixed pagination reset on 6s sync, added live Platform Guardrails strip, accurate GST mode label, and **DPDP Anonymized** badges.
- **CI, QA & Playbook Documentation:**
  - Added `npm run check:hygiene` + `.github/pull_request_template.md` + Playwright E2E CI job (`360x800`, `390x844` Slow-4G, OG/robots/sitemap, keyboard a11y, unauth/CSRF isolation).
  - Authored full Playbook docs (`PROJECT_BRIEF.md`, `PRD.md`, `UX_MAP.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `COST_MODEL.md`, `TEST_PLAN.md`, `SECURITY_AUDIT.md`, `PERF_SEO_A11Y_AUDIT.md`, `COMPLIANCE_INDIA.md`, `GROWTH_LAUNCH_PLAN.md`, `runbook.md`, `FOUNDER_MANUAL.md`, `TASKS.md`, `RELEASE_GATE.md`, plus reusable `docs/playbook/` templates).

## 3. Automated Verification Gate (All Green Locally)
- [x] `npm run check:hygiene` (`324` files verified — 0 live secrets, 0 sensitive TODOs, 0 `dangerouslySetInnerHTML`, 0 Unsplash, 0 runtime `console.log`)
- [x] `npm run check:migrations` (`16` additive SQL migrations, 0 destructive statements)
- [x] `npm run typecheck` (`5/5` workspaces)
- [x] `npm run lint` (`0` warnings/errors)
- [x] `npm test` (`14/14` test files, `71/71` tests)
- [x] `npm run build` (`@webzy/admin` 16/16 + `@webzy/web` 57/57 pages)
- [x] `npm run test:e2e` (`6 passed, 1 skipped` — 2-account staging test gated on live staging cookies)
- [x] `npm audit --omit=dev --audit-level=critical` (`0` critical; build-time `next@15 -> postcss` tracked in `DEC-010`)

## 4. Required Staging & Founder Sign-Off Before Merge (`UNVERIFIED`)
- [ ] Apply `0016` and `0017` on **staging** Supabase -> run `npm run check:rls` and `npm run check:reconcile`.
- [ ] Enable Google OAuth in staging Supabase Dashboard and test draft -> checkout sign-in.
- [ ] Set staging Vercel secrets (replacing placeholder `+919800000000` & Grievance Officer defaults) and run 2-account Playwright E2E.
- [ ] Run one `db-backup.yml` restore dry-run (`docs/runbook.md` §3) + real Android 4G & WhatsApp preview check.
- [ ] Lawyer & CA review of `docs/COMPLIANCE_INDIA.md` (`DRAFT — VERIFY WITH LAWYER / CA`) + commercial hosting check before enabling live Razorpay (`rzp_live_*`).
