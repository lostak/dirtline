// The shade of a roof, a balcony and a door's little roof on the house's own walls (src/eaveshade.js), checked against rays of sun shot at
// the very triangles the house is drawn with; and the shadow map's own shade (src/softshade.js, src/scene.js) on a surface in low light.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { EAVE, EAVE_FRAGMENT, EAVE_VERTEX, TOLD, eaveLights, eaveShadeAt, roofOver, roofsOf, shelvesOf, tell } from '../src/eaveshade.js';
import { buildingMesh, facadeGeometry, facadeMaterial, mesh, piece } from '../src/buildings.js';
import { DRESS, dress } from '../src/house-dress.js';
import { firstDeck } from '../src/shopfront.js';
import { placeAt } from '../src/house-style.js';
import { SOFT, SOFT_GLSL } from '../src/softshade.js';
import '../src/scene.js';

const alps = placeAt(47.4, 12.8), unit = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
const box = (w, d, a) => [[0, 0], [0, d], [w, d], [w, 0]].map(([p, q]) => [p * Math.cos(a) - q * Math.sin(a), p * Math.sin(a) + q * Math.cos(a)]);
const house = (id, outer, h) => { const b = { id, outer, holes: [], h, known: true }, M = mesh(), D = mesh(); buildingMesh(b, 0, M, alps, outer.map(() => 0)); dress(b, D, piece); return { b, M, tris: [...M.pos, ...D.pos] }; };
const hit = (T, [px, py, pz], [sx, sy, sz]) => { for (let i = 0; i < T.length; i += 9) {
  const ax = T[i], ay = T[i + 1], az = T[i + 2], e1x = T[i + 3] - ax, e1y = T[i + 4] - ay, e1z = T[i + 5] - az, e2x = T[i + 6] - ax, e2y = T[i + 7] - ay, e2z = T[i + 8] - az, hx = sy * e2z - sz * e2y, hy = sz * e2x - sx * e2z, hz = sx * e2y - sy * e2x, a = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(a) < 1e-9) continue;
  const f = 1 / a, qx = px - ax, qy = py - ay, qz = pz - az, u = f * (qx * hx + qy * hy + qz * hz); if (u < 0 || u > 1) continue; const cx = qy * e1z - qz * e1y, cy = qz * e1x - qx * e1z, cz = qx * e1y - qy * e1x, v = f * (sx * cx + sy * cy + sz * cz); if (v < 0 || u + v > 1) continue;
  if (f * (e2x * cx + e2y * cy + e2z * cz) > 0.03) return true;
} return false; };
// places on the sunny walls: how many the sum and the ray agree on, and how many would be right if nothing were shaded
const walls = ({ M, tris }, s, n = 260) => {
  let seed = 7, all = 0, same = 0, dark = 0, wrong = 0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, T = []; for (let i = 0; i < M.pos.length / 9; i++) { const P = [0, 1, 2].map((k) => M.pos.slice(i * 9 + k * 3, i * 9 + k * 3 + 3)), e = [0, 1, 2].map((k) => P[1][k] - P[0][k]), g = [0, 1, 2].map((k) => P[2][k] - P[0][k]), c = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]], A = Math.hypot(...c); if (A < 0.1 || Math.abs(c[1]) / A > 0.01 || (c[0] * s[0] + c[2] * s[2]) / A < 0.15) continue; T.push([P, A, c.map((v) => v / A), i]); }
  const sum = T.reduce((q, t) => q + t[1], 0); if (!sum) return null;
  for (let q = 0; q < n; q++) {
    let r = rnd() * sum, t = T[0]; for (t of T) if ((r -= t[1]) <= 0) break; let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const [P, , N, i] = t, W = [1 - u - v, u, v], p = [0, 1, 2].map((k) => W[0] * P[0][k] + W[1] * P[1][k] + W[2] * P[2][k]); if (p[1] < 0.2) continue;
    const told = Array.from({ length: TOLD }, (_, k) => (k < 3 ? W.reduce((a, w, c) => a + w * M.roof[(i * 3 + c) * TOLD + k], 0) : M.roof[i * 3 * TOLD + k])), k = eaveShadeAt(told, s) > EAVE.DARK / 2, h = hit(tris, p.map((x, j) => x + N[j] * 0.02), s); all++; same += k === h; wrong += k && !h; dark += h;
  }
  return { all, same: same / all, lit: 1 - dark / all, wrong };
};

