// Winter streets: what the plough and the wheels leave on a road, the banks beside it, and what riding through one does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { BANK, planBank, bankMesh, bankGeo, bankHigh, bankAt, bankMaterial, Snowbanks } from '../src/snowbank.js';
import { PLOUGHED, SWEPT, roadSnow, pathSnow, SNOW_ROAD, SNOW_PAVE } from '../src/winter.js';
import { layRoads, RoadIndex, ROAD, roadMaterial } from '../src/roads.js';
import { paveMaterial } from '../src/pavement.js';
import { setSnow, WET } from '../src/rain.js';
import { kick, KICK } from '../src/fx.js';
import { shove, SHOVE, wade } from '../src/bike.js';

const road = (o) => ({ cls: 'minor', w: 5.5, paved: true, bridge: false, lined: false, lot: false, pts: [[0, 0], [120, 0]], ...o }), all = { free: () => true, paved: () => false };
const one = (o, at) => planBank(layRoads([road(o)])[0], { ...all, ...at }), hill = (x, z) => x * 0.08 + 0.6 * Math.sin(z * 0.2);
const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// a number a shader works out, by the same words: mix, smoothstep, min, max, abs, step
const glsl = (text, names) => new Function('mix', 'smoothstep', 'min', 'max', 'abs', 'step', ...names, text);
const run = (text, names, v) => glsl(text, names)((a, b, t) => a + (b - a) * t, ss, Math.min, Math.max, Math.abs, (e, x) => (x < e ? 0 : 1), ...v);

