// Browser smoke test: boots the real game (index.html + src/main.js) in headless Chromium, fully offline,
// and rides the Whistler featured spot from its baked trail data (data/trails/whistler.json). Terrain tiles
// are answered with a synthetic Terrarium mountainside; every other outside request (imagery, Overpass,
// Supabase, fonts) is refused. Asserts the ride starts, trails are listed, the bike rolls downhill and
// pedals forward, and that there are no page errors.
// Run: npm run test:browser   (needs `playwright` + its Chromium; CI installs them, npm test does not)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import zlib from 'node:zlib';
import assert from 'node:assert/strict';
import { rolled } from './harness.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(process.env.PLAYWRIGHT_PATH || '/opt/node-tools/node_modules/playwright')); }

// ---- a Terrarium PNG: height falls 0.25 m per global pixel southward, so tiles join seamlessly ----
function crc32(buf) { let c, crc = 0xffffffff; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'ascii'); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; }
function terrariumTile(ty) {
  const raw = Buffer.alloc(256 * (256 * 3 + 1));
  for (let y = 0; y < 256; y++) {
    const m = 2000 - ((ty * 256 + y) % 4096) * 0.25, v = m + 32768;   // global pixel row → metres
    for (let x = 0; x < 256; x++) {
      const o = y * (256 * 3 + 1) + 1 + x * 3;
      raw[o] = Math.floor(v / 256); raw[o + 1] = Math.floor(v) % 256; raw[o + 2] = Math.floor((v % 1) * 256);
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(256, 0); ihdr.writeUInt32BE(256, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const srv = createServer(async (q, r) => {
  let p = normalize(join(ROOT, decodeURIComponent(q.url.split('?')[0])));
  if (!p.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
  if (p.endsWith('/')) p += 'index.html';
  try { const b = await readFile(p); r.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); }
  catch { r.writeHead(404); r.end(); }
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const origin = `http://127.0.0.1:${srv.address().port}`;

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.stack || e.message));
  await ctx.route('**/*', (rt) => {
    const u = rt.request().url();
    if (u.startsWith(origin)) return rt.continue();
    const m = /\/terrarium\/(\d+)\/(\d+)\/(\d+)\.png/.exec(u);
    if (m) return rt.fulfill({ status: 200, contentType: 'image/png', body: terrariumTile(Number(m[3])), headers: { 'access-control-allow-origin': '*' } });
    return rt.abort();
  });
  await page.addInitScript(() => {
    // software GL is slow: low quality, tutorial done, sound and online play off
    localStorage.setItem('dirtline:settings', JSON.stringify({ quality: 'low', qv: 2, tutDone: '1', sound: '0', online: '0' }));
    // draw one frame in 4: hosted CI's software GL takes seconds a frame, and a frame's time step is capped,
    // so the pedalling check below would cover a few centimetres a second there (frames still draw)
    localStorage.setItem('dirtline:renderEvery', '4');
    // fixed date (Date only: rAF / performance.now keep real time so frames still run) and seeded Math.random
    const T = Date.UTC(2026, 11, 18, 12), RealDate = Date;
    globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [T])); } static now() { return T; } };
    let a = 12345;
    Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  });
  await page.goto(`${origin}/?at=50.10050,-122.95550&n=Whistler&s=whistler`);
  await page.waitForFunction(() => window.__dirtline && window.__dirtline.bike && !document.getElementById('hud').classList.contains('hide'), null, { timeout: 45000 });
  const st = await page.evaluate(() => { const d = window.__dirtline; return { place: d.ride.place.name, routes: d.ride.routes.length, listed: d.ride.listed.length, y: d.bike.p.y, grounded: d.bike.grounded }; });
  assert.equal(st.place, 'Whistler');
  assert.ok(st.routes > 20, `trails from the baked spot data: ${st.routes}`);
  assert.ok(st.listed > 5, `trails listed: ${st.listed}`);
  assert.ok(st.y > 900 && st.y < 2100, `bike on the synthetic mountain: ${st.y}`);
  // pedal (W) for a while: the bike moves and stays on the ground or lands, no crash loop
  const p0 = await page.evaluate(() => ({ ...window.__dirtline.bike.p }));
  await page.keyboard.down('KeyW');
  await rolled(page, p0);
  await page.keyboard.up('KeyW');
  const end = await page.evaluate(() => { const b = window.__dirtline.bike; return { finite: [b.p.x, b.p.y, b.p.z, b.v.x, b.v.y, b.v.z].every(Number.isFinite), dist: b.stats.dist }; });
  assert.ok(end.finite);
  assert.ok(end.dist > 3, `rode ${end.dist} m`);
  // standard shortcuts (Dec 18 2026): Ctrl+C copies instead of cycling the camera, C still cycles it,
  // F5 / Ctrl+R refresh in place (the ride survives), Ctrl+F opens the trail filter, typing there fires
  // no game key, Esc from the field closes the panel, right-click works on text fields only while riding
  await page.evaluate(() => { window.__noReload = 1; });
  const D = () => page.evaluate(() => { const d = window.__dirtline; return { mode: d.mode, cam: d.camMode, panel: d.openPanel, q: document.getElementById('trailQ').value, keep: window.__noReload }; });
  const cam0 = (await D()).cam;
  await page.keyboard.press('Control+KeyC');
  assert.equal((await D()).cam, cam0, 'Ctrl+C leaves the camera alone');
  await page.keyboard.press('KeyC');
  assert.equal((await D()).cam, (cam0 + 1) % 3, 'C cycles the camera');
  await page.keyboard.press('F5'); await page.keyboard.press('Control+KeyR'); await page.waitForTimeout(300);
  assert.deepEqual([(await D()).mode, (await D()).keep], ['ride', 1], 'F5 / Ctrl+R keep the ride');
  await page.keyboard.press('Control+KeyF');
  assert.deepEqual(await page.evaluate(() => [window.__dirtline.openPanel, document.activeElement.id]), ['trails', 'trailQ'], 'Ctrl+F opens the trail filter');
  await page.keyboard.type('rmc');
  const typed = await D();
  assert.deepEqual([typed.q, typed.mode, typed.cam], ['rmc', 'ride', (cam0 + 1) % 3], 'typing reaches the filter, not the game');
  await page.keyboard.press('Control+KeyA'); await page.keyboard.press('Control+KeyX');
  assert.equal((await D()).q, '', 'Ctrl+A, Ctrl+X cut the text');
  await page.keyboard.press('Control+KeyZ');
  assert.equal((await D()).q, 'rmc', 'Ctrl+Z undoes it');
  const menu = await page.evaluate(() => {
    const fire = (el) => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); el.dispatchEvent(e); return !e.defaultPrevented; };
    return { field: fire(document.getElementById('trailQ')), view: fire(document.getElementById('c')) };
  });
  assert.deepEqual(menu, { field: true, view: false }, 'right-click menu on the field, not on the 3D view');
  await page.keyboard.press('Escape');
  assert.deepEqual([(await D()).panel, (await D()).mode], [null, 'ride'], 'Esc in the field closes the panel, keeps riding');
  // Garage record strip: daily streak and medals from the rider's progress
  const rec = await page.evaluate(() => {
    const d = window.__dirtline, p = d.progress;
    p.dailyFinished('2026-12-17'); p.dailyFinished('2026-12-18'); p.medals = { a: 3, b: 2, c: 1, e: 1 };
    d.profile.tab = 'gear'; d.profile.render();
    const r = document.querySelector('#profBody .record');
    return r && [...r.querySelectorAll('small, b')].map((e) => e.textContent.trim()).join(' | ');
  });
  assert.equal(rec, 'Daily streak | 🔥 2 days | Best 2 days | Medals | 112 | On 4 trails');
  // a tennis court, a football pitch and a playground of the map's (src/courts.js), laid beside him and really drawn: the harness hears of a shader that does not compile
  const courts = await page.evaluate(async () => {
    const d = window.__dirtline, W = d.world; if (!W.courts) await W.laidCourts([{ landuse: { extent: 4096, features: [] }, at: { z: 14, x: 0, y: 0 } }]); const b = d.bike.p, sq = (x, z, l, w) => [[x - l / 2, z - w / 2], [x + l / 2, z - w / 2], [x + l / 2, z + w / 2], [x - l / 2, z + w / 2]].map(([p, q]) => [b.x + p, b.z + q]), { free, snow } = W.courts.o, had = W.courts.raw; W.courts.o.free = () => true; W.courts.o.snow = () => false;   /* (it may be winter there today) */
   
    W.courts.set({ grounds: [[0, 0, 36, 18], [60, 0, 60, 40], [0, 40, 25, 20]].map(([x, z, l, w], i) => ({ ring: sq(x, z, l, w), play: i === 2, cut: false, tile: 'a', id: i + 1 })), sports: [{ kind: 'tennis', x: b.x, z: b.z }] }); for (const p of W.courts.list) p.up = true;
    const seen = new Set(); W.courts.here = null; for (let i = 0; i < 800 && seen.size < 3; i++) { if (!W.courts.meshes.length && !W.courts.work) W.courts.here = null; for (const m of W.courts.meshes) { m.frustumCulled = false; m.onAfterRender = () => seen.add(m.name); } await new Promise((r) => setTimeout(r, 50)); }
    const out = { kinds: W.courts.list.map((p) => p.kind), drawn: [...seen].sort(), grown: W.wet(b.x, b.z) }; Object.assign(W.courts.o, { free, snow }); W.courts.set(had || { grounds: [], sports: [] }); return out;
  });
  assert.deepEqual(courts, { kinds: ['tennis', 'foot', 'play'], drawn: ['court-nets', 'court-stands', 'courts'], grown: true });
  // and a signpost, a bus stop, a viewpoint and a board (src/wayside.js), with their lettering
  const wayside = await page.evaluate(async () => {
    const d = window.__dirtline, W = d.world; if (!W.wayside) await W.stoodWayside([{ poi: { extent: 4096, features: [] }, at: { z: 14, x: 0, y: 0 } }]); const w = W.wayside, b = d.bike.p, { free } = w.o, had = w.raw, names = w.names, seen = new Set(), kinds = ['post', 'stop', 'view', 'board', 'picnic', 'water', 'hut', 'wait'];
    w.o.free = () => true; w.set(kinds.map((kind, i) => ({ kind, x: b.x + 6 * Math.cos(i), z: b.z + 6 * Math.sin(i), id: i + 1, name: kind === 'stop' ? 'Post' : '' }))); w.tell([{ name: 'Sporz', x: b.x + 900, z: b.z, kind: 'place', cls: 'village' }, { name: 'North', x: b.x, z: b.z - 3000, kind: 'peak', ele: 3000 }, { name: 'South', x: b.x, z: b.z + 3000, kind: 'peak', ele: 3000 }, { name: 'West', x: b.x - 3000, z: b.z, kind: 'peak', ele: 3000 }]);
    const letters = () => [...w.faces].map(([a]) => a.kind).sort(); for (let i = 0; i < 900 && (seen.size < 2 || w.faces.size < 4); i++) { for (const m of [w.mesh, ...w.faces.values()]) if (m) { m.frustumCulled = false; m.onAfterRender = () => seen.add(m.name); } await new Promise((r) => setTimeout(r, 50)); }
    const out = { drawn: [...seen].sort(), letters: letters(), up: w.up.length }; w.o.free = free; w.set(had); w.tell(names); return out;
  });
  assert.deepEqual(wayside, { drawn: ['lettering', 'wayside'], letters: ['board', 'post', 'stop', 'view'], up: 8 });
  // (the shortest train there is has three cars) and a railway (src/railway.js): its bed and rails, masts and wires, a level crossing with its lamps red, and the train they are red for
  const rails = await page.evaluate(async () => {
    const d = window.__dirtline, W = d.world; if (!W.rail) await W.laidRails([{ transportation: { extent: 4096, features: [{ type: 2, tags: { class: 'rail', subclass: 'rail' }, geom: [[[0, 0], [9, 9]]] }] }, at: { z: 14, x: 0, y: 0 } }]); const R = W.rail, b = d.bike.p, { road, land } = R.o, seen = new Set(), all = ['crossing lamps', 'rails', 'railside', 'train', 'wires'];
    R.land = null; R.o.land = 'swiss'; R.o.road = (x) => Math.abs(x - b.x - 30) < 4; R.set([{ kind: 'rail', main: true, on: 0, pts: [[b.x - 900, b.z + 12], [b.x + 900, b.z + 12]] }]); let t = 1000, held = 0, cars = 0;
    for (let i = 0; i < 900 && (seen.size < all.length || !held); i++) { if (!R.meshes.length && !R.work) R.here = null; for (const m of R.root.children) if (all.includes(m.name)) { m.frustumCulled = false; m.onAfterRender = () => seen.add(m.name); }
      if (R.crossings.length && !(cars && held)) { for (let k = 0; k < 2000; k++) { R.run(t += 2, b.x, b.z); if (R.crossings.some((c) => R.soon(c) === 0)) break; } R.clock = t; cars = R.cars.length; held = R.stops().length; } await new Promise((r) => setTimeout(r, 50)); }
    const out = { drawn: [...seen].sort(), held, cars: cars > 2, grown: W.wet(b.x, b.z + 12) }; R.o.road = road; R.o.land = land; R.land = null; R.clock = 0; R.set([]); return out;
  });
  assert.deepEqual(rails, { drawn: ['crossing lamps', 'rails', 'railside', 'train', 'wires'], held: 2, cars: true, grown: true });
  assert.deepEqual(errors, [], 'no page errors');
  console.log('browser smoke ok', JSON.stringify({ ...st, ...end }));
} finally {
  await browser.close();
  srv.close();
}
