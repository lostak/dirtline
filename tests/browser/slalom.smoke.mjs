// A dual slalom in the real page (src/slalom.js, src/slalomrun.js), offline: on a phone alone against the game's rider, then two riders in two
// tabs. Called from the Riders panel; the slope is found, everybody is put at their own start and held there until the gate drops at the same
// moment, the gates stand and are drawn, the times of both go to both, the courses are swapped, and the lowest total wins.
// Run: node tests/browser/slalom.smoke.mjs
import assert from 'node:assert/strict';
import { chromium, serve, boot, HILL, WHISTLER } from './harness.mjs';

Object.assign(HILL, { top: 4500, fall: 1 });   // 16 in 100, as such a course likes it
const { srv, origin } = await serve(), browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), errors = [], settings = { online: '1', rider: 'Alpha', rt: 'local', renderEvery: 8 };
const text = () => document.getElementById('bkText').textContent, until = (P, f, a = null) => P.page.waitForFunction(f, a, { timeout: 60000, polling: 100 });
const call = (P) => P.page.evaluate(() => { const d = window.__dirtline; if (!d.together.h.isOpen('crew')) document.getElementById('bCrew').click(); const b = document.getElementById('crewSlalom'); if (b.disabled) throw new Error('cannot be called'); b.click(); });
const phase = (P, ph, r = 0) => until(P, ([ph, r]) => { const g = window.__dirtline.together.crew.bike; return !!g && g.s.ph === ph && g.s.r === r; }, [ph, r]);
// at the start: on one's own course, behind the line, looking down it, and not able to ride off
const ready = async (P) => { await until(P, () => { const d = window.__dirtline; return d.dual && d.dual.run && d.dual.mesh && !d.ride.hold && d.ride.count > 0; }); return P.page.evaluate(async () => { const M = await import('/src/slalom.js'), d = window.__dirtline, D = d.dual, b = d.bike, w = M.whereOn(D.c, b.p.x, b.p.z); return { lane: D.run.lane, off: Math.abs(w.lat - M.laneAt(D.run.lane)), s: w.s, turned: Math.abs(Math.atan2(Math.sin(b.yaw - M.yawOf(D.c)), Math.cos(b.yaw - M.yawOf(D.c)))), speed: b.speed, gates: D.run.gates.length, open: d.openPanel }; }); };
const stands = (o, lane) => { assert.equal(o.lane, lane); assert.ok(o.off < 0.3 && o.s < -1 && o.s > -6 && o.turned < 0.1 && o.speed < 0.5, JSON.stringify(o)); assert.ok(o.gates >= 4); assert.equal(o.open, null, 'the panel is out of the way'); };
// down the course at so many m/s, round every gate but `miss` of them; the bike is led, so that slow frames do not matter
const down = (P, v, miss = 0) => P.page.evaluate(async ([v, miss]) => {
  const M = await import('/src/slalom.js'), d = window.__dirtline, D = d.dual, R = D.run, L = M.lineOn(D.c, R.lane), out = R.gates.slice(0, miss); let s = -2;
  await new Promise((ok, no) => { const t0 = performance.now(), f = () => { if (R.time) return ok(); if (performance.now() - t0 > 40000) return no(new Error('never over the line')); if (!(d.ride.count > 0) && R.was) { s = Math.min(D.c.len + 6, s + Math.min(1.5, v * 0.05)); const k = (s + M.SLALOM.BACK) / 2, i = Math.min(L.length - 2, Math.floor(k)), g = out.find((q) => Math.abs(q.s - s) < 4), p = g ? M.spotOn(D.c, s, g.lat - g.side * 1) : { x: L[i].x + (L[i + 1].x - L[i].x) * (k - i), z: L[i].z + (L[i + 1].z - L[i].z) * (k - i) }; d.bike.p.x = p.x; d.bike.p.z = p.z; d.bike.v.x = d.bike.v.z = 0; d.bike.crashed = 0; } requestAnimationFrame(f); }; f(); });
  return { missed: R.missed, total: R.total, time: R.time };
}, [v, miss]);
const rows = (P) => P.page.evaluate(() => window.__dirtline.together.crew.bike.s.p.map((r) => r.slice(1)));
try {
  // ---- alone, on a phone ----
  const P = await boot(browser, origin, 'portrait', WHISTLER, errors, settings); await until(P, () => { const c = window.__dirtline.together.crew; return c && c.joined; }); await call(P); await phase(P, 'set'); stands(await ready(P), 0);
  assert.match(await P.page.evaluate(text), /^Run 1 of 2: you have the red gates$/); const names = await P.page.evaluate(() => [...document.querySelectorAll('#bkRiders b')].map((e) => e.textContent)); assert.equal(names[0], 'You'); assert.match(names[1], /^[A-Z][a-z]+$/);
  // drawn: the harness hears of a shader that does not compile
  await P.page.evaluate(async () => { const d = window.__dirtline, D = d.dual, seen = new Set(); d.renderEvery = 1; for (const m of [D.mesh, D.tip]) { m.frustumCulled = false; m.onAfterRender = () => seen.add(m.name); } for (let i = 0; i < 400 && seen.size < 2; i++) await new Promise((r) => setTimeout(r, 50)); d.renderEvery = 8; if (seen.size < 2) throw new Error(`drawn: ${[...seen]}`); if (!D.rival || !D.fig || !D.fig.model) throw new Error('nobody in the other course'); });
  const a = await down(P, 14, 1); assert.equal(a.missed, 1); assert.equal(a.total, Math.round(a.time * 1000) + 1000); await phase(P, 'see'); const one = await rows(P); assert.deepEqual(one[0].slice(0, 2), [Math.round(a.total / 10), 1]); assert.ok(one[1][0] > 800 && one[1][0] < 4000, `the game's rider: ${one[1][0]}`);
  await phase(P, 'set', 1); stands(await ready(P), 1); const b = await down(P, 20); assert.equal(b.missed, 0); await phase(P, 'over', 1); const all = await rows(P), sum = all.map((r) => r[0] + r[2]), won = sum[0] < sum[1]; assert.match(await P.page.evaluate(text), won ? /^You win by \d+\.\d\d s!$/ : /^[A-Z][a-z]+ wins by \d+\.\d\d s$|^Dual slalom: a draw$/);
  assert.deepEqual(await P.page.evaluate(() => { const s = window.__dirtline.progress.stats; return [s.slaloms, s.slalomWins]; }), [1, won ? 1 : 0]); await P.page.evaluate(() => document.getElementById('bkQuit').click()); await until(P, () => { const d = window.__dirtline; return !d.dual.mesh && !d.dual.fig && !d.scene.getObjectByName('slalom'); }); console.log(`alone: ${sum.map((t) => (t / 100).toFixed(2)).join(' against ')}, and the hill is empty again`); await P.ctx.close();
  // ---- two riders ----
  const A = await boot(browser, origin, 'desktop', WHISTLER, errors, settings), B = await boot(browser, origin, 'desktop', WHISTLER, errors, settings, A.ctx); for (const Q of [A, B]) await Q.page.setViewportSize({ width: 480, height: 300 });
  // (a runner that takes 4 s over a picture hears the other's clock only between two: they were 723 ms apart there, Dec 28. What is asked here is the game's clocks, not that machine's pictures)
  for (const Q of [A, B]) await Q.page.evaluate(() => { window.__dirtline.renderEvery = 60; });
  await B.page.evaluate(() => { const d = window.__dirtline; d.settings.rider = 'Bravo'; d.together.rename(); }); for (const Q of [A, B]) await until(Q, () => { const c = window.__dirtline.together.crew; return c && c.joined && c.peers.size === 1; });
  // (758 ms on Dec 28 with every 60th picture drawn: so none, and the call comes once they know each other's clock. What each holds the other's to be is off by
  // the time the quickest word took, and those two times are what the sum of both says)
  const off = async () => { const [p, q] = await Promise.all([A, B].map((Q) => Q.page.evaluate(() => [...window.__dirtline.together.crew.peers.values()][0].interp.ahead))); return p == null || q == null ? Infinity : p + q; };
  for (const Q of [A, B]) await Q.page.evaluate(() => { window.__dirtline.renderEvery = 1e9; }); const t0 = Date.now(); let gap; while ((gap = await off()) > 250) { assert.ok(Date.now() - t0 < 60000, `their clocks: ${gap} ms`); await new Promise((r) => setTimeout(r, 250)); } console.log(`clocks known to ${Math.round(gap)} ms after ${Date.now() - t0} ms`);
  await call(A); await until(B, () => /calls a dual slalom$/.test(document.getElementById('bkText').textContent) && !document.getElementById('bkJoin').classList.contains('hide')); await B.page.evaluate(() => document.getElementById('bkJoin').click()); await until(A, () => document.getElementById('bkText').textContent === 'Dual slalom: 2 riders are in');
  for (const r of [0, 1]) {
    await phase(A, 'set', r); await B.page.bringToFront(); const y = await ready(B); await A.page.bringToFront(); const x = await ready(A); stands(x, r); stands(y, 1 - r);
    if (!r) { const [p, q] = await Promise.all([A, B].map((Q) => Q.page.evaluate(() => { const d = window.__dirtline, c = d.dual.c, g = d.ride.frame.toGeo(c.x, c.z); return [g.lat, g.lon, c.len, d.ride.dropAt + performance.timeOrigin]; }))); assert.ok(Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6 && p[2] === q[2], 'one course on both'); console.log(`the gates drop ${Math.round(Math.abs(p[3] - q[3]))} ms apart`); assert.ok(Math.abs(p[3] - q[3]) < 700, `the gates drop ${Math.round(Math.abs(p[3] - q[3]))} ms apart`); }
    await phase(A, 'run', r); await A.page.bringToFront(); const m = await down(A, r ? 12 : 16); await B.page.bringToFront(); const k = await down(B, 16, r); await phase(A, r ? 'over' : 'see', r); await phase(B, r ? 'over' : 'see', r);
    const [s, t] = await Promise.all([rows(A), rows(B)]); assert.deepEqual(s, t, 'both read the same'); assert.deepEqual(s.map((q) => q.slice(r * 2, r * 2 + 2)), [m, k].map((q) => [Math.round(q.total / 10), q.missed]));
  }
  const [s] = [await rows(A)], T = s.map((r) => r[0] + r[2]), w = T[0] < T[1] ? 0 : 1; for (const [i, Q] of [A, B].entries()) { const say = await Q.page.evaluate(text); assert.equal(say, `${i === w ? 'You win' : `${['Alpha', 'Bravo'][w]} wins`} by ${(Math.abs(T[0] - T[1]) / 100).toFixed(2)} s${i === w ? '!' : ''}`); }
  // the caller goes: over for both
  await A.page.evaluate(() => document.getElementById('bkQuit').click()); await until(A, () => !window.__dirtline.dual.mesh); console.log('two riders: called, joined, both courses each, won by', (Math.abs(T[0] - T[1]) / 100).toFixed(2));
  assert.deepEqual(errors, []); console.log('slalom ok');
} finally { await browser.close(); srv.close(); }
