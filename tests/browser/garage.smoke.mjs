// The 3D garage (src/garage.js) in a real browser, desktop and Pixel 10 portrait: the bike and rider are
// drawn on the turntable (finite pose, in view), a saved setup goes back on in one tap, and photo mode
// poses the bike (manual keeps the back wheel down), lights it, stays in the room and saves a 2560 px shot.
// Run: npm run test:browser
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { LIGHTS } from '../../src/photomode.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(process.env.PLAYWRIGHT_PATH || '/opt/node-tools/node_modules/playwright')); }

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
const VIEWS = [['desktop', { viewport: { width: 1280, height: 800 } }], ['phone', { viewport: { width: 412, height: 923 }, isMobile: true, hasTouch: true }]];
try {
  for (const [name, opts] of VIEWS) {
    const ctx = await browser.newContext({ ...opts, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.stack || e.message));
    await ctx.route('**/*', (rt) => (rt.request().url().startsWith(origin) ? rt.continue() : rt.abort()));
    await page.addInitScript(() => localStorage.setItem('dirtline:settings', JSON.stringify({ quality: 'low', qv: 2, tutDone: '1', sound: '0', online: '0' })));
    await page.goto(`${origin}/`);
    await page.waitForFunction(() => window.__dirtline && window.__dirtline.garage, null, { timeout: 30000 });
    await page.evaluate(() => document.getElementById('openGarage').click());
    await page.waitForTimeout(1500);
    const g = await page.evaluate(() => {
      const G = window.__dirtline.garage, R = G.rider;
      R.updateMatrixWorld(true);
      let meshes = 0, bad = 0, top = -1e9;
      R.traverse((o) => { if (o.isMesh) { meshes++; const e = o.matrixWorld.elements; if (![12, 13, 14].every((i) => Number.isFinite(e[i]))) bad++; else top = Math.max(top, e[13]); } });
      const v = R.getWorldPosition(R.position.clone()); v.y += 0.9; v.project(G.camera);
      const W = G.canvas.clientWidth, H = G.canvas.clientHeight, fr = G.freeRect();
      return { open: G.isOpen(), running: G.running, meshes, bad, top, sx: (v.x + 1) / 2 * W, sy: (1 - v.y) / 2 * H, fr };
    });
    assert.ok(g.open && g.running, `${name}: the garage opens and draws`);
    assert.ok(g.meshes >= 8 && g.bad === 0, `${name}: bike and rider have real positions (${g.meshes} parts, ${g.bad} NaN)`);
    assert.ok(g.top > 1.4 && g.top < 2.4, `${name}: the rider sits on the bike on the plinth (top ${g.top.toFixed(2)} m)`);
    assert.ok(g.sx > g.fr.x && g.sx < g.fr.x + g.fr.w && g.sy > g.fr.y && g.sy < g.fr.y + g.fr.h, `${name}: the bike is in view`);
    // which bike: three to tap, big enough, inside the panel; the one you tap stands there, is ridden and is kept
    const bikes = await page.evaluate(() => {
      const D = window.__dirtline, G = D.garage, P = document.querySelector('#gPanel'), out = []; document.querySelector('#gStations [data-st="bike"]').click();
      for (const k of ['dh', 'jump', 'trail']) {
        const b = P.querySelector(`[data-bike="${k}"]`); b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(), p = P.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); b.click();
        const box = P.querySelector('.bikes').getBoundingClientRect(); out.push([k, r.height >= 44 && r.width >= 80 && r.left >= p.left && r.right <= p.right && box.right <= p.right && (hit === b || b.contains(hit)), G.rider.userData.kind, D.bike ? D.bike.kind : k, JSON.parse(localStorage.getItem('dirtline:settings')).bike, P.querySelector('[data-bike][aria-checked="true"]').dataset.bike]);
      }
      return out;
    });
    assert.deepEqual(bikes, ['dh', 'jump', 'trail'].map((k) => [k, true, k, k, k, k]), `${name}: the three bikes`);
    // and how it is set up (src/setup.js): on the bike in the garage, on the one you ride, kept; back to what it came with
    const setup = await page.evaluate(() => {
      const D = window.__dirtline, G = D.garage, P = document.querySelector('#gPanel'), out = [];
      for (const k of ['tyres:mud', 'springs:firm', 'tyres:fast', 'springs:soft', 'springs:mid', 'tyres:all']) {
        const b = P.querySelector(`[data-setup="${k}"]`); b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(), p = P.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), at = P.scrollTop; b.click();
        const [what, id] = k.split(':'), now = P.querySelector(`[data-setup^="${what}:"][aria-checked="true"]`).dataset.setup; out.push([k, r.height >= 44 && r.width >= 60 && r.left >= p.left && r.right <= p.right && (hit === b || b.contains(hit)), Math.abs(P.scrollTop - at) < 2, what === 'tyres' ? G.rider.userData.tyres === id : true, !D.bike || D.bike[what] === id, JSON.parse(localStorage.getItem('dirtline:settings'))[what] === id, now === k]);
      }
      return out;
    });
    for (const [k, ...ok] of setup) assert.deepEqual(ok, [true, true, true, true, true, true], `${name}: ${k}`);
    if (process.env.SHOTS) { await page.evaluate(() => { document.querySelector('[data-bike="dh"]').click(); document.querySelector('#gPanel').scrollTop = 0; }); await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOTS}-${name}.png` }); await page.evaluate(() => document.querySelector('[data-bike="trail"]').click()); }
    // who rides it: every part of the rider can be changed with a thumb, shows on the rider and is kept
    const who = await page.evaluate(() => {
      const G = window.__dirtline.garage, $ = (q) => document.querySelector(q), P = $('#gPanel'), out = { small: 0, out: 0, codes: [] }; $('#gStations [data-st="you"]').click();
      const mat = (i) => G.rider.userData.skin.meshes[i].material, was = G.rider;
      for (const b of P.querySelectorAll('[data-you]')) { const r = b.getBoundingClientRect(), p = P.getBoundingClientRect(); if (r.height < 44 || r.width < 36) out.small++; if (r.left < p.left || r.right > p.right) out.out++; }
      out.n = P.querySelectorAll('[data-you]').length;
      for (const k of ['skin:4', 'hair:3', 'print:1', 'shorts:4', 'lens:1', 'socks:2']) { const b = P.querySelector(`[data-you="${k}"]`); b.scrollIntoView({ block: 'nearest' }); b.click(); out.codes.push(JSON.parse(localStorage.getItem('dirtline:settings')).you); }
      return { ...out, shorts: '#' + mat(1).color.getHexString(), fresh: G.rider !== was, on: P.querySelectorAll('[data-you][aria-checked="true"]').length, station: G.station, top: P.scrollTop };
    });
    assert.deepEqual([who.small, who.out, who.n, who.on, who.station, who.fresh], [0, 0, 36, 6, 'you', true], `${name}: ${JSON.stringify(who)}`);
    assert.deepEqual(who.codes, ['400000', '430000', '431000', '431400', '431410', '431412'], `${name}: kept`); assert.equal(who.shorts, '#6e2b26', `${name}: the shorts on the rider`);
    if (process.env.SHOT) { await page.waitForTimeout(1200); await page.screenshot({ path: `${process.env.SHOT}-${name}.png` }); }
    await page.evaluate(() => document.querySelector('#gStations [data-st="bike"]').click());
    // saved setups: save, change the frame, put setup 1 back on
    const fit = await page.evaluate(() => {
      const G = window.__dirtline.garage, p = G.h.progress, $ = (q) => document.querySelector(q);
      $('#gPanel [data-psave="0"]').click();
      const saved = p.preset(0) && p.preset(0).ids.frame;
      const other = (window.__dirtline.settings && ['orange', 'teal', 'lime', 'red', 'black', 'white'].find((id) => id !== saved && p.has('frame', id)));
      if (other) G.h.equip('frame', other);
      const before = G.h.look().frame;
      G.renderPanel(); $('#gPanel [data-wear="0"]').click();
      return { saved, other, before, after: G.h.look().frame, on: p.matchPreset(G.h.look()), cells: document.querySelectorAll('#gPanel .gpre').length, stored: (JSON.parse(localStorage.getItem('dirtline:progress') || '{}').presets || []).length };
    });
    assert.equal(fit.cells, 4, `${name}: four setup slots`);
    assert.ok(fit.saved && fit.other && fit.before === fit.other, `${name}: the frame changed after saving (${JSON.stringify(fit)})`);
    assert.equal(fit.after, fit.saved, `${name}: setup 1 puts its frame back on`);
    assert.equal(fit.on, 0); assert.equal(fit.stored, 1, `${name}: the setup is saved to progress`);
    // photo mode
    const ph = await page.evaluate(async () => {
      const G = window.__dirtline.garage, $ = (q) => document.querySelector(q);
      $('#gPhoto').click();
      await new Promise((r) => setTimeout(r, 300));
      const bar = $('#gPhotoBar').getBoundingClientRect(), panel = $('#gPanel').getBoundingClientRect();
      // each wheel's axle height in world space (a tyre's bottom is always its axle minus its radius;
      // a rotated bounding box would overstate how low it goes)
      const lows = () => { const R = G.rider; R.updateMatrixWorld(true); return R.userData.wheels.map((w) => w.getWorldPosition(w.position.clone()).y); };
      const base = Math.min(...lows());                // axle height standing on the plinth in the Ride pose
      $('#gPhotoBar [data-pose="manual"]').click(); $('#gPhotoBar [data-light="dusk"]').click();
      await new Promise((r) => setTimeout(r, 600));
      const ws = lows();
      const cam = G.camera.position, inRoom = Math.abs(cam.x) < 7 && Math.abs(cam.z) < 5 && cam.y > 0 && cam.y < 4.4;
      const url = G.snap();
      const img = await new Promise((ok) => { const i = new Image(); i.onload = () => ok([i.naturalWidth, i.naturalHeight]); i.onerror = () => ok(null); i.src = url; });
      return { photo: G.photo, barH: bar.height, barBottom: bar.bottom, H: innerHeight, panelHidden: panel.width === 0, ws, inRoom, exp: G.renderer.toneMappingExposure, img, base, shot: !$('#gShot').classList.contains('hide'), save: $('#gsSave').getAttribute('download') };
    });
    assert.ok(ph.photo && ph.barH > 60 && ph.panelHidden && ph.barBottom <= ph.H, `${name}: the photo bar replaces the panel, on screen`);
    const [rear, front] = ph.ws;   // buildRider adds the rear wheel first (z +0.59), then the front
    assert.ok(Math.abs(rear - ph.base) < 0.03, `${name}: manual keeps the back axle (so the tyre) where it was (${rear.toFixed(3)} vs ${ph.base.toFixed(3)})`);
    assert.ok(front - ph.base > 0.3, `${name}: the front wheel is up (${front.toFixed(2)})`);
    assert.ok(ph.inRoom, `${name}: the photo camera is inside the garage`);
    assert.equal(ph.exp, LIGHTS.find((l) => l.id === 'dusk').exp, `${name}: the Dusk rig is on`);
    assert.ok(ph.img && Math.max(...ph.img) === 2560, `${name}: a 2560 px shot (${ph.img})`);
    assert.ok(ph.shot && /^dirtline-\d{8}-\d{6}\.jpg$/.test(ph.save), `${name}: the shot shows with a dated file name`);
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    const back = await page.evaluate(() => { const G = window.__dirtline.garage; return { open: G.isOpen(), photo: !!G.photo, exp: G.renderer.toneMappingExposure, rx: G.rider.rotation.x, y: G.rider.position.y }; });
    assert.deepEqual({ ...back, rx: Math.round(back.rx * 100), y: Math.round(back.y * 100) }, { open: true, photo: false, exp: LIGHTS[0].exp, rx: 0, y: 0 }, `${name}: Escape steps back to the garage with the day light`);
    assert.deepEqual(errors, [], `${name}: no page errors`);
    console.log(`garage ${name} ok`, JSON.stringify({ parts: g.meshes, top: +g.top.toFixed(2), wheels: ph.ws.map((v) => +v.toFixed(2)), shot: ph.img }));
    await ctx.close();
  }
  console.log('garage smoke ok');
} finally {
  await browser.close();
  srv.close();
}
