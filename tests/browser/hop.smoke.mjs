// The trail map as a way to get about, and what opening something does to your ride, in the real page on a desktop and on a
// phone held both ways: a tap on open ground puts you there, a tap on a trail asks (from its start, or from that very point),
// a pinch or a drag is no tap, past the edge it says so, a run ends and Restart has it back. The map and every panel stop the
// bike, the run and its clock, rolling or in the air, and closing carries on at the same speed.
// Run: node tests/browser/hop.smoke.mjs [desktop|portrait|landscape]   (HOP_SHOTS=dir keeps pictures)
import assert from 'node:assert/strict';
import { chromium, serve, boot } from './harness.mjs';
import { FUN } from '../../src/funmaps.js';

const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [], renderEvery = process.env.CI ? 8 : 4, SHOTS = process.env.HOP_SHOTS;
const views = process.argv[2] ? [process.argv[2]] : ['desktop', 'portrait', 'landscape'], m = FUN[0];
async function run(view) {
  const { page: p, ctx } = await boot(browser, origin, view, `?at=${m.lat.toFixed(5)},${m.lon.toFixed(5)}&n=${encodeURIComponent(m.name)}&s=${m.id}`, errors, { renderEvery });
  const touch = view !== 'desktop', press = (s) => (touch ? p.locator(s).tap() : p.locator(s).click()), hit = (x, y) => (touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y));
  const placed = async (s) => assert.deepEqual(await p.evaluate((q) => window.__probe(q), s), [], `${view} ${s}`);
  const shot = async (n) => { if (SHOTS) { await p.evaluate(() => { window.__dirtline.renderEvery = 1; }); await p.waitForTimeout(1500); await p.screenshot({ path: `${SHOTS}/${view}-${n}.png` }); await p.evaluate((k) => { window.__dirtline.renderEvery = k; }, renderEvery); } };
  const me = () => p.evaluate(() => { const d = window.__dirtline, b = d.bike; return { p: { ...b.p }, v: { ...b.v }, t: d.ride.run && d.ride.run.t, dist: b.stats.dist, grounded: b.grounded, still: d.ride.still }; });
  const ready = () => p.waitForFunction(() => { const d = window.__dirtline; return !d.ride.hold && !d.paused(); }, null, { timeout: 40000 });
  const settle = () => p.evaluate(() => new Promise((ok) => { let n = 0; const f = () => (++n > 4 ? ok() : requestAnimationFrame(f)); f(); }));
  await ready(); await p.waitForFunction(() => { const r = window.__dirtline.ride.run; return r && r.state === 'gate'; }, null, { timeout: 60000 });
  // the clock waits at the start gate for as long as you do, and runs from the moment you go through it
  const clock = () => p.evaluate(async () => { const d = window.__dirtline; for (let i = 0; i < 30; i++) await new Promise((r) => requestAnimationFrame(r)); return { state: d.ride.run.state, t: d.ride.run.t, says: document.getElementById('runTime').textContent, ghost: d.ghost.visible }; });
  assert.deepEqual(await clock(), { state: 'gate', t: 0, says: '0:00.00', ghost: false }, `${view}: nothing is timed before the gate`);
  await p.evaluate(() => window.__through()); { const c = await clock(); assert.ok(c.state === 'running' && c.t > 0 && c.says !== '0:00.00', `${view}: ${JSON.stringify(c)}`); }
  await p.evaluate(() => { document.getElementById('tutSkip')?.click(); });

  // ---- pause, same speed after ----
  // rolling (or in the air), and in the same moment something opens: a frame in between would brake or land the bike first
  const rollInto = (id, air = false) => p.evaluate(([id, up]) => { const b = window.__dirtline.bike, y = b.yaw; b.crashed = 0; b.v = { x: -Math.sin(y) * 8, y: up ? 2 : b.v.y, z: -Math.cos(y) * 8 }; if (up) { b.p.y += 6; b.grounded = false; b.air = { t: 0.1, y0: b.p.y, spin: 0, flip: 0, whip: 0, vy: 2, top: b.p.y, ...(b.air || {}) }; }
    document.getElementById(id).click(); return { p: { ...b.p }, v: { ...b.v }, t: window.__dirtline.ride.run.t, grounded: b.grounded }; }, [id, air]);
  const same = (a, b, what) => { for (const k of ['x', 'y', 'z']) { assert.equal(b.p[k], a.p[k], `${view}: ${what} holds you in place`); assert.equal(b.v[k], a.v[k], `${view}: ${what} keeps your speed`); } assert.equal(b.t, a.t, `${view}: ${what} stops the clock`); assert.equal(b.grounded, a.grounded); };
  const opens = [['the map', 'mini'], ['Trails', 'bTrails'], ['Rider', 'bProf'], ['Settings', 'bSettings'], ['Riders', 'bCrew']];
  for (const [what, id] of opens) {
    if (await p.evaluate((q) => !window.__shown(document.getElementById(q)), id)) continue;
    const at = await rollInto(id);
    assert.ok(Math.hypot(at.v.x, at.v.z) > 7.5); await settle(); await p.waitForTimeout(300); const held = await me(); assert.ok(held.still, `${view}: ${what} is open`); same(at, held, what);
    const on = await p.evaluate(() => new Promise((ok) => { const d = window.__dirtline, b = d.bike, n = b.stats.dist; if (d.openPanel) document.querySelector(`#${d.openPanel} [data-close]`).click(); else document.getElementById('tmClose').click(); const f = () => (b.stats.dist > n || b.crashed ? ok({ v: Math.hypot(b.v.x, b.v.z), crashed: b.crashed }) : requestAnimationFrame(f)); f(); }));
    assert.ok(!on.crashed && on.v > 6.8, `${view}: after ${what} you ride on at ${on.v.toFixed(1)} m/s`); await ready();
  }
  // (in the air: up there, and still up there)
  const up = await rollInto('mini', true);
  assert.equal(up.grounded, false); await settle(); await p.waitForTimeout(300); same(up, await me(), 'the map in the air');

  // ---- the map ----
  await placed('#tmap .tmhead'); await placed('#tmClose'); await shot('map');
  const scr = (x, z) => p.evaluate(([a, b]) => { const r = document.getElementById('tmapC').getBoundingClientRect(), s = window.__dirtline.tmap.toScreen(a, b); return [r.left + s[0], r.top + s[1]]; }, [x, z]);
  const c0 = await p.evaluate(() => [window.__dirtline.tmap.cx, window.__dirtline.tmap.cz]), box = p.viewportSize(), mid = [box.width / 2, box.height * 0.6], open = () => p.evaluate(() => window.__dirtline.tmap.isOpen);
  if (touch) {
    const cdp = await ctx.newCDPSession(p), T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    await T('touchStart', [mid]); await T('touchStart', [mid, [mid[0] + 60, mid[1]]]); await T('touchMove', [mid, [mid[0] + 100, mid[1]]]); await T('touchEnd', [mid]); await T('touchEnd', []);
    assert.ok(await open(), `${view}: a pinch is no tap`); await T('touchStart', [mid]); for (let i = 1; i < 5; i++) await T('touchMove', [[mid[0] - 20 * i, mid[1]]]); await T('touchEnd', []);
  } else { await p.mouse.move(...mid); await p.mouse.down(); await p.mouse.move(mid[0] - 80, mid[1], { steps: 4 }); await p.mouse.up(); }
  assert.ok(await open(), `${view}: a drag is no tap`); const c1 = await p.evaluate(() => [window.__dirtline.tmap.cx, window.__dirtline.tmap.cz]); assert.ok(Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) > 20, 'the map moved');
  // past the edge
  await p.evaluate(() => { const t = window.__dirtline.tmap; t.cx = t.limit + 400; t.cz = 0; t.draw(); }); await hit(...mid); assert.ok(await open()); await placed('.tmpast');
  // open ground, clear of every trail and lift
  const go = await p.evaluate(() => {
    const d = window.__dirtline, t = d.tmap, b = d.bike.p, near = (x, z) => [...d.ride.listed, ...d.ride.lifts].some((r) => r.pts.some((q, i) => { const o = r.pts[i - 1]; if (!o) return false; const dx = q.x - o.x, dz = q.z - o.z, k = Math.max(0, Math.min(1, ((x - o.x) * dx + (z - o.z) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(o.x + dx * k - x, o.z + dz * k - z) < 60; }));
    t.scale = 0.5;
    for (let r = 300; r < 3000; r += 50) for (let a = 0; a < 6.28; a += 0.3) { const x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r; if (Math.hypot(x, z) < 4500 && d.world.terrain.has(x, z) && d.world.height(x, z) > 40 && !near(x, z)) { t.cx = x; t.cz = z; t.draw(); return [x, z]; } }
    return null;
  });
  assert.ok(go); await hit(...await scr(...go)); await p.waitForFunction(() => !window.__dirtline.tmap.isOpen); await ready();
  const there = await p.evaluate(([x, z]) => { const d = window.__dirtline, b = d.bike; return { off: Math.hypot(b.safe[0].x - x, b.safe[0].z - z), run: !!d.ride.run, count: !document.getElementById('count').classList.contains('hide'), box: !document.getElementById('runBox').classList.contains('hide'), crashed: b.crashed, again: d.ride.again && d.ride.again.name, toast: document.getElementById('toast').textContent }; }, go);
  assert.ok(there.off < 30, `${view}: ${there.off.toFixed(1)} m from the tap`); assert.deepEqual([there.run, there.count, there.box, there.crashed, there.again], [false, false, false, 0, m.trail]); assert.match(there.toast, /^Run off/); await shot('there');
  if (!touch) { await p.keyboard.press('KeyR'); await p.waitForFunction((n) => { const r = window.__dirtline.ride; return !r.hold && r.run && r.run.route.name === n; }, m.trail, { timeout: 40000 }); }
  // on a trail: it asks, and goes to that point of it
  await press('#mini');
  const on = await p.evaluate(() => { const d = window.__dirtline, t = d.tmap, r = d.ride.listed.find((q) => q.kind === 'mtb' && !(d.ride.run && d.ride.run.route === q)), q = r.pts[Math.floor(r.pts.length * 0.6)]; t.scale = 1; t.cx = q.x; t.cz = q.z; t.draw(); return { x: q.x, z: q.z, name: r.name }; });
  await hit(...await scr(on.x, on.z)); assert.ok(await open()); assert.equal(await p.textContent('#tmName'), on.name); await placed('#tmHop'); await placed('#tmRide'); await shot('pick');
  await press('#tmHop'); await p.waitForFunction(() => !window.__dirtline.tmap.isOpen); await ready();
  const at = await p.evaluate(({ x, z }) => { const d = window.__dirtline, q = d.bike.safe[0]; return { off: Math.hypot(q.x - x, q.z - z), on: d.world.surface(q.x, q.z).onTrail }; }, on); assert.ok(at.off < 20 && at.on, `${view}: on ${on.name}, ${at.off.toFixed(1)} m from the tap`); await shot('trail');
  await ctx.close(); console.log(`${view}: ok`);
}
try { for (const v of views) await run(v); assert.deepEqual(errors, []); console.log('hop smoke ok'); } finally { await browser.close(); srv.close(); }
