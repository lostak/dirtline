// A manual on a phone, with two thumbs (real touches): PUMP held and the pad pulled down lifts the front wheel and doesn't
// brake, the needle beside the rider shows the balance, clear of everything else on screen; PUMP let go sets the wheel down
// and says how long it was; the instant replay has it too. The pad pulled down without PUMP still brakes.
// Run: node tests/browser/manual.smoke.mjs   (SHOT=file.png keeps a picture)
import assert from 'node:assert/strict';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve(), errors = [], browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const { page, ctx } = await boot(browser, origin, 'portrait', WHISTLER, errors, { renderEvery: process.env.SHOT ? 1e9 : 12 }), cdp = await ctx.newCDPSession(page);
  const mid = (id) => page.evaluate((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.height / 2]; }, id), pad = await mid('stick'), pump = await mid('bTrick');
  const fingers = (type, list) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: list.map(([x, y], id) => ({ x, y, id })) });
  const roll = (v) => page.evaluate((v) => { const b = window.__dirtline.bike, f = { x: -Math.sin(b.yaw), z: -Math.cos(b.yaw) }; b.v.x = f.x * v; b.v.z = f.z * v; }, v), state = () => page.evaluate(() => { const b = window.__dirtline.bike; return { up: b.up, speed: b.speed, t: b.man ? b.man.t : 0, brake: b.brakeOn, crashed: b.crashed, air: !b.grounded }; });
  await roll(8); await fingers('touchStart', [pad, pump]);
  const at = (k) => [pad[0], pad[1] + pad[2] * k];
  await fingers('touchMove', [at(0.95), pump]);
  await page.waitForFunction(() => window.__dirtline.bike.up > 0.35, null, { timeout: 15000, polling: 'raf' });
  let s = await state(); assert.equal(s.brake, 0, 'not on the brakes'); assert.ok(s.speed > 6, `still rolling: ${s.speed}`);
  // balance it with the thumb, as a rider does, until it has been two seconds
  let pull = true; const t0 = Date.now(); let gauge = null;
  while (Date.now() - t0 < 40000) { s = await state(); if (s.t > 2 || !s.t) break; const want = s.up < 0.5; if (want !== pull) { pull = want; await fingers('touchMove', [at(want ? 0.95 : 0.02), pump]); } if (s.t > 1) gauge ||= await page.evaluate(() => { const e = document.getElementById('bal'), r = e.getBoundingClientRect(), n = e.children[1].getBoundingClientRect(), z = e.firstChild.getBoundingClientRect(); return { on: e.classList.contains('on'), in: r.top > 60 && r.right < innerWidth - 20, needle: (r.bottom - (n.top + n.bottom) / 2) / r.height, zone: [(r.bottom - z.bottom) / r.height, (r.bottom - z.top) / r.height], said: e.lastChild.textContent, up: window.__dirtline.bike.up, over: [...document.querySelectorAll('#speedo,#mini,#runBox,.tbtn,#stick')].filter((o) => { const q = o.getBoundingClientRect(); return q.width && !(q.right < r.left - 6 || q.left > r.right + 40 || q.bottom < r.top || q.top > r.bottom); }).map((o) => o.id) }; }); }
  assert.ok(s.t > 2, `held it: ${JSON.stringify(s)}`); assert.ok(gauge.on && gauge.in, JSON.stringify(gauge)); assert.deepEqual(gauge.over, [], 'clear of the rest of the screen'); assert.ok(Math.abs(gauge.needle - gauge.up / 1.08) < 0.12, `the needle shows it: ${JSON.stringify(gauge)}`); assert.ok(gauge.zone[0] < 0.62 / 1.08 && gauge.zone[1] > 0.62 / 1.08); assert.match(gauge.said, /^\d+\.\d$/);
  if (process.env.SHOT) { await page.evaluate(() => { window.__dirtline.renderEvery = 1; }); await page.waitForTimeout(400); await page.screenshot({ path: process.env.SHOT }); }
  await fingers('touchEnd', []); await page.waitForFunction(() => !window.__dirtline.bike.man && window.__dirtline.bike.up === 0, null, { timeout: 15000 });
  const said = await page.evaluate(() => [document.querySelector('#pop h3').textContent, document.querySelector('#pop div').textContent, document.getElementById('bal').classList.contains('on')]); assert.equal(said[0], 'Manual'); assert.match(said[1], /^\d+\.\d s · [\d,]+ (m|ft)/); assert.equal(said[2], false);
  assert.ok(await page.evaluate(() => window.__dirtline.progress ? window.__dirtline.progress.stats.bigManual > 1.9 : true));
  const kept = await page.evaluate(async () => { const { FIELDS } = await import('/src/replay.js'), r = window.__dirtline.recorder; if (!r) return null; let top = 0; const n = FIELDS.length, i = FIELDS.indexOf('up'); for (let k = 0; k < r.n; k++) top = Math.max(top, r.d[k * n + i]); return top; }); assert.ok(kept === null || kept > 0.35, `in the replay: ${kept}`);
  // the pad alone, pulled down: the brake
  await page.waitForFunction(() => window.__dirtline.bike.grounded && !window.__dirtline.bike.crashed, null, { timeout: 15000 }); await roll(7); await fingers('touchStart', [pad]); await fingers('touchMove', [at(0.95)]);
  await page.waitForFunction(() => window.__dirtline.bike.brakeOn > 0.5 && window.__dirtline.bike.up === 0, null, { timeout: 15000, polling: 'raf' }); await fingers('touchEnd', []);
  // the pad down and to the side, and HOP held: the back wheel comes up and the bike swings round it; let go, it is down and says how far that was
  const hop = await mid('bHop'), lay = () => page.evaluate(() => { const b = window.__dirtline.bike; b.v.x = -Math.sin(b.yaw) * 3; b.v.z = -Math.cos(b.yaw) * 3; return b.yaw; }); let nose = null;
  for (let i = 0; i < 4 && !nose; i++) {
    await page.waitForFunction(() => { const b = window.__dirtline.bike; return b.grounded && !b.crashed && !b.spent && b.up === 0; }, null, { timeout: 15000 }); await fingers('touchStart', [pad]); await fingers('touchMove', [[pad[0] + pad[2] * 0.7, pad[1] + pad[2] * 0.7]]); const yaw = await lay(); await fingers('touchStart', [[pad[0] + pad[2] * 0.7, pad[1] + pad[2] * 0.7], hop]);
    nose = await page.waitForFunction((y) => { const b = window.__dirtline.bike, d = y - b.yaw; return b.up < -0.35 && b.nose && Math.abs(b.nose.turned) > 0.9 && Math.atan2(Math.sin(d), Math.cos(d)) > 0.9 ? b.up : 0; }, yaw, { timeout: 6000, polling: 'raf' }).then((h) => h.jsonValue(), () => null);
    if (nose && process.env.SHOT2) { await page.evaluate(() => { window.__dirtline.renderEvery = 1; }); await page.waitForTimeout(60); await page.screenshot({ path: process.env.SHOT2 }); } await fingers('touchEnd', []);
  }
  assert.ok(nose < -0.35, 'the back wheel came up'); await page.waitForFunction(() => window.__dirtline.bike.up === 0 && document.querySelector('#pop h3').textContent === 'Nose pivot', null, { timeout: 15000 }); assert.match(await page.evaluate(() => document.querySelector('#pop div').textContent), /^\d+° round/); assert.ok(await page.evaluate(() => window.__dirtline.progress ? window.__dirtline.progress.stats.noses >= 1 : true));
  assert.deepEqual(errors, []); console.log('manual smoke ok', JSON.stringify({ gauge, said, kept }));
} finally { await browser.close(); srv.close(); }
