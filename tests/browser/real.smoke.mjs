// A ride you did for real (src/realride.js, src/realui.js) in the whole game: its file opened beside the globe, the trails you rode with your times, that ride
// raced, a stretch that is on no map built, and the list of your rides. On a computer and on a phone. Run: node tests/browser/real.smoke.mjs [folder for pictures]
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';
const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [], shots = process.argv[2], shot = async (p, n) => { if (shots) await p.screenshot({ path: `${shots}/real-${n}.jpg`, type: 'jpeg', quality: 88 }); };
const until = (p, f, a, ms = 60000) => p.waitForFunction(f, a, { timeout: ms }), rides = (p) => until(p, () => { const d = window.__dirtline; return d && d.ride && !d.ride.hold && d.bike && document.getElementById('loading').classList.contains('hide'); });
const part = async (kind) => {
  const { page: p, ctx } = await boot(browser, origin, kind, WHISTLER, errors, { renderEvery: 6 }); await rides(p); await p.evaluate(() => document.getElementById('tutSkip')?.click());
  // the file: down a trail that is mapped at 6 m/s, up again, and down where there is none
  const made = await p.evaluate(() => {
    const d = window.__dirtline, r = d.ride.listed.filter((o) => o.kind === 'mtb' && o.len > 500 && o.len < 3500).sort((a, b) => b.len - a.len)[0], F = d.ride.frame, out = []; let t = 1786726800; const high = (i, n) => 1500 - 200 * i / n, put = (x, z, e) => { const g = F.toGeo(x, z); out.push(`<trkpt lat="${g.lat}" lon="${g.lon}"><ele>${e}</ele><time>${new Date(t * 1000).toISOString()}</time></trkpt>`); };
    const along = (pts, v, top, low) => { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z)); const L = c.at(-1); let i = 1; for (let s = 0; s <= L; s += v) { while (i < pts.length - 1 && c[i] < s) i++; const k = Math.min(1, (s - c[i - 1]) / (c[i] - c[i - 1] || 1)); put(pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, pts[i - 1].z + (pts[i].z - pts[i - 1].z) * k, top + (low - top) * s / L); t++; } return L; };
    const a = r.pts[0], b = r.pts.at(-1), L = along(r.pts, 6, 1500, 1300); t += 30;
    // (a stretch of ground with no trail and no water near it)
    let free = null; for (let x = -2400; x < 2400 && !free; x += 150) for (let z = -2400; z < 2400 && !free; z += 150) { const P = Array.from({ length: 45 }, (_, i) => ({ x: x + i * 11, z: z + 30 * Math.sin(i / 6) })); if (P.every((q) => d.world.terrain.has(q.x, q.z) && !d.world.index.nearest(q.x, q.z, 30, () => true) && !d.world.water.wet(q.x, q.z) && !(d.world.buildings.index && d.world.buildings.index.at(q.x, q.z)))) free = P; }
    along([b, a], 4, 1300, 1500); if (free) { along([a, free[0]], 6, 1500, 1520); along(free, 5, 1520, 1440); } return { name: r.name, id: r.id, secs: (L - 15 - 2.5) / 6, gpx: `<gpx><trk><name>Saturday laps</name><trkseg>${out.join('')}</trkseg></trk></gpx>`, free: !!free };
  });
  assert.ok(made.free, 'there is free ground here');
  await p.setInputFiles('#realFile', { name: 'laps.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(made.gpx) });
  await until(p, () => !!window.__dirtline.ride && !!window.__dirtline.ride.place.real); await rides(p); await until(p, () => document.querySelectorAll('#trailList [data-real]').length > 0); await shot(p, `${kind}-list`);
  const rows = await p.evaluate(() => [...document.querySelectorAll('#trailList .trow')].map((e) => ({ name: e.querySelector('.nm').textContent, t: e.querySelector('.mt').textContent, off: e.dataset.off != null, h: e.offsetHeight }))), mine = rows.find((r) => r.name.startsWith(made.name)); assert.ok(mine, JSON.stringify(rows));
  const secs = (s) => { const [m, q] = s.split(':').map(Number); return m * 60 + q; }; assert.ok(Math.abs(secs(mine.t) - made.secs) < 2.5, `${mine.t} for ${made.secs.toFixed(1)} s`); assert.equal(rows.filter((r) => r.off).length, 1, JSON.stringify(rows)); assert.equal(new Set(rows.map((r) => r.h)).size, 1, 'one height for all');
  assert.match(await p.textContent('#trailList .realsay'), /^Saturday laps, .*2026\. You rode/);
  // the race: your real self rides beside you
  await p.evaluate((n) => [...document.querySelectorAll('#trailList [data-real]')].find((e) => e.querySelector('.nm').textContent.startsWith(n)).click(), made.name); await until(p, () => { const r = window.__dirtline.ride.run; return r && r.rival && r.rival.real; }); await rides(p);
  const R = await p.evaluate(() => { const r = window.__dirtline.ride.run; return { id: r.route.id, name: r.rival.name, t: r.rival.time, n: r.rival.ghost.length / 4, bad: [...r.rival.ghost].some((v) => !Number.isFinite(v)) }; }); assert.equal(R.id, made.id); assert.equal(R.name, 'Your real self'); assert.ok(!R.bad && Math.abs(R.n * 0.2 - R.t) < 0.6, JSON.stringify(R));
  // what is on no map is built, and then it is on the list
  await p.evaluate(() => { if (document.getElementById('trails').classList.contains('hide')) document.getElementById('bTrails').click(); document.getElementById('realTab').click(); }); await until(p, () => !!document.querySelector('#trailList [data-off]')); await p.evaluate(() => document.querySelector('#trailList [data-off]').click());
  await until(p, () => { const r = window.__dirtline.ride.run; return r && /^way\/drawn-/.test(r.route.id); }); await rides(p); const B = await p.evaluate(() => { const r = window.__dirtline.ride.run; return { name: r.route.name, rival: r.rival && r.rival.time }; }); assert.equal(B.name, 'Saturday laps'); assert.ok(B.rival > 88 && B.rival < 88 + 32, JSON.stringify(B));   // (some 500 m at 5 m/s, and what you rolled along before it)
  await shot(p, `${kind}-race`);
  await p.evaluate(() => { if (document.getElementById('trails').classList.contains('hide')) document.getElementById('bTrails').click(); document.getElementById('realTab').click(); }); await until(p, () => !document.querySelector('#trailList [data-off]') && document.querySelectorAll('#trailList [data-real]').length > 1);
  // back at the globe it is in the list, and opens from there
  await p.evaluate(() => document.querySelector('[data-tab="rides"]').click()); await until(p, () => document.querySelectorAll('#list [data-ride]').length === 1); assert.match(await p.textContent('#list [data-ride]'), /Saturday laps.*2026.*Whistler.*2 ways down/s);
  await p.evaluate(() => { document.getElementById('realForget').click(); }); assert.equal(await p.evaluate(() => document.querySelectorAll('#list [data-ride]').length), 1, 'asked once more'); await p.evaluate(() => document.getElementById('realForget').click()); assert.equal(await p.evaluate(() => document.querySelectorAll('#list [data-ride]').length), 0); assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('dirtline:rides')).length), 0);
  await ctx.close();
};
try { await Promise.all(['desktop', 'portrait'].map(part)); assert.deepEqual(errors, []); console.log('real: ok'); } finally { await browser.close(); srv.close(); }
