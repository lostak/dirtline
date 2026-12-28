// Finale in the real page, on a phone: the olive groves come before the woods are planted, only olive trees stand in them, the terraces' walls are
// built and stop a bike but leave every trail free; every shader compiles; a park without any never loads the code. And a graveyard.
// Run: node tests/browser/grove.smoke.mjs   (SHOT=dir keeps a picture)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, serve, boot, HILL, WHISTLER } from './harness.mjs';

Object.assign(HILL, { top: 6500, fall: 1.5 });   // 22 in 100: steep enough for terraces
const P = JSON.parse(readFileSync(new URL('../../data/trails/finale.json', import.meta.url), 'utf8')), FINALE = `?at=${P.lat},${P.lon}&n=Finale%20Ligure&s=finale`;
const { srv, origin } = await serve(), browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), errors = [], SHOT = process.env.SHOT;
try {
  const { page, ctx } = await boot(browser, origin, 'portrait', FINALE, errors, { season: 'summer', renderEvery: SHOT ? 1 : 6 }); await page.waitForFunction(() => window.__dirtline.world.groves, null, { timeout: 30000 });
  await page.evaluate(() => window.__dirtline.together.h.teleport(-3276.83, 2685.02, 0.08));
  await page.waitForFunction(() => { const w = window.__dirtline.world, g = w.groves; return g.mesh && !g.work && !g.wait && Math.hypot(g.here[0] + 3276, g.here[1] - 2685) < 30 && [...w.forest.chunks.values()].filter((c) => { for (let k = 4; k < c.trees.length; k += 5) if (c.trees[k] === 5) return true; return false; }).length > 3; }, null, { timeout: 60000 });
  const seen = await page.evaluate(() => {
    const w = window.__dirtline.world, g = w.groves; let olives = 0, others = 0; for (const c of w.forest.chunks.values()) for (let k = 0; k < c.trees.length; k += 5) { const on = g.on(c.trees[k], c.trees[k + 2]); if (c.trees[k + 4] === 5) { olives += on ? 1 : 0; if (!on) others++; } else if (on) others++; }
    const walls = new Set([...g.stones.values()].flat()); let blocked = 0, met = 0, n = 0; for (const [ax, az, bx, bz] of walls) if (g.hit((ax + bx) / 2, w.ground((ax + bx) / 2, (az + bz) / 2) + 0.05, (az + bz) / 2)) met++;
    for (const t of w.trails) if (t.kind !== 'run') for (const p of t.pts) if (Math.hypot(p.x + 3276, p.z - 2685) < 80) { n++; if (g.hit(p.x, w.ground(p.x, p.z), p.z)) blocked++; }
    return { olives, others, walls: walls.size, met, n, blocked, tris: g.mesh.geometry.attributes.position.count / 3, fields: g.fields.length };
  });
  assert.ok(seen.olives > 20 && seen.fields > 150, JSON.stringify(seen)); assert.equal(seen.others, 0, 'only olive trees in a grove'); assert.ok(seen.walls > 40 && seen.met > seen.walls * 0.95, JSON.stringify(seen)); assert.ok(seen.n > 10); assert.equal(seen.blocked, 0, 'no wall across a trail'); assert.ok(seen.tris < 30000);
  await page.waitForTimeout(SHOT ? 4000 : 1200); if (SHOT) await page.screenshot({ path: `${SHOT}/grove.png` }); await ctx.close();
  const S = await boot(browser, origin, 'portrait', WHISTLER, errors, { season: 'summer', renderEvery: 6 }); await S.page.waitForTimeout(2500);
  assert.equal(await S.page.evaluate(() => performance.getEntriesByType('resource').some((r) => /graves\.js|data\/groves/.test(r.name))), false, 'no groves and no graveyard, no code for them');
  // a graveyard of the map's (src/graves.js) laid across his way: its stones are drawn and stop him, his trail stays free, the grass is cut there and no bush on a grave
  const yard = await S.page.evaluate(async () => {
    const d = window.__dirtline, w = d.world, b = d.bike.p, sq = [[0, 0], [9, 0], [9, 9], [0, 9], [0, 0]]; await w.laidGraves([{ landuse: { extent: 4096, features: [{ type: 3, tags: { class: 'cemetery' }, geom: [sq] }] }, at: { z: 14, x: 0, y: 0 } }]); const g = w.graves; if (!g) return null;
    g.set([{ id: 7, ring: [[-35, -45], [35, -45], [35, 35], [-35, 35]].map(([x, z]) => [b.x + x, b.z + z]), open: [false, false, false, false] }]); let drawn = 0;
    for (let i = 0; i < 600 && !drawn; i++) { if (g.mesh && !g.work && !g.wait) { g.mesh.frustumCulled = false; g.mesh.onAfterRender = () => { drawn++; }; } await new Promise((r) => setTimeout(r, 50)); }
    const all = new Set([...g.stones.values()].flat()); let met = 0, blocked = 0, n = 0; for (const [ax, az, bx, bz] of all) { const x = (ax + bx) / 2, z = (az + bz) / 2; if (g.hit(x, w.ground(x, z) + 0.05, z)) met++; }
    for (const t of w.trails) if (t.kind !== 'run') for (const p of t.pts) if (Math.hypot(p.x - b.x, p.z - b.z) < 40) { n++; if (g.hit(p.x, w.ground(p.x, p.z), p.z)) blocked++; }
    return { drawn: drawn > 0, stones: all.size, met, n, blocked, tris: g.mesh ? g.mesh.geometry.attributes.position.count / 3 : 0, mown: w.graves.mown(b.x + 20, b.z + 5) };
  });
  assert.ok(yard && yard.drawn && yard.stones > 40 && yard.met > yard.stones * 0.95 && yard.n > 3 && yard.mown, JSON.stringify(yard)); assert.equal(yard.blocked, 0, 'no stone on a trail'); assert.ok(yard.tris > 2000 && yard.tris < 120000, JSON.stringify(yard)); await S.ctx.close();
  assert.deepEqual(errors, []); console.log('grove smoke OK', JSON.stringify(seen), JSON.stringify(yard));
} finally { await browser.close(); srv.close(); }
