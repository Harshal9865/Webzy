# Webzy Plain-Language Founder Manual (`docs/FOUNDER_MANUAL.md`)

A plain-English guide so you can explain, operate, debug, and hand off the three most critical parts of Webzy—**Authentication**, **Payments**, and **Database**—without needing a software engineering background.

> **Important Note:** Tax, GST, and privacy compliance descriptions in this document are operational summaries (`DRAFT — VERIFY WITH LAWYER / CA`).

---

## 1. How Authentication Works (Logins & Admin Security)

**In plain words:** Webzy never touches or stores user passwords on its own server. **Supabase Auth** holds user credentials and hands the browser an encrypted, tamper-proof login cookie.

```
Customer taps "Continue with Google" or enters Email/Password or Magic Link
        │
        ▼
Supabase Auth verifies identity ──► Issues HttpOnly / Secure cookie
        │
        ▼
Browser lands on /auth/callback ──► Claims any saved anonymous draft (claim_anonymous_draft)
        │
        ▼
Every private API reads session on the SERVER via getAuthSessionState()
(we NEVER trust userId sent from the browser)
```

- **Why Google OAuth + Email/Password + Magic Link?** Mobile buyers drop off when forced to wait for OTP emails; Google Sign-In (`GoogleOAuthButton.tsx`) finishes in one tap, while Magic Links and Email/Password remain reliable backups.
- **Why you have two separate sites (`webzy.in` & `admin.webzy.in`):** Customer sign-in lives on `apps/web`. Founder ops (`apps/admin`) additionally checks **two things** (`requireVerifiedAdmin`):
  1. Your account row in `profiles` has `role = 'admin'`.
  2. Your login reached **AAL2** (meaning you verified a rotating 6-digit authenticator app code on `/mfa`). Even if someone steals your email password, they still cannot issue refunds or export customer data without your phone's 2FA app.

---

## 2. How Payments Work (Pricing, Webhooks & Disputes)

**In plain words:** The browser only tells the server **what theme + add-ons** the user picked. The server looks up the official rupee prices in `packages/core/src/pricing.ts` and creates the Razorpay order.

```
1. Buyer clicks Pay on /checkout
       │
       ▼
2. POST /api/orders checks theme + addons in code ──► Calculates exact paise + GST split
       │                                              Creates row in `orders` (idempotent per draft)
       ▼
3. Razorpay Modal opens in browser (keyId + razorpay order_id)
       │
       ├──► Fast Path: Modal handler calls POST /api/payments/verify (checks HMAC signature)
       │
       └──► Backup Path (slow 4G / closed tab): Razorpay sends POST /api/payments/webhook
                   │
                   ▼
           Server checks X-Razorpay-Signature against RAZORPAY_WEBHOOK_SECRET
                   │
                   ▼
           Calls Postgres RPC settle_order_payment_tx(...)
           ──► Marks order `paid`, generates invoice no, publishes live `/s/<slug>` link!
```

- **What if the buyer closes the tab right after UPI succeeds?** Razorpay still calls `/api/payments/webhook`, AND our watchdog cron (`/api/cron/watchdog`) checks pending Razorpay orders periodically so no paid customer ever gets stuck without their link.
- **Why double-clicks never double-charge or double-refund:** Orders use `idempotency_key` (`ord:<draftId>:<pricingHash>`), and refunds use `refund:order:<orderId>:full`. Both payments and refunds check database constraints before touching money.
- **Dispute & Chargeback Trail:** For every rupee paid, Webzy keeps: `orders` (who, when, amount in paise, tax breakdown JSON, Razorpay `provider_order_id`, invoice number), `payments` (Razorpay `provider_payment_id` + `event_id` + raw webhook event), `invoices` (sequential receipt), and `refunds` (refund ID + admin reason).
- **If someone deletes their account under DPDP:** `POST /api/privacy/delete-account` wipes their name, email, phone, drafts, and photos, **but** replaces `orders.buyer_name` with `'Deleted User'` and `buyer_email` with an anonymous hash (`deleted+<hash>@redacted.invalid`) so your GST ledger and Razorpay dispute totals remain intact (`DEC-008`).

---

## 3. How the Database & Storage Work

**In plain words:** Webzy uses **PostgreSQL** (inside Supabase) for structured rows and a **private Supabase Storage bucket (`webzy-media`)** for photos.

- **Key Tables (`infra/supabase/0001..0016`):**
  - `profiles`: Users, roles (`user` / `admin`), ban status.
  - `drafts`: Unpaid / in-progress greetings and wedding cards (identified cleanly by SHA-256 hash of `draft_token`).
  - `orders`, `payments`, `invoices`, `refunds`: Financial and dispute source of truth.
  - `sites`: Published `/s/<slug>` and `/i/<slug>` micro-websites, `pin_hash`, `reveal_at`, `expires_at`, `deleted_at` (30-day restore grace).
  - `assets`: Every uploaded photo (`size_bytes` enforced up to `12 MB` fair-use per site), EXIF GPS metadata already stripped before saving.
  - `rate_limits`, `moderation_reports`, `audit_logs`, `consent_records`: Anti-spam, safety takedowns, immutable admin actions, and DPDP consent timestamps.
- **Why photos aren't public URLs:** Photos live inside a private bucket (`webzy-media`) and open via temporary 15-minute signed URLs so scraped URLs stop working after expiry.
- **Nightly Backups (`.github/workflows/db-backup.yml`):** Automatically runs `pg_dump` every night (`07:30 AM IST`) and uploads encrypted-at-rest dumps to Cloudflare R2 daily (with a weekly archive every Sunday).
- **Additive-Only Rule (`npm run check:migrations`):** Every schema change gets a new numbered `.sql` file (`0001`..`0016`). Existing customer tables or columns are never dropped casually.
