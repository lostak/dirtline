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
  console.log('post pass: depth/stencil resolve skipped, 0 pixels changed');
} finally { await browser.close(); srv.close(); }
