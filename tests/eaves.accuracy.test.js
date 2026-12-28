// Winter on the houses (src/eaves.js): the snow, ice and lights hang where the roof ends, smoke comes out of the chimney, and there is
// none of it without snow.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { EAVES, Eaves, KIND, burns, hang, hangingGeometry, hangingMaterial, lit, puff, roofEdges, smokeGeometry, smokeMaterial, strips, tintOf } from '../src/eaves.js';
import { buildingMesh, mesh, piece } from '../src/buildings.js';
import { DRESS, chimneyAt, dress } from '../src/house-dress.js';
import { PLACES } from '../src/house-style.js';
import { setSnow } from '../src/rain.js';

const box = (id, x = 0, z = 0, w = 12, d = 9, h = 6) => ({ id, outer: [[x, z], [x + w, z], [x + w, z + d], [x, z + d]], holes: [], known: true, colour: null, h });
const inside = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [d, e] = r[j]; if ((b > z) !== (e > z) && x < (d - a) * (z - b) / (e - b) + a) c = !c; } return c; };
const shapes = [(i) => box(i), (i) => ({ ...box(i), outer: box(i).outer.reverse() }), (i) => ({ ...box(i), outer: [[0, 0], [20, 0], [20, 9], [9, 9], [9, 20], [0, 20]] }), (i) => box(i, 0, 0, 60, 40, 14), (i) => ({ ...box(i), outer: Array.from({ length: 6 }, (_, k) => [6 + 6 * Math.cos(k * Math.PI / 3), 6 + 6 * Math.sin(k * Math.PI / 3)]) })];
function* houses() { for (const place of PLACES) for (let i = 1; i < 12; i++) for (const s of shapes) { const b = s(i * 131), M = mesh(); buildingMesh(b, 100, M, place); yield { b, M, place }; } }

test('every edge runs along the real roof: its ends are corners of the roof that was built, and out is away from the house', () => {
  const kinds = new Set(); for (const { b, M } of houses()) {
    kinds.add(b.roof); const E = roofEdges(b); assert.ok(E.length >= 4); const cx = b.outer.reduce((s, p) => s + p[0], 0) / b.outer.length, cz = b.outer.reduce((s, p) => s + p[1], 0) / b.outer.length;
    for (const e of E) { for (const P of [e.A, e.B]) { let d = Infinity; for (let i = 0; i < M.pos.length; i += 3) d = Math.min(d, Math.hypot(M.pos[i] - P[0], M.pos[i + 1] - P[1], M.pos[i + 2] - P[2])); assert.ok(d < (b.roof === 'flat' ? 0.05 : 1e-6), `${b.roof}: ${d}`); }
      assert.ok(Math.abs(Math.hypot(...e.n) - 1) < 1e-9); if (b.roof === 'flat' && !(b.hotel && b.hotel.skirt)) { const m = [(e.A[0] + e.B[0]) / 2, (e.A[2] + e.B[2]) / 2]; assert.ok(inside(b.outer, m[0] - e.n[0] * 0.05, m[1] - e.n[1] * 0.05) && !inside(b.outer, m[0] + e.n[0] * 0.05, m[1] + e.n[1] * 0.05), 'outwards'); } else if (!b.wings || b.wings.length === 1) assert.ok(((e.A[0] + e.B[0]) / 2 - cx) * e.n[0] + ((e.A[2] + e.B[2]) / 2 - cz) * e.n[1] > 0, 'outwards'); if (e.level) assert.ok(Math.abs(e.A[1] - e.B[1]) < 1e-9, 'water runs off a level edge'); }
  }
  assert.deepEqual([...kinds].sort(), ['flat', 'gable', 'hip', 'pyramid']);
});

