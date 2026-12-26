// The sky as it is drawn: the baked clouds (data/clouds.webp) read back where the plan put them, lit from the sun's side,
// brighter than the blue, and the brightest star of all standing where it stands over a park.
// Run: node tests/browser/sky.smoke.mjs (part of npm run test:browser)
import assert from 'node:assert/strict';
import { serve, chromium } from './harness.mjs';
import { cloudPlan } from '../../scripts/bake-clouds.mjs';
import { CLOUDP } from '../../src/cloudpaint.js';

const PAGE = `<!doctype html><html><body style="margin:0;background:#000"><canvas id="c" width="160" height="160"></canvas>
<script type="module">
import * as THREE from '/vendor/three.module.min.js';
import { createScene } from '/src/scene.js';
import { Loader } from '/src/loader.js';
import { CLOUD_U, growClouds, fadeClouds } from '/src/clouds.js';
import { Post } from '/src/post.js';
import { setHazePost } from '/src/scene.js';
import { loadStars, skyTurn, turned, equatorial } from '/src/stars.js';
const S = createScene(document.getElementById('c'), { antialias: false }), N = 160;
S.renderer.setPixelRatio(1); S.renderer.setSize(N, N, false); S.camera.aspect = 1; S.camera.fov = 8; S.camera.updateProjectionMatrix();
const loader = new Loader(); growClouds(loader); await loadStars(); while (CLOUD_U.tPuff.value.image.width < 2) await new Promise((r) => setTimeout(r, 50)); fadeClouds(1e9);
window.worker = !!loader.worker;
window.texels = (list) => list.map(([x, y]) => [...CLOUD_U.tPuff.value.image.data.slice((y * ${CLOUDP.W} + x) * 4, (y * ${CLOUDP.W} + x) * 4 + 4)]);
window.cover = () => { const d = CLOUD_U.tPuff.value.image.data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 127) n++; return n / (d.length / 4); };
// what is drawn looking along d: the middle's mean colour, and the brightest pixel (its place, 0..1 across and up)
window.look = (d, light) => {
  S.setLight(light.name, light.over ? { ...S.LIGHTS[light.name], ...light.over } : null); S.camera.position.set(0, 0, 0); setHazePost(false, S.renderer.toneMappingExposure); S.follow({ x: 0, y: 0, z: 0 }); S.sky.material.uniforms.time.value = 0; S.camera.lookAt(...d); S.camera.updateMatrixWorld(); S.renderer.render(S.scene, S.camera);
  const gl = S.renderer.getContext(), px = new Uint8Array(N * N * 4); gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const m = [0, 0, 0]; let best = -1, at = 0; for (let i = 0; i < N * N; i++) { const x = i % N, y = (i - x) / N, v = px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]; if (v > best) { best = v; at = i; } if (Math.abs(x - N / 2) < 20 && Math.abs(y - N / 2) < 20) for (let c = 0; c < 3; c++) m[c] += px[i * 4 + c]; }
  return { mean: m.map((v) => v / 39 / 39), best: best / 3, at: [at % N / N, Math.floor(at / N) / N] };
};
// the same sky and a lit, hazy wall under it, as Medium draws them (through the pass after the scene) and as Low does (straight to the screen): [r, g, b] in a grid of places
const wall = new THREE.Mesh(new THREE.PlaneGeometry(4000, 400), new THREE.MeshLambertMaterial({ color: '#8a7a5c' })), post = new Post(S.renderer); wall.position.set(0, -100, -2500);
window.twice = (name) => {
  S.setLight(name); S.setEye(1.2); S.scene.add(wall); S.camera.position.set(0, 0, 0); S.camera.fov = 40; S.camera.updateProjectionMatrix(); S.follow({ x: 0, y: 0, z: 0 }); S.sky.material.uniforms.time.value = 0; S.camera.lookAt(0, 0.1, -1); const points = S.scene.children.filter((o) => o.isPoints && o.visible); for (const o of points) o.visible = false;   // (a star on one of the places is a dot with a halo or without one: no matter of the sky's colour)
  S.camera.updateMatrixWorld();
  const gl = S.renderer.getContext(), out = [];
  for (const on of [true, false]) { S.sky.material.uniforms.post.value = on ? 1 : 0; setHazePost(on, S.renderer.toneMappingExposure, S.eye); post.mat.uniforms.sun.value.set(0, 0, 0); if (on) post.render(S.scene, S.camera, S.sunDir); else { S.renderer.setRenderTarget(null); S.renderer.render(S.scene, S.camera); }
    const px = new Uint8Array(N * N * 4), at = []; gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px); for (let y = 20; y < N - 20; y += 12) for (let x = 56; x < N - 50; x += 12) at.push([...px.slice((y * N + x) * 4, (y * N + x) * 4 + 3), y / N]); out.push(at); }
  for (const o of points) o.visible = true; S.scene.remove(wall); S.camera.fov = 8; S.camera.updateProjectionMatrix(); S.setEye(1); return out;
};
window.star = (ra, dec, lat, lon, t) => { S.turnStars(lat, lon, t); return turned(skyTurn(lat, lon, t), equatorial(ra, dec)); };
window.ready = true;
</script></body></html>`;

