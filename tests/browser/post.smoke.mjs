// The post pass (src/post.js) skips resolving the MSAA depth and stencil buffers out of its half-float target:
// nothing reads them after the scene. This renders the real scene (sky, sun, fog, depth-sorted overlapping
// meshes, a transparent one) through the pass both ways and checks that not one pixel changes.
// Run: node tests/browser/post.smoke.mjs (part of npm run test:browser)
import assert from 'node:assert/strict';
import { serve, chromium } from './harness.mjs';

const PAGE = `<!doctype html><html><body style="margin:0;background:#000"><canvas id="c" width="320" height="200"></canvas>
<script type="module">
import * as THREE from '/vendor/three.module.min.js';
import { createScene } from '/src/scene.js';
import { Post } from '/src/post.js';
import { Ready } from '/src/ready.js';
const S = createScene(document.getElementById('c'), { antialias: false });
S.renderer.setPixelRatio(1); S.renderer.setSize(320, 200, false);
S.camera.aspect = 320 / 200; S.camera.updateProjectionMatrix();
S.camera.position.set(0, 6, 18); S.camera.lookAt(0, 2, 0); S.camera.updateMatrixWorld();
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#6f8a4a' }));
S.scene.add(ground);
for (let i = 0; i < 12; i++) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2 + (i % 4), 2), new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(i / 12, 0.6, 0.5) }));
  m.position.set((i % 4) * 3 - 4.5, 1, -Math.floor(i / 4) * 4 + Math.sin(i) * 1.5); m.rotation.y = i * 0.7; S.scene.add(m);
}
const glass = new THREE.Mesh(new THREE.SphereGeometry(3, 24, 16), new THREE.MeshLambertMaterial({ color: '#88aaff', transparent: true, opacity: 0.5, depthWrite: false }));
glass.position.set(1, 3, 2); S.scene.add(glass);
S.sky.material.uniforms.post.value = 1;
window.shot = (resolve) => {
  const post = new Post(S.renderer);
  if (resolve) { post.rt.resolveDepthBuffer = true; post.rt.resolveStencilBuffer = true; }
  post.render(S.scene, S.camera, S.sunDir);
  const gl = S.renderer.getContext(), px = new Uint8Array(320 * 200 * 4);
  gl.readPixels(0, 0, 320, 200, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const flags = [post.rt.resolveDepthBuffer, post.rt.resolveStencilBuffer];
  post.rt.dispose();
  return { px: Array.from(px), flags };
};
// a few pixels that are no number, in the format that keeps them, with the lamps lit so that the frame blooms: how many of the picture's pixels go black
window.speck = async (bits) => {
  const { windowLight } = await import('/src/scene.js'), gl = S.renderer.getContext(), ask = gl.getInternalformatParameter.bind(gl), was = windowLight.value;
  gl.getInternalformatParameter = (a, f, p) => (f === gl.R11F_G11F_B10F ? new Int32Array([2]) : ask(a, f, p)); const post = new Post(S.renderer); gl.getInternalformatParameter = ask; windowLight.value = 0.5;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, toneMapped: false, uniforms: { bits: { value: bits } }, vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'precision highp float; uniform int bits; out vec4 o; void main() { o = vec4(vec3(uintBitsToFloat(uint(bits))), 1.0); }' })); m.position.set(0, 7, 3); S.scene.add(m);
  post.render(S.scene, S.camera, S.sunDir); const px = new Uint8Array(320 * 200 * 4); gl.readPixels(0, 0, 320, 200, gl.RGBA, gl.UNSIGNED_BYTE, px); let black = 0; for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] < 6) black++;
  const small = post.small, bloom = post.mat.uniforms.bloom.value; S.scene.remove(m); post.dispose(); windowLight.value = was; return { black, small, bloom };
};
// programs built beforehand (src/ready.js): how many the real renderer still makes while it draws
window.built = async () => {
  const S2 = createScene(document.createElement('canvas'), { antialias: false }), gl = S2.renderer.getContext(), link = gl.linkProgram.bind(gl); let n = 0; gl.linkProgram = (p) => { n++; link(p); };
  S2.renderer.setSize(64, 40, false); S2.setShadows(false); const make = (m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), m); S2.scene.add(o); return o; };
  make(new THREE.MeshLambertMaterial({ color: 'red' })); make(new THREE.MeshStandardMaterial({ color: 'blue' })).position.x = 3; S2.camera.position.set(0, 1, 9); S2.camera.updateMatrixWorld();
  const post = new Post(S2.renderer), ready = new Ready(S2.renderer), far = new THREE.Group(); far.add(new THREE.Mesh(new THREE.BoxGeometry(900, 200, 9), new THREE.MeshLambertMaterial({ color: 'green' }))); far.children[0].position.z = -5000; S2.scene.add(far);
  const draw = () => { const was = n; ready.look(S2.scene, S2.camera, post.rt); post.render(S2.scene, S2.camera, S2.sunDir, (t) => S2.draw(t, far)); return n - was; };
  await ready.all([...S2.passes(post.rt, far), ...post.passes()]); const all = n, first = draw(), again = draw(), late = make(new THREE.MeshPhongMaterial({ color: 'white' })); ready.look(S2.scene, S2.camera, post.rt); const started = n, hid = late.layers.mask;
  for (let i = 0; i < 200 && (!late.layers.mask || ready.later.length); i++) { await new Promise((ok) => setTimeout(ok, 10)); ready.look(S2.scene, S2.camera, post.rt); } const shown = late.layers.mask, was = n; draw(); return { all, first, again, hid, shown, started: started - all - first - again, drawn: n - was };
};
// the share of the depth range each part of a frame is drawn into: the shadow map must have all of it (src/scene.js), or everything in it stands nearer the sun
window.ranges = () => {
  const S3 = createScene(document.createElement('canvas'), { antialias: false }), gl = S3.renderer.getContext(), got = {}, note = (k) => () => { got[k] = Array.from(gl.getParameter(gl.DEPTH_RANGE)).map((v) => +v.toFixed(3)); };
  S3.renderer.setSize(64, 40, false); S3.setShadows(true); S3.follow(new THREE.Vector3()); const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshLambertMaterial()); box.castShadow = box.receiveShadow = true; box.onBeforeShadow = note('shadow'); box.onBeforeRender = note('near'); S3.scene.add(box);
  const far = new THREE.Group(), hill = new THREE.Mesh(new THREE.BoxGeometry(900, 200, 9), new THREE.MeshLambertMaterial()); hill.position.z = -5000; hill.onBeforeRender = note('far'); far.add(hill); S3.camera.position.set(0, 1, 9); S3.camera.updateMatrixWorld(); S3.draw(null, far); note('after')(); return got;
};
window.ready = true;
</script></body></html>`;

