// Two riders, two tabs, the real game (headless Chromium, offline, Whistler on the synthetic
// mountainside; riding together over BroadcastChannel, the same messages Supabase carries online).
// Checks that:
// - each tab sees the other rider join, in the same public room, also listening to the next cell over;
// - while rider A rolls down the hill, tab B draws A's bike every frame, moving at A's real speed
//   (no freezes, no lurches), close behind where A really is, with wheels on B's ground;
// - when A teleports ("Ride to" / a new trail) B's copy jumps there instead of sliding across;
// - quick chat (key 1) from A shows over A's head on B;
// - B can watch A from the Riders panel (camera follows A) and gets back by touching the controls;
// - when A switches apps, B keeps A parked and tagged away; when A is back the tag clears;
// - after the group run B can race A's line (A's ghost came with A's finish time);
// - a group run A calls shows on B's banner; when both ride it, each sees the live order and time gap;
// - the day's card (src/crewday.js) opens from the Riders panel with both of them, their lines and A's own numbers on it;
// - in a private crew both ride under one sky (src/crewsky.js): A's rain is B's rain, B's own choice is back when B wants it;
// - there both see who is fastest on a trail (src/crewbest.js), and B rides against A's own line, sent when B asks for it;
// - when A leaves, B stops drawing them.
// Run: npm run test:browser
import { GONE_MS } from '../../src/net/transport.js';
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
// renderEvery: draw 1 frame in N (the riders' frames still run every rAF): hosted CI's software GL takes seconds a
// frame. B's copy of A moves every frame whether or not it is drawn, so the riding check samples every frame.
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
  // the Whistler pin is 55 m from the 50.1° N cell line: both also listen to the cell on the other side of it, and
  // still count each other once
  const ears = await Promise.all([A, B].map((P) => P.page.evaluate(() => [...window.__dirtline.together.crew.ears.keys()])));
  const over = { 'pub-501_-1230': 'pub-500_-1230', 'pub-500_-1230': 'pub-501_-1230' }[rooms[0]]; assert.deepEqual(ears, [[over], [over]]);
  for (const P of [A, B]) assert.equal(await P.page.evaluate(() => window.__dirtline.together.crew.peers.size), 1);
  console.log('both riders in', rooms[0], 'listening to', ears[0][0]);
  // the two tabs link peer to peer (real WebRTC between the tabs; the room is only the signalling path)
  // once each knows where the other is; the Riders list says so
  const linkOf = (P) => P.page.evaluate(() => { const c = window.__dirtline.together.crew, id = [...c.peers.keys()][0]; return id ? c.link(id) : null; });
  await A.page.waitForFunction(() => { const c = window.__dirtline.together.crew, id = [...c.peers.keys()][0]; return id && c.link(id).route === 'direct'; }, null, { timeout: 30000 });
  await B.page.waitForFunction(() => { const c = window.__dirtline.together.crew, id = [...c.peers.keys()][0]; return id && c.link(id).route === 'direct'; }, null, { timeout: 10000 });
  console.log('direct link:', JSON.stringify(await linkOf(A)), JSON.stringify(await linkOf(B)));

  // both started on the same spot in the same jersey: one rolls aside, each sees the other in another colour (body, list and
  // map alike), and the list of riders comes before the chat buttons
  for (let k = 0, apart = false; !apart; k++) {
    assert.ok(k < 8, 'the two riders still stand on one spot'); const P = k % 2 ? A : B; await P.page.bringToFront(); await P.page.waitForTimeout(1200);
    apart = await P.page.evaluate(() => { const t = window.__dirtline.together, b = window.__dirtline.bike.p, r = t.local[0]; return !!r && !t.roll && Math.hypot(r.x - b.x, r.z - b.z) > 0.9; });
  }
  for (const P of [A, B]) {
    await P.page.bringToFront(); await P.page.waitForTimeout(400); await P.page.evaluate(() => document.getElementById('bCrew').click()); await P.page.waitForSelector('#crewList .crow'); // (the clock covers the button in a window this small)
    const k = await P.page.evaluate(() => { const d = window.__dirtline, t = d.together, top = (s) => document.querySelector(s).getBoundingClientRect().top; return { mine: d.settings.jersey, theirs: t.local[0].jersey, sent: [...t.crew.peers.values()][0].jersey, look: [...t.models.values()][0].userData.look, colour: t.h.colors.jersey[t.local[0].jersey], dot: t.dots()[0].color, list: top('#crewList'), chat: top('#crew .reacts') }; });
    assert.equal(k.mine, k.sent, 'the same jersey to begin with'); assert.notEqual(k.theirs, k.mine); assert.equal(k.look.split('|')[1], k.theirs); assert.equal(k.dot, k.colour); assert.ok(k.list < k.chat, 'riders above the chat');
    await P.page.evaluate(() => document.querySelector('#crew [data-close]').click());
  }
  console.log('side by side, told apart');

  // A marks the ground 40 m off: B hears who did, sees a shaft of light standing on B's own ground there and the name over it, and it is on B's map
  { const want = await A.page.evaluate(() => { const d = window.__dirtline, b = d.bike.p, at = { x: b.x + 28, z: b.z - 28 }; if (!d.together.pointOut(at)) throw new Error('not marked'); return at; });
    await B.page.bringToFront(); await B.page.waitForFunction(() => window.__dirtline.together.marks.length === 1, null, { timeout: 8000 }); await B.page.waitForTimeout(500);
    const got = await B.page.evaluate(() => { const d = window.__dirtline, t = d.together, m = t.marks[0], s = [...t.shafts.values()][0], p = s.mesh.position; return { x: p.x, z: p.z, off: Math.abs(p.y - d.world.height(p.x, p.z)), name: s.tag.textContent, dots: t.dots().filter((q) => q.mark).map((q) => q.name), arrow: t.arrows.has(`spot:${m.id}`), tag: s.tag.style.display !== 'none', drawn: s.mesh.parent === t.h.scene }; });
    assert.ok(Math.hypot(got.x - want.x, got.z - want.z) < 0.5 && got.off < 0.05 && got.drawn, JSON.stringify([want, got])); assert.match(got.name, /^◆ Alpha/); assert.deepEqual(got.dots, ["Alpha's mark"]); assert.ok(got.arrow !== got.tag, 'over the spot, or an arrow to it');
    await B.page.evaluate(() => window.__dirtline.together.spots.clear()); await A.page.evaluate(() => window.__dirtline.together.spots.clear()); console.log('a spot marked for the other one'); }
  // how far one of them flew off a jump: the other one sees a flag there, in their colour, on their own copy of that jump (src/farflag.js)
  { const want = await A.page.evaluate(() => { const d = window.__dirtline, b = d.bike.p, f = d.world.featureList.filter((q) => q.kind === 'table').sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0], g = d.ride.frame.toGeo(f.x, f.z); if (!d.together.crew.far('duo', { ...g, s: 1, d: 8.3 })) throw new Error('not sent'); return { trail: f.trail, len: f.len, name: d.together.crew.me.name }; });
    const got = await (await B.page.waitForFunction(() => { const d = window.__dirtline, q = d.farBook.flags(d.ride.frame, d.world.features).find((x) => !x.mine); return q && { trail: q.f.trail, len: q.f.len, d: q.d, name: q.name }; }, null, { timeout: 20000 })).jsonValue();
    assert.deepEqual([got.trail, got.d, got.name], [want.trail, 8.3, want.name]); assert.ok(Math.abs(got.len - want.len) < 0.01); console.log(`a flag at ${got.d} m for the other one`); }

  // A rides a steady 10 m/s curve (the bike driven directly, physics held, so the truth is exact and
  // software GL's slow frames don't matter); log A's true position and B's drawing of A, per frame
  await A.page.bringToFront();
  await A.page.evaluate(() => { window.__dirtline.renderEvery = 30; });   // nobody checks A's picture
  const logA = A.page.evaluate(() => new Promise((ok) => {
    const d = window.__dirtline, out = [], t0 = performance.now(), b = d.bike, x0 = b.p.x, z0 = b.p.z;
    d.ride.hold = true;
    // A's true position is a function of the clock, read wherever the game reads it (so the states A sends
    // are exactly where A was at the moment they're stamped, whatever order this page's frames run in)
    const at = (now) => { const a = (10 * (now - t0) / 1000) / 120; return { x: x0 + 120 * Math.sin(a), z: z0 - 120 * (1 - Math.cos(a)), yaw: -a }; };
    Object.defineProperty(b.p, 'x', { get: () => at(performance.now()).x, set() {}, configurable: true });
    Object.defineProperty(b.p, 'z', { get: () => at(performance.now()).z, set() {}, configurable: true });
    Object.defineProperty(b.p, 'y', { get: () => { const q = at(performance.now()); return d.world.height(q.x, q.z); }, set() {}, configurable: true });
    Object.defineProperty(b, 'yaw', { get: () => at(performance.now()).yaw, set() {}, configurable: true });
    const f = () => {
      const now = performance.now(), q = at(now);
      b.speed = 10; b.grounded = true; b.steer = 0.3; b.susp = 0.05;
      out.push({ t: performance.timeOrigin + now, x: q.x, z: q.z, v: 10 });
      if (now - t0 < 9000) requestAnimationFrame(f);
      else {
        const e = at(now);
        for (const k of ['x', 'y', 'z']) Object.defineProperty(b.p, k, { value: k === 'y' ? d.world.height(e.x, e.z) : e[k], writable: true, configurable: true, enumerable: true });
        Object.defineProperty(b, 'yaw', { value: e.yaw, writable: true, configurable: true, enumerable: true });
        ok(out);
      }
    };
    requestAnimationFrame(f);
  }));
  const logB = B.page.evaluate(() => new Promise((ok) => {
    const d = window.__dirtline, out = [], t0 = performance.now();
    // stamped with the time the game's own frame used (frameNow), not the time this callback runs: after a slow
    // drawn frame that gap would fake a lurch or a freeze; one sample per game frame
    let seen = -1;
    const f = () => {
      const m = [...d.together.models.values()][0], t = d.frameNow;
      if (m && m.visible && t !== seen) { seen = t; out.push({ t: performance.timeOrigin + t, x: m.position.x, y: m.position.y, z: m.position.z, g: d.world.height(m.position.x, m.position.z) }); }
      if (performance.now() - t0 < 9000) requestAnimationFrame(f); else ok(out);
    };
    requestAnimationFrame(f);
  }));
  const [ta, tb] = await Promise.all([logA, logB]);
  await A.page.evaluate(() => { window.__dirtline.renderEvery = 8; });
  // A's start and B's start are the same pin, so both games share one local frame: compare directly
  const moving = ta.filter((p) => p.v > 3);
  assert.ok(moving.length > 15, `A got moving (${moving.length} frames over 3 m/s)`);
  const vA = moving.reduce((s, p) => s + p.v, 0) / moving.length;
  // from 1.2 s after A set off until A's ride ends (after that B rightly shows A standing still)
  const win = tb.filter((p) => p.t > moving[0].t + 1200 && p.t < ta[ta.length - 1].t);
  assert.ok(win.length > 15, `B drew A for ${win.length} frames`);
  // drawn speed per frame vs A's average speed: no frame frozen, none lurching
  let frozen = 0, lurch = 0;
  for (let i = 1; i < win.length; i++) {
    const dt = (win[i].t - win[i - 1].t) / 1000, v = Math.hypot(win[i].x - win[i - 1].x, win[i].z - win[i - 1].z) / dt;
    if (v < 0.2 * vA) frozen++; if (v > 3 * vA + 5) lurch++;
  }
  console.log(`A ${vA.toFixed(1)} m/s; B drew ${win.length} frames, ${frozen} frozen, ${lurch} lurching`);
  // at the 30-50 fps a fast machine samples here, about 1 frame in 100 still catches a hitch in the local
  // BroadcastChannel's timing; at hosted CI's few fps none do (that was the old "≤1 frozen, 0 lurching")
  const slack = Math.floor(win.length / 100);
  assert.ok(frozen <= 1 + slack, `${frozen} frozen frames of ${win.length}`);
  assert.ok(lurch <= slack, `${lurch} lurching frames of ${win.length}`);
  // close behind where A really was: within half a second of riding of A's track
  const lagM = win.map((p) => { const a = ta.reduce((b, q) => (Math.abs(q.t - p.t) < Math.abs(b.t - p.t) ? q : b)); return Math.hypot(a.x - p.x, a.z - p.z); });
  const meanLag = lagM.reduce((s, d) => s + d, 0) / lagM.length;
  // A can only send once per frame it draws, so the budget is three of A's frames plus 350 ms of slack
  // (on a real PC at 60 fps: about 0.4 s; software GL here runs a few fps). And B reads what came in between its own frames, so
  // messages are late by as much as its long ones take (the drawn ones, one in eight): 40 ms on a fast machine, most of a second on a slow runner
  const gapsB = win.slice(1).map((p, i) => (p.t - win[i].t) / 1000).sort((a, b) => a - b), longB = gapsB[Math.floor(gapsB.length * 0.95)];
  const frameA = (ta[ta.length - 1].t - ta[0].t) / (ta.length - 1) / 1000, budget = vA * (3 * Math.max(frameA, 1 / 6) + 0.35 + longB);
  console.log(`A at ${(1 / frameA).toFixed(1)} fps; B draws A on average ${meanLag.toFixed(1)} m behind (budget ${budget.toFixed(1)} m, B's long frames ${(longB * 1000).toFixed(0)} ms)`);
  assert.ok(meanLag < budget, `drawn ${meanLag.toFixed(1)} m behind`);
  // the full pose came across: B draws A steering into the curve, suspension loaded
  const pose = await B.page.evaluate(() => { const r = window.__dirtline.together.local[0]; return r && { steer: r.s.steer, susp: r.s.susp }; });
  assert.ok(pose && Math.abs(pose.steer - 0.3) < 0.02 && Math.abs(pose.susp - 0.05) < 0.02, `B's pose of A: ${JSON.stringify(pose)}`);
  // grounded rider sits on B's ground
  const off = win.map((p) => Math.abs(p.y - p.g)).filter(Number.isFinite);
  assert.ok(Math.max(...off) < 0.6, `wheels off B's ground by up to ${Math.max(...off).toFixed(2)} m`);

  // quick chat: A presses 1; B sees "Follow me" over A's head, or on A's arrow when A is out of view
  await A.page.bringToFront(); await A.page.keyboard.press('Digit1');
  await B.page.waitForFunction(() => { const i = document.querySelector('.rtag i.say'), a = document.querySelector('.find.say b'); return (i && i.textContent === 'Follow me') || (a && a.textContent === 'Alpha: Follow me'); }, null, { timeout: 10000 });
  assert.match(await B.page.evaluate(() => { window.__dirtline.together.renderFeed(); return document.getElementById('crewFeed').textContent; }), /Follow me/);
  console.log('quick chat reached B');
  // A lands a backflip with a whip: B reads it over A's head (or on A's arrow), with its points, and finds A on the board
  const told = await A.page.evaluate(() => window.__dirtline.together.landed({ flips: 1, flipDir: -1, spins: 0, whip: true, scrub: false, airtime: 1.2, quality: 'clean' })); assert.equal(told.points, 840);
  await B.page.waitForFunction(() => { const t = window.__dirtline.together, id = [...t.crew.peers.keys()][0], s = t.said.get(id); return s && s.text === 'Backflip + Whip +840'; }, null, { timeout: 10000 });
  assert.deepEqual(await B.page.evaluate(() => window.__dirtline.together.crew.trickBoard().map((r) => [r.you, r.total, r.best.words])), [[false, 840, 'Backflip + Whip']]);
  console.log('a trick reached B, with its points');
  // and B sees one happen: A (whose own ride is held still here) stretched out behind the bike on B's screen, and back on it afterwards
  const sup = (v) => A.page.evaluate((v) => { window.__dirtline.bike.sty.sup = v; }, v); await sup(1);
  const supOnB = (f) => B.page.waitForFunction(f, null, { timeout: 15000, polling: 'raf' }); await supOnB(() => [...window.__dirtline.together.models.values()].some((m) => m.userData.spin.style.y.sup > 0.6)); await sup(0); await supOnB(() => [...window.__dirtline.together.models.values()].every((m) => m.userData.spin.style.y.sup < 0.05));
  console.log('B saw a superman');
  // a game of B-I-K-E: A calls it from the panel, B taps Join, A lands a trick, B matches it; then A's next one gets B a letter
  const bikeOf = (P, f) => P.page.waitForFunction(f, null, { timeout: 40000, polling: 200 }), land = (P, o) => P.page.evaluate((o) => { window.__dirtline.together.landed({ flips: 0, flipDir: 0, spins: 0, whip: false, scrub: false, airtime: 1.2, quality: 'clean', ...o }); }, o);
  await A.page.waitForFunction(() => { const c = window.__dirtline.together.crew; return [...c.peers.values()].some((p) => c.together(p)); }, null, { timeout: 10000 });
  await A.page.evaluate(() => { document.getElementById('bCrew').click(); }); await A.page.waitForSelector('#crewList .crow'); await A.page.evaluate(() => document.getElementById('crewBike').click());
  await bikeOf(B, () => !document.getElementById('bkJoin').classList.contains('hide') && !document.getElementById('bikeBox').classList.contains('hide')); await B.page.evaluate(() => document.getElementById('bkJoin').click());
  await bikeOf(A, () => document.getElementById('bkText').textContent === '2 riders are in'); await A.page.evaluate(() => { const c = window.__dirtline.together.crew; c.bike.game.ends = c.clock(); });   // (no need to sit the lobby out)
  await bikeOf(A, () => document.getElementById('bkText').textContent === 'Your turn: land any trick'); await A.page.waitForTimeout(1700); await land(A, { flips: 1, flipDir: -1 });
  await bikeOf(B, () => document.getElementById('bkText').textContent === 'Match it: Backflip'); await B.page.waitForTimeout(1700); await land(B, { flips: 1, flipDir: -1, whip: true });
  await bikeOf(B, () => document.getElementById('bkText').textContent === 'Your turn: land any trick'); await B.page.waitForTimeout(1700); await land(B, { whip: true });
  await bikeOf(A, () => document.getElementById('bkText').textContent === 'Match it: Whip'); await A.page.evaluate(() => { const c = window.__dirtline.together.crew; c.bike.game.ends = c.clock(); });
  await bikeOf(B, () => window.__dirtline.together.crew.bike.s.p.some((r) => r[1] === 1)); assert.deepEqual(await Promise.all([A, B].map((P) => P.page.evaluate(() => [...document.querySelectorAll('#bkRiders span')].map((e) => [e.querySelector('b').textContent, e.querySelectorAll('i.on').length])))), [[['You', 1], ['Bravo', 0]], [['You', 0], ['Alpha', 1]]]);
  await A.page.evaluate(() => document.getElementById('bkQuit').click()); await bikeOf(B, () => document.getElementById('bkText').textContent === 'Game over'); assert.ok(await A.page.evaluate(() => document.getElementById('bikeBox').classList.contains('hide')));
  console.log('a game of B-I-K-E: called, joined, matched, a letter');
  // a trick jam after it: called from the panel, joined with a tap, both read the same points, and it goes into the winner's numbers
  await B.page.evaluate(() => document.getElementById('bkQuit').click()); await B.page.waitForTimeout(1700); await A.page.evaluate(() => { const d = window.__dirtline; if (!d.together.h.isOpen('crew')) document.getElementById('bCrew').click(); document.getElementById('crewJam').click(); });
  await bikeOf(B, () => /calls a trick jam/.test(document.getElementById('bkText').textContent) && !document.getElementById('bkJoin').classList.contains('hide')); await B.page.evaluate(() => document.getElementById('bkJoin').click());
  await bikeOf(A, () => document.getElementById('bkText').textContent === 'Trick jam: 2 riders are in'); const ends = () => A.page.evaluate(() => { const c = window.__dirtline.together.crew, g = c.bike.game; g.ends = c.clock() - 3000; }); await ends();
  await bikeOf(B, () => document.getElementById('bkText').textContent === 'Go! Your best 3 tricks count'); await land(A, { flips: 1, flipDir: -1 }); await bikeOf(B, () => / behind Alpha$/.test(document.getElementById('bkText').textContent)); await land(B, { flips: 2, flipDir: -1, bars: 1 });
  await bikeOf(A, () => / behind Bravo$/.test(document.getElementById('bkText').textContent)); const scores = (P) => P.page.evaluate(() => [...document.querySelectorAll('#bkRiders strong')].map((e) => e.textContent)); assert.deepEqual(await scores(A), await scores(B)); await ends();
  await bikeOf(B, () => /^You win with /.test(document.getElementById('bkText').textContent)); await bikeOf(A, () => /^Bravo wins with /.test(document.getElementById('bkText').textContent)); assert.deepEqual(await Promise.all([A, B].map((P) => P.page.evaluate(() => window.__dirtline.progress.stats.jamWins))), [0, 1]); await A.page.evaluate(() => document.getElementById('bkQuit').click()); await B.page.evaluate(() => document.getElementById('bkQuit').click());
  console.log('a trick jam: called, joined, scored, won');
  // Foxtail: called from the panel, joined with a tap; the tail shows on the fox on both screens, whoever rides up gets it, a fall loses it
  await A.page.evaluate(() => { const d = window.__dirtline; if (!d.together.h.isOpen('crew')) document.getElementById('bCrew').click(); document.getElementById('crewFox').click(); });
  await bikeOf(B, () => /calls a game of Foxtail$/.test(document.getElementById('bkText').textContent) && !document.getElementById('bkJoin').classList.contains('hide')); await B.page.evaluate(() => document.getElementById('bkJoin').click());
  await bikeOf(A, () => document.getElementById('bkText').textContent === 'Foxtail: 2 riders are in');
  const den = await A.page.evaluate(() => { const d = window.__dirtline, g = d.together.h.getRide().frame.toGeo(d.bike.p.x, d.bike.p.z); return [g.lat, g.lon]; }), beside = (m, hop) => B.page.evaluate(({ den, m, hop }) => { const d = window.__dirtline, w = d.together.h.getRide().frame.toLocal(...den); if (hop) d.together.h.teleport(w.x + m, w.z, 0); else { d.bike.p.x = w.x + m; d.bike.p.z = w.z; } }, { den, m, hop });
  const home = await B.page.evaluate(() => { const b = window.__dirtline.bike; return [b.p.x, b.p.z, b.yaw]; });
  await beside(9, true); await A.page.evaluate(() => { const c = window.__dirtline.together.crew, g = c.bike.game; g.ends = c.clock(); c.tickBike(); g.give(c.me.id, c.clock(), 0); });
  await bikeOf(A, () => document.getElementById('bkText').textContent === 'Keep the tail!'); await bikeOf(B, () => /^Catch Alpha!$/.test(document.getElementById('bkText').textContent));
  const tail = (P) => P.page.evaluate(async () => { const d = window.__dirtline, T = d.together; for (let i = 0; i < 4; i++) await new Promise((ok) => requestAnimationFrame(ok)); const m = T.brush.mesh, fox = T.foxId(), me = fox === T.crew.me.id, wears = me ? T.h.rider() : T.models.get(fox); return { on: m.visible, me, d: Math.hypot(m.position.x - wears.position.x, m.position.z - wears.position.z), up: m.position.y - wears.position.y, tag: [...document.querySelectorAll('.rtag.fox, .find.fox')].filter((e) => e.style.display !== 'none').length }; });
  for (const [P, me] of [[A, true], [B, false]]) { const t = await tail(P); assert.ok(t.on && t.me === me && t.d < 1.2 && t.up > 0.4 && t.up < 1.5, JSON.stringify(t)); assert.equal(t.tag, me ? 0 : 1, 'the fox is marked'); }
  await B.page.waitForTimeout(5500); await beside(2.5); await bikeOf(B, () => window.__dirtline.together.foxId() === window.__dirtline.together.crew.me.id); await bikeOf(A, () => /^Bravo has the tail and a head start$/.test(document.getElementById('bkText').textContent)); assert.equal((await tail(A)).me, false); assert.equal((await tail(B)).me, true);
  await B.page.evaluate(() => { window.__dirtline.bike.crashed = 1.5; }); await bikeOf(A, () => window.__dirtline.together.foxId() === window.__dirtline.together.crew.me.id); await bikeOf(A, () => window.__dirtline.together.crew.bike.game.p.get(window.__dirtline.together.crew.me.id) > 1500);
  await A.page.evaluate(() => { const c = window.__dirtline.together.crew; c.bike.game.p.set(c.me.id, 61000); c.bike.game.ends = c.clock(); }); await bikeOf(A, () => /^You win with 6[1-3] seconds!$/.test(document.getElementById('bkText').textContent)); await bikeOf(B, () => /^Alpha wins with 6[1-3] seconds$/.test(document.getElementById('bkText').textContent));
  for (const P of [A, B]) await bikeOf(P, () => !window.__dirtline.together.brush.mesh.visible);   // (from the next picture on nobody wears it)
  assert.deepEqual(await Promise.all([A, B].map((P) => P.page.evaluate(() => { const s = window.__dirtline.progress.stats; return [s.foxWins, s.foxBest >= 61]; }))), [[1, true], [0, false]]); for (const P of [A, B]) await P.page.evaluate(() => document.getElementById('bkQuit').click());
  await B.page.evaluate((home) => window.__dirtline.together.h.teleport(...home), home); await bikeOf(B, () => !window.__dirtline.bike.crashed); await B.page.waitForTimeout(800);   // (back to where the next checks expect them, on their wheels)
  console.log('Foxtail: called, joined, caught, lost in a fall, won');

  // B watches A from the Riders panel: the camera goes to A; touching the controls brings it back
  await B.page.bringToFront();
  await B.page.evaluate(() => { const d = window.__dirtline; d.together.h.togglePanel('crew'); d.together.renderPanel(); });
  await B.page.click('#crewList [data-watch]');
  const cam = (P) => P.page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const d = window.__dirtline, c = d.camera.position, m = [...d.together.models.values()][0], b = d.bike.p;
    ok({ toA: m ? Math.hypot(c.x - m.position.x, c.z - m.position.z) : null, toMe: Math.hypot(c.x - b.x, c.z - b.z), bar: !document.getElementById('watchBar').classList.contains('hide'), text: document.getElementById('wbText').textContent, probe: window.__probe('#wbRide') });
  }))));
  await B.page.waitForTimeout(800);
  const w1 = await cam(B);
  console.log('watching:', JSON.stringify(w1));
  assert.ok(w1.bar && /Watching Alpha/.test(w1.text), 'watch bar names A');
  assert.ok(w1.toA < 15, `camera ${w1.toA.toFixed(1)} m from A`);
  assert.deepEqual(w1.probe, [], 'Back to riding is on screen and uncovered');
  await B.page.keyboard.down('KeyW'); await B.page.waitForTimeout(400); await B.page.keyboard.up('KeyW');
  await B.page.waitForTimeout(800);
  const w2 = await cam(B);
  assert.ok(!w2.bar && w2.toMe < 15, `back on B's own bike (camera ${w2.toMe.toFixed(1)} m away)`);
  await A.page.bringToFront();

  // out of view: beside B and then behind, A gets an arrow with the way and distance; words show on it; ahead it goes again
  const spot = async (f, s) => {
    const p = await B.page.evaluate(([f, s]) => { const d = window.__dirtline, b = d.bike, c = d.camera.position, x = b.p.x - c.x, z = b.p.z - c.z, n = Math.hypot(x, z); return { x: b.p.x + x / n * f - z / n * s, z: b.p.z + z / n * f + x / n * s }; }, [f, s]);
    await A.page.evaluate((p) => { const d = window.__dirtline; d.ride.hold = true; d.bike.p.x = p.x; d.bike.p.z = p.z; d.bike.p.y = d.world.height(p.x, p.z); }, p);
  };
  const arrow = (P) => P.page.evaluate(() => { const a = document.querySelector('.find'); if (!a) return null; const r = a.getBoundingClientRect(), z = document.getElementById('findZone').getBoundingClientRect(); return { n: document.querySelectorAll('.find').length, text: a.querySelector('b').textContent, far: a.querySelector('small').textContent, turn: Number(/rotate\((-?[\d.e-]+)rad/.exec(a.querySelector('svg').style.transform)[1]), x: (r.left + r.width / 2 - z.left) / z.width, y: (r.top + r.height / 2 - z.top) / z.height, tag: document.querySelector('.rtag').style.display }; });
  await B.page.evaluate(() => { window.__dirtline.ride.hold = true; });
  for (const [name, f, s, way] of [['right', 6, 80, Math.PI / 2], ['left', 6, -80, -Math.PI / 2], ['behind', -90, 0, Math.PI]]) {
    await spot(f, s);
    await B.page.waitForFunction((way) => { const s = document.querySelector('.find svg'); if (!s) return false; const t = Number(/rotate\((-?[\d.e-]+)rad/.exec(s.style.transform)[1]); return Math.abs(Math.atan2(Math.sin(t - way), Math.cos(t - way))) < 0.25; }, way, { timeout: 15000 }).catch(async (e) => {
      console.log(`${name}: no such arrow`, JSON.stringify(await arrow(B)), JSON.stringify(await Promise.all([A, B].map((P) => P.page.evaluate(() => { const d = window.__dirtline, c = d.camera.position; return { bike: [d.bike.p.x, d.bike.p.z, d.bike.yaw, d.bike.crashed], cam: [c.x, c.z], sees: d.together.local.map((r) => [r.x, r.z, r.s.away, r.s.lift]) }; }))))); throw e; });
    await B.page.waitForFunction(() => /^2\d\d ft$|^3\d\d ft$/.test(document.querySelector('.find small').textContent), null, { timeout: 5000 });
    await B.page.waitForFunction(() => !document.querySelector('.find.say'), null, { timeout: 5000 });   // (the last words have gone)
    const a = await arrow(B); console.log(`friend ${name}:`, JSON.stringify(a));
    assert.equal(a.n, 1); assert.equal(a.text, 'Alpha'); assert.equal(a.tag, 'none', 'arrow or name tag, never both');
    if (name === 'right') assert.ok(a.x > 0.7 && a.x < 1); else if (name === 'left') assert.ok(a.x < 0.3 && a.x > 0); else assert.ok(a.y > 0.97 && Math.abs(a.x - 0.5) < 0.2);
  }
  await A.page.waitForTimeout(1600); await A.page.evaluate(() => window.__dirtline.together.say(1));
  await B.page.waitForFunction(() => { const a = document.querySelector('.find.say b'); return a && a.textContent === 'Alpha: Wait up'; }, null, { timeout: 5000 });
  await spot(40, 0); await B.page.waitForFunction(() => !document.querySelector('.find') && document.querySelector('.rtag').style.display !== 'none', null, { timeout: 15000 });
  await B.page.waitForFunction(() => /^Alpha1\d\d ft$/.test(document.querySelector('.rtag b').textContent), null, { timeout: 5000 });
  for (const P of [A, B]) await P.page.evaluate(() => { window.__dirtline.ride.hold = false; });
  console.log('arrows: right, left, behind; words on them; a name tag once ahead');

  // B hears A's bike beside them, on A's side, and only while A is near
  const heard = await B.page.evaluate(() => { const T = window.__dirtline.together, was = T.h.hear, out = []; window.__heard = out; T.h.hear = (l) => { out.push(l.map((r) => ({ ...r }))); was(l); }; return true; });
  assert.ok(heard); await B.page.evaluate(() => { window.__dirtline.ride.hold = true; });
  await spot(2, 6); await B.page.waitForFunction(() => { const r = (window.__heard[window.__heard.length - 1] || [])[0]; return r && r.d < 12 && r.pan > 0.4; }, null, { timeout: 15000 });
  await spot(2, -6); await B.page.waitForFunction(() => { const r = (window.__heard[window.__heard.length - 1] || [])[0]; return r && r.d < 12 && r.pan < -0.4; }, null, { timeout: 15000 });
  for (const P of [A, B]) await P.page.evaluate(() => { window.__dirtline.ride.hold = false; });
  console.log('B hears A right, then left');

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
  // (A has rolled on by itself all the while, on a slow machine far from any trail's start: back to the nearest one)
  await A.page.evaluate(() => { const d = window.__dirtline, h = d.together.h, b = d.bike; if (h.currentRoute()) return; const p = d.ride.listed.filter((r) => r.kind === 'mtb').map((r) => r.pts[0]).sort((p, q) => Math.hypot(p.x - b.p.x, p.z - b.p.z) - Math.hypot(q.x - b.p.x, q.z - b.p.z))[0]; h.teleport(p.x, p.z, b.yaw); });
  await A.page.waitForFunction(() => !window.__dirtline.ride.hold, null, { timeout: 20000 });
  const called = await A.page.evaluate(() => { const d = window.__dirtline, r = d.together.h.currentRoute(); if (!r) return null; d.together.callGroup(); return r.name; });
  assert.ok(called, 'A is near a trail to call a group run on');
  await B.page.waitForFunction(() => !document.getElementById('groupBanner').classList.contains('hide'), null, { timeout: 10000 });
  const banner = await B.page.textContent('#gbText');
  assert.ok(banner.includes('Alpha') && banner.includes(called), banner);
  console.log('group run banner on B:', banner.trim());

  // B joins; the gate drops (the harness freezes Date, so move both clocks past it); A rides the trail at
  // 10 m/s and B at 7 m/s. Each sees the live order with A first, and the gap between them.
  await B.page.evaluate(() => window.__dirtline.together.joinGroup());
  const gateAt = await A.page.evaluate(() => window.__dirtline.together.crew.group.at);
  for (const P of [A, B]) await P.page.waitForFunction(() => { const r = window.__dirtline.ride; return r.run && r.run.state === 'ready' && r.gateAt > 0 && !r.hold; }, null, { timeout: 30000 });
  for (const P of [A, B]) await P.page.evaluate((at) => { Date.now = () => at + 200; }, gateAt);
  const ride = (P, v) => P.page.evaluate((v) => new Promise((ok) => {
    const d = window.__dirtline, b = d.bike, pts = d.ride.run.route.pts, cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const t0 = performance.now();
    const f = () => {
      const run = d.ride.run;
      if (run && (run.state === 'running' || run.state === 'gate')) {
        const s = Math.min(3 + v * run.t, cum[cum.length - 1] - 30);
        let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
        const k = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1), x = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, z = pts[i - 1].z + (pts[i].z - pts[i - 1].z) * k;
        b.p.x = x; b.p.z = z; b.p.y = d.world.height(x, z); b.v.x = b.v.y = b.v.z = 0; b.speed = v; b.grounded = true;
        b.yaw = Math.atan2(-(pts[i].x - pts[i - 1].x), -(pts[i].z - pts[i - 1].z));
      }
      if (performance.now() - t0 < 9000) requestAnimationFrame(f); else ok({ state: run && run.state, t: run && run.t, at: run && run.at });
    };
    requestAnimationFrame(f);
  }), v);
  const [endA, endB] = await Promise.all([ride(A, 10), ride(B, 7)]);
  console.log('runs:', JSON.stringify(endA), JSON.stringify(endB));
  assert.equal(endA.state, 'running'); assert.equal(endB.state, 'running');
  const board = (P) => P.page.evaluate(() => [...document.querySelectorAll('#runRace .rr')].map((r) => r.textContent));
  const [ba, bb] = await Promise.all([board(A), board(B)]);
  console.log('race on A:', ba, 'on B:', bb);
  // four riders race with them: the same on both phones, name for name and metre for metre, and friends and riders are placed together
  assert.match(ba[0], /^1You1\/6$/); assert.match(ba[1], /^2Bravo\+\d+\.\d s$/);
  assert.match(bb[0], /^1Alpha−\d+\.\d s$/); assert.match(bb[1], /^2You2\/6$/);
  const fieldOf = (P) => P.page.evaluate(() => { const f = window.__dirtline.field; return { on: f.on, riders: f.list.map(({ who, plan }) => [who.name, who.kit, who.time, [1, 5, 20, 60].map((t) => plan.when(t).s)]), rows: f.list.length, route: [f.route.pts.length, f.route.len, f.route.pts.slice(0, 4).map((p) => [p.x, p.z])], lie: (window.__dirtline.together.crew.group.field || {}).lie, P: f.list[0].plan.at.slice(0, 6).concat(f.list[0].plan.v.slice(0, 6)), wait: f.list.map((r) => r.plan.wait) }; });
  const [fa, fb] = await Promise.all([fieldOf(A), fieldOf(B)]);
  console.log('field on both:', fa.riders.map((r) => `${r[0]} ${r[2].toFixed(2)}`).join(', '));
  assert.ok(fa.on && fb.on); assert.equal(fa.riders.length, 4);
  if (JSON.stringify([fa.route, fa.lie, fa.wait]) !== JSON.stringify([fb.route, fb.lie, fb.wait])) console.log('the trail on A:', JSON.stringify([fa.route, fa.lie, fa.wait, fa.P]).slice(0, 900), '\non B:', JSON.stringify([fb.route, fb.lie, fb.wait, fb.P]).slice(0, 900));
  assert.deepEqual(fa.route[2], fb.route[2], 'both on the same trail, of all that have its name');
  fa.riders.forEach((r, i) => { const q = fb.riders[i]; assert.equal(r[0], q[0]); assert.deepEqual(r[1], q[1]); assert.ok(Math.abs(r[2] - q[2]) < 0.05, 'the same time'); r[3].forEach((x, k) => assert.ok(Math.abs(x - q[3][k]) < 0.5, `${r[0]} at the same place: ${x} vs ${q[3][k]}`)); });
  // 10 vs 7 m/s from the same gate: at B's position (7t) A was there at 0.7t, so A leads B by 0.3t seconds
  const gapB = Number(/−(\d+\.\d)/.exec(bb[0])[1]), want = 0.3 * endB.t;
  assert.ok(Math.abs(gapB - want) < 1.0, `B sees A ${gapB} s ahead, expected about ${want.toFixed(1)}`);
  const probe = await A.page.evaluate(() => window.__probe('#runRace'));
  assert.deepEqual(probe, [], 'race box on screen and uncovered');

  // the day's card: B opens it from the Riders panel; both are on it with the lines they rode, and A's numbers are the ones A counted
  { for (const P of [A, B]) await P.page.evaluate(() => { const D = window.__dirtline.together.crew.day; for (const r of D.riders.values()) r.along = Math.max(r.along, 90); }); await A.page.evaluate(() => window.__dirtline.together.crew.tellDay(true));
    const own = await A.page.evaluate(() => window.__dirtline.together.dayRows().find((r) => r.name === 'Alpha').sums); assert.ok(own.dist > 60 && own.top >= 95, JSON.stringify(own));
    await B.page.waitForFunction((d) => { const r = [...window.__dirtline.together.crew.day.riders.values()][0]; return r.sums && r.sums.dist >= d; }, own.dist, { timeout: 8000 }); await B.page.evaluate(() => { const d = window.__dirtline; if (d.openPanel !== 'crew') document.getElementById('bCrew').click(); document.getElementById('crewDay').click(); });
    await B.page.waitForFunction(() => { const i = document.getElementById('dayImg'); return window.__dirtline.openPanel === 'dayp' && i.complete && i.naturalWidth === 1080 && i.naturalHeight === 1350; }, null, { timeout: 30000 });
    const card = () => B.page.evaluate(async () => { const d = window.__dirtline, i = document.getElementById('dayImg'), rows = d.together.dayRows(), { lineTones } = await import('/src/daycard.js'), tones = lineTones(rows.map((r) => d.together.h.colors.jersey[r.jersey])), v = document.createElement('canvas'); v.width = 1080; v.height = 1350; const g = v.getContext('2d'); g.drawImage(i, 0, 0);
      const px = g.getImageData(0, 240, 1080, 640).data, seen = tones.map((t) => { const q = [1, 3, 5].map((k) => parseInt(t.slice(k, k + 2), 16)); let n = 0; for (let k = 0; k < px.length; k += 4) if (Math.abs(px[k] - q[0]) + Math.abs(px[k + 1] - q[1]) + Math.abs(px[k + 2] - q[2]) < 12) n++; return n; });
      return { alt: i.alt, theirs: rows.find((r) => r.name === 'Alpha').sums, seen, save: document.getElementById('daySave').href.slice(0, 5), probe: window.__probe('#dayp') }; }); const c = await card();
    console.log("the day's card:", c.alt, c.seen); assert.match(c.alt, /^Whistler, .*2 riders · \d+ min/); assert.ok(/Alpha/.test(c.alt) && /Bravo/.test(c.alt)); assert.equal(c.save, 'blob:'); assert.deepEqual(c.probe, []); for (const n of c.seen) assert.ok(n > 60, 'a line for each');
    // somebody who hardly moved, at the very spot where the other one stopped, still has a dot of their own (a slow machine's Bravo: main's run on Dec 26)
    await B.page.evaluate(async () => { const D = window.__dirtline.together.crew.day, o = [...D.riders.values()][0].line.p; D.line.p = [[...o[o.length - 1].slice(0, 2), 2]]; const i = document.getElementById('dayImg'), was = i.src; document.getElementById('crewDay').click(); const t = performance.now(); while ((i.src === was || !i.complete) && performance.now() - t < 20000) await new Promise((r) => setTimeout(r, 50)); await i.decode(); });
    const still = await card(); console.log('one point each side by side:', still.seen); for (const n of still.seen) assert.ok(n > 120, 'a dot for each');
    for (const k of ['down', 'top', 'fly', 'falls', 'pts']) assert.ok(c.theirs[k] >= own[k], k);
    await B.page.evaluate(() => document.querySelector('#dayp [data-close]').click()); assert.equal(await B.page.evaluate(() => window.__dirtline.openPanel), null); }

  // Both finish (A first): A's line comes with A's time, and B's result has a Race button for it. Racing it puts
  // B back at the gate with A's ghost as the rival, on A's line.
  const finish = (P) => P.page.evaluate(() => new Promise((ok) => {
    const d = window.__dirtline, b = d.bike, run = d.ride.run, pts = run.route.pts, cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    let s = Math.max(run.at, cum[cum.length - 1] - 30); const t0 = performance.now();
    const f = () => {
      if (run.state === 'done' || performance.now() - t0 > 8000) { ok({ state: run.state, t: run.t }); return; }
      s = Math.min(s + 3, cum[cum.length - 1]);
      let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
      const k = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
      b.p.x = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k; b.p.z = pts[i - 1].z + (pts[i].z - pts[i - 1].z) * k; b.p.y = d.world.height(b.p.x, b.p.z); b.speed = 8; b.grounded = true;
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  }));
  const finA = await finish(A);
  assert.equal(finA.state, 'done', 'A finished');
  // B is still riding (its run clock running) for a while after A crosses the line, so B is clearly slower:
  // finishing straight after A left the order to chance (once 0.01 s apart the other way)
  await B.page.waitForFunction((t) => { const r = window.__dirtline.ride.run; return !r || r.t > t + 1.5; }, finA.t, { timeout: 20000 });
  const finB = await finish(B);
  assert.ok(finB.t > finA.t + 1, `B (${finB.t.toFixed(2)} s) slower than A (${finA.t.toFixed(2)} s)`);
  assert.equal(finB.state, 'done', 'B finished');
  await B.page.waitForSelector('#resGroup [data-gr]', { timeout: 10000 });
  const rows = await B.page.evaluate(() => [...document.querySelectorAll('#resGroup li')].map((l) => l.textContent));
  console.log('group result on B:', rows);
  const placed = rows.map((r) => /^(\d+)(\D+?)\d+:\d/.exec(r)).map((m) => [+m[1], m[2].trim()]);   // friends, riders and you in one list, in order
  assert.deepEqual(placed.map((p) => p[0]), placed.map((_, i) => i + 1)); assert.equal(placed.length, 6);
  const placeOf = (n) => placed.findIndex((p) => p[1] === n); assert.ok(placeOf('Alpha') >= 0 && placeOf('Alpha') < placeOf('You')); assert.match(rows[placeOf('Alpha')], /Race$/); assert.equal(rows.filter((r) => /Race$/.test(r)).length, 1, 'only a friend has a line to race');
  const sentLine = await A.page.evaluate(() => { const d = window.__dirtline, g = d.ride.lastRun.ghost, f = d.ride.frame; return [0, Math.floor(g.length / 8) - 1].map((i) => f.toGeo(g[i * 8], g[i * 8 + 2])); });
  await B.page.click('#resGroup [data-gr]');
  await B.page.waitForFunction(() => { const r = window.__dirtline.ride.run; return r && r.rival && r.state === 'ready'; }, null, { timeout: 20000 });
  const rival = await B.page.evaluate((geo) => {
    const d = window.__dirtline, r = d.ride.run.rival, g = r.ghost, f = d.ride.frame, n = g.length / 4;
    const off = [0, n - 1].map((i, j) => { const w = f.toLocal(geo[j].lat, geo[j].lon); return Math.hypot(g[i * 4] - w.x, g[i * 4 + 2] - w.z); });
    return { name: r.name, time: r.time, off, wears: d.ghost.userData.code, hidden: document.getElementById('result').classList.contains('hide') };
  }, sentLine);
  console.log('B races A\'s ghost:', JSON.stringify(rival));
  // side by side, both put a hand up (G): each sees the other's arm go up, the hands meet, and both are told, once
  const here = await A.page.evaluate(() => { const b = window.__dirtline.bike; b.v.x = b.v.y = b.v.z = 0; return { x: b.p.x, z: b.p.z, yaw: b.yaw }; });
  for (const [P, side] of [[A, 0], [B, 1.5]]) await P.page.evaluate(({ x, z, yaw, side }) => { const d = window.__dirtline, X = x + Math.cos(yaw) * side, Z = z - Math.sin(yaw) * side; d.together.h.teleport(X, Z, yaw); const hold = () => { if (window.__stay === false) return; d.bike.p.x = X; d.bike.p.z = Z; d.bike.v.x = d.bike.v.z = 0; requestAnimationFrame(hold); }; window.__stay = true; hold(); }, { ...here, side });
  for (const P of [A, B]) await P.page.waitForFunction(() => { const r = window.__dirtline.together.local[0]; return r && r.d < 2.2 && r.s.speed < 0.5; }, null, { timeout: 15000 });
  const fives = (P) => P.page.evaluate(() => window.__dirtline.together.met.size); assert.deepEqual([await fives(A), await fives(B)], [0, 0], 'not without the hands');
  for (const P of [A, B]) await P.page.evaluate(() => { window.__hand = 0; const d = window.__dirtline, m = [...d.together.models.values()][0], see = () => { const p = m.userData.spin.sign.pose; if (p) window.__hand = Math.max(window.__hand, p.k); if (window.__stay !== false) requestAnimationFrame(see); }; see(); });
  for (const P of [A, B]) { await P.page.bringToFront(); await P.page.keyboard.press('KeyG'); }
  for (const P of [A, B]) await P.page.waitForFunction(() => window.__dirtline.together.met.size === 1 && document.querySelector('#pop h3').textContent === 'High five' && window.__hand > 0.9, null, { timeout: 15000 });
  if (process.env.SHOT) { await A.page.waitForTimeout(150); await A.page.screenshot({ path: process.env.SHOT }); }
  for (const P of [A, B]) await P.page.evaluate(() => { window.__stay = false; }); console.log('a high five, seen from both sides');
  assert.equal(rival.name, 'Alpha'); assert.ok(Math.abs(rival.time - finA.t) < 0.01, 'their group time');
  assert.ok(rival.off.every((m) => m < 0.5), `ghost on A's line (${rival.off.map((m) => m.toFixed(2))} m)`);
  assert.ok(rival.hidden, 'result card closed');
  assert.equal(rival.wears, await A.page.evaluate(() => { const s = window.__dirtline.settings; return [s.frame, s.jersey, s.helmet, s.rims, s.bike || 'trail', s.you || '000000'].join('.'); }), 'and it looks like A');

  // a private crew: whoever changes the light or the season changes it for both, and one can have one's own sky instead
  const sky = (P) => P.page.evaluate(() => { const d = window.__dirtline, c = d.together.crew.sky.now; return { crew: c && [c.l, c.s, c.v].join(' '), own: `${d.settings.light} ${d.settings.season}`, light: d.stage.light }; });
  const set = (P, k, v) => P.page.evaluate(([k, v]) => document.querySelector(`[data-set="${k}"] [data-v="${v}"]`).click(), [k, v]), had = await sky(B);
  await A.page.evaluate(() => document.getElementById('crewNew').click()); await A.page.waitForFunction(() => window.__dirtline.together.crew.crew, null, { timeout: 15000 });
  await B.page.evaluate((code) => window.__dirtline.together.joinCode(code), await A.page.evaluate(() => window.__dirtline.together.crew.crew));
  for (const P of [A, B]) await P.page.waitForFunction(() => window.__dirtline.together.crew.crew && window.__dirtline.together.crew.peers.size === 1 && window.__dirtline.together.crew.sky.now, null, { timeout: 20000 });
  await set(A, 'light', 'rain'); await B.page.waitForFunction(() => window.__dirtline.together.crew.sky.now.l === 'rain', null, { timeout: 10000 });
  await set(B, 'season', 'winter'); await A.page.waitForFunction(() => window.__dirtline.together.crew.sky.now.s === 'winter', null, { timeout: 10000 });
  const [sa, sb] = [await sky(A), await sky(B)]; console.log('one sky:', JSON.stringify([sa, sb])); assert.equal(sa.crew, sb.crew); assert.match(sb.crew, /^rain winter [34]$/); assert.equal(sb.own.split(' ')[0], had.own.split(' ')[0], "B's own light is kept");
  const lit = (P) => P.page.evaluate(() => document.querySelector('[data-set="light"] .on').dataset.v); assert.deepEqual([await lit(A), await lit(B), sa.light, sb.light], ['rain', 'rain', 'rain', 'rain']);
  await set(B, 'crewSky', '0'); assert.equal((await sky(B)).light, had.light); assert.equal((await sky(A)).light, 'rain', 'only for B'); await set(B, 'crewSky', '1'); assert.equal((await sky(B)).light, 'rain');
  // it is winter for both now: B stands 9 m ahead of A, A throws a snowball at them with the button, and both are told whom it met
  {
  for (const [P, on] of [[A, 0], [B, 9]]) await P.page.evaluate(({ x, z, yaw, on }) => { const d = window.__dirtline, X = x - Math.sin(yaw) * on, Z = z - Math.cos(yaw) * on; d.together.h.teleport(X, Z, yaw); window.__stay = true; const hold = () => { if (window.__stay === false) return; d.bike.p.x = X; d.bike.p.z = Z; d.bike.v.x = d.bike.v.z = 0; d.bike.crashed = 0; requestAnimationFrame(hold); }; hold(); }, { ...here, on });
  await A.page.waitForFunction(() => { const r = window.__dirtline.together.local[0]; return r && r.d > 7 && r.d < 11 && r.s.speed < 0.5 && !document.getElementById('ballBtn').classList.contains('hide'); }, null, { timeout: 25000 });
  await B.page.evaluate(() => { window.__balls = 0; const b = window.__dirtline.balls, add = b.add.bind(b); b.add = (x) => { window.__balls++; return add(x); };   /* (counted as it comes: in a tab at the back it can come and be gone between two pictures) */ window.__told = ''; new MutationObserver(() => { const t = document.getElementById('toast').textContent; if (/snowball/.test(t)) window.__told = t; }).observe(document.getElementById('toast'), { childList: true, characterData: true, subtree: true }); });
  let got = 0; for (let i = 0; i < 4 && !got; i++) { await A.page.bringToFront(); await A.page.evaluate(() => document.getElementById('ballBtn').click()); got = await A.page.waitForFunction(() => [...window.__dirtline.balls.tally.values()][0], null, { timeout: 6000 }).then((h) => h.jsonValue(), () => 0); }
  assert.ok(got >= 1, 'it hits'); await B.page.bringToFront(); await B.page.waitForFunction(() => window.__told && window.__balls >= 1, null, { timeout: 15000 }); console.log('a snowball:', await B.page.evaluate(() => window.__told)); assert.equal(await B.page.evaluate(() => window.__told), 'Alpha got you with a snowball');
  // ... and A calls a group photo: each game takes its own, of the two of them
  await A.page.bringToFront(); assert.equal(await A.page.evaluate(() => window.__dirtline.together.groupPhoto()), true);
  for (const [P, other] of [[A, 'Bravo'], [B, 'Alpha']]) {
    await P.page.bringToFront(); const line = await P.page.waitForFunction(() => { const r = window.__dirtline.replay; return r && r.photo && r.photo.url && r.photo.caption.line; }, null, { timeout: 30000 }).then((h) => h.jsonValue());
    assert.equal(line, `with ${other}`); await P.page.evaluate(() => document.getElementById('shotClose').click()); assert.equal(await P.page.evaluate(() => window.__dirtline.replay), null);
  }
  console.log('a group photo on both sides');
  // the goals of the day are the same three on both; when A's flights and miles reach one, both are told and it stays reached
  const goals = (P) => P.page.evaluate(() => { const t = window.__dirtline.together; t.renderGoals(); return [...document.querySelectorAll('#crewGoals .goal')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()); });
  const [ga, gb] = [await goals(A), await goals(B)]; console.log('goals:', ga.join(' | ')); assert.equal(ga.length, 3); assert.deepEqual(ga.map((s) => s.split(/ Done| [\d,.]+ (?:\w+ )?of /)[0]), gb.map((s) => s.split(/ Done| [\d,.]+ (?:\w+ )?of /)[0]));
  // (each in front of its own: a tab at the back draws nothing, so it does not know yet who rides with it in this crew, and tells nobody)
  for (const P of [A, B]) { await P.page.bringToFront(); await P.page.waitForFunction(() => { const D = window.__dirtline.together.crew.day; return D.company && D.riders.size > 0; }, null, { timeout: 30000 }); await P.page.evaluate(() => { const c = window.__dirtline.together.crew; Object.assign(c.day.me, { dist: 9000, down: 900, pts: 9000, gaps: 9, fly: 12, top: 15, man: 3 }); for (const r of c.day.riders.values()) r.along = 90; c.tellDay(true); }); }   /* (a minute together makes a crew) */
  for (const P of [A, B]) { await P.page.bringToFront(); await P.page.waitForFunction(() => { const t = window.__dirtline.together; return t.goals && t.goals.all; }, null, { timeout: 40000 }); assert.ok((await goals(P)).every((s) => /Done$/.test(s))); }
  for (const P of [A, B]) await P.page.evaluate(() => { window.__stay = false; });
  }
  // A sets up a pump track: as high for B to the centimetre wherever one rides, B hears of it and of A's lap, and it goes for both when A takes it away
  { const put = await A.page.evaluate(() => { const d = window.__dirtline, x = d.bike.p.x - 70, z = d.bike.p.z + 50, yaw = -0.8, g = d.ride.frame.toGeo(x, z), sent = d.together.crew.pump({ lat: g.lat, lon: g.lon, yaw, s: 1200 }); d.pumps.put('me', x, z, yaw, {}, performance.now() / 1000); return { sent, ...g }; }); assert.ok(put.sent);
    const up = (P, n) => P.page.waitForFunction((n) => { const p = window.__dirtline.pumps; return p.all.length === n && p.all.every((b) => b.bed); }, n, { timeout: 15000 }), high = (P) => P.page.evaluate(async (g) => { const d = window.__dirtline, L = await import('/src/pumptrack.js'), l = d.ride.frame.toLocal(g.lat, g.lon), b = { x: l.x, z: l.z, yaw: -0.8 }; return L.LOOP.pts.filter((_, i) => i % 40 === 0).map((q) => { const p = L.spotOn(b, ...q); return d.world.height(p.x, p.z); }); }, put);
    await up(A, 1); await up(B, 1); const a = await high(A), b = await high(B); assert.ok(a.every((h, i) => Math.abs(h - b[i]) < 0.03) && Math.max(...a) - Math.min(...a) > 0.2, JSON.stringify([a, b])); assert.equal(await B.page.evaluate(() => window.__dirtline.pumps.asked && window.__dirtline.pumps.asked.name), 'Alpha');
    await A.page.evaluate(() => window.__dirtline.together.crew.pumpLap(14.237)); await B.page.waitForFunction(() => window.__dirtline.together.crew.feed.some((f) => /14\.24 s round the pump track/.test(f.text)), null, { timeout: 8000 }); await new Promise((ok) => setTimeout(ok, 1600)); await A.page.evaluate(() => window.__dirtline.pumpUp(true)); await up(B, 0); await up(A, 0); console.log('a pump track of A for B, m high:', JSON.stringify(a.slice(0, 4).map((h, i) => [h, b[i]]))); }
  // A puts up an air bag: it stands at the same place for B, as high, and both games catch whoever falls on it; B is taken to its start with one tap, a latecomer hears of it, and it goes for both when A takes it down
  { const put = await A.page.evaluate(() => { const d = window.__dirtline, B = d.bags, x = d.bike.p.x + 60, z = d.bike.p.z + 40, yaw = 0.4, g = d.ride.frame.toGeo(x, z), sent = d.together.crew.bag({ lat: g.lat, lon: g.lon, yaw, run: 30, s: 1200 }); B.put('me', x, z, yaw, 30, performance.now() / 1000); const p = [x - Math.sin(yaw) * 15, z - Math.cos(yaw) * 15], q = d.ride.frame.toGeo(...p); return { sent, lat: q.lat, lon: q.lon }; }); assert.ok(put.sent);
    const high = (P) => P.page.evaluate((g) => { const d = window.__dirtline, l = d.ride.frame.toLocal(g.lat, g.lon), w = d.world; return [w.height(l.x, l.z) - w.terrain.base(l.x, l.z), !!w.bag(l.x, l.z)]; }, put), up = (n) => B.page.waitForFunction((n) => window.__dirtline.bags.all.length === n && (!n || window.__dirtline.world.bags), n, { timeout: 10000 });
    await up(1); await A.page.waitForFunction(() => window.__dirtline.world.bags, null, { timeout: 10000 }); const [a, b] = [await high(A), await high(B)]; assert.ok(a[0] > 2 && Math.abs(a[0] - b[0]) < 0.06 && a[1] && b[1], JSON.stringify([a, b])); assert.equal(await B.page.evaluate(() => window.__dirtline.bags.asked && window.__dirtline.bags.asked.name), 'Alpha');
    await B.page.evaluate(() => window.__dirtline.bags.reset()); await new Promise((ok) => setTimeout(ok, 1600)); await A.page.evaluate(() => { const c = window.__dirtline.together.crew; c.greet([...c.peers.keys()][0]); }); await up(1); await new Promise((ok) => setTimeout(ok, 1600)); await A.page.evaluate(() => window.__dirtline.bagUp(true)); await up(0); assert.equal(await A.page.evaluate(() => window.__dirtline.bags.all.length), 0); console.log('an air bag of A for B, m high:', JSON.stringify([a, b])); }
  // A lights a campfire: it burns at the same place for B, who is told and can ride there; and one who comes later hears of it
  { const at = await A.page.evaluate(() => { const d = window.__dirtline, F = d.fires, p = { x: d.bike.p.x + 25, z: d.bike.p.z - 12 }, g = d.ride.frame.toGeo(p.x, p.z), t = performance.now() / 1000; F.light('me', p.x, p.z, t, { own: true }); return { sent: d.together.crew.fire({ lat: g.lat, lon: g.lon, s: 600 }), lat: g.lat, lon: g.lon }; }); assert.ok(at.sent);
    const heard = () => B.page.evaluate((g) => { const d = window.__dirtline, l = d.ride.frame.toLocal(g.lat, g.lon); return d.fires.all.filter((f) => Math.hypot(f.x - l.x, f.z - l.z) < 0.3).map((f) => [f.id === [...d.together.crew.peers.keys()][0], Math.round(f.till - performance.now() / 1000)]); }, at);
    await B.page.waitForFunction(() => window.__dirtline.fires.all.length === 1, null, { timeout: 10000 }); const [[hers, left]] = await heard(); assert.ok(hers && left > 570 && left <= 600, `${hers} ${left}`); assert.equal(await B.page.evaluate(() => window.__dirtline.fires.asked && window.__dirtline.fires.asked.name), 'Alpha');
    await B.page.evaluate(() => window.__dirtline.fires.reset()); await new Promise((ok) => setTimeout(ok, 1600)); await A.page.evaluate(() => { const c = window.__dirtline.together.crew; c.greet([...c.peers.keys()][0]); }); await B.page.waitForFunction(() => window.__dirtline.fires.all.length === 1, null, { timeout: 10000 }); console.log('a campfire of A burns for B, and for one who comes later:', JSON.stringify(await heard())); }
  // A leaves a trail note: B's game has it too, keeps it, and B's thanks come back
  { await A.page.evaluate(() => { const d = window.__dirtline, g = d.ride.frame.toGeo(d.bike.p.x + 20, d.bike.p.z - 30), at = { lat: d.ride.frame.lat0, lon: d.ride.frame.lon0 }; d.notes.leave(9, { ...g, y: 1 }); d.together.crew.tellNotes(d.notes.tell(at)); });
    const all = (P) => P.page.evaluate(() => { const d = window.__dirtline; return d.notes.all({ lat: d.ride.frame.lat0, lon: d.ride.frame.lon0 }).map((q) => [q.name, q.k, q.lat, q.lon]); });
    await B.page.waitForFunction(() => window.__dirtline.notes.who.size > 0 && [...window.__dirtline.notes.who.values()].some((w) => w.name === 'Alpha'), null, { timeout: 10000 }); const his = (await all(B)).find((q) => q[0] === 'Alpha'), own = (await all(A)).find((q) => q[0] === 'You'); assert.deepEqual(his.slice(1), own.slice(1), 'the same place');
    await B.page.evaluate(() => { const d = window.__dirtline, [id, w] = [...d.notes.who].find(([, q]) => q.name === 'Alpha'); d.notes.like(id, w.l[0]); d.together.h.tellNotes(id); }); await A.page.waitForFunction(() => { const N = window.__dirtline.notes; return N.count(N.mine().l[0]) === 1; }, null, { timeout: 10000 }); console.log('a trail note of A stands for B, and B\'s thanks came back'); }
  // the crew's fastest: A has ridden a trail in 60 s, B in 61.5 (the two tabs share one store, so each is told its times)
  const held = await A.page.evaluate(async () => {
    const d = window.__dirtline, { packGhost } = await import('/src/online.js'), h = d.together.h, r = d.ride.listed.find((x) => x.kind === 'mtb' && x.name && x.len > 300), key = [...h.trailNames()].find(([, n]) => n === r.name)[0], g = [];
    for (let i = 0; i < 200; i++) { const q = r.pts[Math.floor(i / 200 * r.pts.length)]; g.push(q.x, d.world.ground(q.x, q.z), q.z, 0); } h.myBests = () => [[key, 60]]; h.lineOf = (k) => (k === key ? { secs: 60, ghost: packGhost(d.ride.frame, g) } : null); return { key, name: r.name };
  });
  await B.page.evaluate((k) => { const t = window.__dirtline.together; t.h.myBests = () => [[k, 61.5]]; t.tellBests(); }, held.key); await A.page.evaluate(() => window.__dirtline.together.tellBests());
  for (const P of [A, B]) await P.page.waitForFunction((k) => { const b = window.__dirtline.together.crew.best; return b.who.size === 1 && b.top(k); }, held.key, { timeout: 10000 });
  const fastest = (P) => P.page.evaluate(() => { window.__dirtline.together.renderBests(); return document.getElementById('crewBests').innerText.replace(/\s+/g, ' '); }), [bestA, bestB] = [await fastest(A), await fastest(B)]; console.log('fastest:', bestA, '|', bestB); assert.match(bestA, /You, by 1\.5 s ?1:00/); assert.match(bestB, /Alpha, 1\.5 s ahead of you ?1:00/);
  await B.page.evaluate((k) => [...document.querySelectorAll('#crewBests [data-cb]')].find((b) => b.dataset.cb === k).click(), held.key); await B.page.waitForFunction(() => { const d = window.__dirtline, n = d.ride.nextRival || (d.ride.run && d.ride.run.rival); return n && n.name === 'Alpha' && n.time === 60 && n.ghost.length > 100; }, null, { timeout: 20000 }); console.log("B rides against A's line on", held.name);
  await B.page.evaluate(() => window.__dirtline.together.h.crewSky && document.getElementById('crewLeave').click()); await B.page.waitForFunction(() => !window.__dirtline.together.crew.crew && !window.__dirtline.together.crew.sky.now, null, { timeout: 20000 }); assert.equal((await sky(B)).light, had.light, 'back under B\'s own');
  await A.page.evaluate(() => document.getElementById('crewLeave').click()); for (const P of [A, B]) await P.page.waitForFunction(() => { const c = window.__dirtline.together.crew; return !c.crew && c.joined && c.peers.size === 1; }, null, { timeout: 20000 });

  // A leaves: B stops drawing them
  await A.page.close();
  // (a tab killed before it could say goodbye is taken off after GONE_MS of silence, src/net/transport.js: 15 s)
  await B.page.waitForFunction(() => window.__dirtline.together.crew.peers.size === 0, null, { timeout: GONE_MS + 10000 });
  await B.page.waitForFunction(() => window.__dirtline.together.models.size === 0, null, { timeout: 5000 });
  // nobody there any more, and no crew: A's time and the line B got from A stay with B, to race on another day (src/friends.js)
  const alone = await B.page.evaluate((k) => { const d = window.__dirtline, t = d.together; t.renderBests(); const say = document.getElementById('crewBests').innerText.replace(/\s+/g, ' '); d.ride.nextRival = null; window.__was = d.ride.run && d.ride.run.rival; [...document.querySelectorAll('#crewBests [data-cb]')].find((b) => b.dataset.cb === k).click(); return say; }, held.key); console.log('on their own:', alone); assert.match(alone, /Alpha, 1\.5 s ahead of you ?1:00/);
  await B.page.waitForFunction(() => { const d = window.__dirtline, n = d.ride.nextRival || (d.ride.run && d.ride.run.rival); return n && n !== window.__was && n.name === 'Alpha' && n.time === 60 && n.ghost.length > 100; }, null, { timeout: 20000 });
  assert.deepEqual(errors, []);
  console.log('duo smoke OK');
} finally {
  await browser.close(); srv.close();
}
