// Friends in your replays, in the real game (offline, Whistler on the synthetic mountainside), on a phone held up and held sideways:
// Sam rides ahead of you all the way and Kim beside you for a part of it; then both leave the game. In the replay
// - each is drawn where they were drawn at that moment of the ride, Kim only while Kim was there, with their names over them;
// - a tap on a name follows that rider: the camera and the speed are theirs; from a moment without them it goes to one with them;
// - Sam's trick is on the list with Sam's name: a tap shows it slowly, then the replay goes on with whom it followed before;
// - the photo's caption says who is in it; every button is on screen, inside the safe area, uncovered and big enough;
// - closing it takes them out of the world again, and the game goes on.
// SHOT=<folder> saves pictures. Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), SHOT = process.env.SHOT, errors = [];
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const frames = (page, n = 3) => page.evaluate((n) => new Promise((ok) => { let k = 0; const f = () => (++k >= n ? ok() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);

async function one(view) {
  const { page, ctx } = await boot(browser, origin, view, WHISTLER, errors, { renderEvery: SHOT ? 1 : 6 }), shot = (n) => SHOT && page.screenshot({ path: `${SHOT}/company-${view}-${n}.png` });
  await page.evaluate(() => {
    const d = window.__dirtline, r = d.ride.listed.filter((t) => t.kind === 'mtb').sort((a, b) => b.len - a.len)[0], P = r.pts, cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
    const at = (s) => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const l = cum[i] - cum[i - 1] || 1, k = (s - cum[i - 1]) / l, x = P[i - 1].x + (P[i].x - P[i - 1].x) * k, z = P[i - 1].z + (P[i].z - P[i - 1].z) * k, dx = (P[i].x - P[i - 1].x) / l, dz = (P[i].z - P[i - 1].z) / l; return { x, z, y: d.world.height(x, z), dx, dz, yaw: Math.atan2(-dx, -dz) }; };
    const W = window.__with = { t0: null, on: true, log: [], T: 0 }, V = 8;
    // the two of them as the network would say it: Sam 7 m ahead and a little faster, Kim 1.6 m to the side from 2 to 4 s
    const state = (s, side, speed) => { const q = at(s), x = q.x - q.dz * side, z = q.z + q.dx * side, g = d.ride.frame.toGeo(x, z); return { lat: g.lat, lon: g.lon, y: d.world.height(x, z), yaw: q.yaw, speed, pitch: 0, lean: 0.1, crashed: false, air: false, lift: false, crouch: 0, steer: 0, susp: 0, spin: 0, fwd: 0, skid: 0, up: 0, style: 0 }; };
    const sam = { id: 'sam', name: 'Sam', frame: 'orange', jersey: 'red', helmet: 'white', rims: 'black' }, kim = { id: 'kim', name: 'Kim', frame: 'blue', jersey: 'green', helmet: 'black', rims: 'black' };
    const peers = new Map(), T = d.together; T.start = async () => {}; if (T.crew) T.crew.leave();
    T.crew = { evening: { tick() {} }, me: { id: 'me', name: 'Me' }, peers, crew: 'TESTIN', group: null, bike: null, feed: [], heal() {}, async place() {}, tick() {}, inBike: () => false, standings: () => [], trickBoard: () => [], trick: () => null, leave() {}, rename() {}, async setCrew() {},
      riders: () => { peers.clear(); if (!W.on) return []; const t = W.T, out = [{ ...sam, s: state(40 + V * t + 7 + t * 0.2, 0, V + 0.2) }]; if (t > 2 && t < 4) { const s = state(40 + V * Math.min(t, 3.1) + 1, 1.6, V), down = t > 3.1; out.push({ ...kim, s: { ...s, crashed: down, spin: down ? 1 : 0, speed: down ? 0 : V } }); } for (const p of out) peers.set(p.id, {}); return out; } };
    const mark = d.recorder.tick.bind(d.recorder); d.recorder.reset(); d.company.reset(); W.t0 = d.recorder.t;
    d.recorder.tick = (dt, f) => { mark(dt, f); W.T = d.recorder.t - W.t0; };
    const put = () => { if (!W.on) return; const q = at(40 + V * W.T), b = d.bike; Object.assign(b.p, { x: q.x, y: q.y, z: q.z }); b.yaw = q.yaw; b.v.x = q.dx * V; b.v.y = 0; b.v.z = q.dz * V; b.speed = V; b.crashed = 0; if (d.ride.run) d.ride.run = null;
      for (const [id, m] of T.models) if (m.visible && T.crew.peers.has(id)) W.log.push([W.T, id, m.position.x, m.position.y, m.position.z]);
      if (W.T > 5 && !W.said) { W.said = W.T; T.changed('trick', { id: 'sam', name: 'Sam', text: 'Backflip', secs: 1, points: 700, row: { total: 700 }, from: { total: 0 } }); } requestAnimationFrame(put); };
    put();
  });
  await page.waitForFunction(() => window.__with.T > 6.5, null, { timeout: 90000 }); await shot('ride');
  // both leave the game; the bike stands, held on the brake (on a hill it would roll, and a phone's corner buttons stay folded while you ride)
  await page.evaluate(() => { const d = window.__dirtline; window.__with.on = false; const at = { ...d.bike.p }, hold = () => { if (d.replay) return; Object.assign(d.bike.p, at); Object.assign(d.bike.v, { x: 0, y: 0, z: 0 }); d.bike.speed = 0; requestAnimationFrame(hold); }; hold(); }); await page.waitForFunction(() => window.__dirtline.together.models.size === 0, null, { timeout: 20000 });
  await page.waitForFunction(() => window.__shown(document.getElementById('bReplay')), null, { timeout: 30000 }); await page.tap('#bReplay'); await page.waitForSelector('#rpWho button');
  const S = await page.evaluate(() => { const d = window.__dirtline, r = d.replay; r.player.playing = false; return { names: [...document.querySelectorAll('#rpWho button')].map((b) => b.textContent), marks: [...document.querySelectorAll('#rpMarks button')].map((b) => b.textContent), from: d.recorder.t - window.__with.t0 - r.clip.duration, dur: r.clip.duration, said: window.__with.said }; });
  assert.deepEqual(S.names, ['You', 'Sam', 'Kim']); assert.equal(S.marks.length, 1); assert.match(S.marks[0], /^★ \d:\d\dSam: Backflip$/);
  const go = async (T) => { await page.evaluate((t) => { const e = document.getElementById('rpSeek'); e.value = t; e.dispatchEvent(new Event('input')); }, T - S.from); await frames(page, 3); return page.evaluate(() => { const d = window.__dirtline, r = d.replay, c = d.camera, v = d.rider.position.clone(), look = (p) => { v.copy(p); v.y += 0.8; v.project(c); return [v.x, v.y, v.z]; }; return { on: r.on.id, t: r.player.t, speed: +document.getElementById('rpSpeed').textContent, imp: d.settings.units === 'imperial', you: look(d.rider.position), them: Object.fromEntries([...d.together.models].filter(([, m]) => m.visible).map(([id, m]) => [id, { p: [m.position.x, m.position.y, m.position.z], see: look(m.position) }])), tags: [...document.querySelectorAll('#rpTags .rtag')].filter((e) => window.__shown(e)).map((e) => e.textContent.trim()) }; }); };
  // where they were drawn then
  const log = await page.evaluate(() => window.__with.log); let n = 0;
  for (const T of [0.6, 1.5, 2.6, 3.4, 4.6, 5.8]) {
    const g = await go(T); assert.deepEqual(Object.keys(g.them).sort(), T > 2.1 && T < 3.9 ? ['kim', 'sam'] : ['sam'], `${view}, ${T} s: who is there`);
    for (const id of Object.keys(g.them)) { const L = log.filter((l) => l[1] === id), i = L.findIndex((l) => l[0] > T); if (i < 1) continue; const [a, b] = [L[i - 1], L[i]], k = b[0] > a[0] ? (T - a[0]) / (b[0] - a[0]) : 0; [0, 1, 2].forEach((q) => { const w = a[2 + q] + (b[2 + q] - a[2 + q]) * k, off = Math.abs(g.them[id].p[q] - w); assert.ok(off < 0.35, `${view}: ${id} is ${off.toFixed(2)} m from where they were at ${T} s`); }); n++; }
  }
  assert.ok(n >= 7, `${n} places compared`);
  // Kim came off at 3.1 s: in the replay Kim falls again, bike and rider apart
  for (const [T, down] of [[2.9, false], [3.8, true]]) { await go(T); const k = await page.evaluate(() => { const p = window.__dirtline.replay.past.find((x) => x.id === 'kim'); return { fall: p.f.fall, ft: p.f.ft }; }); assert.equal(k.fall > 0, down, `${view}: ${JSON.stringify(k)}`); if (down) { assert.ok(k.ft > 0.4 && k.ft < 0.95, `${k.ft} s into the fall`); await shot('fall'); } }
  // a tap on Kim, at a moment without Kim: goes to one with Kim, and the camera is on Kim
  await go(5.5); await page.tap('#rpWho [data-who="kim"]'); await frames(page, 4); let g = await go(await page.evaluate(() => window.__dirtline.replay.player.t) + S.from); assert.equal(g.on, 'kim'); assert.ok(g.t + S.from > 3.8 && g.t + S.from < 4.1, `${g.t + S.from}`); assert.ok(Math.abs(g.them.kim.see[0]) < 0.35 && Math.abs(g.them.kim.see[1]) < 0.6, `${view}: Kim at ${g.them.kim.see}`); assert.deepEqual(g.tags.filter((x) => x === 'Kim'), [], 'no name over whom you follow'); await shot('kim');
  await page.tap('#rpWho [data-who="sam"]'); await page.tap('#rpCam [data-v="chase"]'); g = await go(3); assert.equal(g.on, 'sam'); assert.ok(Math.abs(g.them.sam.see[0]) < 0.35); assert.equal(g.speed, Math.round(8.2 * (g.imp ? 2.23694 : 3.6)), 'the speed is theirs'); await shot('sam');
  await page.tap('#rpWho [data-who=""]'); g = await go(3); assert.equal(g.on, null); assert.ok(Math.abs(g.you[0]) < 0.35); assert.deepEqual(g.tags, ['Kim', 'Sam'].filter((x) => { const s = g.them[x.toLowerCase()].see; return Math.abs(s[0]) < 1.05 && Math.abs(s[1]) < 0.95; }).sort((a, b) => g.tags.indexOf(a) - g.tags.indexOf(b)), 'names over the others'); await shot('you');
  // whom it is of is not behind the bars
  const free = await page.evaluate(() => { const d = window.__dirtline, v = d.rider.position.clone(), y = (up) => { v.copy(d.rider.position); v.y += up; v.project(d.camera); return (0.5 - v.y / 2) * innerHeight; }; return { head: y(1.75), feet: y(0.1), top: document.getElementById('rpTop').getBoundingClientRect().bottom, bar: document.getElementById('rpBar').getBoundingClientRect().top }; }); console.log(view, JSON.stringify(free));
  assert.ok(free.head > free.top - 4 && (free.head + free.feet) / 2 < free.bar, `${view}: ${JSON.stringify(free)}`);
  // every control there, whole and free
  const bad = await page.evaluate(() => [...document.querySelectorAll('#replay button, #replay input')].filter((e) => window.__shown(e)).flatMap((e) => { const r = e.getBoundingClientRect(), s = document.getElementById('rpStrip'), b = s.getBoundingClientRect(); if (s.contains(e)) return r.height < 36 || r.width < 36 ? [`${e.textContent} small`] : r.right > b.right + 1 ? [] : window.__probe(e).map((x) => `${e.textContent} ${x}`); return window.__probe(e).map((x) => `${e.id || e.textContent} ${x}`); }));
  assert.deepEqual(bad, [], view);
  // the photo, with both of them ahead
  await page.tap('#rpShot'); await page.waitForFunction(() => window.__dirtline.replay.photo && window.__dirtline.replay.photo.url, null, { timeout: 60000 }); const line = await page.evaluate(() => window.__dirtline.replay.photo.caption.line), seen = ['sam', 'kim'].filter((id) => Math.abs(g.them[id].see[0]) < 0.98 && Math.abs(g.them[id].see[1]) < 0.98).length;
  console.log(`${view}: ${line}`); assert.equal((line.match(/Sam|Kim/g) || []).length, seen); assert.ok(seen >= 1); await shot('photo'); await page.tap('#shotClose, #shotBack, #shot .icon-btn').catch(() => page.keyboard.press('Escape')); await page.waitForFunction(() => !window.__dirtline.replay.shotOpen);
  // Sam's trick again, slowly; then on as before, with you
  await page.tap('#rpMarks button'); let r = await page.evaluate(() => { const r = window.__dirtline.replay; return [r.who, r.player.speed, r.player.playing, r.player.t]; }); assert.deepEqual(r.slice(0, 3), ['sam', 0.5, true]); assert.ok(Math.abs(r[3] + S.from - (S.said - 1.6)) < 0.3, `from ${r[3] + S.from}, landed at ${S.said}`);
  await page.waitForFunction(() => /Backflip/.test(document.getElementById('rpSaid').textContent) && document.getElementById('rpSaid').classList.contains('on'), null, { timeout: 30000 }); await shot('trick');
  await page.evaluate(() => { const P = window.__dirtline.replay; P.player.t = P.clip.duration - 0.01; }); await page.waitForFunction(() => window.__dirtline.replay.who === null, null, { timeout: 20000 });
  // closed: they are gone, and you ride on
  await page.tap('#rpClose'); await frames(page, 3); r = await page.evaluate(() => { const d = window.__dirtline; return [d.replay, d.together.models.size, document.querySelectorAll('.rtag').length, d.together.crew.peers.size]; }); assert.deepEqual(r, [null, 0, 0, 0]);
  console.log(`${view}: ${n} places within 0.35 m, both can be followed`); await ctx.close();
}
await Promise.all([one('portrait'), one('landscape')]);
assert.deepEqual(errors, []); console.log('company smoke OK'); await browser.close(); srv.close(); process.exit(0);
