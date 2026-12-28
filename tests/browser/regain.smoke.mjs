// The graphics are taken away in the real page, on a phone (src/regain.js): once for real (the browser's graphics process is crashed), and what was painted
// is still there afterwards; once more, and refused as Chrome does after a second crash: a note instead of a white page, the ride holds still,
// and the page opens anew at the same spot; and a page that is opened while there are none.
// Run: node tests/browser/regain.smoke.mjs   (SHOT=dir keeps pictures)
import assert from 'node:assert/strict';
import { chromium, serve, boot, setup, crash, WHISTLER } from './harness.mjs';
import { offPhone } from '../devicewords.mjs';

const { srv, origin } = await serve(), browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), errors = [], SHOT = process.env.SHOT;
const shot = (page, k) => SHOT && page.screenshot({ path: `${SHOT}/regain-${k}.png` });
// how much of the picture is the start gate's orange cloth, drawn now by the graphics card
const orange = (page) => page.evaluate(async () => {
  const d = window.__dirtline, r = d.renderer, T = await import('/vendor/three.module.min.js'), W = 200, H = 440, rt = new T.WebGLRenderTarget(W, H), px = new Uint8Array(W * H * 4), was = r.getRenderTarget();
  r.setRenderTarget(rt); r.render(d.scene, d.camera); r.readRenderTargetPixels(rt, 0, 0, W, H, px); r.setRenderTarget(was); rt.dispose(); let n = 0, lit = 0; for (let i = 0; i < px.length; i += 4) { if (px[i] > 60 && px[i] > px[i + 1] * 2 && px[i] > px[i + 2] * 4) n++; if (px[i] + px[i + 1] + px[i + 2] > 60) lit++; } return { n, lit };
});
const note = (page) => page.evaluate(() => { const g = document.getElementById('gone'), b = g.querySelector('.box').getBoundingClientRect(); return { up: !g.classList.contains('hide'), title: g.querySelector('h2').textContent, text: g.querySelector('p').textContent, button: !g.querySelector('button').classList.contains('hide'), in: b.top >= 0 && b.left >= 16 && b.right <= innerWidth - 16 && b.bottom <= innerHeight, top: document.elementFromPoint(innerWidth / 2, innerHeight - 60)?.closest('#gone') === g, canvas: getComputedStyle(document.getElementById('c')).visibility }; });
const up = (page) => page.waitForFunction(() => window.__dirtline?.mode === 'ride' && document.getElementById('gone').classList.contains('hide') && document.getElementById('c').style.visibility !== 'hidden', null, { timeout: 90000 });
try {
  const { page, ctx } = await boot(browser, origin, 'portrait', WHISTLER, errors, { quality: 'medium', once: true }); await page.waitForTimeout(2500);
  // for real
  const before = await orange(page); assert.ok(before.n > 1500, `the gate is in the picture: ${JSON.stringify(before)}`);
  await page.evaluate(() => { window.told = []; for (const k of ['webglcontextlost', 'webglcontextrestored']) document.getElementById('c').addEventListener(k, () => window.told.push(k)); });
  crash.near = true; const cdp = await browser.newBrowserCDPSession(); await cdp.send('Browser.crashGpuProcess').catch(() => {});
  await page.waitForFunction(() => window.told.length === 2, null, { timeout: 30000 }); await up(page); await page.waitForTimeout(1500);
  const after = await orange(page); await shot(page, 'once'); assert.ok(Math.abs(after.n - before.n) < before.n * 0.15, `the gate after the crash: ${after.n} px orange, ${before.n} before`); assert.ok(Math.abs(after.lit - before.lit) < before.lit * 0.1, `${after.lit} px lit, ${before.lit} before`);

  // again, and refused
  const at = await page.evaluate(() => {
    const d = window.__dirtline; d.together.h.teleport(d.bike.p.x + 12, d.bike.p.z + 9, 1.1); const get = HTMLCanvasElement.prototype.getContext; window.refuse = true;
    HTMLCanvasElement.prototype.getContext = function (k, ...a) { return window.refuse && /webgl/.test(k) && this.id !== 'c' ? null : get.call(this, k, ...a); };
    d.bike.v.x = 4; document.getElementById('c').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(); return new Promise((ok) => setTimeout(() => ok([d.bike.p.x, d.bike.p.z, d.bike.yaw]), 300));
  });
  assert.equal((await note(page)).canvas, 'hidden', 'no white canvas, from the start'); await page.waitForFunction(() => !document.getElementById('gone').classList.contains('hide'), null, { timeout: 8000 });
  const n = await note(page); await shot(page, 'note'); assert.equal(n.title, 'Getting the picture back'); assert.ok(n.in && n.top && !n.button, JSON.stringify(n)); assert.equal(offPhone(`${n.title}. ${n.text}`), null);
  await page.waitForTimeout(4500); assert.deepEqual(await page.evaluate(() => { const b = window.__dirtline.bike; return [b.p.x, b.p.z, b.yaw]; }), at, 'the ride holds still');
  await Promise.all([page.waitForNavigation({ timeout: 15000 }), page.evaluate(() => { window.refuse = false; })]); await up(page);
  const now = await page.evaluate(() => { const d = window.__dirtline; return { off: [d.bike.p.x, d.bike.p.z], yaw: d.bike.yaw, q: d.quality, set: JSON.parse(localStorage.getItem('dirtline:settings')).quality, left: sessionStorage.getItem('dirtline:stand') }; });
  assert.ok(Math.hypot(now.off[0] - at[0], now.off[1] - at[1]) < 1.5, `opened ${now.off} for ${at}`); assert.ok(Math.abs(now.yaw - at[2]) < 0.1, `${now.yaw} for ${at[2]}`); assert.deepEqual([now.q, now.set, now.left], ['low', 'low', null]);
  // (asked again and again from here: Playwright's own wait now and then never answered on a page that had just opened anew, though the words were up and the page drew)
  let says = ''; for (let i = 0; i < 25 && !/Graphics are on Low now/.test(says); i++) { says = await page.evaluate(() => document.getElementById('toast').textContent); if (i) await page.waitForTimeout(200); } assert.match(says, /^Graphics are on Low now/); await shot(page, 'anew'); await ctx.close();

  // none to be had when the page opens
  const c = await browser.newContext({ viewport: { width: 412, height: 923 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' }), p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await setup(c, origin, { renderEvery: 6 });
  await c.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) && !window.graphics && !sessionStorage.getItem('graphics') ? null : get.call(this, k, ...a); }; });
  await p.goto(`${origin}/${WHISTLER}`); await p.waitForFunction(() => !document.getElementById('gone').classList.contains('hide'), null, { timeout: 20000 }); const s = await note(p); assert.equal(s.title, 'Waiting for the graphics'); assert.equal(offPhone(`${s.title}. ${s.text}`), null); await shot(p, 'start');
  await Promise.all([p.waitForNavigation({ timeout: 15000 }), p.evaluate(() => { sessionStorage.setItem('graphics', '1'); })]); await up(p); await c.close();
  assert.deepEqual(errors, []); console.log('regain smoke OK', before.n, after.n, now.off.map((x) => x.toFixed(1)).join(' '));
} finally { await browser.close(); srv.close(); }
