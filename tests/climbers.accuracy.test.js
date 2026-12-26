// Ivy and creepers up the houses (src/climbers.js): on the wall, clear of its windows, hanging together from one foot, the same on every phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIMB, CLIMBERS, Climbers, TRIMMED, climberGeometry, climberOf, hedgeOf, holesOf, onHedges, pressed } from '../src/climbers.js';
import * as THREE from '../vendor/three.module.min.js';
import { buildingMesh, mesh } from '../src/buildings.js';
import { PLACES, placeAt } from '../src/house-style.js';
import { COAT, BAY, paintBays } from '../src/facade-paint.js';
import { PLAN, bayOf } from '../src/facade-plan.js';
import { FALL } from '../src/autumn.js';
import { setSnow } from '../src/rain.js';

const ALPS = placeAt(46, 10), HILLS = placeAt(56.8, -5.1), ring = [[0, 0], [12, 0], [12, 8], [0, 8]];
const built = (place, id, o = {}, low) => { const b = { outer: ring, holes: [], h: 5.7, known: false, colour: null, id, ...o }; buildingMesh(b, 100, mesh(), place, low); return b; };
const many = (place, n, o, low) => Array.from({ length: n }, (_, i) => built(place, (i + 1) * 7919, o, low));
const grown = (place, n, o, low) => many(place, n, o, low).map((b) => [b, climberOf(b, place)]).filter(([, c]) => c);
const along = (b, wall, x, z) => { const r = b.ring, A = r[wall], B = r[(wall + 1) % r.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]); return { s: ((x - A[0]) * (B[0] - A[0]) + (z - A[1]) * (B[1] - A[1])) / L, L }; };

test('the same house has the same climber everywhere, and most houses have none', () => {
  let n = 0, all = 0; for (const p of PLACES) for (const b of many(p, 60)) { all++; const c = climberOf(b, p), again = climberOf(built(p, b.id), p); assert.deepEqual(c, again); if (c) n++; }
  assert.ok(n / all > 0.05 && n / all < 0.35, `${n / all}`);
});

test('stone and brick have it most, boards hardly ever, the desert, huts and churches never', () => {
  const share = {}; for (const p of PLACES) { for (const b of many(p, 250)) { const k = b.style.base ? b.style.base[0] : b.style.coat, s = share[k] ||= [0, 0]; if (p === 'desert') { assert.equal(climberOf(b, p), null); continue; } s[0]++; if (climberOf(b, p)) s[1]++; } }
  const of = (k) => share[k][1] / share[k][0]; assert.ok(share[COAT.STONE][0] > 60); assert.ok(of(COAT.STONE) > 0.3 && of(COAT.STONE) <= CLIMB.SHARE[COAT.STONE] + 0.08, `stone ${of(COAT.STONE)}`);
  for (const k of [COAT.SIDING, COAT.LOGS, COAT.BOARDS]) if (share[k] && share[k][0] > 60) assert.ok(of(k) < 0.12, `${k}: ${of(k)}`);
  const [b] = grown(HILLS, 60)[0]; assert.equal(climberOf({ ...b, church: true }, HILLS), null); assert.equal(climberOf({ ...b, style: { ...b.style, hut: true } }, HILLS), null);
});

test('every spray is on the outside of one wall, off its glass, between the ground and the eaves', () => {
  let n = 0; for (const p of [ALPS, HILLS, placeAt(44, -72)]) for (const [b, c] of grown(p, 150)) {
    const holes = holesOf(b, c.wall); assert.ok(c.at.length <= CLIMB.MOST);
    for (const [x, y, z, nx, nz, size] of c.at) {
      n++; const { s, L } = along(b, c.wall, x, z), out = Math.max(-x, x - 12, -z, z - 8); assert.ok(out > 0.02 && out < 0.25, `${out} m off the wall`); assert.ok(Math.abs(Math.hypot(nx, nz) - 1) < 1e-9);
      assert.ok(Math.max(-(x + nx), x + nx - 12, -(z + nz), z + nz - 8) > 1, 'it looks out'); assert.ok(s > 0 && s < L); assert.ok(y > b.base - 0.4 && y < Math.max(...(b.ends ? b.ends[c.wall] : [b.top, b.top])), `${y}`); assert.ok(size > 0.3 && size < 0.85);
      for (const [a, e, lo, hi] of holes) assert.ok(!(s > a && s < e && y > lo && y < hi), 'not over a window or a door');
    }
  }
  assert.ok(n > 3000, `${n}`);
});

