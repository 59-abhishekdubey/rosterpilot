// Regenerates data/ fixtures from the single-file prototype's sample dataset.
// Usage: node scripts/export-sample.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'src/prototype/roster-manager.html'), 'utf8');
const js = html.match(/<script>([\s\S]*)<\/script>/)[1];

// Minimal DOM stubs so the prototype's init() can run headlessly.
const el = () => ({ set innerHTML(v) {}, get innerHTML() { return ''; }, style: {}, classList: { toggle() {}, add() {} }, value: '', focus() {}, setSelectionRange() {}, offsetWidth: 1, offsetHeight: 1 });
const g = globalThis;
g.document = { querySelector: el, addEventListener() {}, documentElement: { classList: { toggle() {}, add() {} } }, createElement: () => ({ click() {} }) };
g.localStorage = { getItem: () => null, setItem() {} };
g.window = g; g.innerWidth = 1200; g.innerHeight = 800; g.FormData = function () {};

const run = new Function(js + '\nreturn JSON.parse(JSON.stringify(S));');
const generated = run();
delete generated.generatedAt;

const input = { ...generated, roster: {}, covers: [], locked: {}, status: 'Draft', dirty: false };
writeFileSync(join(root, 'data/sample-2027-01.json'), JSON.stringify(input, null, 1));
writeFileSync(join(root, 'data/golden-prototype-output-2027-01.json'), JSON.stringify(generated, null, 1));
console.log('Wrote data/sample-2027-01.json and data/golden-prototype-output-2027-01.json');
