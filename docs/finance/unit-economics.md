# Webzy Unit Economics Model (A13)

> **DRAFT — VERIFY WITH CA:** Tax treatment (`GST_REGISTERED`, `SAC` classification, RCM/OIDAR/e-commerce thresholds), Razorpay MDR slabs, and multi-year deferred revenue rules (`Lifetime Hosting`) are engineering estimates based on code pricing constants (`packages/themes/src/data/launchThemes.ts` & `packages/core/src/pricing.ts`). Confirm every assumption with a qualified Chartered Accountant before GST registration or pricing lock-in.

- **Companion Spreadsheet:** [`unit-economics.csv`](./unit-economics.csv)
- **Branch / Commit Context:** `ai/orchestrator/prod-readiness` (base `84af5a3`), 2026-11-28.

---

## 1. Live Catalog Pricing Inputs (Verified in Code)

From `packages/themes/src/data/launchThemes.ts` (17 active themes) and `packages/core/src/pricing.ts`:

- **Base Tiers (`mode: 'ready-made'`):**
  - `₹29`: `maan-jao-01` (currently behind `FEATURE_MAAN_JAO=false`)
  - `₹49`: `birthday-confetti-01`, `will-you-01`, `make-them-smile-01`
  - `₹79`: `birthday-ashirwad-01`, `portfolio-01`, `small-business-01`
  - `₹99`: `our-timeline-01`, `travel-voyage-01`, `cafe-artisan-01`, `creative-voxel-01`
  - `₹499`: 6 Wedding Suites (`wedding-emerald-01`, `wedding-royal-red-01`, `wedding-royal-blue-01`, `wedding-temple-gold-01`, `wedding-rose-ivory-01`, `wedding-christian-ivory-01`)
- **Verified Add-Ons (`ADDON_CATALOG`):**
  - `pin`: `+₹9` (4-digit PIN privacy gate)
  - `video`: `+₹19` (embedded video tribute)
  - `extend_14d`: `+₹9` (+14 days hosting)
  - `extend_21d`: `+₹14` (+21 days hosting)
  - `lifetime`: `+₹500` (ready-made & wedding orders only; server strips on `custom_made`)
  - `extend`: `+₹19` (legacy 90-day extension)
- **Payment Gateway Fee Assumed in Code (`packages/core/src/pricing.ts`):**
  - `Math.round(totalPaise * 0.0236)` -> **`2.36%`** (`2.00%` Razorpay fee + `18%` GST on the Razorpay fee).
  - **UPI MDR Note:** None of the 17 ready-made or wedding combinations exceed `₹2,000` (maximum standard basket: `₹499 + ₹9 + ₹19 + ₹500 = ₹1,027`). Per Razorpay / NPCI rules, UPI `< ₹2,000` is zero-MDR at the bank level, though Razorpay's commercial merchant fee plan can still apply up to ~`2% + GST` unless specifically zero-rated — we conservatively model the code's **`2.36%`** blended rate across all tiers. Orders **`> ₹2,000`** (Custom Made builds) may trigger `0.40%` (`0.472%` incl. GST) UPI MDR or `2.36%` card/netbanking fee (**verify your live Razorpay Merchant Dashboard slab**).

---

## 2. Per-Order Unit Economics (`INR`)

Two GST regimes are shown using **tax-inclusive pricing** (the price displayed on Webzy is what the buyer pays at checkout):
- **Regime A (`GST_REGISTERED=false` — Current Env Default):** GST remitted = `₹0.00` (valid only if legally below threshold / exempt — **VERIFY WITH CA**).
- **Regime B (`GST_REGISTERED=true` — 18% GST Inclusive):** `Taxable Base = Gross / 1.18`, `GST Payable = Gross - Taxable Base`.

> **Important:** Fixed SaaS costs and per-site hosting/AI/email costs vary by vendor plan and traffic, so variable infrastructure, AI, and founder labor are intentionally marked **`[PLACEHOLDER — FOUNDER INPUT]`** rather than invented.

