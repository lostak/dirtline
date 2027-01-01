// Riding as a train in the real game (offline, Whistler on the synthetic mountainside), on a phone held up and held sideways:
// a rider six metres behind you down a trail: the little sign comes up and counts what you rode, a jump you both take is said on it, it covers nothing
// else on the screen, and once the other is gone it goes, with a word about it and your record on the rider's page. Then behind them: in their
// slipstream there is less wind, the bar under your speed says so; side by side they brush shoulders; and all that is gone with them.
// SHOT=<folder> saves pictures. Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), SHOT = process.env.SHOT, errors = [];
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });

async function one(view) {
  const { page, ctx } = await boot(browser, origin, view, WHISTLER, errors, { renderEvery: SHOT ? 1 : 6 }), shot = (n) => SHOT && page.screenshot({ path: `${SHOT}/train-${view}-${n}.png` });
  // along the bike trail with the gentlest bends (not the longest: a new bake can make that one full of hairpins, where two riders look different ways) at 9 m/s of the game's own time, the other six metres behind; T.fly: both in the air there, one after the other
  await page.evaluate(() => {
    const turn = (t) => { let most = 0; for (let i = 1, m = 0; i < t.pts.length - 1 && m < 400; i++) { const [a, b, c] = [t.pts[i - 1], t.pts[i], t.pts[i + 1]]; m += Math.hypot(b.x - a.x, b.z - a.z); let q = Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z); q = Math.abs(Math.atan2(Math.sin(q), Math.cos(q))); most = Math.max(most, q); } return most; };
    const d = window.__dirtline, r = d.ride.listed.filter((t) => t.kind === 'mtb' && t.len > 500).map((t) => [turn(t), t]).sort((a, b) => a[0] - b[0])[0][1], P = r.pts, cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
    const at = (s) => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const l = cum[i] - cum[i - 1] || 1, k = (s - cum[i - 1]) / l, x = P[i - 1].x + (P[i].x - P[i - 1].x) * k, z = P[i - 1].z + (P[i].z - P[i - 1].z) * k; return { x, z, y: d.world.height(x, z), dx: (P[i].x - P[i - 1].x) / l, dz: (P[i].z - P[i - 1].z) / l }; };
    const T = window.__train = { s: 40, lead: -6, on: true, fly: null, rode: 0, end: cum[cum.length - 1] }, air = (s) => T.fly != null && s >= T.fly && s < T.fly + 7, yaw = (q) => Math.atan2(-q.dx, -q.dz), step = d.train.step.bind(d.train);
    d.locals.update = () => { if (!T.on) return null; const q = at(T.s + T.lead); return { x: q.x, y: q.y, z: q.z, d: 6, speed: 9, yaw: yaw(q), air: air(T.s + T.lead) ? 0.5 : 0, seat: null, model: null, far: null }; };
    d.train.step = (dt, me, others, trail) => { T.s = Math.min(T.end - 1, T.s + 9 * dt); if (d.train.on && d.train.on.n > 1) T.rode += 9 * dt; const q = at(T.s); return step(dt, { ...me, speed: 9, yaw: yaw(q), x: q.x, y: q.y, z: q.z, air: air(T.s), out: false }, others, trail); };
    const put = () => { const q = at(T.s), b = d.bike; b.p.x = q.x; b.p.z = q.z; b.p.y = q.y; b.yaw = yaw(q); b.v.x = q.dx * 9; b.v.y = 0; b.v.z = q.dz * 9; b.crashed = 0; requestAnimationFrame(put); }; put();
  });
  await page.waitForFunction(() => { const t = window.__dirtline.train.on; return t && t.m > 80 && window.__shown(document.getElementById('trainBar')); }, null, { timeout: 150000 });
  const sign = await page.evaluate(() => { const t = window.__dirtline.train.on, box = (id) => { const e = document.getElementById(id); return window.__shown(e) ? e.getBoundingClientRect().toJSON() : null; }; return { n: document.getElementById('tnN').textContent, m: document.getElementById('tnM').textContent, rode: window.__train.rode, on: t.m, points: t.points, me: box('trainBar'), W: innerWidth, others: ['hudTL', 'hudTR', 'speedo', 'mini', 'runBox', 'toast'].map((id) => [id, box(id)]) }; });
  assert.equal(sign.n, 'Train of 2'); assert.match(sign.m, /^\d+ (m|ft) · \d+$/); assert.ok(Math.abs(sign.on - sign.rode) < 1 && Math.abs(sign.points - sign.on) < 0.01, `${sign.on.toFixed(1)} m, ridden ${sign.rode.toFixed(1)}`);
  assert.ok(sign.me.left >= 0 && sign.me.right <= sign.W); for (const [id, b] of sign.others) assert.ok(!b || b.right <= sign.me.left || b.left >= sign.me.right || b.bottom <= sign.me.top || b.top >= sign.me.bottom, `${view}: the sign is over ${id}`); await shot('on');
  // over a jump, the other right behind
  await page.evaluate(() => { const T = window.__train; T.fly = T.s + 4; }); await page.waitForFunction(() => document.getElementById('trainBar').classList.contains('hit'), null, { timeout: 30000 });
  assert.equal(await page.textContent('#tnHit'), 'Both over it! +50'); await shot('jump'); await page.waitForFunction(() => !document.getElementById('trainBar').classList.contains('hit'), null, { timeout: 20000 });
  // they turn off: the sign goes, and it is said
  await page.evaluate(() => { window.__train.on = false; }); await page.waitForFunction(() => document.getElementById('trainBar').classList.contains('hide'), null, { timeout: 30000 });
  const end = await page.evaluate(() => { const d = window.__dirtline, s = d.progress.stats; return { said: document.getElementById('toast').textContent, on: !!d.train.on, trains: s.trains, best: s.trainBest, jumps: s.trainJumps, points: s.trainPoints, most: s.trainMost }; });
  assert.match(end.said, /^Train: \d+(\.\d+)? (m|ft|km|mi), 1 jump together\. [\d,]+ points$/); assert.deepEqual([end.on, end.trains, end.jumps, end.most], [false, 1, 1, 2]); assert.ok(end.best > 80 && Math.abs(end.points - end.best - 50) <= 1, `${end.points} points for ${end.best} m and a jump`);
  const tow = () => page.evaluate(() => { const d = window.__dirtline, a = document.getElementById('speedo').getBoundingClientRect(), b = document.getElementById('tow').getBoundingClientRect(); return { tow: d.bike.tow, m: d.progress.stats.towed, lit: document.getElementById('speedo').classList.contains('towed'), w: b.width / (a.width - 28), in: b.left >= a.left && b.right <= a.right && b.bottom <= a.bottom && b.top > a.top, said: document.getElementById('toast').textContent }; });
  const none = await tow(); assert.ok(none.tow < 0.01 && !none.lit && none.m === 0, `nobody in front: ${JSON.stringify(none)}`);
  await page.evaluate(() => { const T = window.__train; T.s = 40; T.lead = 2.75; T.on = true; }); await page.waitForFunction(() => window.__dirtline.bike.tow > 0.2 && /slipstream/.test(document.getElementById('toast').textContent), null, { timeout: 40000 }); await page.waitForTimeout(400);
  const on = await tow(); await shot('tow'); assert.ok(on.lit && on.in && on.w > 0.6 && on.w <= 1.01 && on.m > 5 && on.tow < 0.28, `a metre behind: ${JSON.stringify(on)}`);
  // and on the very same spot: shoulder to shoulder, eased aside (let go of for a moment, the bike goes there by itself)
  await page.evaluate(() => { window.__train.s = 40; window.__train.lead = 0; }); await page.waitForFunction(() => Math.abs(window.__dirtline.rubbing) > 0.4, null, { timeout: 30000 });
  await page.evaluate(() => { window.__train.on = false; }); await page.waitForFunction(() => window.__dirtline.rubbing === 0 && window.__dirtline.bike.tow === 0 && !document.getElementById('speedo').classList.contains('towed'), null, { timeout: 30000 });
  console.log(`${view}: ${end.said}; in the slipstream ${(on.tow * 100).toFixed(0)} % less wind`); await shot('off'); await ctx.close();
}
await Promise.all([one('portrait'), one('landscape')]);
assert.deepEqual(errors, []); console.log('train smoke OK'); await browser.close(); srv.close(); process.exit(0);