test('a plough clears the paved roads and leaves a bank on both sides, bigger beside a bigger road', () => {
  for (const o of [{ paved: false }, { bridge: true }, { lot: true }, { yard: true }]) assert.equal(one(o).length, 0, JSON.stringify(o)); assert.equal(one({}).length, 2);
  const mean = (cls) => { let s = 0; for (let i = 0; i < 400; i++) s += bankHigh(cls, 7, i * 3.1, 0); return s / 400; }; const o = ['service', 'minor', 'tertiary', 'secondary', 'primary'].map(mean); for (let i = 1; i < o.length; i++) assert.ok(o[i] > o[i - 1]); assert.equal(bankHigh('track', 1, 5, 0), 0);
  for (let s = 0; s < 500; s += 0.7) { const h = bankHigh('minor', 3, s, 1); assert.ok(h >= BANK.HIGH.minor * BANK.VARY[0] - 1e-9 && h <= BANK.HIGH.minor * BANK.VARY[1] + 1e-9); assert.ok(Math.abs(bankHigh('minor', 3, s + 0.1, 1) - h) < 0.04, 'no steps'); }
  assert.deepEqual(one({}), one({}), 'the same for everybody'); assert.notDeepEqual(one({})[0].at.map((a) => a.h), one({})[1].at.map((a) => a.h), 'not mirrored');
});
test('it is open where something comes in, and comes down gently on both sides of it', () => {
  const free = (x, z) => !(z > 0 && x > 50 && x < 56); for (const p of one({}, { free })) for (let i = 0; i < p.at.length; i++) { const a = p.at[i]; if (!free(a.x + a.ox * 0.35, a.z + a.oz * 0.35)) assert.equal(a.h, 0, `closed at ${a.x}`); if (i) assert.ok(Math.abs(a.h - p.at[i - 1].h) <= Math.max(BANK.TAPER, 0.35) * (a.s - p.at[i - 1].s) + 1e-9); }
  assert.equal(one({}, { free }).length, 3, 'the one side in two, the other whole'); const ends = one({}); for (const p of ends) assert.ok(p.at[0].h === 0 && p.at[p.at.length - 1].h === 0, 'nothing sticks out of the end of a road');
  assert.equal(one({}, { free: () => false }).length, 0);
  // a long road is built in pieces: no gap between them
  const [a, b] = layRoads([road({ pts: [[0, 0], [500, 0]] })]).map((r) => planBank(r, all)); assert.ok(a[0].at[a[0].at.length - 1].h > BANK.LEAST && b[0].at[0].h > BANK.LEAST); assert.ok(Math.abs(a[0].at[a[0].at.length - 1].h - b[0].at[0].h) < 0.02);
});
test('on a kerb it is smaller and leaves room to walk', () => {
  const [p] = one({}, { paved: () => true }), wide = BANK.SHAPE[BANK.SHAPE.length - 1][0] * BANK.KERB - BANK.GUTTER; assert.ok(p.at.every((a) => a.k === BANK.KERB)); assert.ok(wide < 0.7 && 1.7 - wide > 0.9, `${wide} m of 1.7`);
  assert.ok(Math.max(...p.at.map((a) => a.h)) <= BANK.HIGH.minor * BANK.VARY[1] * BANK.KERB + 1e-9);
});
test('what is drawn stands on the ground, faces up, and is what a rider goes through', () => {
  for (const paved of [false, true]) {
    const plan = one({ pts: [[0, 0], [40, 6], [80, -4], [120, 10]] }, { paved: () => paved }), g = bankGeo(); assert.ok(bankMesh(plan, hill, g)); assert.ok(!bankMesh(plan, () => null, bankGeo()));
    const n = g.pos.length / 3, up = new THREE.BufferGeometry(); assert.equal(g.nor.length, n * 3); assert.equal(g.bk.length, n * 3); assert.ok(Math.max(...g.ix) < n);
    for (let i = 0; i < n; i++) { assert.ok(g.nor[i * 3 + 1] > 0.05); assert.ok(Math.abs(Math.hypot(g.nor[i * 3], g.nor[i * 3 + 1], g.nor[i * 3 + 2]) - 1) < 1e-6); assert.ok(Math.abs(g.pos[i * 3 + 1] - hill(g.pos[i * 3], g.pos[i * 3 + 2])) < 0.06); assert.ok(g.bk[i * 3] >= -0.121 && g.bk[i * 3] < 0.65); }
    const pos = g.pos.slice(); for (let i = 0; i < n; i++) pos[i * 3 + 1] += g.bk[i * 3]; up.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); up.setIndex(g.ix);
    let wrong = 0; const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), v = (k, o) => o.fromArray(pos, k * 3); for (let i = 0; i < g.ix.length; i += 3) { v(g.ix[i], A); v(g.ix[i + 1], B); v(g.ix[i + 2], C); if (B.sub(A).cross(C.sub(A)).y <= 0) wrong++; } assert.ok(wrong < g.ix.length / 3 * 0.01, `${wrong} faces turned away`);
    const mesh = new THREE.Mesh(up, new THREE.MeshBasicMaterial()), R = new THREE.Raycaster(); let off = 0, m = 0;
    for (const p of plan) for (let i = 6; i < p.at.length - 6; i += 5) for (const u of [0.15, 0.3, 0.5]) { const a = p.at[i], q = p.at[i + 1], x = (a.x + q.x) / 2 + a.ox * u * a.k, z = (a.z + q.z) / 2 + a.oz * u * a.k; R.set(new THREE.Vector3(x, 50, z), new THREE.Vector3(0, -1, 0)); const hit = R.intersectObject(mesh)[0]; if (!hit) continue; off += Math.abs(hit.point.y - hill(x, z) - bankAt(a, q, x, z)); m++; }
    assert.ok(m > 60 && off / m < 0.09, `${(off / m).toFixed(3)} m apart on average`);
  }
});
test('a rider in it: none on the road or behind, slowed but never held, snow flying', () => {
  const list = layRoads([road({})]), W = new Snowbanks(new THREE.Group(), { ...all, roads: { list, index: new RoadIndex(list) }, ground: () => 0, on: () => 0 }), was = WET[3];
  try {
    setSnow(0); W.update(60, 0); assert.ok(!W.work && !W.mesh, 'none in summer'); setSnow(1); W.update(60, 0); while (W.work) W.tick(); assert.ok(W.mesh.visible); assert.equal(W.at(60, 0), 0); assert.ok(W.at(60, 2.75 + 0.3) > 0.15); assert.equal(W.at(60, 5), 0); assert.equal(W.at(60, -5), 0); assert.ok(W.at(60, -3.05) > 0.15);
    const mesh = W.mesh; W.update(62, 0); assert.ok(!W.work && W.mesh === mesh, 'it stands until you have gone on a way'); setSnow(0); W.update(62, 0); assert.ok(!W.mesh.visible); W.dispose(); assert.equal(W.mesh, null);
  } finally { setSnow(was); }
  // through a bank 40 cm high at 8 m/s
  let u = 8; for (let x = 0; x < 1.2;) { u -= shove(0.35, u) * 0.005; x += u * 0.005; } assert.ok(u > 5 && u < 7.5, `${u.toFixed(1)} m/s`); assert.ok(shove(0.4, 1) < 1.2, 'a rider can push on out'); assert.ok(shove(0.6, 30) <= SHOVE.MOST && shove(0.3, 5) < wade(0.5, 5));
  const o = { speed: 8, onTrail: false, bank: 0.3 }; assert.equal(kick(o).rate, KICK.BANK[0]); assert.ok(kick(o).rate > kick({ ...o, bank: 0 }).rate * 5); assert.ok(kick({ ...o, bank: 0.1 }).rate < kick(o).rate); assert.equal(kick({ ...o, grounded: false }).rate, 0); assert.ok(kick({ ...o, bank: 0.3, paved: true }).rate > 0);
});
test('the road: bare where wheels go, snow between them and at the edge; the shader by the same numbers', () => {
  const g = SNOW_ROAD(ROAD.AISLE), text = /float aS = abs\(vRd\.x\), (.*?);\s*float want = (.*?);/s.exec(g), f = (a, hw, open, lot) => run(`const vRd = { x: ${a}, z: ${hw} }, vLook = { x: ${open}, w: ${lot} }; const hw = vRd.z, open = vLook.x, aS = abs(vRd.x), ${text[1]}; return [${text[2]}, bay];`, [], []);
  for (const hw of [1.75, 2.75, 4]) for (const open of [0, 0.5, 1]) for (const lot of [0, 1]) for (let a = 0; a < hw; a += 0.13) { const [want, bay] = f(a, hw, open, lot); assert.ok(Math.abs(want - roadSnow(a, hw, open, bay)) < 1e-3, `${a} of ${hw}`); }
  assert.ok(Math.abs(roadSnow(0.75, 1.75) - PLOUGHED.BAND) < 1e-9); assert.ok(roadSnow(0, 1.75) > 0.4); assert.ok(roadSnow(1.72, 1.75) > 0.95); assert.ok(roadSnow(2.7, 2.75, 1) < 0.3, 'not across a side street');
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; roadMaterial().onBeforeCompile(sh); const F = sh.fragmentShader; assert.ok(F.includes(g)); assert.ok(F.indexOf('diffuseColor.rgb = mix(c,') < F.indexOf(g), 'over the paint and the verge'); assert.ok(!F.includes('SNH('), 'no round blots on the tarmac');
});
test('the pavement: swept in the middle, snow on the kerb and along the wall', () => {
  const want = /want = (.*?);/s.exec(SNOW_PAVE)[1], to = /float to = (.*?), want/.exec(SNOW_PAVE)[1]; for (const wide of [1.15, 1.7, 5]) for (let u = 0; u < wide; u += 0.07) assert.ok(Math.abs(run(`const vPv = { y: ${u}, z: ${wide} }, to = ${to}; return ${want};`, [], []) - pathSnow(u, wide)) < 1e-3);
  assert.ok(pathSnow(0.05, 1.7) > 0.9 && pathSnow(1, 1.7) < 0.25 && pathSnow(1.7, 1.7) > 0.8); assert.ok(pathSnow(4, 5) > 0.8 && pathSnow(1.5, 5) < 0.25); assert.ok(SWEPT.PATH[0] >= BANK.SHAPE[5][0] * BANK.KERB - BANK.GUTTER - 0.1, 'the path begins where the bank ends');
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; paveMaterial().onBeforeCompile(sh); assert.ok(sh.fragmentShader.includes(SNOW_PAVE));
  const b = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; bankMaterial().onBeforeCompile(b); assert.ok(b.vertexShader.includes('transformed.y += bk.x * wetP.w') && b.uniforms.swardMap && b.uniforms.wetP);
});
