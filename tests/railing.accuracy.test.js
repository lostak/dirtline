// Balcony railings (src/railing.js), the ends of a log house's logs (src/house-trim.js) and the ceiling where a wall steps back under its
// roof (src/buildings.js): each is where a real one is, and the bars come to as much of the picture as they cover.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { RAILING, railingOf, covered, fence, fences, railingGeometry, railingMaterial } from '../src/railing.js';
import { TRIM, logEnds } from '../src/house-trim.js';
import { BUILDING, buildingMesh, facadeGeometry, mesh, piece, stepsBack } from '../src/buildings.js';
import { dress, HouseDress, DRESS } from '../src/house-dress.js';
import { firstDeck } from '../src/shopfront.js';
import { placeAt } from '../src/house-style.js';
import { COAT } from '../src/facade-paint.js';
import { AGE } from '../src/weathering.js';

const WEST = placeAt(45.3, -111.4), RIVIERA = placeAt(44.2, 8.3), ALPS = placeAt(46, 10), SOUTH = placeAt(-45, 168);
const built = (place, id, w = 12, d = 8, h = 5.7) => { const b = { outer: [[0, 0], [w, 0], [w, d], [0, d]], holes: [], h, known: false, colour: null, id }; buildingMesh(b, 100, mesh(), place); return b; };
const many = (place, n, ...o) => Array.from({ length: n }, (_, i) => built(place, (i + 1) * 7919, ...o));

test('how much of a dot the bars cover: their exact share, however wide the dot', () => {
  for (const [p, b] of [RAILING.BAR, RAILING.STAVE, RAILING.WIRE]) {
    for (const w of [0.002, 0.01, 0.05, p, 0.3]) for (let k = 0; k < 40; k++) {
      const x = 0.4 + k * 0.0137; let s = 0; const n = 4000; for (let i = 0; i < n; i++) { const t = x + ((i + 0.5) / n - 0.5) * w, m = t - Math.floor(t / p) * p; if (Math.abs(m - p / 2) < b / 2) s++; }
      assert.ok(Math.abs(covered(x, w, p, b) - s / n) < 2e-3, `${[p, b, w, x]}: ${covered(x, w, p, b)}, ${s / n}`);
    }
    assert.ok(Math.abs(covered(3.21, p * 50, p, b) - b / p) < 0.01, 'and from afar an even grey');
  }
});

test('the shader works the bars out the way the test does, writes no depth and throws nothing away', () => {
  const m = railingMaterial(), L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; m.onBeforeCompile(sh);
  assert.match(sh.vertexShader, /vAt = at\.xy; vKind = at\.z;/); for (const q of [/under\(x \+ 0\.5 \* w, p, b\)/, /diffuseColor\.a = hide;/, /vKind > 2\.5/]) assert.match(sh.fragmentShader, q);
  assert.ok(!sh.fragmentShader.slice(sh.fragmentShader.indexOf('float hide'), sh.fragmentShader.indexOf('diffuseColor.a = hide')).includes('discard')); assert.ok(m.transparent && !m.depthWrite);
});

test('each kind of house has its own: iron on plaster, wood or cables on boards, glass on some hotels, solid boards on a chalet', () => {
  const kinds = (list) => { const n = {}; for (const b of list) { const r = railingOf(b, '#ffffff'); n[r ? r.kind : 'none'] = (n[r ? r.kind : 'none'] || 0) + 1; } return n; };
  assert.deepEqual(Object.keys(kinds(many(RIVIERA, 60))), [String(RAILING.IRON)]);
  const w = kinds(many(WEST, 300)); assert.ok(w[RAILING.WOOD] > 40 && w[RAILING.CABLE] > 40, JSON.stringify(w));
  assert.ok(kinds(many(ALPS, 200)).none > 150);
  const h = kinds(many(SOUTH, 200, 30, 20, 12)); assert.ok(h[RAILING.GLASS] > 50 && h[RAILING.GLASS] < 130, JSON.stringify(h));
});

test('a railing stands on its balcony: three sides a floor, inside the slab\'s edge, under the handrail', () => {
  let seen = 0;
  for (const b of many(RIVIERA, 60, 14, 9, 8.6)) {
    const deck = firstDeck(b), G = fences(), M = mesh(); dress(b, M, piece, mesh(), G); if (!deck) { assert.equal(G.ix.length, 0); continue; } seen++;
    const quads = G.pos.length / 12; assert.equal(quads % 3, 0); assert.ok(quads >= 3);
    const [A, B] = b.front, L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], o = [-u[1], u[0]];
    for (let i = 0; i < G.pos.length; i += 3) {
      const x = G.pos[i] - A[0], z = G.pos[i + 2] - A[1], s = x * u[0] + z * u[1], d = x * o[0] + z * o[1], y = (G.pos[i + 1] - b.base) / b.style.floor, k = Math.round(y - 0.1);
      assert.ok(s > 0 && s < L && d > -1e-6 && d < DRESS.DEEP, `${s} ${d}`); assert.ok(k >= deck && k < b.style.storeys); const h = G.pos[i + 1] - b.base - k * b.style.floor; assert.ok(Math.abs(h) < 1e-6 || Math.abs(h - RAILING.H) < 1e-6);
    }
    for (const c of G.at.filter((_, i) => i % 3 === 2)) assert.equal(c, RAILING.IRON);
  }
  assert.ok(seen > 8, `${seen}`); assert.ok(RAILING.H <= DRESS.RAIL && RAILING.H >= DRESS.RAIL - 0.1);
});

