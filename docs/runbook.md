# Webzy Operations & SRE Runbook (`docs/runbook.md`)

> Playbook Phase 15 deliverable — replaces the Phase 0 stub with step-by-step procedures understandable by any operator.

---

## 1. Environments & Strict Separation

| Environment | Purpose | Supabase Project | Payment Mode | Domain |
|---|---|---|---|---|
| **Local** | Daily coding & unit/E2E tests | Local / dev project | `PAYMENT_PROVIDER=mock` | `localhost:3000` / `localhost:3001` |
| **Staging** | Pre-release QA, RLS probe, sandbox checkout | Dedicated **staging** Supabase | `mock` -> `razorpay` (`rzp_test_*` ONLY) | `staging.webzy.in` (Vercel preview/staging) |
| **Production** | Real customers (only after Release Gate approval) | Dedicated **production** Supabase | `razorpay` (`rzp_live_*`, `ALLOW_MOCK_IN_PROD=false`) | `webzy.in` / `admin.webzy.in` |

- **Hard Rule:** Never copy production secrets into `.env.local`, never test migrations on production first, and never point staging at the production database.

---

## 2. Monitoring & Alerting Setup

1. **Error Tracking (Sentry):**
   - Server errors flow via `infra/sentry/monitor.ts` (`SENTRY_DSN`); browser errors flow via `apps/web/src/app/error.tsx` -> `/api/client-error`.
   - Configure Sentry email/mobile alert rules for: (a) any **new unresolved issue**, and (b) **> 5 errors in 5 minutes**.
   - *Verification drill:* Trigger a deliberate test error on staging and confirm it arrives in Sentry with zero email/phone/token PII.
2. **Uptime Monitoring (UptimeRobot — Free Tier):**
   - Monitor `GET https://webzy.in/` (every 5 min, keyword check).
   - Monitor `GET https://webzy.in/api/health` (every 5 min, expect HTTP `200`).
   - Monitor `GET https://admin.webzy.in/api/health` (every 5 min, expect HTTP `200`).
   - Alert channel: Founder email + mobile push / SMS.
3. **Free-Tier & Budget Alerts (70% & 90% Thresholds):**
   - **Supabase:** Alert at `350 MB` / `450 MB` DB (Free `500 MB`), `700 MB` / `900 MB` Storage (Free `1 GB`), `3.5 GB` / `4.5 GB` Egress (Free `5 GB`).
   - **Resend:** Alert at `70` / `90` emails/day (`100/day` Free cap).
   - **Sentry:** Alert at `3,500` / `4,500` events/month (`5,000/mo` Free cap).
   - **Gemini AI Drafts:** Automatic daily circuit breaker at `AI_DRAFT_DAILY_GLOBAL_LIMIT=500` falls back to curated templates (`₹0` cost).

---

## 3. Automated Database Backups & Tested Restore Procedure

