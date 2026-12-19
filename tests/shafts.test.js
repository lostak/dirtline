// Light shafts (src/post.js): a quarter-size march toward the sun, only for presets that have them, sun ahead
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from '../vendor/three.module.min.js';
import { Post, SHAFTS, SHAFT_FRAG, shaftWeights } from '../src/post.js';
import { LIGHTS, RAYS } from '../src/scene.js';

test('shafts: the march weights fade toward the sun, shader uses the same numbers', () => {
  const w = shaftWeights();
  assert.equal(w.length, SHAFTS.STEPS); assert.equal(w[0], 1);
  for (let i = 1; i < w.length; i++) assert.ok(Math.abs(w[i] / w[i - 1] - SHAFTS.DECAY) < 1e-12);
  assert.ok(w[w.length - 1] > 0.2 && w[w.length - 1] < 0.5, 'the far end still counts, a little');
  assert.ok(SHAFT_FRAG.includes(`for (int i = 0; i < ${SHAFTS.STEPS}; i++)`) && SHAFT_FRAG.includes(`w *= ${SHAFTS.DECAY.toFixed(3)};`));
  assert.ok(SHAFT_FRAG.includes(`smoothstep(${SHAFTS.LUM[0].toFixed(2)}, ${SHAFTS.LUM[1].toFixed(2)}, dot(s, vec3(0.2126, 0.7152, 0.0722)))`), 'only bright open sky lights a shaft');
  assert.ok(SHAFT_FRAG.includes(`(sun.xy - vUv) * ${SHAFTS.REACH.toFixed(2)} / ${SHAFTS.STEPS.toFixed(1)}`));
  assert.ok(SHAFT_FRAG.includes('if (sun.z <= 0.0) { gl_FragColor = vec4(0.0); return; }'));
});

test('shafts: strongest at golden hour, none under cloud', async () => {
  assert.equal(LIGHTS.overcast.rays || 0, 0); assert.equal(LIGHTS.rain.rays || 0, 0);
  assert.ok(LIGHTS.golden.rays > LIGHTS.dusk.rays && LIGHTS.dusk.rays > LIGHTS.day.rays && LIGHTS.day.rays > 0);
  assert.ok(Math.max(...Object.values(LIGHTS).map((l) => l.rays || 0)) <= 0.8);
  assert.ok((await readFile(new URL('../src/scene.js', import.meta.url), 'utf8')).includes('RAYS[0] = L.rays || 0;'));
});

test('shafts: the pass runs at a quarter size only when the preset has them and the sun is ahead', () => {
  const calls = [];
  const r = {
    getDrawingBufferSize: (v) => v.set(1600, 900),
    setRenderTarget: (t) => calls.push(t), render: () => {},
  };
  const post = new Post(r), cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 1e5);
  cam.position.set(0, 0, 0); cam.lookAt(0, 0.2, -1); cam.updateMatrixWorld();
  const ahead = new THREE.Vector3(0, 0.25, -1).normalize(), behind = ahead.clone().negate();
  const run = (rays, sun) => { calls.length = 0; RAYS[0] = rays; post.render(new THREE.Scene(), cam, sun, () => {}); return calls.includes(post.shaftRT); };
  assert.equal(run(0.6, ahead), true);
  assert.deepEqual([post.shaftRT.width, post.shaftRT.height], [1600 / SHAFTS.SCALE, 900 / SHAFTS.SCALE]);
  assert.ok(Math.abs(post.mat.uniforms.rays.value - 0.6) < 1e-6);
  assert.equal(run(0, ahead), false, 'overcast: no extra pass'); assert.equal(post.mat.uniforms.rays.value, 0);
  assert.equal(run(0.6, behind), false, 'sun behind: no extra pass'); assert.equal(post.mat.uniforms.rays.value, 0);
  assert.equal(post.quad.material, post.mat, 'final pass draws with the grade material');
  assert.ok(post.mat.fragmentShader.includes(`c += glare * texture2D(tShafts, vUv).r * rays * sun.z * ${SHAFTS.GAIN.toFixed(2)};`));
  RAYS[0] = 0; post.dispose();
});
