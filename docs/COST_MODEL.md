# Webzy Monthly Cost Model & Scaling Triggers (`docs/COST_MODEL.md`)

> Playbook Phase 4 & Section I deliverable (`DRAFT — VERIFY CURRENT VENDOR PRICING & CA TAX RULES BEFORE LIVE LAUNCH`).  
> Exchange rate assumption: `1 USD ≈ ₹85`.

## 1. Monthly Infrastructure Cost at 100 / 1,000 / 10,000 Active Monthly Users

Assumptions:
- `10%` of active monthly visitors create a draft (`~2 MB` average compressed photos/draft).
- `5%` of active monthly visitors complete a paid order (`~70%` Celebrations `₹49–₹99`, `~30%` Weddings `₹499`, blended AOV `~₹190`).
- Receiver views: average `35` views per published site (weighted by wedding invites opened by 150–300 guests).

| Service | 100 Users / mo (Validation / Mock) | 1,000 Users / mo (Early Paid) | 10,000 Users / mo (Growth) | Free-Tier Limit & Upgrade Trigger |
|---|---:|---:|---:|---|
| **Domain (`webzy.in`)** | `₹85` | `₹85` | `₹85` | Annual renewal (~₹1,000/yr) |
| **Hosting (Vercel)** | `₹0` *(Hobby: non-commercial testing only)* | `₹1,700` *(Vercel Pro `$20/mo` for commercial SaaS)* | `₹1,700 – ₹3,400` | **Upgrade BEFORE taking first live ₹1** (Vercel Hobby prohibits commercial use; or migrate to Cloudflare Workers/Pages) |
| **Database & Storage (Supabase)** | `₹0` *(Free tier)* | `₹2,125` *(Supabase Pro `$25/mo`)* | `₹2,500 – ₹4,500` *(Pro + storage/egress overage)* | Free caps: `500 MB` DB, `1 GB` storage, `5 GB` egress, 7-day inactivity pause. **Alert at 70% (`350 MB` DB / `700 MB` storage / `3.5 GB` egress)** |
| **Email (Resend)** | `₹0` | `₹0` (`~150` emails/mo) | `₹1,700` *(Pro `$20/mo`, `50k` emails)* | Free cap: `3,000/mo` (`100/day`). **Alert at 70% (`70/day`)** |
| **AI Drafts (Gemini Flash)** | `₹0` *(Free tier / fallback)* | `< ₹50` | `₹150 – ₹400` | Protected by `5/draft` cap, `10/hr/user` cap, `160` max output tokens, and global daily circuit breaker |
| **Backups (Cloudflare R2)** | `₹0` | `₹0` | `₹0 – ₹100` | Free cap: `10 GB` storage, zero egress fee |
| **Error Tracking (Sentry)** | `₹0` | `₹0` | `₹0 – ₹2,200` | Free cap: `5,000` errors/mo. **Alert at 70% (`3,500/mo`)** |
| **Payment Gateway Fees (~2.36%)** | `₹0` *(mock mode)* | `~₹225` *(on ~₹9,500 GMV)* | `~₹2,240` *(on ~₹95,000 GMV)* | Variable per settled transaction (~2% + 18% GST on fee) |
| **Estimated Monthly Total** | **`~₹85 / mo`** | **`~₹4,185 / mo`** | **`~₹8,475 – ₹13,525 / mo`** | |
| **Estimated Monthly Gross Revenue** | `₹0` *(mock)* | `~₹9,500` *(50 orders)* | `~₹95,000` *(500 orders)* | **Positive net margin once `>= 10` wedding orders or `>= 90` celebration orders/mo** |

---

## 2. First Paid-Upgrade Triggers (Avoid Surprise Bills)
1. **Trigger 1 — Commercial Launch Gate:** Before switching `PAYMENT_PROVIDER=razorpay` with `rzp_live_*`, move off Vercel Hobby (to Vercel Pro or Cloudflare) and Supabase Free (to Supabase Pro, eliminating 7-day auto-pause and unlocking PITR/higher egress).
2. **Trigger 2 — Storage & Egress Guard (`70%` / `90%` alerts):**
   - `12 MB` fair-use storage cap per draft (`LIFETIME_FAIR_USE_STORAGE_BYTES`, `DEC-011`) prevents a single wedding gallery from burning storage.
   - If viral wedding links spike Supabase signed-URL egress above `150 GB/mo`, move published optimized WebP assets behind Cloudflare R2 + CDN caching (zero egress fees).
3. **Trigger 3 — AI Quota Circuit Breaker:** Global daily AI draft limit (`AI_DRAFT_DAILY_GLOBAL_LIMIT`, default `500/day`) automatically falls back to curated templates (`₹0` cost) if a botnet rotates IPs.
4. **Trigger 4 — GST Threshold Watch (`DRAFT — VERIFY WITH CA`):** Track cumulative financial-year turnover in `apps/admin`. Consult your CA well before crossing statutory Indian GST registration thresholds or if interstate digital-service rules require earlier registration.
