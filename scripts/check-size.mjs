// Fails the build when the JS a first visit downloads (entry + modulepreloaded chunks, gzip) exceeds the budget.
// Usage: node scripts/check-size.mjs [budgetKB]   (run after `pnpm build`)
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const budget = Number(process.argv[2] ?? process.env.SIZE_BUDGET_KB ?? 140);
const dist = new URL('../dist/', import.meta.url).pathname;
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const files = [...html.matchAll(/<(?:script[^>]*\ssrc|link[^>]*rel="modulepreload"[^>]*\shref)="([^"]+\.js)"/g)].map((m) => m[1].replace(/^.*?assets\//, 'assets/'));
if (!files.length) throw new Error('no scripts found in dist/index.html');

let total = 0;
const rows = files.map((f) => {
  const kb = gzipSync(readFileSync(join(dist, f)), { level: 9 }).length / 1024;
  total += kb;
  return [kb, f];
});
rows.sort((a, b) => b[0] - a[0]);
for (const [kb, f] of rows) console.log(`${kb.toFixed(1).padStart(7)} KB  ${f}`);
console.log(`${total.toFixed(1).padStart(7)} KB  first-load JS (gzip), budget ${budget} KB`);
if (total > budget) {
  console.error(`✗ over budget by ${(total - budget).toFixed(1)} KB`);
  process.exit(1);
}
console.log('✓ within budget');
