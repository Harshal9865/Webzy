# Webzy QA & Verification Test Plan (`docs/TEST_PLAN.md`)

> Playbook Phase 10 deliverable — covers automated Vitest + Playwright suites, 20 exploratory edge-case scenarios, India mobile device matrix, and pre-release regression checklist.

## 1. Automated Test Inventory (Verified in Repo)

| Layer | Runner & Command | Current Coverage |
|---|---|---|
| **Unit & Business Logic** | Vitest (`npm test`) | 13 test files covering server pricing in paise, GST/fee math, Razorpay HMAC + mock provider (`payments.test.ts`), DPDP export/erasure/anonymization (`privacy.test.ts`), 20-case AI prompt-injection & fallback safety (`aiSafety.test.ts`), scam/XSS filters, 48h edit + 30d grace lifecycle, upload MIME magic bytes, redirects |
| **SQL Migration Guard** | `npm run check:migrations` | Verifies all 15 additive migrations (`0001..0016`) contain zero destructive drops/truncates |
| **Static Type & Lint** | `npm run typecheck` + `npm run lint` | Strict TypeScript across all 5 npm workspaces + ESLint zero-warning gate |
| **Mobile & Auth Boundary E2E** | Playwright (`npm run test:e2e`) | `mobile-storefront.spec.ts` (`390x844` Slow-4G across 8 routes, 0 overflow, 0 console/page errors, `noindex` check); `auth-isolation.spec.ts` (unauth boundaries on 10 endpoints + cross-origin CSRF `403` + gated 2-account A/B isolation test) |
| **Outside-In Supabase RLS Probe** | `node infra/supabase/verify-rls-outside-in.mjs` | Direct `NEXT_PUBLIC_SUPABASE_ANON_KEY` probe against live staging tables/buckets (Phase 18.4) |

---

## 2. Feature Test Matrix

| Feature | Happy Path | Boundary / Invalid Input | Permission Denied | Concurrency / Network Failure |
|---|---|---|---|---|
| **Draft Builder (`/create/*`)** | Create draft, upload 3 photos, preview renders | 0-char message, 500-char paste, `>12 MB` cumulative upload, `.exe` renamed `.jpg` | User B reading claimed draft token -> `403/404` | Refresh mid-step reloads cookie; slow 4G upload shows disabled CTA & retry |
| **AI Draft (`/api/ai/draft`)** | Returns occasion/tone message + `aiAssisted: true` | 6th call on draft -> `429`; prompt-injection name stripped; Gemini timeout -> curated fallback | Missing draft token & unauth -> `401` | Global daily cap hit -> zero-cost curated fallback |
| **Checkout (`/checkout`, mock)** | Server prices theme + add-ons in paise, settles mock payment, opens `/success/[orderId]` | Tampered browser price ignored; unknown add-on dropped; custom order cannot add `lifetime` | Unauth `POST /api/orders` -> `401`; User B paying User A order -> `403` | Double-click Pay returns same idempotent order; duplicate webhook settles once |
| **Receiver (`/s/[slug]`, `/i/[slug]`)** | Opens smoothly on `360px` 4G, `?to=` renders safely, RSVP & reply save | `<script>` in `?to=` escaped; expired/deleted/removed page shows friendly state | Wrong PIN x5 triggers `site_pin_attempts` lockout; no content leak pre-unlock | Future `reveal_at` respects UTC regardless of device clock change |
| **Account, Edit & DPDP** | Edit within 48h, hide/soft-delete/restore within 30d, download JSON export, delete account | Edit at 49h blocked; restore at day 31 blocked; wrong delete phrase rejected | User A editing/deleting User B site -> `403/404` | Expired session redirects cleanly to `/login?next=...` |
| **Admin (`apps/admin`)** | Admin with `aal2` MFA lists orders, moderates site, issues idempotent refund | Invalid order ID -> `404`; double refund blocked by idempotency key | Normal user -> `403`; admin with `aal1` (no TOTP) -> `403` | Cross-origin `POST` rejected `403` |