test('the metres painted on a side are its real ones', () => {
  const G = fences(); fence(G, [0, 0], [3, 4], 10, [0.8, -0.6], { kind: 1, colour: '#fff' }); const g = railingGeometry(G); assert.equal(g.index.count, 6);
  const a = g.attributes.at.array, p = g.attributes.position.array; assert.equal(Math.max(a[0], a[3], a[6], a[9]), 5); assert.ok(Math.abs(p[7] - 10 - RAILING.H) < 1e-5);
  fence(G, [0, 0], [0, 0.01], 0, [1, 0], { kind: 1, colour: '#fff' }); assert.equal(G.ix.length, 6, 'nothing for nothing');
});

test('a square of houses has one mesh of railings, let go with it', () => {
  const root = new THREE.Group(), D = new HouseDress(root, new THREE.MeshBasicMaterial(), { make: facadeGeometry, piece, mesh }); D.set(many(RIVIERA, 40, 14, 9, 8.6)); for (let i = 0; i < 40; i++) D.update(10, 10, 50);
  const r = root.children.filter((c) => c.name === 'railings'); assert.equal(r.length, 1); assert.ok(r[0].visible); D.update(10 + D.N * RAILING.SEEN + 60, 10, 50); assert.ok(!r[0].visible); D.clear(); assert.equal(root.children.length, 0);
});

test('the corner of a log house: the two walls\' logs by turns, as high as they are painted, each past the corner and round', () => {
  const b = { base: 100, id: 5, style: { colour: '#8a6440' } }, out = [], H = TRIM.LOG.H; assert.equal(H * 8, COAT.M); assert.equal(AGE.OWN.LOGS, 8);
  // round the corner (0, 0): along +x to it, then along +z... the walls go the other way round: from (0, 5) to (0, 0) to (5, 0)
  const P = [0, -1], Q = [1, 0]; logEnds(b, [0, 0], P, Q, 99, 103, (T, F, look) => out.push({ T, F, look }));
  const rows = new Map(); for (const { T } of out) for (const [x, y, z] of T) { const j = Math.floor((y - 100) / H + 1e-9 - (Math.abs((y - 100) / H - Math.round((y - 100) / H)) < 1e-6 ? 0.5 : 0)); (rows.get(j) || rows.set(j, []).get(j)).push([x, z]); }
  for (const { T, F, look } of out) if (look.coat === COAT.LOGS) for (let i = 0; i < 3; i++) assert.ok(Math.abs(T[i][1] - 100 - F[i][1]) < 0.03, 'its paint is the wall\'s own row');
  const ends = out.filter((q) => q.look.coat !== COAT.LOGS); assert.equal(ends.length % 4, 0); assert.ok(ends.length / 4 >= 14 && ends.length / 4 <= 16, `${ends.length / 4} logs in 4 m`);
  let first = 0; for (let k = 0; k < ends.length; k += 4) { const [x, , z] = ends[k].T[0], one = z < -0.15; first += one; assert.ok(one ? z > -TRIM.LOG.OUT * 1.21 : x < -0.15 && x > -TRIM.LOG.OUT * 1.21, `${x} ${z}`); }
  assert.ok(Math.abs(first - ends.length / 8) <= 1, 'by turns');
  // every face looks away from its log's middle
  for (const { T: [a, c, d] } of ends) { const n = new THREE.Vector3().crossVectors(new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]), new THREE.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2])).normalize(); assert.ok(a[2] < -0.15 ? n.z < -0.99 : n.x < -0.99, `${n.toArray()}`); }
});

test('a wall that steps back under its roof has a ceiling out to the eaves; a plain house has none', () => {
  const g = { c: [6, 4], u: [1, 0], v: [0, 1], hl: 6, hw: 4 }; assert.equal(stepsBack([[0, 0], [12, 0], [12, 8], [0, 8]], g), false);
  assert.equal(stepsBack([[0, 0], [12, 0], [12, 8], [7, 8], [7, 5], [0, 5]], g), true); assert.equal(stepsBack([[0, 0], [12, 0], [12, 8], [8, 8], [8, 6], [4, 6], [4, 8], [0, 8]], g), true);
  // a house with a notch: some face looks down just under the walls' top, and covers the notch
  const b = { outer: [[0, 0], [12, 0], [12, 8], [8, 8], [8, 6.6], [4, 6.6], [4, 8], [0, 8]], holes: [], h: 5.7, known: false, colour: null, id: 7919 }, M = mesh(); buildingMesh(b, 100, M, WEST); if (!b.wings) return assert.fail('it has a pitched roof');
  let over = false; for (let i = 0; i < M.pos.length; i += 9) { const p = M.pos.slice(i, i + 9); if (Math.abs(p[1] - b.top + BUILDING.SOFFIT) > 1e-6 || p[4] !== p[1] || p[7] !== p[1]) continue; assert.ok((p[5] - p[2]) * (p[6] - p[0]) - (p[3] - p[0]) * (p[8] - p[2]) < 0, 'it looks down'); const s = (a, c) => (p[c] - p[a]) * (7.6 - p[a + 2]) - (p[c + 2] - p[a + 2]) * (6 - p[a]), q = [s(0, 3), s(3, 6), s(6, 0)]; if (q.every((v) => v >= 0) || q.every((v) => v <= 0)) over = true; }
  assert.ok(over);
});
