#!/usr/bin/env bash
# RosterPilot final completion gate.
# Run from anywhere:  bash scripts/final-check.sh
# Exit code 0 only when there are zero FAILs. WARNs must be justified in writing.
#
# Usage (from the project root, after the build is finished):
#   bash scripts/final-check.sh
#
# Acceptance tests this script expects (names fixed so the check can find them):
#   tests/acceptance/sample.test.ts      generate data/sample-2027-01.json -> 0 mandatory issues, runs < 1 s
#   tests/acceptance/change-e15.test.ts  leave for E15 on 2027-01-13 -> exactly 2 new gaps (Urban Weave CS + NDR),
#                                        same-pod backup suggested, undo restores identical state
#   tests/acceptance/determinism.test.ts same seed twice -> identical output; locked cells and leaves preserved
set -u
cd "$(dirname "$0")/.."
LOG_CHECK="$(mktemp)"; LOG_BUILD="$(mktemp)"; trap 'rm -f "$LOG_CHECK" "$LOG_BUILD"' EXIT

FAIL=0; WARN=0
pass()    { printf '  \033[32m✓\033[0m %s\n' "$1"; }
fail()    { printf '  \033[31m✗\033[0m %s\n' "$1"; FAIL=$((FAIL+1)); }
warn()    { printf '  \033[33m!\033[0m %s\n' "$1"; WARN=$((WARN+1)); }
section() { printf '\n== %s\n' "$1"; }

# ---------------------------------------------------------------- 1. layout
section "1. Workspace layout"
for f in AGENTS.md PROMPT.md .env.example .gitignore \
  .agents/rules/code-style.md .agents/rules/architecture.md \
  .agents/skills/verify-feature/SKILL.md .agents/skills/engine-build-loop/SKILL.md \
  .agents/skills/learn-roster-rules/SKILL.md \
  .agents/agents/code-reviewer.md \
  docs/01-prd.md docs/02-tech-stack.md docs/03-architecture.md docs/04-roadmap.md docs/adr/001-core-stack.md \
  data/sample-2027-01.json; do
  [ -f "$f" ] && pass "$f" || fail "missing $f"
done
for d in src tests data scripts; do [ -d "$d" ] && pass "dir $d/" || fail "missing dir $d/"; done

# ---------------------------------------------------------------- 2. placeholders
section "2. No placeholders left in specs"
hits=$(grep -rniE '\[insert|\bTBD\b|\bTODO\b|\bFIXME\b|lorem ipsum' docs .agents AGENTS.md PROMPT.md 2>/dev/null | grep -v 'final-check' || true)
[ -z "$hits" ] && pass "no [Insert…]/TBD/TODO/FIXME in docs, .agents, AGENTS.md" || { fail "placeholders found:"; echo "$hits" | head -10; }

# ---------------------------------------------------------------- 3. production code exists
section "3. Production code present (not just the prototype)"
count_ts() { find "$1" -type f \( -name '*.ts' -o -name '*.tsx' \) 2>/dev/null | wc -l | tr -d ' '; }
for d in src/domain src/engine src/ui; do
  n=$(count_ts "$d"); [ "$n" -gt 0 ] && pass "$d has $n TypeScript files" || fail "$d has no TypeScript files"
done
for f in src/domain/types.ts src/domain/schema.ts src/domain/dates.ts src/domain/rng.ts \
  src/engine/index.ts src/engine/requirement.ts src/engine/base.ts src/engine/weeklyOff.ts \
  src/engine/coverage.ts src/engine/validate.ts src/engine/suggest.ts src/engine/change.ts; do
  [ -f "$f" ] || warn "expected module $f not found (fine if renamed, update docs/03-architecture.md)"
done
[ -f src/engine/optimise.ts ] || warn "src/engine/optimise.ts missing (Phase 6 optimisation not built, or document why it is deferred)"
[ -f src/prototype/roster-manager.html ] && pass "prototype kept as reference" || warn "prototype removed (ok if intentional)"

# ---------------------------------------------------------------- 4. roadmap
section "4. Roadmap complete"
open=$(awk '/^## Backlog/{exit} /^- \[ \]/{print}' docs/04-roadmap.md)
if [ -z "$open" ]; then pass "every roadmap item before Backlog is ticked"; else fail "unticked roadmap items:"; echo "$open" | sed 's/^/      /'; fi
bl=$(awk '/^## Backlog/{f=1;next} f&&/^- /{print}' docs/04-roadmap.md | grep -v '(empty)' || true)
[ -z "$bl" ] && pass "backlog empty" || { warn "backlog has items: resolve or defer in writing"; echo "$bl" | sed 's/^/      /'; }
if [ -f docs/05-final-check.md ]; then
  g=$(awk '/^## 6\./{f=1;next} /^## /{f=0} f&&/^- \[ \]/{print}' docs/05-final-check.md)
  [ -z "$g" ] && pass "release gate in docs/05-final-check.md fully ticked" || { fail "release gate items still open:"; echo "$g" | sed 's/^/      /'; }
  k=$(awk '/^## 4\./{f=1;next} /^## /{f=0} f&&/^- \[ \]/{print}' docs/05-final-check.md | wc -l | tr -d ' ')
  [ "$k" -eq 0 ] && pass "no open 'known gaps'" || warn "$k known gaps still unchecked in docs/05-final-check.md"