test('the windows it keeps clear of are the ones painted on the wall', () => {
  const N = 256, bays = paintBays(N), glass = (l, x, y) => bays[(l * N * N + Math.floor(y / BAY.H * N) * N + Math.floor((x / BAY.W + 0.5) * N)) * 4 + 1] > 100; const seen = new Set();
  for (const p of PLACES) for (const b of many(p, 40)) for (let i = 0; i < 4; i++) {
    const S = b.style, w = b.bays(i), holes = holesOf(b, i), L = i % 2 ? 8 : 12, front = i === b.face, door = front ? Math.floor(S.seed / 251 * w.n) : 255;
    for (let j = 0; j < S.storeys; j++) for (let c = 0; c < w.n; c++) {
      const what = bayOf(b.plans[i], S.seed, door, c, j, S.ground < BAY.GARAGE); if (what > PLAN.OTHER || (j === 0 && front && (S.garage || c === door))) continue; const kind = j === 0 ? S.ground : what ? S.other : S.upper; seen.add(kind);
      for (let x = -1.45; x < 1.45; x += 0.06) for (let y = 0.1; y < BAY.H - 0.1; y += 0.06) if (glass(kind, x, y)) { const s = L / 2 + (c + 0.5 - w.n / 2) / w.k + x / (w.k * BAY.W), h = b.base + j * S.floor + y / BAY.H * S.floor; assert.ok(holes.some(([a, e, lo, hi]) => s > a - 0.06 && s < e + 0.06 && h > lo - 0.06 && h < hi + 0.06), `kind ${kind}: glass at ${x.toFixed(2)}, ${y.toFixed(2)}`); }
    }
  }
  assert.ok(seen.size >= 5, [...seen].join());
});

test('it hangs together: from any spray to the ground without a gap, also where the ground slopes', () => {
  let n = 0; for (const low of [undefined, [100, 98.4, 98.4, 100]]) for (const [b, c] of grown(HILLS, 200, {}, low)) {
    n++; const at = c.at, held = new Set(), next = []; const lowest = Math.min(...at.map((o) => o[1])); at.forEach((o, i) => { if (o[1] < lowest + 0.7) { held.add(i); next.push(i); } });
    for (let k = 0; k < next.length; k++) at.forEach((o, i) => { const q = at[next[k]]; if (!held.has(i) && Math.hypot(o[0] - q[0], o[1] - q[1], o[2] - q[2]) < CLIMB.HOLD + 0.15) { held.add(i); next.push(i); } });
    assert.equal(held.size, at.length); const G = b.low; assert.ok(lowest < (G ? Math.max(...G) : b.base) + 0.6, 'from the ground up');
  }
  assert.ok(n > 30, `${n}`);
});

test('none on a wall with a shop in it', () => {
  for (const [b, c] of grown(HILLS, 120)) { const other = climberOf({ ...b, trades: [{ i: c.wall }] }, HILLS); assert.ok(!other || other.wall !== c.wall); }
  const [b] = grown(HILLS, 120)[0]; assert.equal(climberOf({ ...b, trades: [0, 1, 2, 3].map((i) => ({ i })) }, HILLS), null);
});

test('a spray lies against its wall, the right way out; ivy keeps its leaves in fall, the others turn', () => {
  let ivy = 0, rest = 0; const m = new THREE.Matrix4(), v = new THREE.Vector3(), size = new THREE.Vector3();
  for (const [, c] of grown(HILLS, 150)) {
    const s = pressed(c); assert.equal(s.n, c.at.length); if (c.ivy) ivy++; else rest++;
    for (let i = 0; i < s.n; i++) { m.fromArray(s.mat, i * 16); const [x, y, z, nx, nz] = c.at[i]; v.setFromMatrixPosition(m); assert.ok(Math.hypot(v.x - x, v.y - y, v.z - z) < 1e-4); v.set(0, 0, 1).transformDirection(m); assert.ok(v.x * nx + v.z * nz > 0.8, 'faces out'); size.setFromMatrixScale(m); assert.equal(size.y > FALL.UPRIGHT * size.x, c.ivy); }
  }
  assert.ok(ivy > 5 && rest > 5); const g = climberGeometry(); g.computeBoundingBox(); assert.ok(g.boundingBox.max.z < 0.4 && g.index.count / 3 < 40);
});

