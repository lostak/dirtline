// A crew's group photo in the real game (offline, Whistler on the synthetic mountainside), on a phone held up and held sideways: you stand with
// Sam and Kim beside the trail.
// - A tap on the camera among the quick words calls it: the others are told once, and three seconds later you have the picture;
// - all three are in it from wheel to hand, above the caption, which names them and gives no speed; closing it takes you straight back to riding;
// - when Sam calls it, yours comes by itself; when you ride off meanwhile, it does not.
// SHOT=<folder> saves pictures. Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), SHOT = process.env.SHOT, errors = [];
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
async function one(view) {
  const { page, ctx } = await boot(browser, origin, view, WHISTLER, errors, { renderEvery: SHOT ? 1 : 4 }), shot = (n) => SHOT && page.screenshot({ path: `${SHOT}/pose-${view}-${n}.png` });
  await page.evaluate(() => {
    const d = window.__dirtline, a = { x: d.bike.p.x, z: d.bike.p.z }, yaw = d.bike.yaw, dx = -Math.sin(yaw), dz = -Math.cos(yaw);
    const at = (along, side) => ({ x: a.x + dx * along - dz * side, z: a.z + dz * along + dx * side }), T = d.together, W = window.__pose = { sent: [], hold: true };
    const who = (id, name, jersey, p, turn) => { const g = d.ride.frame.toGeo(p.x, p.z); return { id, name, frame: 'orange', jersey, helmet: 'white', rims: 'black', s: { lat: g.lat, lon: g.lon, y: d.world.height(p.x, p.z), yaw: yaw + turn, speed: 0, pitch: 0, lean: 0, crashed: false, air: false, steer: 0, crouch: 0, susp: 0, wheel: 0, spin: 0, fwd: 0 } }; };
    const them = [who('sam', 'Sam', 'red', at(1, 2.2), 0.2), who('kim', 'Kim', 'green', at(2.5, -2), -0.3)], peers = new Map(them.map((p) => [p.id, { name: p.name }]));
    T.start = async () => {}; if (T.crew) T.crew.leave(); d.settings.online = '1';
    T.crew = { me: { id: 'me', name: 'Me' }, peers, crew: 'TESTIN', joined: true, group: null, bike: null, feed: [], heal() {}, async place() {}, tick() {}, inBike: () => false, standings: () => [], trickBoard: () => [], trick: () => null, leave() {}, rename() {}, async setCrew() {}, react() {}, pose(g) { W.sent.push(g); return true; }, riders: () => them };
    const s = at(0, 0), hold = () => { if (W.hold && !d.replay) { Object.assign(d.bike.p, { x: s.x, z: s.z, y: d.world.height(s.x, s.z) }); Object.assign(d.bike.v, { x: 0, y: 0, z: 0 }); d.bike.speed = 0; d.bike.yaw = yaw; d.bike.crashed = 0; if (d.ride.run) d.ride.run = null; T.renderButton(); } requestAnimationFrame(hold); }; hold();
  });
  await page.waitForFunction(() => window.__shown(document.getElementById('chatBtn')) && window.__dirtline.together.local.length === 2 && window.__dirtline.recorder.t > 2, null, { timeout: 90000 })   /* (two seconds of riding are as many pictures, however long those take: 27 s on GitHub) */
    .catch(async (e) => { console.log(await page.evaluate(() => JSON.stringify([document.getElementById('chatBtn').className, window.__dirtline.together.local.length, window.__dirtline.recorder.t, window.__dirtline.together.on]))); throw e; });
  await page.tap('#chatBtn'); const small = await page.evaluate(() => [...document.querySelectorAll('#chatPop button')].flatMap((e) => { const r = e.getBoundingClientRect(); return r.width < 40 || r.height < 40 ? [`${e.textContent} ${r.width}x${r.height}`] : window.__probe(e).map((x) => `${e.textContent} ${x}`); })); assert.deepEqual(small, [], view); await shot('words');
  const words = page.evaluate(() => new Promise((ok) => { const out = [], t = document.getElementById('toast'), o = new MutationObserver(() => { const s = t.textContent; if (out[out.length - 1] !== s) out.push(s); if (/Smile/.test(s)) { o.disconnect(); ok(out); } }); o.observe(t, { childList: true, characterData: true, subtree: true }); }));
  await page.tap('#chatPop [data-pose]'); const said = await words; assert.deepEqual(said.slice(-4), ['Group photo in 3', 'Group photo in 2', 'Group photo in 1', 'Smile!'], said.join(' | '));
  const taken = () => page.waitForFunction(() => { const r = window.__dirtline.replay; return r && r.photo && r.photo.url; }, null, { timeout: 60000 });
  await taken(); const P = await page.evaluate(() => {
    const d = window.__dirtline, r = d.replay, c = d.camera, v = c.position.clone(), see = (f, up) => { v.set(f.x, f.y + up, f.z).project(c); return [v.x, v.y, v.z]; }, all = [r.f, ...r.past.map((p) => p.f)];
    return { sent: window.__pose.sent.length, line: r.photo.caption.line, title: r.photo.caption.title, see: all.map((f) => [see(f, 0), see(f, 1.8)]), up: c.position.y - d.world.height(c.position.x, c.position.z), hands: [d.rider, ...r.past.map((p) => p.model)].length };
  }); await shot('photo');
  assert.equal(P.sent, 1); assert.equal(P.see.length, 3, 'you and both of them'); for (const [foot, head] of P.see) assert.ok(Math.abs(foot[0]) < 0.95 && foot[1] > -0.6 && head[1] < 0.95 && head[2] < 1, `${view}: ${foot} ${head}`);
  assert.match(P.line, /with (Sam and Kim|Kim and Sam)/); assert.ok(!/km\/h|mph/.test(P.line), P.line); assert.ok(P.up > 0.8, `${P.up} m over the ground`);
  const back = async () => { await page.tap('#shotClose'); await page.waitForFunction(() => !window.__dirtline.replay && !document.getElementById('hud').classList.contains('hide')); }; await back();
  // Sam calls it
  await page.evaluate(() => window.__dirtline.together.changed('pose', { id: 'sam', name: 'Sam' })); await page.waitForFunction(() => /^Sam takes a group photo in \d$/.test(document.getElementById('toast').textContent)); await taken(); await back();
  // ... and you ride off
  await page.evaluate(() => { const d = window.__dirtline; d.together.changed('pose', { id: 'sam', name: 'Sam' }); window.__pose.hold = false; const t0 = performance.now(), go = () => { const f = { x: -Math.sin(d.bike.yaw), z: -Math.cos(d.bike.yaw) }; d.bike.v.x = f.x * 7; d.bike.v.z = f.z * 7; d.bike.speed = 7; if (performance.now() - t0 < 4500) requestAnimationFrame(go); else window.__pose.gone = true; }; go(); });
  await page.waitForFunction(() => window.__pose.gone, null, { timeout: 30000 }); assert.equal(await page.evaluate(() => window.__dirtline.replay), null, 'you rode on: no photo');
  console.log(`${view}: ${P.title}, ${P.line}`); await ctx.close();
}
await one('portrait'); await one('landscape');   // (one after the other: side by side each had half the pictures)
assert.deepEqual(errors, []); console.log('pose smoke OK'); await browser.close(); srv.close(); process.exit(0);
