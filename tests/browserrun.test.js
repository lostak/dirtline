// The browser checks are shared out over GitHub's machines (tests/browser/run.mjs): every one of them runs, once, and no machine gets much more than another.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { CHECKS, shares } from './browser/run.mjs';

test('no browser check is left out, by hand or by sharing them out', () => {
  const there = readdirSync(new URL('./browser/', import.meta.url)).filter((f) => f.endsWith('.smoke.mjs')).map((f) => f.slice(0, -10)).sort(); assert.deepEqual(Object.keys(CHECKS).sort(), there);
  for (const n of [1, 2, 3, 4, 5]) { const s = shares(n); assert.equal(s.length, n); assert.deepEqual(s.flat().sort(), there); const t = s.map((l) => l.reduce((a, k) => a + CHECKS[k], 0)); assert.ok(Math.max(...t) - Math.min(...t) < 60, `${t}`); }
  const yml = readFileSync(new URL('../.github/workflows/test.yml', import.meta.url), 'utf8'), parts = JSON.parse(/part: (\[.*\])/.exec(yml)[1]), n = Number(/PART: \$\{\{ matrix\.part \}\}\/(\d)/.exec(yml)[1]); assert.deepEqual(parts, Array.from({ length: n }, (_, i) => i + 1), 'every share has its machine');
});
