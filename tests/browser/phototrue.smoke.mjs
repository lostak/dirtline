// Photo-true ground (src/phototrue.js): the satellite photo draped on the terrain must come out on screen as
// the photo's own colours on flat, sunlit ground in the day light, with and without the post pass.
// Renders the real ground material (src/world.js groundMaterial) on a flat plane under the real scene
// (src/scene.js: sun, sky light, fog, ACES) and reads the pixels back. Before the fix the lighting crushed
// the photo's darks and muddied its colours: forest canopy #2c3d22 came out #14230d, meadow #7f9154 as
// #728443, red sandstone #b0603c as #a04d2a (13 to 28 levels off per channel).
// Run: node tests/browser/phototrue.smoke.mjs (part of npm run test:browser)
import assert from 'node:assert/strict';
import { serve, chromium } from './harness.mjs';

const SWATCHES = {
  'forest canopy': '#2c3d22', 'dark conifer': '#1d2a1a', 'meadow': '#7f9154', 'dry grass': '#b4b48a',
  'bare dirt': '#8a7458', 'grey rock': '#8d8b86', 'red sandstone': '#b0603c', 'gravel road': '#a8a196',
};
// how far a channel may land from the photo (0..255). The post pass grades colour on purpose (a touch more
// saturation, warm highlights, cool shadows, vignette), so it gets a little more room.
const TOL = { plain: 9, post: 16 };

const PAGE = `<!doctype html><html><body style="margin:0;background:#000"><canvas id="c" width="160" height="120"></canvas>
<script type="module">
import * as THREE from '/vendor/three.module.min.js';
import { createScene } from '/src/scene.js';
import { groundMaterial } from '/src/world.js';
import { Post } from '/src/post.js';
const S = createScene(document.getElementById('c'), { antialias: false });
S.renderer.setPixelRatio(1); S.renderer.setSize(160, 120, false);
S.camera.aspect = 160 / 120; S.camera.fov = 30; S.camera.updateProjectionMatrix();
const geo = new THREE.PlaneGeometry(400, 400, 8, 8); geo.rotateX(-Math.PI / 2);
const mat = groundMaterial(); const mesh = new THREE.Mesh(geo, mat); S.scene.add(mesh);
let post = null;
window.measure = (hex, usePost) => {
  // the photo's bytes as they are (THREE.Color would turn the hex into linear values)
  const data = new Uint8Array([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).concat(255));
  const tex = new THREE.DataTexture(data, 1, 1); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  if (mat.map && mat.map.isDataTexture && mat.map !== tex) mat.map.dispose();
  mat.map = tex; mat.needsUpdate = true;
  // 60 m up, looking straight down: past the fine detail's reach, well inside the coarse detail's
  S.camera.position.set(0, 60, 0); S.camera.rotation.set(-Math.PI / 2, 0, 0); S.camera.updateMatrixWorld();
  S.sky.material.uniforms.post.value = usePost ? 1 : 0;
  if (usePost) { if (!post) post = new Post(S.renderer); post.render(S.scene, S.camera, S.sunDir); }
  else S.renderer.render(S.scene, S.camera);
  const gl = S.renderer.getContext(), px = new Uint8Array(40 * 40 * 4);
  gl.readPixels(60, 40, 40, 40, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const m = [0, 0, 0]; for (let i = 0; i < px.length; i += 4) { m[0] += px[i]; m[1] += px[i + 1]; m[2] += px[i + 2]; }
  return m.map((v) => v / 1600);
};
// a sheer wall 300 m off, painted from one photo colour: how much of its light and dark lies in level lines (rows) and in
// upright ones (columns), as shares of all of it, and its mean colour
window.wall = (hex) => {
  window.measure(hex, false); mesh.visible = false;
  const w = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat); w.position.set(37, 60, -300); S.scene.add(w); w.updateMatrixWorld();
  S.camera.position.set(37, 60, 0); S.camera.rotation.set(0, 0, 0); S.camera.updateMatrixWorld(); S.renderer.render(S.scene, S.camera);
  const gl = S.renderer.getContext(), W = 160, H = 120, px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
  S.scene.remove(w); mesh.visible = true;
  const L = [], sum = [0, 0, 0]; for (let i = 0; i < W * H; i++) { L.push(px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]); for (let c = 0; c < 3; c++) sum[c] += px[i * 4 + c] / (W * H); }
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, vari = (a) => { const m = mean(a); return mean(a.map((v) => (v - m) ** 2)); }, all = vari(L);
  const rows = Array.from({ length: H }, (_, j) => mean(L.slice(j * W, j * W + W))), cols = Array.from({ length: W }, (_, i) => mean(Array.from({ length: H }, (_, j) => L[j * W + i])));
  return { rows: vari(rows) / all, cols: vari(cols) / all, contrast: Math.sqrt(all) / mean(L), rgb: sum };
};
window.ready = true;
</script></body></html>`;

const { srv, origin } = await serve();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 160, height: 120 } });
  await ctx.route(`${origin}/__photo.html`, (rt) => rt.fulfill({ status: 200, contentType: 'text/html', body: PAGE }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${origin}/__photo.html`);
  await page.waitForFunction(() => window.ready, null, { timeout: 30000 });
  const rows = [];
  for (const usePost of [false, true]) {
    for (const [name, hex] of Object.entries(SWATCHES)) {
      const want = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      // preserveDrawingBuffer is off: render and read in the same task
      const got = await page.evaluate(([h, p]) => window.measure(h, p), [hex, usePost]);
      const off = Math.max(...got.map((v, i) => Math.abs(v - want[i])));
      rows.push({ post: usePost, name, want: hex, got: got.map(Math.round).join(','), off: Math.round(off * 10) / 10 });
    }
  }
  console.table(rows);
  assert.deepEqual(errors, []);
  for (const r of rows) assert.ok(r.off <= (r.post ? TOL.post : TOL.plain), `${r.name} (${r.want}) renders as ${r.got} with post ${r.post}: ${r.off} off`);
  // walls: granite is massive (streaks and cracks up and down, never courses of brick); red sandstone lies in level beds
  const grey = await page.evaluate(() => window.wall('#8d8b86')), red = await page.evaluate(() => window.wall('#b0603c')); console.log('walls', JSON.stringify({ grey, red }));
  assert.ok(grey.cols > grey.rows * 2, `granite has level lines: ${grey.rows.toFixed(2)} of its shading, upright ${grey.cols.toFixed(2)}`);
  assert.ok(red.rows > red.cols * 2, `sandstone lost its beds: level ${red.rows.toFixed(2)}, upright ${red.cols.toFixed(2)}`);
  for (const w of [grey, red]) assert.ok(w.contrast > 0.08 && w.contrast < 0.5, `a wall's contrast: ${w.contrast}`);
  assert.ok(Math.max(...grey.rgb) - Math.min(...grey.rgb) < 25 && red.rgb[0] > red.rgb[1] * 1.25, 'each in its own colour'); assert.deepEqual(errors, []);
  console.log('photo-true ground ok');
} finally { await browser.close(); srv.close(); }
