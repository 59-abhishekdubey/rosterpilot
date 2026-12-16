---
name: engine-build-loop
description: The loop-prompting workflow for building RosterPilot one slice at a time (plan, test first, implement, verify, review, record). Use for every roadmap item, especially the scheduling engine.
---

# Engine build loop

One Claude, one skill, one slice at a time. Each pass ends with evidence, not a claim.

## Definition of done (per slice)
Failing test written first → implementation passes → `verify-feature` PASS → `code-reviewer` APPROVE → roadmap ticked → docs updated if a decision changed.

## The loop

### 1. PLAN (≤ 10 lines)
- Pick the first unchecked item in `docs/04-roadmap.md` (current phase only).
- Restate the requirement in your own words, cite the PRD item (A–F).
- List: files to create/change, the public function signatures, the edge cases, what is explicitly *not* in this slice.
- If anything is ambiguous, **ask via the interview procedure** in `learn-roster-rules` instead of guessing.

### 2. TEST FIRST
- Write tests in `tests/<mirror path>`. Small hand-built fixtures for logic; `data/sample-2027-01.json` for integration.
- Run them. They must fail for the right reason. Paste the failure line in your notes.

### 3. IMPLEMENT
- Smallest change that turns the tests green. Obey `.agents/rules/*`.
- Port behaviour from `src/prototype/roster-manager.html` (functions `generate`, `validate`, `candidates`, `swapOptions`, `resolveCovers`), but make it pure and typed. Improve, don't copy bugs: the prototype mutates state and has known weak spots (see "Known weaknesses" in `docs/03-architecture.md`).

### 4. VERIFY
Run the `verify-feature` skill end to end. If any gate fails, fix and return to step 3. Do not move on with a red gate. Max 5 fix iterations; after that, stop and report what is blocking.

### 5. REVIEW
Invoke the `code-reviewer` subagent on the diff. Address every *Blocking* item, return to step 4. Record non-blocking items in `docs/04-roadmap.md` under "Backlog".

### 6. RECORD
- Tick the roadmap box with a one-line note (what, test count, evidence).
- If you made a design decision, add or amend an ADR in `docs/adr/`.
- If a mistake happened that a rule/skill could have prevented, update that rule/skill now (`learn-roster-rules`).
- Then **stop and summarise** to the user; ask to continue to the next slice.

## Engine slices in order (summary; authoritative list in the roadmap)
1. dates + types + schema → 2. `deriveBaseSchedule` (calendar vs schedule) → 3. `requirement()` (date > weekday > default) → 4. `placeWeeklyOffs` (greedy, scored) → 5. `resolveCoverage` (backups) → 6. `validate` (issue model) → 7. `suggestFixes` (backup + swap) → 8. `applyChange` (leave / new requirement → impact diff) → 9. local-search optimiser → 10. UI ports → 11. AI assist.

## Prompt you can paste to start or resume the loop
```
Resume the engine-build-loop skill. Read AGENTS.md and docs/04-roadmap.md,
take the first unchecked item, and run PLAN → TEST FIRST → IMPLEMENT → VERIFY
→ REVIEW → RECORD. Stop after RECORD and show me the verify report.
```

## Guardrails against loop failure
- Never edit a test to make it pass unless the *requirement* changed (then change the doc first).
- Never widen scope mid-slice; add a backlog line instead.
- If the same gate fails 3 times with the same cause, re-plan rather than patch.
- Keep each slice ≤ ~300 changed lines so review stays meaningful.
