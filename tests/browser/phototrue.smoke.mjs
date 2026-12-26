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
const TOL = { plain: 17, post: 16 };   // both have the grade (src/look.js): Low's is near enough the same

const PAGE = `<!doctype html><html><body style="margin:0;background:#000"><canvas id="c" width="160" height="120"></canvas>
<script type="module">
import * as THREE from '/vendor/three.module.min.js';
import { createScene } from '/src/scene.js';
import { groundMaterial } from '/src/world.js';
import { detailTexture } from '/src/sward.js';
import { paintDetail } from '/src/detail-paint.js';
if (!location.search.includes('plain')) { const t = detailTexture(); t.image.data = paintDetail(); t.needsUpdate = true; }   // (the tile worker's job in the game; ?plain: before it is done)
import { Post } from '/src/post.js';
import { CastShade } from '/src/castshade.js';
import { GroundShade } from '/src/groundshade.js';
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
// a rider's shadow (src/castshade.js), here of a 1.6 m block: the ground in it must come out as the ground does with no sun
let cast = null, block = null, stones = null;
window.shadow = (hex, usePost) => {
  window.measure(hex, usePost);
  if (!cast) { cast = new CastShade(S.renderer, S.scene); block = new THREE.Group(); block.add(new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.4, 1.6))); block.children[0].position.y = 0.92; block.position.y = 5; }
  const s = S.sunDir, hit = [-(5.92 * s.x) / s.y, -(5.92 * s.z) / s.y], gl = S.renderer.getContext(), near = S.camera.near;
  S.camera.position.set(hit[0], 4, hit[1]); S.camera.rotation.set(-Math.PI / 2, 0, 0); S.camera.updateMatrixWorld();
  const look = (on, sun) => {
    const was = S.sun.intensity; S.sun.intensity = was * sun; cast.on = on; cast.cells.length = 0; cast.update([{ model: block }], S.camera.position, s, 1, () => 0);
    if (usePost) post.render(S.scene, S.camera, S.sunDir); else S.renderer.render(S.scene, S.camera); S.sun.intensity = was;
    const all = new Uint8Array(160 * 120 * 4); gl.readPixels(0, 0, 160, 120, gl.RGBA, gl.UNSIGNED_BYTE, all);
    const at = (x0, y0, n) => { const m = [0, 0, 0]; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) m[c] += all[((y0 + j) * 160 + x0 + i) * 4 + c] / n / n; return m; };
    return { mid: at(70, 50, 20), rim: at(4, 4, 12) };
  };
  const out = { lit: look(false, 1), cast: look(true, 1), none: look(false, 0) }; cast.on = false; cast.mesh.visible = false;
  // and a stone's (src/groundshade.js): 1 m wide each way, its shadow running past the middle of the picture
  if (!stones) { stones = new GroundShade(S.scene); stones.setQuality('high'); }
  const l = Math.hypot(s.x, s.z), none = { chunks: new Map() }, lying = [{ x: hit[0] + 3 * s.x / l, y: 0, z: hit[1] + 3 * s.z / l, r: 1, h: 4, fx: 0, fz: 0 }];
  stones.reset(); stones.update(hit[0], hit[1], s, 1, () => 0, { turn: 1, lying }, none, none); out.stone = look(false, 1); stones.mesh.visible = false; return out;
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
  await ctx.route(`${origin}/__photo.html*`, (rt) => rt.fulfill({ status: 200, contentType: 'text/html', body: PAGE }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const rows = [];
  for (const [tile, usePost] of [['?plain', false], ['?plain', true], ['', false], ['', true]]) {   // (before the ground's detail is painted, and after)
    if (!usePost) { await page.goto(`${origin}/__photo.html${tile}`); await page.waitForFunction(() => window.ready, null, { timeout: 30000 }); }
    for (const [name, hex] of Object.entries(SWATCHES)) {
      const want = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      // preserveDrawingBuffer is off: render and read in the same task
      const got = await page.evaluate(([h, p]) => window.measure(h, p), [hex, usePost]);
      const off = Math.max(...got.map((v, i) => Math.abs(v - want[i])));
      rows.push({ detail: tile || 'painted', post: usePost, name, want: hex, got: got.map(Math.round).join(','), raw: got, off: Math.round(off * 10) / 10 });
    }
  }
  console.table(rows.map(({ raw, ...r }) => r));
  assert.deepEqual(errors, []);
  // until the detail is painted the ground has the colour it will have then (one flat tone: to a step of the screen's)
  for (const r of rows.filter((q) => q.detail === '?plain')) { const p = rows.find((q) => q.detail === 'painted' && q.post === r.post && q.name === r.name), d = Math.max(...r.raw.map((v, i) => Math.abs(v - p.raw[i]))); assert.ok(d < 1.5, `${r.name}: ${r.got} before its detail, ${p.got} after`); }
  for (const r of rows.filter((q) => q.detail === 'painted')) assert.ok(r.off <= (r.post ? TOL.post : TOL.plain), `${r.name} (${r.want}) renders as ${r.got} with post ${r.post}, detail ${r.detail}: ${r.off} off`);
  // a rider's shadow takes the sun away and nothing else, on dark and light ground, straight to the screen and through the post pass
  for (const usePost of [false, true]) for (const name of ['forest canopy', 'bare dirt', 'dry grass']) {
    const r = await page.evaluate(([h, p]) => window.shadow(h, p), [SWATCHES[name], usePost]), sum = (v) => v[0] + v[1] + v[2], took = (sum(r.lit.mid) - sum(r.cast.mid)) / (sum(r.lit.mid) - sum(r.none.mid));
    console.log('shadow', name, usePost, JSON.stringify(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.mid.map(Math.round).join()]))), took.toFixed(2));
    const stone = (sum(r.lit.mid) - sum(r.stone.mid)) / (sum(r.lit.mid) - sum(r.none.mid)); assert.ok(stone > 0.75 && stone < 1.25, `${name}, post ${usePost}: a stone's shadow takes ${stone.toFixed(2)}`);
    assert.ok(took > 0.75 && took < 1.25, `${name}, post ${usePost}: the shadow takes ${took.toFixed(2)} of the sun's light`); assert.ok(Math.abs(sum(r.lit.rim) - sum(r.cast.rim)) < 2, 'and only where it falls');
  }
  // walls: granite is massive (streaks and cracks up and down, never courses of brick); red sandstone lies in level beds
  const grey = await page.evaluate(() => window.wall('#8d8b86')), red = await page.evaluate(() => window.wall('#b0603c')); console.log('walls', JSON.stringify({ grey, red }));
  assert.ok(grey.cols > grey.rows * 2, `granite has level lines: ${grey.rows.toFixed(2)} of its shading, upright ${grey.cols.toFixed(2)}`);
  assert.ok(red.rows > red.cols * 2, `sandstone lost its beds: level ${red.rows.toFixed(2)}, upright ${red.cols.toFixed(2)}`);
  for (const w of [grey, red]) assert.ok(w.contrast > 0.08 && w.contrast < 0.5, `a wall's contrast: ${w.contrast}`);
  assert.ok(Math.max(...grey.rgb) - Math.min(...grey.rgb) < 25 && red.rgb[0] > red.rgb[1] * 1.25, 'each in its own colour'); assert.deepEqual(errors, []);
  console.log('photo-true ground ok');
} finally { await browser.close(); srv.close(); }
