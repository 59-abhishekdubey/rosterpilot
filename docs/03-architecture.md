# 03 — System Design

## Architecture
```mermaid
flowchart LR
  subgraph UI[src/ui — React]
    V[Views: roster grid · coverage · issues · changes · config CRUD]
    ST[(Zustand store: AppState)]
  end
  subgraph ENG[src/engine — pure TS]
    D[deriveBaseSchedule] --> W[placeWeeklyOffs] --> C[resolveCoverage] --> R[repair swaps] --> VA[validate]
    SG[suggestFixes]
    AC[applyChange → impact diff]
  end
  subgraph DOM[src/domain]
    T[types + Zod schema + dates]
  end
  subgraph AI[src/ai — optional]
    NL[NL change → Operation] 
    EX[Issue explanation]
  end
  V <--> ST
  ST --> ENG
  ENG --> T
  AI --> ENG
  ST <--> LS[(localStorage / JSON import-export)]
```

## Core principle: calendar ≠ schedule
- **Process.operating calendar** says on which dates the client needs coverage (`days[]` of weekday + `phOff`).
- **Employee schedule** is *derived*: working on a date if any allocated process operates; otherwise automatic off (`PH` if holiday, else `WO`). Leaves override. Weekly offs are then *placed* on days where the employee would otherwise work, scored to protect coverage.

## Data models (`src/domain/types.ts`)
```ts
type Status = 'W' | 'WO' | 'PH' | 'L' | 'CO';
type Shift = 'Day' | 'Evening' | 'Night';
type Severity = 'mandatory' | 'rule' | 'preference' | 'info';

interface Pod       { id: string; name: string; leadId: string | null }
interface Brand     { id: string; name: string; podId: string }
interface Calendar  { days: number[];              // 0=Sun..6=Sat the process operates
                      phOff: boolean }             // closed on public holidays
interface Process   { id: string; brandId: string; name: string; calendar: Calendar;
                      minStaff: number;
                      dayMin: Record<number, number>;   // weekday override
                      dateMin: Record<string, number>;  // 'YYYY-MM-DD' override
                      shift: Shift }
interface Employee  { id: string; name: string; podId: string;
                      weeklyOffs: number;           // per full week
                      preferredOffDays: number[];   // soft
                      allocations: string[] }       // process ids (many-to-many)
interface Holiday   { date: string; name: string }
interface Leave     { employeeId: string; date: string; type: 'L' | 'CO' }
interface CoverAssignment { employeeId: string; date: string; processId: string;
                            origin: 'auto' | 'manual' }
interface Settings  { maxLoad: number; maxConsecutive: number; allowCrossPod: boolean }

interface AppState  { schemaVersion: 1; month: string;           // 'YYYY-MM'
                      pods: Pod[]; brands: Brand[]; processes: Process[];
                      employees: Employee[]; holidays: Holiday[]; leaves: Leave[];
                      roster: Record<string, Status>;            // key "E01|2027-01-14"
                      locked: Record<string, true>;              // manual edits
                      covers: CoverAssignment[];
                      carryOverStreaks?: Record<string, number>;
                      settings: Settings; status: 'Draft' | 'Published';
                      publishOverrideConfirmed?: boolean }

interface Issue { id: string; severity: Severity; category: string;
                  title: string; detail: string;
                  processId?: string; employeeId?: string;
                  dates?: { date: string; have: number; need: number }[];
                  suggestions?: Fix[] }
type Fix = { kind: 'cover'; employeeId; processId; date }
         | { kind: 'swapOff'; employeeId; from: string; to: string }
         | { kind: 'manual'; hint: string };
```
Fixture: `data/sample-2027-01.json` (input) uses prototype JSON keys (`pod.lead`, `brand.pod`, `process.cal`, `employee.pod`/`prefOff`/`assign`, `leave.e`/`d`, `settings.crossPod`, omitted `schemaVersion`). `src/domain/schema.ts` normalizes these aliases into the canonical `AppState` shape above on parse so fixtures and `scripts/export-sample.mjs` outputs load seamlessly.

## Engine contract (`src/engine/index.ts`)
```ts
generate(state: AppState, seed?: number): AppState          // pure; keeps locked cells
validate(state: AppState): Issue[]                          // sorted mandatory→info
requirement(p: Process, date: string): number               // dateMin > dayMin > minStaff, 0 if closed
suggestFixes(state, processId, date): Fix[]                 // backups + off swaps, ranked
applyChange(state, op: Operation): { next: AppState; newIssues: Issue[]; resolved: Issue[] }
type Operation = SetStatus | AddLeave | RemoveLeave | SetMinStaff | AssignCover | SwapOff
```

