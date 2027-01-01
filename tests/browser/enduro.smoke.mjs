// An enduro in the real game (offline, Whistler on the synthetic mountainside):
// - alone, on a phone held up and held sideways: the Trails panel's switch and a trail start it; the same five riders are at every gate; the result
//   card has everybody in the order of their total times (added up here from the stages), the way on is on it, and once it is closed, in a
//   line at the top; the last stage says how you did, and that goes on your rider's record;
// - with a friend (two tabs): who joins the first stage is taken along to the second when the caller goes on, and both have the same table.
// SHOT=<folder> saves pictures. Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), SHOT = process.env.SHOT;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const secs = (s) => { const [m, x] = s.split(':'); return +m * 60 + +x; };
const atGate = (page) => page.waitForFunction(() => { const d = window.__dirtline; return d.ride.run && d.ride.run.state === 'ready' && !d.ride.hold && d.stages.on && d.stages.at(d.ride.run.route); }, null, { timeout: 60000 });
// down the trail once the gate has dropped, in a second or so
const down = (page, wait = 0) => page.evaluate((wait) => new Promise((ok) => {
  const d = window.__dirtline, b = d.bike, run = d.ride.run, pts = run.route.pts, cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const end = cum[cum.length - 1], t0 = performance.now(); let s = 0;
  const tick = () => {
    if (run.state === 'done' || performance.now() - t0 > 60000) { ok({ state: run.state, t: run.t, at: run.at, of: run.route.len, mine: d.ride.run === run }); return; }
    if (run.state === 'gate' || (run.state === 'running' && run.t > wait)) {
      s = run.state === 'gate' ? 3 : Math.min(end, s + end / 40); let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const k = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
      b.p.x = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k; b.p.z = pts[i - 1].z + (pts[i].z - pts[i - 1].z) * k; b.p.y = d.world.height(b.p.x, b.p.z); b.v.x = b.v.y = b.v.z = 0; b.speed = 9; b.grounded = true;
    }
    requestAnimationFrame(tick);
  }; tick();
}), wait);
const card = async (page) => {
  await page.waitForFunction(() => window.__shown(document.getElementById('result')) && document.querySelector('#resGroup li'), null, { timeout: 20000 });
  return page.evaluate(() => ({ kind: document.getElementById('resKind').textContent, next: document.getElementById('resNext').classList.contains('hide') ? null : document.getElementById('resNext').textContent, head: document.querySelector('#resGroup .lbh').textContent,
    rows: [...document.querySelectorAll('#resGroup li')].map((l) => [l.querySelector('.who').firstChild.textContent.trim(), l.querySelector('.t').textContent, l.classList.contains('me')]) }));
};
const probe = async (page, view, ...sel) => { for (const s of sel) assert.deepEqual(await page.evaluate((s) => { const e = document.querySelector(s); document.getElementById('unlock')?.remove(); if (e.closest('#result')) e.scrollIntoView({ block: 'center' }); return window.__probe(e); }, s), [], `${view}: ${s}`); };

