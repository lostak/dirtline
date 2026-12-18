// Two riders, two tabs, the real game (headless Chromium, offline, Whistler on the synthetic
// mountainside; riding together over BroadcastChannel, the same messages Supabase carries online).
// Checks that:
// - each tab sees the other rider join, in the same public room, also listening to the next cell over;
// - while rider A rolls down the hill, tab B draws A's bike every frame, moving at A's real speed
//   (no freezes, no lurches), close behind where A really is, with wheels on B's ground;
// - when A teleports ("Ride to" / a new trail) B's copy jumps there instead of sliding across;
// - when A switches apps, B keeps A parked and tagged away; when A is back the tag clears;
// - a group run A calls shows on B's banner;
// - when A leaves, B stops drawing them.
// Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
// renderEvery: draw 1 frame in N (the riders' frames still run every rAF): hosted CI's software GL takes seconds a
// frame. Booting draws 1 in 8; for the riding check A (whose picture nobody checks) draws 1 in 30 and B, the
// viewer, 1 in 2, so the shared CPU goes to B's drawing.
const settings = { online: '1', rider: 'Alpha', rt: 'local', renderEvery: 8 };
try {
  const A = await boot(browser, origin, 'desktop', WHISTLER, errors, settings);
  const B = await boot(browser, origin, 'desktop', WHISTLER, errors, settings, A.ctx);
  // two software-GL tabs share one CPU: small windows keep both near a playable frame rate
  for (const P of [A, B]) await P.page.setViewportSize({ width: 480, height: 300 });
  await B.page.evaluate(() => { const d = window.__dirtline; d.settings.rider = 'Bravo'; d.together.rename(); });
  for (const P of [A, B]) await P.page.waitForFunction(() => { const c = window.__dirtline.together.crew; return c && c.joined && c.peers.size === 1; }, null, { timeout: 20000 });
  const rooms = await Promise.all([A, B].map((P) => P.page.evaluate(() => window.__dirtline.together.crew.room)));
  assert.equal(rooms[0], rooms[1]); assert.match(rooms[0], /^pub-/);
  // the Whistler pin is 55 m from the 50.1° N cell line: both also listen to the cell south of it, and
  // still count each other once
  const ears = await Promise.all([A, B].map((P) => P.page.evaluate(() => [...window.__dirtline.together.crew.ears.keys()])));
  assert.deepEqual(ears, [['pub-500_-1230'], ['pub-500_-1230']]);
  for (const P of [A, B]) assert.equal(await P.page.evaluate(() => window.__dirtline.together.crew.peers.size), 1);
  console.log('both riders in', rooms[0], 'listening to', ears[0][0]);

  // A rides a steady 10 m/s curve (the bike driven directly, physics held, so the truth is exact and
  // software GL's slow frames don't matter); log A's true position and B's drawing of A, per frame
  await A.page.bringToFront();
  await A.page.evaluate(() => { window.__dirtline.renderEvery = 30; });
  await B.page.evaluate(() => { window.__dirtline.renderEvery = 2; });
  const logA = A.page.evaluate(() => new Promise((ok) => {
    const d = window.__dirtline, out = [], t0 = performance.now(), b = d.bike, x0 = b.p.x, z0 = b.p.z;
    d.ride.hold = true;
    let last = t0, s = 0;
    const f = () => {
      const now = performance.now(), dt = (now - last) / 1000; last = now; s += 10 * dt;
      const a = s / 120;                                  // 120 m radius
      b.p.x = x0 + 120 * Math.sin(a); b.p.z = z0 - 120 * (1 - Math.cos(a)); b.p.y = d.world.height(b.p.x, b.p.z);
      b.yaw = -a; b.speed = 10; b.grounded = true;
      out.push({ t: performance.timeOrigin + now, x: b.p.x, z: b.p.z, v: 10 });
      if (now - t0 < 9000) requestAnimationFrame(f); else ok(out);
    };
    requestAnimationFrame(f);
  }));
  const logB = B.page.evaluate(() => new Promise((ok) => {
    const d = window.__dirtline, out = [], t0 = performance.now(), info = d.renderer.info.render;
    let drawn = -1;
    const f = () => {
      const m = [...d.together.models.values()][0];
      // only frames B actually drew count (renderEvery skips the rest): those are what a player sees
      if (m && m.visible && info.frame !== drawn) { drawn = info.frame; out.push({ t: performance.timeOrigin + performance.now(), x: m.position.x, y: m.position.y, z: m.position.z, g: d.world.height(m.position.x, m.position.z) }); }
      if (performance.now() - t0 < 9000) requestAnimationFrame(f); else ok(out);
    };
    requestAnimationFrame(f);
  }));
  const [ta, tb] = await Promise.all([logA, logB]);
  // A's start and B's start are the same pin, so both games share one local frame: compare directly
  const moving = ta.filter((p) => p.v > 3);
  assert.ok(moving.length > 15, `A got moving (${moving.length} frames over 3 m/s)`);
  const vA = moving.reduce((s, p) => s + p.v, 0) / moving.length;
  const win = tb.filter((p) => p.t > moving[0].t + 1200);
  assert.ok(win.length > 15, `B drew A for ${win.length} frames`);
  // drawn speed per frame vs A's average speed: no frame frozen, none lurching
  let frozen = 0, lurch = 0;
  for (let i = 1; i < win.length; i++) {
    const dt = (win[i].t - win[i - 1].t) / 1000, v = Math.hypot(win[i].x - win[i - 1].x, win[i].z - win[i - 1].z) / dt;
    if (v < 0.2 * vA) frozen++; if (v > 3 * vA + 5) lurch++;
  }
  console.log(`A ${vA.toFixed(1)} m/s; B drew ${win.length} frames, ${frozen} frozen, ${lurch} lurching`);
  assert.ok(frozen <= 1, `${frozen} frozen frames`);
  assert.equal(lurch, 0, `${lurch} lurching frames`);
  // close behind where A really was: within half a second of riding of A's track
  const lagM = win.map((p) => { const a = ta.reduce((b, q) => (Math.abs(q.t - p.t) < Math.abs(b.t - p.t) ? q : b)); return Math.hypot(a.x - p.x, a.z - p.z); });
  const meanLag = lagM.reduce((s, d) => s + d, 0) / lagM.length;
  // A can only send once per frame it draws, so the budget is three of A's frames plus 350 ms of slack
  // (on a real PC at 60 fps: about 0.4 s; software GL here runs a few fps)
  const frameA = (ta[ta.length - 1].t - ta[0].t) / (ta.length - 1) / 1000, budget = vA * (3 * Math.max(frameA, 1 / 6) + 0.35);
  console.log(`A at ${(1 / frameA).toFixed(1)} fps; B draws A on average ${meanLag.toFixed(1)} m behind (budget ${budget.toFixed(1)} m)`);
  assert.ok(meanLag < budget, `drawn ${meanLag.toFixed(1)} m behind`);
  // grounded rider sits on B's ground
  const off = win.map((p) => Math.abs(p.y - p.g)).filter(Number.isFinite);
  assert.ok(Math.max(...off) < 0.6, `wheels off B's ground by up to ${Math.max(...off).toFixed(2)} m`);

  // teleport: A jumps 600 m across; B's copy goes straight there
  const to = await A.page.evaluate(() => { const d = window.__dirtline, b = d.bike; b.p.x += 600; b.p.y = d.world.height(b.p.x, b.p.z); return { x: b.p.x, z: b.p.z }; });
  const jumps = await B.page.evaluate((to) => new Promise((ok) => {
    const d = window.__dirtline, xs = [], t0 = performance.now();
    const f = () => { const m = [...d.together.models.values()][0]; if (m && m.visible) xs.push(m.position.x); if (performance.now() - t0 < 2500) requestAnimationFrame(f); else ok(xs); };
    requestAnimationFrame(f);
  }), to);
  const startX = jumps[0], mid = jumps.filter((x) => Math.abs(x - startX) > 30 && Math.abs(x - to.x) > 30);
  assert.ok(Math.abs(jumps[jumps.length - 1] - to.x) < 30, `B shows A at the new spot (${jumps[jumps.length - 1].toFixed(0)} vs ${to.x.toFixed(0)})`);
  assert.equal(mid.length, 0, `${mid.length} frames drawn part way across`);

  // A switches apps: B keeps A parked, tagged away, in the Riders list too; back again: tag clears
  const hide = (P, on) => P.page.evaluate((on) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => on }); document.dispatchEvent(new Event('visibilitychange')); }, on);
  await hide(A, true);
  await B.page.waitForFunction(() => { const t = document.querySelector('.rtag'); return t && t.classList.contains('away'); }, null, { timeout: 10000 });
  await B.page.evaluate(() => { const d = window.__dirtline; d.together.h.togglePanel('crew'); d.together.renderPanel(); });
  assert.match(await B.page.textContent('#crewList'), /stepped away/);
  await B.page.evaluate(() => window.__dirtline.together.h.togglePanel('crew'));
  await hide(A, false);
  await B.page.waitForFunction(() => { const t = document.querySelector('.rtag'); return t && !t.classList.contains('away'); }, null, { timeout: 10000 });
  console.log('away: parked and tagged on B, cleared on return');

  // A calls a group run: B's banner names A and the trail; joining takes B to it
  const called = await A.page.evaluate(() => { const d = window.__dirtline, r = d.together.h.currentRoute(); if (!r) return null; d.together.callGroup(); return r.name; });
  assert.ok(called, 'A is near a trail to call a group run on');
  await B.page.waitForFunction(() => !document.getElementById('groupBanner').classList.contains('hide'), null, { timeout: 10000 });
  const banner = await B.page.textContent('#gbText');
  assert.ok(banner.includes('Alpha') && banner.includes(called), banner);
  console.log('group run banner on B:', banner.trim());

  // A leaves: B stops drawing them
  await A.page.close();
  await B.page.waitForFunction(() => window.__dirtline.together.crew.peers.size === 0, null, { timeout: 10000 });
  await B.page.waitForFunction(() => window.__dirtline.together.models.size === 0, null, { timeout: 5000 });
  assert.deepEqual(errors, []);
  console.log('duo smoke OK');
} finally {
  await browser.close(); srv.close();
}