const { srv, origin } = await serve();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 160, height: 160 } }), page = await ctx.newPage(), errors = [];
  await ctx.route(`${origin}/__sky.html`, (rt) => rt.fulfill({ status: 200, contentType: 'text/html', body: PAGE }));
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${origin}/__sky.html`); await page.waitForFunction(() => window.ready, null, { timeout: 60000 }); assert.ok(await page.evaluate(() => window.worker), 'read by the tile worker');
  const { W, H, UP } = CLOUDP, plan = cloudPlan(), wrap = (x) => ((Math.round(x) % W) + W) % W;
  // the file: broken sky; solid in the middle of the clouds the plan has, clear under a base, brighter above than below
  const cover = await page.evaluate(() => window.cover()); assert.ok(cover > 0.15 && cover < 0.4, `${(cover * 100).toFixed(0)}% covered`);
  const big = plan.filter((c) => c.w > 60), mid = await page.evaluate((l) => window.texels(l), big.map((c) => [wrap(c.x), Math.round(c.y + c.h * 0.3)])); assert.ok(mid.filter((t) => t[3] > 200).length > big.length * 0.9, 'clouds where they were planned');
  const topless = await page.evaluate((l) => window.texels(l), Array.from({ length: W / 8 }, (_, i) => [i * 8, H - 2])); assert.ok(topless.every((t) => t[3] < 8), 'none is cut off at the top');
  // drawn: the biggest cloud, seen where the strip has it (day: cloud 0.55, so moved along by 0.55 * 3.7), with the sun behind us, then beyond it
  const q = plan.length - 1, c = plan[q], u = c.x / W - 0.55 * 3.7, az = u * Math.PI, el = (c.y + c.h * 0.45) / H * UP, d = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)], sun = (s) => { const v = [d[0] * s, 0.35, d[2] * s], l = Math.hypot(...v); return { name: 'day', over: { dir: v.map((k) => k / l) } }; };
  const front = await page.evaluate(([d, l]) => window.look(d, l), [d, sun(-1)]), back = await page.evaluate(([d, l]) => window.look(d, l), [d, sun(1)]), blue = await page.evaluate(([d, l]) => window.look(d, l), [[d[0] * 0.5, 0.95, d[2] * 0.5], sun(-1)]);
  const sum = (r) => r.mean[0] + r.mean[1] + r.mean[2]; console.log('cloud', JSON.stringify({ cover, front: front.mean.map(Math.round), back: back.mean.map(Math.round), blue: blue.mean.map(Math.round) }));
  assert.ok(front.mean[0] > 190 && Math.max(...front.mean) - Math.min(...front.mean) < 30, 'white with the sun on it'); assert.ok(sum(back) < sum(front) * 0.85 && sum(back) > sum(front) * 0.4, 'grey against the sun, not black'); assert.ok(blue.mean[2] > blue.mean[0] * 1.3, 'blue sky beside');
  // Sirius over Sedona, 11 PM on Christmas Eve: in the middle of the picture when you look where it stands, and gone behind an overcast
  const s = await page.evaluate(() => window.star(101.287, -16.716, 34.87, -111.76, Date.parse('2026-12-25T06:00:00Z'))), clear = { name: 'night', over: { cloud: 0, disc: 0 } };
  const star = await page.evaluate(([d, l]) => window.look(d, l), [s, clear]), none = await page.evaluate(([d, l]) => window.look(d, l), [s, { name: 'night', over: { cloud: 1, disc: 0, stars: 0 } }]);
  console.log('Sirius', JSON.stringify({ el: +(Math.asin(s[1]) * 57.2958).toFixed(1), star, none: none.best })); assert.ok(s[1] > 0.5); assert.ok(Math.abs(star.at[0] - 0.5) < 0.02 && Math.abs(star.at[1] - 0.5) < 0.02 && star.best > 150 && star.best > none.best * 2, 'Sirius where it stands');
  // Low and Medium: the same picture. (The middle of it, where the vignette has not begun; haze lies over the wall in another order, so the wall may be a little off)
  for (const name of ['day', 'golden', 'overcast', 'dusk', 'night']) {
    const [m, l] = await page.evaluate((n) => window.twice(n), name), off = m.map((c, i) => Math.max(...[0, 1, 2].map((k) => Math.abs(c[k] - l[i][k])))), sky = off.filter((_, i) => m[i][3] > 0.62), land = off.filter((_, i) => m[i][3] < 0.3), mean = (a) => a.reduce((x, y) => x + y) / a.length;
    console.log(`Low against Medium, ${name}: sky ${mean(sky).toFixed(1)}, land ${mean(land).toFixed(1)} of 255`, JSON.stringify(m.map((c, i) => [c[3].toFixed(2), c.slice(0, 3).join(), l[i].slice(0, 3).join()].join(" ")).filter((_, i) => i % 5 === 2))); assert.ok(sky.length > 8 && land.length > 4); assert.ok(mean(sky) < 7, `${name} sky ${mean(sky)}`); assert.ok(mean(land) < 14, `${name} land ${mean(land)}`);
  }
  assert.deepEqual(errors, []); console.log('sky ok');
} finally { await browser.close(); srv.close(); }
