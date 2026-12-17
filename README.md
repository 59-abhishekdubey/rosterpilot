# RosterPilot

RosterPilot is a browser-first monthly operations roster planner for CX and brand operations teams. Given pods, pod leads, brands, per-process operating calendars, minimum staffing rules, employee skills/allocations, public holidays, approved leaves, and weekly-off preferences, it deterministically generates a full monthly roster, surfaces constraint conflicts by strict priority tier (`mandatory > rule > preference`), and repairs schedule changes incrementally without wiping manual edits.

---

## Approach Note

RosterPilot separates **client operating requirements** (when a brand process must run and how many people it needs) from **derived employee schedules** (when each person works, rests, or covers). A pure, deterministic TypeScript engine (`src/engine`) first derives immutable leaves (`L`/`CO`), holidays (`PH`), and locked manual edits, places Mon–Sun prorated weekly offs (`WO`) by scoring coverage impact, streak health, fairness, and preferences, and ranks eligible same-brand / same-pod / cross-pod backups within shift-compatibility and daily load limits. After generation, a bounded seeded local optimiser repairs consecutive-day streak warnings (`optimise()` / `streakRepair.ts`) without violating any mandatory coverage, while an optional Zod-validated AI layer (`src/ai` + `scripts/ai-proxy.mjs`, disabled by default) only proposes change operations for explicit preview and human confirmation.

---

## Setup & Commands

### Prerequisites
- Node.js 20+ and npm

### Local Development
```bash
npm install
npm run dev
```
Open `http://localhost:5173`. The sample dataset ([`data/sample-2027-01.json`](data/sample-2027-01.json): 34 employees, 27 brands, 52 processes, 4 pods, 4 holidays, 9 leaves) is pre-loaded and generated automatically on first launch.

### Optional AI Assist (Disabled by Default)
1. Copy `.env.example` to `.env`:
   - Set `ANTHROPIC_API_KEY=<your-key>`
   - Set `VITE_AI_ENABLED=true`
2. Start the local key-isolating proxy and Vite dev server in separate terminals:
   ```bash
   node scripts/ai-proxy.mjs
   npm run dev
   ```
When `VITE_AI_ENABLED=false` (the default), no AI panels are shown and no network calls occur.

### Build, Tests, and Verification Gate
```bash
npm run check          # tsc (app/test/node) + vitest + eslint + prettier --check
npm run build          # production static bundle in dist/
npm run preview        # preview production bundle locally
bash scripts/final-check.sh
```

Because RosterPilot stores state locally in browser `localStorage` and `IndexedDB` with zero backend dependencies, `dist/` can be deployed directly to any static host (Vercel, Netlify, Cloudflare Pages, or GitHub Pages).

---

## Technology Stack & Hybrid Architecture

- **Frontend / State:** React 18, TypeScript 5 (`strict: true`), Zustand 5, Zod 3, Vite 6.
- **Persistence & Export:** `localStorage` + async `IndexedDB` snapshot sync (`src/ui/indexedDb.ts`), JSON import/export, CSV export, and browser Print/PDF stylesheet (`@media print`).
- **Scheduling Engine (`src/engine`):** Zero DOM/React/network/clock randomness imports; all tie-breaks use a deterministic month-seeded PRNG (`mulberry32`).
- **AI Layer (`src/ai` + `scripts/ai-proxy.mjs`):** Strict `AiClient` interface behind `VITE_AI_ENABLED`, validating `Operation[]` via Zod (`OperationSchema`) and entity existence checks before computing an isolated copy preview via `applyChange`.

```mermaid
flowchart LR
  UI["src/ui (React Views, Popovers, CRUD, Zustand Store)"] -->|"Typed Operations & Actions"| Engine["src/engine (Pure Deterministic Core)"]
  Engine -->|"Models & Zod Validation"| Domain["src/domain (Types, UTC Dates, Seeded RNG, Schema)"]
  UI -->|"Optional when VITE_AI_ENABLED=true"| AI["src/ai (NL Parse & Issue Explain + Zod Guard)"]
  AI -->|"Preview on Copy"| Engine
  AI -->|"HTTP JSON"| Proxy["scripts/ai-proxy.mjs (.env ANTHROPIC_API_KEY)"]
```

---

## Sample Data & Scheduling Assumptions

- **Sample dataset:** 34 employees across 4 operational pods (each pod linked to an employee pod lead), 27 brands (`22` single-resource / dedicated-employee brands ≈ 81.5%, `5` multi-employee brands with both split-process and shared-process allocations, and `2` cross-brand employees `E33`/`E34` spanning two brands each), 52 processes (`CS`, `ACC`, `NDR`, `Retention`), `14` 365-day processes, `26` daily-except-PH processes, `12` Sun+PH-off processes, and `2` processes with `minStaff > 1`.
- **Mon–Sun weeks:** Weekly-off quotas prorate cleanly across partial boundary weeks via `round(days × weeklyOffs ÷ 7)`.
- **Derived daily work:** An employee defaults to `W` if any allocated process operates that day, `PH` if all allocated processes skip the public holiday, or `WO` if none operate.
- **Comp-off (`CO`) vs Weekly-off (`WO`):** Working on a public holiday (`phOff = false`) earns displayable comp-off credit; approved `L` and `CO` leaves are immutable (winning even over manual locks until removed via `RemoveLeave`), and `CO` does not consume the weekly `WO` quota.
- **Shifts & load:** Same-day `Day + Evening` is permitted within `maxLoad` (default `4` processes); `Night` + any other shift same day is a `mandatory` clash; `Night` followed by next-day `Day` is a `rule` warning.
- **Max streak & cross-month carry-over:** Default `maxConsecutive` is `6` days (`rule` tier). Trailing working days carry forward across consecutive calendar months (`prepareNextMonth` -> `carryOverStreaks`). Leading streaks in a partial first week with zero prior carry-over are exempt.
- **Disclosure of AI coding tools:** Google Antigravity IDE / LLM coding assistance was used to author boilerplate, tests, documentation, and UI components against hand-specified architecture and domain rules verified by automated test suites and independent code review.