### Automated Backup (`.github/workflows/db-backup.yml`)
- Runs nightly (`07:30 AM IST`), executes `pg_dump --format=custom --no-owner --no-acl`, compresses, and uploads to Cloudflare R2 (`daily/` + Sunday `weekly/` archive).
- Required GitHub Secrets: `SUPABASE_DB_URL`, `R2_BUCKET`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`.

### Step-by-Step Restore Procedure (Run Monthly on a Disposable Staging/Test DB)
1. **Download latest dump from Cloudflare R2** (via R2 dashboard or AWS CLI S3-compatible endpoint):
   ```powershell
   aws s3 cp s3://<R2_BUCKET>/daily/<latest-dump>.dump.gz .\restore-test.dump.gz --endpoint-url <R2_ENDPOINT>
   ```
2. **Decompress & inspect archive integrity:**
   ```powershell
   gzip -dk .\restore-test.dump.gz
   pg_restore --list .\restore-test.dump | Select-Object -First 30
   ```
3. **Restore into a DISPOSABLE staging/test PostgreSQL URL (NEVER overwrite production blindly):**
   ```powershell
   pg_restore --clean --if-exists --no-owner --no-acl --dbname="$env:DISPOSABLE_TEST_DB_URL" .\restore-test.dump
   ```
4. **Verify row counts & schema integrity:**
   ```sql
   SELECT 'profiles' AS t, count(*) FROM public.profiles
   UNION ALL SELECT 'orders', count(*) FROM public.orders
   UNION ALL SELECT 'sites', count(*) FROM public.sites
   UNION ALL SELECT 'payments', count(*) FROM public.payments;
   ```
5. **Run Outside-In RLS Probe against restored DB:**
   ```powershell
   node infra/supabase/verify-rls-outside-in.mjs
   ```
6. Delete local `.dump` files immediately after verification (`Remove-Item .\restore-test.dump*`).

---

## 4. Deployment Checklist & 5-Minute Rollback Procedure

### Pre-Deploy Checklist (Staging -> Production)
1. Confirm GitHub Actions CI (`verify` + `e2e`) is 100% green on the PR.
2. Apply any new SQL migrations (`0016`, `0017`, etc.) to **staging** first; run `verify-rls-outside-in.mjs`.
3. Smoke-test `/`, `/weddings`, `/create/*`, `/preview/*`, `/api/health`, and `apps/admin` MFA login on staging.
4. Merge to `main` only with explicit founder approval.

### 5-Minute Rollback Procedure (Bad Release)
1. **Vercel Instant Rollback (< 2 minutes):**
   - Open Vercel Dashboard -> select `@webzy/web` (or `@webzy/admin`) -> **Deployments** -> locate the last known green production deployment -> click `...` -> **Instant Rollback**.
2. **Emergency Checkout Pause (if payment bug cannot wait):**
   - Toggle `PAY_BUTTON_DISABLED` / capacity pause inside `apps/admin` or set environment flag and redeploy.
3. **Database Rollback Rule:** Because all SQL migrations are strictly **additive-only** (`npm run check:migrations`), rolling back app code keeps the database compatible without destructive `DROP TABLE` operations. Never run destructive SQL during an outage.

---

## 5. Incident Response SOP (Including Paid-But-No-Link & Breach Response)

1. **Detect:** Alert from UptimeRobot, Sentry, 15-min watchdog cron (`/api/cron/watchdog`), or customer WhatsApp/email.
2. **Contain:** Roll back bad deploy or disable affected feature flag (`PAY_BUTTON_DISABLED`, `FEATURE_MAAN_JAO`, etc.).
3. **Paid-But-No-Link Recovery:**
   - Check `/api/health` on web and admin.
   - Inspect `orders`, `payments`, and `payment_events` in `apps/admin`.
   - Trigger watchdog reconciliation (`POST /api/watchdog` inside AAL2-verified `apps/admin`), which invokes `settle_order_payment_tx` idempotently.
   - If the customer already paid twice or experienced a platform defect, issue an idempotent refund via `apps/admin` (`POST /api/orders/[id]/refund`) and log reason.
4. **Abuse / Takedown Notice (24h SLA Target):**
   - Review report/notice inside `apps/admin` -> Moderation -> 1-click hide/remove site (`POST /api/moderation/sites`), which records an immutable `audit_log` + `moderation_log` row.
5. **Security / Personal Data Breach (`DRAFT — VERIFY WITH LAWYER`):**
   - Immediately rotate compromised keys (`SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, `PIN_COOKIE_SECRET`, `CRON_SECRET`, `GEMINI_API_KEY`).
   - Preserve `audit_log` and Sentry logs (never delete forensic evidence).
   - Consult legal counsel promptly on DPDP Act 2023 breach notification obligations to the Data Protection Board and affected users.
6. **Post-Mortem (Within 72 Hours):** Record root cause, customer impact, fix, and automated regression test in `docs/DECISIONS.md` or `docs/SECURITY_AUDIT.md`.

---

## 6. Weekly 15-Minute Maintenance Routine (Every Sunday)
- [ ] Check Sentry for any new client/server errors (`2 min`).
- [ ] Verify latest nightly `.github/workflows/db-backup.yml` run succeeded in GitHub Actions (`2 min`).
- [ ] Check Supabase DB size, Storage (`webzy-media`), Egress, and Resend daily usage against 70% thresholds (`3 min`).
- [ ] Review `apps/admin` for open moderation reports, takedown notices, stuck `payment_pending` orders, and custom requests (`5 min`).
- [ ] Run `npm audit --omit=dev` locally / review CI dependency warnings (`3 min`).