test('drawn round the rider only, nearest first, as many as the phone can take; under the snow only the ivy', () => {
  const list = many(HILLS, 500).map((b, i) => { const x = (i % 25) * 18, z = Math.floor(i / 25) * 14; return built(HILLS, b.id, { outer: ring.map(([a, c]) => [a + x, c + z]) }); }), root = new THREE.Group(), C = new Climbers(root);
  const run = (x, z) => { for (let k = 0; k < 400; k++) C.update(list, HILLS, x, z, 0.5, 50); return C.mesh.count; }, far = (n) => { let d = 0; const a = C.mesh.instanceMatrix.array; for (let i = 0; i < n; i++) d = Math.max(d, Math.hypot(a[i * 16 + 12] - 200, a[i * 16 + 14] - 130)); return d; };
  for (const q of ['low', 'medium', 'high']) { C.setQuality(q); const n = run(200, 130); assert.ok(n > 60 && n <= CLIMBERS[q].N, `${q}: ${n}`); assert.ok(far(n) < CLIMBERS[q].R + 45); assert.equal(root.children.length, 1); }
  C.setQuality('high'); const all = run(200, 130); setSnow(1); try { const n = run(200, 130), want = list.filter((b) => C.sets.get(b) && C.sets.get(b).set); assert.ok(n > 0 && want.some((b) => !C.sets.get(b).set.ivy)); const a = C.mesh.instanceMatrix.array; for (let i = 0; i < n; i++) assert.ok(Math.hypot(a[i * 16 + 4], a[i * 16 + 5], a[i * 16 + 6]) > FALL.UPRIGHT * Math.hypot(a[i * 16], a[i * 16 + 1], a[i * 16 + 2])); } finally { setSnow(0); }
  assert.equal(run(200, 130), all); assert.equal(run(5000, 5000), 0); assert.equal(C.mesh.visible, false); C.setQuality(null); assert.equal(root.children.length, 0);
});

const HEDGE = { kind: 'hedge', H: 1.25, W: 0.7, colour: '#4c6130', runs: [[[0, 0], [2, 0], [4, 0], [6, 0]], [[10, 0], [10, 3], [12, 5]]] };
test('a hedge\'s leaves lie on its sides and its top, facing out, the same for everybody, and stop where the hedge does', () => {
  const ground = (x, z) => 50 + 0.1 * x, c = hedgeOf(HEDGE, 77, ground); assert.deepEqual(c, hedgeOf(HEDGE, 77, ground)); assert.ok(c.ivy, 'green all year'); let top = 0, left = 0, right = 0, low = 9;
  for (const [x, y, z, nx, nz, size, , , ny] of c.at) {
    assert.ok(Math.abs(Math.hypot(nx, ny, nz) - 1) < 1e-6); const h = y - ground(x, z); assert.ok(h > -0.15 && h < HEDGE.H + 0.2, `${h}`); low = Math.min(low, h); assert.ok(size > 0.3 && size < 0.8);
    if (x > 8) continue; assert.ok(x >= 0 && x <= 6); const out = Math.abs(z); assert.ok(out < HEDGE.W / 2 + 0.12); if (ny > 0.6) top++; else { assert.ok(out > HEDGE.W * 0.3, 'on its skin, not inside'); assert.ok(Math.sign(nz) === Math.sign(z), 'looks away from its middle'); if (z > 0) left++; else right++; }
  }
  assert.ok(top > 8 && left > 12 && right > 12, `${[top, left, right]}`); assert.ok(low < 0.35, 'down to the ground');
  const m = new THREE.Matrix4(), v = new THREE.Vector3(), s = pressed(c); for (let i = 0; i < s.n; i++) { v.set(0, 0, 1).transformDirection(m.fromArray(s.mat, i * 16)); const o = c.at[i]; assert.ok(v.x * o[3] + v.y * o[8] + v.z * o[4] > 0.85); }
  assert.equal(hedgeOf(HEDGE, 77, () => null), null, 'no ground yet, no leaves'); assert.ok(hedgeOf(HEDGE, 77, (x) => (x > 5 ? 90 : 50)).at.every(([x]) => x <= 4 || x > 9), 'none where it is too steep for the hedge');
});

test('hedges get their leaves round the rider, once the house and its garden are drawn, and only when something changed', () => {
  const root = new THREE.Group(), b = built(HILLS, 5), up = new Set(), G = { o: { up: (q) => up.has(q), ground: () => 100 }, plan: () => ({ ...HEDGE, runs: [Array.from({ length: 60 }, (_, i) => [i * 2, -9])] }) }; b.rect = {}; const C = new Climbers(root, onHedges(() => G)); C.setQuality('low');
  const run = (x, z, n = 40) => { for (let k = 0; k < n; k++) C.update([b], HILLS, x, z, 0.5, 50); return C.mesh.count; };
  assert.equal(run(6, -5), 0); up.add(b); const n = run(6, -5); assert.ok(n > 40 && n <= TRIMMED.LEVELS.low.N, `${n}`); const a = C.mesh.instanceMatrix.array; for (let i = 0; i < n; i++) assert.ok(Math.hypot(a[i * 16 + 12] - 6, a[i * 16 + 14] + 5) < TRIMMED.LEVELS.low.R + 8.01);
  const v = C.mesh.instanceMatrix.version; run(6.5, -5); assert.equal(C.mesh.instanceMatrix.version, v, 'nothing to send while nothing changed'); run(30, -5); assert.ok(C.mesh.instanceMatrix.version > v);
});
