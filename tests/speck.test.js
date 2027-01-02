// A pixel that is no number must not get into the bloom, which made a black box of it (src/speck.js). The picture itself: tests/browser/post.smoke.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { SPECK, broken, installSpeckGuard } from '../src/speck.js';
import { Bloom } from '../src/bloom.js';
import { SHAFT_FRAG } from '../src/post.js';
import { darkMaterial } from '../src/castshade.js';
import { photoGlsl } from '../src/phototrue.js';
import fs from 'node:fs';

test('told by its bits: no number and no end, in any of the three colours; everything a frame can hold is fine', () => {
  for (const c of [[NaN, 0, 0], [0, NaN, 1], [1, 1, Infinity], [0, -Infinity, 0], [Infinity, -Infinity, 0]]) assert.equal(broken(c), true, String(c));
  for (const c of [[0, 0, 0], [65504, 65504, 65504], [1e-40, 0, 0], [-3, 2, 1], [SPECK.MOST, 0, 0]]) assert.equal(broken(c), false, String(c));
});
test('every lit surface goes through the guard, once', () => {
  const T = { ShaderChunk: { opaque_fragment: 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );', lights_lambert_fragment: 'L', lights_physical_fragment: 'P' } }; assert.equal(installSpeckGuard(T), true); assert.equal(installSpeckGuard(T), false);
  assert.match(T.ShaderChunk.opaque_fragment, /clamp\( outgoingLight, 0\.0, 1000\.0 \), diffuseColor\.a/); assert.throws(() => installSpeckGuard({ ShaderChunk: { opaque_fragment: 'x' } }), /new hook/);
  // and gives back no more light than falls on it, but for the photo on the ground
  for (const [k, was] of [['lambert', 'L'], ['physical', 'P']]) assert.equal(T.ShaderChunk[`lights_${k}_fragment`], `#ifndef PHOTO_TRUE\ndiffuseColor.rgb = clamp( diffuseColor.rgb, 0.0, 1.0 );\n#endif\n${was}`);
  assert.equal(photoGlsl().split('#define PHOTO_TRUE\n').length, 2); for (const k of ['lambert', 'standard']) { const f = THREE.ShaderLib[k].fragmentShader, n = f.indexOf(`#include <lights_${k === 'lambert' ? k : 'physical'}_fragment>`); assert.ok(n > f.indexOf('#include <color_fragment>') && n < f.indexOf('#include <lights_fragment_begin>'), k); }
});
test('a shadow never lights anything up, however far past its ends its numbers are worked out', () => {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: '' }; darkMaterial('x', {}, { pars: '' }, { pars: '', main: '' }).onBeforeCompile(sh); const f = sh.fragmentShader;
  const line = f.match(/vec3 left = (.*);/)[1]; assert.match(f, /skyL = max\(vSky, 0\.0\), sunL = max\(vSun, 0\.0\)/);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), left = new Function('skyL', 'sunL', 'sky', 'hit', 'clamp', 'max', 'vec3', `return ${line}`), at = (S, L, sky, hit) => left(Math.max(S, 0), Math.max(L, 0), sky, hit, clamp, Math.max, (v) => v);
  // as before wherever the numbers are sound
  for (const S of [0.2, 1, 3]) for (const L of [0, 0.5, 4]) for (const sky of [0.45, 0.8, 1]) for (const hit of [0, 0.3, 1]) assert.ok(Math.abs(at(S, L, sky, hit) - (S * sky + L * (1 - hit)) / (S + L)) < 1e-12);
  for (const S of [-9, -0.1, 0, 2]) for (const L of [-30, -0.1, 0, 5]) for (const sky of [-4, 0.5, 7]) for (const hit of [-50, 0, 0.5, 20]) { const v = at(S, L, sky, hit); assert.ok(v >= 0 && v <= 1, `${[S, L, sky, hit]}: ${v}`); }
});
test('whoever reads the finished frame looks at what it reads', () => {
  const reads = (s) => (s.match(/texture(2D|Lod)\(t(Scene)?,/g) || []).length, safe = (s) => (s.match(/sound\(texture(2D|Lod)\(t(Scene)?,/g) || []).length;
  const b = new Bloom(new THREE.Texture()); assert.equal(reads(b.pick.fragmentShader), 1); assert.equal(safe(b.pick.fragmentShader), 1); assert.equal(reads(SHAFT_FRAG), 1); assert.equal(safe(SHAFT_FRAG), 1);
  const post = fs.readFileSync(new URL('../src/post.js', import.meta.url), 'utf8'), bare = post.split('\n').filter((l) => /texture(2D|Lod)\(tScene,/.test(l) && !/sound\(texture/.test(l)); assert.ok(bare.every((l) => /press\(/.test(l)), bare.join()); assert.match(post, /return broken\(c\) \? sound\(/);
  // and a surface seen edge-on has a normal of its own: |det| is 0 there
  for (const f of fs.readdirSync(new URL('../src/', import.meta.url)).filter((n) => n.endsWith('.js'))) assert.doesNotMatch(fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'), /normalize\(abs\(det\) \*/, f);
});
test('light worked out at the corners is never read beside the shape: both halves of the shader say so', () => {
  const src = fs.readFileSync(new URL('../src/leaflight.js', import.meta.url), 'utf8');
  for (const v of ['vLit', 'vHaze', 'vLeafL']) { const all = src.match(new RegExp(`(centroid )?varying vec\\d ${v};`, 'g')); assert.equal(all.length, 2, v); assert.ok(all.every((l) => l.startsWith('centroid ')), v); }
});
