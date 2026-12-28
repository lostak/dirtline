// The evening's light on the ground (src/lightfield.js): it comes from the windows that are painted lit and from the street lamps where they
// stand, falls as light from such things does, stops at houses, and the shader is told what the field says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from '../vendor/three.module.min.js';
import { GLOW, GLOW_GLSL, GLOW_R, GLOW_G, EveningLight, LightField, glowAt, installLightField, lampLight, meets, windowGlow, windowsOf } from '../src/lightfield.js';
import { GroundGrid, NMAX, TREE_TEX, TSH, installTreeShade } from '../src/treeshade.js';
import { installTerrainShade } from '../src/terrainshade.js';
import { installHouseShade } from '../src/houseshade.js';
import { buildingMesh, mesh } from '../src/buildings.js';
import { PLACES, placeAt } from '../src/house-style.js';
import { LIT, windowNumber } from '../src/house-trim.js';
import { BAY } from '../src/facade-paint.js';
import { PLAN, PLANS } from '../src/facade-plan.js';
import { OPENINGS } from '../src/reveal.js';
import { STREET } from '../src/street.js';

const ALPS = placeAt(46, 10), box = (x, z, w = 12, d = 8) => [[x, z], [x, z + d], [x + w, z + d], [x + w, z]];
const built = (place, id, outer = box(0, 0), h = 5.7, more = {}) => { const b = { id, outer, holes: [], h, known: true, ...more }, M = mesh(); buildingMesh(b, 100, M, place, outer.map(() => 100)); b.M = M; return b; };
// what the wall's shader paints at (x, y, z): { cell, kind, rnd, shop } (written again from src/buildings.js, from the triangles alone)
function paintedAt(M, x, y, z) {
  const P = M.pos; for (let i = 0; i < P.length / 3; i += 3) {
    const A = [0, 1, 2].map((k) => [P[(i + k) * 3], P[(i + k) * 3 + 1], P[(i + k) * 3 + 2]]), u = A[1].map((v, k) => v - A[0][k]), v = A[2].map((q, k) => q - A[0][k]), w = [x, y, z].map((q, k) => q - A[0][k]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], N = Math.hypot(...n); if (N < 1e-9 || Math.abs(dot(w, n) / N) > 0.01 || Math.abs(n[1]) / N > 0.01) continue;
    const uu = dot(u, u), uv = dot(u, v), vv = dot(v, v), wu = dot(w, u), wv = dot(w, v), D = uu * vv - uv * uv, a = (vv * wu - uv * wv) / D, b = (uu * wv - uv * wu) / D; if (a < -1e-6 || b < -1e-6 || a + b > 1 + 1e-6) continue;
    const at = (from, k) => from[i * 4 + k] + (from[(i + 1) * 4 + k] - from[i * 4 + k]) * a + (from[(i + 2) * 4 + k] - from[i * 4 + k]) * b, fx = at(M.fac, 0), fy = at(M.fac, 1), k = M.fac[i * 4 + 2], fh = Math.abs(M.fac[i * 4 + 3]), [coat, upper, other, ground] = M.sty.slice(i * 4, i * 4 + 4), [door, way, seed, wide] = M.win.slice(i * 4, i * 4 + 4), high = M.col[i * 4 + 3] % 128; if (!wide) continue;
    const q = [fx * k + wide / 2, fy / fh], c = q.map(Math.floor), plan = way >> 4; let role = 0; const own = c[0] === door, c0 = c[0] - (door > 254 ? 0 : door);
    if (plan < PLANS.length && c[1] >= 0 && (c[1] > 0 || ground < BAY.GARAGE)) { const X = (((seed & 1 ? -c0 : c0) + PLAN.DOOR) % PLAN.W + PLAN.W) % PLAN.W, Y = c[1] < PLAN.H ? c[1] : PLAN.H - 2 + c[1] % 2; role = +PLANS[plan][Y * PLAN.W + X]; if (role === PLAN.STAIR && !(c[1] === 0 && own) && high > 1.5) { q[1] -= PLAN.HALF; c[1] = Math.floor(q[1]); if (c[1] > high - 1.5) role = PLAN.BLANK; } }
    const m = (s) => ((s % 251) + 251) % 251, h1 = m(seed + c[0] * 37 + c[1] * 101), h2 = m(h1 * h1 + c[0] * 11 + c[1] * 5 + 527), isDoor = c[1] === 0 && own; let kind = role === PLAN.STAIR ? BAY.SMALL : role === PLAN.FRENCH ? BAY.FRENCH : c[1] === 0 ? ground : role === PLAN.OTHER ? other : upper; if (isDoor) kind = way % 16; kind = Math.min(kind, BAY.SHOP);
    if (q[0] < 0 || q[0] > wide || q[1] < 0 || q[1] > high || (role === PLAN.BLANK && !isDoor)) return null; const shop = kind >= BAY.ENTRY, o = OPENINGS[kind];
    const X = (q[0] - c[0] - 0.5) * BAY.W, Y = (q[1] - c[1]) * BAY.H, glass = o && Math.min(...(o[4] ? [-1, 1] : [1]).map((s) => Math.abs(X - s * o[0]))) < o[2] && Math.abs(Y - o[1]) < o[3];
    return { kind, shop, glass: !!glass, rnd: (h2 + 0.5) / 251 * (shop ? 0.4 : 1) };
  }
  return undefined;
}

