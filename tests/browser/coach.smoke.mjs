// The coach in the real game (offline, Whistler on the synthetic mountainside), on a computer and on a phone held up and sideways:
// - a timed run against a friend's line, in which 30 m of trail were ridden at half the speed: the result card names that place, what it cost and why;
// - Practise puts you just before it, rolling as fast as the friend did, their ghost beside you and their line on the ground;
// - the clock reads that stretch alone; what came of it is said, the button for another try stands, and it begins at the same place again;
// - riding the whole trail again ends it. SHOT=<folder> saves pictures. Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), SHOT = process.env.SHOT, errors = [], browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const probe = async (page, view, ...sel) => { for (const s of sel) assert.deepEqual(await page.evaluate((s) => { const e = document.querySelector(s); document.getElementById('unlock')?.remove(); if (e.closest('#result')) e.scrollIntoView({ block: 'center' }); return window.__probe(s); }, s), [], `${view} ${s}`); };
async function view(v) {
  const { page, ctx } = await boot(browser, origin, v, WHISTLER, errors, { renderEvery: SHOT ? 1 : 6, race: '0' }), shot = (n) => SHOT && page.screenshot({ path: `${SHOT}/coach-${v}-${n}.png` });
  await page.waitForFunction(() => window.__dirtline.ride.listed && window.__dirtline.ride.listed.length, null, { timeout: 40000 });
  await page.evaluate(() => document.getElementById('bTrails').click()); await page.waitForFunction(() => document.querySelector('#trailList .trow[data-r]'), null, { timeout: 20000 });
  await page.evaluate(() => { const L = window.__dirtline.ride.listed, r = [...document.querySelectorAll('#trailList .trow[data-r]')].find((e) => { const t = L[e.dataset.r]; return t.kind === 'mtb' && t.name && t.len > 600 && t.len < 2500; }); r.click(); });
  await page.waitForFunction(() => { const d = window.__dirtline; return d.ride.run && d.ride.run.state === 'ready' && !d.ride.hold; }, null, { timeout: 60000 });
  await page.evaluate(() => window.__through());
  const at = await page.evaluate(async () => {
    const d = window.__dirtline, run = d.ride.run, { pointAt } = await import('/src/trails.js'), r = run.route, y = (p) => d.world.height(p.x, p.z), a = 240;
    const ride = (v, every) => { const g = []; let s = 2, t = 0, n = 0.1; while (s < r.len - 15) { t += 1 / 200; s += v(s) / 200; if (t >= n - 1e-9) { n += every; const p = pointAt(r.pts, s), R = (q) => Math.round(q * 10) / 10; g.push(R(p.x), R(y(p)), R(p.z), Math.round(Math.atan2(-p.dx, -p.dz) * 100) / 100); } } return { g, t }; };
    const mine = ride((s) => (s > a && s < a + 30 ? 4 : 8), 0.1), mia = ride(() => 8, 0.2); run.rival = { name: 'Mia', time: mia.t, ghost: mia.g, look: null }; run.ghost = mine.g; run.t = mine.t; run.at = r.len; return { a, loss: mine.t - mia.t };
  });
  await page.waitForFunction(() => window.__shown(document.getElementById('result')) && document.querySelector('#resCoach [data-coach]'), null, { timeout: 30000 }); await page.waitForTimeout(300); await shot('card');
  const c = await page.evaluate(() => ({ n: document.querySelectorAll('#resCoach [data-coach]').length, say: document.querySelector('#resCoach [data-coach]').innerText.replace(/\s+/g, ' '), head: document.querySelector('#resCoach small').textContent, p: window.__dirtline.coached.list[0], h: document.querySelector('#resCoach [data-coach]').getBoundingClientRect().height }));
  assert.equal(c.n, 1); assert.ok(Math.abs(c.p.loss - at.loss) < 0.25, `${c.p.loss} of ${at.loss}`); assert.ok(c.p.a > at.a - 8 && c.p.b < at.a + 40, `${c.p.a} to ${c.p.b}`); assert.match(c.say, /^3\.[5-9] s .+, 7[5-9]0 ft in You braked, Mia did not Practise$/); assert.match(c.head, /^3\.\d s to find in one place$/); assert.ok(c.h >= 44);
  await probe(page, v, '#resCoach [data-coach]'); await page.click('#resCoach [data-coach]');
  const start = () => page.waitForFunction(() => { const d = window.__dirtline, D = d.drill; if (!D || !D.on || d.ride.hold || D.t < 0) return null; const p = D.M[D.s0]; return { off: Math.hypot(d.bike.p.x - p.x, d.bike.p.z - p.z), v: d.bike.speed, t: D.t, s0: D.s0, s1: D.s1, goal: D.goal, n: D.n, run: !!d.ride.run, up: window.__shown(document.getElementById('result')) }; }, null, { timeout: 30000, polling: 30 }).then((h) => h.jsonValue());
  const s = await start(); assert.ok(s.off < 3 + s.v * (s.t + 0.3), `${s.off} m from its start`); assert.ok(s.v > 4 && s.v < 11, `${s.v} m/s`); assert.ok(s.s0 < c.p.a && s.s0 > c.p.a - 45); assert.ok(!s.run && !s.up); assert.ok(Math.abs(s.goal - (s.s1 - s.s0) / 8) < 0.15);
  if (SHOT) { await page.waitForTimeout(900); await shot('ride'); }
  // down it at v m/s by the drill's own clock. -> what the game made of it
  const go = (v) => page.evaluate((v) => new Promise((ok) => { const d = window.__dirtline, D = d.drill, t0 = performance.now(), R = d.renderEvery; d.renderEvery = 1e9;   /* (nothing is drawn meanwhile: three of these side by side on a slow machine took minutes) */ let ghost = false, line = false; const tick = () => { if (!D.on || performance.now() - t0 > 90000) { d.renderEvery = R; ok({ out: D.out, ghost, line, pop: document.getElementById('pop').innerText.replace(/\s+/g, ' ') }); return; } ghost ||= d.ghost.visible; line ||= d.line.mesh.visible; const p = D.M[Math.min(D.M.length - 1, Math.round(D.s0 + v * Math.max(0, D.t)))], b = d.bike; b.p.x = p.x; b.p.z = p.z; b.p.y = d.world.height(p.x, p.z); b.v.x = p.dx * v; b.v.z = p.dz * v; b.v.y = 0; b.yaw = Math.atan2(-p.dx, -p.dz); b.grounded = true; b.crashed = 0; requestAnimationFrame(tick); }; tick(); }), v);
  const one = await go(5); assert.equal(one.out.k, 'done'); assert.ok(Math.abs(one.out.t - (s.s1 - s.s0) / 5) < 0.35, `${one.out.t} s`); assert.ok(one.ghost, "Mia's ghost rides along"); assert.ok(one.line, 'her line is drawn'); assert.match(one.pop, /behind Mia/i);
  await page.waitForFunction(() => window.__shown(document.getElementById('again')), null, { timeout: 10000 }); assert.match(await page.textContent('#againText'), /s behind Mia$/); assert.match(await page.textContent('#againGo'), /Once more/); await page.waitForTimeout(200); await shot('again'); await probe(page, v, '#againGo');
  if (v === 'desktop') await page.keyboard.press('z'); else await page.tap('#againGo'); const s2 = await start(); assert.equal(s2.n, 1); assert.equal(s2.s0, s.s0); const two = await go(11); assert.ok(two.out.d < -0.5 && two.out.n === 2, JSON.stringify(two.out)); assert.match(two.pop, /quicker than Mia/i); assert.equal(await page.evaluate(() => window.__dirtline.progress.stats.drills), 1);
  await page.keyboard.press('r'); await page.waitForFunction(() => { const d = window.__dirtline; return !d.drill && d.ride.run && d.ride.run.state === 'ready'; }, null, { timeout: 30000 });
  console.log(`${v}: ${c.say}; tries ${one.out.d.toFixed(2)} and ${two.out.d.toFixed(2)} s`); await ctx.close();
}
await Promise.all((process.env.VIEWS ? process.env.VIEWS.split(',') : ['desktop', 'portrait', 'landscape']).map(view)); assert.deepEqual(errors, []); await browser.close(); srv.close(); console.log('coach ok');
