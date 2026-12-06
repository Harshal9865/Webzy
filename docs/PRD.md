# Webzy Product Requirements Document (`docs/PRD.md`)

> Playbook Phase 1 deliverable — grounded in [PROJECT_BRIEF.md](file:///c:/Users/Harshal/Desktop/Webzy/docs/PROJECT_BRIEF.md) and actual Webzy capabilities on `ai/orchestrator/prod-readiness`.

## 1. Personas

### Persona 1: Ananya (Primary Wedge — Wedding Planner / Bride's Sister)
- **Profile:** 26, Jaipur/Pune, works full-time, coordinating her sibling's wedding guest list of 250 families on WhatsApp.
- **Device & network:** Mid-range Android (`390px`), Jio 4G, mostly uses Chrome and WhatsApp in-app browser.
- **Goals:** Send a royal, respectful Hindi/English digital wedding invite with ceremony schedule, Google Maps venue pins, family RSVP tracking, and personalized `?to=Sharma Family` links—in 10 minutes without chasing a freelancer.
- **Frustrations:** Static PDF cards look dull; Canva takes hours on a phone; freelancers charge `₹1,500+` and take 3 days to fix a typo in a relative's name.

### Persona 2: Rohan (Secondary Wedge — College Student / Impulse Sender)
- **Profile:** 20, engineering student in a Tier-2 Indian city, wants to surprise his best friend or partner at midnight (`12:00 AM IST`).
- **Device & network:** Budget Android (`360px`), intermittent hostel Wi-Fi / throttled 4G.
- **Goals:** Pick a theme, upload 2–3 photos, get a cute Hinglish message drafted quickly, lock it with a 4-digit PIN or schedule midnight reveal, pay `₹49` via UPI, and send the link on WhatsApp.
- **Frustrations:** Long signup forms before seeing a preview; slow pages that hang on 4G; ugly watermarks; forgetting what to write.

### Persona 3: Harshal (Solo Founder / Admin Operator)
- **Profile:** Solo student founder operating from desktop + mobile.
- **Goals:** Keep checkout settlement 100% reliable, handle abuse/takedown notices within 24 hours, issue idempotent refunds when needed, monitor errors/backups in 15 minutes/week, and keep hosting costs predictable.

---

## 2. Feature Scope (Must / Should / Later)

### MUST (Core Launch Scope — 5 Features)
1. **Interactive Theme Discovery & Live Demos (`/`, `/themes`, `/weddings`):** Solves buyer skepticism ("what will my recipient actually see?") with instant interactive demos across 17 bundled local-asset themes (zero broken external image CDNs).
2. **No-Login Draft Builder + Watermarked Preview (`/create/[themeId]`, `/weddings/[templateId]/customize`, `/preview/[token]`):** Solves signup abandonment by letting users customize photos, text, Hinglish/Hindi AI drafts, and see the live preview before signing in.
3. **Server-Priced Checkout & Instant Publishing (`/checkout`, `/mock-pay/[orderId]`, `/success/[orderId]`):** Solves payment tampering and lost-order anxiety via server-computed paise totals, idempotent orders, signed webhooks, and automated publishing to `/s/[slug]` or `/i/[slug]`.
4. **Recipient Experience (`/s/[slug]`, `/i/[slug]`):** Solves "generic link" feel with PIN lock, IST scheduled reveal countdown, personalized `?to=` banner, one-time thank-you reply, wedding RSVP, and guest abuse reporting.
5. **Owner Control, Privacy & Admin Ops (`/account`, `/edit/[siteId]`, `/profile`, `apps/admin`):** Solves post-purchase typo fear (48h free edit window), DPDP trust (data export, photo purge, full account deletion with 30-day restore grace), and founder moderation/refunds behind AAL2 2FA.

### SHOULD (Post-First-20-Orders Improvements)
- Default `30–60 day` validity bundled into `₹499` Wedding Suites (currently `7d` default in [pricing.ts](file:///c:/Users/Harshal/Desktop/Webzy/packages/core/src/pricing.ts#L162) — flagged in Phase 0).
- Self-serve WhatsApp OG preview tester inside `/success/[orderId]`.
- Standalone payment gateway reconciliation script comparing Razorpay settled ledger vs. `orders`/`payments`.

### LATER (Explicitly Deferred Until `>= 50` Paid Orders)
- Active marketing push for Small Business Cards (`₹99`) and Custom Studio (`₹1,499+`) coaching/clinic builds.
- Automated server-side MP4 WhatsApp Status video renderer.
- Multi-currency / NRI international Stripe checkout.
- Affiliate / wedding-planner reseller dashboard.

---

## 3. User Stories & Testable Acceptance Criteria

### Story 1: Anonymous Builder to Watermarked Preview
- *As a* first-time visitor, *I want* to customize a theme and view a live preview without creating an account first, *so that* I feel confident before paying.
- **Given** I open `/create/birthday-confetti-01` on a `360px` mobile screen, **When** I enter a recipient name, message, and optional photo and click Preview, **Then** a draft is created via `POST /api/drafts` (storing a SHA-256 hashed token), and `/preview/[token]` renders my exact content with a preview watermark in under 5 seconds on 4G.

### Story 2: AI Greeting Draft with Abuse Bounds
- *As a* sender stuck on what to write, *I want* a one-tap Hinglish/Hindi/English message suggestion, *so that* I finish my card in under 3 minutes.
- **Given** I have an active draft token, **When** I tap "Draft with AI", **Then** `POST /api/ai/draft` returns a safe, occasion-matched message with `aiAssisted: true`, decrements my 5-per-draft credit counter, and falls back to a curated template if Gemini times out or is unavailable.
- **Given** I send a 6th request on the same draft, **When** I call `POST /api/ai/draft`, **Then** the server responds `429` without calling Gemini.

### Story 3: Tamper-Proof Checkout & Instant Share Link (Mock / Sandbox)
- *As a* signed-in buyer, *I want* to select add-ons and pay once to receive my live WhatsApp link immediately, *so that* I can share it right away.
- **Given** I am on `/checkout` and tamper with the price in browser DevTools, **When** `POST /api/orders` runs, **Then** the server recomputes the exact price in integer paise from `packages/core/src/pricing.ts` and ignores any client-sent amount.
- **Given** payment settles (via verify or signed webhook, even if the browser closes mid-flow), **When** `settle_order_payment_tx` completes, **Then** the order becomes `paid`, an invoice number is issued, `/s/[slug]` goes live, and a duplicate webhook does not create a second site or double-settle.

### Story 4: PIN-Locked & Scheduled Receiver Reveal
- *As a* recipient opening a PIN-locked or scheduled link on WhatsApp, *I want* a smooth unlock or countdown experience, *so that* the surprise stays intact.
- **Given** a site has a 4-digit PIN, **When** I visit `/s/[slug]`, **Then** no private photos or message text leak in the HTML/API response before `POST /api/sites/[slug]/unlock` verifies the PIN and sets an HMAC-signed `HttpOnly` cookie.
- **Given** 5+ wrong PIN attempts, **When** I retry, **Then** `site_pin_attempts` throttles/locks further guesses.

### Story 5: DPDP Self-Service Export & Account Erasure
- *As a* buyer, *I want* to download my personal data or delete my account myself, *so that* I stay in control of my photos and details.
- **Given** I am signed in on `/profile`, **When** I trigger export (`GET /api/privacy/export`), **Then** I download a JSON archive of my profile, drafts, sites, and orders (and never another user's rows).
- **Given** I confirm deletion (`POST /api/privacy/delete-account`), **When** it completes, **Then** my PII, drafts, and uploaded media are wiped while financial order rows are anonymized (`Deleted User` / redacted hash) to preserve GST/dispute accounting (`DEC-008`).

---

## 4. Non-Functional Requirements
- **Performance:** Mobile Lighthouse Performance `>= 90` on public storefront pages; zero horizontal overflow at `360px` and `390px`; all theme assets bundled locally (zero external Unsplash URLs).
- **Security:** Strict CSP (no `'unsafe-eval'` in prod, zero `dangerouslySetInnerHTML`), `X-Content-Type-Options: nosniff`, HSTS, server-only service-role key, RLS on all Supabase tables, HMAC webhook verification, EXIF stripping + 12 MB fair-use upload cap, AAL2 MFA on `apps/admin`.
- **Accessibility:** WCAG AA contrast, visible keyboard focus, semantic headings, `prefers-reduced-motion` respected, `>= 44px` primary mobile tap targets.
- **Privacy & Indexing:** Every user-created page (`/create/*`, `/preview/*`, `/checkout`, `/s/*`, `/i/*`, `/account`, `/profile`, `apps/admin`) sends `noindex` headers/meta.
- **Supported Targets:** Chrome Android (latest 2 versions), iOS Safari (latest 2 versions), WhatsApp in-app WebView (Android/iOS), Desktop Chrome/Edge/Firefox.

---

## 5. Metrics & Required Analytics Events
- **North-Star Metric:** **Weekly Shared Live Links Opened by Receivers** (proves both successful purchase/publish AND real WhatsApp viral distribution).
- **Activation Metric:** `%` of `/create/*` or `/weddings/*/customize` visitors who reach `/preview/[token]` within 5 minutes.
- **Conversion Metric:** `%` of preview viewers who complete checkout.
- **Retention / Viral Metric:** `%` of receiver opens (`/s/[slug]` or `/i/[slug]`) that click through to Webzy storefront (`"Create your own"`).
- **Core Events (PII-free):** `storefront_view`, `theme_demo_open`, `builder_start`, `ai_draft_used`, `photo_uploaded`, `preview_viewed`, `checkout_started`, `auth_completed`, `order_created`, `payment_settled`, `link_copied_or_shared`, `receiver_opened`, `rsvp_submitted`.

---

## 6. Edge Cases Per Core Feature
- **Builder & Uploads:** Refresh mid-wizard (must reload from draft token cookie), offline/4G drop on upload, >12 MB cumulative photos, corrupted image / fake MIME type, emojis & Devanagari/Gujarati scripts, 300+ char paste, two tabs editing same draft.
- **Checkout & Settlement:** Double-click Pay button (idempotent `ord:<draftId>:<pricingHash>`), closing browser right after UPI payment (webhook + watchdog recovery), expired session at checkout, duplicate or out-of-order webhooks.
- **Receiver Page:** Expired site (>validity days), soft-deleted site (within 30d grace), moderated/taken-down site, wrong PIN brute force, future `reveal_at` timestamp across IST vs. UTC device clocks, malicious script injection in `?to=` query parameter.
- **Auth & Isolation:** User A attempting to read/edit/delete User B's `draft`, `order`, `site`, or `asset`; normal user attempting to access `apps/admin` APIs; admin with `aal1` (no TOTP) attempting refund/export.

---

## 7. Out-of-Scope Guardrail (Anti-Scope-Creep)
No custom WYSIWYG canvas editor, no user-uploaded custom audio files (copyright risk), no social comment feeds, no subscription billing, no native iOS/Android app, and no live Razorpay activation until all staging gates and CA/lawyer reviews pass.

---

## 8. Open Decisions (With Defaults Locked)
1. **Wedding default validity:** Keep code intact for now (`DEFAULT_VALIDITY_DAYS=7` in `.env.example`), schedule upgrade of Wedding tier default validity to `30–60 days` before live paid wedding launch (`DEC-012`).
2. **`+₹19` Status Video add-on:** Audit whether current themes export real video cleanly on Android; if not, hide `video` add-on on storefront before enabling live Razorpay (`DEC-012`).
3. **Vercel commercial hosting:** Plan switch to Vercel Pro or Cloudflare Workers/Pages before accepting live commercial payments.
