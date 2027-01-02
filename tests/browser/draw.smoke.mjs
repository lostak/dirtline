// Draw your own trail, in the real page: with one finger on a phone and with the mouse at a computer, a line down the hill on the
// trail map becomes a trail with berms and jumps under your wheels. Two fingers move the map and draw nothing. What the panel says
// of it is what is there. Its link opens the same trail, to the last jump, for somebody who never saw it; a friend in the crew who
// joins your group run on it gets it built too, and before that has it in the trail list; and it can be taken off the mountain again.
// Run: node tests/browser/draw.smoke.mjs [portrait|landscape|desktop]   (DRAW_SHOTS=dir keeps pictures)
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';
import { decodeTrail, encodeTrail } from '../../src/drawn.js';

const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [], renderEvery = process.env.CI ? 8 : 4, SHOTS = process.env.DRAW_SHOTS;
const views = process.argv[2] ? [process.argv[2]] : ['portrait', 'landscape', 'desktop'];
// what is built on a trail, as one page has it
const builtOf = (p, id) => p.evaluate((q) => { const d = window.__dirtline, r = d.ride.listed.find((o) => o.id === q), F = d.world.featureList.filter((f) => f.trail === q); return r && { name: r.name, len: r.len, drop: r.drop, diff: r.diff, top: [r.pts[0].x, r.pts[0].z], kinds: F.reduce((o, f) => ({ ...o, [f.kind]: (o[f.kind] || 0) + 1 }), {}), at: F.map((f) => [f.kind, +f.x.toFixed(2), +f.z.toFixed(2), +f.h.toFixed(3)].join()).join(' ') }; }, id);
const riding = (p, id) => p.waitForFunction((q) => { const d = window.__dirtline, r = d.ride.run; return r && r.route.id === q && !d.ride.hold && !d.tmap.isOpen; }, id, { timeout: 60000 });
async function run(view) {
  const opts = { renderEvery, online: '1', rider: 'Alpha', rt: 'local' }, touch = view !== 'desktop', URL = view === 'portrait' ? `${WHISTLER}&crew=ABCDEF` : WHISTLER, A = await boot(browser, origin, view, URL, errors, opts), p = A.page;
  const press = (s, q = p) => (touch ? q.locator(s).tap() : q.locator(s).click()), placed = async (s, q = p) => assert.deepEqual(await q.evaluate((e) => window.__probe(e), s), [], `${view} ${s}`), shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${view}-${n}.png` }); };
  await p.waitForFunction(() => window.__dirtline.ride.listed.length && !window.__dirtline.ride.hold, null, { timeout: 60000 }); await p.evaluate(() => { document.getElementById('tutSkip')?.click(); });
  const B = view === 'portrait' ? await boot(browser, origin, view, URL, errors, opts, A.ctx) : null; await p.bringToFront();   // (a friend, who is there before the trail is)

  // ---- from the Trails list to the pen ----
  await p.evaluate(() => document.getElementById('bTrails').click()); await placed('#trailDraw'); await press('#trailDraw');
  await p.waitForFunction(() => document.getElementById('tmap').classList.contains('drawing')); await placed('#tmMake'); await placed('#mkClose');
  assert.ok(await p.evaluate(() => !window.__shown(document.getElementById('mkBuild'))), 'nothing to build yet'); assert.match(await p.locator('#mkSay').innerText(), touch ? /one finger/ : /mouse/); await shot('pen');
  const cdp = touch && await A.ctx.newCDPSession(p), T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const stroke = async (P) => {
    if (touch) { await T('touchStart', [P[0]]); for (const q of P.slice(1)) await T('touchMove', [q]); await T('touchEnd', []); } else { await p.mouse.move(...P[0]); await p.mouse.down(); for (const q of P.slice(1)) await p.mouse.move(...q); await p.mouse.up(); }
  };
  const map = () => p.evaluate(() => { const d = window.__dirtline, t = d.tmap, m = d.maker; return { cx: t.cx, cz: t.cz, scale: t.scale, n: m.line.length, strokes: m.strokes.length, first: m.line[0], last: m.line[m.line.length - 1], info: m.info }; });
  const box = p.viewportSize(), side = view === 'portrait' ? box.width / 2 : (box.width - 360) / 2, top = box.height * 0.12, low = view === 'portrait' ? 0.5 : 0.85;

  // two fingers (or the right button) move the map and draw nothing
  const m0 = await map(), mid = [side, box.height * 0.35];
  if (touch) { await T('touchStart', [mid]); await T('touchStart', [mid, [mid[0] + 60, mid[1]]]); for (let i = 1; i < 6; i++) await T('touchMove', [[mid[0], mid[1] - 8 * i], [mid[0] + 60, mid[1] - 8 * i]]); await T('touchEnd', [mid]); await T('touchEnd', []); }
  else { await p.mouse.move(...mid); await p.mouse.down({ button: 'right' }); await p.mouse.move(mid[0], mid[1] - 40, { steps: 5 }); await p.mouse.up({ button: 'right' }); }
  const m1 = await map(); assert.equal(m1.n, 0, `${view}: nothing drawn`); assert.ok(Math.abs((m1.cz - m0.cz) * m1.scale - 40) < 12 && Math.abs(m1.cx - m0.cx) * m1.scale < 6, `the map went with the fingers: ${JSON.stringify([m0, m1])}`);

  // a line too short is no trail; Undo takes it back
  await stroke([[side, top + 30], [side + 8, top + 40], [side + 12, top + 50]]); await p.waitForFunction(() => window.__dirtline.maker.strokes.length === 1); assert.equal(await p.locator('#mkBuild').isDisabled(), true); assert.match(await p.locator('#mkSay').innerText(), /492 ft/); await press('#mkUndo'); await p.waitForFunction(() => { const m = window.__dirtline.maker; return !m.strokes.length && !m.line.length; }, null, { timeout: 15000 });   // (the click of a tap comes a moment after it)

  // ---- down the hill with six bends, in two goes ----
  const H = box.height * low - top, at = (t) => [side + Math.sin(t * Math.PI * 6) * Math.min(90, side - 40), top + H * t], line = Array.from({ length: 121 }, (_, i) => at(i / 120)); await stroke(line.slice(0, 70)); await shot('half'); await stroke(line.slice(70));
  const m2 = await map(), I = m2.info; assert.equal(m2.strokes, 2); assert.ok(I && !I.bad && I.drop > 20 && I.len > 300, JSON.stringify(I)); assert.ok(m2.first.z < m2.last.z, 'the hill falls to the south');
  for (const s of ['#tmMake', '#mkName', '#mkBuild', '#mkUndo', '#mkStyle button:nth-child(2)', '#mkClose']) await placed(s); await shot('line');
  assert.equal(await p.locator('#mkName').getAttribute('placeholder'), 'My trail'); await press('#mkStyle button:nth-child(2)'); await p.waitForFunction(() => /tables/i.test(document.getElementById('mkWhat').innerText), null, { timeout: 15000 }); await press('#mkStyle button:nth-child(1)');
  await p.locator('#mkName').fill('Snake <b>Pit</b>'); await p.evaluate(() => document.activeElement.blur()); const said = await p.locator('#mkNums b').innerText(); await press('#mkBuild');

  // ---- it is there, and you stand at its top ----
  const code = await p.waitForFunction(() => window.__dirtline.sketches.all[0]?.code, null, { timeout: 20000 }).then((h) => h.jsonValue()), t = decodeTrail(code), id = `way/${t.id}`; await riding(p, id);
  const mine = await builtOf(p, id); console.log(`${view}: ${mine.name}, ${Math.round(mine.len)} m, down ${Math.round(mine.drop)} m, ${JSON.stringify(mine.kinds)}, code of ${code.length} letters`);
  assert.equal(mine.name, 'Snake bPit/b'); assert.ok(Math.abs(mine.len - I.len) < I.len * 0.03 && Math.abs(mine.drop - I.drop) < 4, `as the map said: ${JSON.stringify([I, mine])}`); assert.equal(mine.diff, I.grade); assert.ok(said.length > 2);
  assert.ok((view !== 'portrait' || mine.kinds.berm >= 4) && mine.kinds.roller + mine.kinds.table >= 6, JSON.stringify(mine.kinds)); assert.ok(code.length < 900);
  const here = await p.evaluate((q) => { const d = window.__dirtline, w = d.world, r = d.ride.listed.find((o) => o.id === q), b = d.bike.p, F = w.featureList.filter((f) => f.trail === q && f.kind !== 'berm'); return { off: Math.hypot(b.x - r.pts[0].x, b.z - r.pts[0].z), up: F.map((f) => (w.height(f.x, f.z) - w.ground(f.x, f.z)) / f.h), shaped: w.laidOut(b.x, b.z), on: w.surface(r.pts[2].x, r.pts[2].z).onTrail, key: d.together.h.routeKey(r) }; }, id);
  assert.ok(here.off < 12 && here.shaped && here.on, JSON.stringify(here)); assert.ok(here.up.filter((u) => u > 0.6).length >= here.up.length * 0.7, `the jumps stand on the ground: ${here.up.map((u) => u.toFixed(2))}`); assert.equal(here.key, id, 'its own leaderboard, whatever it is called');
  if (SHOTS) { await p.evaluate(() => { window.__dirtline.renderEvery = 1; }); await p.waitForTimeout(4000); await shot('built'); await p.evaluate((k) => { window.__dirtline.renderEvery = k; }, renderEvery); }

  // ---- a friend joins a group run on it, and has it too ----
  if (B) {
    const q = B.page; await q.bringToFront(); await q.evaluate(() => { document.getElementById('tutSkip')?.click(); const d = window.__dirtline; d.settings.rider = 'Bravo'; d.together.rename(); }); for (const P of [p, q]) await P.waitForFunction(() => { const c = window.__dirtline.together.crew; return c && c.joined && c.peers.size === 1; }, null, { timeout: 30000 });
    await q.waitForFunction((k) => window.__dirtline.ride.offers.some((o) => `way/${o.t.id}` === k), id, { timeout: 20000 }); const row = `#trailList [data-offer="${t.id}"]`; await q.evaluate(() => document.getElementById('bTrails').click()); await placed(row, q);
    assert.match(await q.locator(row).innerText(), /Snake bPit\/b[\s\S]*FROM ALPHA[\s\S]*Build it/i); if (SHOTS) await q.screenshot({ path: `${SHOTS}/${view}-offer.png` }); await q.evaluate(() => document.querySelector('#trails [data-close]').click()); console.log('the crew has it in the trail list');
    assert.equal(await builtOf(q, id), undefined, 'not there yet'); await p.bringToFront(); await p.evaluate(() => window.__dirtline.together.callGroup()); await q.bringToFront(); await q.waitForFunction(() => !document.getElementById('groupBanner').classList.contains('hide'), null, { timeout: 10000 });
    assert.match(await q.locator('#gbText').innerText(), /Snake bPit\/b/); await q.evaluate(() => document.getElementById('gbJoin').click()); await riding(q, id); assert.deepEqual(await builtOf(q, id), mine, 'the same trail, to the last jump'); assert.ok(await q.evaluate(() => window.__dirtline.ride.run && window.__dirtline.together.crew.group.joined)); console.log('a friend joined a group run on it');
    // ... and one more, that nobody calls to ride: from the list, with a finger
    const t2 = decodeTrail(encodeTrail({ name: 'Second', style: 0, grade: 1, pts: t.pts.slice(0, Math.ceil(t.pts.length * 0.6)) })), id2 = `way/${t2.id}`; await p.bringToFront(); await p.evaluate((c) => { const d = window.__dirtline; d.sketches.add(d.decodeTrail(c)); d.layDrawn(c, () => {}); }, t2.code);
    await p.waitForFunction((k) => window.__dirtline.ride.listed.some((o) => o.id === k), id2, { timeout: 30000 }); await q.bringToFront(); const two = `#trailList [data-offer="${t2.id}"]`; await q.waitForFunction((k) => window.__dirtline.ride.offers.some((o) => `way/${o.t.id}` === k), id2, { timeout: 20000 });
    await q.evaluate(() => document.getElementById('bTrails').click()); assert.equal(await q.locator(row).count(), 0, 'the first one is built: no offer any more'); await press(two, q); await riding(q, id2); assert.deepEqual(await builtOf(q, id2), await builtOf(p, id2)); console.log('and built the next one from the list');
    // Alpha goes at one jump a second time: Bravo is asked along, and a tap puts him on the same run-up, rolling (src/again.js)
    await q.evaluate(() => { const d = window.__dirtline, b = d.bike.p; d.together.h.teleport(b.x + 5, b.z + 60, 0); }); await p.bringToFront();
    const from = await p.evaluate(async () => { const d = window.__dirtline, b = d.bike, from = { x: b.p.x, z: b.p.z + 20, yaw: Math.PI, v: 6 }; d.together.h.teleport(b.p.x, b.p.z, 0); while (d.ride.hold) await new Promise((ok) => setTimeout(ok, 50)); d.again.offer = { from, x: b.p.x, z: b.p.z + 50, d: 0, fell: false, till: 1e9 }; while (document.getElementById('again').classList.contains('hide')) await new Promise((ok) => setTimeout(ok, 50)); document.getElementById('againGo').click(); return from; });
    await p.waitForFunction(() => window.__dirtline.again.at?.told, null, { timeout: 15000 }); await q.bringToFront(); await q.waitForFunction(() => !document.getElementById('again').classList.contains('hide'), null, { timeout: 15000 }); await placed('#againGo', q); assert.match(await q.locator('#again').innerText(), /Alpha is working on a jump\s+Join in/);
    const in2 = await q.evaluate(() => { document.getElementById('againGo').click(); const b = window.__dirtline.bike; return { x: b.p.x, z: b.p.z, v: b.speed, yaw: b.yaw }; }); assert.ok(Math.hypot(in2.x - from.x, in2.z - from.z) < 1 && Math.abs(in2.v - 6) < 0.1 && Math.abs(Math.abs(in2.yaw) - Math.PI) < 0.02, JSON.stringify([from, in2])); console.log('a friend dropped in on a jump');
    await q.close(); await p.bringToFront();
  }

  // ---- its link, opened by somebody else ----
  const url = await p.evaluate((q) => { const d = window.__dirtline; return d.trailLink(d.ride.listed.find((o) => o.id === q)); }, id); assert.ok(url.startsWith(origin) && url.length < 1200, url);
  if (view !== 'landscape') { const C = await boot(browser, origin, view, url.slice(origin.length + 1), errors, { renderEvery }); await riding(C.page, id); assert.deepEqual(await builtOf(C.page, id), mine, 'the link brings the same trail'); assert.equal(await C.page.evaluate(() => window.__dirtline.sketches.all.length), 1, 'and it is theirs to keep'); await C.ctx.close(); console.log(`${view}: the link opens the same trail`); }

  // ---- on the map again: its card, and off the mountain ----
  await p.bringToFront(); await p.evaluate(() => document.getElementById('mini').click()); const mid2 = await p.evaluate((q) => { const d = window.__dirtline, m = d.tmap, r = d.ride.listed.find((o) => o.id === q), n = r.pts[Math.floor(r.pts.length * 0.4)]; m.scale = 1; m.cx = n.x; m.cz = n.z + 40; m.draw(); const s = m.toScreen(n.x, n.z); return s; }, id);
  if (touch) await p.touchscreen.tap(...mid2); else await p.mouse.click(...mid2); await p.waitForFunction(() => !document.getElementById('tmPick').classList.contains('hide')); for (const s of ['#tmPick', '#tmShare', '#tmKeep', '#tmRide']) await placed(s); await placed('#tmDraw'); await shot('card');
  assert.equal(await p.locator('#tmKeep').innerText(), 'Delete'); await press('#tmKeep'); assert.equal(await p.locator('#tmKeep').innerText(), 'Really delete?'); assert.ok(await builtOf(p, id), 'not at the first touch'); await press('#tmKeep');
  await p.waitForFunction((q) => { const d = window.__dirtline; return !d.ride.hold && !d.ride.listed.some((o) => o.id === q) && !d.world.featureList.some((f) => f.trail === q); }, id, { timeout: 30000 }); assert.equal(await p.evaluate((k) => window.__dirtline.sketches.has(k), id), false); assert.ok(await p.evaluate(() => window.__dirtline.ride.listed.length > 20), 'the others stay');
  await A.ctx.close(); console.log(`${view}: drawn, built, shared and taken away`);
}
try { for (const v of views) await run(v); assert.deepEqual(errors, []); } catch (e) { console.error(e); if (errors.length) console.error(errors.join('\n')); process.exitCode = 1; } finally { await browser.close(); srv.close(); }