test('the shade on the walls is where rays of sun meet the roof, the balconies and the roof over the door', () => {
  let all = 0, same = 0, lit = 0, n = 0, wrong = 0; const kinds = new Set();
  for (let id = 1; id <= 40; id++) { const H = house(id, box(9 + (id % 5) * 2, 7 + (id % 3) * 1.5, id * 0.7), 5 + (id % 4) * 2.4); kinds.add(H.b.roof + (firstDeck(H.b) ? ' deck' : '')); for (const [x, y, z] of [[0.5, 0.9, 0.6], [-0.7, 0.5, 0.3], [0.2, 1.4, -0.6]]) { const w = walls(H, unit(x, y, z)); if (!w) continue; n++; all += w.all; same += w.same * w.all; lit += w.lit * w.all; wrong += w.wrong; } }
  assert.ok(n > 80 && kinds.size >= 3, [...kinds].join());
  // (what is missed is the shade of rails, gutters and shutters)
  assert.ok(lit / all < 0.7, 'there is shade to find'); assert.ok(same / all > 0.9, `${same / all}`); assert.ok(wrong / all < 0.01, `shade where there is sun: ${wrong / all}`);
});

test('a plain gable: the band under the eaves is as deep as the sum on paper, and grows as the sun climbs', () => {
  const S = { eave: 0.6, pitch: 0.5, storeys: 2, floor: 2.8, seed: 3 }, r = roofsOf({ wings: [{ c: [0, 0], u: [1, 0], v: [0, 1], hl: 6, hw: 4 }], style: S, top: 5.6, roof: 'gable', front: null }, 0)[0]; assert.deepEqual([r.HL, r.HW], [6 + 0.48, 4.6]); assert.ok(Math.abs(r.eave - 5.3) < 1e-9);
  const deep = (s) => { let y = 5; while (y > 0 && eaveShadeAt(tell(r, [0, y, 4]), s) > EAVE.DARK / 2) y -= 0.01; return 5.3 - EAVE.THICK - y; };
  for (const el of [0.4, 0.7, 1, 1.2]) assert.ok(Math.abs(deep([0, Math.sin(el), Math.cos(el)]) - 0.6 * Math.tan(el)) < 0.02, `${el}: ${deep([0, Math.sin(el), Math.cos(el)])}`);
  assert.equal(eaveShadeAt(tell(r, [0, 5.3, 4.6]), unit(0, 1, 1)), 0, 'the roof itself is in the sun'); assert.equal(eaveShadeAt(tell(r, [0, 1, 4]), unit(0, 0.3, 1)), 0);
  // the gable's end: the shade's rim runs along the slope of the roof
  const rim = (z) => { let y = 0; const s = unit(1, 1, 0); while (eaveShadeAt(tell(r, [6, y, z]), s) < EAVE.DARK / 2) y += 0.01; return y; }; assert.ok(Math.abs(rim(0) - rim(2) - 1) < 0.03 && Math.abs(rim(0) - (5.6 + 2 - EAVE.THICK - 0.48)) < 0.03);
});

test('balconies: the same slabs as are built, one shade each, and the light is back under the lowest', () => {
  assert.equal(EAVE.THICK, DRESS.THICK); let seen = 0;
  for (let id = 1; id < 60 && seen < 5; id++) {
    const { b } = house(id, box(12, 9, 0), 9), k = firstDeck(b); if (!k) continue; seen++; const q = shelvesOf(b, k), M = mesh(); dress(b, M, piece); assert.ok(q.n >= 1 && q.y === k * b.style.floor - DRESS.SLAB);
    const [A, B] = b.front, L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], o = [-u[1], u[0]], R = roofsOf(b, k), s = unit(o[0], 1, o[1]), on = (y) => { const m = L / 2, p = [A[0] + u[0] * m, y, A[1] + u[1] * m]; return eaveShadeAt(tell(roofOver(R, [p]), p), s); };
    assert.ok(on(q.y - 0.02) > 0.9 && on(q.y - q.D + 0.1) > 0.9 && (q.y - q.D - 0.15 < 0.1 || on(q.y - q.D - 0.15) < 0.05), `house ${id}`); let far = 0; for (let i = 0; i < M.pos.length; i += 3) if (Math.abs(M.pos[i + 1] - q.y) < 1e-6) far = Math.max(far, (M.pos[i] - A[0]) * o[0] + (M.pos[i + 2] - A[1]) * o[1]); assert.ok(Math.abs(far - q.D) < 1e-6, 'as deep as it is drawn');
  }
  assert.ok(seen >= 3);
});