test('the snow lies on the edge, the ice hangs under it, the lights along it; each with its own metres to count', () => {
  for (const { b } of houses()) {
    const G = strips(); hang(b, G); const E = roofEdges(b), n = G.pos.length / 3; assert.equal(n * 4, G.at.length); assert.equal(n * 3, G.tint.length); assert.equal(n * 3, G.nor.length); assert.equal(G.ix.length, n / 4 * 6); assert.ok(Math.max(...G.ix) === n - 1);
    const count = { 0: 0, 1: 0, 2: 0 }; for (let q = 0; q < n; q += 4) { const k = G.at[q * 4 + 2], y = [0, 1, 2, 3].map((i) => G.pos[(q + i) * 3 + 1]), L = Math.hypot(...[0, 1, 2].map((i) => G.pos[(q + 1) * 3 + i] - G.pos[q * 3 + i])); count[k]++; assert.ok(Math.abs(G.at[(q + 1) * 4] - G.at[q * 4] - L) < 1e-9, 'metres along'); assert.deepEqual([0, 1, 2, 3].map((i) => G.at[(q + i) * 4 + 1]), [0, 0, 1, 1]);
      const e = E.find((o) => Math.abs(o.A[0] - G.pos[q * 3]) < 0.1 && Math.abs(o.A[2] - G.pos[q * 3 + 2]) < 0.1 && Math.abs(o.B[0] - G.pos[q * 3 + 3]) < 0.1 && Math.abs(o.B[2] - G.pos[q * 3 + 5]) < 0.1); assert.ok(e, 'on an edge'); const foot = y[0] - e.A[1], head = y[3] - e.A[1]; assert.ok(head > foot);
      if (k === KIND.LIP) assert.ok(foot < 0 && foot > -0.1 && Math.abs(head - EAVES.LIP) < 1e-6); else if (k === KIND.ICE) assert.ok(e.level && (b.roof !== 'flat' || b.hotel && b.hotel.skirt) && head < -DRESS.THICK + 0.05 && head - foot > 0.4); else assert.ok(head < 0 && foot > -DRESS.THICK - EAVES.LIGHT); }
    assert.equal(count[0], E.length); assert.equal(count[2], lit(b) ? E.length : 0); assert.equal(count[1], b.roof === 'flat' && !(b.hotel && b.hotel.skirt) ? 0 : E.filter((e) => e.level).length);
  }
});

test('nearly every hotel and shop has lights, a third of the homes, no church or hut; the same house always the same', () => {
  let home = 0, shop = 0, many = 0; const N = 4000; for (let i = 0; i < N; i++) { const b = { id: i * 37 + 5, style: { hut: false } }; if (lit(b)) home++; if (lit({ ...b, trades: [{}] })) shop++; if (tintOf(b) === null) many++; assert.equal(lit(b), lit({ ...b })); assert.ok(!lit({ ...b, church: true }) && !lit({ ...b, style: { hut: true } })); }
  assert.ok(Math.abs(home / N - EAVES.HOMES) < 0.03 && shop / N > 0.88 && Math.abs(many / N - 0.2) < 0.03, `${home / N} ${shop / N} ${many / N}`);
});

