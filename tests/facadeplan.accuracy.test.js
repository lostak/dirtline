// Which bay of a house has which window (src/facade-plan.js), settled by wave function collapse (scripts/bake-plans.mjs): the rules hold in every plan, the file is what the solver makes,
// and the shader reads the plan the way the rest of the game does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLAN, PLANS, planFor, bayOf, landing } from '../src/facade-plan.js';
import { all, fits, TILES } from '../scripts/bake-plans.mjs';
import { collapse } from '../scripts/wfc.mjs';
import { BAY, paintBays } from '../src/facade-paint.js';
import { buildingMesh, mesh } from '../src/buildings.js';
import { firstDeck } from '../src/shopfront.js';
import { PLACES } from '../src/house-style.js';
const { W, H, DOOR, PLAIN, OTHER, STAIR, FRENCH, BLANK } = PLAN, at = (p, x, y) => +p[y * W + ((x % W) + W) % W];
const kinds = PLAN.KINDS.flatMap(([k, n]) => Array(n).fill(k)), box = (id, w, d, h) => ({ outer: [[0, 0], [w, 0], [w, d], [0, d]], holes: [], h, known: false, colour: null, id });

test('the file holds what the solver makes, no two alike', () => { assert.deepEqual([...PLANS], all()); assert.equal(PLANS.length, kinds.length); assert.ok(PLANS.length <= PLAN.NONE); assert.equal(new Set(PLANS).size, PLANS.length); });

test('the solver: neighbours fit in every grid it gives, what is asked for stands, and the impossible is said so', () => {
  const tiles = [{ sides: ['a', 'b', 'a', 'b'] }, { sides: ['b', 'a', 'b', 'a'] }, { sides: ['a', 'a', 'a', 'a'] }, { sides: ['b', 'b', 'a', 'a'] }];
  for (let seed = 1; seed < 30; seed++) { const r = collapse({ w: 7, h: 5, tiles, seed, only: (x, y, t, i) => x !== 3 || y !== 2 || i === 3 }); assert.ok(r); assert.equal(r.cells[2 * 7 + 3], 3); for (let y = 0; y < 5; y++) for (let x = 0; x < 7; x++) { const t = tiles[r.cells[y * 7 + x]].sides; if (x < 6) assert.equal(t[1], tiles[r.cells[y * 7 + x + 1]].sides[3]); if (y < 4) assert.equal(t[2], tiles[r.cells[y * 7 + x + 7]].sides[0]); } }
  assert.equal(collapse({ w: 2, h: 1, tiles: [{ sides: ['a', 'a', 'a', 'b'] }], tries: 3 }), null);
  assert.ok(!fits(STAIR, BLANK, 1) && !fits(STAIR + '', PLAIN + '', 2) && fits(PLAIN + '', FRENCH + 'low', 2)); assert.equal(TILES.length, 9);
});

test('in every plan: stairs from the bottom to the top, no two blank stretches side by side, other windows never one alone, balcony doors only where balconies are', () => {
  PLANS.forEach((p, k) => {
    const n = [0, 0, 0, 0, 0]; assert.equal(p.length, W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = at(p, x, y), r = at(p, x + 1, y); n[v]++; if (v === STAIR) for (let j = 0; j < H; j++) assert.equal(at(p, x, j), STAIR);
      assert.ok(!((v === STAIR || v === BLANK) && (r === STAIR || r === BLANK)), `${k}: ${x} ${y}`); if (v === OTHER && y > 0 && y < H - 1) assert.ok(at(p, x, y - 1) === OTHER || at(p, x, y + 1) === OTHER);
      if (v === FRENCH) { assert.equal(kinds[k], 'deck'); assert.ok(y >= 1 && y <= PLAN.DECKS); for (let j = 1; j <= PLAN.DECKS; j++) assert.equal(at(p, x, j), FRENCH); }
    }
    if (kinds[k] === 'front' || kinds[k] === 'deck') for (let y = 0; y < H; y++) for (let x = 1; x < W / 2; x++) assert.equal(at(p, DOOR - x, y), at(p, DOOR + x, y), 'a front is the same to both sides of its door');
    if (kinds[k] === 'deck') for (let j = 1; j <= PLAN.DECKS; j++) assert.equal(at(p, DOOR, j), FRENCH); if (kinds[k] === 'front') for (let j = 0; j < H; j++) assert.notEqual(at(p, DOOR, j), BLANK);
    if (kinds[k] === 'side') assert.ok(n[BLANK] + n[STAIR] >= 14); if (kinds[k] === 'small') assert.equal(n[BLANK] + n[STAIR] + n[FRENCH], 0); assert.ok(n[PLAIN] > 40);
  });
});

