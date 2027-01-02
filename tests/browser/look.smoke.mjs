// The viewpoints in the real game (offline, Whistler on the synthetic mountainside), on a computer and a phone: benches stand where the views are, with no tree before them;
// stopping at one finds it, once; Look round takes the camera over the view and back, and any control ends it; the map shows them. SHOT=<folder> saves pictures. Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), SHOT = process.env.SHOT, errors = [], browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
async function view(v) {
  const { page, ctx } = await boot(browser, origin, v, WHISTLER, errors, { renderEvery: SHOT ? 1 : 8 }), shot = (n) => SHOT && page.screenshot({ path: `${SHOT}/look-${v}-${n}.png` });
  await page.waitForFunction(() => window.__dirtline.ride.listed && window.__dirtline.ride.listed.length, null, { timeout: 40000 });
  // (the map's servers are not there: their answer, with nothing by the way in it)
  await page.evaluate(async () => { const W = window.__dirtline.world; for (let i = 0; i < 20 && !W.wayside; i++) await W.stoodWayside([{ poi: { extent: 4096, features: [] }, at: { z: 14, x: 0, y: 0 } }]); W.wayside.set([]); (await import('/src/lookout.js')).VIEWS.LEAST = 1; W.laid = true; });   // (a made-up mountain with plain land round it: a modest view will do)
  await page.waitForFunction(() => window.__dirtline.world.looks, null, { timeout: 60000 });
  const s = await page.evaluate(async () => {
    const d = window.__dirtline, W = d.world, M = await import('/src/lookout.js'), L = W.looks, B = W.bstore, h = (x, z) => (B.has(x, z) ? B.ground(x, z) : null), score = L.map((o) => M.viewFrom(o.x, o.z, h).score);
    const apart = Math.min(...L.flatMap((a) => L.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.z - b.z)))), off = L.map((o) => W.trailEdge(o.x, o.z)), stood = L.filter((o) => W.wayside.list.some((a) => a.kind === 'view' && a.id === o.id)).length; return { n: L.length, score, apart, off, stood };
  }); assert.ok(s.n >= 1, 'there are some'); assert.equal(s.stood, s.n, 'a bench at each'); assert.ok(s.score.every((q) => q > 0.8), s.score.join()); assert.ok(s.n < 2 || s.apart > 420); assert.ok(s.off.every((m) => m == null || m > 1), `clear of the trails: ${s.off}`);
  // you stop beside the nearest
  const held = await page.evaluate(() => {
    const d = window.__dirtline, L = [...d.world.looks].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)), o = L[0]; window.__o = o; window.__hold = setInterval(() => { const b = d.bike, k = window.__away || 4; d.ride.run = null; b.crashed = 0; b.p.x = o.x - o.dx * k; b.p.z = o.z - o.dz * k; b.p.y = d.world.height(b.p.x, b.p.z); b.v.x = b.v.y = b.v.z = 0; b.speed = 0; b.yaw = Math.atan2(-o.dx, -o.dz); }, 10); return d.world.looks.length;
  });
  await page.waitForFunction(() => window.__dirtline.lookAt === window.__o && !document.getElementById('again').classList.contains('hide'), null, { timeout: 20000 });
  const say = await page.evaluate(() => [document.getElementById('toast').textContent, document.getElementById('againText').textContent, document.getElementById('againDo').textContent, localStorage.getItem('dirtline:views')]); assert.equal(say[0], held === 1 ? 'Every viewpoint here found: 1 of 1' : `Viewpoint found: 1 of ${held}`); assert.deepEqual(say.slice(1, 3), ['Viewpoint', 'Look round']); assert.equal(JSON.parse(say[3]).length, 1);
  await page.waitForTimeout(SHOT ? 9000 : 300); await shot('bench'); const inside = await page.evaluate(() => { const r = document.getElementById('again').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }); assert.ok(inside);
  // trees: none in the way
  const trees = await page.evaluate(() => { const W = window.__dirtline.world, o = window.__o; let n = 0; for (let d = 5; d < 14; d += 1.5) for (let a = -0.3; a <= 0.3; a += 0.1) { const c = Math.cos(a), q = Math.sin(a), x = o.x + (o.dx * c + o.dz * q) * d, z = o.z + (o.dz * c - o.dx * q) * d; if (W.treeHit(x, W.ground(x, z) + 1, z)) n++; } return n; }); assert.equal(trees, 0);
  const cam = () => page.evaluate(() => { const c = window.__dirtline.camera, e = c.matrixWorld.elements, o = window.__o; return { along: -(e[8] * o.dx + e[10] * o.dz) / Math.hypot(e[8], e[10]), d: Math.hypot(c.position.x - o.x, c.position.z - o.z), up: c.position.y - window.__dirtline.world.ground(c.position.x, c.position.z), looking: document.body.classList.contains('looking'), pan: !!window.__dirtline.pan }; });
  if (v === 'desktop') await page.keyboard.press('z'); else await page.evaluate(() => document.getElementById('againGo').click());
  await page.waitForFunction(() => window.__dirtline.pan); await page.evaluate(() => { window.__dirtline.pan.t = 5; }); await page.waitForFunction(() => { const d = window.__dirtline, e = d.camera.matrixWorld.elements, o = window.__o; if (d.pan && d.pan.t > 10) d.pan.t = 5; return -(e[8] * o.dx + e[10] * o.dz) / Math.hypot(e[8], e[10]) > 0.8; }, null, { timeout: 30000 });   // (drawn, however slow the machine) const c = await cam(); assert.ok(c.looking && c.pan); assert.ok(c.along > 0.8, `along the view: ${c.along}`); assert.ok(c.d < 5 && c.up > 1.2, `by the bench and above the ground: ${c.d}, ${c.up}`); await shot('round');
  await page.waitForFunction(() => { const e = document.getElementById('speedo'); return Number(getComputedStyle(e).opacity) < 0.1 || Number(getComputedStyle(e.parentElement).opacity) < 0.1; }, null, { timeout: 15000 });   // (nothing stands before the view: it fades in half a second)
  // a control ends it, and it is not offered again until you come back
  if (v === 'desktop') { await page.keyboard.down('w'); await page.waitForFunction(() => !window.__dirtline.pan, null, { timeout: 5000 }); await page.keyboard.up('w'); } else { await page.evaluate(() => dispatchEvent(new PointerEvent('pointerdown'))); await page.waitForFunction(() => !window.__dirtline.pan, null, { timeout: 5000 }); }
  await page.waitForTimeout(400); const b = await cam(); assert.ok(!b.looking && !b.pan); assert.ok(await page.evaluate(() => document.getElementById('again').classList.contains('hide')));
  await page.evaluate(() => { window.__away = 30; }); await page.waitForFunction(() => !window.__dirtline.lookAt); await page.evaluate(() => { window.__away = 4; document.getElementById('toast').textContent = ''; }); await page.waitForFunction(() => window.__dirtline.lookAt && !document.getElementById('again').classList.contains('hide')); assert.equal(await page.evaluate(() => document.getElementById('toast').textContent), '', 'found once');
  // it ends by itself too
  await page.evaluate(() => document.getElementById('againGo').click()); await page.waitForFunction(() => window.__dirtline.pan); await page.evaluate(() => { window.__dirtline.pan.t = 15.8; }); await page.waitForFunction(() => !window.__dirtline.pan, null, { timeout: 8000 });
  await page.evaluate(() => { clearInterval(window.__hold); }); if (v === 'desktop') await page.keyboard.press('m'); else await page.evaluate(() => document.getElementById('mini').click());
  await page.waitForFunction(() => window.__dirtline.tmap && window.__dirtline.tmap.isOpen, null, { timeout: 8000 }); const on = await page.evaluate(() => window.__dirtline.tmap.views.map((o) => o.found)); assert.equal(on.length, held); assert.equal(on.filter(Boolean).length, 1); await page.waitForTimeout(300); await shot('map');
  console.log(`${v}: ${s.n} viewpoints, views ${s.score.map((q) => q.toFixed(1)).join(' ')}`); await ctx.close();
}
await Promise.all((process.env.VIEWS || 'desktop,portrait').split(',').map(view)); assert.deepEqual(errors, []); console.log('look ok'); await browser.close(); srv.close();
