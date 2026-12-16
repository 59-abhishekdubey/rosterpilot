# 02 — Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Language | **TypeScript 5 (strict)** | Constraint logic is easy to get subtly wrong; types make states like `'W'|'WO'|…` unrepresentable-when-invalid. Same language for engine and UI. |
| Build / dev | **Vite** | Instant dev server, zero-config TS, static output deployable anywhere (fits "open a file and use it"). |
| UI | **React 18** | Grid with 35×31 cells and many derived views benefits from memoised components; large ecosystem for later phases. |
| State | **Zustand** | One serialisable store, tiny API, easy snapshot/undo, no boilerplate. |
| Validation | **Zod** | Parse untrusted JSON (import, localStorage, AI output) into typed data; schema doubles as docs. |
| Tests | **Vitest** | Native to Vite, fast, TS-first; table-driven tests for the engine. |
| Lint/format | **ESLint + Prettier** | Consistent style for agents and humans. |
| Persistence | **localStorage** (MVP) → **IndexedDB** (Phase 7) | Local-only constraint; JSON export/import as the portable format. |
| Styling | Plain CSS variables (zinc palette, Inter) | Minimal, themeable, no runtime cost. Design reference: shadcn/ui-style tokens (copy the look, not the library). |
| Optimisation | Hand-written greedy + local search (Phase 5) | Problem size (≈1,000 employee-days) is small; transparent and explainable. A CP solver (OR-Tools WASM) is an upgrade path, see ADR 001. |
| AI (optional) | **Anthropic Claude API** via local proxy | Natural-language change requests, plain-language issue explanations, rule interview. Never authoritative. |

## Not chosen (and why)
- **Next.js / SSR** — no server needed; adds deployment surface.
- **A database / backend** — out of scope for MVP; keeps the "directly testable" goal.
- **Component libraries (MUI, Ant)** — heavy, hard to keep minimal.
- **Pure ILP/CP first** — opaque for managers ("why did it do that?") and overkill at this size; start explainable, add a solver only if greedy+repair cannot hit 0 mandatory issues.

## Environment
Node ≥ 20, npm ≥ 10. Browsers: current Chrome, Edge, Safari, Firefox.

## Prototype
`src/prototype/roster-manager.html` is a complete single-file reference (UI + engine). The production code ports its behaviour into typed modules; the prototype stays as an executable spec and demo.
