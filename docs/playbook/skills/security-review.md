---
name: security-review
description: Read-only penetration & BaaS security audit for any feature touching auth, data, uploads, AI, or payments (Playbook Phases 11 & 18.4).
---

# Security Review Skill

## Use When
A feature touching authentication, authorization, database tables/RPCs, file uploads, payments/webhooks, or AI prompts is ready for review—or before any staging/production release.

## Steps
1. **Enumerate Changed Surface:** List all modified routes, components, SQL migrations, and env keys.
2. **Automated Hygiene & Supply-Chain Checks:**
   - Run secret scan + `TODO`/`FIXME` scan in sensitive paths.
   - Run `npm audit --omit=dev` and verify lockfile integrity.
3. **10-Point Code Audit (Cite `file:line`):**
   - Exposed secrets / `SUPABASE_SERVICE_ROLE_KEY` in client bundles.
   - Broken access control / IDOR (verify server session check + ownership filter on every route).
   - BaaS RLS & RPC check (every table has `ENABLE ROW LEVEL SECURITY`; every server-only `SECURITY DEFINER` RPC revokes `PUBLIC, anon, authenticated`).
   - Injection & XSS (`dangerouslySetInnerHTML`, unsanitized redirects, AI prompt injection delimiters).
   - CSRF/Origin checks, CSP/HSTS/cookie flags (`HttpOnly`, `Secure`, `SameSite`).
   - File upload magic bytes, EXIF stripping, private storage, and MB caps.
   - Payments: server-side paise pricing, raw-body HMAC webhook verification, idempotency keys.
   - PII scrubbing in logs, analytics, and error trackers.
   - Rate limiting & cost circuit breakers on auth, forms, uploads, and AI endpoints.
4. **Abuse Scenarios:** Attempt or trace at least 5 concrete attacks (ID swap, unauth call, cross-origin CSRF, replay/double-submit, hostile input).
5. **Block, Don't Just Warn:** Report Critical/High findings first as release blockers with exact 2-line exploit + minimal fix.

## Output Format
- Findings table (`Severity | File:Line | 2-Line Exploit | Exact Fix`)
- Verified controls vs. `UNVERIFIED` live-staging items
- Never mark an item fixed without re-testing after the edit.
