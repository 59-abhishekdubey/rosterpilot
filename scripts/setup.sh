#!/usr/bin/env bash
# Phase 1 bootstrap. Run once from the project root: bash scripts/setup.sh
set -euo pipefail

if [ ! -f package.json ]; then
  # Scaffold Vite into a temp dir, then merge so docs/, .agents/, data/ are untouched.
  tmp="$(mktemp -d)"
  npm create vite@latest "$tmp/app" -- --template react-ts
  cp -n "$tmp/app/package.json" "$tmp/app/tsconfig"*.json "$tmp/app/vite.config.ts" "$tmp/app/index.html" . || true
  cp -rn "$tmp/app/src/." src/ 2>/dev/null || true
  rm -rf "$tmp"
fi

npm install
npm install zustand zod
npm install -D vitest @vitest/coverage-v8 prettier eslint typescript

# Add scripts (idempotent)
node -e '
const fs=require("fs");const p=JSON.parse(fs.readFileSync("package.json","utf8"));
p.scripts={...p.scripts,
 test:"vitest run", "test:watch":"vitest",
 typecheck:"tsc --noEmit -p tsconfig.app.json || tsc --noEmit",
 lint:"eslint .",
 check:"npm run typecheck && npm run test && npm run lint"};
fs.writeFileSync("package.json",JSON.stringify(p,null,2)+"\n");'

[ -f .env ] || cp .env.example .env
echo "Setup complete. Next: run the loop prompt in PROMPT.md (section 1)."
