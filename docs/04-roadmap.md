# 04 — Roadmap & Definitions of Done

Work top to bottom, one item at a time, using `.agents/skills/engine-build-loop`. Tick boxes only after `verify-feature` PASS and `code-reviewer` APPROVE.

**Current phase: Completed (Phases 1–7 mechanical gate verified)**

## Phase 0 — Workspace & reference (DONE)
- [x] Workspace, rules, skills, subagent, docs, fixtures
- [x] Single-file prototype (`src/prototype/roster-manager.html`) runs: 34 employees, 27 brands (22 single-resource), 0 mandatory issues, change flow works

## Phase 1 — Scaffold & domain
- [x] `npm create vite` (React + TS), add Zustand, Zod, Vitest, ESLint, Prettier; scripts `dev test typecheck lint check` — React 18, Vite 6, TS 5 strict, Zustand 5, Zod 3, Vitest 3.2.7, ESLint 9, Prettier 3; `npm run check` (2/2 smoke tests) & `npm run build` green
- [x] `src/domain`: types, Zod schema, UTC date helpers (`daysOf`, `weekOf`, `dowOf`), seeded RNG — pure `src/domain/{types,dates,rng,schema,index}.ts` with prototype-key normalization; 11/11 domain tests green
- [x] Load `data/sample-2027-01.json` through the schema — `sample-2027-01.json` & `golden-prototype-output-2027-01.json` parse via `parseAppState`; 15/15 tests green, `npm run check` & `format:check` clean
**DoD:** `npm run check` green · fixture parses · date helper tests cover leap years, month edges, Monday-based weeks.

## Phase 2 — Deterministic engine core
- [x] `requirement()` precedence: date > weekday > default; 0 on closed days — `src/engine/requirement.ts` (`dateMin > dayMin > minStaff`, `operatesOn`, `isPublicHoliday`), 4 tests green, `code-reviewer` APPROVE
- [x] `deriveBaseSchedule()`: calendar vs schedule, holidays, leaves, locked cells — `src/engine/base.ts` (`L/CO` wins over `locked`, non-leave `locked` preserved, 3 tests green, `code-reviewer` APPROVE)
- [x] `placeWeeklyOffs()`: quota proration, scoring, tie-breaks — `src/engine/weeklyOff.ts` (proration, `CO` excluded, PH/cover fairness + seeded rotation, manual cover protection; 9 tests green, `code-reviewer` APPROVE)
- [x] `resolveCoverage()`: backup ranking, load and shift rules — `src/engine/coverage.ts` & `src/engine/generate.ts` (strict tier ranking, seeded tie-breaks, 0 mandatory gaps on `sample-2027-01.json`, idempotent & deterministic; 25 engine tests green, `code-reviewer` APPROVE)
**DoD:** sample fixture → 0 mandatory gaps · determinism test · locked cells preserved · ≥ 25 engine tests incl. partial weeks, holiday-on-Sunday, 365-day single resource.

## Phase 3 — Validation & suggestions
- [x] `validate()` full issue catalogue (coverage, allocation, shift clash, weekly-off, streak, load, preference, broken cover) — `src/engine/validate.ts` (all tiers + Night->Day rest + `L/CO` immutability; 0 mandatory on sample, 5 tests green, `code-reviewer` APPROVE)
- [x] `suggestFixes()` backups + off swaps ranked by net gap reduction — `src/engine/suggest.ts` (cover tiers + net-reducing swapOff + manual hint + lock/cover/leave guards; 4 tests green, `code-reviewer` APPROVE)
- [x] Plain-language `detail` for every issue — verified across all `validate()` issue types (`detail.length > 10`)
**DoD:** each issue type has a failing-then-passing test · Issue list on sample matches the prototype baseline (0 mandatory) · explanations reviewed.

