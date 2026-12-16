# RosterPilot — Agent Instructions (Google Antigravity)

RosterPilot is a browser-based monthly roster planner for an operations team (30+ employees, many D2C brands, several processes, pods with leads). It **generates, validates and repairs** rosters; it is a scheduling solver, not a calendar.

## Read order (do this before touching code)
1. `docs/01-prd.md` — what and why, MVP scope, out-of-scope
2. `docs/03-architecture.md` — data model, engine pipeline, module boundaries
3. `docs/04-roadmap.md` — current phase and its Definition of Done
4. `docs/02-tech-stack.md`, `docs/adr/` — decisions already made (do not re-litigate)

## Non-negotiables
- **Spec first.** If code and docs disagree, stop and fix the docs (or ask), then the code.
- **Engine is pure.** `src/engine/**` has no DOM, no React, no network, no `Date.now()`, no `Math.random()` (use the seeded RNG). Same input JSON → same output JSON.
- **Hard constraints beat rules beat preferences.** Never silently emit an invalid roster; every violation becomes an `Issue` with severity and an explanation.
- **Calendar ≠ schedule.** A process has an *operating calendar*; an employee's schedule is *derived* from the processes they are allocated to.
- **AI never decides alone.** `src/ai/**` may propose; only `engine/validate` can accept. The app must work fully with AI disabled.
- **One slice at a time.** Work in the loop below; never build the next roadmap item before the current one passes its checks.

## The loop (one Claude, task-specific skills)
Use `.agents/skills/engine-build-loop/SKILL.md` for every build slice:
`PLAN → TEST FIRST → IMPLEMENT → VERIFY → REVIEW → RECORD`.
- Verification uses `.agents/skills/verify-feature/SKILL.md` (run, don't assume).
- Review uses the `code-reviewer` subagent (`.agents/agents/code-reviewer.md`).
- When the user corrects you or a rule turns out to be unclear, run `.agents/skills/learn-roster-rules/SKILL.md`: interview, then **write the correction into the skill / docs**, not just into chat.

## Commands
```
npm install            # first time
npm run dev            # Vite dev server
npm run test           # Vitest (engine + domain)
npm run typecheck      # tsc --noEmit
npm run check          # typecheck + test + lint  (the gate for every slice)
node scripts/export-sample.mjs   # regenerate data/ fixtures from the prototype
```

## Repo map
- `src/domain/` types, Zod schemas, date helpers (no logic about scheduling)
- `src/engine/` derive → generate → validate → repair → suggest (pure TS)
- `src/ui/` React views: roster grid (5 scopes), coverage, issues, handle-changes, config CRUD
- `src/ai/` optional Claude-assisted features behind an interface
- `src/prototype/roster-manager.html` — working single-file reference prototype; **port its behaviour, don't extend it**
- `data/` fixtures: `sample-2027-01.json` (input), `golden-prototype-output-2027-01.json` (reference output)
- `tests/` mirrors `src/`

## Definition of "done" for any slice
Tests written first and green · `npm run check` clean · behaviour demonstrated on `data/sample-2027-01.json` · docs updated if a decision changed · roadmap checkbox ticked with a one-line note.
