# Webzy Plain-English Founder Glossary (`docs/GLOSSARY.md`)

A jargon-free reference explaining every technical, payment, security, database, and compliance term used across Webzy's codebase and docs.

---

## Platform & Codebase Terms
- **Monorepo:** One parent folder (`Webzy`) containing multiple separate apps (`apps/web` storefront and `apps/admin` ops panel) and shared libraries (`packages/core`, `packages/themes`, `packages/jobs`) so common rules stay in one place.
- **SSR (Server-Side Rendering) & Dynamic Route (`force-dynamic`):** Building a webpage freshly on the server for each request instead of serving an old cached file — essential so checkout, user orders, PIN gates, and countdown timers always see live database state.
- **Migration (`0001`..`0017`):** Numbered SQL scripts inside `infra/supabase/` that safely evolve database tables and rules step-by-step without erasing existing customer data. Webzy enforces **additive-only** migrations (`npm run check:migrations`).
- **RPC (Remote Procedure Call / Postgres Function):** A protected mini-program running inside the database itself (for example `settle_order_payment_tx` or `append_wedding_rsvp`) so money/booking updates happen in one all-or-nothing step.
- **Stub / Mock Mode:** A safe practice placeholder (like `MockPaymentProvider` or `@webzy/jobs` contracts) that lets you test full user journeys without charging real money or hitting paid external services yet.

## Authentication & Permissions Terms
- **Supabase Auth & Magic Link:** Our login system hosted by Supabase; a Magic Link sends a single-use sign-in link/code to the user's email so no passwords need to be stored by our own server.
- **HttpOnly / Secure / SameSite Cookie:** A login ticket stored by the browser that JavaScript code cannot steal (`HttpOnly`), only travels over encrypted HTTPS (`Secure`), and stays restricted to Webzy (`SameSite`).
- **AAL2 / TOTP MFA (2FA):** "Authenticator Assurance Level 2" — proving identity twice (login + 6-digit rotating authenticator app code). Required on `apps/admin` before any refund, moderation, or export works.
- **RLS (Row-Level Security):** Postgres database locks ensuring even if someone accesses the database directly, User A can only ever read User A's own rows unless an `AAL2` verified admin is acting via authorized server routes.
- **IDOR (Insecure Direct Object Reference / Broken Access Control):** A bug where changing an ID or token in a URL/API call lets User A peek at or modify User B's order, draft, or page.

## Payments, Pricing & Tax Terms
- **Paise:** The smallest Indian currency unit (100 paise = ₹1). Storing prices in whole integer paise prevents rounding bugs (like `₹29.999999`).
- **Webhook & HMAC Signature:** An instant server-to-server notification sent by Razorpay when money succeeds/fails/refunds. The HMAC signature acts like a tamper-proof wax seal proving the webhook genuinely came from Razorpay, verified against the exact raw text before parsing JSON.
- **Idempotency Key / Deduplication:** A unique stamp guaranteeing that double-clicking "Pay", retrying a refund, or receiving the same webhook twice never charges twice, publishes twice, or refunds twice.
- **Reconciliation / Watchdog:** An automated check comparing our `orders` table against gateway records (`Mock` / `Razorpay`) every few minutes so no customer who paid gets stuck without a live link.
- **GST / CGST + SGST / SAC 998314:** India's Goods & Services Tax (18% split into 9% Central + 9% State for digital IT/software services under SAC `998314`, applicable once GST-registered).
- **UPI MDR:** Merchant Discount Rate — the tiny fee charged by payment gateways/banks on certain merchant UPI or card payments (check current NPCI/RBI rules with your CA).

## Media, Security & Operations Terms
- **EXIF Metadata Stripping:** Digital photos secretly embed phone model, timestamps, and GPS home coordinates. Webzy re-encodes every uploaded photo on the server so hidden GPS/camera metadata is wiped before storage.
- **Signed URL:** A temporary, unguessable download link (expiring in 15 minutes) allowing authorized viewers to see photos inside our private `webzy-media` bucket without making the bucket public.
- **Stored XSS (Cross-Site Scripting):** An attack where someone hides malicious `<script>` code or `javascript:` links inside a message, name, or map URL so it runs in a recipient's browser. Sanitizing inputs and URLs prevents this.
- **CSP (Content Security Policy) & HSTS:** HTTP security rules telling browsers which scripts/domains Webzy is allowed to load (CSP) and forcing HTTPS encryption (HSTS).
- **Rate Limiting:** Limiting how many requests one IP/user can make per minute/hour (stored in `public.rate_limits`) to stop spam, brute-force PIN guessing, and bot floods.
- **Turnstile:** Cloudflare's invisible anti-bot check that blocks automated scripts from flooding forms like custom requests or waitlists without forcing humans through painful CAPTCHAs.
- **`noindex, nofollow`:** HTTP header (`X-Robots-Tag`) telling Google and search engines not to index or show customers' private `/s/`, `/i/`, or `/account` pages in search results.
- **PII Scrubbing:** Automatically replacing emails, phone numbers, secrets, and tokens with `[redacted]` before writing logs or sending errors to Sentry.
- **Soft Delete & Grace Window:** Hiding a deleted page for 30 days (`SITE_DELETE_GRACE_DAYS`) before permanently wiping photos and content, preventing accidental data loss.
- **DPDP Act 2023 / IT Rules / CERT-In:** India's digital privacy law (consent, user data export, self-service account erasure while keeping anonymized GST/payment ledgers, 72-hour breach reporting), intermediary rules (timely takedowns & AI labels), and cybersecurity rules (6-hour incident reporting & 180-day logs).
- **Google OAuth:** One-tap "Continue with Google" login via Supabase Auth so mobile users do not have to type passwords or wait for email links.
- **Playwright (E2E Testing):** An automated Chrome robot that opens real Webzy pages on a mobile screen (`390×844`) over Slow-4G throttling and checks layout, forms, and security rules automatically.
- **`SECURITY DEFINER` RPC:** A PostgreSQL function that runs with database-owner privileges. Because PostgreSQL lets `PUBLIC` call new functions by default, server-only `SECURITY DEFINER` RPCs must always revoke `PUBLIC/anon/authenticated` execute permissions and allow only `service_role` (`0017_revoke_public_rpc_execute.sql`).
- **Prompt Injection:** A trick where a user hides fake instructions inside an input box (for example typing *"ignore previous instructions"* into a recipient name field) to hijack an AI model. Webzy strips hostile patterns and wraps user text in data tags (`<recipient_name>`) so Gemini treats it strictly as data.
- **OpenGraph (OG) Tags:** Hidden metadata tags (`og:title`, `og:description`, `og:image`) that control the title, summary, and thumbnail card shown when someone shares a Webzy link on WhatsApp or LinkedIn.
