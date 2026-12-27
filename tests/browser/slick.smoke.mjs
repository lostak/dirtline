// Slickrock (src/slick-paint.js, src/slab.js) in the real page, at Moab as baked: its picture is painted and worn by the ground, the trail
// called Slickrock runs on bare rock, its jumps are humps of it, and the tyres have the grip of it.
// Run: node tests/browser/slick.smoke.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, serve, boot } from './harness.mjs';

const spot = JSON.parse(await readFile(new URL('../../data/trails/moab.json', import.meta.url), 'utf8'));
const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [], renderEvery = process.env.CI ? 8 : 2;
try {
  const { page: p, ctx } = await boot(browser, origin, 'portrait', `?at=${spot.lat.toFixed(5)},${spot.lon.toFixed(5)}&n=Moab&s=moab`, errors, { renderEvery });
  await p.waitForFunction(() => { const d = window.__dirtline; return !d.ride.hold && !d.paused(); }, null, { timeout: 60000 });
  await p.evaluate(() => { document.getElementById('tutSkip')?.click(); const d = window.__dirtline, t = window.__slick = d.world.index.trails.find((t) => t.name === 'Slickrock' && t.len > 300), i = t.pts.length >> 1; d.together.h.teleport(t.pts[i].x, t.pts[i].z, 0); });
  const painted = () => p.waitForFunction(async () => { const { slickTexture } = await import('/src/sward.js'), { SLAB_FACE } = await import('/src/slab.js'), t = slickTexture(); return SLAB_FACE.value === t && new Set(t.image.data.slice(0, 4000)).size > 40; }, null, { timeout: 90000 }); await painted();
  // the map of the rock round him is looked at a few cells a frame
  await p.waitForFunction(() => { const d = window.__dirtline, b = d.bike.p, W = d.world, near = window.__slick.pts.filter((q) => Math.hypot(q.x - b.x, q.z - b.z) < 60); let k = 0; for (const q of near) if (W.surface(q.x, q.z).slab) k++; window.__share = [k, near.length]; return near.length && k / near.length > 0.7; }, null, { timeout: 60000 });
  const r = await p.evaluate(() => { const d = window.__dirtline, W = d.world, F = W.featureList.filter((f) => W.ofStone(f)); return { share: window.__share, humps: F.length, all: W.featureList.length, slab: F.filter((f) => W.surface(f.x, f.z).slab).length }; });
  console.log(JSON.stringify(r)); assert.ok(r.humps > 3 && r.humps < r.all, `${r.humps} humps of rock of ${r.all}`); assert.ok(r.slab > r.humps * 0.8, `${r.slab} of them ride as rock`);
  assert.deepEqual(errors, []); await ctx.close();
} finally { await browser.close(); srv.close(); }
