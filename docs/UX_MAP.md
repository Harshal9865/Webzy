# Webzy Mind Map, User Flows & Sitemap (`docs/UX_MAP.md`)

> Playbook Phase 2 deliverable — audited directly against `apps/web/src/app` and `apps/admin/src/app`.

## 1. System Mind Map

```text
Webzy ("Apni feeling ka link")
├── User Types
│   ├── Anonymous Visitor (browsing themes, demos, drafting without login)
│   ├── Authenticated Buyer / Sender (checkout, edit 48h, hide/delete/restore, DPDP export/erasure)
│   ├── Receiver / Guest (opens /s/[slug] or /i/[slug], unlocks PIN, sends reply or wedding RSVP, reports abuse)
│   └── Founder Admin (separate apps/admin, role='admin' + AAL2 TOTP MFA)
├── Core Goals
│   ├── Sender: create & share an emotional link on WhatsApp in < 3 min
│   ├── Receiver: open a fast, trustworthy interactive surprise on mobile 4G
│   └── Founder: zero lost paid orders, 24h takedown compliance, bounded storage/AI cost
├── Features
│   ├── Storefront & Live Demos (17 local-asset themes: 11 celebrations + 6 weddings)
│   ├── 4-Step Builder + Photo Upload (EXIF strip, 12 MB cap) + AI Draft Helper (5/draft)
│   ├── Watermarked Preview (/preview/[token])
│   ├── Checkout + Add-ons (PIN, 14d/21d/Lifetime) + Mock/Razorpay Settlement
│   ├── Receiver Micro-Site (/s/[slug], /i/[slug], ?to=, PIN gate, IST countdown, RSVP, reply)
│   ├── Buyer Account (/account, /orders, /profile, /edit/[siteId], DPDP export & delete)
│   ├── Trust & Safety (/terms, /privacy, /refund, /contact, /takedown, guest report)
│   └── Founder Ops (apps/admin: orders, refunds, sites, moderation, requests, waitlist, users)
├── Data Objects (Supabase Postgres + Private Storage)
│   ├── profiles, consent_records
│   ├── themes, theme_versions
│   ├── drafts, assets (webzy-media private bucket)
│   ├── orders, payments, invoices, refunds
│   ├── sites, site_versions, site_pin_attempts
│   ├── moderation_reports, takedown_requests, custom_requests, business_waitlist
│   └── rate_limits, events, audit_logs
├── Integrations
│   ├── Supabase Auth + Postgres + Storage
│   ├── Payment Provider (Mock active / Razorpay REST + HMAC webhooks ready)
│   ├── Gemini Flash REST API (with curated non-AI fallback)
│   ├── Resend Transactional Email
│   ├── Cloudflare Turnstile (bot guard) + Cloudflare R2 (nightly DB backups)
│   └── Sentry HTTP Ingest (server + /api/client-error)
└── Risks
    ├── Link distrust on WhatsApp (mitigated by clean OG cards & webzy.in domain)
    ├── Cross-account IDOR / RLS gaps (requires outside-in staging probe)
    ├── Storage/AI cost abuse (12 MB cap + rate limits + daily AI circuit breaker)
    └── Legal/GST/DPDP drift (all legal pages labeled DRAFT — VERIFY WITH LAWYER / CA)
```

---

## 2. Feature -> Data -> Screen -> Role Cross-Check (Orphan Audit)

| Feature | Data Tables / Storage | Screens / Routes | Allowed Roles | Orphan / Gap Check |
|---|---|---|---|---|
| Theme browsing & demos | `themes` (bundled + seeded) | `/`, `/themes`, `/themes/[id]`, `/weddings`, `/weddings/[templateId]` | Public | Clean |
| Draft builder & media | `drafts`, `assets`, `webzy-media` | `/create/[themeId]`, `/weddings/[templateId]/customize` | Public (token-scoped) / Owner | Clean |
| AI draft helper | `drafts.ai_generations_used`, `rate_limits` | Inline inside builder wizard | Draft-token holder / Signed-in user | Add global daily circuit breaker (Phase 9B) |
| Preview | `drafts`, `assets` (signed URLs) | `/preview/[token]` | Draft-token holder / Owner | Clean |
| Auth (Email, Magic Link, Google) | `auth.users`, `profiles`, `drafts` (claim) | `/login`, `/auth/callback`, inline `/checkout` | Public | Google OAuth needs Supabase dashboard toggle |
| Checkout & settlement | `orders`, `payments`, `invoices`, `sites` | `/checkout`, `/mock-pay/[orderId]`, `/success/[orderId]` | Authenticated Owner | Clean (`mock` verified; `rzp_test_*` staging pending) |
| Live receiver link | `sites`, `assets`, `site_pin_attempts` | `/s/[slug]`, `/i/[slug]` | Public (PIN cookie if locked) | Clean |
| Post-publish edit (48h) & manage | `sites`, `site_versions` | `/edit/[siteId]`, `/account`, `/orders` | Authenticated Owner | Fix hardcoded `7-day` string in `pricing.ts:353` |
| DPDP export & erasure | `profiles`, `drafts`, `sites`, `orders`, `assets` | `/profile` | Authenticated Owner | Clean |
| Custom requests & waitlist | `custom_requests`, `business_waitlist` | `/studio`, `/request` | Public / Signed-in (Turnstile) | Clean |
| Trust, legal & takedowns | `takedown_requests`, `moderation_reports` | `/terms`, `/privacy`, `/refund`, `/contact`, `/content-policy`, `/shipping`, `/takedown` | Public | Replace placeholder WhatsApp/Grievance env defaults before launch |
| Founder ops & refunds | All tables + `audit_logs`, `refunds` | `apps/admin` (`/`, `/login`, `/mfa`) | `role='admin'` + `aal2` MFA | Duplicate `/admin` removed from `apps/web` (`DEC-005`) |