test('light comes from windows that are there, and just when their lamp is painted on', () => {
  let n = 0, lit = 0, stairs = 0; for (const p of PLACES) for (let i = 0; i < 25; i++) for (const b of [built(p, (i + 1) * 7919), built(p, (i + 1) * 104729, box(0, 0, 18, 11), 9)]) for (const w of windowsOf(b)) {
    const q = paintedAt(b.M, w.x, w.y, w.z); if (q === undefined) continue;   // (behind the edge of a gable or the like)
    assert.ok(q && q.glass, `house ${b.id} ${p.name}: no window at ${[w.x, w.y, w.z].map((v) => v.toFixed(2))} ${JSON.stringify(q)}`); assert.ok(Math.abs(q.rnd - w.n) < 1e-9, `house ${b.id}: ${q.rnd} ${w.n}`); n++; if (w.n < LIT) lit++; if (q.kind === BAY.SMALL) stairs++;
    // it looks out of the house
    assert.ok(Math.abs(Math.hypot(w.nx, w.nz) - 1) < 1e-9); const c = b.outer.reduce((s, r) => [s[0] + r[0] / 4, s[1] + r[1] / 4], [0, 0]); assert.ok((w.x - c[0]) * w.nx + (w.z - c[1]) * w.nz > 0);
  }
  assert.ok(n > 3000 && stairs > 50, `${n} ${stairs}`); assert.ok(Math.abs(lit / n - LIT) < 0.05, `${lit / n}`);
});

test('a shop\'s front too: every window of it, as high as the street before it', () => {
  for (const low of [100, 101.3]) for (let id = 1; id < 30; id++) {
    const outer = box(0, 0, 16, 9), t = { i: 1, s: 0, w: 3, room: 12, kind: 'shop', id: id * 31, name: 'X' }, b = { id, outer, holes: [], h: 9, known: true, trades: [t], wall: 1 }, M = mesh(); buildingMesh(b, 100, M, ALPS, outer.map(() => low)); b.M = M;
    const all = windowsOf(b).filter((w) => w.shop); assert.equal(all.length, b.bays(1).n); for (const w of all) { const q = paintedAt(M, w.x, w.y, w.z); assert.ok(q && q.shop && q.glass, `${id} ${JSON.stringify(q)}`); assert.ok(Math.abs(q.rnd - w.n) < 1e-9); assert.ok(w.y > low + 0.8 && w.y < low + 2.6, `${w.y - low}`); }
  }
});

test('the street lamps hang where the light says, and light the ground as a lamp does', () => {
  assert.equal(GLOW.LAMP.H, STREET.LAMP.H); assert.ok(Math.abs(GLOW.LAMP.OUT - STREET.LAMP.ARM - 0.14) < 1e-9);
  assert.deepEqual(lampLight(0)[0], 1); const { H, REACH } = GLOW.LAMP; let was = 2; for (let r = 0; r <= REACH; r += 0.5) { const [on, by] = lampLight(r * r); assert.ok(on < was && on >= 0 && by >= 0); was = on; }
  for (const r of [1, 3, 6]) assert.ok(Math.abs(lampLight(r * r)[0] - H ** 3 / (H * H + r * r) ** 1.5) < 1e-9, 'one over the distance squared, at its slant'); assert.ok(lampLight(REACH * REACH)[0] < 1e-9);
});

