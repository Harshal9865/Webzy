---
name: handoff-note
description: Compact <400-word context reset note and doc sync when ending a long chat or handing off between agents (Playbook Universal Prompt #5).
---

# Context Reset & Handoff Skill

## Use When
A conversation gets long, switches models, or hands off cleanly to a fresh session.

## Steps
1. Verify `git status` and recent commits (`git log -n 5 --oneline`).
2. Update `docs/TASKS.md` and `docs/DECISIONS.md` so no decision lives only in chat memory.
3. Output a handoff summary **strictly under 400 words** using this exact structure:
   - **Project (2–3 lines):** What it is, active branch, latest commit SHA.
   - **Architecture Snapshot:** Key apps/packages and current external dependencies.
   - **Done (Verified):** Features + exact checks that passed after the final edit.
   - **In Progress / Open Bugs:** Any failing test or unfinished item.
   - **Key Decisions:** Latest `DEC-*` IDs and why.
   - **Next 3 Smallest Tasks:** Ordered by priority.
   - **Warnings / `UNVERIFIED`:** Any staging/manual steps or safety guardrails not to violate.
