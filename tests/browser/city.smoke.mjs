// The city downhill in the real game (offline: Genoa's lines on a made-up hillside, no houses), on a computer and a phone: the lines are on the list, the lane lies paved under you, its steps
// are felt and its walls are solid, the way down it is free, and you ride it. SHOT=<folder> saves pictures. Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot } from './harness.mjs';

const { srv, origin } = await serve(), SHOT = process.env.SHOT, errors = [], browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
async function view(v) {
  const { page, ctx } = await boot(browser, origin, v, '?at=44.42420,8.93770&n=Genoa&s=genoa&autostart=1', errors, { renderEvery: SHOT ? 1 : 8 });
  await page.waitForFunction(() => window.__dirtline.ride.listed && window.__dirtline.ride.listed.length && window.__dirtline.world.lanes, null, { timeout: 60000 });
  const have = await page.evaluate(async () => { const d = window.__dirtline, { CITY } = await import('/src/city.js'), W = d.world; W.laid = true; W.lanes.stand(); return { lines: CITY.genoa.map((c) => d.ride.listed.filter((r) => r.name === c.name && r.kind === 'mtb').length), lanes: W.lanes.list.length, walls: W.lanes.walls.length }; });
  assert.deepEqual(have.lines, [1, 1]); assert.equal(have.lanes, 2); assert.ok(have.walls > 60, `${have.walls} walls`);
  // stood on the long flight under the Porta delle Chiappe
  await page.evaluate(async () => { const d = window.__dirtline, { pointAt } = await import('/src/trails.js'), t = d.world.lanes.list[0], p = pointAt(t.pts, 330); d.ride.run = null; window.__t = t; window.__at = (s) => pointAt(t.pts, s); d.together.h.teleport(p.x, p.z, Math.atan2(-p.dx, -p.dz)); });
  await page.waitForFunction(() => { const L = window.__dirtline.world.lanes.parts.filter((p) => p.t === window.__t && p.a < 380 && p.b > 292); return L.length >= 2 && L.every((p) => p.mesh && !p.old); }, null, { timeout: 60000 });
  const r = await page.evaluate(async () => {
    const d = window.__dirtline, W = d.world, M = await import('/src/lane.js'), T = await import('/vendor/three.module.min.js'), L = M.LANE, out = { plank: W.onWood(window.__at(270).x, window.__at(270).z) && W.features.height(window.__at(270).x, window.__at(270).z) > 0.7, off: 0, n: 0, steps: 0, hit: 0, wall: 0, walls: 0, seat: 0 }, ray = new T.Raycaster(), meshes = W.lanes.parts.filter((p) => p.mesh).map((p) => p.mesh);
    for (let s = 292; s < 380; s += 1.1) { const p = window.__at(s), y = W.height(p.x, p.z), u = W.surface(p.x, p.z); out.n++; if (u.paved && u.onTrail && u.bumps && u.bumps.stair) out.steps++; if (W.treeHit(p.x, y + 0.6, p.z)) out.hit++; ray.set(new T.Vector3(p.x, y + 1.2, p.z), new T.Vector3(0, -1, 0)); const q = ray.intersectObjects(meshes)[0]; const off = q ? Math.abs(q.point.y - y - L.LIFT - L.RISE / 2) : 9; if (off > out.off) { out.off = off; out.at = s; } }
    for (const w of W.lanes.walls) for (const a of w.at.slice(1, -1)) if (W.terrain.has(a.x, a.z)) { out.walls++; if (W.lanes.hit(a.x + a.ox * 0.17, W.height(a.x, a.z) + 0.8, a.z + a.oz * 0.17)) out.wall++; } return out;
  });
  assert.equal(r.steps, r.n, 'in steps all the way'); assert.ok(r.off < 0.09, `the stones lie ${r.off} m off the tyres at ${r.at}`); assert.ok(r.plank, 'a ramp of planks stands on the steps'); assert.equal(r.hit, 0, 'nothing stands in the lane'); assert.ok(r.walls > 40); assert.equal(r.wall, r.walls, 'every wall is solid'); if (SHOT) { await page.waitForTimeout(4000); await page.screenshot({ path: `${SHOT}/city-${v}.png` }); }
  // and people sit on the walls by the ramps, on top of them
  await page.waitForFunction(() => { const d = window.__dirtline, F = d.world.lanes.folk || []; return F.length >= 3; }, null, { timeout: 60000 }); const sat = await page.evaluate(() => { const W = window.__dirtline.world; return W.lanes.folk.map((p) => p.top - W.height(p.x, p.z)); }); assert.ok(sat.every((h) => h > 1 && h < 4), sat.map((h) => h.toFixed(1)).join());
  // and down it
  const s0 = await page.evaluate(() => { const b = window.__dirtline.bike, p = window.__at(330); window.__went = () => Math.hypot(b.p.x - p.x, b.p.z - p.z); return window.__went(); }); assert.ok(s0 < 3);
  if (v === 'desktop') await page.keyboard.down('w'); await page.waitForFunction((v) => { const d = window.__dirtline; if (v !== 'desktop' && d.bike.speed < 2) { const p = window.__at(330); d.bike.v.x = p.dx * 3; d.bike.v.z = p.dz * 3; } return window.__went() > 8 && !d.bike.crashed; }, v, { timeout: 30000 }); if (v === 'desktop') await page.keyboard.up('w');
  console.log(`${v}: ${have.walls} walls, stones within ${(r.off * 100).toFixed(1)} cm`); await ctx.close();
}
await Promise.all((process.env.VIEWS || 'desktop,portrait').split(',').map(view)); assert.deepEqual(errors, []); console.log('city ok'); await browser.close(); srv.close();
