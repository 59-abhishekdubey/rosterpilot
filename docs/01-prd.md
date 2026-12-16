# 01 — Product Requirements: RosterPilot

## Problem
A CX/operations company runs support and operational processes (CS, Abandoned Cart Conversion, Retention, NDR, …) for many D2C brands. 30+ employees sit in pods under pod leads. ~80% of brands are handled by one person who owns every process of that brand; the rest have 2–3 people, usually on different processes, sometimes sharing one. Some processes run 365 days incl. Sundays and holidays, some skip holidays, some skip Sundays and holidays.

Each month the operations manager hand-builds a roster. One weekly off can leave a whole brand uncovered; one leave can ripple through several brands. Spreadsheets cannot see that. **RosterPilot solves the scheduling problem**: generate a valid roster, prove it covers every client commitment, and repair it quickly when things change.

## Personas
| Persona | Needs |
|---|---|
| **Operations manager** (primary) | Generate the month, see gaps before publishing, resolve changes fast, publish with confidence |
| **Pod lead** | See own pod's schedule and who is covering whom |
| **Employee** | See own working days, offs, holidays, leaves, cover duties |

## User flows
1. **Configure** — add pods, brands, processes (calendar + minimum staff + shift), employees, allocations, holidays, leaves/comp-offs. No code changes ever.
2. **Generate** — pick month → generate → draft roster with coverage matrix and issue list.
3. **Review** — switch scope (company / pod / brand / process / employee), inspect gaps, read the plain-language explanation for each issue.
4. **Edit** — click a cell to change status; system re-validates instantly and shows impact.
5. **Handle change** — mark leave or raise a brand's requirement → see exactly which brand/process/day broke → accept a proposed fix (backup or off-swap) or flag for manager.
6. **Publish** — blocked-by-default if mandatory issues remain (single-user Operations Manager may force-publish only via an explicit confirmation modal that records an override flag on the roster). Export CSV.

## Requirements (traceable to the assessment brief)
- **A. Master data** — ≥30 employees; multiple brands, processes, pods, leads; employees on multiple brands/processes; CRUD for all of it from the UI.
- **B. Working rules** — operating calendars: *365 days*, *daily except public holidays*, *Sundays & holidays off*, custom weekday sets; per-process minimum staffing with weekday and single-date overrides; per-employee weekly-off count and preferred days. Operating calendar ≠ employee schedule.
- **C. Generation** — monthly roster for everyone considering calendars, allocations, weekly offs, holidays, leaves, comp-offs, minimums, multi-brand load, preferences. Unsatisfiable requirements are reported, never silently violated.
- **D. Validation** — detect: process with no available staff; understaffing on a day; overlapping/incompatible shifts; weekly off or leave vs. coverage; cross-brand ripple of a change; rule and preference violations. Severity: mandatory > rule > preference.
- **E. Views & editing** — company, pod, brand, process, employee views; manual edits validated; manual edits survive regeneration.
- **F. Handling change** — leave/requirement change after generation → impact analysis + proposed resolutions without rebuilding the month.

## MVP scope (what "done" means)
Single-user, browser-only app; local persistence; sample dataset of 34 employees / 27 brands / 52 processes / 4 pods; deterministic engine; five views; issue list with fix suggestions; leave and requirement change flows with undo; CSV/JSON export; light/dark.

## Out of scope (explicitly)
Authentication & multi-user; backend/database; payroll/attendance integration; multi-month optimisation across month boundaries; hourly shift templates and break scheduling; mobile-native app; automatic notifications; real-time collaboration. (Revisit after MVP; some are in the roadmap's later phases.)

## Assumptions (editable; see also `.agents/skills/learn-roster-rules/corrections.md`)
1. Weeks are Mon–Sun; partial weeks prorate weekly offs: `round(days × weeklyOffs ÷ 7)`.
2. Default 1 weekly off/week/employee; configurable 0–3.
3. A day is a working day for an employee if ≥1 allocated process operates; otherwise it is an automatic off (weekly off or public holiday).
4. Shifts: Day, Evening, Night. Night is incompatible with any other shift for one person on the same day (`mandatory`). Day + Evening on the same day is allowed within `maxLoad`; Night followed by next-day Day is flagged as a `rule` warning.
5. Backup cover allowed from the same brand, then same pod, then other pods (toggle). Max load default 4 processes/person/day. Monthly backup-cover count and public-holiday work are balanced across eligible staff at the `preference` tier (tie-break by fewest this month + month-seeded rotation).
6. Max 6 consecutive working days (rule, not mandatory). Leading streak in a partial first week is not flagged.
7. Public-holiday work (`phOff=false`) earns comp-off credit (non-expiring monthly balance, display-only in MVP; `CO` requests are not blocked by zero balance). Taking `CO` is an extra approved off day and does **not** consume that week's `WO` quota.
8. Leaves (`L`) and comp-offs (`CO`) are approved immutable inputs and always win over derived work, weekly offs, and manual `locked` cells (only removable via `RemoveLeave`).

## Success criteria
- Sample month generates with **0 mandatory issues** in < 1 s on a laptop.
- A single leave on a dedicated-resource brand produces a visible gap and ≥1 proposed fix in < 100 ms.
- Same input → identical output (determinism).
- Manager can add a brand + process + employee and regenerate without touching code.