async function alone(view) {
  const { page, ctx } = await boot(browser, origin, view, WHISTLER, errors, { renderEvery: SHOT ? 1 : 6 }), shot = (n) => SHOT && page.screenshot({ path: `${SHOT}/enduro-${view}-${n}.png` });
  await page.evaluate(() => document.getElementById('bTrails').click());
  await page.waitForFunction(() => window.__shown(document.getElementById('raceMode')) && document.querySelector('#trailList .trow[data-r]'), null, { timeout: 20000 });
  await probe(page, view, '#raceMode [data-v="0"]', '#raceMode [data-v="1"]', '#raceMode [data-v="2"]'); await page.tap('#raceMode [data-v="2"]'); assert.match(await page.textContent('#raceSay'), /Three trails/); await shot('panel');
  await page.evaluate(() => { const L = window.__dirtline.ride.listed, r = [...document.querySelectorAll('#trailList .trow[data-r]')].find((e) => { const t = L[e.dataset.r]; return t.kind === 'mtb' && t.name && t.len > 500 && t.len < 3000 && !((t.fall ?? (t.statsOk ? t.drop : 25)) < 25); }); r.click(); });
  const totals = new Map(), trails = []; let faces = null;
  for (let i = 0; i < 3; i++) {
    await atGate(page); const g = await page.evaluate(() => { const d = window.__dirtline; return { i: d.stages.e.i, n: d.stages.e.stages.length, trail: d.ride.run.route.name, who: d.field.list.map((r) => [r.who.id, r.who.name, String(r.who.kit), r.who.time]), info: document.getElementById('runInfo').textContent, up: document.getElementById('result').classList.contains('hide'), bar: document.getElementById('stageBar').classList.contains('hide') }; });
    assert.equal(g.i, i); assert.equal(g.n, 3); assert.equal(g.who.length, 5); assert.ok(g.up && g.bar, 'the card and the line are away'); assert.match(g.info, new RegExp(`stage ${i + 1} of 3`)); trails.push(g.trail);
    const now = g.who.map((w) => w.slice(0, 3).join()).sort(); assert.deepEqual(now, faces ||= now, 'the same riders at every gate');
    const mine = await down(page); assert.equal(mine.state, 'done'); for (const [, name, , t] of g.who) totals.set(name, (totals.get(name) || 0) + t); totals.set('You', (totals.get('You') || 0) + mine.t);
    const c = await card(page), want = [...totals].sort((a, b) => a[1] - b[1]); await page.waitForTimeout(300); await shot(`card${i + 1}`);
    assert.deepEqual(c.rows.map((r) => r[0]), want.map((w) => w[0])); c.rows.forEach((r, k) => assert.ok(Math.abs(secs(r[1]) - want[k][1]) < 0.02, `${r} ${want[k]}`)); assert.equal(c.rows.filter((r) => r[2]).length, 1);
    if (i < 2) {
      assert.match(c.kind, new RegExp(`^Stage ${i + 1} of 3`)); assert.match(c.next, /^Next: /); assert.match(c.head, new RegExp(`after stage ${i + 1} of 3`)); assert.deepEqual(await page.evaluate(() => { document.getElementById('unlock')?.remove(); document.getElementById('achToast').classList.remove('on'); document.getElementById('result').scrollTop = 0; return window.__probe('#resNext'); }), [], `${view}: the way on is there without scrolling`); await probe(page, view, '#resNext', '#resReplay', '#resClose');
      if (i) { await page.tap('#resNext'); continue; }
      await page.tap('#resClose'); await page.waitForFunction(() => window.__shown(document.getElementById('stageBar')), null, { timeout: 10000 }); await page.waitForTimeout(200); await shot('bar'); await probe(page, view, '#sbGo', '#sbClose'); assert.ok((await page.textContent('#sbText')).startsWith('Stage 2 of 3: ')); await page.tap('#sbGo');
    } else { assert.equal(c.kind, 'Enduro won'); assert.equal(c.next, null); assert.match(c.head, /all 3 stages/); await probe(page, view, '#resAgain', '#resRace', '#resClose'); assert.equal(await page.textContent('#resRace'), 'Another enduro'); }
  }
  assert.equal(new Set(trails).size, 3); assert.deepEqual(await page.evaluate(() => { const s = window.__dirtline.progress.stats; return [s.enduros, s.enduroWins, s.races]; }), [1, 1, 3]);
  // another trail against the clock: the enduro is done with
  await page.tap('#resClose'); await page.evaluate(() => { const d = window.__dirtline; d.settings.race = '0'; document.getElementById('bTrails').click(); }); await page.evaluate(() => document.querySelector('#trailList .trow[data-r]').click());
  await page.waitForFunction(() => { const d = window.__dirtline; return d.ride.run && d.ride.run.state === 'ready' && !d.stages.on && !d.field.on; }, null, { timeout: 40000 });
  console.log(`${view}: ${trails.join(', ')}; ${[...totals].map(([n, t]) => `${n} ${t.toFixed(1)}`).join(', ')}`); await ctx.close();
}