test('a window\'s light on the ground is that of a shining pane, added up over the pane', () => {
  // light from a pane 1.5 m by 1.3 m, its middle 1.7 m up, on the ground (d out, l along): the sum over its small pieces of cos cos / r2
  const sum = (d, l) => { let s = 0; const N = 40; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = l - ((i + 0.5) / N - 0.5) * 1.5, h = 1.7 + ((j + 0.5) / N - 0.5) * 1.3, r2 = d * d + a * a + h * h; s += d * h / (r2 * r2); } return s / (N * N); };
  for (const [d, l] of [[0.6, 0], [1, 0], [1, 1.5], [2, 0.5], [3, 2], [4, 0]]) { const g = windowGlow(d, l, 1.7)[0], s = sum(d, l); assert.ok(Math.abs(g / s - 1) < 0.2, `${d} ${l}: ${g} ${s}`); }
  assert.deepEqual(windowGlow(-1, 0, 1.7), [0, 0], 'none behind it'); assert.deepEqual(windowGlow(GLOW.WINDOW.REACH, 0, 1.7).map((v) => +v.toFixed(9)), [0, 0]);
});

test('no light goes through a house, but the wall it falls on has it', () => {
  assert.ok(Math.abs(meets(-2, 4, 6, 4, [box(0, 0)]) - 0.25) < 1e-9); assert.equal(meets(-2, -1, 6, -1, [box(0, 0)]), 1); assert.equal(meets(-5, 4, -1, 4, [box(0, 0)]), 1);
  const F = new LightField(128, 0.5, -32, -32), h = { ring: box(3, -4, 3, 8), x0: 3, x1: 6, z0: -4, z1: 4 }; F.lamp({ x: -GLOW.LAMP.OUT, z: 0, dx: 1, dz: 0 }, [h]);
  const open = (x, z) => lampLight(x * x + z * z); for (const [x, z] of [[2, 1], [-4, 3], [1, -7]]) { const s = F.sample(x, z), o = open(x, z); assert.ok(Math.abs(s[0] - o[0]) < 0.02 && Math.abs(s[1] - o[1]) < 0.02, `${x} ${z}: ${s} ${o}`); }
  assert.ok(Math.abs(F.sample(3, 0)[1] / open(3, 0)[1] - 1) < 0.03, 'on the wall'); assert.ok(F.sample(7, 0)[0] === 0 && F.sample(8, 1)[1] === 0, 'behind it'); assert.ok(F.sample(5, 0)[0] === 0);
});

test('up and down, and which side of a thing is lit', () => {
  const F = new LightField(256, 0.5, -64, -64), G = new GroundGrid(65, 2, -64, -64); G.h.fill(100); F.lamp({ x: -GLOW.LAMP.OUT, z: 0, dx: 1, dz: 0 }, []);
  assert.ok(Math.abs(glowAt(F, G, 0, 100, 0) - 1) < 0.02); assert.equal(glowAt(F, G, 0, 100 + GLOW.HIGH[1], 0, 0), 0); assert.equal(glowAt(F, G, 0, 100 + GLOW.TOP[1], 0, 1), 0, 'not on top of a sunshade'); assert.equal(glowAt(F, G, 900, 100, 0), 0);
  const to = glowAt(F, G, 5, 101, 0, 0, [-1, 0]), off = glowAt(F, G, 5, 101, 0, 0, [1, 0]), side = glowAt(F, G, 5, 101, 0, 0, [0, 1]); assert.ok(to > 2.5 * off && side > off && side < to, `${to} ${side} ${off}`);
  assert.ok(Math.abs(glowAt(F, G, 5, 100, 0, 1, [-1, 0]) - glowAt(F, G, 5, 100, 0, 1, [1, 0])) < 1e-9, 'the ground has no side');
});

test('the ground under a lift station is lit too, less by each lamp than under a street lamp, once the lift stands', () => {
  const lines = new Map(), at = [{ x: 0, z: 0 }, { x: 2, z: 0 }], world = { ground: () => 100, buildings: { list: [], built: 1 }, street: { plans: new Map() }, liftLines: { lines, *lamps() { if (lines.size) yield* at; } } }, E = new EveningLight(null); let now = 0;
  const go = () => { for (let k = 0; k < 3000; k++) E.update(world, 0, 0, 1, (now += 16)); };
  go(); assert.equal(E.field ? E.field.lights : 0, 0); lines.set(1, {}); go(); assert.equal(E.field.lights, 2);
  for (const [x, z] of [[0, 0], [1, 3], [-5, 2]]) { const want = at.reduce((s, l) => s + lampLight((x - l.x) ** 2 + (z - l.z) ** 2)[0], 0) * GLOW.STATION; assert.ok(Math.abs(E.at(x, 100, z) - want) < 0.03, `${x} ${z}: ${E.at(x, 100, z)} ${want}`); }
  assert.ok(GLOW.STATION < 1 && 2 * GLOW.STATION <= 1); lines.clear(); go(); assert.equal(E.field.lights, 0, 'and dark again without it');
});

