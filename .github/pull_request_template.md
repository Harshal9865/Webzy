## Summary
<!-- 1–2 lines explaining the user problem solved and what changed -->

## Playbook Quality & Security Gate (Phase 7 + Phase 18.9)

### Automated Checks (Must All Pass Locally & In CI)
- [ ] `npm run check:hygiene` passes (0 live secrets, 0 sensitive TODO/FIXME, 0 `dangerouslySetInnerHTML`, 0 `console.log`, 0 Unsplash)
- [ ] `npm run check:migrations` passes (additive-only SQL migrations)
- [ ] `npm run typecheck` & `npm run lint` pass with zero errors
- [ ] `npm test` passes (new unit tests added for critical auth/pricing/AI/privacy logic)
- [ ] `npm run test:e2e` passes (360px & 390px mobile + auth boundaries)

### Security & Data Integrity
- [ ] Server-side auth & ownership enforced (`getAuthSessionState` / `requireVerifiedAdmin` with `aal2`); never UI-only
- [ ] Any new Supabase table enables RLS; any new `SECURITY DEFINER` RPC revokes `PUBLIC/anon/authenticated` execute
- [ ] Money stored in integer paise; time stored in UTC; all external input validated on server
- [ ] No production credentials, live Razorpay keys, or unverified dependencies added

### UX, Mobile & Docs
- [ ] Loading, empty, error, and success states verified at `360px` width (no horizontal overflow)
- [ ] Keyboard focus (`Tab` / `:focus-visible`) and `prefers-reduced-motion` intact
- [ ] Updated `docs/TASKS.md` (and `docs/ARCHITECTURE.md` / `docs/DECISIONS.md` if structural)

## Top 3 Abuse Risks Considered
1. 
2. 
3. 

## Known Limits / `UNVERIFIED`
- 
