# Webzy Engineering & Production-Readiness Rules (`AGENTS.md`)

Applies to the Root Orchestrator and every specialist subagent working inside the `Webzy` monorepo.

## 1. Non-Negotiable Safety Rules
- **No Production Risk:** Never touch production databases, production domains, or live Razorpay keys. Work strictly with synthetic data, local/staging Supabase projects, `PAYMENT_PROVIDER=mock`, or Razorpay TEST keys.
- **No Secrets in Code or Git:** Never commit `.env*` secrets or print `.env.local` / `.env.vercel.local` values. Keep `.env.example` keys-only. If a real secret is ever found in tracked code or git history, STOP immediately, alert the founder, and list keys to rotate.
- **Ask Founder Before Destructive Actions:** Obtain explicit confirmation before dropping tables, truncating data, deleting files in bulk, force-pushing, rewriting git history, modifying DNS/Cloudflare settings, installing new MCP servers/global CLIs, merging to `main`, or deploying to production.
- **Legal, Privacy & Financial Outputs:** Every legal/policy text, tax breakdown, GST/MDR calculation, or DPDP/IT-Rules note is a **DRAFT — VERIFY WITH LAWYER / CA**. Never present it as legal or tax advice.

## 2. Git, Branches & Decision Records
- Work on branches named `ai/<agent-id>/<task>` (orchestrator branch: `ai/orchestrator/prod-readiness`). Keep commits small and scoped.
- Preserve existing comments/docstrings unrelated to your changes.
- Record major architecture, dependency, or product default choices in `docs/DECISIONS.md` (`date`, `id`, `decision`, `reason/options`).
- Define newly introduced technical terms in `docs/GLOSSARY.md` in plain English for a solo non-specialist founder.

## 3. Code Quality & Verification Standards
- **Test-Backed Changes:** Every bug fix or feature must ship with an automated Vitest or Playwright test (or verified script). Never mark anything done until you run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run check:migrations` yourself after your final edit and see them pass.
- **Verify Official Docs First:** Look up current API docs (via web search / official docs, or Context7 MCP if enabled) before integrating third-party SDKs (Razorpay, Supabase SSR, Next.js 15, Sentry, Playwright). Never guess flags or signatures from memory.
- **Dependencies:** Justify every new package in `docs/DECISIONS.md`, pin safe versions, avoid packages published in the last 14 days, and run `npm audit --omit=dev` after adding.
- **Zero Telltale AI/Placeholder Waste:** Zero `console.log` (use PII-safe `logEvent`), zero `TODO` left behind, zero placeholder names (`Lorem`, `John Doe`, `Acme`, `Priti`, `Vara`), zero external Unsplash URLs, and zero pictorial Unicode emojis (`U+1F300..U+1FAFF`).
- **Evidence-First Honesty:** Never fabricate outputs, IDs, or checks. Anything you could not verify (for example, live Razorpay Test API or staging DB credentials missing locally) must be flagged clearly as `UNVERIFIED` with exact steps to verify.

## 4. Workspace & Tooling Conventions
- **OS & Shell:** Windows PowerShell 5.1 — chain commands with `;` (not `&&`), and read files directly via targeted line ranges rather than dumping `node_modules/` or `.next/`.
- **Apps & Data Isolation:** `apps/web` (port 3000) and `apps/admin` (port 3001) share `@webzy/core`, `@webzy/themes`, `@webzy/jobs`, and `infra/`. Enforce server-side session checks (`getAuthSessionState` / `requireVerifiedAdmin` requiring `aal2`), `guardMutationRequest`, and PII scrubbing (`packages/core/src/logger.ts`, `infra/sentry/monitor.ts`) on every mutation and log.
- **Subagent Hygiene:** Run at most 3 subagents in parallel. Keep builders on Gemini and independent security/release review gates on Claude (`SWITCH MODEL`).