| SKU / Bundle | Gross Paid | Gateway Fee (`2.36%`) | Net Before Infra (`GST=false`) | 18% GST (`Tax-Incl.`) | Net Before Infra (`GST=true`) | Net Loss on Full Refund (Non-refundable PG Fee) | Variable Infra / AI / Support |
|---|---:|---:|---:|---:|---:|---:|---|
| `RM-29-BARE` (`maan-jao-01`, flag-gated) | ₹29.00 | ₹0.68 | **₹28.32** | ₹4.42 | **₹23.90** | **-₹0.68** | `[PLACEHOLDER — FOUNDER INPUT]` |
| `RM-49-BARE` (`₹49` bare card) | ₹49.00 | ₹1.16 | **₹47.84** | ₹7.47 | **₹40.37** | **-₹1.16** | `[PLACEHOLDER — FOUNDER INPUT]` |
| `RM-49-PIN` (`₹49 + PIN ₹9`) | ₹58.00 | ₹1.37 | **₹56.63** | ₹8.85 | **₹47.78** | **-₹1.37** | `[PLACEHOLDER — FOUNDER INPUT]` |
| `RM-49-FULL` (`₹49 + PIN ₹9 + Video ₹19`) | ₹77.00 | ₹1.82 | **₹75.18** | ₹11.75 | **₹63.43** | **-₹1.82** | `[PLACEHOLDER — FOUNDER INPUT]` |
| `RM-79-BARE` (`Portfolio / Biz / Ashirwad`) | ₹79.00 | ₹1.86 | **₹77.14** | ₹12.05 | **₹65.09** | **-₹1.86** | `[PLACEHOLDER — FOUNDER INPUT]` |
| `RM-99-BARE` (`Timeline / Travel / Cafe / Voxel`) | ₹99.00 | ₹2.34 | **₹96.66** | ₹15.10 | **₹81.56** | **-₹2.34** | `[PLACEHOLDER — FOUNDER INPUT]` |
| `RM-49-LIFE` (`₹49 + Lifetime ₹500`) | ₹549.00 | ₹12.96 | **₹536.04** | ₹83.75 | **₹452.29** | **-₹12.96** | `[PLACEHOLDER — Multi-year storage reserve]` |
| `WD-499-BARE` (`Wedding Suite` bare) | ₹499.00 | ₹11.78 | **₹487.22** | ₹76.12 | **₹411.10** | **-₹11.78** | `[PLACEHOLDER — FOUNDER INPUT]` |
| `WD-999-LIFE` (`Wedding + Lifetime ₹500`) | ₹999.00 | ₹23.58 | **₹975.42** | ₹152.39 | **₹823.03** | **-₹23.58** | `[PLACEHOLDER — Multi-year storage reserve]` |
| `WD-1027-MAX` (`Wedding + PIN + Video + Lifetime`) | ₹1,027.00 | ₹24.24 | **₹1,002.76** | ₹156.66 | **₹846.10** | **-₹24.24** | `[PLACEHOLDER — Multi-year storage reserve]` |
| `CM-1499-SCEN` (`Custom Made` `[SCENARIO QUOTE]`) | ₹1,499.00 | ₹35.38 | **₹1,463.62** | ₹228.66 | **₹1,234.96** | **-₹35.38** | `[PLACEHOLDER — Custom design hours]` |
| `CM-2499-SCEN` (`Custom Made >₹2k` `[SCENARIO QUOTE]`) | ₹2,499.00 | ₹58.98 | **₹2,440.02** | ₹381.20 | **₹2,058.82** | **-₹58.98** | `[PLACEHOLDER — Custom design hours]` |

*(Note on `> ₹2,000`: if paid purely via UPI with `0.40% + 18% GST = 0.472%` MDR instead of `2.36%` card fee, `₹2,499` gateway fee drops from `₹58.98` to ~`₹11.80`. Verify exact Razorpay merchant rates.)*

---

## 3. Fixed Monthly Overhead & Break-Even Formula

Populate the placeholders below with your actual vendor invoices to compute monthly break-even volume:

| Monthly Cost Line | Vendor | Amount (`INR/month`) |
|---|---|---|
| Frontend Hosting (`apps/web` + `apps/admin`) | Vercel Pro / Free | `[PLACEHOLDER — FOUNDER INPUT]` |
| Database + Auth + Storage | Supabase Pro / Free | `[PLACEHOLDER — FOUNDER INPUT]` |
| Cold Backups (`db-backup.yml`) | Cloudflare R2 | `[PLACEHOLDER — FOUNDER INPUT]` |
| Transactional Email | Resend | `[PLACEHOLDER — FOUNDER INPUT]` |
| Error Tracking & Uptime | Sentry + BetterStack / Cron | `[PLACEHOLDER — FOUNDER INPUT]` |
| Domain (`webzy.in`) + Razorpay Fixed Fees | Registrar / PG | `[PLACEHOLDER — FOUNDER INPUT]` |
| Founder Stipend / Marketing Ad Spend | Self / Meta / Google | `[PLACEHOLDER — FOUNDER INPUT]` |
| **Total Monthly Fixed Cost ($F$)** | — | **`[SUM OF ABOVE]`** |

### Break-Even Equations
- **Contribution Margin per Order ($C$):**
  $$\text{Contribution Margin } (C) = \text{Gross} - \text{GST} - \text{PG Fee} - \text{Refund/Chargeback Reserve} - \text{Variable AI/Storage/Support Cost}$$
- **Break-Even Orders per Month ($N$):**
  $$N = \frac{F}{\text{Weighted Average } C}$$
- **Illustration (Before Variable Infra/AI Costs, `GST=false` vs `GST=true`):**
  - Suppose monthly fixed SaaS overhead $F = \text{[PLACEHOLDER: e.g., ₹5,000/mo]}$.
  - Pure `₹49` mix (`₹47.84` before infra if `GST=false`, `₹40.37` if `GST=true`): requires roughly **`105` to `124`** orders/month just to cover ₹5,000 fixed SaaS, *before* subtracting per-order AI calls, storage/egress, refunds, or ads.
  - Adding `1` Wedding order (`₹499`) contributes roughly **10x** the net cash of `1` `₹49` order (`₹487.22` vs `₹47.84` pre-GST), dramatically lowering break-even volume.

---

## 4. Sensitivity Analysis — Refunds, Chargebacks & Variable Erosion

### A. Refund Erosion on `₹49` Orders (Assuming Zero Variable Infra Cost Just for Illustration)
Because Razorpay typically does **not** refund its `2.36%` gateway fee (`₹1.16` on `₹49`), every refund wipes out earnings from valid orders:

| Refund Rate | On 100 Orders at `₹49` (`₹4,900` Gross) | Net Retained Cash Before Infra (`GST=false`) | Notes |
|---:|---:|---:|---|
| `0%` | 100 settled | **₹4,784.00** | Baseline (`₹47.84/order`) |
| `5%` | 95 settled, 5 refunded | **₹4,539.00** | 5 lost `₹49` sales + `5 x ₹1.16 = ₹5.80` forfeited PG fee |
| `10%` | 90 settled, 10 refunded | **₹4,294.00** | Support hours on 10 refunds quickly exceed ₹49 order profit |

### B. Chargeback / Dispute Shock (`1` Dispute Fee)
- If a single customer raises a bank **chargeback** and you lose (or incur a dispute processing fee, often several hundred rupees — `[PLACEHOLDER — VERIFY RAZORPAY DISPUTE FEE]`), one disputed `₹49` card can wipe out the gross revenue of **10 to 20 other `₹49` sales**. Store complete checkout receipts, timestamps, IP/consent audit logs, and published screenshots/URLs.

### C. `₹500` Lifetime Hosting Liability Sensitivity
- Migration `0012` (`NULL` expiry) and `0015` (`+100 years`) treat `lifetime (+₹500)` as effectively permanent hosting.
- If a `Lifetime` site contains 3–20 high-resolution photos plus a video/audio stream shared across large wedding WhatsApp groups (`e.g., 500–2,000 guests`), bandwidth egress (`Supabase Storage` overages at `~₹8/GB` — `[PLACEHOLDER — VERIFY PLAN RATE]`) can overtake `₹500` within 1–3 viral years unless media is compressed, CDN-cached, and fair-use capped (`WBZ-014`).