---

## 3. Twenty Exploratory Edge-Case Scenarios (Manual QA Before Public Launch)
1. Tap Back button mid-checkout after clicking Pay.
2. Open the same draft in two browser tabs, edit in Tab A, save in Tab B.
3. Paste Devanagari (`शुभ विवाह`), Gujarati, and special punctuation (`<>&"'`) into every field.
4. Paste 2,000 characters into recipient name and message fields.
5. Change phone system clock +24 hours forward to try bypassing a scheduled `reveal_at` countdown.
6. Switch phone to Airplane Mode right before submitting photo upload, then reconnect and retry.
7. Throttle DevTools to Slow 3G / 4G (`400 kbps`, `400ms RTT`) and complete `/ -> /create -> /preview`.
8. Log in as User A, copy `/edit/[siteId]` URL, log out, log in as User B, paste URL.
9. Double-click "Confirm & Pay" rapidly 5 times on `/checkout`.
10. Close browser tab immediately after mock/sandbox payment capture; wait 10s; reopen `/orders` to verify webhook settlement.
11. Upload a `10 MB` JPEG camera photo, then a `5 MB` second photo (must enforce `12 MB` cumulative cap).
12. Upload a `.txt` or `.svg` file renamed to `.jpg` (magic-byte check must reject).
13. Enter 6 wrong 4-digit PINs in a row on a locked `/s/[slug]` page (must throttle/lock).
14. Open `/s/[slug]?to=<img src=x onerror=alert(1)>` (must render harmless plain text).
15. Open a published link inside **WhatsApp's in-app Android browser** and test audio play, PIN entry, and RSVP submit.
16. Test Google Sign-In flow when starting from `/checkout` with an anonymous draft (draft must attach cleanly).
17. Soft-delete a live site, verify `/s/[slug]` immediately shows unavailable, restore it, verify it returns live.
18. Download DPDP JSON export on `/profile`, inspect file to confirm zero fields from any other user.
19. Run full DPDP account deletion on a disposable test account; confirm login fails afterward and `orders` row is anonymized.
20. Navigate `/`, `/themes`, `/login`, and `/checkout` using **keyboard only** (`Tab`, `Enter`, `Escape`) and verify visible focus ring.

---

## 4. Device & Browser Matrix
- **Low-end Android Chrome (`360x800`, 3–4 GB RAM, Jio/Airtel 4G):** Mandatory manual pass before public launch (`UNVERIFIED` until run on real handset).
- **WhatsApp In-App Browser (Android & iOS):** Mandatory check for `/s/[slug]` and `/i/[slug]` links.
- **iPhone Safari (`390x844`):** Check sticky footer, audio gesture, and input zoom (`font-size >= 16px`).
- **Desktop Chrome / Edge / Firefox (`1280x800`):** Storefront, builder, and `apps/admin` MFA console.

---

## 5. Pre-Release Regression Checklist
- [ ] `npm run typecheck` passes (`5/5` workspaces)
- [ ] `npm run lint` passes (`0` warnings/errors)
- [ ] `npm test` passes (all unit + AI safety + payment + privacy tests)
- [ ] `npm run check:migrations` passes
- [ ] `npm run build` succeeds for `@webzy/web` and `@webzy/admin`
- [ ] `npm run test:e2e` passes (including 2-account staging check once staging creds are configured)
- [ ] `node infra/supabase/verify-rls-outside-in.mjs` passes with `0` unauthorized reads/writes on staging

---

## 6. Bug Report Template
```markdown
**Severity:** Critical / High / Medium / Low
**Route / API:** e.g. `/checkout` or `POST /api/orders`
**Device & Network:** e.g. Redmi Android Chrome 360px, Jio 4G
**Steps to Reproduce:**
1. ...
2. ...
**Expected:** ...
**Actual:** ...
**Console / Sentry Event ID / Screenshot:** ...
```
