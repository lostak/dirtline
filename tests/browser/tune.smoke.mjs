// Music in the real game (offline, Whistler on the synthetic mountainside), on a computer and a phone: off until you switch it on in Settings, then the trail's tune is
// really heard, louder on Full than on Soft, from the top as the clock starts, and gone again when it is switched off. Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), SHOT = process.env.SHOT, errors = [], browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
async function view(v) {
  const { page, ctx } = await boot(browser, origin, v, WHISTLER, errors, { renderEvery: 8, sound: '1' }); await page.waitForFunction(() => window.__dirtline.ride.listed && window.__dirtline.ride.listed.length, null, { timeout: 40000 });
  const set = async (n) => { await page.evaluate(() => { if (document.getElementById('settings').classList.contains('hide')) document.getElementById('bSettings').click(); }); const at = `[data-set="music"] [data-v="${n}"]`; await page.locator(at).scrollIntoViewIfNeeded(); assert.deepEqual(await page.evaluate((s) => window.__probe(s), at), []); if (SHOT) await page.screenshot({ path: `${SHOT}/tune-${v}-${n}.png` }); await page.click(at); await page.evaluate(() => document.querySelector('#settings [data-close]').click()); };
  // the loudest it gets in so many seconds while you ride at speed
  const heard = (secs) => page.evaluate((secs) => new Promise((done) => { const d = window.__dirtline, b = d.band, a = b.c.createAnalyser(), D = new Float32Array(a.fftSize = 2048); b.out.connect(a); let q = 0, n = 0; const end = performance.now() + secs * 1000, go = () => { d.bike.speed = 12; a.getFloatTimeDomainData(D); for (const x of D) q += x * x; n += D.length; if (performance.now() < end) requestAnimationFrame(go); else { b.out.disconnect(a); done(Math.sqrt(q / n)); } }; go(); }), secs);
  await page.keyboard.press('w'); await page.waitForTimeout(800); assert.equal(await page.evaluate(() => !!window.__dirtline.band), false, 'off at first');
  await set(2); await page.waitForFunction(() => window.__dirtline.band && window.__dirtline.band.tune && window.__dirtline.band.step > 4, null, { timeout: 15000 }); const name = await page.evaluate(() => window.__dirtline.band.tune.name); assert.ok(name); await page.evaluate(() => { Object.defineProperty(window.__dirtline.bike, 'speed', { get: () => 12, set() {}, configurable: true, enumerable: true }); }); await page.waitForFunction(() => window.__dirtline.band.now && window.__dirtline.band.now.layers >= 3, null, { timeout: 30000 }); await page.waitForTimeout(1500); const full = await heard(4); assert.ok(full > 0.01, `full ${full}`);
  await set(1); await page.waitForTimeout(1200); const soft = await heard(4); assert.ok(soft > 0.003 && soft < full * 0.85, `soft ${soft} of ${full}`);
  await page.evaluate(() => Object.defineProperty(window.__dirtline.bike, 'speed', { value: 0, writable: true, configurable: true, enumerable: true }));
  // the clock starts: from the top, and that trail's own
  const run = await page.evaluate(() => { const d = window.__dirtline, r = d.ride.listed.find((t) => t.kind === 'mtb' && t.name && t.statsOk && t.len > 500 && t.name !== d.band.tune.name); window.__r = r; d.rideTrail(r); return r.name; });
  await page.waitForFunction(() => { const R = window.__dirtline.ride.run; return R && R.route === window.__r && R.state === 'ready' && !window.__dirtline.ride.hold; }, null, { timeout: 60000 }); await page.evaluate(() => window.__through());
  await page.waitForFunction((n) => { const d = window.__dirtline; return d.ride.run && d.ride.run.state === 'running' && d.band.tune.name === n; }, run, { timeout: 15000 }); const at = await page.evaluate(() => [window.__dirtline.band.step * 15 / window.__dirtline.band.tune.bpm, window.__dirtline.ride.run.t]); assert.ok(at[0] < at[1] + 3, `from the top: ${at}`);
  await set(0); await page.waitForFunction(() => !window.__dirtline.band, null, { timeout: 10000 }); console.log(`${v}: ${name}, then ${run}; full ${full.toFixed(3)}, soft ${soft.toFixed(3)}`); await ctx.close();
}
for (const v of (process.env.VIEWS || 'desktop,portrait').split(',')) await view(v); assert.deepEqual(errors, []); console.log('tune ok'); await browser.close(); srv.close();