const { srv, origin } = await serve();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 200 } });
  await ctx.route(`${origin}/__post.html`, (rt) => rt.fulfill({ status: 200, contentType: 'text/html', body: PAGE }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${origin}/__post.html`);
  await page.waitForFunction(() => window.ready, null, { timeout: 30000 });
  const off = await page.evaluate(() => window.shot(false));
  const on = await page.evaluate(() => window.shot(true));
  assert.deepEqual(errors, []);
  assert.deepEqual(off.flags, [false, false], 'the game\'s post target does not resolve depth or stencil');
  let diff = 0, lit = 0;
  for (let i = 0; i < on.px.length; i++) { if (on.px[i] !== off.px[i]) diff++; if (i % 4 !== 3 && off.px[i] > 8) lit++; }
  assert.ok(lit > 320 * 200, 'the frame actually drew something');
  assert.equal(diff, 0, `${diff} channel values changed`);
  const b = await page.evaluate(() => window.built()); assert.ok(b.all >= 6, JSON.stringify(b)); assert.ok(b.first === 0 && b.again === 0, `drawing builds nothing any more: ${JSON.stringify(b)}`);
  assert.deepEqual([b.hid, b.shown, b.started, b.drawn], [0, 1, 1, 0], `a newcomer waits out of sight, built once: ${JSON.stringify(b)}`); console.log('programs:', JSON.stringify(b));
  assert.deepEqual(await page.evaluate(() => window.ranges()), { shadow: [0, 1], near: [0, 0.95], far: [0.95, 1], after: [0, 1] });
  const plain = await page.evaluate(() => window.speck(0x3f000000)); assert.ok(!plain.small && plain.bloom > 0, JSON.stringify(plain));
  for (const bits of [0x7fc00000, 0x7f800000]) { const k = await page.evaluate((b) => window.speck(b), bits); assert.ok(k.black <= plain.black + 60, `a speck that is no number spread to ${k.black - plain.black} pixels`); console.log('speck:', bits.toString(16), k.black - plain.black, 'black pixels'); }
  console.log('post pass: depth/stencil resolve skipped, 0 pixels changed');
} finally { await browser.close(); srv.close(); }
