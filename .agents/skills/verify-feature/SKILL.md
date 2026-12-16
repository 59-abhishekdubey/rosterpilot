---
name: verify-feature
description: Verify one incremental RosterPilot build slice against its Definition of Done. Use after implementing any engine, domain or UI change, before marking a roadmap item complete.
---

# Verify a build slice

Goal: prove the slice works by **running things**, not by re-reading code. Output a short pass/fail report; never declare done on a failing gate.

## Inputs
- The roadmap item being verified (`docs/04-roadmap.md`) and its DoD checklist.
- The files changed in this slice.

## Procedure
1. **Static gate** — run `npm run typecheck` and `npm run lint`. Fix, rerun. Zero errors.
2. **Unit gate** — run `npm run test`. All green. Confirm the slice's new tests existed *before* the implementation (check git history or ask) and that at least one fails if you break the implementation (mutate a constant, see red, revert).
3. **Fixture gate** — run the engine on `data/sample-2027-01.json` via the test harness (or `scripts/run-engine.mjs`, a Phase 2 deliverable) and check the invariants below.
4. **Behaviour gate** — exercise the slice's user-visible behaviour (UI via `npm run dev` + browser, or engine via script). Capture one concrete before/after.
5. **Determinism gate** — run generation twice; outputs must be byte-identical.
6. **Report** — fill the template at the bottom.

## Engine invariants (check on the sample fixture, every slice that touches the engine)
- No employee has status `W` on a day where none of their processes operate and they have no cover duty… unless it is a cover day (`C`).
- Every leave/comp-off in `leaves` appears as `L`/`CO` in the roster (even if `locked` existed on that cell).
- For every process and operating day: `workers(p,d) ≥ req(p,d)` **or** a mandatory `Issue` exists for that exact (process, day).
- Every weekly off falls in a week where the employee has the status `WO`, count = round(daysInWeek × weeklyOffs / 7) unless `L` leave reduces available days or an `Issue` explains (`CO` is an extra off day and does not consume `WO` quota).
- No cover assignment points at an employee who is not `W` that day; none exceeds `maxLoad` unless flagged.
- No Night/other same-day shift clash for one person (`Day` + `Evening` allowed; `Night` → next-day `Day` flagged as `rule` warning).
- Locked cells unchanged after regenerate.
- Total mandatory issues on the sample fixture: **0** (baseline from the prototype). A regression here fails the slice.

## Change-handling check (any slice touching repair/suggest)
Apply: Rahul Desai (E15) on leave 2027-01-13 → expect 2 new gaps (Urban Weave CS + NDR); backups proposed from same pod; undo restores the exact previous state.

## Report template
```
Slice: <name>        Result: PASS | FAIL
Gates: static ✓/✗ · unit ✓/✗ (n tests) · fixture ✓/✗ · behaviour ✓/✗ · determinism ✓/✗
Evidence: <command output summary, one concrete before/after>
Open issues: <list or none>
Next: <next roadmap item or fixes needed>
```

## Self-improvement
If a check was missing and a bug slipped past it, add that check to this file (see `learn-roster-rules`).
