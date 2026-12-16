---
name: learn-roster-rules
description: Interview the operations manager to capture missing scheduling rules, and save every correction into this skill, the docs, or fixtures so it is never asked twice. Use when a rule is ambiguous, the user corrects behaviour, or a new brand/process rule appears.
---

# Learn the roster rules (interview → apply → save)

The scheduling domain is full of unwritten rules. Do not guess them. Ask, record, and make the record executable (a test or fixture), so the knowledge survives the chat.

## When to run
- A requirement in the PRD is ambiguous or silent.
- The user says "no, we do it like…" / corrects a generated roster.
- A new brand, process or calendar type appears that the model cannot express.

## Interview procedure
1. Check `corrections.md` (same folder) and `docs/01-prd.md` "Assumptions" first. Never re-ask a recorded answer.
2. Ask **3–5 concise questions**, most impactful first, each with a recommended default so the user can answer "ok". Use concrete examples from the sample data (e.g. "Urban Weave CS is 365-day with 1 person; when she takes her weekly off, who covers?").
3. Prefer these question families:
   - **Coverage**: what counts as covered (min heads per day, per shift)? Can one person cover two processes at once?
   - **Time off**: weekly-off count and fixed vs rotating; comp-off for holiday work, expiry; max consecutive days.
   - **Shifts**: what shifts exist; which pairs are incompatible; night-shift rest rules.
   - **Fairness**: how to rotate holiday work and backup duty.
   - **Authority**: who approves a manual override; which conflicts must block publishing.
4. Stop asking when answers are enough to write a test.

## Apply (every answer becomes executable)
For each answer:
1. Add a dated bullet to `corrections.md`: `YYYY-MM-DD · rule · decision · source (user)`.
2. Update the owning doc (`docs/01-prd.md` assumptions, or `docs/03-architecture.md` constraint tables).
3. Add or adjust a **test** or a **fixture** in `tests/` / `data/` that fails without the rule.
4. If the answer shows a missing check in verification, add it to `verify-feature/SKILL.md`.
5. If the answer changes a decision, add an ADR note.

## Saving corrections to the skill itself
When the user corrects *your process* (not the domain), append the lesson to "Process lessons" below, phrased as an instruction to future you. Keep the file short: merge duplicates, delete obsolete lines.

## Definition of done
The question is answered, `corrections.md` updated, a test/fixture encodes it, and the user has seen a one-line summary of what changed.

## Process lessons
- (none yet — append here)
