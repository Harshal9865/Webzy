---
name: new-feature
description: End-to-end feature build workflow enforcing planning, 4 UI states, mobile 360px, automated tests, and 6-part report (Playbook Phase 7).
---

# New Feature Build Skill

## Use When
Building any user-facing feature or API endpoint.

## Required Inputs (Clarify Missing Items First)
- User story & testable Given/When/Then acceptance criteria
- Tables/fields touched & who may read/write them
- Required analytics event (PII-free)

## Workflow
1. **Plan First (No Code):**
   - Restate the user problem in 1–2 lines.
   - List exact files to create/edit, assumptions, and top 3 abuse risks.
   - Wait for `"approved"` if touching >2 files or schema/auth/payments.
2. **Build Production-Standard (Smallest Working Change):**
   - Enforce server-side auth, schema validation, integer paise, UTC timestamps, and rate limits.
   - Implement all 4 UI states (**loading**, **empty**, **error with retry**, **success**) at `360px` width with `>= 44px` tap targets and visible keyboard focus.
   - Reuse existing design tokens and components; zero new dependencies without approval.
3. **Test & Verify:**
   - Add automated unit/E2E tests for happy path, invalid input, permission denied, and double-submit.
   - Run `typecheck`, `lint`, `test`, and `check:hygiene` after the final edit.
4. **Report (6-Part Standard):**
   1. What changed (one line per file)
   2. How verified (commands + manual steps)
   3. Edge cases checked / not checked
   4. Top 3 abuse risks & mitigations
   5. `NOT DONE` / `UNVERIFIED`
   6. Update `docs/TASKS.md` (and `docs/DECISIONS.md` if structural).
