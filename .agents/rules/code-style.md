---
trigger: always_on
---

# Code style & modularity (TypeScript / React / Vite)

## Language
- TypeScript `strict: true`. No `any`; use `unknown` + Zod parse at boundaries (JSON import, localStorage, AI output).
- ES modules, named exports only (no default exports except React route/page files if needed).
- Dates are ISO strings `YYYY-MM-DD` in the domain. All date maths goes through `src/domain/dates.ts` and uses **UTC** (never local time) so results are timezone-proof.

## Modularity
- One responsibility per file, target < 200 lines. Split before 300.
- Engine functions are small, pure, and take everything via arguments: `(state, params) => result`. No module-level mutable state.
- Never mutate input state in the engine. Return a new `Roster` (structural sharing is fine). The prototype mutates; the port must not.
- Public surface of `src/engine` is `index.ts` only. UI imports from `@/engine`, never from deep paths.
- IDs are opaque strings (`E01`, `B01`, `P01`, `POD1`). Never parse meaning out of them.

## Naming
- Status codes are a closed union: `'W' | 'WO' | 'PH' | 'L' | 'CO'`. Severity: `'mandatory' | 'rule' | 'preference' | 'info'`.
- Functions: verbs (`deriveBaseSchedule`, `placeWeeklyOffs`, `findBackups`). Types: nouns (`Process`, `CoverAssignment`, `Issue`).
- Booleans read as questions: `operatesOn`, `isPublicHoliday`.

## Determinism
- No `Math.random`, `Date.now`, `new Date()` without an argument inside `src/engine`. Randomness comes from `mulberry32(seed)` passed in.
- Tie-breaks are explicit and stable (sort by score, then by `employee.id`).

## UI
- React function components + hooks. State: a single Zustand store holding the serialisable `AppState`; selectors for derived views.
- The roster grid must stay usable at 35 employees × 31 days (sticky first column and header, memoised cells).
- Styling: minimal, neutral (zinc palette, 8px radius, Inter), CSS variables for light/dark. No heavy UI libraries.
- Every destructive action confirms; every edit is undoable via a snapshot stack.

## Errors & logging
- Engine never throws for bad *data*; it returns `Issue`s. It throws only for programmer errors (invariant violations).
- No `console.log` in committed code.

## Tests
- Vitest. Test file mirrors source path: `src/engine/foo.ts` → `tests/engine/foo.test.ts`.
- Write the failing test first. Prefer table-driven tests with small hand-built fixtures; use `data/sample-2027-01.json` for integration tests.
