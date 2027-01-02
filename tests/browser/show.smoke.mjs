// A slopestyle contest in the real page (src/slopestyle.js), offline: on a phone alone, then two riders in two tabs. Called from the Riders
// panel; a slope is found, the course is built and is the same for both, everybody stands at its gate; a jump taken by the bike itself gets its
// marks, a fall costs, the card shows what each jump was worth and fits the screen, and the better of two runs counts for both.
// Run: node tests/browser/show.smoke.mjs
import assert from 'node:assert/strict';
import { chromium, serve, boot, HILL, WHISTLER } from './harness.mjs';

Object.assign(HILL, { top: 4500, fall: 1 });   // 16 in 100, as such a course likes it
const { srv, origin } = await serve(), browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), errors = [], settings = { online: '1', rider: 'Alpha', rt: 'local', renderEvery: 8 };
const text = () => document.getElementById('bkText').textContent, until = (P, f, a = null) => P.page.waitForFunction(f, a, { timeout: 60000, polling: 100 }), joined = (P, n) => until(P, (n) => { const c = window.__dirtline.together.crew; return c && c.joined && c.peers.size === n; }, n);
const call = (P) => P.page.evaluate(() => { const d = window.__dirtline; if (!d.together.h.isOpen('crew')) document.getElementById('bCrew').click(); const b = document.getElementById('crewShow'); if (b.disabled) throw new Error('cannot be called'); b.click(); });
// at the gate of its course, with the judges there
const ready = async (P) => { await until(P, () => { const d = window.__dirtline, r = d.ride; return r.run && r.run.judge && r.run.state !== 'done' && !r.hold && d.together.crew.bike.s.ph === 'ride'; }); return P.page.evaluate(() => { const d = window.__dirtline, r = d.ride.run, a = r.route.pts[0]; return { name: r.route.name, len: r.route.len, jumps: r.judge.jumps.map((j) => [j.label, j.s]), off: Math.hypot(a.x - d.bike.p.x, a.z - d.bike.p.z), speed: d.bike.speed, open: d.openPanel, marks: r.judge.marks.total }; }); };
// down the course: led along its line, so that slow frames do not matter, but the bike itself takes the jumps in `fly`. fall: crashes at that jump
const down = (P, fly, fall = -1) => P.page.evaluate(async ([fly, fall]) => {
  const T = await import('/src/trails.js'), d = window.__dirtline, R = d.ride.run, J = R.judge, L = R.route.pts, b = d.bike, put = (s, v) => { const q = T.pointAt(L, s); b.p.x = q.x; b.p.z = q.z; b.p.y = d.world.height(q.x, q.z); b.grounded = true; b.air = null; b.yaw = Math.atan2(-q.dx, -q.dz); b.v.x = q.dx * v; b.v.z = q.dz * v; b.v.y = -0.16 * v; };
  let s = 1, free = null; const news = [];
  await new Promise((ok, no) => { const t0 = performance.now(), f = () => {
    if (R.state === 'done') return ok(); if (performance.now() - t0 > 50000) return no(new Error(`never down: ${s.toFixed(0)} m, ${R.state}, at ${R.at.toFixed(0)}`));
    if (R.state === 'ready') return requestAnimationFrame(f);   // (the lights)
   
    if (free) { const j = free.j; if (j.mark !== null || performance.now() - free.t > 6000) { news.push([j.label, j.mark]); s = Math.max(s, R.at, j.s + j.half); free = null; } return requestAnimationFrame(f); }
    const i = J.jumps.findIndex((j) => j.mark === null && s >= j.s - j.half - 5 && s < j.s - j.half); if (i >= 0 && i === fall) { b.crashed = 0; J.crash(s); s = J.jumps[i].s; } else if (i >= 0 && fly.includes(i) && !J.jumps[i].tried) { J.jumps[i].tried = true; put(J.jumps[i].s - J.jumps[i].half - 1, 10.5); free = { j: J.jumps[i], t: performance.now() }; return requestAnimationFrame(f); }
    s += 1.4; put(Math.min(s, R.route.len - 0.2), 6); requestAnimationFrame(f); }; f(); });
  return { news, marks: J.marks, n: J.jumps.length, ridden: J.ridden };
}, [fly, fall]);
const standing = (P) => P.page.evaluate(() => window.__dirtline.together.crew.bike.s.p.map((r) => r.slice(1)));
// the card: as many lines as jumps, all of it reachable, nothing of the contest's box or the pads over it
const card = async (P, m) => { await until(P, () => !document.getElementById('result').classList.contains('hide')); const c = await P.page.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 500)); const q = (id) => document.getElementById(id), R = q('result').getBoundingClientRect(), box = q('bikeBox').getBoundingClientRect(), a = q('resAgain'); a.scrollIntoView({ block: 'nearest' }); const A = a.getBoundingClientRect(), top = document.elementFromPoint(A.left + A.width / 2, A.top + A.height / 2);
  const wide = [...document.querySelectorAll('.marks li')].filter((li) => li.scrollWidth > li.clientWidth + 1).length; return { total: q('resTime').textContent, kind: q('resKind').textContent, again: a.textContent, rows: document.querySelectorAll('.marks li').length, sum: document.querySelector('.marksum').textContent, wide, over: box.width > 0 && box.height > 0, hit: !!top && a.contains(top), in: R.left >= 0 && R.right <= innerWidth && R.top >= 0 && R.bottom <= innerHeight };
}); assert.equal(c.total, m.marks.total.toFixed(1)); assert.equal(c.rows, m.n); assert.deepEqual([c.wide, c.over, c.hit, c.in], [0, false, true, true], JSON.stringify(c)); return c; };
const next = (P) => P.page.evaluate(() => document.getElementById('resAgain').click());
try {
  // ---- alone, on a phone ----
  const P = await boot(browser, origin, 'portrait', WHISTLER, errors, settings); await joined(P, 0); await call(P); const at = await ready(P); assert.equal(at.name, 'Slopestyle'); assert.ok(at.len >= 225 && at.jumps.length >= 4, JSON.stringify(at)); assert.ok(at.off < 8 && at.speed < 1 && at.marks === 0, JSON.stringify(at)); assert.equal(at.open, null, 'the panel is out of the way');
  assert.equal(await P.page.evaluate(text), 'Run 1 of 2: a trick off every jump'); const one = await down(P, [0, 1]); assert.ok(one.news.length === 2 && one.news.every(([, m]) => m > 0), `taken by the bike itself: ${JSON.stringify(one)}`); assert.equal(one.marks.falls, 0); const c = await card(P, one); assert.equal(c.kind, 'Slopestyle · run 1 of 2'); assert.match(c.again, /^Second run/);
  assert.deepEqual((await standing(P))[0], [Math.round(one.marks.total * 10) + 1, 0, 0, 0]); await next(P); assert.equal((await ready(P)).marks, 0, 'a clean sheet'); const two = await down(P, [0], 1); assert.equal(two.marks.falls, 1); await card(P, two); await until(P, () => window.__dirtline.together.crew.bike.s.ph === 'over'); assert.ok(two.marks.total < one.marks.total); assert.match(await P.page.evaluate(text), new RegExp(`^${one.marks.total.toFixed(1)}: your best yet$`));
  const st = await P.page.evaluate(() => { const s = window.__dirtline.progress.stats; return [s.shows, s.showBest, s.showWins]; }); assert.deepEqual(st, [2, one.marks.total, 0]); console.log(`alone: ${one.marks.total}, then ${two.marks.total} with a fall; ${at.jumps.length} jumps on ${at.len.toFixed(0)} m`);
  // flags, boards and the judges' stand are up, and the crowd knows who stands there
  await P.page.evaluate(() => { const d = window.__dirtline; d.renderEvery = 12; }); await until(P, () => window.__dirtline.sides && window.__dirtline.sides.list.some((o) => o.mesh)); const side = await P.page.evaluate(() => { const o = window.__dirtline.sides.list.find((q) => q.mesh), p = o.plan; return { n: window.__dirtline.sides.list.length, flags: p.flags.length, boards: p.boards.length, folk: p.folk.length, judges: p.stand ? p.folk.filter((q) => q.top !== undefined).length : 3, more: window.__dirtline.sides.crowd.more.length }; });
  assert.equal(side.n, 1); assert.ok(side.flags >= at.jumps.length && side.boards > 0 && side.folk > 10 && side.judges === 3 && side.more === side.folk, JSON.stringify(side));
  // the same card on its side
  await P.page.setViewportSize({ width: 844, height: 390 }); await card(P, two); await P.ctx.close();
  // ---- two riders ----
  const A = await boot(browser, origin, 'desktop', WHISTLER, errors, settings), B = await boot(browser, origin, 'desktop', WHISTLER, errors, settings, A.ctx); for (const Q of [A, B]) { await Q.page.setViewportSize({ width: 640, height: 480 }); await Q.page.evaluate(() => { window.__dirtline.renderEvery = 60; }); }
  await B.page.evaluate(() => { const d = window.__dirtline; d.settings.rider = 'Bravo'; d.together.rename(); }); for (const Q of [A, B]) await joined(Q, 1);
  await A.page.bringToFront(); await call(A); await until(B, () => /calls a slopestyle contest$/.test(document.getElementById('bkText').textContent) && !document.getElementById('bkJoin').classList.contains('hide')); await B.page.evaluate(() => document.getElementById('bkJoin').click()); await until(A, () => document.getElementById('bkText').textContent === 'Slopestyle: 2 riders are in');
  const got = {}; for (const r of [0, 1]) for (const [id, Q, fly] of [['a', A, r ? [0, 1, 2] : [0]], ['b', B, r ? [] : [0, 1]]]) { await Q.page.bringToFront(); if (r) await next(Q); const g = await ready(Q); if (!r) got[id + 'at'] = [g.len, g.jumps]; (got[id] ||= []).push((await down(Q, fly)).marks.total); }
  assert.deepEqual(got.aat, got.bat, 'one course on both'); for (const Q of [A, B]) await until(Q, () => window.__dirtline.together.crew.bike.s.ph === 'over'); const [s, t] = await Promise.all([standing(A), standing(B)]); assert.deepEqual(s, t, 'both read the same'); assert.deepEqual(s.map((q) => [q[0], q[2]]), [got.a, got.b].map((q) => q.map((v) => Math.round(v * 10) + 1)));
  const best = [got.a, got.b].map((q) => Math.max(...q)), w = best[0] > best[1] ? 0 : 1; for (const [i, Q] of [A, B].entries()) { assert.equal(await Q.page.evaluate(text), `${i === w ? 'You win' : `${['Alpha', 'Bravo'][w]} wins`} with ${best[w].toFixed(1)}${i === w ? '!' : ''}`); assert.equal(await Q.page.evaluate(() => window.__dirtline.progress.stats.showWins), i === w ? 1 : 0); }
  console.log(`two riders: ${got.a.join(' and ')} against ${got.b.join(' and ')}, the same for both`); assert.deepEqual(errors, []); console.log('show ok');
} finally { await browser.close(); srv.close(); }