fi

# ---------------------------------------------------------------- 5. purity and layering
section "5. Engine purity and layer boundaries"
chk() { # label, pattern, dir
  local out; out=$(grep -rnE "$2" "$3" --include='*.ts' --include='*.tsx' 2>/dev/null || true)
  [ -z "$out" ] && pass "$1" || { fail "$1"; echo "$out" | head -5 | sed 's/^/      /'; }
}
if [ -d src/engine ]; then
  chk "engine: no React/DOM/network"          "from ['\"]react|document\.|window\.|localStorage|fetch\(|XMLHttpRequest" src/engine
  chk "engine: no Math.random/Date.now/new Date()" "Math\.random|Date\.now|new Date\(\)" src/engine
  chk "engine: does not import ui or ai"      "from ['\"](\.\./)+(ui|ai)|from ['\"]@/(ui|ai)" src/engine
fi
[ -d src/domain ] && chk "domain: imports nothing from engine/ui/ai" "from ['\"](\.\./)+(engine|ui|ai)|from ['\"]@/(engine|ui|ai)" src/domain
[ -d src/ui ] && chk "ui: no deep imports into engine internals" "from ['\"](\.\./)+engine/|from ['\"]@/engine/" src/ui

# ---------------------------------------------------------------- 6. secrets
section "6. Secrets and hygiene"
grep -qE '^\.env$' .gitignore && pass ".env is git-ignored" || fail ".env not in .gitignore"
s=$(grep -rE 'sk-ant-[A-Za-z0-9_-]{10,}' . --exclude-dir=node_modules --exclude-dir=.git --exclude='.env' 2>/dev/null || true)
[ -z "$s" ] && pass "no API keys in repo" || fail "possible API key committed"
if git rev-parse --git-dir >/dev/null 2>&1; then
  git ls-files --error-unmatch .env >/dev/null 2>&1 && fail ".env is tracked by git" || pass ".env not tracked"
else warn "not a git repository yet (run git init and commit before submitting)"; fi

# ---------------------------------------------------------------- 7. tests
section "7. Automated tests"
tf=$(find tests -type f \( -name '*.test.ts' -o -name '*.test.tsx' \) 2>/dev/null | wc -l | tr -d ' ')
[ "$tf" -gt 0 ] && pass "$tf test files" || fail "no test files under tests/"
for t in tests/acceptance/sample.test.ts tests/acceptance/change-e15.test.ts tests/acceptance/determinism.test.ts; do
  [ -f "$t" ] && pass "$t" || fail "missing acceptance test $t (see the header of scripts/final-check.sh)"
done
[ -f tests/acceptance/change-e15.test.ts ] && { grep -q 'E15' tests/acceptance/change-e15.test.ts && grep -q '2027-01-13' tests/acceptance/change-e15.test.ts && pass "change test targets E15 on 2027-01-13" || warn "change-e15 test does not mention E15 / 2027-01-13"; }
[ -f tests/acceptance/sample.test.ts ] && { grep -qi 'mandatory' tests/acceptance/sample.test.ts && pass "sample test asserts on mandatory issues" || warn "sample test never mentions mandatory issues"; }

# ---------------------------------------------------------------- 8. toolchain gates
section "8. Toolchain gates (typecheck, test, lint, build)"
if [ -f package.json ]; then
  if npm run check --silent >"$LOG_CHECK" 2>&1; then pass "npm run check"; else fail "npm run check failed (tail below)"; tail -15 "$LOG_CHECK" | sed 's/^/      /'; fi
  if grep -q '"build"' package.json; then
    if npm run build --silent >"$LOG_BUILD" 2>&1; then pass "npm run build"; else fail "npm run build failed"; tail -10 "$LOG_BUILD" | sed 's/^/      /'; fi
  else warn "no build script"; fi
else
  fail "no package.json (Phase 1 scaffold not done: run scripts/setup.sh)"
fi

# ---------------------------------------------------------------- summary
printf '\n==============================\n'
printf 'FAIL: %s   WARN: %s\n' "$FAIL" "$WARN"
cat <<'EOF'

Manual checks this script cannot do (tick them in docs/05-final-check.md):
  [ ] Browser: PRD flows 1-6 work end to end (configure, generate, review, edit, handle change, publish/export)
  [ ] Browser: Chrome + one of Safari/Firefox, and a phone-width pass
  [ ] code-reviewer subagent returned APPROVE on the final diff
  [ ] Docs describe the code as it is (architecture, roadmap, ADRs, corrections.md)
  [ ] AI layer off: app behaves identically (or AI is documented as deferred)
  [ ] You can explain, without notes, the breakdown, data model and scheduling logic
EOF
[ "$FAIL" -eq 0 ] && { echo; echo "RESULT: mechanical gate PASSED (finish the manual list above)."; exit 0; } || { echo; echo "RESULT: NOT COMPLETE."; exit 1; }
