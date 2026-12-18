// LIVE check of riding together on the real Supabase Realtime (not run by npm test: it needs the
// internet and the deployed site). Three separate browser profiles ride at Whistler:
//   A and B on the Whistler pin (cell 501_-1230, 55 m from the 50.1° N cell line),
//   C 700 m south, inside the neighbouring cell 500_-1230.
// Checks: all three connect (status live), see each other (A/B in one room, C through the
// neighbour-cell ears, without anyone being double counted), states flow (B draws A moving),
// quick chat reaches the others, and closing a tab removes that rider for the rest.
// Run: node tests/live/online.live.mjs [site]   (default https://lostak.github.io/dirtline/)
// Needs playwright (npm i playwright) and either its Chromium or Chrome/Edge (CHANNEL=chrome|msedge).
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const SITE = process.argv[2] || 'https://lostak.github.io/dirtline/';
const bust = Date.now();
const at = (lat, lon, n) => `${SITE}?at=${lat},${lon}&n=${n}&s=whistler&v=${bust}`;
const browser = await chromium.launch({ channel: process.env.CHANNEL || undefined, args: ['--autoplay-policy=no-user-gesture-required'] });
const errors = [];
async function rider(name, url) {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 400 }, serviceWorkers: 'block' });
  await ctx.addInitScript((name) => { localStorage.setItem('dirtline:settings', JSON.stringify({ quality: 'low', tutDone: '1', sound: '0', online: '1', rider: name })); }, name);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(url);
  await page.waitForFunction(() => window.__dirtline && window.__dirtline.bike && !document.getElementById('hud').classList.contains('hide'), null, { timeout: 90000 });
  return { name, page, ctx };
}
const state = (P) => P.page.evaluate(() => { const c = window.__dirtline.together.crew; return c && { status: c.status, room: c.room, ears: [...c.ears.keys()], peers: [...c.peers.values()].map((p) => p.name).sort(), drawn: window.__dirtline.together.local.length }; });
try {
  const A = await rider('LiveAlpha', at('50.10050', '-122.95550', 'Whistler'));
  const B = await rider('LiveBravo', at('50.10050', '-122.95550', 'Whistler'));
  const C = await rider('LiveCharlie', at('50.09420', '-122.95550', 'Whistler'));
  const t0 = Date.now();
  for (;;) {
    const s = await Promise.all([A, B, C].map(state));
    if (s.every((x) => x && x.status === 'live' && x.peers.length === 2)) { console.log('connected', JSON.stringify(s)); break; }
    if (Date.now() - t0 > 60000) throw new Error('not all connected: ' + JSON.stringify(s));
    await new Promise((r) => setTimeout(r, 1000));
  }
  const [sa, sb, sc] = await Promise.all([A, B, C].map(state));
  assert.equal(sa.room, 'pub-501_-1230'); assert.equal(sb.room, 'pub-501_-1230'); assert.equal(sc.room, 'pub-500_-1230');
  assert.deepEqual(sa.ears, ['pub-500_-1230']); assert.deepEqual(sc.ears, ['pub-501_-1230']);
  assert.deepEqual(sa.peers, ['LiveBravo', 'LiveCharlie']); assert.deepEqual(sc.peers, ['LiveAlpha', 'LiveBravo']);
  // A pedals (W) for 6 s; B logs where it draws A each frame
  await A.page.bringToFront(); await A.page.keyboard.down('KeyW');
  const log = await B.page.evaluate(() => new Promise((ok) => {
    const d = window.__dirtline, out = [], t0 = performance.now();
    const f = () => { const r = d.together.local.find((x) => x.name === 'LiveAlpha'); if (r) out.push({ t: performance.now(), x: r.x, z: r.z }); if (performance.now() - t0 < 6000) requestAnimationFrame(f); else ok(out); };
    requestAnimationFrame(f);
  }));
  await A.page.keyboard.up('KeyW');
  const moved = log.length > 1 ? Math.hypot(log.at(-1).x - log[0].x, log.at(-1).z - log[0].z) : 0;
  console.log(`B drew A in ${log.length} frames, A moved ${moved.toFixed(1)} m on B's screen`);
  assert.ok(log.length > 20, 'B drew A');
  // quick chat from A reaches B and C
  await A.page.keyboard.press('Digit4');
  for (const P of [B, C]) await P.page.waitForFunction(() => window.__dirtline.together.crew.feed.some((f) => f.kind === 'say' && f.name === 'LiveAlpha'), null, { timeout: 15000 });
  console.log('quick chat reached B and C');
  // A closes the tab: B and C drop A
  await A.ctx.close();
  for (const P of [B, C]) await P.page.waitForFunction(() => !window.__dirtline.together.crew.peers.size || ![...window.__dirtline.together.crew.peers.values()].some((p) => p.name === 'LiveAlpha'), null, { timeout: 30000 });
  console.log('A left: B and C dropped A');
  console.log('page errors:', errors.length ? errors : 'none');
  console.log('LIVE ONLINE CHECK OK');
} finally { await browser.close(); }
