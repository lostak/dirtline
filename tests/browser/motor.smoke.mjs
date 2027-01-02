// The electric bike in the real page, on a phone held both ways: push your own bike up a steep hill and the prompt offers it, one tap and you
// climb; its display covers nothing; at the top your own bike is one tap away; while a run is timed the motor is off.
// Run: node tests/browser/motor.smoke.mjs   (MOTOR_SHOTS=dir keeps pictures)
import assert from 'node:assert/strict';
import { chromium, serve, boot } from './harness.mjs';
import { FUN } from '../../src/funmaps.js';

const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [], SHOTS = process.env.MOTOR_SHOTS, m = FUN[0];
for (const view of ['portrait', 'landscape']) {
  const { page: p, ctx } = await boot(browser, origin, view, `?at=${m.lat.toFixed(5)},${m.lon.toFixed(5)}&n=${encodeURIComponent(m.name)}&s=${m.id}`, errors, { renderEvery: 8 });
  await p.waitForFunction(() => { const d = window.__dirtline; return !d.ride.hold && !d.paused(); }, null, { timeout: 40000 }); await p.evaluate(() => document.getElementById('tutSkip')?.click());
  const at = () => p.evaluate(() => { const d = window.__dirtline, b = d.bike, q = document.getElementById('prompt'); return { kind: b.kind, v: b.speed, drive: b.drive, motor: b.motor, cell: b.cell, asks: q.classList.contains('hide') ? '' : document.getElementById('promptDo').textContent, shows: !document.getElementById('motor').classList.contains('hide'), says: document.getElementById('cell').textContent }; });
  const until = (f, what) => p.waitForFunction(f, null, { timeout: 45000 }).catch(async () => assert.fail(`${view}: ${what} ${JSON.stringify(await at())}`));
  // at the open gate it helps, and from the moment the clock runs it does not
  await p.waitForFunction(() => { const r = window.__dirtline.ride.run; return r && r.state === 'gate'; }, null, { timeout: 60000 }); await p.evaluate(() => { window.__dirtline.bike.kind = 'electric'; });
  await until(() => window.__dirtline.bike.motor && document.getElementById('cell').textContent === '100%', 'before the run'); await p.evaluate(() => window.__through());
  await until(() => { const d = window.__dirtline; return d.ride.run && d.ride.run.state === 'running' && !d.bike.motor && document.getElementById('cell').textContent === 'Motor off'; }, 'the motor is off in a run');
  await p.evaluate(() => { const d = window.__dirtline; d.ride.run = null; d.bike.kind = 'trail'; }); await until(() => document.getElementById('motor').classList.contains('hide'), 'no battery on a bike without one');
  // an even climb of some 20 % for 40 m, no trees on it
  const hill = await p.evaluate(() => { const d = window.__dirtline, W = d.world, b = d.bike; for (let r = 20; r < 900; r += 12) for (let a = 0; a < 6.28; a += 0.25) { const x = b.p.x + Math.sin(a) * r, z = b.p.z + Math.cos(a) * r; for (let t = 0; t < 6.28; t += 0.4) { const P = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50].map((q) => [x - Math.sin(t) * q, z - Math.cos(t) * q]), h = P.map((q) => W.height(...q)); if (h.every((v, i) => !i || (v - h[i - 1] > 0.75 && v - h[i - 1] < 1.35)) && !P.some((q) => W.trunkNear(...q, 2) || W.water.wet(...q))) { d.together.h.teleport(x, z, t); d.ride.run = null; return [x, z, t]; } } } return null; });
  assert.ok(hill, 'there is a hill'); await p.waitForFunction(() => !window.__dirtline.ride.hold, null, { timeout: 30000 });
  // (looked after: it goes on straight up, whatever the ground does)
  await p.evaluate((h) => { window.__up = true; const d = window.__dirtline, I = d.inp; window.__hold = setInterval(() => { if (window.__up) { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true })); d.bike.yaw = h[2]; } }, 30); }, hill);
  await until(() => document.getElementById('promptDo').textContent === 'Take the electric bike' && !document.getElementById('prompt').classList.contains('hide'), 'the offer'); const own = await at(); assert.equal(own.kind, 'trail'); assert.ok(own.v < 1.5);
  assert.deepEqual(await p.evaluate(() => window.__probe('#prompt')), [], `${view}: the offer can be tapped`); await p.locator('#prompt').tap();
  await until(() => { const b = window.__dirtline.bike; return b.kind === 'electric' && b.speed > 2.4 && b.drive > 60; }, 'it climbs'); const e = await at(); assert.ok(e.shows && e.motor && e.cell < 1 && e.cell > 0.98 && /^(100|99)%$/.test(e.says), JSON.stringify(e));
  const over = await p.evaluate(() => { const a = document.getElementById('speedo').getBoundingClientRect(), M = document.getElementById('motor').getBoundingClientRect(); document.getElementById('runBox').classList.remove('hide'); const hit = M.right > a.right || M.bottom > a.bottom ? ['its own box'] : []; for (const q of document.querySelectorAll('#stick,.tbtn,#mini,#runBox,#hudTR button')) { const r = q.getBoundingClientRect(); if (r.width && r.left < a.right - 1 && r.right > a.left && r.top < a.bottom - 1 && r.bottom > a.top + 1) hit.push(q.id || q.className); } return hit; });
  assert.deepEqual(over, [], `${view}: the display covers nothing`); if (SHOTS) await p.screenshot({ path: `${SHOTS}/motor-${view}.png` });
  // where it is flat again and you stand: back on your own
  await p.evaluate(() => { window.__up = false; clearInterval(window.__hold); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w', bubbles: true })); window.__flat = setInterval(() => { const d = window.__dirtline; d.bike.v = { x: 0, y: 0, z: 0 }; if (d.bike.pitch > 0) d.bike.yaw += 0.2; }, 30); });
  await until(() => document.getElementById('promptDo').textContent === 'Back to the trail bike' && !document.getElementById('prompt').classList.contains('hide'), 'the way back'); await p.evaluate(() => clearInterval(window.__flat)); await p.locator('#prompt').tap(); await until(() => window.__dirtline.bike.kind === 'trail' && document.getElementById('motor').classList.contains('hide'), 'your own bike, and no battery shown');
  await ctx.close(); console.log(view, 'ok', JSON.stringify(e));
}
assert.deepEqual(errors, []); await browser.close(); srv.close(); console.log('motor ok'); process.exit(0);
