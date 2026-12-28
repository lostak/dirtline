// Graveyards (src/graves.js): out of the map's tiles, laid out the same for everybody, everything inside the wall, the paths clear, and a rider runs into a stone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { makeFrame, latToPx, lonToPx } from '../src/geo.js';
import { GRAVE, STYLES, styleOf, clipTile, gravesFromTile, planYard, graveAt, eachGrave, eachPath, onPath, depthIn, planWall, buildGrave, buildFence, Graves } from '../src/graves.js';
import { mesh, facadeGeometry } from '../src/buildings.js';

const box = (w, d, x = 0, z = 0) => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];
const yard = (ring, id = 77, open = ring.map(() => false)) => planYard({ id, ring, open }), all = (p, S = STYLES.alps, r = 500) => { const L = []; eachGrave(p, S, ...p.c, r, (g) => L.push(g)); return L; };
const area = (R) => Math.abs(R.reduce((s, a, i) => { const b = R[(i + 1) % R.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;

test('out of the map: a cemetery where it lies, as big as it is, cut at the edge of its tile and open there', () => {
  const Z = 14, lat = 47.4, lon = 12.7, X = Math.floor(lonToPx(lon, Z) / 256), Y = Math.floor(latToPx(lat, Z) / 256), F = makeFrame(lat, lon), E = 4096, m = 40075016 * Math.cos(lat * Math.PI / 180) / 2 ** Z / E;
  const sq = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]], of = (cls, ...geom) => ({ type: 3, tags: { class: cls }, geom });
  const got = gravesFromTile({ landuse: { extent: E, features: [of('cemetery', sq(1000, 1200, 200)), of('cemetery', sq(-60, 300, 160)), of('pitch', sq(2000, 2000, 200)), of('cemetery', sq(3000, 3000, 2))] } }, Z, X, Y, F);
  assert.equal(got.length, 2); assert.ok(Math.abs(area(got[0].ring) / (200 * m) ** 2 - 1) < 0.02); assert.ok(got[0].open.every((o) => !o));
  assert.ok(Math.abs(area(got[1].ring) / (100 * m * 160 * m) - 1) < 0.02, 'only what lies in this tile'); assert.equal(got[1].open.filter(Boolean).length, 1);
  assert.deepEqual(gravesFromTile({}, Z, X, Y, F), []); assert.deepEqual(clipTile([[-5, -5], [-1, -5], [-1, -1]], 10).ring, []);
});

test('rows of graves inside the edge, off the paths and clear of one another; the same whoever asks and from wherever', () => {
  for (const [ring, S] of [[box(60, 40), STYLES.alps], [box(24, 18), STYLES.riviera], [[[0, 0], [50, 0], [50, 20], [20, 20], [20, 60], [0, 60]], STYLES.west]]) {
    const p = yard(ring), L = all(p, S), a = area(ring); assert.ok(L.length > a / 12 && L.length < a / (GRAVE.ROW * GRAVE.NEXT), `${L.length} on ${a} m2`);
    for (const g of L) { assert.ok(depthIn(p, g.x, g.z) >= GRAVE.IN); assert.ok(S.kinds[g.kind] > 0); assert.ok(g.h > 0 && g.h < 1.8); }
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) assert.ok(Math.hypot(L[i].x - L[j].x, L[i].z - L[j].z) > 1.05);
    const near = []; eachGrave(p, S, p.c[0] + 6, p.c[1] - 4, 9, (g) => near.push(g)); assert.ok(near.length > 3); for (const g of near) assert.deepEqual(L.find((q) => q.id === g.id), g);
    const own = (g) => { const X = g.x - p.c[0], Z = g.z - p.c[1]; return [X * p.u[0] + Z * p.u[1], X * p.v[0] + Z * p.v[1]]; }; for (const g of L) assert.ok(!onPath(p, ...own(g), 0.2)); let paths = 0; eachPath(p, ...p.c, 300, (a0, a1, b0, b1) => { paths++; assert.ok(onPath(p, (a0 + a1) / 2, (b0 + b1) / 2, 0.01)); }); assert.ok(paths > 5);
  }
  const big = yard(box(400, 300)), n = all(big).length; assert.ok(n < 0.8 * 120000 / 1000 * all(yard(box(40, 25))).length, 'a big one is part lawn');
});

test('how they are kept goes by the place', () => {
  assert.equal(styleOf('alps'), STYLES.alps); assert.equal(styleOf('nowhere'), STYLES.west); for (const S of Object.values(STYLES)) assert.ok(Math.abs(Object.values(S.kinds).reduce((a, b) => a + b) - 1) < 1e-9);
  const share = (S, f) => { const L = all(yard(box(110, 80)), S); return L.filter(f).length / L.length; }; assert.ok(Math.abs(share(STYLES.alps, (g) => g.kind === 'iron') - 0.36) < 0.05); assert.ok(share(STYLES.alps, (g) => g.bed) > 0.8); assert.ok(share(STYLES.west, (g) => g.bed) < 0.12);
});

test('the wall goes all the way round but for the gate, and not where the next tile goes on', () => {
  const p = yard(box(60, 40)), { walls, gate } = planWall(p), L = walls.reduce((s, w) => s + Math.hypot(w[2] - w[0], w[3] - w[1]), 0); assert.ok(gate); assert.ok(Math.abs(Math.hypot(gate.at[0][0] - gate.at[1][0], gate.at[0][1] - gate.at[1][1]) - GRAVE.GATE) < 1e-6); assert.ok(Math.abs(L - (200 - GRAVE.GATE)) < 1e-6, `${L}`);
  const mid = [(gate.at[0][0] + gate.at[1][0]) / 2, (gate.at[0][1] + gate.at[1][1]) / 2], X = mid[0] - p.c[0], Z = mid[1] - p.c[1]; assert.ok(onPath(p, X * p.u[0] + Z * p.u[1], X * p.v[0] + Z * p.v[1], 0.1), 'the gate is where a path goes out');
  const cut = planWall(yard(box(60, 40), 77, [true, false, false, false])); assert.ok(cut.walls.every((w) => Math.abs(w[1] + 20) > 0.01 || Math.abs(w[3] + 20) > 0.01));
});

test('every stone is closed, stands in the ground and is as high as it says; from afar it costs less', () => {
  const p = yard(box(110, 80)); for (const S of Object.values(STYLES)) for (const kind of Object.keys(S.kinds)) {
    const g = all(p, S).find((q) => q.kind === kind), size = (near, snow) => { const M = mesh(); buildGrave(M, p, S, g, 100, near, snow); const G = facadeGeometry(M); G.computeBoundingBox(); return { n: M.pos.length / 9, b: G.boundingBox, M }; }, a = size(true, false), b = size(false, false), c = size(true, true);
    assert.ok(b.n <= a.n && c.n <= a.n && a.n < 230, `${kind} ${a.n}`); assert.ok(a.b.min.y < 100 && a.b.max.y - 100 < Math.max(g.h + 0.45, 0.5) && a.b.max.y - 100 > g.h * 0.9, `${kind}: ${a.b.max.y - 100} for ${g.h}`); assert.ok(a.b.max.x - a.b.min.x < 2.6 && a.b.max.z - a.b.min.z < 2.6); assert.ok(a.M.pos.every(Number.isFinite));
  }
  // on a slope each corner goes down to the ground under it, and no deeper: what is buried would show
  for (const S of Object.values(STYLES)) for (const g of all(p, S).slice(0, 25)) { const M = mesh(), low = (x, z) => 100 + (x - g.x) * 0.25 - (z - g.z) * 0.15; buildGrave(M, p, S, { ...g, fall: [0.25, -0.15] }, 100); let least = 9; for (let i = 0; i < M.pos.length; i += 3) least = Math.min(least, M.pos[i + 1] - low(M.pos[i], M.pos[i + 2])); assert.ok(least < 0 && least > -0.05, `${g.kind} ${least}`); }
  for (const S of Object.values(STYLES)) { const M = mesh(); buildFence(M, S, 3, [0, 0, 2.4, 0], 10, 10.5); const G = facadeGeometry(M); G.computeBoundingBox(); const top = G.boundingBox.max.y - 10.5 - S.wall[1], want = S.wall[0] === 'iron' ? [-0.05, 0.02] : [0.07, 0.11];   // (a rail between two posts, or a wall under its cap)
    assert.ok(top > want[0] && top < want[1], `${S.wall[0]} ${top}`); }
});

test('in the world: one mesh, a stone stops a rider, nothing grows on graves and paths, trees find room, and a trail through it stays clear', () => {
  const root = new THREE.Group(), trail = (x, z, r) => Math.abs(z - 12) > r + 1, make = (o = {}) => { const G = new Graves(root, { region: 'alps', mat: new THREE.MeshBasicMaterial(), ground: () => 5, free: trail, snow: () => false, ...o }); G.set([{ id: 77, ring: box(60, 40), open: [false, false, false, false] }]); return G; }, run = (G, x = 0, z = 0) => { G.update(x, z); let n = 0; while (G.work && n++ < 5000) G.tick(); return n; };
  const G = make(); run(G); assert.equal(root.children.length, 1); assert.equal(root.children[0].name, 'graves'); const p = G.yards[0], L = all(p).filter((g) => trail(g.x, g.z, 0.9) && g.kind !== 'plaque' && Math.hypot(g.x, g.z) < 60); assert.ok(L.length > 100);
  for (const g of L.slice(0, 30)) { assert.equal(G.hit(g.x, 5.3, g.z), 'a gravestone'); assert.equal(G.hit(g.x, 5 + g.h + 0.2, g.z), null, 'over it'); assert.ok(G.on(g.x, g.z)); } for (let x = -29; x < 29; x += 0.5) assert.equal(G.hit(x, 5.3, 12), null, 'the trail is clear');
  assert.equal(G.hit(-30, 5.3, -6), planWall(p).gate && Math.abs(-6) < GRAVE.GATE ? null : 'a wall'); assert.ok(G.mown(0, 0) && !G.mown(40, 0)); let room = 0, asked = 0; for (let x = -28; x < 28; x += 0.7) for (let z = -18; z < 18; z += 0.7) { asked++; if (!G.on(x, z)) room++; } assert.ok(room / asked > 0.08 && room / asked < 0.7, `${room / asked}`);
  assert.ok(G.darks(0, 0, 20).length > 20); G.dispose(); assert.equal(root.children.length, 0); assert.equal(G.hit(L[0].x, 5.3, L[0].z), null);
  let up = false; const H = make({ ground: () => (up ? 5 : null) }); run(H); assert.equal(root.children.length, 0); assert.ok(H.wait > 0, 'asked again when the ground is in'); up = true; H.wait = 1; run(H); assert.equal(root.children.length, 1); H.dispose();
});

test('whatever number a yard has out of the map, every grave of it can be built', () => {
  for (const id of [0, 1, 2 ** 31 - 1, 2 ** 31, 3000000007, 2 ** 32 - 1]) for (const S of Object.values(STYLES)) {
    const p = yard(box(40, 40), id), M = mesh(); let n = 0; for (const g of all(p, S)) { buildGrave(M, p, S, g, 10); n++; } for (const w of planWall(p).walls) buildFence(M, S, p.id, w, 10, 10);
    assert.ok(n > 30); assert.ok(M.pos.every(Number.isFinite)); facadeGeometry(M);
  }
});
