// A run of the leaderboard watched as a replay, in the real game, on a phone held up and held sideways (offline, Whistler on the synthetic mountainside; the
// board is made up for the check and answered as the server does):
// - a trail tapped on the trail map says who holds its record; Watch the record opens that run from its start, with nobody but them, in their colours,
//   where their line has them at every moment; closing it puts you back where you were;
// - after a run of your own the card's board has a button beside each rider: their run goes along beside yours, each can be followed, and it says how far
//   apart the two are; the longer of the two runs is how long it is;
// - a run whose line wasn't kept says so, and nothing opens.
// SHOT=<folder> saves pictures. Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), SHOT = process.env.SHOT;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [], V = [16, 8];   // m/s: Kim, and Sam, who is slower than you will be
async function watch(view) {
  const { page, ctx } = await boot(browser, origin, view, WHISTLER, errors, { online: '1', renderEvery: SHOT ? 1 : 6 });
  await ctx.route('**/rest/v1/rpc/**', async (rt) => { const fn = rt.request().url().split('/').pop(), body = rt.request().postDataJSON(), say = (o) => rt.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
    if (fn === 'dirtline_board') return say((await page.evaluate(({ k, V }) => { const d = window.__dirtline, r = d.ride.listed.find((x) => d.routeKey(x) === k); window.__asked = r; return r ? [...V.map((v, i) => ({ id: i + 1, rider: ['Kim', 'Sam'][i], secs: Math.round((r.len - 15) / v * 100) / 100 })), { id: 3, rider: 'Old', secs: 999 }] : []; }, { k: body.p_route, V })).slice(0, body.p_limit));
    if (fn === 'dirtline_ghost') return say(body.p_id === 3 ? null : await page.evaluate(async (v) => { const d = window.__dirtline, r = window.__asked, { packGhost } = await import('/src/online.js'), { pointAt } = await import('/src/trails.js'), g = [], b = d.bike.p, h = (z) => d.world.height(b.x, z), y = (z) => h(b.z) + (z - b.z) * (h(b.z + 40) - h(b.z - 40)) / 80; for (let t = 0.1; t <= (r.len - 15) / v; t += 0.1) { const p = pointAt(r.pts, v * t); g.push(p.x, y(p.z), p.z, Math.atan2(-p.dx, -p.dz)); } return packGhost(d.ride.frame, g, 'gold.green.white.alloy.trail.204115'); }, V[body.p_id - 1]));
    return say(null); });
  const shot = (n) => SHOT && page.screenshot({ path: `${SHOT}/watch-${view}-${n}.png` }), probe = async (...sel) => { for (const s of sel) assert.deepEqual(await page.evaluate((s) => window.__probe(s), s), [], `${view}: ${s}`); };
  const state = () => page.evaluate(() => { const r = window.__dirtline.replay, $ = (id) => document.getElementById(id); return r && { t: r.player.t, dur: r.clip.duration, waits: r.waits, kind: $('rpKind').textContent, label: $('rpLabel').textContent, who: [...document.querySelectorAll('#rpWho button')].map((b) => [b.textContent, b.classList.contains('on')]), you: window.__dirtline.rider.visible, n: r.past.length, f: r.past[0] && { x: r.past[0].f.x, z: r.past[0].f.z, speed: r.past[0].f.speed }, look: r.past[0] && r.past[0].who.jersey, cam: r.cam }; });
  const runs = () => page.waitForFunction(() => { const r = window.__dirtline.replay; return r && !r.waits && r.player.t > 1.5; }, null, { timeout: 60000 });
  // where their line has them at the clock of the replay
  const off = (v) => page.evaluate(async (v) => { const d = window.__dirtline, { pointAt } = await import('/src/trails.js'), r = d.replay, p = pointAt(window.__asked.pts, v * r.player.t), f = r.company[0].at(r.player.t); return Math.hypot(f.x - p.x, f.z - p.z); }, v);

  const seen = () => page.evaluate(() => { const d = window.__dirtline, m = d.replay.past[0].model, v = m.position.clone(); v.y += 1; v.project(d.camera || d.S.camera); return [v.x, v.y, v.z, m.visible, m.position.y - d.world.height(m.position.x, m.position.z)]; });
  const inView = async () => { const [x, y, z, up, over] = await seen(); assert.ok(up && z < 1 && Math.abs(x) < 0.8 && Math.abs(y) < 0.8 && Math.abs(over) < 0.6, `${view}: in the picture, on the ground: ${[x, y, z, up, over]}`); };

  // ---- from the trail map
  const before = await page.evaluate(() => { const b = window.__dirtline.bike.p; return [b.x, b.z]; }); await page.evaluate(() => document.getElementById('mini').click()); await page.waitForFunction(() => window.__dirtline.tmap.isOpen);
  const pick = await page.evaluate(() => { const d = window.__dirtline, r = d.ride.listed.find((q) => q.kind === 'mtb' && q.len > 400 && q !== (d.ride.run && d.ride.run.route)); d.tmap.onPick({ kind: 'trail', item: r }, { x: r.pts[0].x, z: r.pts[0].z }); return { name: r.name, len: r.len }; });
  await page.waitForFunction(() => window.__shown(document.getElementById('tmWatch')), null, { timeout: 20000 }); assert.match(await page.textContent('#tmMeta'), /Kim holds the record, \d+:\d\d\.\d\d$/); await probe('#tmRide', '#tmHop', '#tmWatch'); await shot('map');
  await page.tap('#tmWatch'); await runs(); let s = await state(); assert.equal(s.kind, 'Leaderboard run'); assert.match(s.label, /^Kim · \d+:\d\d\.\d\d$/); assert.deepEqual(s.who, []); assert.deepEqual([s.you, s.n, s.look], [false, 1, 'green']);
  assert.ok(Math.abs(s.dur - (pick.len - 15) / V[0]) < 0.02, `${s.dur}`); const d1 = await off(V[0]); assert.ok(d1 < 1, `${view}: ${d1.toFixed(2)} m off their line`); await inView(); await shot('solo'); await page.evaluate(() => { window.__dirtline.replay.player.playing = false; document.getElementById('rpShot').click(); }); await page.waitForFunction(() => (window.__dirtline.replay.photo || {}).caption, null, { timeout: 20000 }); const cap = JSON.stringify(await page.evaluate(() => window.__dirtline.replay.photo.caption)); assert.ok(cap.includes(pick.name) && /Kim/.test(cap), cap); await page.evaluate(() => document.getElementById('shotClose').click()); await probe('#rpClose', '#rpPlay');
  await page.tap('#rpClose'); await page.waitForFunction(() => !window.__dirtline.replay && !window.__dirtline.ride.hold, null, { timeout: 30000 }); const after = await page.evaluate(() => { const d = window.__dirtline, b = d.bike.p; return [b.x, b.z, d.rider.visible]; }); assert.ok(after[2] && Math.hypot(after[0] - before[0], after[1] - before[1]) < 60, `${before} ${after}`);

  // ---- beside your own: the shortest trail there is, at 11 m/s
  const own = await page.evaluate(() => { const d = window.__dirtline, r = d.ride.listed.filter((q) => q.kind === 'mtb' && q.len > 250 && q.len < 900).sort((a, b) => a.len - b.len)[0]; d.settings.race = '0'; d.rideTrail(r); return { name: r.name, len: r.len }; });
  await page.waitForFunction((n) => { const d = window.__dirtline; return d.ride.run && d.ride.run.route.name === n && d.ride.run.state === 'ready' && !d.ride.hold; }, own.name, { timeout: 60000 }); await page.evaluate(() => window.__through());
  const mine = await page.evaluate(async () => { const { pointAt } = await import('/src/trails.js'), d = window.__dirtline, run = d.ride.run, b = d.bike, t0 = performance.now(); for (;;) { if (run.state !== 'running' && run.t > 1) return { t: run.t, state: run.state }; if (performance.now() - t0 > 200000) return { state: run.state, t: run.t, at: run.at }; const p = pointAt(run.route.pts, Math.min(run.route.len, Math.max(3, 11 * run.t))); b.p.x = p.x; b.p.z = p.z; b.p.y = d.world.height(p.x, p.z); b.v.x = b.v.y = b.v.z = 0; b.speed = 11; b.grounded = true; b.yaw = Math.atan2(-p.dx, -p.dz); await new Promise(requestAnimationFrame); } });
  assert.equal(mine.state, 'done', JSON.stringify(mine)); await page.waitForFunction(() => window.__shown(document.getElementById('result')) && document.querySelector('#resBoard [data-watch], #result [data-watch]'), null, { timeout: 30000 });
  const rows = await page.evaluate(() => [...document.querySelectorAll('#result .lb li')].filter((l) => l.querySelector('[data-watch]')).map((l) => [l.querySelector('.who').textContent, l.querySelector('.who').scrollWidth <= l.querySelector('.who').clientWidth + 1, l.querySelector('[data-watch]').getAttribute('aria-label')])); assert.deepEqual(rows, [['Kim', true, "Watch Kim's run"], ['Sam', true, "Watch Sam's run"], ['Old', true, "Watch Old's run"]]); await page.evaluate(() => document.querySelector('#result [data-watch]').scrollIntoView({ block: 'center' })); await probe('#result [data-watch="1"]', '#result [data-race="1"]'); await shot('card');
  await page.tap('#result [data-watch="3"]'); await page.waitForFunction(() => /can't be watched/.test(document.getElementById('toast').textContent)); assert.equal(await state(), null);
  for (const [id, name, longer] of [[1, 'Kim', mine.t], [2, 'Sam', (own.len - 15) / V[1]]]) {
    await page.tap(`#result [data-watch="${id}"]`); await runs(); await page.waitForFunction(() => window.__dirtline.replay.player.t > 4, null, { timeout: 60000 }); await page.evaluate(() => { const P = window.__dirtline.replay.player; P.playing = false; }); await page.waitForTimeout(400); s = await state();
    assert.match(s.label, new RegExp(`^${name} \\d+:\\d\\d\\.\\d\\d · you \\d+:\\d\\d\\.\\d\\d$`)); assert.deepEqual(s.who, [['You', false], [name, true]]); assert.equal(s.you, true); assert.ok(Math.abs(s.dur - longer) < 0.02, `${s.dur} for ${longer}`); assert.ok(await off(V[id - 1]) < 1);
    const want = id === 1 ? s.t - 11 * s.t / V[0] : V[1] * s.t / 11 - s.t, m = s.kind.match(new RegExp(`^${name} is (\\d+\\.\\d) s (ahead|behind)$`)); assert.ok(m, s.kind); const got = m[1] * (m[2] === 'ahead' ? 1 : -1); assert.ok(Math.abs(got - want) < 0.5, `${view}: ${name} ${got} s, ${want.toFixed(2)} by their speeds`); await inView(); await shot(name);
    await page.evaluate(() => document.querySelector('#rpWho button').click()); await page.waitForFunction((w) => new RegExp(`^You are ${w}`).test(document.getElementById('rpKind').textContent), m[1]); console.log(`${view}: ${s.kind} at ${s.t.toFixed(1)} s`);
    await page.tap('#rpClose'); await page.waitForFunction(() => !window.__dirtline.replay && !window.__dirtline.ride.hold && window.__shown(document.getElementById('result')), null, { timeout: 30000 });
  }
  await ctx.close();
}
try { for (const v of ['portrait', 'landscape']) await watch(v); assert.deepEqual(errors, []); console.log('watch smoke ok'); } finally { await browser.close(); srv.close(); }
