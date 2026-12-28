// Rain on a road: where water stands on the tarmac, that the shader and the wheels agree on it, and rain as thin as rain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { RAIN, ROAD_POOL, ROAD_POOL_GLSL, POOL_MIRROR, POOL_NORMAL, roadPool, setWeather, WET } from '../src/rain.js';
import { ROAD, layRoads, RoadIndex, Roads, roadMaterial, roadMesh, roadGeo, tarTexture } from '../src/roads.js';
import { TAR, paintTar } from '../src/tarpaint.js';

const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const road = (o) => ({ cls: 'minor', w: 5.5, paved: true, bridge: false, lined: false, lot: false, pts: [[0, 0], [90, 20], [160, 90], [300, 120]], ...o });

test('the shader works out standing water by the same numbers', () => {
  const m = /pool = (.*?);\n/.exec(ROAD_POOL_GLSL)[1], lane = /float laneP = (.*?), pool/.exec(ROAD_POOL_GLSL)[1]; const text = m.replace('(vec4(normalize(vNormal), 0.0) * viewMatrix).y', 'ny');
  const f = new Function('smoothstep', 'abs', 'wear', 'chip', 'a', 'hw', 'ny', `const laneP = ${lane}; return ${text};`);
  for (const hw of [1.75, 2.75, 4.5]) for (let a = 0; a < hw; a += 0.11) for (const wear of [-0.2, 0, 0.13, 0.3]) for (const ny of [1, 0.995, 0.98, 0.9]) assert.ok(Math.abs(f(ss, Math.abs, wear, 0.1, a, hw, ny) - roadPool(wear, 0.1, a, hw, ny)) < 1e-3);
  assert.ok(roadPool(0.1, 0, 0.75, 1.75) > roadPool(0.1, 0, 0, 1.75), 'in the wheel tracks first'); assert.ok(roadPool(0.1, 0, 2.6, 2.75) > roadPool(0.1, 0, 2, 2.75) - 0.01, 'and at the edge'); assert.ok(roadPool(0.3, 0, 0.75, 1.75, 0.95) < ROAD_POOL.SHORE + 0.3 && roadPool(0.2, 0, 0.75, 1.75, 0.95) < ROAD_POOL.SHORE, 'it runs off a steep one');
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; roadMaterial().onBeforeCompile(sh); const F = sh.fragmentShader;
  assert.ok(F.includes(ROAD_POOL_GLSL) && F.includes(POOL_MIRROR('0.45')) && F.includes(POOL_NORMAL('vTar', true))); assert.ok(F.indexOf('float tPud') < F.indexOf(ROAD_POOL_GLSL)); assert.ok(F.indexOf(POOL_MIRROR('0.45')) < F.indexOf('#include <opaque_fragment>')); assert.equal(F.split('vec3 mirrored(').length, 2);
});
test('where on a road a spot is: as the tarmac is laid', () => {
  const [r] = layRoads([road({})]), I = new RoadIndex([r]), g = roadGeo(); assert.ok(roadMesh(r, () => 0, g)); let n = 0;
  for (let i = 0; i < g.pos.length / 3; i++) { if (g.side[i * 4] === 0 && g.side[i * 4 + 1] === 0 && g.side[i * 4 + 2] === 0) continue; const lat = g.rd[i * 4], s = g.rd[i * 4 + 1], hw = g.rd[i * 4 + 2], x = g.pos[i * 3], z = g.pos[i * 3 + 2], k = 0.6 * hw / Math.abs(lat), cx = x - g.side[i * 4], cz = z - g.side[i * 4 + 2], p = I.place(cx + (x - cx) * k, cz + (z - cz) * k); if (s < 3 || s > 330) continue; assert.ok(p, `${x} ${z}`); assert.ok(Math.abs(p.s - s) < 0.7, `${p.s} for ${s}`); assert.ok(Math.abs(p.lat - Math.sign(lat) * hw * 0.6) < 0.12, `${p.lat} for ${lat}`); n++; }
  assert.ok(n > 100); assert.equal(I.place(0, 40), null); const wide = layRoads([road({}), road({ cls: 'primary', w: 9, pts: [[45, -40], [45, 60]] })]); assert.equal(new RoadIndex(wide).place(45, 10).r.cls, 'primary', 'the wider lies on top');
});
test('the wheels find water where it is drawn, on a few roads in a hundred metres, never on a dry day or a bridge', () => {
  const T = tarTexture(), was = [T.image.data, ...WET]; T.image.data = paintTar(); try {
    const R = new Roads(new THREE.Group()), lay = (o) => { const L = layRoads([road({ pts: [[0, 0], [250, 0]], ...o })]); R.list = L; R.index = new RoadIndex(L); return L[0]; }; let wet = 0, n = 0; const r = lay({});
    const N = TAR.SIZE, B = (u, v) => T.image.data[(Math.floor((v - Math.floor(v)) * N) * N + Math.floor((u - Math.floor(u)) * N)) * 4 + 2] / 255 - 0.5, age = Math.round(r.age * 255) / 255;
    for (let x = 5; x < 245; x += 0.9) for (let z = -2.6; z < 2.7; z += 0.4) { const k = 1 / (TAR.M * TAR.FAR), want = Math.min(1, Math.max(0, (roadPool(B(x * k, (z + age * 97) * k), 0, Math.abs(z), 2.75) - ROAD_POOL.SHORE) / 0.12)), got = R.pool(x, z); assert.ok(Math.abs(got - want) < 1e-9, `${got} for ${want}`); n++; if (got > 0) wet++; }
    assert.ok(wet > n * 0.04 && wet < n * 0.35, `${wet} of ${n} spots under water`); assert.equal(R.pool(100, 9), 0); lay({ bridge: true }); assert.equal(R.pool(100, 0.75), 0); lay({ paved: false }); assert.equal(R.pool(100, 0.75), 0);
  } finally { T.image.data = was[0]; }
});
test('a raindrop near you is a thread, not a stick', () => { assert.ok(RAIN.WIDTH * 2 < 0.007 && RAIN.WIDTH * 2 > 0.002); const px = (d) => 2 * RAIN.WIDTH * 1600 / (2 * d * Math.tan(35 * Math.PI / 180)); assert.ok(px(2) < 7); });
