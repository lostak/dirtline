// The Daily challenge in the real game (headless Chromium, offline, featured spots from their baked data on a
// synthetic mountainside; the clock is fixed at Fri 18 Dec 2026 12:00 UTC, Daily #8 = Sun Peaks, golden hour).
// Checks that:
// - the map's daily card shows the day's number, light and your streak; Calendar opens the Daily panel;
// - the panel draws your log exactly: 14 pace bars as tall as your pace and in your medal's colour, the month
//   with each day's medal, closed days (before the first daily, the future) disabled, a tapped day's result;
// - Ride today's trail starts Sun Peaks under the day's light on the daily trail; the finished run is logged
//   (time, try, streak, stats) and the result card says so; Share result copies the exact share text;
// - a past daily rides as practice under its own light: logged apart, no streak, no daily stat; leaving the
//   ride brings your own light back; the Garage's streak tile opens the panel;
// - on a Pixel 10 (portrait and landscape, with the system bars) every control of the card, the panel and the
//   result card's daily strip is inside the safe area, uncovered and works by tap.
// Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, bootPicker } from './harness.mjs';
import { dailySpot, dailyCondition, dailyShareText, dailyStreak } from '../../src/daily.js';
import { barOf } from '../../src/dailyview.js';
import { FEATURED } from '../../src/spots.js';
import { fmtTime } from '../../src/runs.js';

const TODAY = '2026-12-18', PAST = '2026-12-15';
const LOG = { '2026-12-12': { t: 95, n: 1, m: 3, g: 100, trail: 'Gold Line' }, '2026-12-13': { t: 121.5, n: 2, m: 2, g: 105 }, '2026-12-14': { lt: 80 }, '2026-12-16': { t: 140, n: 3, m: 1, g: 110 }, '2026-12-17': { t: 200, n: 1, g: 120 } };
const DAYS = ['2026-12-12', '2026-12-13', '2026-12-16', '2026-12-17'];
const SEED = { 'dirtline:progress': JSON.stringify({ v: 1, dailyDone: '2026-12-17', dailyDays: DAYS, dailyLog: LOG, stats: { daily: 4, runs: 4 } }) };
const pace = (t, g) => Math.min(200, Math.round((1000 * g) / t) / 10);

const { srv, origin } = await serve();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const shown = (page, sel) => page.evaluate((s) => window.__shown(document.querySelector(s)), sel);
const riding = (page) => page.waitForFunction(() => { const d = window.__dirtline; return d.mode === 'ride' && d.ride && d.ride.run && !document.getElementById('hud').classList.contains('hide'); }, null, { timeout: 120000 });
const state = (page) => page.evaluate(() => { const d = window.__dirtline, r = d.ride; return { search: location.search, fog: d.scene.fog.density, lights: Object.fromEntries(Object.entries(d.lights).map(([k, v]) => [k, v.fog])), run: r && r.run && { daily: r.run.daily, late: r.run.late, route: r.run.route.name }, dailyRoute: r && r.dailyRoute && r.dailyRoute.name, info: document.getElementById('runInfo').textContent }; });
const finish = async (page) => {
  await page.evaluate(() => window.__through());
  await page.evaluate(() => { const run = window.__dirtline.ride.run; run.at = run.route.len; });
  await page.waitForFunction(() => !document.getElementById('result').classList.contains('hide'), null, { timeout: 30000 });
  return page.evaluate(() => { const d = window.__dirtline; return { kind: document.getElementById('resKind').textContent, daily: document.getElementById('resDaily').textContent, share: document.getElementById('resChallenge').textContent, cal: window.__shown(document.getElementById('resDailyCal')), time: d.ride.lastRun.time, log: JSON.parse(JSON.stringify(d.progress.dailyLog)), days: [...d.progress.dailyDays].sort(), dailyStat: d.progress.stats.daily }; });
};
// every button in a root, scrolled into view, inside the safe area and uncovered
const reachAll = (page, root) => page.evaluate((root) => {
  const bad = []; let n = 0;
  for (const b of document.querySelectorAll(`${root} button`)) {
    if (!window.__shown(b)) continue;
    b.scrollIntoView({ block: 'center' }); n++;
    const p = window.__probe(b); if (p.length) bad.push(`${window.__name(b)} ${b.dataset.day || ''}: ${p.join('; ')}`);
  }
  return { n, bad };
}, root);

