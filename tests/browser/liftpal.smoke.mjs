// Two riders and one lift, in the real game (two tabs, offline, Whistler on the synthetic mountainside):
// - rider A rides up: tab B draws A on a chair that hangs there, off the bike, near where A really is, and the Riders list says so;
// - B taps "Ride to" on A and sits down on the same chair, and A sees B beside them too;
// - a watched friend is seen from the lift's own camera;
// - off at the top, A is back on the bike in B's game.
// SHOT=<folder> also saves B's view. Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [], SHOT = process.env.SHOT, settings = { online: '1', rider: 'Alpha', rt: 'local', renderEvery: SHOT ? 1 : 8 };
try {
  const A = await boot(browser, origin, 'desktop', WHISTLER, errors, settings), B = await boot(browser, origin, 'desktop', WHISTLER, errors, settings, A.ctx);
  for (const P of [A, B]) await P.page.setViewportSize({ width: 390, height: SHOT ? 700 : 300 });
  await B.page.evaluate(() => { const d = window.__dirtline; d.settings.rider = 'Bravo'; d.settings.jersey = 'blue'; d.together.rename(); });
  for (const P of [A, B]) await P.page.waitForFunction(() => { const c = window.__dirtline.together.crew; return c && c.joined && c.peers.size === 1; }, null, { timeout: 40000 });
  // the lift that stands in both games; it goes at the slowest pace here, so two slow tabs have time for everything
  const stands = (P) => P.page.evaluate(() => { const d = window.__dirtline; return (d.ride.lifts || []).filter((l) => l.rideable && d.world.liftLines.has(l.id)).map((l) => l.id); });
  const inB = await stands(B), id = (await stands(A)).find((x) => inB.includes(x)); assert.ok(id, 'no lift stands at Whistler');
  const at = (P) => P.page.evaluate((id) => { const d = window.__dirtline, T = d.world.liftLines.line(id).towers[0]; d.together.h.teleport(T.x, T.z, 0); }, id);
  const slow = (P) => P.page.evaluate((id) => { const d = window.__dirtline, P = d.world.liftLines.line(id), L = d.ride.lift; P.long = 100; if (L) { L.speed = P.v = 6; L.len = 1e5; } }, id);
  await slow(A); await slow(B); await at(B); await at(A); await A.page.waitForFunction(() => !document.getElementById('prompt').classList.contains('hide'), null, { timeout: 60000 }); await A.page.evaluate(() => document.getElementById('promptGo').click()); await slow(A);
  await A.page.waitForFunction(() => { const L = window.__dirtline.ride.lift; return L && L.kind && L.d > 3; }, null, { timeout: 60000 });   // (the game's own time runs slow where frames do: a hosted machine draws one or two a second)
  const see = (P) => P.page.evaluate(() => {
    const d = window.__dirtline, r = d.together.local[0], L = d.world.liftLines; if (!r || !r.seat || !r.seat.o) return null;
    const m = d.together.models.get(r.id), u = m.userData, o = r.seat.o, c = d.camera.position; let near = Infinity;
    for (const [k, s] of L.sets) if (!/rider|wheels/.test(k)) for (let i = 0; i < s.n; i++) { const e = s.im.instanceMatrix.array; near = Math.min(near, Math.hypot(e[i * 16 + 12] - o.x, e[i * 16 + 13] - o.y, e[i * 16 + 14] - o.z)); }
    return { name: r.name, body: u.body.visible, hung: u.bike.rotation.x, near, at: d.ride.frame.toGeo(o.x, o.z), slot: r.seat.slot, seat: r.seat.seat, mine: L.me ? L.me.slot : null, cam: Math.hypot(c.x - o.x, c.y - o.y + 3, c.z - o.z), up: m.position.y - d.world.ground(m.position.x, m.position.z) };
  });
  const settled = async (P, f) => { let s = null; for (let i = 0; i < 240; i++) { s = await see(P); if (s && await f(s)) return s; await P.page.waitForTimeout(250); } assert.fail(`never: ${f} ${JSON.stringify(s)}`); };
  const real = () => A.page.evaluate(() => { const d = window.__dirtline, b = d.bike.p; return d.ride.frame.toGeo(b.x, b.z); }), metres = (p, q) => Math.hypot((p.lat - q.lat) * 111320, (p.lon - q.lon) * 111320 * Math.cos(p.lat * Math.PI / 180));
  await B.page.bringToFront(); let is = null; const one = await settled(B, async (s) => metres(s.at, is = await real()) < 4);   // (their chair eases up to where they are)
  console.log('A on the lift, as B sees it:', JSON.stringify(one), `${metres(one.at, is).toFixed(1)} m from where A is`);
  assert.equal(one.name, 'Alpha'); assert.equal(one.body, false, 'nobody sits on the hanging bike'); assert.ok(Math.abs(one.hung - Math.PI / 2) < 0.01, 'the bike hangs by its wheel'); assert.ok(one.near < 0.05, 'on a carrier'); assert.ok(one.up > 0.2);
  await B.page.evaluate(() => { const d = window.__dirtline; d.together.h.togglePanel('crew'); d.together.renderPanel(); });
  await B.page.waitForFunction(() => /on the lift/.test(document.querySelector('#crewList small')?.textContent), null, { timeout: 40000 });
  // watching: the lift's camera, close behind
  await B.page.click('#crewList [data-watch]'); const seen = await settled(B, (s) => s.cam < 14); console.log(`watching from ${seen.cam.toFixed(1)} m`);
  if (SHOT) await B.page.screenshot({ path: `${SHOT}/watch.png` });
  await B.page.evaluate(() => window.__dirtline.together.stopWatch());
  // up to them: B sits down on the same chair
  await B.page.evaluate(() => { const d = window.__dirtline; if (!d.together.h.isOpen('crew')) d.together.h.togglePanel('crew'); d.together.renderPanel(); }); await B.page.waitForSelector('#crewList [data-to]');
  assert.match(await B.page.evaluate(() => { document.querySelector('#crewList [data-to]').click(); return document.getElementById('toast').textContent; }), /riding up with Alpha/); await slow(B);
  const b = await settled(B, (s) => s.mine === s.slot && s.seat === 1); assert.equal(b.name, 'Alpha'); await B.page.waitForTimeout(800); if (SHOT) await B.page.screenshot({ path: `${SHOT}/pal.png` });
  await A.page.bringToFront(); const a = await settled(A, (s) => s.mine === s.slot && s.seat === 1); assert.equal(a.name, 'Bravo'); console.log('B rides up beside A, in both games');
  // off the lift, and down by its bottom: on the bike again
  await A.page.evaluate(() => { window.__dirtline.ride.lift.skip = true; }); await A.page.waitForFunction(() => !window.__dirtline.ride.lift, null, { timeout: 40000 }); await at(A);
  await B.page.bringToFront(); await B.page.waitForFunction(() => { const d = window.__dirtline, r = d.together.local[0]; if (!r || r.s.lift) return false; const u = d.together.models.get(r.id).userData; return u.body.visible && Math.abs(u.bike.rotation.x) < 1 && !d.world.liftLines.guests.size && d.world.liftLines.me; }, null, { timeout: 60000 });
  assert.deepEqual(errors, []); console.log('liftpal smoke OK');
} finally {
  await browser.close(); srv.close();
}