### Algorithm (deterministic, explainable)
1. **Base schedule** — per employee/day: leave → `L/CO` (immutable, wins even over `locked`); locked → keep; else `W` if any allocated process operates, else `PH`/`WO`.
2. **Weekly-off placement** — per Mon–Sun week, per employee, quota = round(daysInWeek × weeklyOffs/7) minus `WO` already present (`CO` does not consume `WO` quota). Process employees in a deterministic month-seeded rotated order (not fixed ID order). Choose the day with the lowest penalty: `100 × coverage deficit` (remaining colleagues on that process vs requirement) `− 25 if preferred weekday` `+ 4 × pod-mates already off` `+ 14 × forward drift from last week's off (keeps streak ≤ 6)`; ties by monthly PH/cover fairness then employee id.
3. **Coverage resolution** — for each (process, day) short of requirement, rank candidates: working that day, not already on that process, shift-compatible (`Day + Evening` allowed; `Night` incompatible with any other shift same day), load < `maxLoad`; prefer same brand → same pod → other pod (if `allowCrossPod`) → lowest load → fewest monthly backup covers (`preference` fairness). Assign as `CoverAssignment`.
4. **Repair (Phase 4/5)** — for gaps remaining: try swapping a weekly off within the same week (net gap reduction), then bounded local search (hill-climb / simulated annealing, seeded) minimising `W_m·mandatory + W_r·rule + W_p·preference`.
5. **Validate** — produce `Issue[]` by tier; unresolved mandatory issues block publishing unless explicitly confirmed by the Operations Manager (`publishOverrideConfirmed`).

### Constraint tiers
| Tier | Examples | Behaviour |
|---|---|---|
| Mandatory | coverage ≥ requirement on operating days; process has staff; no Night/other same-day clash; broken cover; `L/CO` leaves immutable | never silently violated; blocks publish (override requires confirmation) |
| Rule | weekly-off quota (`CO` excluded); max consecutive; max load; Night → next-day Day rest | violated only to satisfy mandatory; reported |
| Preference | preferred off weekdays; off-day consistency; fair monthly holiday work & backup distribution | first to give way |

### Prototype weaknesses addressed in TypeScript engine
- Mutable in-place updates → pure functions + immutable `HistoryStack` (`applyChange`, `undoHistory`).
- Fixed-ID greedy ordering → month-seeded rotated order + PH/backup fairness tie-breaking (`placeWeeklyOffs`).
- No streak repair → `optimise()` + `streakRepair.ts` repairs consecutive streaks without worsening mandatory deficits.
- Unbalanced backup duty → fairness score (`fairness.ts`) + cover-count tie-breakers.
- Single-month blind spot → `carryOverStreaks` + `computeCarryOverStreaks`/`prepareNextMonth` carry trailing streaks across consecutive months.

## Handling changes
`applyChange` snapshots, applies the operation (leave, requirement, status edit), re-runs `resolveCoverage` + `validate` only for affected dates, and returns **new vs resolved issues**. UI shows the diff, `suggestFixes` per broken (process, day), and offers Undo.

## AI layer (optional, Phase 6)
`src/ai/` exposes `parseChangeRequest(text) → Operation[]` and `explainIssue(issue) → string`. Output is Zod-parsed, previewed via `applyChange` on a copy, and only applied on user confirmation. Calls go to `scripts/ai-proxy.mjs`.

## `src/` layout
```
src/
  domain/   types.ts  schema.ts  dates.ts  rng.ts
  engine/   index.ts  requirement.ts  base.ts  weeklyOff.ts  coverage.ts
            validate.ts  suggest.ts  change.ts  optimise.ts
  ui/       App.tsx  store.ts  views/{Roster,Coverage,Issues,Changes,Employees,Brands,Pods,Calendar,Settings}.tsx
            components/{Grid,Cell,Popover,Modal,Forms}.tsx  styles.css
  ai/       client.ts  prompts.ts  parse.ts
  prototype/roster-manager.html
tests/      mirrors src/ ; tests/fixtures/ for small hand-built cases
data/       sample-2027-01.json  golden-prototype-output-2027-01.json
```