test('what stands elsewhere is told nothing, corners survive the way to the GPU, the shader says the same numbers', () => {
  const { b, M } = house(5, box(12, 9, 0.4), 6), R = roofsOf(b, firstDeck(b)); assert.deepEqual(tell(roofOver(R, [[60, 0, 60]]), [60, 0, 60]), Array(TOLD).fill(0)); assert.equal(eaveShadeAt(Array(TOLD).fill(0), [0, 1, 0]), 0); assert.equal(M.roof.length, M.pos.length / 3 * TOLD);
  const g = facadeGeometry(M), P = g.attributes.position, seen = new Map(); for (let i = 0; i < M.pos.length / 3; i++) seen.set(M.pos.slice(i * 3, i * 3 + 3).map(Math.fround).join() + '|' + M.roof.slice(i * TOLD, i * TOLD + 3).join(), true);
  for (let i = 0; i < P.count; i++) assert.ok(seen.has([P.getX(i), P.getY(i), P.getZ(i)].join() + '|' + [0, 1, 2].map((k) => g.attributes.roofAt.getComponent(i, k)).join())); assert.equal(g.attributes.roofUp.data.array.BYTES_PER_ELEMENT * TOLD, 28);
  const m = facadeMaterial(), L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; m.onBeforeCompile(sh); assert.ok(sh.vertexShader.includes(EAVE_VERTEX[1]) && sh.fragmentShader.includes('eaveShade(vec3 sun)') && sh.fragmentShader.includes('treeSS.x *= 1.0 - eaveShade('), 'the sun goes through it');
  for (const v of [EAVE.THICK, EAVE.EDGE, EAVE.PEN, EAVE.FROM, EAVE.UNDER, EAVE.DARK]) assert.ok(EAVE_FRAGMENT.includes(v.toFixed(4))); assert.ok(Math.abs(9.587673e-5 - Math.PI / 32767) < 1e-10); assert.notEqual(eaveLights(THREE.ShaderChunk.lights_fragment_begin), THREE.ShaderChunk.lights_fragment_begin);
});

test('the shadow map: the whole depth range to itself, and a surface in low light does not shade itself', () => {
  const scene = readFileSync(new URL('../src/scene.js', import.meta.url), 'utf8'); assert.ok(/map\.render = \(\.\.\.a\) => \{[^\n]*gl\.depthRange\(0, 1\); shadows\.apply\(map, a\); gl\.depthRange\(near, far\);/.test(scene)); assert.match(scene, /lost\(\) \{[^}]*wholeShadows\(\);/, 'after a graphics crash too: three.js has a new shadow map then'); assert.equal((scene.match(/gl\.depthRange\(/g) || []).length, 3, 'nobody sets it behind the shadow map\'s back');
  // a plane z = p + g . (x, y) over the map, as the shader has it from two neighbouring dots (px, py): its slope comes out whatever way they lie
  const slope = (px, py) => { const det = px[0] * py[1] - px[1] * py[0]; return [(px[2] * py[1] - py[2] * px[1]) / det, (py[2] * px[0] - px[2] * py[0]) / det]; };
  for (const g of [[0.4, -1.1], [2, 0.3], [0, 0]]) for (const [a, b] of [[[0.01, 0.002], [-0.003, 0.02]], [[0.004, -0.01], [0.02, 0.001]]]) { const z = (d) => [...d, d[0] * g[0] + d[1] * g[1]], s = slope(z(a), z(b)); assert.ok(Math.hypot(s[0] - g[0], s[1] - g[1]) < 1e-9); }
  assert.ok(SOFT_GLSL.includes('vec2(px.z * py.y - py.z * px.y, py.z * px.x - px.z * py.x) / det') && (SOFT_GLSL.match(/r \* dot\(fall, vec2/g) || []).length === SOFT.TAPS); assert.ok(SOFT.STEEP > 5);
});

test('a house whose outline is no box has the shade under its eaves too', () => {
  let n = 0; for (let id = 1; id < 40; id++) {
    const { b } = house(id * 131, [[0, 0], [11, 1.5], [9, 10], [1, 8]], 6); if (b.roof !== 'pyramid' || !b.front) continue; n++; const [A, B] = b.front, L = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], o = [-u[1], u[0]], R = roofsOf(b, 0), up = unit(o[0], 1.5, o[1]);
    const at = (y) => { const p = [A[0] + u[0] * L / 2, y, A[1] + u[1] * L / 2]; return eaveShadeAt(tell(roofOver(R, [p]), p), up); }; assert.ok(R && R.length === 1); assert.ok(at(b.top - 0.6) > 0.5, `${at(b.top - 0.6)}`); assert.ok(at(b.base + 0.3) < 0.1, `${at(b.base + 0.3)}`);
  }
  assert.ok(n > 10, `${n}`);
});
