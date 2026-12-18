// Cloud shadows (src/cloudshade.js): one shared uniform dims direct sun under drifting clouds in every lit
// material. Checks the shader patch, that every material shares the uniform, the coverage per light preset,
// the drift direction and speed, and the fragment's world-position formula the shader relies on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { CLOUD, CLOUDS, installCloudShadows, cloudLevels, setClouds, driftClouds, cloudShadeAt } from '../src/cloudshade.js';

test('three is patched once: cloud shade multiplies the sun in the lights chunk; every material shares the uniform', () => {
  assert.equal(installCloudShadows(), false, 'already installed at import');
  assert.match(THREE.ShaderChunk.lights_pars_begin, /uniform vec4 cloudShadow;[\s\S]*float cloudShade\(vec3 wp\)/);
  assert.match(THREE.ShaderChunk.lights_fragment_begin, /getDirectionalLightInfo\( directionalLight, directLight \);\s*directLight\.color \*= cloudShade\(/);
  for (const k of ['lambert', 'phong', 'standard', 'physical']) {
    const u = THREE.UniformsUtils.clone(THREE.ShaderLib[k].uniforms);              // what a material compiles with
    assert.equal(u.cloudShadow.value, CLOUD, `${k} shares the live array`);
  }
});

test('cloudLevels: none when clear or overcast, broken cloud in between', () => {
  assert.equal(cloudLevels(0).strength, 0);
  const day = cloudLevels(0.55);
  assert.ok(Math.abs(day.coverage - 0.3575) < 1e-9 && day.strength === CLOUDS.STRENGTH);
  assert.equal(cloudLevels(1).strength, 0, 'overcast light is already flat');
  assert.ok(cloudLevels(0.9).strength < CLOUDS.STRENGTH && cloudLevels(0.9).strength > 0);
});

test('shade covers more ground as the sky clouds over, never darker than 1 - strength', () => {
  const frac = (cloud) => {
    setClouds(cloud); let n = 0, N = 0;
    for (let x = 0; x < 30000; x += 150) for (let z = 0; z < 30000; z += 150) {
      const s = cloudShadeAt(x, z); assert.ok(s >= 1 - CLOUDS.STRENGTH - 1e-9 && s <= 1);
      if (s < 1 - CLOUDS.STRENGTH / 2) n++; N++;
    }
    return n / N;
  };
  const a = frac(0.3), b = frac(0.55), c = frac(0.75);
  assert.ok(a < b && b < c, `${a} < ${b} < ${c}`);
  assert.ok(b > 0.12 && b < 0.5, `day: ${(b * 100).toFixed(0)}% of the ground in cloud shade`);
  setClouds(0.55, false); assert.equal(cloudShadeAt(1234, 567), 1, 'off on Low');
});

test('shadows drift with the wind at its speed', () => {
  setClouds(0.55); CLOUD[0] = CLOUD[1] = 0;
  const pts = []; for (let i = 0; i < 50; i++) pts.push([i * 97.3, i * 61.1]);
  const before = pts.map(([x, z]) => cloudShadeAt(x, z));
  driftClouds(10);
  const [wx, wz] = CLOUDS.WIND;
  pts.forEach(([x, z], i) => assert.ok(Math.abs(cloudShadeAt(x + wx * 10, z + wz * 10) - before[i]) < 1e-9, 'same shade, moved downwind'));
});

test('the shader\'s world position from view space: R^T (p - t) via vec4(p - V[3].xyz, 0) * V', () => {
  const cam = new THREE.PerspectiveCamera(); cam.position.set(120, 45, -300); cam.lookAt(10, 0, 50); cam.updateMatrixWorld();
  const V = cam.matrixWorldInverse.elements;                                       // column-major, like GLSL
  for (const w of [[0, 0, 0], [33, -4, 812], [-250, 70, 5]]) {
    const p = new THREE.Vector3(...w).applyMatrix4(cam.matrixWorldInverse);       // geometryPosition
    const v = [p.x - V[12], p.y - V[13], p.z - V[14], 0];
    const out = [0, 1, 2].map((j) => v[0] * V[j * 4] + v[1] * V[j * 4 + 1] + v[2] * V[j * 4 + 2] + v[3] * V[j * 4 + 3]);   // vec4 * mat4: dot with column j
    out.forEach((o, j) => assert.ok(Math.abs(o - w[j]) < 1e-6, `${o} vs ${w[j]}`));
  }
});
