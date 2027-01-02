// What the sky has in it beside the birds (src/skylife.js), in the real game on a phone (offline, Whistler on the synthetic mountainside): paragliders over a
// mountain high enough, each where the numbers have it, and none at night; a rainbow opposite the sun once rain has given way to sun; a shooting star by night.
// All of it is drawn without an error from the graphics chip, and what isn't in the sky costs no draw call. Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), errors = [], browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const { page, ctx } = await boot(browser, origin, 'portrait', WHISTLER, errors, { renderEvery: 2 }); page.on('console', (m) => { if (/Shader Error|WebGL.*(error|invalid)/i.test(m.text())) errors.push(m.text().slice(0, 400)); });
  await page.waitForFunction(() => window.__dirtline.skyLife, null, { timeout: 30000 });
  const light = (v) => page.evaluate((v) => { const d = window.__dirtline; d.settings.light = v; d.setLight(d.ride.place); }, v), frames = (n) => page.evaluate((n) => new Promise((ok) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : ok()); f(); }), n);
  const built = (k) => page.waitForFunction((k) => { const d = window.__dirtline, m = d.skyLife[k].material, p = d.stage.renderer.properties.get(m).currentProgram; return p && p.isReady(); }, k, { timeout: 30000 });
  // day: wings over a mountain
  await light('day'); await frames(4);
  await page.evaluate(() => { const L = window.__dirtline.skyLife, was = L.glide.bind(L); L.plans.clear(); L.glide = (e) => was({ ...e, lat: 46.2, lon: 6.8, much: 1, ground: (x, z) => 1400 + 500 * Math.sin(x / 900) * Math.cos(z / 1100) }); }); await page.waitForFunction(() => window.__dirtline.skyLife.show.length > 1, null, { timeout: 20000 }); await built('wings');
  const g = await page.evaluate(() => { const L = window.__dirtline.skyLife, a = L.wings.instanceMatrix.array; return { n: L.wings.count, show: L.show.length, off: Math.max(...L.show.map((s, i) => Math.hypot(a[i * 16 + 12] - s.x, a[i * 16 + 13] - s.y, a[i * 16 + 14] - s.z))) }; }); assert.equal(g.n, g.show); assert.ok(g.off < 0.01, `${g.off}`);
  // after the rain
  await light('rain'); await page.waitForFunction(() => window.__dirtline.skyLife.rain === 0, null, { timeout: 10000 }); await frames(3); assert.deepEqual(await page.evaluate(() => { const L = window.__dirtline.skyLife; return [L.wings.visible, L.bow.visible]; }), [false, false]);
  await light('golden'); await page.waitForFunction(() => window.__dirtline.skyLife.bow.material.uniforms.k.value > 0.5, null, { timeout: 40000 }); await built('bow'); await frames(4);
  const b = await page.evaluate(() => { const d = window.__dirtline, L = d.skyLife, s = d.stage.sunDir, c = d.stage.camera.position, v = L.bow.position.clone().sub(c).normalize(); return { on: L.bow.visible, facing: v.x * s.x + v.y * s.y + v.z * s.z }; }); assert.ok(b.on && b.facing < -0.999, JSON.stringify(b));
  // night: the next one is now
  await light('night'); await page.evaluate(() => { const L = window.__dirtline.skyLife, was = L.meteors.bind(L); L.meteors = (e) => { L.met = { n: Math.floor(e.secs / 3), key: e.key, m: { at: e.secs - 0.5, lasts: 0.9, a: [0.6, 0.64, -0.48], b: [0.48, 0.6, -0.64], turn: Math.acos(0.979), bright: 0.8 } }; was(e); }; });
  await page.waitForFunction(() => { const L = window.__dirtline.skyLife; return L.streak.visible !== L.nearStreak.visible && !L.wings.visible && !L.bow.visible; }, null, { timeout: 20000 }); await built('streak'); await frames(4);
  await light('day'); await frames(6); assert.deepEqual(await page.evaluate(() => { const L = window.__dirtline.skyLife; return [L.streak.visible, L.nearStreak.visible]; }), [false, false]);
  await ctx.close(); assert.deepEqual(errors, []); console.log(`sky smoke ok: ${g.n} paragliders`);
} finally { await browser.close(); srv.close(); }
