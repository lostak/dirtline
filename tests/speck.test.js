// A pixel that is no number must not get into the bloom, which made a black box of it (src/speck.js). The picture itself: tests/browser/post.smoke.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { SPECK, broken, installSpeckGuard } from '../src/speck.js';
import { Bloom } from '../src/bloom.js';
import { SHAFT_FRAG } from '../src/post.js';
import fs from 'node:fs';

test('told by its bits: no number and no end, in any of the three colours; everything a frame can hold is fine', () => {
  for (const c of [[NaN, 0, 0], [0, NaN, 1], [1, 1, Infinity], [0, -Infinity, 0], [Infinity, -Infinity, 0]]) assert.equal(broken(c), true, String(c));
  for (const c of [[0, 0, 0], [65504, 65504, 65504], [1e-40, 0, 0], [-3, 2, 1], [SPECK.MOST, 0, 0]]) assert.equal(broken(c), false, String(c));
});
test('every lit surface goes through the guard, once', () => {
  const T = { ShaderChunk: { opaque_fragment: 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );' } }; assert.equal(installSpeckGuard(T), true); assert.equal(installSpeckGuard(T), false);
  assert.match(T.ShaderChunk.opaque_fragment, /clamp\( outgoingLight, 0\.0, 1000\.0 \), diffuseColor\.a/); assert.throws(() => installSpeckGuard({ ShaderChunk: { opaque_fragment: 'x' } }), /new hook/);
});
test('whoever reads the finished frame looks at what it reads', () => {
  const reads = (s) => (s.match(/texture(2D|Lod)\(t(Scene)?,/g) || []).length, safe = (s) => (s.match(/sound\(texture(2D|Lod)\(t(Scene)?,/g) || []).length;
  const b = new Bloom(new THREE.Texture()); assert.equal(reads(b.pick.fragmentShader), 1); assert.equal(safe(b.pick.fragmentShader), 1); assert.equal(reads(SHAFT_FRAG), 1); assert.equal(safe(SHAFT_FRAG), 1);
  const post = fs.readFileSync(new URL('../src/post.js', import.meta.url), 'utf8'), bare = post.split('\n').filter((l) => /texture(2D|Lod)\(tScene,/.test(l) && !/sound\(texture/.test(l)); assert.ok(bare.every((l) => /press\(/.test(l)), bare.join()); assert.match(post, /return broken\(c\) \? sound\(/);
  // and a surface seen edge-on has a normal of its own: |det| is 0 there
  for (const f of fs.readdirSync(new URL('../src/', import.meta.url)).filter((n) => n.endsWith('.js'))) assert.doesNotMatch(fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'), /normalize\(abs\(det\) \*/, f);
});