test('the driver: evenings only, a slice a frame, the texture holds what the field says', () => {
  const flat = () => 100, list = []; for (let i = 0; i < 40; i++) list.push(built(ALPS, (i + 1) * 7919, box((i % 8) * 26 - 100, Math.floor(i / 8) * 26 - 60)));
  const lamp = (x, z) => ({ x, y: 100, z, dx: 1, dz: 0 }), world = { ground: flat, buildings: { list, built: 1 }, street: { plans: new Map([[1, { lamps: [lamp(0, -20), { ...lamp(3, 0), y: null }] }], [2, null]]) } }, E = new EveningLight(null); let now = 0, frames = 0;
  const go = (x, z, lit = 1) => { E.update(world, x, z, lit, (now += 16)); for (let k = 0; k < 20000 && E.job; k++) { frames++; E.update(world, x, z, lit, (now += 16)); } for (let k = 0; k < 200; k++) E.update(world, x, z, lit, (now += 16)); };
  go(0, 0, 0); assert.equal(E.builds, 0); assert.equal(GLOW_R[3], 0, 'off by day'); go(0, 0, GLOW.ON - 0.01); assert.equal(E.builds, 0);
  go(0, 0); assert.equal(E.builds, 1); assert.ok(frames > 5); assert.ok(Math.abs(GLOW_R[3] - GLOW.POWER) < 1e-5); assert.ok(TREE_TEX.occ.layerUpdates.has(GLOW.LAYER) && TREE_TEX.ground.layerUpdates.has(GLOW.LAYER));
  const lit = list.reduce((s, b) => s + windowsOf(b).filter((w) => w.n < LIT).length, 0); assert.equal(E.field.lights, lit + 1, 'every lit window and the one lamp that stands');
  const px = TREE_TEX.occ.image.data.subarray(NMAX * NMAX * 2 * GLOW.LAYER), v = E.field.v; for (let k = 0; k < v.length; k += 997) assert.ok(Math.abs((px[k] / 255) ** 2 - Math.min(1, v[k])) < 0.005); assert.ok(E.at(GLOW.LAMP.OUT, 100, -20) > 0.95);
  assert.ok(Math.abs(GLOW_R[0] - E.field.x0) < 1e-3 && Math.abs(1 / GLOW_R[2] - GLOW.N * GLOW.CELL) < 1e-3); assert.ok(Math.abs(GLOW_G[0] + TSH.GCELL / 2 - E.field.x0) < 1e-3); assert.equal(GLOW_G[3], 100);
  go(10, 0); assert.equal(E.builds, 1, 'a few metres on'); go(GLOW.N * GLOW.CELL * GLOW.MOVE + 2, 0); assert.equal(E.builds, 2); world.buildings.built++; now += GLOW.WAIT; go(40, 0); assert.equal(E.builds, 3, 'a house was built'); go(40, 0, 0.5); assert.ok(E.builds === 4 && Math.abs(GLOW_R[3] - GLOW.POWER / 2) < 1e-5 && E.field.lights < lit, 'fewer and weaker as it gets light');
  go(5000, 0); assert.equal(GLOW_R[3], 0, 'nothing about'); go(0, 0); go(0, 0, 0); assert.equal(E.field, null); assert.equal(GLOW_R[3], 0);
});

test('every lit material asks for it, only while it is on, with the same numbers', async () => {
  installTerrainShade(THREE); installTreeShade(THREE); installHouseShade(THREE); installLightField(THREE); assert.equal(installLightField(THREE), false);
  const L = THREE.ShaderChunk.lights_fragment_begin; assert.equal(L.split('eveningLight( treeWP').length, 2); assert.ok(L.indexOf('vec3 treeWP') < L.indexOf('eveningLight(') && L.indexOf('irradiance *= treeSS.y') < L.indexOf('if ( glowR.w > 0.0 )'), 'not dimmed by the crowns over it');
  for (const v of [...GLOW.COLOR, ...GLOW.HIGH, ...GLOW.TOP, GLOW.EDGE, GLOW.SIDE.DARK, GLOW.SIDE.FULL, GLOW.SIDE.STEP]) assert.ok(GLOW_GLSL.includes(v.toFixed(3)), `${v}`); assert.equal(THREE.ShaderLib.lambert.uniforms.glowR.value, GLOW_R); assert.equal(TREE_TEX.occ.image.depth, 3);
  assert.equal(windowNumber(7, 1, 2)[0], (() => { const m = (s) => s % 251, a = m(7 + 37 + 202), b = m(a * a + 11 + 10 + 527); return (b + 0.5) / 251; })());
  const street = await readFile(new URL('../src/street.js', import.meta.url), 'utf8'); assert.ok(!/lamp pool/.test(street), 'no second pool painted over it');
});