try {
  // ---------------- desktop ----------------
  {
    const { page } = await bootPicker(browser, origin, 'desktop', '', errors, { renderEvery: 6 }, SEED);   // 1 frame in 6 drawn: hosted CI's software GL
    await page.waitForSelector('#dailyGo');
    const card = await page.textContent('#list .daily');
    assert.match(card, /Daily #8/); assert.match(card, /Golden hour/); assert.match(card, /🔥 2/, 'streak of two (16th, 17th) on the map card');
    await page.click('#dailyCal');
    assert.ok(await shown(page, '#dailyp'), 'Calendar opens the Daily panel');
    // the bars: as tall as your pace, coloured by medal
    const bars = await page.evaluate(() => [...document.querySelectorAll('#dailyBody .dbar')].map((b) => ({ day: b.dataset.day, cls: b.className, h: b.querySelector('i').getBoundingClientRect().height / b.querySelector('.bt').getBoundingClientRect().height })));
    assert.equal(bars.length, 14);
    assert.deepEqual(bars.map((b) => b.day).slice(-8), ['2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', TODAY]);
    assert.deepEqual(bars.slice(0, 6).map((b) => b.day), ['', '', '', '', '', ''], 'days before the first daily are closed');
    for (const b of bars) {
      const e = LOG[b.day];
      const want = e && e.t ? Math.round(barOf(pace(e.t, e.g)) * 100) / 100 : 0;
      assert.ok(Math.abs(b.h - want) < 0.02, `${b.day} bar ${b.h.toFixed(3)} vs ${want}`);
      if (e && e.t) assert.match(b.cls, new RegExp(`\\bm${e.m || 0}\\b`));
    }
    // the month
    const cells = await page.evaluate(() => [...document.querySelectorAll('#dailyBody .dcell')].map((c) => ({ day: c.dataset.day, cls: c.className, off: c.disabled })));
    assert.equal(cells.length, 35);
    assert.deepEqual(cells.filter((c) => !c.off).map((c) => c.day), ['2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', TODAY]);
    assert.match(cells.find((c) => c.day === '2026-12-12').cls, /done m3/);
    assert.match(cells.find((c) => c.day === '2026-12-14').cls, /late/);
    assert.match(cells.find((c) => c.day === TODAY).cls, /today sel/);
    const hs = await page.evaluate(() => [...document.querySelectorAll('#dailyBody .dcell')].map((c) => c.getBoundingClientRect().height));
    assert.equal(new Set(hs).size, 1, `calendar cells differ in height: ${[...new Set(hs)]}`);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#dailyBody [data-mon]')].map((b) => b.disabled)), [true, true], 'December 2026 is the only month so far');
    await page.click('#dailyBody .dcell[data-day="2026-12-13"]');
    const sel = await page.textContent('#dailyBody .dsel');
    assert.match(sel, /Daily #3 · Sun Dec 13/); assert.ok(sel.includes(dailySpot('2026-12-13', FEATURED).name)); assert.match(sel, /2:01\.50 · Silver · 2 tries/); assert.match(sel, /Ride it as practice/);
    await page.click('#dailyBody .dbar[data-day="2026-12-16"]');
    assert.match(await page.textContent('#dailyBody .dsel'), /Daily #6 · Wed Dec 16[^]*2:20\.00 · Bronze · 3 tries/);
    await page.keyboard.press('Escape');
    assert.equal(await shown(page, '#dailyp'), false, 'Esc closes the Daily panel on the map');

    // today's daily
    await page.click('#dailyGo');
    await riding(page);
    let s = await state(page);
    assert.match(s.search, /[?&]s=sunpeaks/); assert.match(s.search, /[?&]d=2026-12-18/);
    assert.equal(s.fog, s.lights[dailyCondition(TODAY).light], 'the day brings its light (golden hour)');
    assert.equal(dailyCondition(TODAY).light, 'golden');
    assert.ok(s.dailyRoute, 'the daily trail is on the map'); assert.deepEqual(s.run, { daily: TODAY, late: false, route: s.dailyRoute });
    assert.match(s.info, /DAILY #8/);
    await page.evaluate(() => { window.__copied = null; Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); navigator.clipboard.writeText = async (t) => { window.__copied = t; }; });
    let r = await finish(page);
    assert.equal(r.kind, 'Daily #8');
    assert.match(r.daily, /First run today · 🔥 3-day streak/);
    assert.deepEqual([r.log[TODAY].t, r.log[TODAY].n, r.log[TODAY].trail, r.log[TODAY].spot], [r.time, 1, s.dailyRoute, 'sunpeaks']);
    assert.deepEqual(r.days, [...DAYS, TODAY]); assert.equal(r.dailyStat, 5);
    assert.equal(r.share, 'Share result'); assert.ok(r.cal);
    await page.click('#resChallenge');
    await page.waitForFunction(() => window.__copied, null, { timeout: 5000 });
    const sp = dailySpot(TODAY, FEATURED), e = r.log[TODAY];
    const want = dailyShareText({ day: TODAY, place: sp.name, trail: e.trail, cond: dailyCondition(TODAY), time: e.t, medal: e.m, tries: e.n, streak: dailyStreak(r.days, TODAY).current, log: r.log, url: `${origin}/?at=${sp.lat.toFixed(5)},${sp.lon.toFixed(5)}&n=${encodeURIComponent(sp.name)}&s=${sp.id}&d=${TODAY}`, fmt: fmtTime });
    assert.equal(await page.evaluate(() => window.__copied), want, 'Share result copies the share text');
    assert.match(want, /🔥 3-day streak\n🟨⬜⬛⬛🟫🟩/);
    // the result card opens the panel on today
    await page.click('#resDailyCal');
    assert.ok(await shown(page, '#dailyp'));
    assert.match(await page.textContent('#dailyBody .dtoday'), new RegExp(`Your best today ${fmtTime(r.time).replace('.', '\\.')}`));
    await page.click('#dailyp [data-close]');
    // the Garage's streak tile opens it too
    await page.click('#bProf'); await page.click('#profTabs [data-k="gear"]');
    assert.match(await page.textContent('#profBody .rdaily'), /🔥 3 days/);
    await page.click('#profBody .rdaily');
    assert.ok(await shown(page, '#dailyp'), 'Garage streak tile opens the Daily panel');
    assert.equal(await shown(page, '#prof'), false, 'one panel at a time');

    // a past daily, as practice
    await page.click(`#dailyBody .dcell[data-day="${PAST}"]`);
    await page.click(`#dailyBody .dsel [data-ride="${PAST}"]`);
    await page.waitForFunction((p) => location.search.includes(`d=${p}`), PAST, { timeout: 30000 });
    await riding(page);
    s = await state(page);
    assert.match(s.search, new RegExp(`s=${dailySpot(PAST, FEATURED).id}`));
    assert.equal(s.fog, s.lights[dailyCondition(PAST).light], `${PAST} rides under its own light (${dailyCondition(PAST).name})`);
    assert.deepEqual(s.run, { daily: PAST, late: true, route: s.dailyRoute });
    assert.match(s.info, /DAILY #5 · PRACTICE/);
    r = await finish(page);
    assert.equal(r.kind, 'Daily #5 · practice');
    assert.match(r.daily, /Practice on Daily #5 · Tue Dec 15/);
    assert.equal(r.log[PAST].lt, r.time); assert.equal(r.log[PAST].t, undefined, 'practice never fills the on-day time');
    assert.deepEqual(r.days, [...DAYS, TODAY], 'practice never counts for the streak'); assert.equal(r.dailyStat, 5);
    await page.click('#resClose');
    await page.click('#bExit');
    await page.waitForFunction(() => window.__dirtline.mode === 'pick');
    s = await state(page);
    assert.equal(s.fog, s.lights.day, 'leaving the daily brings your own light back');
    assert.match(await page.textContent('#list .daily'), /your best/);
    console.log(`daily desktop ok: Daily #8 ${fmtTime(r.time)} logged, share text exact, practice on #5 kept apart`);
    await page.context().close();
  }

  // ---------------- Pixel 10 ----------------
  for (const view of ['portrait', 'landscape']) {
    const { page, ins } = await bootPicker(browser, origin, view, '', errors, { renderEvery: 6 }, SEED);
    await page.waitForSelector('#dailyGo');
    for (const sel of ['#dailyGo', '#dailyCal']) assert.deepEqual(await page.evaluate((s) => { document.querySelector(s).scrollIntoView({ block: 'center' }); return window.__probe(s); }, sel), [], `${view} ${sel}`);
    await page.locator('#dailyCal').tap();
    assert.ok(await shown(page, '#dailyp'), `${view}: tap opens the Daily panel`);
    const fit = await page.evaluate(() => { const r = document.getElementById('dailyp').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, innerWidth, innerHeight]; });
    assert.ok(fit[0] >= ins.sal - 0.5 && fit[1] >= ins.sat - 0.5 && fit[2] <= fit[4] - ins.sar + 0.5 && fit[3] <= fit[5] - ins.sab + 0.5, `${view}: panel ${fit} inside the safe area`);
    const reach = await reachAll(page, '#dailyp');
    assert.ok(reach.n >= 35 + 8 + 5, `${view}: only ${reach.n} panel controls`);
    assert.deepEqual(reach.bad, [], `${view}: panel controls`);
    const cell = page.locator('#dailyBody .dcell[data-day="2026-12-12"]');
    await cell.scrollIntoViewIfNeeded(); await cell.tap();
    assert.match(await page.textContent('#dailyBody .dsel'), /Daily #2 · Sat Dec 12[^]*1:35\.00 · Gold/, `${view}: tap picks a day`);
    if (view === 'portrait') assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('rail')).visibility), 'hidden', 'portrait: the map sheet steps aside for the Daily sheet');
    await page.locator('#dailyp [data-close]').tap();
    assert.equal(await shown(page, '#dailyp'), false, `${view}: tap closes the panel`);
    await page.locator('#dailyGo').tap();
    await riding(page);
    await page.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); navigator.clipboard.writeText = async (t) => { window.__copied = t; }; });
    const r = await finish(page);
    assert.equal(r.kind, 'Daily #8'); assert.match(r.daily, /First run today/);
    const res = await reachAll(page, '#result');
    assert.deepEqual(res.bad, [], `${view}: result card controls`);
    assert.ok(await page.evaluate(() => { const w = document.querySelector('#resDaily .dweek'); w.scrollIntoView({ block: 'center' }); return window.__probe(w).length === 0 && w.children.length === 7; }), `${view}: the week of squares is on screen`);
    await page.locator('#resChallenge').tap();
    await page.waitForFunction(() => window.__copied, null, { timeout: 5000 });
    await page.locator('#resDailyCal').tap();
    assert.ok(await shown(page, '#dailyp'), `${view}: result card Calendar opens the panel`);
    assert.deepEqual((await reachAll(page, '#dailyp')).bad, [], `${view}: panel controls while riding`);
    await page.locator('#dailyp [data-close]').tap();
    console.log(`daily ${view} ok: ${reach.n} panel controls in the safe area, result card strip reachable`);
    await page.context().close();
  }
  assert.deepEqual(errors, [], 'no page errors');
  console.log('daily smoke ok');
} finally {
  await browser.close();
  srv.close();
}
