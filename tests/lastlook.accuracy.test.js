// What a lake mirrors on High (src/lastlook.js): the ray that leaves the water, followed through the last picture. Here the picture is worked out
// exactly, from a made-up shore, so where the ray must arrive is known.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { LOOK, LOOK_U, LOOK_GLSL, LastLook, follow, wanted } from '../src/lastlook.js';

// a lake at y = 0, 90 m across ahead of the eye (-z); behind it a wall (trees) `tall` m high at z = -90; the rider: a slab 6 m in front of the eye
function shore({ eye = [0, 4, 0], tall = 18, rider = false, down = 0.04 } = {}) {
  const cam = new THREE.PerspectiveCamera(64, 16 / 9, 0.3, 6e4); cam.position.set(...eye); cam.rotation.x = -down; cam.updateMatrixWorld(); const M = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), W = 560, H = 315, pixel = 2 * Math.tan(32 * Math.PI / 180) / (2 * H);   // (the picture kept, half of 1120 x 630)
  const cast = (x, y, z) => { const v = new THREE.Vector4(x, y, z, 1).applyMatrix4(M); return [v.x / v.w / 2 + 0.5, v.y / v.w / 2 + 0.5, v.w]; };
  const fwd = cam.getWorldDirection(new THREE.Vector3()), seen = (u, v) => {   // (one look a pixel, as the picture has it)
    const px = (Math.min(W - 1, Math.floor(u * W)) + 0.75) / W * 2 - 1, py = (Math.min(H - 1, Math.floor(v * H)) + 0.75) / H * 2 - 1, d = new THREE.Vector3(px, py, 0.5).unproject(cam).sub(cam.position).normalize(); let t = Infinity;
    if (d.y < 0) { const k = -eye[1] / d.y; if (eye[2] + d.z * k > -90) t = k; }
    if (d.z < 0) { const k = (-90 - eye[2]) / d.z, y = eye[1] + d.y * k; if (y >= 0 && y <= tall) t = Math.min(t, k); }
    if (rider && d.z < 0) { const k = -6 / d.z, x = d.x * k, y = eye[1] + d.y * k; if (Math.abs(x) < 0.3 && y < 3 && y > 1) t = Math.min(t, k); }
    return { far: t === Infinity ? LOOK.SKY : t * d.dot(fwd), y: t === Infinity ? 1e4 : eye[1] + d.y * t };
  };
  return { cam, cast, far: (u, v) => seen(u, v).far, high: (u, v) => seen(u, v).y, go: (x, z) => { const d = new THREE.Vector3(x - eye[0], eye[1], z - eye[2]).normalize(); return [follow(cast, (u, v) => seen(u, v).far, (u, v) => seen(u, v).y, [x, 0, z], d.toArray(), pixel), d]; } };
}

test('the ray arrives where the shore stands on its head', () => {
  const S = shore(); let n = 0;
  for (let z = -20; z >= -86; z -= 3) for (const x of [-12, -3, 0, 9]) {
    const [r, d] = S.go(x, z), t = (z + 90) / -d.z, y = d.y * t; if (y > 17.5 || y < 0.6) continue;
    assert.ok(r.at, `nothing from ${x}, ${z} (must be ${y.toFixed(1)} m up the trees)`); const got = S.high(r.at[0], r.at[1]); assert.ok(Math.abs(got - y) < 0.9 + t * 0.03, `${x}, ${z}: ${got.toFixed(2)} m up, not ${y.toFixed(2)}`); n++;
  }
  assert.ok(n > 50, `${n}`);
});

