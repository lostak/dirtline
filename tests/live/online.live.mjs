// LIVE check of riding together on the real Supabase Realtime (not run by npm test: it needs the
// internet and the deployed site). Three separate browser profiles ride at Whistler (the spot's
// spawn puts them all in cell 500_-1230). Checks: all three connect (status live) in the room of
// where they stand and see each other BY NAME; then C rides 2.6 km north into cell 501 (past the
// 0.01° border margin) and everyone still sees everyone through the neighbour-cell ears; states flow
// (B draws A moving), quick chat reaches the others, and closing a tab removes that rider for the rest.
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
  await ctx.addInitScript((name) => { localStorage.setItem('dirtline:settings', JSON.stringify({ quality: 'low', qv: 2, tutDone: '1', sound: '0', online: '1', rider: name })); }, name);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(url);
  await page.waitForFunction(() => window.__dirtline && window.__dirtline.bike && !document.getElementById('hud').classList.contains('hide'), null, { timeout: 90000 });
  return { name, page, ctx };
}
const state = (P) => P.page.evaluate(() => {
  const d = window.__dirtline, c = d.together.crew; if (!c) return null;
  const g = d.ride.frame.toGeo(d.bike.p.x, d.bike.p.z), cell = `pub-${Math.floor(g.lat * 10 + 1e-9)}_${Math.floor(g.lon * 10 + 1e-9)}`;
  // who each channel lists (main / ear) and who we only know from their states: tells a lost presence apart
  const lists = [...c.lists].map(([t, l]) => `${t === c.t ? 'main' : 'ear'}:${l.map((p) => p.name).join('+')}`);
  const self = c.t && c.t.listed ? { listed: c.t.listed(), tracks: c.t.tracks, res: c.t.trackRes } : null;   // is our own presence on the server?
  return { status: c.status, room: c.room, cell, lat: +g.lat.toFixed(5), ears: [...c.ears.keys()], peers: [...c.peers.values()].map((p) => p.name).sort(), unlisted: [...c.peers.values()].filter((p) => p.unlisted).map((p) => p.name), lists, self, drawn: d.together.local.length };
});
const named = (s) => s.every((x) => x && x.status === 'live' && x.peers.length === 2 && !x.peers.includes('Rider'));
async function until(ok, what, ms = 60000) {
  const t0 = Date.now();
  for (;;) {
    const s = await Promise.all([A, B, C].map(state));
    if (ok(s)) return s;
    if (Date.now() - t0 > ms) throw new Error(`${what}: ${JSON.stringify(s)}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
}
let A, B, C;
try {
  A = await rider('LiveAlpha', at('50.10050', '-122.95550', 'Whistler'));
  B = await rider('LiveBravo', at('50.10050', '-122.95550', 'Whistler'));
  C = await rider('LiveCharlie', at('50.09420', '-122.95550', 'Whistler'));
  const s1 = await until(named, 'not all connected and named');
  console.log('PASS connected, named:', JSON.stringify(s1));
  for (const x of s1) assert.equal(x.room, x.cell, 'each rider is in the room of where they stand');
  // presence itself (not just the who/me fallback): within 20 s every rider should be in the others' lists
  try { const sp = await until((s) => s.every((x) => !x.unlisted.length && x.self && x.self.listed), 'presence', 20000); console.log('PASS everyone listed by presence:', JSON.stringify(sp.map((x) => x.self))); }
  catch (e) { console.log('WARN presence still missing someone (who/me covers it):', e.message); }
  assert.deepEqual(s1[0].peers, ['LiveBravo', 'LiveCharlie']); assert.deepEqual(s1[2].peers, ['LiveAlpha', 'LiveBravo']);
  // direct peer links (WebRTC) between riders near each other; the room is only the signalling path
  const links = (P) => P.page.evaluate(() => { const c = window.__dirtline.together.crew; return [...c.peers.values()].map((p) => `${p.name}: ${c.link(p.id).label}`); });
  try {
    await A.page.waitForFunction(() => { const c = window.__dirtline.together.crew; return c.peers.size >= 2 && [...c.peers.keys()].every((id) => c.link(id).route === 'direct'); }, null, { timeout: 40000 });
    await new Promise((r) => setTimeout(r, 3000));   // a few pings for the round trip
    console.log('PASS direct links:', JSON.stringify(await Promise.all([A, B, C].map(links))));
  } catch { console.log('WARN not all direct:', JSON.stringify(await Promise.all([A, B, C].map(links)))); }
  // C rides north across the cell line, far enough past the border margin to change rooms
  await C.page.evaluate(() => { const d = window.__dirtline, g = d.ride.frame.toGeo(d.bike.p.x, d.bike.p.z), p = d.ride.frame.toLocal(50.1115, g.lon); d.together.h.teleport(p.x, p.z, 0); });
  const s2 = await until((s) => s[2].room === 'pub-501_-1230' && named(s), 'C did not change rooms and stay seen', 90000);
  console.log('PASS C moved to cell 501, still seen through ears:', JSON.stringify(s2));
  assert.ok(s2[0].ears.includes('pub-501_-1230'), 'A listens to C\'s new cell');
  assert.ok(s2[2].ears.includes(s2[0].room), 'C listens to A\'s cell');
  // A pedals (W) for 6 s; B logs where it draws A each frame
  await A.page.bringToFront(); await A.page.keyboard.down('KeyW');
  const log = await B.page.evaluate(() => new Promise((ok) => {
    const d = window.__dirtline, out = [], t0 = performance.now();
    const f = () => { const r = d.together.local.find((x) => x.name === 'LiveAlpha'); if (r) out.push({ t: performance.now(), x: r.x, z: r.z }); if (performance.now() - t0 < 6000) requestAnimationFrame(f); else ok(out); };
    requestAnimationFrame(f);
  }));
  await A.page.keyboard.up('KeyW');
  const moved = log.length > 1 ? Math.hypot(log.at(-1).x - log[0].x, log.at(-1).z - log[0].z) : 0;
  console.log(`PASS B drew A in ${log.length} frames, A moved ${moved.toFixed(1)} m on B's screen`);
  assert.ok(log.length > 20, 'B drew A');
  // quick chat from A reaches B and C
  await A.page.keyboard.press('Digit4');
  for (const P of [B, C]) await P.page.waitForFunction(() => window.__dirtline.together.crew.feed.some((f) => f.kind === 'say' && f.name === 'LiveAlpha'), null, { timeout: 15000 });
  console.log('PASS quick chat reached B and C (C through its ear)');
  // A closes the tab: B and C drop A
  await A.ctx.close();
  for (const P of [B, C]) await P.page.waitForFunction(() => !window.__dirtline.together.crew.peers.size || ![...window.__dirtline.together.crew.peers.values()].some((p) => p.name === 'LiveAlpha'), null, { timeout: 30000 });
  console.log('PASS A left: B and C dropped A');
  console.log('page errors:', errors.length ? errors : 'none');
  console.log('LIVE ONLINE CHECK OK');
} finally { await browser.close(); }