async function together() {
  const settings = { rt: 'local', online: '1', renderEvery: 6, field: '1' }, A = await boot(browser, origin, 'desktop', WHISTLER, errors, { ...settings, rider: 'Alpha' }), B = await boot(browser, origin, 'desktop', WHISTLER, errors, settings, A.ctx), both = [A.page, B.page];
  for (const p of both) await p.waitForFunction(() => window.__dirtline.together.crew && window.__dirtline.together.crew.joined, null, { timeout: 30000 });
  await B.page.evaluate(() => window.__dirtline.together.crew.rename('Bravo', {}));
  for (const p of both) await p.waitForFunction(() => window.__dirtline.together.crew && window.__dirtline.together.crew.peers.size === 1, null, { timeout: 30000 });
  // (nothing is drawn while the call goes out, as between the stages below: on a busy machine it lay about for 2.1 s, past CLOCK_TRUST. At the gate it is drawn again)
  for (const p of both) await p.evaluate(() => { window.__dirtline.renderEvery = 1e9; });
  // a trail that goes down: which ones are listed first depends on whose land was there first
  assert.ok(await A.page.evaluate(() => { const d = window.__dirtline, r = d.ride.listed.find((t) => t.kind === 'mtb' && t.name && t.len > 700 && t.len < 2500 && !((t.fall ?? (t.statsOk ? t.drop : 25)) < 25)); return d.stages.start(r, true); }));
  await B.page.waitForFunction(() => window.__shown(document.getElementById('groupBanner')), null, { timeout: 20000 }); assert.match(await B.page.textContent('#gbText'), /enduro/); await B.page.click('#gbJoin');
  for (let i = 0; i < 2; i++) {
    for (const p of both) await atGate(p); const st = await Promise.all(both.map((p) => p.evaluate(() => { const d = window.__dirtline; return { i: d.stages.e.i, trail: d.ride.run.route.name, at: d.together.crew.group.at, who: d.field.list.map((r) => [r.who.name, r.who.time]) }; })));
    for (const p of both) { const off = await p.evaluate(() => { const d = window.__dirtline, a = d.ride.run.route.pts[0]; return Math.hypot(d.bike.p.x - a.x, d.bike.p.z - a.z); }); assert.ok(off < 6, `stage ${i + 1}: ${off} m from its start`); }
    assert.equal(st[0].i, i); assert.deepEqual(st[1], st[0], 'both at the same gate against the same riders'); for (const p of both) await p.evaluate((n) => { window.__dirtline.renderEvery = n; }, settings.renderEvery);
    for (const p of both) await p.evaluate((at) => { Date.now = () => at + 200; }, st[0].at);
    const [ta, tb] = await Promise.all([down(A.page), down(B.page, 1.5)]); assert.ok(ta.state === 'done' && tb.state === 'done', JSON.stringify([ta, tb]));
    for (const p of both) await p.waitForFunction((i) => { const s = window.__dirtline.stages, me = s.e.riders; return s.done === i && [...me.values()].filter((r) => !r.bot && r.times[i]).length === 2; }, i, { timeout: 20000 });
    const T = await Promise.all(both.map((p) => p.evaluate(() => window.__dirtline.stages.table().map((r) => [r.id, r.total, r.place])))); assert.deepEqual(T[0], T[1]); assert.ok(T[0].length >= 5);
    assert.equal(await B.page.evaluate(() => document.getElementById('resNext').disabled), true, 'only the caller goes on');
    // everybody is down: the next stage comes by itself a little later
    // (nothing is drawn meanwhile: one picture of 0.6 s on a busy machine is 2.4 s at that speed, and a call that has lain about for longer than
    // CLOCK_TRUST looks like one from a phone whose clock is wrong)
    if (!i) for (const p of both) await p.evaluate(() => { window.__dirtline.renderEvery = 1e9; });
    // (time goes four times as fast, by one clock for both, the one riding is timed by too)
    if (!i) { const from = await A.page.evaluate(() => [Date.now(), performance.timeOrigin + performance.now()]); for (const p of both) await p.evaluate(([t, t0]) => { const at = () => (performance.timeOrigin + performance.now() - t0) * 4, c0 = t0 - performance.timeOrigin; Date.now = () => t + at(); window.__dirtline.together.crew.clock = () => c0 + at(); }, from);
      for (const p of both) await p.evaluate(() => { for (const q of window.__dirtline.together.crew.peers.values()) q.interp?.trips.splice(0); }); }   // (what each heard while only the other's clock ran fast says nothing of the way between them: on a busy machine that was 7 s)
  }
  await A.page.evaluate(() => window.__dirtline.stages.quit()); console.log('together: two stages, the same table on both'); await A.ctx.close();
}
try {
  if (process.env.ONLY !== 'together') await Promise.all([alone('portrait'), alone('landscape')]); await together();
  assert.deepEqual(errors, []); console.log('enduro smoke OK');
} finally {
  await browser.close(); srv.close();
}
