// The plan of a park that is kept on the device (src/plankeep.js): the same to the last number as one worked out anew, never one that another version of the
// code made, and no more of them than it should keep
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { PLANS, buffersOf, sumOf, codeOf, keyOf, copyOf, keep } from '../src/plankeep.js';
import { workOut, openSteps } from '../src/area.js';
import { staticGraph } from './preload.test.js';

const source = (f) => readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8');

test('a plan is kept under the code that made it: all of that code, as it is now', () => {
  const G = staticGraph('src/area.worker.js').map((f) => f.slice(4, -3)).filter((f) => f !== 'area.worker' && f !== 'plankeep');
  assert.deepEqual([...PLANS.FILES].sort(), G.sort(), 'PLANS.FILES: every file the worker works with');
  assert.equal(codeOf(PLANS.FILES.map(source)), PLANS.CODE, 'one of these files has changed: run node scripts/plan-code.mjs');
  const T = PLANS.FILES.map(source); assert.equal(codeOf(T.map((t) => t.replace(/\n/g, '\r\n'))), PLANS.CODE, 'however the lines end');
  for (let i = 0; i < T.length; i++) { const U = [...T]; U[i] = U[i].replace(/\d/, (d) => String((+d + 1) % 10)); assert.notEqual(codeOf(U), PLANS.CODE, `one digit in ${PLANS.FILES[i]}`); }
  assert.notEqual(codeOf([T[1], T[0], ...T.slice(2)]), PLANS.CODE); assert.deepEqual(sumOf(''), [0x811c9dc5, 0x9e3779b9]);
});

test('and under its file and its spot', () => {
  const keys = new Set([keyOf('abc', 1, 2), keyOf('abd', 1, 2), keyOf('abc', 1, 2.00001), keyOf('abc', 1.00001, 2), keyOf('abc', 1, 2, 'other'), keyOf('abcd', 1, 2)]); assert.equal(keys.size, 6); assert.equal(keyOf('abc', 1, 2), keyOf('abc', 1, 2));
  const many = new Set(); for (let i = 0; i < 20000; i++) many.add(keyOf(`{"way":${i}}`, 1, 2)); assert.equal(many.size, 20000);
});

test('what goes on the shelf is what went to the page, though that took its numbers with it', () => {
  const j = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/whistler.json.gz', import.meta.url)))), { say, send } = workOut(j.elements, 50.1, -122.95), own = buffersOf(say); assert.deepEqual(new Set(own), new Set(send)); assert.equal(own.length, new Set(send).size); const copy = copyOf(say, send), there = structuredClone(say, { transfer: send });
  assert.equal(say.line.length, 0, 'gone over'); assert.ok(copy.line.length > 1000); const back = structuredClone(copy); assert.deepEqual(back, there);
  const open = (s) => { const a = {}; for (const f of openSteps(s, a)) f(); return a; }, A = open(there), B = open(back), P = A.prepared, Q = B.prepared; assert.deepEqual(B.trails.map((t) => t.pts), A.trails.map((t) => t.pts)); assert.deepEqual(Q.featureList, P.featureList); assert.deepEqual(Q.ladders, P.ladders); assert.deepEqual(Q.mapped, P.mapped);
  for (const t of A.trails.slice(0, 200)) { const p = t.pts[t.pts.length >> 1], a = P.index.nearest(p.x + 2, p.z, 15), b = Q.index.nearest(p.x + 2, p.z, 15); assert.deepEqual([b.trail.id, b.seg, b.dist], [a.trail.id, a.seg, a.dist]); }
});

test('the last parks ridden are kept, no more than MOST', async () => {
  const M = new Map(), shelf = { put: async (k, plan, at) => { M.set(k, [plan, at]); }, drop: async (k) => { M.delete(k); }, list: async () => [...M].map(([k, v]) => [k, v[1]]) };
  for (let i = 0; i < PLANS.MOST + 3; i++) assert.equal(await keep(shelf, `park${i}`, { i }, i === 2 ? 1e6 : i), Math.min(i + 1, PLANS.MOST));
  assert.equal(M.size, PLANS.MOST); assert.deepEqual([...M.keys()].sort(), ['park2', 'park4', 'park5', 'park6', 'park7'], 'the one ridden again stays, the ones longest ago go'); assert.deepEqual(M.get('park7')[0], { i: 7 });
});