test('the water never mirrors itself, however low the eye', () => {
  for (const up of [1.2, 2, 4, 9]) { const S = shore({ eye: [0, up, 0], tall: 0.1 }); for (let z = -4; z > -89; z -= 1.3) { const [r] = S.go(1, z); assert.ok(!r.at, `from ${up} m, at ${-z} m: ${JSON.stringify(r)}`); } }
  // (nor where its depth is drawn two pixels nearer than it is, as the offset that keeps it over its bed has it: a pale band lay over the far third of a pond)
  for (const up of [1.6, 3, 5]) { const S = shore({ eye: [0, up, 0], tall: 0.1 }), px = 2 * Math.tan(32 * Math.PI / 180) / 630, near = (u, v) => { const f = S.far(u, v); return f < 89 ? f * (1 - 2 * px * f / up) : f; }, high = (u, v) => { const f = S.far(u, v); return f < 89 ? up * (1 - near(u, v) / f) : S.high(u, v); }; let n = 0; for (let z = -4; z > -89; z -= 1.3) { const d = new THREE.Vector3(1, up, z).normalize(); assert.ok(!follow(S.cast, near, high, [1, 0, z], d.toArray(), px).at, `from ${up} m, at ${-z} m`); n++; } assert.ok(n > 60); }
  const offset = fs.readFileSync(new URL('../src/water.js', import.meta.url), 'utf8').match(/MeshPhongMaterial\(\{[^}]*polygonOffsetFactor: -(\d)/); assert.ok(LOOK.OVER[1] > +offset[1] + 1, 'the margin is wider than that offset');
  // (without that check it did)
  const S = shore({ eye: [0, 1.2, 0], tall: 0.1 }); let did = 0; for (let z = -4; z > -89; z -= 1.3) { const d = new THREE.Vector3(1, 1.2, z).normalize(); if (follow(S.cast, S.far, () => 1e3, [1, 0, z], d.toArray()).at) did++; } assert.ok(did > 5, `${did}`);
});

test('over the trees it is open sky, and out of the picture nobody knows', () => {
  const S = shore({ tall: 3 }); assert.ok(S.go(0, -14)[0].sky); const up = follow(S.cast, S.far, S.high, [0, 0, -30], [0, 1, 0]); assert.ok(up.off); const side = follow(S.cast, S.far, S.high, [0, 0, -30], [1, 0.02, 0]); assert.ok(side.off);
});

test('the rider in front of the lake is not in it', () => {
  const S = shore({ rider: true }); let n = 0;
  for (let z = -12; z > -80; z -= 2) { const [r] = S.go(0, z); if (!r.at) continue; assert.ok(Math.abs(r.at[2] - 90) < 12, `at ${z}: something ${r.at[2].toFixed(1)} m off`); n++; } assert.ok(n > 10, `${n}`);
});

test('how high a pixel lies is worked out from its distance alone, whichever way the camera looks', () => {
  const L = new LastLook(null, null, 0.95, ''), cam = new THREE.PerspectiveCamera(70, 1.6, 0.3, 6e4); cam.position.set(30, 812, -44); cam.rotation.set(-0.3, 1.1, 0.12, 'YXZ'); cam.setViewOffset(1000, 625, 20, -35, 1000, 625); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  wanted.on = true; L.render(() => {}, 801, 500, cam); assert.equal(LOOK_U.lastOn.value, 1); const H = LOOK_U.lastH.value;
  for (const p of [[10, 800, -60], [-40, 830, -90], [0, 812, -44]]) { const v = new THREE.Vector4(...p, 1).applyMatrix4(LOOK_U.lastM.value); assert.ok(Math.abs(H.w + v.w * (H.x * v.x / v.w + H.y * v.y / v.w + H.z) - p[1]) < 1e-3, `${p}`); }
  assert.deepEqual([L.rt.width, L.rt.height], [Math.floor(801 / LOOK.SIDE), 500 / LOOK.SIDE]); assert.deepEqual(LOOK_U.lastS.value.toArray(), [801, 500], 'an odd width too: which pixel each one is stays known');
  // no lake by: no picture is kept, and nothing is looked for
  wanted.on = false; let drew = 0; L.render(() => drew++, 800, 500, cam); assert.equal(drew, 0); assert.equal(LOOK_U.lastOn.value, 0); L.dispose();
});

test('the shader walks as the twin here does, and the near scene has the same share of the depth range with and without the far view', () => {
  for (const v of [LOOK.FROM, LOOK.GROW, LOOK.THICK[0], LOOK.THICK[1], LOOK.OVER[0], LOOK.OVER[1] * 2, LOOK.EDGE]) assert.ok(LOOK_GLSL.includes(v.toFixed(4)), `${v}`); assert.ok(LOOK_GLSL.includes(`i < ${LOOK.STEPS}`) && LOOK_GLSL.includes(`k < ${LOOK.REFINE}`));
  assert.ok(LOOK.FROM * LOOK.GROW ** (LOOK.STEPS - 1) > 120, 'reaches over a lake');
  const s = fs.readFileSync(new URL('../src/scene.js', import.meta.url), 'utf8'); assert.equal(s.match(/range\(0, SPLIT\); renderer\.render\(scene, camera\)|range\(0, SPLIT\);\n\s*renderer\.render\(scene, camera\)/g).length, 2);
  assert.match(fs.readFileSync(new URL('../src/ao.js', import.meta.url), 'utf8'), /\(1 \/ split\)\.toFixed\(9\)/, 'four decimals of it were 10% wrong a kilometre off');
});