**Orphan check result:** Zero orphan screens or unowned data tables. One dormant add-on (`video`, `+₹19`) exists in [pricing.ts](file:///c:/Users/Harshal/Desktop/Webzy/packages/core/src/pricing.ts#L85-L94) and should stay disabled on themes until a real mobile video renderer is verified.

---

## 3. Sitemap & Route Inventory
- **Public Indexed (`apps/web`):** `/`, `/themes`, `/themes/[id]`, `/weddings`, `/weddings/[templateId]`, `/pricing`, `/how-it-works`, `/faq`, `/studio`, `/request`, `/terms`, `/privacy`, `/refund`, `/refunds`, `/contact`, `/content-policy`, `/shipping`, `/takedown`
- **Dynamic Unlisted / `noindex` (`apps/web`):** `/create/[themeId]`, `/weddings/[templateId]/customize`, `/preview/[token]`, `/checkout`, `/mock-pay/[orderId]`, `/success/[orderId]`, `/s/[slug]`, `/i/[slug]`, `/login`, `/auth/callback`, `/account`, `/orders`, `/profile`, `/edit/[siteId]`, `/not-found`, `error.tsx`
- **Protected Admin (`apps/admin`, `noindex`):** `/`, `/login`, `/auth/callback`, `/mfa`

---

## 4. Core User Flows (Happy Path + Failure Recovery)
1. **First Visit -> Core Action (<= 3 steps):** `/` -> tap theme demo (`/themes/[id]`) -> tap `"Personalize"` (`/create/[themeId]`) -> view `/preview/[token]`. *Failure path:* invalid theme ID redirects cleanly or shows 404 with link back to `/themes`.
2. **Auth & Draft Claim:** `/checkout` or `/login` -> Google OAuth / Magic Link / Email+Password -> `/auth/callback` calls `attach-draft` -> returns to exact checkout URL. *Failure path:* expired magic link shows retry prompt without wiping local draft cookie.
3. **Payment & Publish (Mock / Gateway):** `/checkout` -> `POST /api/orders` -> payment modal/sandbox -> `POST /api/payments/verify` OR async `POST /api/payments/webhook` -> `/success/[orderId]` with WhatsApp share + `?to=` generator. *Failure path:* payment failed/dismissed keeps order `pending/failed`, grants nothing, allows safe idempotent retry; tab closed mid-UPI settles via webhook + 15-min watchdog cron.
4. **Return Visit & Edit:** `/account` -> inspect live link / copy URL / edit within 48h (`/edit/[siteId]`) / hide or soft-delete (30-day restore grace). *Failure path:* after 48h edit window closes, form locks gracefully and explains window ended.
5. **Account Deletion (DPDP):** `/profile` -> download JSON export -> type confirmation phrase -> `POST /api/privacy/delete-account` -> signs out, purges PII/media, anonymizes financial order ledger.

---

## 5. Screen States Matrix (Loading / Empty / Error / Success)
| Screen Group | Loading | Empty | Error | Success |
|---|---|---|---|---|
| Storefront (`/`, `/themes`, `/weddings`) | Static SSR / fast local art | Filtered category empty -> reset filter CTA | Error boundary (`error.tsx`) with retry | Theme cards + live demo CTAs |
| Builder (`/create/*`) | Button disabled + spinner on upload/AI/save | Fresh theme defaults + photo dropzone | Inline field errors + upload size/type alert | Redirects to `/preview/[token]` |
| Checkout (`/checkout`) | Disabled Pay CTA during order creation | Missing draft -> CTA to pick a theme | Banner with retry (never exposes stack trace) | Redirects to `/success/[orderId]` |
| Receiver (`/s/[slug]`, `/i/[slug]`) | Lightweight themed entry | Expired / hidden / removed friendly card | Wrong PIN inline error + lockout timer | Full animated experience + RSVP/reply |
| Account & Profile (`/account`, `/profile`) | Skeleton/loading indicators | Zero orders/drafts -> `"Browse themes"` CTA | Auth expired -> redirect `/login?next=...` | Live links, order receipts, export download |

---

## 6. Top 10 UX Risks (India Mobile Focus)
1. Confusing homepage positioning across 4 categories (mitigate by leading with Weddings + Celebrations).
2. Large phone camera photos (`6–10 MB` HEIC/JPEG) failing upload on slow 4G -> client-side compression + clear progress indicator.
3. WhatsApp in-app browser quirks (OAuth popups, clipboard copy, audio autoplay) -> always use redirect-based OAuth, fallback copy-input box, and tap-to-enable audio.
4. Buyers surprised by 7-day expiry on weddings -> clarify validity prominently at checkout and bundle 30–60d on weddings before paid launch.
5. Missing OG preview thumbnail when sharing on WhatsApp -> fix root/page OpenGraph metadata (Phase 12).
6. Expired auth session mid-checkout losing selected add-ons -> preserve draft token cookie and `next` redirect URL.
7. Long Hindi/Devanagari names wrapping awkwardly on `360px` buttons -> enforce `min-h-[44px]` and clean wrapping.
8. Double-clicking "Pay" on laggy 4G -> disabled button state + server `idempotency_key`.
9. Receiver mistyping 4-digit PIN -> clear numeric keyboard (`inputMode="numeric"`) + attempt counter before lockout.
10. Unclear post-delete recovery -> align all UI and API error messages to the 30-day grace window (`DEC-007`).