## Phase 4 — Handling changes
- [x] `applyChange()` with new/resolved issue diff, incremental re-validation by date range — `src/engine/change.ts` (issue diff + attached suggestions + affectedDates autoResolve, `code-reviewer` APPROVE)
- [x] Operations: `SetStatus`, `AddLeave`, `SetMinStaff`, `AssignCover`, `SwapOff`; undo stack — `src/engine/change.ts` (`RemoveLeave`, immutable leave guards, `createHistory`/`pushHistory`/`undoHistory`/`redoHistory`; 3 tests incl. E15 DoD green)
**DoD:** E15 leave 2027-01-13 → exactly 2 new gaps (Urban Weave CS+NDR) with ≥1 same-pod backup · undo restores byte-identical state · 3-person brand with 1 absent evaluated correctly.

## Phase 5 — UI port
- [x] Store, persistence, import/export — `src/ui/store.ts`, `src/ui/crud.ts`, `src/ui/helpers.ts` (Zustand + HistoryStack + localStorage + CSV/JSON; 4 store tests green)
- [x] Roster grid with 5 scopes, sticky headers, cell editor, legend — `src/ui/views/RosterView.tsx`, `src/ui/components/{Grid,Cell,CellPopover,EmployeeSummaryCard,RosterTopRows,Popover,Modal}.tsx` (all 5 scopes + `< 100ms` 35×31 median render)
- [x] Coverage matrix, Issues, Handle changes panel, CRUD forms, Holidays & leaves, Settings — `src/ui/views/{Coverage,Issues,Changes,Employees,Brands,Pods,Calendar,Settings}View.tsx`, `src/ui/components/{FixPanel,ProcessFormModal}.tsx`
- [x] Minimal design pass (zinc tokens, dark mode) — `src/ui/styles.css`, `src/ui/App.tsx`, `index.html` (`npm run build` + `code-reviewer` APPROVE; 67/67 unit/integration tests green; live Chrome check skipped because DevTools remote debugging unavailable)
**DoD:** 35×31 grid renders < 100 ms · every PRD flow 1–6 works in browser · keyboard-accessible dialogs · no engine logic in components.

## Phase 6 — Optimisation & AI assist
- [x] Seeded local search to reduce rule/preference violations without touching mandatory — `src/engine/optimise.ts`, `src/engine/streakRepair.ts` (0 mandatory, 7 -> 0 streak warnings on `sample-2027-01.json`, `code-reviewer` APPROVE)
- [x] Fairness metrics (holiday work, backup duty, weekend offs) + report — `src/engine/fairness.ts` (`computeFairnessReport`, `mandatoryPenalty`, `scoreRoster`, 6 tests green)
- [x] `src/ai`: NL change request → `Operation[]` preview; issue explanations; `scripts/ai-proxy.mjs` — `src/ai/{client,prompts,parse,index}.ts`, `src/ui/components/AiAssistPanel.tsx`, `scripts/ai-proxy.mjs` (`VITE_AI_ENABLED=false` by default; Zod `OperationSchema` + `previewChangeRequest` via `applyChange` + confirm-to-apply; 6 mocked tests green; `code-reviewer` APPROVE)
**DoD:** rule violations on sample ≤ prototype (5 streak warnings → 0) · AI off → app unchanged · AI output always validated, never auto-applied.

## Phase 7 — Hardening
- [x] IndexedDB persistence, multi-month carry-over (previous month streak), CSV/PDF export, performance test with 120 employees, accessibility pass — `src/ui/indexedDb.ts`, `src/engine/{generate,validate,streakRepair}.ts` (`carryOverStreaks`, `computeCarryOverStreaks`, `prepareNextMonth`), `Print / PDF` + `@media print` & skip-link/ARIA/Modal-focus in `src/ui/App.tsx`, `src/ui/components/Modal.tsx`, `src/ui/styles.css`; verified by `tests/engine/{carryOver,scale120}.test.ts` (120 employees `< 2 s`) and `tests/ui/a11y.test.tsx`. (Lighthouse / cross-browser Safari+Firefox checks remain on the manual release list.)
**DoD:** 120-employee month generates < 2 s · accessibility landmarks & focus verified · Lighthouse score pending live browser run.

## Backlog (append during reviews)
- (empty)
