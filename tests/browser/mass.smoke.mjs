// A mass start in the real game, on a phone held up and held sideways (offline, Whistler on the synthetic mountainside):
// - the Trails panel has it beside the race, every choice on the screen; 29 riders stand before you at the gate, none where another is;
// - the trail's name board and the tape past the gate are away for them;
// - they are in the picture as one light shape but for the nearest few, and your place counts down from 30 as you come through;
// - the card says how many you passed, shows the head of the race and those round you, and it goes on your record;
// - a time trial of the same trail afterwards has nobody, and the board is back.
// SHOT=<folder> saves pictures. Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), SHOT = process.env.SHOT;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
async function mass(view) {
  const { page, ctx } = await boot(browser, origin, view, WHISTLER, errors, { renderEvery: SHOT ? 1 : 6 });
  const shot = (n) => SHOT && page.screenshot({ path: `${SHOT}/mass-${view}-${n}.png` });
  const probe = async (...sel) => { for (const s of sel) assert.deepEqual(await page.evaluate((s) => window.__probe(s), s), [], `${view}: ${s}`); };
  await page.evaluate(() => document.getElementById('bTrails').click());
  await page.waitForFunction(() => window.__shown(document.getElementById('raceMode')) && document.querySelector('#trailList .trow[data-r]'), null, { timeout: 20000 });
  await probe('#raceMode [data-v="0"]', '#raceMode [data-v="1"]', '#raceMode [data-v="2"]', '#raceMode [data-v="3"]'); await page.tap('#raceMode [data-v="3"]');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#raceMode button')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent)), [], `${view}: every word fits its button`); assert.match(await page.textContent('#raceSay'), /^29 riders/); await shot('panel');
  await page.evaluate(() => { const L = window.__dirtline.ride.listed, S = window.__dirtline.world.signs.list, r = [...document.querySelectorAll('#trailList .trow[data-r]')].find((e) => { const t = L[e.dataset.r]; return t.kind === 'mtb' && t.len > 800 && t.len < 3000 && S.some((s) => s.r === t); }); r.click(); });
  const ready = () => page.waitForFunction(() => { const d = window.__dirtline; return d.ride.run && d.ride.run.state === 'ready' && d.world.signs.gates[0] && d.world.signs.gates[0].mesh; }, null, { timeout: 40000 }); await ready();
  const stands = () => page.evaluate(() => { const d = window.__dirtline, r = d.ride.run.route, S = d.world.signs, b = S.list.find((s) => s.r === r); return { n: d.field.list.length, at: d.field.list.map((x) => [x.plan.from, x.o.side]), board: !!(b && b.mesh), gate: S.gates[0].mesh.geometry.attributes.position.count }; });
  const grid = await stands(); assert.equal(grid.n, 29); assert.ok(!grid.board, 'the board makes room'); for (let i = 0; i < 29; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(grid.at[i][0] - grid.at[j][0], grid.at[i][1] - grid.at[j][1]) > 1, `${i} on ${j}`);
  assert.equal(await page.textContent('#runPlace b').then((t) => parseInt(t, 10)), 30); await shot('grid');
  await page.evaluate(() => window.__through());
  // through half of them and down, place by place
  const seen = await page.evaluate(() => new Promise((ok) => {
    const d = window.__dirtline, b = d.bike, run = d.ride.run, pts = run.route.pts, cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const end = cum.at(-1), t0 = performance.now(), places = new Set(), drawn = []; let s = 0, n = 0;
    const tick = () => {
      if (run.state === 'done' || performance.now() - t0 > 150000) { ok({ state: run.state, t: run.t, places: [...places], drawn: Math.max(...drawn), whole: Math.max(...drawn.map((_, i) => drawn.whole[i])), ahead: d.field.list.filter((r) => r.who.time < run.t).length }); return; }
      if (run.state === 'running') places.add(parseInt(document.querySelector('#runPlace b').textContent, 10));
      (drawn.whole ||= []).push(d.field.out.filter((o) => o.model).length); drawn.push(d.field.out.filter((o) => o.far).length);
      if (run.state === 'running' && run.t > 6) {
        const all = d.field.list.map((r) => r.plan.when(run.t).s).sort((a, c) => a - c), go = ++n / 40; s = Math.max(s, go < 1 ? all[Math.floor(go * 15)] + 0.5 : Math.min(end, s + (all[14] + 1 > s ? all[14] + 1 - s : 0) + (run.t > d.field.list[13].who.time && run.t < d.field.list[15].who.time ? end : 0)));
        if (go >= 1.5) { run.t = Math.max(run.t, d.field.list[14].who.time + 0.01); s = Math.min(end, s + end / 30); }
        let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const k = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
        b.p.x = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k; b.p.z = pts[i - 1].z + (pts[i].z - pts[i - 1].z) * k; b.p.y = d.world.height(b.p.x, b.p.z); b.v.x = b.v.y = b.v.z = 0; b.speed = 9; b.grounded = true; b.yaw = Math.atan2(-(pts[i].x - pts[i - 1].x), -(pts[i].z - pts[i - 1].z));
      }
      requestAnimationFrame(tick);
    }; tick();
  }));
  assert.equal(seen.state, 'done', `${view}: ${JSON.stringify(seen)}`); assert.ok(seen.drawn >= 12, `${seen.drawn} in the picture as light shapes`); assert.ok(seen.whole <= 5, `${seen.whole} whole`); assert.ok(seen.places.length >= 4 && Math.max(...seen.places) === 30 && seen.places.every((p) => p >= 1 && p <= 30), `${seen.places}`);
  await page.waitForFunction(() => window.__shown(document.getElementById('result')) && document.querySelector('#resGroup li'), null, { timeout: 20000 }); await page.waitForTimeout(400); await shot('result');
  const card = await page.evaluate(() => ({ kind: document.getElementById('resKind').textContent, head: document.querySelector('#resGroup .lbh').textContent, rows: [...document.querySelectorAll('#resGroup li:not(.gap)')].map((l) => [+l.querySelector('.n').textContent, l.classList.contains('me')]), gaps: document.querySelectorAll('#resGroup li.gap').length, stats: ((s) => [s.races, s.masses, s.massPassed, s.massWins])(window.__dirtline.progress.stats), high: document.querySelector('#resGroup').getBoundingClientRect().height }));
  const place = seen.ahead + 1; assert.match(card.kind, new RegExp(`^${place}(st|nd|rd|th) of 30$`)); assert.equal(card.head, `Mass start · you passed ${30 - place} riders`); assert.deepEqual(card.rows.filter((r) => r[1]).map((r) => r[0]), [place]); assert.deepEqual(card.rows.slice(0, 3).map((r) => r[0]), [1, 2, 3]); assert.ok(card.rows.length <= 8 && card.gaps === 2, JSON.stringify(card)); assert.ok(card.high < 340, `${card.high} px`);
  assert.deepEqual(card.stats, [1, 1, 30 - place, 0]); console.log(`${view}: places ${seen.places.join(' ')}, ${card.kind}, ${card.head}`);
  // the same trail against the clock: nobody there, and its board is back
  await page.evaluate(() => { const e = document.getElementById('unlock'); if (e) e.remove(); document.getElementById('resRace').scrollIntoView({ block: 'center' }); }); assert.equal(await page.textContent('#resRace'), 'Against the clock'); await page.tap('#resRace');
  await page.waitForFunction(() => !window.__dirtline.field.on, null, { timeout: 20000 }); await ready(); await page.waitForFunction(() => { const d = window.__dirtline, b = d.world.signs.list.find((s) => s.r === d.ride.run.route); return b && (b.mesh || b.none); }, null, { timeout: 30000 });
  const after = await stands(); assert.equal(after.n, 0); assert.ok(after.gate >= grid.gate, 'and the tape with it'); await ctx.close();
}
try {
  await Promise.all([mass('portrait'), mass('landscape')]);
  assert.deepEqual(errors, []); console.log('mass smoke OK');
} finally {
  await browser.close(); srv.close();
}
