---
trigger: always_on
---

# Architecture guardrails

Source of truth: `docs/03-architecture.md`. These rules make it enforceable.

## Approved stack (see docs/02-tech-stack.md)
TypeScript · Vite · React 18 · Zustand · Zod · Vitest · ESLint. Persistence: `localStorage` now, IndexedDB later. **No backend in MVP.** Do not add a dependency without an ADR entry.

## Layer boundaries (imports flow downward only)
```
ui  →  engine  →  domain
ui  →  ai      →  engine, domain
```
- `domain` imports nothing from the repo.
- `engine` imports only `domain`.
- `ai` may call `engine` and external APIs; `engine` must never import `ai`.
- `ui` may import all; no business rules in components (if you write an `if` about coverage, it belongs in the engine).

## Data contracts (do not change silently)
- `AppState`, `Employee`, `Brand`, `Process`, `Pod`, `Leave`, `Holiday`, `Roster`, `CoverAssignment`, `Issue` are defined in `src/domain/types.ts` and mirrored by Zod schemas in `src/domain/schema.ts`.
- Roster cell key is `"<employeeId>|<YYYY-MM-DD>"`. Keep it; fixtures depend on it.
- A schema change requires: bump `schemaVersion`, write a migration, update fixtures, add an ADR.

## Constraint hierarchy (engine behaviour)
1. **Mandatory** — process coverage ≥ required on every operating day; every process has allocated staff; no incompatible shifts for one person; leaves/comp-offs are immutable inputs.
2. **Rule** — weekly-off quota per week (prorated), max consecutive working days, max processes/person/day.
3. **Preference** — preferred weekly-off days, consistency of off-day week to week, fairness of holiday work and backup duty.
When they conflict the higher tier wins and the lower tier violation is reported, not hidden.

## Required engine pipeline
`deriveBaseSchedule → placeWeeklyOffs → resolveCoverage (backups) → repair (swaps) → validate`. Each stage is independently testable and re-runnable on a sub-range of dates (needed for "handle changes without rebuilding").

## Manual edits
Locked cells (`locked[key]`) are never overwritten by generation or repair. Leaves always win over everything.

## AI boundary
AI output is parsed into the same operation types the UI produces (`SetStatus`, `AddLeave`, `SetMinStaff`, …), previewed, validated by the engine, then applied by the user. No direct writes to state from AI code.

## Security
No API keys in client code or committed files. AI calls go through a local proxy (`scripts/ai-proxy.mjs`, Phase 6) reading `.env`.
