# Webzy Project Brief (`docs/PROJECT_BRIEF.md`)

> Source of truth for Webzy (Playbook Section 3 Part C + Phase 0 locked defaults, `DEC-012`).

- **Name:** Webzy (*"Apni feeling ka link"*)
- **One-line pitch:** Webzy helps Indian young adults and families create animated, personalized celebration and wedding invitation mini-websites in under 3 minutes without design tools, coding, or expensive freelancers.
- **Target user:**
  - *Primary wedge (High AOV):* Engaged Indian couples and families (24–40, Tier-1/2/3 cities) sending digital wedding invitations to 150–400 guests on WhatsApp.
  - *Secondary wedge (Viral impulse):* Indian college students and early-career professionals (18–28) sending birthday, anniversary, proposal, and family surprise links on WhatsApp.
  - *Device & network:* Mid/budget Android phones (`360px`–`390px` viewport), Chrome / WhatsApp in-app browser, Jio/Airtel 4G (including throttled 4G).
  - *Budget:* `₹49`–`₹99` impulse gifts; `₹499` royal wedding invitations.
- **Problem and current alternatives:**
  - Plain WhatsApp text forwards and photo collages feel forgettable.
  - Canva/CapCut templates take 30–60 minutes on a small phone screen and produce static/non-interactive files.
  - Freelancers on Instagram/Fiverr charge `₹500–₹2,500`, take days of back-and-forth, and don't offer live RSVP or per-guest `?to=` personalization.
  - Doing nothing is socially default for casual wishes.
- **Why us / why now:** UPI micro-payments make `₹49`–`₹499` instant mobile checkout effortless in India, while every shared Webzy link acts as a built-in WhatsApp referral loop when 10–300 receivers tap it.
- **MVP must-haves (5 core capabilities):**
  1. Mobile-first 4-step theme builder (`/create/[themeId]` & `/weddings/[templateId]/customize`) with Hinglish/Hindi/English copy and optional AI message drafting.
  2. Watermarked live preview (`/preview/[token]`) so buyers experience the "aha moment" before paying.
  3. Server-priced checkout (`/checkout`) with mock mode (staging/dev) and Razorpay Standard Checkout + signed HMAC webhooks (production-ready code).
  4. Instant unlisted share link (`/s/[slug]` and `/i/[slug]`) with optional 4-digit PIN lock, IST scheduled reveal, personalized `?to=` guest greeting, and wedding RSVP.
  5. Authenticated buyer dashboard (`/account`, `/orders`, `/profile`, `/edit/[siteId]`) + separate AAL2 MFA-protected Founder Admin Console (`apps/admin`).
- **Nice-to-have (DO NOT expand until 50 paid orders):**
  - Small-business WhatsApp lead cards marketing push.
  - Bespoke Custom Studio coaching/clinic web builds (`₹1,499+`).
  - Automated downloadable MP4/WhatsApp Status video rendering pipeline.
- **Out of scope:**
  - General-purpose drag-and-drop website builder (Wix/Framer competitor).
  - Multi-tenant SaaS subscriptions or user-managed custom DNS automation.
  - Public social feed or searchable directory of user celebration pages (all user pages remain `noindex` unlisted).
- **Business model:** One-time pay-per-link (`₹29–₹99` Ready-made Celebrations; `₹499` Ready-made Weddings; optional add-ons: `+₹9` PIN, `+₹9` 14d, `+₹14` 21d, `+₹500` Lifetime fair-use 12 MB cap).
- **Success metrics:**
  - *30 days post-launch:* 50+ real previews created by non-friends, 15+ real paid orders (or 10+ wedding + 20+ celebration), `>= 25%` builder-start -> preview-complete rate, `< 1%` payment/publish error rate.
  - *90 days post-launch:* 100+ paid orders/month (or `>= 10` wedding orders/month covering commercial infra break-even `~₹4,200/mo`), `>= 15%` organic traffic from shared receiver links.
- **Constraints:** Solo student founder in India; free-tier infra during validation (`~₹100/mo` domain only), scaling cleanly to paid commercial hosting once live payments begin; strict safety rule: `PAYMENT_PROVIDER=mock` until staging gates & CA/lawyer sign-off pass.
- **Region and compliance:** India; INR/UPI payments, personal photos/names/messages under India's DPDP Act 2023 & DPDP Rules 2025, IT Rules takedown obligations, GST/SAC verification (`DRAFT — VERIFY WITH LAWYER / CA`).
- **Languages:** English, Hinglish, Hindi (Devanagari), plus regional wedding labels (`gu`, `mr`, `pa`, `bn`, `ta`, `te`, `kn`).
- **Brand feel:** Warm, festive, handcrafted (never corporate or template-factory).
- **Needs blockchain or AI features?**
  - *Blockchain:* No.
  - *AI:* Yes — lightweight server-side greeting message assistant (`/api/ai/draft`) powered by Gemini Flash with curated non-AI fallback, strict per-draft/per-user/daily caps, scam filtering, and `aiAssisted: true` disclosure.

## Fixed Tech Stack
- **Frontend:** Next.js 15 (App Router) + React 19 + TypeScript 5.7 + Tailwind CSS (`apps/web`, `apps/admin`)
- **Backend & DB:** Next.js Route Handlers + Supabase PostgreSQL (RLS + SQL migrations `0001..0016`) + Private Supabase Storage (`webzy-media`)
- **Auth:** Supabase Auth (`@supabase/ssr` — Email/Password, Magic Link, Google OAuth, Admin AAL2 TOTP MFA)
- **Hosting:** Vercel (`apps/web` + `apps/admin`, `DEC-005`) + GitHub Actions CI & nightly backups to Cloudflare R2
- **Email:** Resend REST API (receipts, admin alerts, auth SMTP)
- **Payments:** Pluggable `PaymentProvider` (`mock` active for dev/staging; `RazorpayPaymentProvider` ready for staging `rzp_test_*` then live)
- **Bot & Abuse Protection:** Origin/CSRF guard, DB-backed `rate_limits`, Cloudflare Turnstile, scam/XSS content filter
- **Observability:** PII-scrubbed structured logger + Sentry HTTP ingest + `/api/client-error` + `/api/health`