---

## Tell Us How You Think

### 1. How did you model employees, brands, processes, pods and their relationships?
`src/domain/types.ts` models `Pod` (owning `leadId -> Employee.id`), `Brand` (owning `podId -> Pod.id`), `Process` (owning `brandId -> Brand.id`, `calendar`, `minStaff`, `dayMin`, `dateMin`, and `shift`), and `Employee` (owning `podId` and many-to-many `allocations: string[]` of `Process.id`). A roster cell is keyed cleanly as `"<employeeId>|<YYYY-MM-DD>"` storing only status (`W`, `WO`, `PH`, `L`, `CO`), while manual edits (`locked`) and cross-process backup duties (`CoverAssignment` with `origin: 'auto' | 'manual'`) sit separately so backup reassignments never pollute primary skill allocations.

### 2. How does your system generate a roster and determine whether it satisfies required constraints?
`generate()` runs a three-step pure pipeline: `deriveBaseSchedule()` (immutably sets leaves and derives operating days vs holidays), `placeWeeklyOffs()` (assigns prorated Mon–Sun `WO`s minimizing coverage deficits, weekly-off spacing, pod concurrency, and preference mismatches using month-seeded tie rotation), and `resolveCoverage()` (fills remaining gaps with eligible same-brand, same-pod, or cross-pod backups). Afterward, `optimise()` reduces `rule` and `preference` warnings via bounded swaps without ever increasing mandatory penalties, and `validate()` independently audits every process, day, and employee across all three constraint tiers (`mandatory`, `rule`, `preference`) sorted highest severity first.

### 3. How did you handle single-resource brands vs multi-employee brands?
Because scheduling operates at the process level (`allocations -> Process[] -> requirement(process, date, holidays)`), single-resource brands naturally score massive coverage deficits (`+100` penalty per missing worker) whenever that sole owner takes a `WO` on an active operating day. The generator pushes those `WO`s to lower-demand days or relies on trained same-pod backup candidates, whereas multi-employee brands (both split-process and shared-process) distribute weekly offs across staggered weekdays so primary staff absorb routine absences internally.

### 4. What happens when an employee manages all processes for a brand but is unavailable on a required working day?
Marking `L` or `CO` (or manually toggling to `WO`) triggers `applyChange()`, which removes auto-generated covers for that unavailable slot, re-solves backups only for the affected dates, and diffs `validate()` before vs after. Every single-resource process owned by that employee whose `requirement > 0` surfaces an explicit `mandatory` `Coverage` issue (e.g. both CS and NDR for E15/Urban Weave) along with `suggestFixes()` ranking qualified same-brand / same-pod backups and same-week off-swaps that net-reduce total gaps.

### 5. How does the system handle conflicting requirements or insufficient staffing?
Constraints never silently drop or cancel out. Hard/physical impossibilities (`Allocation` missing staff or under-allocated below `maxNeed`, understaffed `Coverage` days, same-day `Night` shift clashes, broken `Cover` assignments) become `mandatory` issues with concrete process, employee, date, and deficit counts (`have/need`), blocking publishing unless an Ops Manager explicitly confirms an override modal. Soft violations (`Rule`: weekly-off quota missed, `> 6` consecutive days, overload, Night→Day turnaround; `Preference`: non-preferred off weekday) yield cleanly to mandatory client coverage and remain visible as categorized warnings.

### 6. Which parts did you automate vs leave under human control, and why?
Initial baseline generation, seeded weekly-off rotation, fairness tie-breaking, routine backup assignment, incremental post-change impact validation, and ranked repair suggestions are automated so managers never track 52 processes manually. Final manual overrides (`locked` cells), leave approvals (`L`/`CO`), cross-pod policy switches, accepting AI-proposed changes, choosing which backup/swap suggestion to apply, and force-publishing past unresolved mandatory issues remain explicitly human-triggered so client risk and accountability stay with operations leadership.

### 7. If the company doubled team and brand count, what would you change?
Our existing 120-employee benchmark (`tests/engine/scale120.test.ts`) already generates in `< 2 s`. At 200+ staff / 100+ brands, `optimise()` should move from full-month `validate()` calls inside the 60-evaluation hill-climb loop to incremental date-window validation and worker-thread / Web Worker execution (so UI interactions stay `< 16 ms` on the main thread), alongside server-backed multi-user optimistic locking and paginated/virtualized table rendering (`@tanstack/react-virtual`) in `RosterGrid`.

### 8. With one extra week, what would you improve first?
1. Move `optimise()` off the UI thread into a Web Worker with progress cancellation and true incremental delta validation so even 300+ employee rosters optimize in sub-second background passes.
2. Add multi-scenario side-by-side plan diffing (comparing two generated seeds or cover policies by fairness metrics before committing) and run full automated Playwright end-to-end tests + Lighthouse accessibility/contrast audits across Chrome, Firefox, and Safari viewports.
