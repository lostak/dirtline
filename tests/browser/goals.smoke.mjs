// The goals of a trail in the real game (offline, Whistler on the synthetic mountainside), on a computer and on a phone held up and sideways: they stand under the
// clock from the start; flying its jumps and points of tricks count as the game's own events come in, and each is said once; a crash costs the clean one; the card at the
// end says what is done; the trail's row shows it; on another day what was done is still there. SHOT=<folder> saves pictures. Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), SHOT = process.env.SHOT, errors = [], browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
async function view(v) {
  const { page, ctx } = await boot(browser, origin, v, WHISTLER, errors, { renderEvery: SHOT ? 1 : 8, race: '0' }), shot = (n) => SHOT && page.screenshot({ path: `${SHOT}/goals-${v}-${n}.png` }), text = (id) => page.evaluate((id) => document.getElementById(id).innerText.replace(/\s+/g, ' ').trim(), id);
  await page.waitForFunction(() => window.__dirtline.ride.listed && window.__dirtline.ride.listed.length, null, { timeout: 40000 });
  const name = await page.evaluate(async () => { const d = window.__dirtline, { jumpsOn } = await import('/src/trailgoals.js'), r = d.ride.listed.find((t) => t.kind === 'mtb' && t.name && t.statsOk && t.len > 400 && t.len < 1600 && jumpsOn(t, d.world.featureList).length >= 4); window.__r = r; d.rideTrail(r); return r.name; });
  const start = async () => { await page.waitForFunction(() => { const d = window.__dirtline; return d.ride.run && d.ride.run.route === window.__r && d.ride.run.state === 'ready' && !d.ride.hold; }, null, { timeout: 60000 }); await page.evaluate(() => window.__through()); };
  await start(); const g = await page.evaluate(() => { const c = window.__dirtline.ride.run.chase; return { n: c.g.jumps.length, need: c.g.need, style: c.g.style }; }); assert.ok(g.n >= 4 && g.need >= 4); assert.match(await text('runGoals'), new RegExp(`0/${g.need}.*0/`)); await shot('start');
  // over every jump it asks for, the bike led from before the lip to beyond the landing, through the game's own events
  const fly = (upto, crash) => page.evaluate(async ([upto, crash]) => { const d = window.__dirtline, { pointAt } = await import('/src/trails.js'), R = d.ride.run, put = (s) => { const p = pointAt(R.route.pts, s); d.bike.p.x = p.x; d.bike.p.z = p.z; d.bike.p.y = d.world.height(p.x, p.z); };
    for (const j of R.chase.g.jumps.slice(0, upto)) { put(j.s - 1); d.onEvent({ type: 'launch', speed: 9 }); put(j.s + j.f.len); d.onEvent({ type: 'land', airtime: 0.9, height: 1, impact: 1, quality: 'clean', flips: 0, spins: 0, whip: true }); } if (crash) d.onEvent({ type: 'crash', why: 'a test' });
    return { flown: R.chase.flown.size, points: R.chase.points, falls: R.chase.falls }; }, [upto, crash]);
  const end = async () => { await page.evaluate(async () => { const d = window.__dirtline, R = d.ride.run, { pointAt } = await import('/src/trails.js'), p = pointAt(R.route.pts, R.route.len - 10); R.t = 95; R.at = R.route.len; d.bike.crashed = 0; d.bike.p.x = p.x; d.bike.p.z = p.z; d.bike.p.y = d.world.height(p.x, p.z) + 0.3; }); await page.waitForFunction(() => window.__shown(document.getElementById('result')), null, { timeout: 30000 }); await page.waitForTimeout(300); };
  const a = await fly(g.need, true); assert.ok(a.flown >= g.need, JSON.stringify(a)); assert.ok(a.points > 0); assert.equal(a.falls, 1);
  await page.waitForFunction(() => /Goal: Fly/.test(document.getElementById('toast').textContent), null, { timeout: 10000 }); await page.waitForFunction(() => document.querySelectorAll('#runGoals .gl.on').length >= 1 && document.querySelector('#runGoals .gl.lost'), null, { timeout: 10000 }); await shot('flown'); await end(); await shot('card');
  const card = await page.evaluate(() => [...document.querySelectorAll('#resGoals .gl')].map((e) => [e.classList.contains('on'), e.innerText.replace(/\s+/g, ' ').trim()])); assert.equal(card.length, 3); assert.deepEqual([card[0][0], card[1][0]], [false, true]); assert.match(card[0][1], /without a crash 1 crash$/); assert.match(card[1][1], /^Fly .*jumps$/);
  for (const s of ['#resOn', '#resClose', '#resAgain']) assert.deepEqual(await page.evaluate((s) => { document.getElementById('unlock')?.remove(); document.querySelector(s).scrollIntoView({ block: 'center' }); return window.__probe(s); }, s), [], `${v} ${s}`);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#resGoals .gl')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.innerText)), [], 'nothing of it is cut off');
  // once more, clean and with the tricks: the three are full, and the row says so
  await page.click('#resAgain'); await start(); assert.equal(await page.evaluate(() => document.querySelectorAll('#runGoals .gl.on').length), 1 + (a.points >= g.style ? 1 : 0), 'what was done before is done'); await page.evaluate(() => { window.__dirtline.ride.run.chase.score(5000); }); await end();
  assert.equal(await page.evaluate(() => document.querySelectorAll('#resGoals .gl.on').length), 3); const k = await page.evaluate(() => { const p = window.__dirtline.progress; return [p.stats.goals, p.stats.goalTrails, p.stats.goalRuns, !!p.unlocked.goal1]; }); assert.deepEqual(k, [3, 1, 0, true]);
  // the way on: the card's first button (or its key) leads to another trail, one not ridden yet, and its clock waits at the top
  const on = await page.evaluate(() => { const e = document.getElementById('resOn'); return [window.__shown(e), e.innerText.replace(/\s+/g, ' ').trim()]; }); assert.ok(on[0] && /^Next: /.test(on[1]) && !on[1].includes(name), on[1]); await shot('on');
  if (v === 'desktop') await page.keyboard.press('o'); else await page.evaluate(() => document.getElementById('resOn').click());
  await page.waitForFunction((t) => { const d = window.__dirtline, R = d.ride.run; return R && R.state === 'ready' && t.includes(R.route.name) && !window.__shown(document.getElementById('result')); }, on[1], { timeout: 30000 });
  await page.evaluate(() => { document.getElementById('resClose').click(); document.getElementById('bTrails').click(); }); await page.waitForFunction(() => document.querySelector('#trailList .trow .gls'), null, { timeout: 20000 }); assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#trailList .trow .gls')].map((e) => e.querySelectorAll('.on').length)), [3]); await shot('row');
  // kept
  await page.evaluate(() => window.__dirtline.progress.save(true)); assert.deepEqual(await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('dirtline:progress')).goals)), [7]);
  console.log(`${v}: ${name}, ${g.need} of ${g.n} jumps, ${g.style} points`); await ctx.close();
}
await Promise.all((process.env.VIEWS ? process.env.VIEWS.split(',') : ['desktop', 'portrait', 'landscape']).map(view)); assert.deepEqual(errors, []); await browser.close(); srv.close(); console.log('goals ok');