test('a built house: balcony doors exactly on the storeys with a balcony, small walls keep all their windows, and every wall says its plan', () => {
  let decks = 0, stairs = 0, houses = 0, few = 0;
  for (const place of PLACES) for (let q = 0; q < 60; q++) {
    const b = box((q + 1) * 7919, 6 + (q % 9) * 2, 7 + (q % 4) * 3, 3 + (q % 5) * 2.8), M = mesh(); buildingMesh(b, 100, M, place); const S = b.style, deck = firstDeck(b); if (S.hut) { assert.ok(b.plans.every((p) => p === PLAN.NONE)); continue; } houses++;
    for (let i = 0; i < 4; i++) {
      const n = b.bays(i).n, door = i === b.face ? Math.floor(S.seed / 251 * n) : 255, row = (j) => Array.from({ length: n }, (_, c) => bayOf(b.plans[i], S.seed, door, c, j, S.ground < BAY.GARAGE)); if (!n) continue;
      const rows = Array.from({ length: S.storeys }, (_, j) => row(j)), french = rows.map((r) => r.filter((v) => v === FRENCH).length);
      french.forEach((v, j) => { if (i === b.face && deck === 1 && j >= 1 && j <= PLAN.DECKS) { assert.ok(v >= 1, 'a door onto the balcony'); decks++; } else assert.equal(v, 0, `a door onto nothing: wall ${i}, storey ${j}`); });
      if (n < 3) for (const r of rows) assert.ok(r.every((v) => v !== BLANK && v !== STAIR)); if (rows.flat().includes(STAIR)) stairs++; for (const r of rows) if (r.every((v) => v === BLANK || v === STAIR)) few++;
    }
    // each corner of each wall carries that wall's plan
    const said = new Set(); for (let o = 0; o < M.win.length; o += 4) if (M.win[o + 3] && M.fac[o + 3] > 0) said.add(M.win[o + 1] >> 4); for (const i of [0, 1, 2, 3]) if (b.bays(i).n) assert.ok(said.has(b.plans[i])); assert.ok(M.win.every((v) => v >= 0 && v <= 255));
  }
  assert.ok(houses > 300 && decks > 60 && stairs > 60, `${houses} ${decks} ${stairs}`); assert.equal(few, 0);
});

test('the shader reads the same: its sum written out in short numbers, from the dots of the texture', () => {
  const N = 256, px = paintBays(N), o = BAY.COUNT * N * N * 4, f = Math.fround, mod = (a, b) => f(a - f(b * Math.floor(f(a / b))));
  for (let plan = 0; plan < 16; plan++) for (let seed = 0; seed < 251; seed += 7) for (const door of [255, 0, 3, 11]) for (let c = 0; c < 22; c++) for (let j = 0; j < 12; j++) for (const free of [true, false]) {
    let role = 0; if (plan < PLANS.length && (j > 0.5 || free)) { const c0 = c - (door > 254 ? 0 : door), x = Math.trunc(mod((mod(seed + 0.5, 2) > 1 ? -c0 : c0) + DOOR + 0.5, W)), y = j < PLAN.DECKS + 0.5 ? j : 1 + Math.floor(mod(j - 0.5, PLAN.DECKS)); role = px[o + (Math.trunc(plan * H + y + 0.01) * N + x) * 4]; }
    if (role !== bayOf(plan, seed, door, c, j, free)) assert.fail(`${[plan, seed, door, c, j, free, role]}`);
  }
  assert.equal(planFor(5, 0, 0, true, false), PLAN.NONE); for (let s = 0; s < 251; s++) for (let i = 0; i < 9; i++) { assert.equal(kinds[planFor(s, i, 6, true, true)], 'deck'); assert.equal(kinds[planFor(s, i, 6, true, false)], 'front'); assert.equal(kinds[planFor(s, i, 6, false, false)], 'side'); assert.equal(kinds[planFor(s, i, 2, true, false)], 'small'); }
  const src = readFileSync(new URL('../src/buildings.js', import.meta.url), 'utf8'); for (const t of ['mod((mod(vWin.z + 0.5, 2.0) > 1.0 ? -c0 : c0) + ${PLAN.DOOR}.5, ${PLAN.W}.0)', 'y = cell.y < ${PLAN.DECKS + 0.5} ? cell.y : 1.0 + floor(mod(cell.y - 0.5, ${PLAN.DECKS}.0));', 'texelFetch(bayMap, ivec3(int(x), int(plan * ${PLAN.H}.0 + y + 0.01), ${BAY.COUNT}), 0).r * 255.0 + 0.5']) assert.ok(src.includes(t), t);
});

test('a stairwell\'s window sits on a landing: none half under the roof, none half way up a house of one storey', () => {
  assert.deepEqual([0, 1, 2].map((j) => landing(j, 3)), [PLAN.HALF, PLAN.HALF, -1]); assert.equal(landing(0, 1), 0); assert.deepEqual([landing(0, 2), landing(1, 2)], [PLAN.HALF, -1]);
});
