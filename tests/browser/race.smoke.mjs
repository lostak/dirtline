// A race down a trail in the real game, on a phone held up and held sideways (offline, Whistler on the synthetic mountainside):
// - the Trails panel's switch starts a race: five riders at the gate before you, held until it drops, and they set off without you;
// - the place shown is the true one all the way (counted here from where everybody is), and it moves as you pass them;
// - every control and the race's box is on the screen, clear of the system bars and uncovered, and so is the result card's every button;
// - the result has everybody in the order of their times, and your place goes on your rider's record;
// - "Against the clock" on the card brings you back alone, with the line of your best run on the trail.
// SHOT=<folder> saves pictures. Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), SHOT = process.env.SHOT;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const secs = (s) => { const [m, x] = s.split(':'); return +m * 60 + +x; };
async function race(view) {
  const { page, ctx } = await boot(browser, origin, view, WHISTLER, errors, { renderEvery: SHOT ? 1 : 6 });
  const shot = (n) => SHOT && page.screenshot({ path: `${SHOT}/race-${view}-${n}.png` });
  const probe = async (...sel) => { for (const s of sel) assert.deepEqual(await page.evaluate((s) => window.__probe(s), s), [], `${view}: ${s}`); };
  await page.evaluate(() => document.getElementById('bTrails').click());
  await page.waitForFunction(() => window.__shown(document.getElementById('raceMode')) && document.querySelector('#trailList .trow[data-r]'), null, { timeout: 20000 });
  await probe('#raceMode [data-v="0"]', '#raceMode [data-v="1"]'); await page.tap('#raceMode [data-v="1"]');
  assert.equal(await page.evaluate(() => window.__dirtline.settings.race), '1'); await shot('panel');
  const trail = await page.evaluate(() => { const L = window.__dirtline.ride.listed, rows = [...document.querySelectorAll('#trailList .trow[data-r]')], r = rows.find((e) => { const t = L[e.dataset.r]; return t.kind === 'mtb' && t.len > 500 && t.len < 3000; }); r.click(); return L[r.dataset.r].name; });
  await page.waitForFunction(() => { const d = window.__dirtline; return d.field.on && d.ride.run && d.ride.run.state === 'ready'; }, null, { timeout: 40000 });
  const grid = await page.evaluate(() => { const d = window.__dirtline; return { n: d.field.list.length, names: d.field.list.map((r) => r.who.name), s: d.field.list.map((r) => r.s ?? r.plan.from), race: document.getElementById('runBox').classList.contains('racing') }; });
  assert.equal(grid.n, 5); assert.equal(new Set(grid.names).size, 5); assert.ok(grid.s.every((s) => s > 1 && s < 9), `on the grid: ${grid.s}`); assert.ok(grid.race);
  // a word that comes up meanwhile does not lie over the clock and the places, nor they over it
  const over = await page.evaluate(async () => { const e = document.getElementById('toast'), was = [e.className, e.textContent, e.style.opacity]; e.textContent = 'Alpha is on the lift with you'; e.classList.remove('hide'); e.style.opacity = 1; for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r)); await new Promise((r) => setTimeout(r, 50)); const a = e.getBoundingClientRect(), b = document.getElementById('runBox').getBoundingClientRect(), bad = window.__probe('#runTime'), hit = a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top; [e.className, e.textContent, e.style.opacity] = was; return { bad, hit, h: b.height, low: a.bottom < innerHeight }; });
  assert.deepEqual([over.bad, over.hit, over.h > 40, over.low], [[], false, true, true], `${view}: ${JSON.stringify(over)}`);
  // you stand still at the gate as it drops; then down the trail faster than any of them, counting places on the way
  await page.waitForFunction(() => { const r = window.__dirtline.ride.run; return r && r.state === 'running' && r.t > 1.5; }, null, { timeout: 40000 }).catch(() => {});
  const seen = await page.evaluate(() => new Promise((ok) => {
    const d = window.__dirtline, b = d.bike, run = d.ride.run, pts = run.route.pts, cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const end = cum[cum.length - 1], out = [], splits = [], box = document.getElementById('runBox'), sp = document.getElementById('runSplit'), t0 = performance.now(); let s = 0, n = 0, frames = 0;
    // (about 200 pictures from the gate to the bottom, however long the machine takes for each: at three a second a minute was not enough)
    const tick = () => {
      frames++; if (run.state === 'done' || performance.now() - t0 > 180000) { ok({ state: run.state, splits, places: run.splits.places.length, times: run.splits.times.slice(), frames, took: Math.round(performance.now() - t0), out, t: run.t, field: d.field.list.map((r) => [r.who.name, r.who.time]) }); return; }
      if (run.state === 'running' && run.t > 9) {
        // past them one by one, however slow the machine draws, and then quickly to the bottom
        const all = d.field.list.map((r) => r.plan.when(run.t).s), last = Math.min(...all) - 3, first = Math.max(...all) + 5, go = ++n / 48; s = Math.min(end, go < 1 ? Math.max(s, last + (first - last) * go) : s + end / 60);
        let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const k = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
        b.p.x = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k; b.p.z = pts[i - 1].z + (pts[i].z - pts[i - 1].z) * k; b.p.y = d.world.height(b.p.x, b.p.z); b.v.x = b.v.y = b.v.z = 0; b.speed = 9; b.grounded = true; b.yaw = Math.atan2(-(pts[i].x - pts[i - 1].x), -(pts[i].z - pts[i - 1].z));
      }
      if (!sp.classList.contains('hide') && (!splits.length || splits.at(-1)[0] !== sp.textContent)) { const a = sp.getBoundingClientRect(), q = box.getBoundingClientRect(); splits.push([sp.textContent, a.width > 60 && a.left >= q.left && a.right <= q.right && a.bottom <= q.bottom && q.left >= 0 && q.right <= innerWidth && sp.scrollWidth <= sp.clientWidth + 1]); }
      const t = run.t, place = 1 + d.field.list.filter((r) => t >= r.who.time || r.plan.when(t).s > run.at).length, shown = document.querySelector('#runPlace b').textContent; if (run.state === 'running') out.push([t, run.at, place, parseInt(shown, 10), performance.now()]);
      requestAnimationFrame(tick);
    }; tick();
  }));
  assert.equal(seen.state, 'done', `${view}: at the bottom (${seen.frames} pictures in ${seen.took} ms, ${seen.t} s on the clock)`);
  const early = seen.out.filter((o) => o[0] < 9), wrong = seen.out.filter((o, i) => i > 3 && o[3] !== o[2] && !seen.out.slice(0, i + 1).some((q, j) => q[2] === o[3] && (i - j <= 12 || o[4] - q[4] < 500)));   // (the place is written four times a second, however many pictures that is)
  assert.ok(early.length && early.at(-1)[2] === 6, 'they set off without you'); assert.equal(wrong.length, 0, `${view}: ${JSON.stringify(wrong.slice(0, 4))}`); assert.ok(new Set(seen.out.map((o) => o[3])).size >= 3 && seen.out.at(-1)[3] === 1, 'past them, to the front');
  console.log(`${view}: ${trail}, places shown ${[...new Set(seen.out.map((o) => o[3]))].join(' ')}, ${seen.t.toFixed(2)} s, ${seen.frames} pictures in ${seen.took} ms`);
  await page.waitForFunction(() => window.__shown(document.getElementById('result')) && document.querySelector('#resGroup li'), null, { timeout: 20000 }); await page.waitForTimeout(400); await shot('result');
  const rows = await page.evaluate(() => [...document.querySelectorAll('#resGroup li')].map((l) => [l.querySelector('.n').textContent, l.querySelector('.who').textContent.trim(), l.querySelector('.t').textContent, l.classList.contains('me')]));
  assert.equal(rows.length, 6); assert.deepEqual(rows.map((r) => +r[0]), [1, 2, 3, 4, 5, 6]); for (let i = 1; i < 6; i++) assert.ok(secs(rows[i][2]) >= secs(rows[i - 1][2]));
  for (const [n, t] of seen.field) assert.ok(rows.some((r) => r[1] === n && Math.abs(secs(r[2]) - t) < 0.011), `${n} ${t}`);
  // each split was called out under the clock, with the place and the gap, and the card shows what every part took
  assert.ok(seen.places >= 1 && seen.splits.length === seen.places, `${view}: ${JSON.stringify(seen.splits)}`); seen.splits.forEach(([t, fits], i) => { assert.ok(t.startsWith(`Split ${i + 1}`) && /\d(st|nd|rd|th)[−+]\d+\.\d+on the (first|next)$/.test(t), t); assert.ok(fits, `${view}: ${t} fits in the box`); });
  const parts = await page.evaluate(() => [...document.querySelectorAll('#resParts .parts > div')].map((e) => [parseFloat(e.querySelector('b').textContent), e.querySelector('em').textContent, e.scrollWidth <= e.clientWidth + 1])); assert.equal(parts.length, seen.places + 1); assert.ok(Math.abs(parts.reduce((a, p) => a + p[0], 0) - seen.t) < 0.3, JSON.stringify(parts)); assert.ok(parts.every((p) => /^[−+]\d/.test(p[1]) && p[2]));
  const mine = rows.findIndex((r) => r[3]), stats = await page.evaluate(() => { const p = window.__dirtline.progress.stats; return [p.races, p.racePodiums, p.raceWins]; });
  assert.equal(mine, 0); assert.deepEqual(stats, [1, 1, 1]); assert.match(await page.textContent('#resKind'), /1st|won/i);
  // every button of the card: brought into sight if the card scrolls, then on screen and on top
  for (const id of ['resChallenge', 'resAgain', 'resRace', 'resReplay', 'resClose']) assert.deepEqual(await page.evaluate((id) => { const e = document.getElementById(id); document.getElementById('unlock')?.remove(); e.scrollIntoView({ block: 'center' }); return window.__probe(e); }, id), [], `${view}: ${id}`);
  // a card longer than the screen stays on it, and the stick is gone the moment the card is there (fading out it still took the taps)
  const long = await page.evaluate(() => { const r = document.getElementById('result'), q = document.getElementById('stick').getBoundingClientRect(), more = document.createElement('div'); more.style.height = '1500px'; r.append(more); r.classList.add('hide'); void r.offsetWidth; r.classList.remove('hide'); const b = r.getBoundingClientRect(), e = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); more.remove(); return [b.top >= 0, b.bottom <= innerHeight, !(e && e.closest('#touch'))]; }); assert.deepEqual(long, [true, true, true], view);
  assert.equal(await page.textContent('#resRace'), 'Against the clock'); await page.tap('#resRace');
  await page.waitForFunction(() => { const d = window.__dirtline; return d.ride.run && d.ride.run.state === 'ready' && !d.field.on; }, null, { timeout: 20000 }); assert.ok(!(await page.evaluate(() => window.__shown(document.getElementById('runPlace')))));
  // against the clock you have the line of your best run in front of you (src/trace.js), on the ground, from close by to far ahead; and it can be turned off
  // (this rider hopped down the trail above: a run ridden properly takes the place of that one)
  await page.waitForFunction(() => window.__dirtline.ride.run.state === 'running', null, { timeout: 40000 });
  await page.evaluate(() => { const d = window.__dirtline, P = d.ride.run.route.pts, g = []; let left = 0; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], l = Math.hypot(b.x - a.x, b.z - a.z); for (; left < l; left += 0.9) { const x = a.x + (b.x - a.x) * left / l, z = a.z + (b.z - a.z) * left / l; g.push(x, d.world.height(x, z) ?? 0, z, 0); } left -= l; } d.ride.run.ghostData = g; });
  const line = await page.waitForFunction(() => { const d = window.__dirtline, L = d.line; if (!L.mesh.visible || d.ride.run.state !== 'running') return null; const P = L.mesh.position; let off = 0; for (let i = 0; i < L.seen.length * 2; i++) off = Math.max(off, Math.abs(L.pos[i * 3 + 1] + P.y - d.world.height(L.pos[i * 3] + P.x, L.pos[i * 3 + 2] + P.z))); return { n: L.seen.length, from: L.seen[0].d, to: L.seen.at(-1).d, off, flown: L.seen.some((q) => q.p.up) }; }, null, { timeout: 40000 }).then((h) => h.jsonValue());
  assert.ok(line.n > 40 && line.from < 4 && line.to > 40, `${view}: ${JSON.stringify(line)}`); if (!line.flown) assert.ok(line.off < 0.3, `on the ground: ${line.off}`);
  // the ghost of that run rides ahead: whose it is stands over it as soon as it is a few metres off
  await page.waitForFunction(() => { const d = window.__dirtline, t = document.querySelector('.rtag.ghost'), b = d.bike.p, g = d.ghost.position; return d.ghost.visible && t && t.style.display === '' && /^Your best/.test(t.textContent) && Math.hypot(g.x - b.x, g.z - b.z) > 3.5; }, null, { timeout: 40000 });
  await page.evaluate(() => document.querySelector('[data-set="line"] [data-v="0"]').click()); await page.waitForFunction(() => !window.__dirtline.line.mesh.visible, null, { timeout: 20000 }); await page.evaluate(() => document.querySelector('[data-set="line"] [data-v="1"]').click()); await page.waitForFunction(() => window.__dirtline.line.mesh.visible, null, { timeout: 20000 });
  await ctx.close();
}
try {
  await Promise.all([race('portrait'), race('landscape')]);
  assert.deepEqual(errors, []); console.log('race smoke OK');
} finally {
  await browser.close(); srv.close();
}
