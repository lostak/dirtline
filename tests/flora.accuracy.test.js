// Wildflowers by region (src/flora.js) and how src/grass.js plants them, near and farther off
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { FLORA, LATE, ROCKIES, floraAt, floraName } from '../src/flora.js';

globalThis.document ||= { createElement: () => ({ getContext: () => null }) };
const { FLOWERS, Grass, patchOf, RINGS, BEYOND } = await import('../src/grass.js'), THREE = await import('../vendor/three.module.min.js');
const spots = readdirSync(new URL('../data/trails/', import.meta.url)).filter((f) => f.endsWith('.json')).map((f) => { const j = JSON.parse(readFileSync(new URL('../data/trails/' + f, import.meta.url), 'utf8')); return [f.slice(0, -5), j.lat, j.lon]; });
const world = (o = {}) => ({ tintAt: () => [96, 120, 60], coverAt: () => [96, 120, 60], canopyAt: () => 0, ground: () => 100, normal: () => ({ x: 0, y: 1, z: 0 }), terrain: { has: () => true }, index: { nearest: () => null }, ...o });
const sown = (w, far = 0, n = 6) => { const g = new Grass({ add() {}, remove() {} }, far); g.q = { ...(far ? BEYOND : RINGS).medium }; const out = []; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out.push(g.buildChunk(w, i, j)); return out; };

test('every park has the flowers of where it is', () => {
  const at = Object.fromEntries(spots.map(([id, lat, lon]) => [id, floraName(lat, lon)]));
  for (const [region, ids] of Object.entries({ butte: ['crestedbutte'], chaparral: ['laguna'], cape: ['stellenbosch'], japan: ['fujimi'], rockies: ['mammoth', 'trestle', 'keystone', 'bigsky', 'sunvalley', 'kickinghorse', 'sunpeaks', 'parkcity', 'angelfire'], coast: ['whistler', 'squamish', 'northshore', 'bend'], desert: ['moab', 'sedona', 'fruita'], east: ['killington', 'kingdom', 'mtstanne', 'thunder'], south: ['pisgah', 'snowshoe', 'bentonville'], alps: ['morzine', 'chatel', 'leogang', 'saalbach', 'lenzerheide', 'livigno', 'les2alpes'], south_eu: ['finale'], north_eu: ['winterberg', 'bpw', 'fortwilliam'], australia: ['thredbo', 'derby'], zealand: ['queenstown', 'rotorua'] })) for (const id of ids) assert.equal(at[id], region, id);
  assert.equal(new Set(Object.values(at)).size, Object.keys(FLORA).length, 'no region without a park');
});
test('each has several kinds in at most four shapes (a draw call each), all of them known; autumn has fewer, of the late ones', () => {
  for (const [k, r] of Object.entries(FLORA)) {
    const [a, b] = r.box ? [(r.box[0] + r.box[1]) / 2, (r.box[2] + r.box[3]) / 2] : [45.3, -111.4], S = floraAt(a, b), A = floraAt(a, b, true); if (floraName(a, b) === k) assert.deepEqual(S.species.map((s) => s[0]), r.of);
    for (const f of [S, A]) for (const [name, c, h, shape] of f.species) { assert.match(c, /^#[0-9a-f]{6}$/, name); assert.ok(h > 0.1 && h < 0.8 && FLOWERS.SHAPES.includes(shape), name); }
    assert.ok(S.species.length >= 4 && new Set(S.species.map((s) => s[3])).size <= 4, k); assert.ok(A.species.length && A.species.every((s) => s[4] === 1), k); assert.ok(Math.abs(A.much / S.much - LATE) < 1e-9);
  }
  assert.deepEqual(FLOWERS.SPECIES, ROCKIES);
});
test('what is planted is what grows there, as much of it as said, and fewer in autumn', () => {
  const count = (cs) => cs.reduce((s, c) => s + c.fn, 0), base = count(sown(world(), 0, 16)), alps = floraAt(46.2, 6.7), full = sown(world({ flora: alps }), 0, 16), late = sown(world({ flora: floraAt(46.2, 6.7, true) }), 0, 16);
  assert.ok(Math.abs(count(full) / base / alps.much - 1) < 0.2, `${count(full) / base} for ${alps.much}`); assert.ok(Math.abs(count(late) / count(full) / LATE - 1) < 0.3, `${count(late) / count(full)}`);
  const seen = new Set(); for (const c of full) for (let k = 0; k < c.fn; k++) { const v = c.fcol[4 * k + 3], sp = alps.species[v & 31], C = new THREE.Color(sp[1]); seen.add(sp[0]); assert.equal(FLOWERS.SHAPES[v >> 5], sp[3]); assert.ok(Math.abs(c.fcol[4 * k] / C.r - c.fcol[4 * k + 1] / C.g) < 1e-3); } assert.equal(seen.size, alps.species.length);
});
test('farther off the same patches are in the same colours: no more clumps than before, lower than the grass, and none in shade or on a lawn', () => {
  const alps = floraAt(46.2, 6.7), none = sown(world({ flora: { ...alps, much: 0 } }), 1), W = sown(world({ flora: alps }), 1), near = new Map(); let spots = 0, right = 0, all = 0;
  for (const c of sown(world({ flora: alps }), 0, 12)) for (let k = 0; k < c.fn; k++) { const p = patchOf(c.fmat[16 * k + 12], c.fmat[16 * k + 14]).join(); near.has(p) || near.set(p, new Set()); near.get(p).add(c.fcol[4 * k + 3] & 31); }
  W.forEach((c, q) => { assert.equal(c.n, none[q].n); for (let k = 0; k < c.n; k++) { all++; if (Math.abs(c.col[3 * k] - none[q].col[3 * k]) < 1e-9 && Math.abs(c.col[3 * k + 2] - none[q].col[3 * k + 2]) < 1e-9) continue; spots++; assert.ok(c.mat[16 * k + 5] <= none[q].mat[16 * k + 5] + 1e-9); const [x, z] = [c.mat[16 * k + 12], c.mat[16 * k + 14]]; if (x < 185 && z < 185 && x > 3 && z > 3 && near.has(patchOf(x, z).join())) right++; else if (x > 185 || z > 185 || x < 3 || z < 3) right++; } });
  const want = FLOWERS.SHARE * alps.much * FLOWERS.FAR.SHARE[1]; assert.ok(Math.abs(spots / all / want - 1) < 0.25, `${spots / all} for ${want}`); assert.ok(right > spots * 0.97, `${right} of ${spots}`);
  for (const o of [{ canopyAt: () => 0.5 }, { mown: () => true }]) { const a = sown(world({ flora: alps, ...o }), 1, 3), b = sown(world({ flora: { ...alps, much: 0 }, ...o }), 1, 3); a.forEach((c, i) => assert.deepEqual(c.col, b[i].col)); }
});
