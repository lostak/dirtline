// The CrazyGames build (scripts/portal-build.mjs) on a phone, with a stand-in for the portal's SDK. Checks:
//   - the build passes its limits (files, total size, what loads before the first ride) with relative paths only;
//   - opening the game with no link lands straight on a trail (no globe, MapLibre never loaded);
//   - the SDK hears loading start/stop, then gameplay start once riding, gameplay stop while a panel is open,
//     and start again when it closes;
//   - nothing goes to public Overpass or Nominatim, Esri or EOX imagery, or Google sign-in;
//   - what came from the game's own files before gameplay started is under the mobile limit (20 MB), and riding
//     starts within the portal's 20 s (budget looser on slow CI machines);
//   - the site-only settings (imagery choice) are hidden.
// Run: node tests/browser/portal.smoke.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium, VIEWS, terrariumTile } from './harness.mjs';
import { buildPortal, LIMITS } from '../../scripts/portal-build.mjs';

const OUT = join(tmpdir(), `dirtline-portal-${process.pid}`);
const report = await buildPortal({ out: OUT });
assert.ok(report.ok, `build within the portal's limits: ${JSON.stringify(report)}`);
assert.equal(report.absolute.length, 0);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };
const srv = createServer(async (q, r) => {
  let p = normalize(join(OUT, decodeURIComponent(q.url.split('?')[0])));
  if (!p.startsWith(OUT)) { r.writeHead(403); return r.end(); }
  if (p.endsWith('/')) p += 'index.html';
  try { const b = await readFile(p); r.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const origin = `http://127.0.0.1:${srv.address().port}`;

// the portal's SDK, as far as the game uses it: every call logged in window.__cg
const FAKE_SDK = `window.__cg = [];
window.CrazyGames = { SDK: {
  environment: 'uninitialized',
  init() { this.environment = 'local'; return Promise.resolve(); },
  game: {
    settings: { muteAudio: false, disableChat: false }, inviteParams: null,
    gameplayStart() { __cg.push(['start', performance.now()]); }, gameplayStop() { __cg.push(['stop', performance.now()]); },
    loadingStart() { __cg.push(['loadStart', performance.now()]); }, loadingStop() { __cg.push(['loadStop', performance.now()]); },
    happytime() { __cg.push(['happy']); }, addSettingsChangeListener() {}, updateRoom(r) { __cg.push(['room', r]); }, leftRoom() {},
    inviteLink(p) { return 'https://www.crazygames.com/game/dirtline?' + new URLSearchParams(p); },
  },
  ad: { requestAd(kind, cb) { __cg.push(['ad', kind]); cb.adStarted(); cb.adFinished(); }, hasAdblock: async () => false },
} };`;

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...VIEWS.portrait.ctx, serviceWorkers: 'allow' });
const outside = [], own = [];
await ctx.routeWebSocket(/./, (ws) => ws.close());
await ctx.route('**/*', (rt) => {
  const u = rt.request().url();
  if (u.startsWith(origin) || u.startsWith('blob:') || u.startsWith('data:')) return rt.continue();
  outside.push(u);
  if (u === 'https://sdk.crazygames.com/crazygames-sdk-v3.js') return rt.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_SDK });
  const m = /\/terrarium\/(\d+)\/(\d+)\/(\d+)\.png/.exec(u);
  if (m) return rt.fulfill({ status: 200, contentType: 'image/png', body: terrariumTile(Number(m[3])), headers: { 'access-control-allow-origin': '*' } });
  return rt.abort();
});
await ctx.addInitScript(() => {
  localStorage.setItem('dirtline:settings', JSON.stringify({ quality: 'low', qv: 2, tutDone: '1', sound: '0', online: '0' }));
  const T = Date.UTC(2026, 11, 18, 12), RealDate = Date;
  globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [T])); } static now() { return T; } };
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.stack || e.message));
const logs = []; page.on('console', (m) => logs.push(m.type() + ' ' + m.text()));
page.on('response', async (res) => { if (res.url().startsWith(origin)) { try { own.push([res.url(), (await res.body()).length, Date.now()]); } catch { /* aborted */ } } });
const t0 = Date.now();
await page.goto(`${origin}/`);
await page.waitForFunction(() => (window.__cg || []).some((c) => c[0] === "start"), null, { timeout: 120000 }).catch(async (e) => { console.log("DEBUG", logs.slice(0, 30), errors, JSON.stringify(await page.evaluate(() => ({ cg: window.__cg, mode: window.__dirtline && window.__dirtline.mode, hud: document.getElementById("hud").className, load: document.getElementById("loading").className, stage: document.getElementById("loadStage").textContent, toast: (document.getElementById("toast") || {}).textContent, ml: !!window.maplibregl, body: document.body.className })))); throw e; });
const tPlay = Date.now() - t0;
const st = await page.evaluate(() => ({
  cg: window.__cg.map((c) => c[0]), mode: window.__dirtline.mode, place: window.__dirtline.ride && window.__dirtline.ride.place.name,
  map: document.getElementById('map').classList.contains('hide') || getComputedStyle(document.getElementById('map')).display === 'none',
  maplibre: !!window.maplibregl, portal: document.body.classList.contains('portal'),
}));
st.sw = await page.evaluate(async () => (navigator.serviceWorker ? (await navigator.serviceWorker.getRegistrations()).length : 0));
assert.equal(st.mode, 'ride', 'landed in a ride');
assert.ok(st.place, 'at a featured park');
assert.equal(st.maplibre, false, 'no globe on the way in');
assert.ok(st.portal, 'portal profile on');
assert.equal(st.sw, 0, 'no service worker of ours on a portal');
assert.deepEqual(st.cg.slice(0, 3), ['loadStart', 'loadStop', 'start'], `SDK events in order: ${st.cg}`);
const playAt = Date.now();
const bytes = own.filter(([, , t]) => t <= playAt).reduce((s, [, b]) => s + b, 0) / 1048576;
assert.ok(bytes < LIMITS.mobileInitialMB, `first download ${bytes.toFixed(2)} MB`);
const budget = process.env.CI ? 60000 : 20000;
assert.ok(tPlay < budget, `gameplay after ${tPlay} ms (budget ${budget})`);

// a panel over the ride stops gameplay; closing it starts it again
await page.evaluate(() => document.getElementById('bSettings').click());
await page.waitForFunction(() => window.__cg.at(-1)[0] === 'stop', null, { timeout: 30000 });
const imageryRow = await page.evaluate(() => { const s = document.querySelector('[data-set="imagery"]'); return s ? getComputedStyle(s.closest('.set')).display : 'none'; });
assert.equal(imageryRow, 'none', 'no imagery choice on a portal');
await page.evaluate(() => document.getElementById('bSettings').click());
await page.waitForFunction(() => window.__cg.at(-1)[0] === 'start', null, { timeout: 30000 });

const banned = outside.filter((u) => /overpass|nominatim|arcgisonline|maps\.eox\.at|accounts\.google|\/auth\/v1\//.test(u));
assert.deepEqual(banned, [], 'no public Overpass/Nominatim, Esri/EOX or Google sign-in');
assert.deepEqual(errors, []);
console.log('portal smoke ok', JSON.stringify({ ...report, gameplayMs: tPlay, firstMB: +bytes.toFixed(2), place: st.place, events: st.cg }));
await browser.close(); srv.close();
