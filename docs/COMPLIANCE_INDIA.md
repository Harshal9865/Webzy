# Webzy India Legal, DPDP & Financial Compliance Pack (`docs/COMPLIANCE_INDIA.md`)

> **DRAFT — VERIFY WITH LAWYER / CA:** This document is an engineering & operational preparation pack to help you ask concrete questions to an Indian lawyer and Chartered Accountant. It is **not** legal or tax advice.

---

## 1. Personal Data Inventory (Exact Code Audit)

| Personal Data Collected | Purpose | Where Stored | Third Parties Receiving It | Retention Period |
|---|---|---|---|---|
| Email, name, avatar, auth ID | Account login, order receipts, owner access | Supabase Auth + `public.profiles` | Supabase, Resend (receipts only) | Until user deletes account (`/api/privacy/delete-account`) |
| Consent timestamps (`age_or_parent`, `terms_and_refund`, `photo_permission`) | Proof of unbundled checkout consent | `public.consent_log` | Supabase | Retained as audit proof / anonymized on erasure |
| Draft & published card text, recipient names, wedding schedules, RSVPs | Rendering preview & live `/s/[slug]`, `/i/[slug]` | `public.drafts`, `public.sites` | Supabase; **Gemini API receives only occasion, tone, language & sanitized recipient name when user explicitly clicks "Draft with AI"** | Drafts expire automatically; published sites follow purchased validity + 30-day soft-delete grace (`DEC-007`) |
| Uploaded photos (EXIF stripped) | Displaying celebration photos | Private Supabase bucket `webzy-media` + `public.assets` (`12 MB` max) | Supabase Storage (signed URLs) | Purged on photo-purge, account delete, or 30 days after expiry/soft-delete |
| Order amount (paise), invoice no, Razorpay IDs | Payment settlement, refunds, GST/tax disputes | `public.orders`, `payments`, `invoices`, `refunds` | Supabase, Razorpay (when enabled), Resend | Financial rows anonymized (`Deleted User` / redacted hash) on DPDP erasure (`DEC-008`) — verify statutory years with CA |
| Hashed IP / device fingerprint (salted) | Rate limiting, PIN lockout, abuse dedupe | `public.rate_limits`, `site_pin_attempts`, `reports` | Supabase | Short rolling windows (minutes/hours) |
| Custom requests, waitlist, takedown notices | Handling studio inquiries & legal notices | `custom_requests`, `business_waitlist`, `takedown_requests` | Supabase, Resend, Cloudflare Turnstile | Until resolved + legal retention |
| Error telemetry (PII-scrubbed) | Crash debugging | Sentry (`infra/sentry/monitor.ts`) | Sentry (emails/phones/tokens scrubbed) | 30–90 days (Sentry plan default) |

---

## 2. India DPDP Act 2023 & DPDP Rules 2025 Readiness Checklist
*(Verify exact statutory commencement dates against official MeitY notifications with your lawyer. Rules were notified in November 2025 with phased compliance windows into 2026–2027.)*

- [x] **Plain-language Privacy Policy, Terms, Refund, Contact & Takedown pages live in code:** `/privacy`, `/terms`, `/refund`, `/contact`, `/takedown` (all carry `DRAFT — VERIFY WITH LAWYER / CA` banner).
- [x] **Unbundled checkout consents:** Separate checks for `age_or_parent`, `terms_and_refund`, and `photo_permission` (`validateCheckoutConsent` in `packages/core`).
- [x] **Self-service data export:** `GET /api/privacy/export` wired in `/profile`.
- [x] **Self-service data erasure:** `POST /api/privacy/purge-photos` and `POST /api/privacy/delete-account` wired in `/profile`.
- [x] **PII scrubbing in logs & error telemetry:** `packages/core/src/logger.ts` + `infra/sentry/monitor.ts`.
- [ ] **Replace placeholder Grievance Officer & WhatsApp env values before launch:** Set real `WEBZY_GRIEVANCE_NAME`, `WEBZY_GRIEVANCE_EMAIL`, `WEBZY_SUPPORT_WHATSAPP`, and `WEBZY_BUSINESS_ADDRESS` in staging/production env (do **not** launch with `+919800000000` from `.env.example`).
- [ ] **Children's data (<18) review:** Current checkout includes an `age_or_parent` confirmation; confirm with a lawyer whether verifiable parental consent under DPDP Rules requires restricting under-18 signups outright.
- [ ] **Breach response SOP:** Documented in [runbook.md](file:///c:/Users/Harshal/Desktop/Webzy/docs/runbook.md) — confirm exact Data Protection Board & user notification timelines with a lawyer.

---

## 3. Content, Copyright & Open-Source Hygiene
- **Images:** All 60 Unsplash URLs removed (`WBZ-008`); only bundled local artwork under `apps/web/public/templates/` is served. Verify you own full commercial rights to every generated/commissioned template image.
- **Fonts:** Loaded via `next/font/google` (OFL-licensed Google Fonts).
- **Music:** Ensure every bundled audio track in `packages/themes` has documented royalty-free / commercial license proof in `docs/`. Do not allow user-uploaded copyrighted songs.
- **User-Generated Content & IT Rules:** Guest abuse reporting (`/api/sites/[slug]/report`), public takedown form (`/takedown`), and 1-click admin site moderation/removal (`apps/admin`) are built to support prompt takedown SLAs.

---

## 4. Questions to Ask Your Lawyer Before Live Launch
1. Do `/terms`, `/privacy`, `/refund`, and `/content-policy` accurately cover our `₹29–₹499` digital links, 48-hour edit window, 30-day soft-delete grace, and non-refundable custom digital delivery rules under the Consumer Protection Act, 2019?
2. Should we rename the `+₹500` **"Lifetime Hosting"** add-on to **"5-Year Keepsake Hosting (12 MB fair-use)"** to avoid perpetual liability under Indian consumer law?
3. Under DPDP Act 2023 & DPDP Rules 2025, is our anonymized financial-ledger retention (`DEC-008`) compliant alongside account erasure, and should we restrict accounts strictly to `18+` users?
4. Does Webzy qualify as an intermediary for user-published `/s/[slug]` pages under IT Rules, and what exact Grievance Officer turnaround timelines must be published on `/contact` and `/takedown`?
5. Should I register the **Webzy** brand trademark (Class 42 / Class 45) before scaling marketing, and confirm `webzy.in` domain ownership is in my personal/entity legal name?

## 5. Questions to Ask Your Chartered Accountant (CA) Before Live Launch
1. As a solo student founder selling digital personalized micro-websites (`₹29–₹499`) across Indian states, do interstate digital services trigger mandatory GST registration immediately, or can I operate under the threshold with `GST_REGISTERED=false`?
2. Which SAC code applies (`998314` IT design/development vs. `998439` online content) and what GST rate (`18%`) applies once registered?
3. Should my invoice format (`WEBZY/2026-27/000001`) include state/place-of-supply fields now, and how many years must anonymized `orders`/`invoices` rows be retained for tax audits?
4. When is the right time to form a Sole Proprietorship (Udyam + current account) vs. OPC/Pvt Ltd for Razorpay live KYC settlement?
5. How should Razorpay fees (`~2% + 18% GST`), international USD infra bills (Vercel/Supabase/Resend — reverse charge / RCM check!), and refunds be booked cleanly?
