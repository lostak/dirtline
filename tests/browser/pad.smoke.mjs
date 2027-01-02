// Game controller + riding sound, in the real game (headless Chromium, offline, Whistler; see harness.mjs).
// A fake standard-mapping controller is plugged in through navigator.getGamepads. Checks that:
// - the "Controller connected" toast shows; RT pedals the bike forward, the left stick steers it;
// - Y cycles the camera once per press (holding it does not repeat), View opens and closes the replay;
// - landing / bottom-out / crash events ask the pad to rumble with the strength rumbleFor() gives,
//   and the Rumble setting off stops it;
// - with sound on, every riding loop runs (and nothing throws).
// Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium, serve, boot, rolled, WHISTLER } from './harness.mjs';

const { srv, origin } = await serve();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
const frames = (page, n = 2) => page.evaluate((n) => new Promise((ok) => { let k = 0; const f = () => (++k >= n ? ok() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
try {
  const { page } = await boot(browser, origin, 'desktop', WHISTLER, errors, { sound: '1' });
  await page.evaluate(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    window.__rumbles = [];
    window.__pad = { axes: [0, 0, 0, 0], buttons, mapping: 'standard', index: 0, connected: true, id: 'fake', vibrationActuator: { type: 'dual-rumble', playEffect: (t, o) => { window.__rumbles.push([t, o]); return Promise.resolve('complete'); } } };
    navigator.getGamepads = () => [window.__pad];
    window.__set = (i, v) => { buttons[i] = { pressed: v > 0.5, value: v }; };
    const e = new Event('gamepadconnected'); e.gamepad = window.__pad; window.dispatchEvent(e);
  });
  assert.equal(await page.evaluate(() => document.getElementById('toast').textContent), 'Controller connected');
  // RT pedals
  const p0 = await page.evaluate(() => ({ ...window.__dirtline.bike.p }));
  await page.evaluate(() => window.__set(7, 1));
  await rolled(page, p0);
  assert.equal(await page.evaluate(() => window.__dirtline.input.pedal), 1, 'RT = full pedal');
  // the trail comes through the pad as it goes by, and not when only landings are asked for
  const roll = () => page.evaluate(() => { const b = window.__dirtline.bike; window.__rumbles.length = 0; b.v.x = -Math.sin(b.yaw) * 10; b.v.z = -Math.cos(b.yaw) * 10; }); await roll();
  await page.waitForFunction(() => window.__rumbles.length > 1, null, { timeout: 15000 }); assert.ok(await page.evaluate(() => window.__rumbles.some(([t, o]) => t === 'dual-rumble' && o.duration === 120 && o.weakMagnitude > 0.03 && o.strongMagnitude <= 0.5)), 'grain in the hands');
  await page.evaluate(() => { window.__dirtline.settings.rumble = '2'; }); await roll(); await frames(page, 40); assert.equal(await page.evaluate(() => window.__rumbles.filter(([, o]) => o.duration === 120).length), 0, 'landings only'); await page.evaluate(() => { window.__dirtline.settings.rumble = '1'; });
  // left stick steers
  await page.evaluate(() => { window.__pad.axes[0] = 1; });
  await frames(page, 3);
  assert.equal(await page.evaluate(() => window.__dirtline.input.steer), 1, 'stick right = full right');
  await page.evaluate(() => { window.__pad.axes[0] = 0; window.__set(7, 0); });
  await frames(page, 3);
  assert.equal(await page.evaluate(() => window.__dirtline.input.pedal), 0);
  // Y: camera, once per press
  const cam0 = await page.evaluate(() => window.__dirtline.camMode);
  await page.evaluate(() => window.__set(3, 1)); await frames(page, 6);
  assert.equal(await page.evaluate(() => window.__dirtline.camMode), (cam0 + 1) % 3, 'Y cycles the camera');
  await page.evaluate(() => window.__set(3, 0)); await frames(page, 3);
  await page.evaluate(() => window.__set(3, 1)); await frames(page, 3);
  await page.evaluate(() => window.__set(3, 0)); await frames(page, 3);
  assert.equal(await page.evaluate(() => window.__dirtline.camMode), (cam0 + 2) % 3, 'a second press cycles again, holding does not repeat');
  // View: replay opens, and closes on the next press
  await page.evaluate(() => window.__set(8, 1)); await frames(page, 3); await page.evaluate(() => window.__set(8, 0)); await frames(page, 3);
  assert.ok(await page.evaluate(() => !!window.__dirtline.replay), 'View opens the replay');
  await page.evaluate(() => window.__set(8, 1)); await frames(page, 3); await page.evaluate(() => window.__set(8, 0)); await frames(page, 3);
  assert.ok(await page.evaluate(() => !window.__dirtline.replay), 'View again closes it');
  // rumble: a hard landing
  const r = await page.evaluate(() => { window.__rumbles.length = 0; window.__dirtline.feel({ type: 'land', impact: 6.5, quality: 'clean' }); return window.__rumbles; });
  assert.deepEqual(r, [['dual-rumble', { duration: 135, strongMagnitude: 0.575, weakMagnitude: 0.3 }]]);
  const off = await page.evaluate(() => { window.__rumbles.length = 0; window.__dirtline.settings.rumble = '0'; window.__dirtline.feel({ type: 'crash' }); window.__dirtline.settings.rumble = '1'; return window.__rumbles.length; });
  assert.equal(off, 0, 'Rumble off: no rumble');
  // sound on: the riding loops exist and the context runs
  const snd = await page.evaluate(() => { const s = window.__dirtline.sound; return { state: s.ctx && s.ctx.state, loops: ['wind', 'tyre', 'crunch', 'skid', 'brake', 'squeal', 'hub', 'rain'].filter((k) => s[k] && s[k].g) }; });
  assert.equal(snd.loops.length, 8, JSON.stringify(snd));
  // the land's echo, through a real sound card: a click comes back after 0.4 s, at the strength asked for, and rings in between
  const back = await page.evaluate(async () => { const { Space } = await import('/src/space.js'), c = new OfflineAudioContext(2, 48000, 48000), from = c.createGain(), b = c.createBuffer(1, 480, 48000), d = b.getChannelData(0), n = c.createBufferSource(); for (let i = 0; i < 480; i++) d[i] = Math.sin(i * 0.13); n.buffer = b; n.connect(from);
    const sp = new Space(c, from); sp.set({ echo: 0.4, loud: 0.4, pan: 0, ring: 0.3, rock: 1 }); n.start(0.2); const out = (await c.startRendering()).getChannelData(0), e = (a, z) => { let t = 0; for (let i = Math.round(a * 48000); i < z * 48000; i++) t += out[i] * out[i]; return t; }; return { before: e(0, 0.2), ring: e(0.212, 0.5), echo: e(0.6, 0.612), after: e(0.75, 0.95) }; });
  assert.ok(back.before < 1e-9 && back.ring > 0.3 && back.echo > 3 && back.echo < 60 && back.after < 0.2, JSON.stringify(back));
  assert.deepEqual(errors, [], 'no page errors');
  console.log('controller smoke ok', JSON.stringify({ cam0, snd }));
} finally {
  await browser.close();
  srv.close();
}
