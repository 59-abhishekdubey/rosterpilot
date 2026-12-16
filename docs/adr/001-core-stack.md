# ADR 001 — Core stack and scheduling approach

- **Status:** Accepted · 2026-12-09
- **Context:** Build a browser-only roster planner for 30+ employees that is *explainable*, deterministic, testable and quick to start. Solo developer, assessment-style timeline, local-only.

## Decisions
1. **TypeScript + Vite + React + Zustand + Zod + Vitest.** Strict types for the constraint domain, fast feedback loop, static deployable output.
2. **Pure, framework-free engine** in `src/engine` consuming/producing a serialisable `AppState`. Lets the engine move to a worker or server unchanged and keeps tests fast.
3. **Deterministic constructive algorithm + repair**, not a solver first:
   derive base schedule → greedy scored weekly-off placement → backup cover → swap repair → (later) seeded local search.
4. **Three constraint tiers** (mandatory > rule > preference) surfaced as typed `Issue`s; nothing is silently violated.
5. **AI is optional and non-authoritative** (NL change requests, explanations, rule interview). All AI output is Zod-parsed, previewed through the engine, and user-confirmed.
6. **No backend in MVP**; `localStorage` + JSON import/export. API keys never in the client; AI goes through a local proxy.
7. **Keep the single-file prototype** as an executable specification and demo.

## Alternatives considered
| Option | Pro | Con | Verdict |
|---|---|---|---|
| ILP/CP-SAT (OR-Tools WASM) up front | optimal, handles complex constraints | opaque, heavy, hard to explain "why", overkill for ~1,000 employee-days | Upgrade path if heuristic cannot reach 0 mandatory issues |
| LLM generates the roster | flexible | non-deterministic, can violate hard constraints, unverifiable | Rejected as decision-maker; allowed as proposer |
| Python/FastAPI engine | rich solver libs | needs backend, breaks "open and test" | Deferred |
| Plain JS single file | trivial to run | untyped, one 3k-line file, hard for agents to modify safely | Kept only as prototype |

## Consequences
- ✅ Transparent behaviour, reproducible bugs, golden-file tests.
- ✅ Same engine usable by UI, tests, scripts and (later) server.
- ⚠ Greedy placement can get stuck → mitigated by swap repair and Phase 6 local search; revisit this ADR if mandatory issues > 0 on realistic data.
- ⚠ No multi-user or server persistence until a later ADR.

## Revisit when
Employees > ~150, constraints include hourly shifts, or manager asks for "optimal" fairness guarantees.