test('smoke starts at the mouth of a real chimney, goes up and down the wind, grows and thins out to nothing, without a jump when the clock starts over', () => {
  let n = 0; for (const { b } of houses()) { const c = chimneyAt(b); assert.equal(!!c, !!(b.roof !== 'flat' && b.style.chimney)); if (!c) { assert.ok(!burns(b)); continue; } n++; const M = mesh(); dress(b, M, piece); let top = -Infinity; for (let i = 0; i < M.pos.length; i += 3) if (Math.hypot(M.pos[i] - c.top[0], M.pos[i + 2] - c.top[2]) < 0.9) top = Math.max(top, M.pos[i + 1]); assert.ok(Math.abs(top - c.top[1]) < 1e-6, `the pot ends at ${top}, the smoke starts at ${c.top[1]}`); } assert.ok(n > 60, String(n));
  let p = puff(0); assert.ok(p[0] === 0 && p[1] === 0 && p[3] === 0); for (let t = 0.02; t <= 1; t += 0.02) { const q = puff(t); assert.ok(q[0] > p[0] && q[1] > p[1] && q[2] > p[2]); assert.ok(q[3] >= 0 && q[3] <= EAVES.SMOKE.ALPHA); p = q; } assert.ok(puff(1)[3] < 1e-9); assert.equal(600 % EAVES.SMOKE.LIFE, 0);
  const l = [...houses()].map((h) => h.b).filter(burns).slice(0, 5), g = smokeGeometry(l); assert.equal(g.instanceCount, 5 * EAVES.SMOKE.PUFFS); const w = g.attributes.when.array; for (let k = 0; k < 5; k++) { const ph = Array.from({ length: EAVES.SMOKE.PUFFS }, (_, i) => w[(k * EAVES.SMOKE.PUFFS + i) * 2] % 1).sort((a, b) => a - b); for (let i = 1; i < ph.length; i++) assert.ok(Math.abs(ph[i] - ph[i - 1] - 1 / EAVES.SMOKE.PUFFS) < 1e-5, 'evenly one after the other'); }
});

test('in the world: only in snow, only near you, made a bit a frame, made anew when more houses stand, all let go of', () => {
  const list = []; for (let i = 0; i < 80; i++) { const b = box(i * 97 + 1, (i % 10) * 30, Math.floor(i / 10) * 30); buildingMesh(b, 100, mesh(), PLACES[1]); list.push(b); } const root = new THREE.Group(), E = new Eaves(root), run = () => { let n = 0; while (E.work) { E.tick(); n++; } return n; };
  E.set(list); setSnow(0); E.update(0, 0, 80); assert.ok(!E.work); setSnow(1); E.update(0, 0, 80); assert.ok(E.work); assert.ok(run() >= 3); assert.deepEqual(root.children.map((c) => c.name).sort(), ['eaves', 'smoke']); const near = E.mesh.geometry.index.count, g = E.mesh.geometry; E.mesh.geometry.computeBoundingBox(); assert.ok(g.boundingBox.max.x < EAVES.R.low + 20 && g.boundingBox.max.x > 90);
  E.update(5, 0, 80); assert.ok(!E.work, 'a few metres change nothing'); E.update(5, 0, 81); assert.ok(E.work); run(); E.update(150, 100, 81); run(); assert.ok(E.mesh.geometry.index.count > near); assert.equal(root.children.length, 2); assert.ok(E.smoke.geometry.instanceCount <= EAVES.SMOKE.N.low * EAVES.SMOKE.PUFFS);
  E.ready = () => false; E.update(150, 100, 82); run(); assert.ok(!E.mesh && E.smoke, 'nothing hangs on a roof whose edge is not up yet'); E.ready = () => true; E.update(150, 100, 83); run(); assert.ok(E.mesh);
  setSnow(0); E.update(150, 100, 81); assert.equal(root.children.length, 0); setSnow(1); E.update(9000, 0, 81); run(); assert.equal(root.children.length, 0); E.update(0, 0, 81); E.dispose(); assert.ok(!E.work && !root.children.length); setSnow(0);
});

test('the shaders: every hook lands in three.js Lambert', () => {
  for (const [m, vs, fs] of [[hangingMaterial(), ['vWhat = at.zw'], ['bulb;', 'if (vWhat.x < 0.5)', 'float faceDirection = 1.0']], [smokeMaterial(), ['float t = fract', 'mvPosition.xy += position.xy * size', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0)'], ['diffuseColor.a = vA', 'fogColor * (1.12']]]) {
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; m.onBeforeCompile(sh); assert.ok(sh.uniforms.wetP); for (const s of vs) assert.ok(sh.vertexShader.includes(s), s); for (const s of fs) assert.ok(sh.fragmentShader.includes(s), s);
  }
  const G = strips(); hang([...houses()][0].b, G); const g = hangingGeometry(G); assert.equal(g.attributes.at.itemSize, 4); assert.ok(g.boundingSphere.radius > 5);
});
