// The sky as it is drawn: the clouds, ray marched, standing where the shade on the ground says, lit from the sun's side,
// brighter than the blue, and the brightest star of all standing where it stands over a park.
// Run: node tests/browser/sky.smoke.mjs (part of npm run test:browser)
import assert from 'node:assert/strict';
import { serve, chromium } from './harness.mjs';
import { DECK, MARCH, RIM, deckOf, fromMap, upOf } from '../../src/cloudmarch.js';

const PAGE = `<!doctype html><html><body style="margin:0;background:#000"><canvas id="c" width="160" height="160"></canvas>
<script type="module">
import * as THREE from '/vendor/three.module.min.js';
import { createScene } from '/src/scene.js';
import { Loader } from '/src/loader.js';
import { growClouds, fadeClouds, heaps } from '/src/clouds.js';
import { Post } from '/src/post.js';
import { setHazePost } from '/src/scene.js';
import { loadStars, skyTurn, turned, equatorial } from '/src/stars.js';
const S = createScene(document.getElementById('c'), { antialias: false }), N = 160;
S.renderer.setPixelRatio(1); S.renderer.setSize(N, N, false); S.camera.aspect = 1; S.camera.fov = 8; S.camera.updateProjectionMatrix();
const loader = new Loader(); growClouds(loader); await loadStars(); while (!heaps.noise) await new Promise((r) => setTimeout(r, 50)); fadeClouds(1e9);
const wait = () => new Promise((r) => setTimeout(r, 20)), K = () => S.sky.material.uniforms.volK.value;
// the clouds of a light, marched to the end
const march = async () => { heaps.of = null; do { if (!S.march({ x: 0, y: 0, z: 0 }, 0, 'low', 1) && !heaps.ready) await wait(); } while (heaps.next >= 0 || heaps.shown < 0 || K().x < 1 || Math.abs(K().y - heaps.shown) > 0.001); };
window.worker = !!loader.worker;
const read = (t) => { const gl = S.renderer.getContext(), px = new Uint8Array(t.width * t.height * 4); S.renderer.setRenderTarget(t); gl.readPixels(0, 0, t.width, t.height, gl.RGBA, gl.UNSIGNED_BYTE, px); S.renderer.setRenderTarget(null); return px; };
// how solid the sky is at spots of its picture (-1..1), and how much cloud the noise has over the ground under them (m from you)
window.clouds = async (list, spots) => { S.setLight('day'); await march(); const t = heaps.maps[heaps.shown], a = read(t), c = read(heaps.where); let n = 0, all = 0; for (let y = 0; y < t.width; y++) for (let x = 0; x < t.width; x++) if (Math.hypot(x / t.width * 2 - 1, y / t.width * 2 - 1) < 0.8) { all++; if (a[(y * t.width + x) * 4 + 3] > 127) n++; }
  const at = (px, w, u, v, o) => px[(Math.floor((v * 0.5 + 0.5) * w) * w + Math.floor((u * 0.5 + 0.5) * w)) * 4 + o]; return { cover: n / all, a: list.map(([u, v]) => at(a, t.width, u, v, 3)), c: spots.map((l) => l.map(([x, z]) => at(c, ${MARCH.COVERS}, x / ${MARCH.WIDE}, z / ${MARCH.WIDE}, 0))) }; };
// how much of the sun's light comes back from the clouds toward the sun (they stand before it) and away from it, low over the hills
window.sides = async (dir) => { S.setLight('day', { ...S.LIGHTS.day, dir }); await march(); const t = heaps.maps[heaps.shown], a = read(t), w = t.width, L = Math.hypot(dir[0], dir[2]), sum = [0, 0, 0, 0];
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const u = x / w * 2 - 1, v = y / w * 2 - 1, r = Math.hypot(u, v), k = (y * w + x) * 4, way = (u * dir[0] + v * dir[2]) / (r * L || 1); if (r < 0.6 || r > 0.85 || a[k + 3] < 200 || Math.abs(way) < 0.7) continue; const s = way > 0 ? 0 : 2; sum[s] += a[k] / a[k + 3]; sum[s + 1]++; } return { to: sum[0] / sum[1], from: sum[2] / sum[3], n: [sum[1], sum[3]] }; };
// what is drawn looking along d: the middle's mean colour, and the brightest pixel (its place, 0..1 across and up)
window.look = async (d, light) => {
  S.setLight(light.name, light.over ? { ...S.LIGHTS[light.name], ...light.over } : null); if (light.march) await march(); S.camera.position.set(0, 0, 0); setHazePost(false, S.renderer.toneMappingExposure); S.follow({ x: 0, y: 0, z: 0 }); S.sky.material.uniforms.time.value = 0; S.camera.lookAt(...d); S.camera.updateMatrixWorld(); S.renderer.render(S.scene, S.camera);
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
  // the picture of the sky against the noise that shades the ground: spots all over it, and what the ray through each goes through
  const list = [], spots = []; for (let v = -0.75; v <= 0.75; v += 0.05) for (let u = -0.75; u <= 0.75; u += 0.05) { if (Math.hypot(u, v) > 0.75) continue; const q = fromMap(u, v); list.push([u, v]); spots.push(Array.from({ length: 12 }, (_, i) => { const h = DECK.BASE + DECK.THICK * (i + 0.5) / 12; return [q[0] * h, q[1] * h]; })); }
  const { cover, a, c } = await page.evaluate(([l, s]) => window.clouds(l, s), [list, spots]), clear = a.filter((_, i) => Math.max(...c[i]) < 2), full = a.filter((_, i) => Math.min(...c[i].slice(0, 6)) > 200);
  assert.ok(cover > 0.12 && cover < 0.45, `${(cover * 100).toFixed(0)}% covered`); assert.ok(clear.length > 60 && full.length > 10, `${clear.length} clear, ${full.length} full`); assert.ok(clear.every((v) => v < 3), 'no cloud where the ground has no shade'); assert.ok(full.filter((v) => v > 200).length > full.length * 0.85, `${full.filter((v) => v > 200).length} of ${full.length} solid where the shade is deep`);
  // drawn: a solid cloud, with the sun behind us, then beyond it
  const mid = list.map((p, i) => ({ p, i })).filter(({ p, i }) => { const r = Math.hypot(...p); return r > 0.55 && r < 0.75 && a[i] > 230 && Math.min(...c[i].slice(0, 6)) > 200; }); mid.sort((x, y) => Math.hypot(...y.p) - Math.hypot(...x.p)); assert.ok(mid.length, 'one to look at'); const q = fromMap(...mid[0].p), el = Math.asin(upOf(...q)), az = Math.atan2(...q), d = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)], sun = (s) => { const v = [d[0] * s, 0.35, d[2] * s], l = Math.hypot(...v); return { name: 'day', march: true, over: { dir: v.map((k) => k / l) } }; };
  assert.ok(Math.hypot(...deckOf(d).map((v, i) => v - q[i])) < 1e-9 && Math.hypot(...mid[0].p) < RIM); const hole = list.map((p, i) => ({ p, i })).filter(({ p, i }) => Math.hypot(...p) < 0.35 && Math.max(...c[i]) < 2)[0], qh = fromMap(...hole.p), eh = Math.asin(upOf(...qh)), ah = Math.atan2(...qh), up = [Math.sin(ah) * Math.cos(eh), Math.sin(eh), Math.cos(ah) * Math.cos(eh)];
  const front = await page.evaluate(([d, l]) => window.look(d, l), [d, sun(-1)]), blue = await page.evaluate(([d, l]) => window.look(d, l), [up, sun(-1)]), sides = []; for (const dir of [[0.9, 0.35, 0], [0, 0.35, 0.9]]) sides.push(await page.evaluate((d) => window.sides(d), dir));
  console.log('cloud', JSON.stringify({ cover, clear: clear.length, full: full.length, front: front.mean.map(Math.round), blue: blue.mean.map(Math.round), sides }));
  assert.ok(Math.max(...front.mean) / Math.min(...front.mean) < 1.6 && front.mean[0] > 100, 'grey to white'); assert.ok(blue.mean[2] > blue.mean[0] * 1.6, 'blue sky beside'); for (const s of sides) assert.ok(s.n.every((n) => n > 2000) && s.from > s.to * 1.25 && s.to > 0.1, 'brighter where the sun is behind you, not black against it');
  // Sirius over Sedona, 11 PM on Christmas Eve: in the middle of the picture when you look where it stands, and gone behind an overcast
  const s = await page.evaluate(() => window.star(101.287, -16.716, 34.87, -111.76, Date.parse('2026-12-25T06:00:00Z'))), dark = { name: 'night', over: { cloud: 0, disc: 0 } };
  const star = await page.evaluate(([d, l]) => window.look(d, l), [s, dark]), none = await page.evaluate(([d, l]) => window.look(d, l), [s, { name: 'night', over: { cloud: 1, disc: 0, stars: 0 } }]);
  console.log('Sirius', JSON.stringify({ el: +(Math.asin(s[1]) * 57.2958).toFixed(1), star, none: none.best })); assert.ok(s[1] > 0.5); assert.ok(Math.abs(star.at[0] - 0.5) < 0.02 && Math.abs(star.at[1] - 0.5) < 0.02 && star.best > 150 && star.best > none.best * 2, 'Sirius where it stands');
  // Low and Medium: the same picture. (The middle of it, where the vignette has not begun; haze lies over the wall in another order, so the wall may be a little off)
  for (const name of ['day', 'golden', 'overcast', 'dusk', 'night']) {
    const [m, l] = await page.evaluate((n) => window.twice(n), name), off = m.map((c, i) => Math.max(...[0, 1, 2].map((k) => Math.abs(c[k] - l[i][k])))), sky = off.filter((_, i) => m[i][3] > 0.62), land = off.filter((_, i) => m[i][3] < 0.3), mean = (a) => a.reduce((x, y) => x + y) / a.length;
    console.log(`Low against Medium, ${name}: sky ${mean(sky).toFixed(1)}, land ${mean(land).toFixed(1)} of 255`, JSON.stringify(m.map((c, i) => [c[3].toFixed(2), c.slice(0, 3).join(), l[i].slice(0, 3).join()].join(" ")).filter((_, i) => i % 5 === 2))); assert.ok(sky.length > 8 && land.length > 4); assert.ok(mean(sky) < 7, `${name} sky ${mean(sky)}`); assert.ok(mean(land) < 14, `${name} land ${mean(land)}`);
  }
  assert.deepEqual(errors, []); console.log('sky ok');
} finally { await browser.close(); srv.close(); }
