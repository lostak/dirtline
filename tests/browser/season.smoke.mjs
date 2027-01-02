// A round of the race season in the real game, on a phone held up and held sideways (offline, on the synthetic mountainside with Winterberg's own trails):
// its card among the mountains, the panel, practice, three starts for a run, qualifying, the final with the hot seat, points and the next round.
// SHOT=<folder> saves pictures. Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot } from './harness.mjs';

const { srv, origin } = await serve(), SHOT = process.env.SHOT, errors = [], browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const AT = '?at=51.19400,8.53200&n=Winterberg&s=winterberg';
async function season(view) {
  const { page, ctx } = await boot(browser, origin, view, AT, errors, { renderEvery: 8 });
  const shot = (n) => SHOT && page.screenshot({ path: `${SHOT}/season-${view}-${n}.png` }), probe = async (...sel) => { for (const s of sel) assert.deepEqual(await page.evaluate((s) => window.__probe(s), s), [], `${view}: ${s}`); };
  const S = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__dirtline.progress.season))), press = async (sel) => { await page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), sel); await probe(sel); await page.tap(sel); };
  // the panel says how it works, and takes you there
  await page.evaluate(() => window.__dirtline.openSeason()); await page.waitForFunction(() => window.__shown(document.querySelector('#dailyBody .season')), null, { timeout: 10000 }); await page.waitForTimeout(400); await shot('panel');
  const text = await page.textContent('#dailyBody .season'); assert.match(text, /Regional season · round 1 of 5/); assert.match(text, /24 rivals/); assert.equal(await page.locator('#dailyBody .season .cupst li').count(), 5);
  await press('#dailyBody .season [data-season="go"]'); const ready = (run) => page.waitForFunction((run) => { const d = window.__dirtline, r = d.ride && d.ride.run; return r && r.state === 'ready' && !d.ride.hold && (run ? r.season && r.season.run === run : !r.season); }, run, { timeout: 60000 }); await ready('q');
  const q = await page.evaluate(() => { const r = window.__dirtline.ride.run; return { trail: r.route.name, beat: r.season.beat.time, rival: r.rival.time, ghost: r.rival.ghost.length, field: window.__dirtline.field.list.length, info: document.getElementById('runInfo').textContent, e: r.season.e }; });
  const Q = Math.round(q.beat * 93) / 100; assert.equal(q.trail, 'Freeride'); assert.equal(q.beat, q.rival); assert.ok(Math.abs(q.ghost / 4 * 0.2 - q.beat) < 0.5); assert.equal(q.field, 0, 'alone on the track'); assert.match(q.info, /QUALIFYING/); assert.match(await page.textContent('#runMedals'), /^To make the final \d/); await shot('gate');
  const finish = async (t) => { await page.evaluate(() => window.__through()); await page.waitForFunction(() => window.__dirtline.ride.run.state === 'running', null, { timeout: 20000 }); await page.evaluate((t) => { const r = window.__dirtline.ride.run; r.t = t; r.at = r.route.len; }, t); await page.waitForFunction(() => window.__shown(document.getElementById('result')), null, { timeout: 20000 }); };
  // a start that comes to nothing counts as one; the second try it is
  await page.evaluate(() => window.__through()); await page.waitForFunction(() => window.__dirtline.ride.run.state === 'running', null, { timeout: 20000 }); assert.equal((await S()).t, 1); await page.evaluate(() => window.__dirtline.restartRun()); await ready('q');
  await finish(Q); let s = await S(); assert.equal(s.h.length, 1); assert.ok(Math.abs(s.h[0].q - Q) < 0.2); assert.equal(s.t, 0); await page.waitForTimeout(300); await shot('qualified');
  assert.match(await page.textContent('#resKind'), /^Qualifying · \d+(st|nd|rd|th) of 25$/); assert.match(await page.textContent('#resDaily'), /You are in the final and start \d+(st|nd|rd|th)/); assert.equal(await page.textContent('#resCup'), 'Ride the final'); await probe('#resCup'); const cut = await page.$$eval('#result .row .btn', (B) => B.filter((b) => b.offsetWidth && b.scrollWidth > b.clientWidth + 1).map((b) => b.id)); assert.deepEqual(cut, [], 'no button is cut off');
  // once more without the clock that counts, and then the final
  await page.evaluate(() => document.getElementById('resAgain').click()); await ready(null); assert.equal((await S()).t, 0); await page.evaluate(() => { window.__dirtline.openSeason(); }); await press('#dailyBody .season [data-season="go"]'); await ready('f');
  const lead = await page.evaluate(() => { const b = window.__dirtline.ride.run.season.beat; return b && b.time; }); assert.ok(lead > 0); await finish(lead - 1); await page.waitForFunction(() => /hot seat/.test(document.getElementById('resDaily').textContent), null, { timeout: 8000 }); await shot('seat');
  await page.waitForFunction(() => document.querySelectorAll('#resDaily .sr i').length === 2, null, { timeout: 20000 }); await probe('#resDaily [data-season="skip"]'); await page.evaluate(() => document.querySelector('#resDaily [data-season="skip"]').click());
  await page.waitForFunction(() => /^(Final · |You won)/.test(document.getElementById('resKind').textContent), null, { timeout: 5000 }); s = await S(); assert.ok(s.h[0].f > 0); const card = await page.textContent('#resDaily'); assert.match(card, /\+\d+ points · \d+(st|nd|rd|th) in the season/); assert.match(card, /The season after round 1 of 5/); assert.match(await page.textContent('#resCup'), /^Next round: BikePark Wales|^Next round: /); await page.waitForTimeout(300); await shot('final'); await probe('#resCup');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#result .season .who, #result .season .t')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent)), [], 'nothing cut');
  assert.equal(await page.evaluate(() => window.__dirtline.progress.stats.seaFinals), 1); console.log(`${view}: ${q.trail}, qualified in ${s.h[0].q} s, final ${s.h[0].f} s, ${await page.textContent('#resKind')}`); await ctx.close();
}
for (const v of ['portrait', 'landscape']) await season(v);
assert.deepEqual(errors, []); await browser.close(); srv.close(); console.log('season smoke OK');
