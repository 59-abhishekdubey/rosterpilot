# Prompts to drive the build (paste into Google Antigravity)

The workspace is spec-driven: agents read `AGENTS.md` → docs → roadmap, and work in a loop with task-specific skills (one Claude, folders of instructions, examples and a clear definition of done; it checks its own work and saves corrections back into the skill).

---
## 0. Kickoff (first session — approve the specs, no code yet)
```
Read AGENTS.md, then docs/01-prd.md, 02-tech-stack.md, 03-architecture.md,
04-roadmap.md and docs/adr/001-core-stack.md.

1. Summarise the product, the constraint tiers and the engine pipeline in 10 lines.
2. Run the `learn-roster-rules` skill: interview me with 3–5 questions about anything
   ambiguous (shifts, comp-off rules, fairness, who may override). Give a recommended
   default for each so I can answer "ok".
3. Record my answers in corrections.md and the docs. Do NOT write application code yet.
Stop when the docs are consistent and say "specs ready".
```

## 1. The build loop (use for every slice)
```
Use the `engine-build-loop` skill. Read AGENTS.md and docs/04-roadmap.md, take the
first unchecked item of the current phase and run:
PLAN → TEST FIRST → IMPLEMENT → VERIFY (verify-feature skill) → REVIEW (code-reviewer
subagent) → RECORD. Port behaviour from src/prototype/roster-manager.html but make it
pure and typed. Stop after RECORD and show me the verify report. Do not start the next item.
```

## 2. Engine design prompt (Phase 2–4: the scheduling logic)
The solution deliberately **combines approaches**; each has a job:
| Approach | Role in RosterPilot |
|---|---|
| **Deterministic scheduling** | Derive employee days from process calendars, place weekly offs by scoring, assign backup cover, validate. Always the source of truth. |
| **Optimisation** | Seeded local search / swap repair that minimises `W_m·mandatory + W_r·rule + W_p·preference`; later optionally a CP solver. |
| **AI-assisted** | Proposes: natural-language change requests → typed `Operation`s, plain-language explanations, rule interviews. Never writes state; the validator decides. |

```
You are implementing the RosterPilot engine in src/engine (pure TypeScript, no DOM, no
randomness except the seeded RNG). Follow docs/03-architecture.md exactly.

Implement in this order, one slice per loop iteration:
  requirement → deriveBaseSchedule → placeWeeklyOffs → resolveCoverage → validate →
  suggestFixes → applyChange → optimise.

Hard rules:
- Operating calendar of a process ≠ working schedule of an employee (schedule is derived).
- Mandatory (coverage, allocation, shift clash, broken cover) > rule (weekly-off quota,
  max consecutive days, max load) > preference +(preferred off days, consistency, fairness).
- Never emit an invalid roster silently: every violation is an Issue with a plain-language
  explanation and, where possible, ranked Fix suggestions (backup cover or weekly-off swap).
- Locked (manual) cells and leaves are never overwritten. Same input → same output.
- Improve on the prototype's known weaknesses listed in docs/03-architecture.md.

Acceptance on data/sample-2027-01.json: 0 mandatory issues; E15 on leave 2027-01-13
creates exactly 2 gaps (Urban Weave CS + NDR) with same-pod backups; undo restores state.
```
