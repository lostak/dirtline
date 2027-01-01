// Replay and photo mode, in the real game (headless Chromium, offline, Whistler from its baked data on a
// synthetic mountainside; see harness.mjs). Checks that:
// - the recording is the riding: every recorded frame matches where the bike really was at that moment;
// - V opens the last stretch of riding, freezes the game (bike, run clock, recording) and hides the HUD;
//   game keys (T, M, B, E, W) do nothing while it is open;
// - seeking puts the rider exactly where the recording says; ¼x and 2x play at their rate; it stops at
//   the end and Space starts it over; arrows skip 2 s, Shift+arrow one frame;
// - every camera stays above the ground and looks at the rider; dragging switches to the free camera and
//   orbits by the drag, the wheel zooms; C cycles the cameras;
// - F takes a photo at twice the screen's pixels with a real picture in it, the caption toggles, Save
//   downloads a PNG with the right name and size; the screen's resolution comes back afterwards;
// - Esc closes the photo, then the replay: the bike carries on from exactly where it was;
// - a finished run's result card plays the whole run: as long as the run's time, from the start gate;
// - on a Pixel 10 (portrait and landscape, with the system bars), every replay and photo control the
//   desktop has is there, inside the safe area and uncovered, and works by tap, drag and pinch.
// Run: npm run test:browser
import assert from 'node:assert/strict';
import { readFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, serve, boot, WHISTLER } from './harness.mjs';
import { fmtClock, photoName, photoScale, FIELDS } from '../../src/replay.js';
import { fmtTime } from '../../src/runs.js';

const NF = FIELDS.length;
const close = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);
const { srv, origin } = await serve();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const frames = (page, n = 2) => page.evaluate((n) => new Promise((ok) => { let k = 0; const f = () => (++k >= n ? ok() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const R = (page) => page.evaluate(() => {
  const d = window.__dirtline, r = d.replay;
  return r && { t: r.player.t, playing: r.player.playing, speed: r.player.speed, cam: r.cam, dur: r.clip.duration, free: { ...r.free }, shot: r.shotOpen, kind: document.getElementById('rpKind').textContent, label: document.getElementById('rpLabel').textContent, time: document.getElementById('rpTime').textContent };
});
const bikeNow = (page) => page.evaluate(() => { const d = window.__dirtline; return { p: { ...d.bike.p }, runT: d.ride.run ? d.ride.run.t : null, recT: d.recorder.t, recN: d.recorder.n }; });
const replayControls = (page) => page.evaluate(() => [...document.querySelectorAll('#replay button, #replay input, #replay a')].filter((e) => window.__shown(e)).map((e) => e.id || `${e.parentElement.id} ${e.dataset.v}`));
// a photo, read back in the page: size, how much picture is in it, and the caption corner
const photoStats = (page) => page.evaluate(async () => {
  const img = document.getElementById('shotImg');
  if (!img.complete || !img.naturalWidth) await new Promise((ok) => img.addEventListener('load', ok, { once: true }));
  const c = document.createElement('canvas'); c.width = 128; c.height = 80;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, 128, 80);
  const px = g.getImageData(0, 0, 128, 80).data, lum = [];
  for (let i = 0; i < px.length; i += 4) lum.push(px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11);
  const mean = lum.reduce((a, b) => a + b, 0) / lum.length, sd = Math.sqrt(lum.reduce((a, b) => a + (b - mean) ** 2, 0) / lum.length);
  const corner = []; for (let y = 64; y < 80; y++) for (let x = 0; x < 40; x++) corner.push(lum[y * 128 + x]);
  return { w: img.naturalWidth, h: img.naturalHeight, sd, corner, src: img.src };
});

try {
  // ---------------- desktop ----------------
  let deskControls;
  {
    const { page } = await boot(browser, origin, 'desktop', WHISTLER, errors, { renderEvery: 6 });
    // every time the recorder keeps a frame, log where the bike really is (this rAF runs right after the game's)
    await page.evaluate(() => {
      window.__log = [];
      const d = window.__dirtline;
      const f = () => {
        const r = d.recorder, last = window.__log[window.__log.length - 1];
        if (!d.replay && r.n && r.end === r.t && (!last || last.t !== r.t)) window.__log.push({ t: r.t, x: d.bike.p.x, y: d.bike.p.y, z: d.bike.p.z, yaw: d.bike.yaw, speed: d.bike.speed });
        requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    });
    assert.equal(await page.evaluate(() => window.__dirtline.ride.run && window.__dirtline.ride.run.state), 'gate', 'a timed run waits at the gate of the featured trail'); await page.evaluate(() => window.__through());
    await page.keyboard.down('KeyW');
    await page.waitForFunction(() => window.__dirtline.recorder.t > 3, null, { timeout: 120000 });
    await page.keyboard.up('KeyW');

    // the recording is the riding
    const rec = await page.evaluate(() => { const d = window.__dirtline, c = d.recorder.clip(); return { start: d.recorder.start, ts: [...c.ts], d: [...c.d], log: window.__log }; });
    let matched = 0;
    for (const L of rec.log) {
      const i = rec.ts.findIndex((t) => Math.abs(rec.start + t - L.t) < 1e-9);
      if (i < 0) continue;
      matched++;
      for (const k of ['x', 'y', 'z', 'yaw', 'speed']) close(rec.d[i * NF + FIELDS.indexOf(k)], L[k], 0.01, `recorded ${k} at ${L.t.toFixed(3)} s`);
    }
    assert.ok(matched >= 20, `only ${matched} recorded frames could be matched to the live bike`);

    // V: the instant replay
    await page.keyboard.press('KeyV');
    const pre = await bikeNow(page);   // nothing moves from here until the replay closes
    let r = await R(page);
    assert.ok(r, 'V opens the replay');
    assert.equal(r.kind, 'Instant replay');
    const want = await page.evaluate(() => window.__dirtline.recorder.recent(30).duration);
    close(r.dur, want, 1e-9, 'the replay is the recent recording');
    close(r.dur, pre.recT, 0.11, 'all the riding since the start (under 30 s)');
    assert.deepEqual(await page.evaluate(() => ['hud', 'touch', 'replay'].map((id) => document.getElementById(id).classList.contains('hide'))), [true, true, false], 'HUD hidden, replay shown');
    close(+(await page.evaluate(() => document.getElementById('rpSeek').max)), r.dur, 1e-9, 'scrubber spans the clip');
    assert.ok(r.time.endsWith(`/ ${fmtClock(r.dur)}`), `time label ${r.time}`);
    deskControls = await replayControls(page);
    const bad = await page.evaluate(() => [...document.querySelectorAll('#replay button, #replay input')].filter((e) => window.__shown(e)).map((e) => [window.__name(e), window.__probe(e)]).filter(([, b]) => b.length));
    assert.deepEqual(bad, [], 'desktop replay controls reachable');

    // the game is frozen, and game keys do nothing
    await page.waitForTimeout(1200);
    await page.keyboard.press('KeyT'); await page.keyboard.press('KeyM'); await page.keyboard.press('KeyB'); await page.keyboard.press('KeyE');
    await page.keyboard.down('KeyW'); await page.waitForTimeout(600); await page.keyboard.up('KeyW');
    assert.deepEqual(await bikeNow(page), pre, 'bike, run clock and recording stand still during a replay');
    assert.deepEqual(await page.evaluate(() => [window.__dirtline.openPanel, document.getElementById('tmap').classList.contains('hide')]), [null, true], 'T / M / B open nothing');

    // pause, seek: the rider is exactly where the recording says
    if ((await R(page)).playing) await page.keyboard.press('Space');
    r = await R(page);
    assert.equal(r.playing, false, 'Space pauses');
    await page.waitForTimeout(500);
    assert.equal((await R(page)).t, r.t, 'paused stays put');
    const clip = await page.evaluate(() => { const c = window.__dirtline.replay.clip; return { ts: [...c.ts], d: [...c.d] }; });
    const T = r.dur * 0.37;
    await page.evaluate((T) => { const e = document.getElementById('rpSeek'); e.value = T; e.dispatchEvent(new Event('input')); }, T);
    await frames(page, 3);
    const i = clip.ts.findIndex((t, k) => t <= T && clip.ts[k + 1] > T), k = (T - clip.ts[i]) / (clip.ts[i + 1] - clip.ts[i]);
    const lerp = (f) => clip.d[i * NF + FIELDS.indexOf(f)] + (clip.d[(i + 1) * NF + FIELDS.indexOf(f)] - clip.d[i * NF + FIELDS.indexOf(f)]) * k;
    const pos = await page.evaluate(() => { const d = window.__dirtline, p = d.rider.position; return { x: p.x, y: p.y - d.world.sit({}, p.x, p.z, 0, d.replay.f.yaw, d.replay.f.y - d.world.height(p.x, p.z) > 0.3), z: p.z, label:   /* (drawn on its two tyres, on the trail's dirt, which lies over what was ridden on) */ document.getElementById('rpTime').textContent, speed: document.getElementById('rpSpeed').textContent, imp: window.__dirtline.settings.units === 'imperial' }; });
    close((await R(page)).t, T, 1e-9, 'seek');
    for (const f of ['x', 'y', 'z']) close(pos[f], lerp(f), 1e-3, `rider ${f} at ${T.toFixed(3)} s`);
    assert.ok(pos.label.startsWith(fmtClock(T)), `label ${pos.label} at ${T}`);
    assert.equal(pos.speed, String(Math.round(lerp('speed') * (pos.imp ? 2.23694 : 3.6))), 'speed readout');
    await page.keyboard.press('ArrowRight');
    close((await R(page)).t, Math.min(r.dur, T + 2), 1e-9, '→ skips 2 s');
    await page.keyboard.press('Shift+ArrowLeft');
    close((await R(page)).t, Math.min(r.dur, T + 2) - 1 / 30, 1e-9, 'Shift+← steps one frame');

    // playback rates: player time / frame time. The frame time is the game's own (window.__dirtline.frameNow, the
    // time its frame started, clamped to 50 ms as the game clamps it), one sample per game frame: this callback's
    // own clock reads later than the game's after a slow software-GL frame, which skewed the ratio on hosted CI
    const rate = (n) => page.evaluate((n) => new Promise((ok) => {
      const d = window.__dirtline, P = d.replay.player; let last = null, sum = 0, t0 = null, k = 0;
      const f = () => {
        const now = d.frameNow;
        if (now !== last) {
          if (last != null) sum += Math.min(0.05, (now - last) / 1000); else t0 = P.t;
          last = now;
          if (++k > n) { ok((P.t - t0) / sum); return; }
        }
        requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    }), n);
    await page.click('#rpRate [data-v="0.25"]');
    await page.evaluate(() => { const e = document.getElementById('rpSeek'); e.value = 0; e.dispatchEvent(new Event('input')); });
    await page.keyboard.press('Space');
    assert.equal((await R(page)).playing, true);
    close(await rate(16), 0.25, 0.05, '¼x plays at a quarter of the frame time');
    await page.click('#rpRate [data-v="2"]');
    await page.evaluate(() => { const e = document.getElementById('rpSeek'); e.value = 0; e.dispatchEvent(new Event('input')); });
    close(await rate(10), 2, 0.3, '2x plays at twice the frame time');
    await page.evaluate(() => { const e = document.getElementById('rpSeek'); e.value = +e.max - 0.1; e.dispatchEvent(new Event('input')); });
    // the 2x check above may already have played to the end (and stopped): play on from just before the end
    if (!(await R(page)).playing) await page.keyboard.press('Space');
    await page.waitForFunction(() => !window.__dirtline.replay.player.playing, null, { timeout: 20000 });
    r = await R(page);
    assert.equal(r.t, r.dur, 'stops at the end');
    await page.keyboard.press('Space');
    r = await R(page);
    assert.ok(r.playing && r.t < 0.5, `play at the end starts over (t ${r.t})`);
    await page.keyboard.press('Space');

    // cameras
    for (const cam of ['auto', 'chase', 'side', 'trailside', 'drone']) {
      await page.click(`#rpCam [data-v="${cam}"]`);
      await frames(page, 3);
      const c = await page.evaluate(() => {
        const d = window.__dirtline, cp = d.camera.position, rp = d.rider.position, dir = d.camera.getWorldDirection(cp.clone());
        const to = rp.clone().setY(rp.y + 1).sub(cp), dist = to.length();
        return { cam: d.replay.cam, on: document.querySelector('#rpCam .on').dataset.v, above: cp.y - d.world.height(cp.x, cp.z), dist, facing: dir.dot(to.normalize()) };
      });
      assert.equal(c.cam, cam); assert.equal(c.on, cam);
      assert.ok(c.above >= 0.5, `${cam} camera ${c.above} m above the ground`);
      assert.ok(c.dist < 30, `${cam} camera ${c.dist} m from the rider`);
      assert.ok(c.facing > 0.9, `${cam} camera looks at the rider (${c.facing})`);
    }
    // drag: free camera, orbit by the drag; wheel zooms
    await page.mouse.move(640, 400); await page.mouse.down();
    const f0 = (await R(page)).free;
    for (let x = 1; x <= 5; x++) await page.mouse.move(640 + x * 20, 400);
    await page.mouse.up();
    r = await R(page);
    assert.equal(r.cam, 'free', 'a drag switches to the free camera');
    close(r.free.yaw - f0.yaw, -100 * 0.008, 1e-9, 'orbits by the drag');
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(150);
    close((await R(page)).free.dist, Math.max(1.5, Math.min(40, r.free.dist * Math.exp(0.3))), 1e-6, 'the wheel zooms');
    assert.equal(await page.evaluate(() => !document.getElementById('rpHint').classList.contains('hide')), true, 'free camera hint shown');
    await page.keyboard.press('KeyC');
    assert.equal((await R(page)).cam, 'auto', 'C cycles on from free to auto');

    // F: a photo
    const pr0 = await page.evaluate(() => window.__dirtline.renderer.getPixelRatio());
    await page.keyboard.press('KeyF');
    await page.waitForFunction(() => window.__dirtline.replay.shotOpen && document.getElementById('shotImg').src.startsWith('blob:'), null, { timeout: 90000 });
    const s1 = await photoStats(page);
    const sc = photoScale(1280, 800, 1);
    assert.deepEqual([s1.w, s1.h], [Math.floor(1280 * sc), Math.floor(800 * sc)], 'photo at twice the screen');
    assert.ok(s1.sd > 8, `the photo has a picture in it (luminance sd ${s1.sd})`);
    // back to the screen's resolution (which the dynamic-resolution scaler may have moved on slow software GL
    // while the photo rendered: compare with what it asks for now, not with before)
    const [prNow, prWant] = await page.evaluate(() => [window.__dirtline.renderer.getPixelRatio(), window.__dirtline.screenRatio()]);
    close(prNow, prWant, 1e-9, 'screen resolution restored');
    assert.ok(prNow < pr0 * 2, 'not left at photo resolution');
    assert.equal((await R(page)).playing, false, 'taking a photo pauses');
    assert.deepEqual(await page.evaluate(() => [document.getElementById('rpBar').getBoundingClientRect().height, window.__probe('#shotSave'), window.__probe('#shotCap'), window.__probe('#shotClose')]), [0, [], [], []], 'photo view: controls up, replay bar away');
    const name = photoName('Whistler', '', new Date(Date.UTC(2026, 11, 18, 12)));
    assert.equal(await page.evaluate(() => document.getElementById('shotSave').download), name);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#shotSave')]);
    assert.equal(dl.suggestedFilename(), name);
    const file = join(await mkdtemp(join(tmpdir(), 'dirtline-')), name);
    await dl.saveAs(file);
    const png = await readFile(file);
    assert.equal(png.subarray(1, 4).toString(), 'PNG', 'Save downloads a PNG');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [s1.w, s1.h], 'the saved file is the photo');
    await page.click('#shotCap');
    await page.waitForFunction((src) => document.getElementById('shotImg').src !== src && document.getElementById('shotImg').src.startsWith('blob:'), s1.src);
    const s2 = await photoStats(page);
    assert.deepEqual(await page.evaluate(() => [document.getElementById('shotCap').getAttribute('aria-pressed'), window.__dirtline.settings.photoCap]), ['false', '0'], 'caption off, remembered');
    const diff = s1.corner.reduce((a, v, j) => a + Math.abs(v - s2.corner[j]), 0) / s1.corner.length;
    assert.ok(diff > 2, `the caption changes the corner it sits in (${diff})`);
    await page.click('#shotCap');   // back on for the next photo
    // Esc: photo, then replay; the bike carries on from where it was
    assert.deepEqual(await bikeNow(page), pre, 'still frozen after cameras and photos');
    await page.keyboard.press('Escape');
    r = await R(page);
    assert.ok(r && !r.shot, 'Esc closes the photo first');
    await page.keyboard.press('Escape');
    assert.equal(await R(page), null, 'Esc closes the replay');
    assert.deepEqual(await page.evaluate(() => ['hud', 'replay'].map((id) => document.getElementById(id).classList.contains('hide'))), [false, true]);
    await page.waitForFunction((t) => window.__dirtline.recorder.t > t + 0.2, pre.recT, { timeout: 30000 });
    const next = await page.evaluate((t) => {
      const r = window.__dirtline.recorder, c = r.clip(t - 0.3), t0 = r.end - c.duration;   // a stretch from before the replay to now
      const i = [...c.ts].findIndex((x) => t0 + x > t + 1e-6);
      return { cut: c.cuts.length > 1, f: c.frame(i) };
    }, pre.recT);
    assert.ok(!next.cut, 'riding on after the replay is one continuous stretch');
    assert.ok(Math.hypot(next.f.x - pre.p.x, next.f.y - pre.p.y, next.f.z - pre.p.z) < 0.6, `the bike carries on from where it was (${JSON.stringify(next.f)} vs ${JSON.stringify(pre.p)})`);

    // a finished run: its result card plays the whole run
    const fin = await page.evaluate(() => { const run = window.__dirtline.ride.run; run.at = run.route.len; return run.route.name; });
    await page.waitForFunction(() => !document.getElementById('result').classList.contains('hide'), null, { timeout: 30000 });
    const lr = await page.evaluate(() => { const l = window.__dirtline.ride.lastRun; return { time: l.time, dur: l.clip.duration, first: l.clip.frame(0), start: l.route.pts[0] }; });
    close(lr.dur, lr.time, 1e-6, 'the run replay is exactly as long as the run time');
    assert.ok(Math.hypot(lr.first.x - lr.start.x, lr.first.z - lr.start.z) < 3, 'the run replay starts at the gate');
    await page.click('#resReplay');
    r = await R(page);
    assert.equal(r.kind, 'Run replay');
    assert.equal(r.label, `${fin} · ${fmtTime(lr.time)}`);
    close(r.dur, lr.time, 1e-6, 'replay length');
    assert.ok(r.time.endsWith(fmtClock(lr.time)));
    assert.equal(await page.evaluate(() => document.getElementById('result').classList.contains('hide')), true, 'result card out of the way');
    await page.click('#rpClose');
    assert.equal(await page.evaluate(() => document.getElementById('result').classList.contains('hide')), false, 'result card back after the replay');
    // jumping to another rider (Riders: go to) ends a timed run: landing at the trail's finish is no finish
    await page.click('#resAgain');
    await page.waitForFunction(() => { const r = window.__dirtline.ride.run; return r && !window.__dirtline.ride.hold; }, null, { timeout: 60000 });
    const runs = await page.evaluate(() => window.__dirtline.progress.stats.runs);
    await page.evaluate(() => { const d = window.__dirtline, p = d.ride.run.route.pts, e = p[p.length - 2]; d.together.h.teleport(e.x, e.z, 0); });
    await page.waitForTimeout(4000);
    assert.equal(await page.evaluate(() => window.__dirtline.ride.run), null, 'the run ended with the jump');
    assert.equal(await page.evaluate(() => document.getElementById('result').classList.contains('hide')), true, 'no result card for it');
    assert.equal(await page.evaluate(() => window.__dirtline.progress.stats.runs), runs, 'no run counted');
    await page.context().close();
    console.log(`replay desktop ok: ${matched} frames matched the live bike, run ${fmtTime(lr.time)} replayed in full`);
  }

  // ---------------- Pixel 10 ----------------
  for (const view of ['portrait', 'landscape']) {
    const { page, ctx, ins } = await boot(browser, origin, view, WHISTLER, errors, { renderEvery: 6 });
    await page.waitForFunction(() => window.__dirtline.recorder.t > 1.2, null, { timeout: 120000 });
    const b0 = await page.evaluate(() => window.__probe('#bReplay'));
    assert.deepEqual(b0, [], `${view}: replay button reachable`);
    await page.locator('#bReplay').tap();
    assert.ok(await R(page), `${view}: a tap opens the replay`);
    assert.equal(await page.evaluate(() => document.getElementById('touch').classList.contains('hide')), true, `${view}: riding pads hidden in the replay`);
    const here = await replayControls(page);
    assert.deepEqual(here.slice().sort(), deskControls.slice().sort(), `${view}: the same replay controls as the desktop`);
    const bad = await page.evaluate(() => [...document.querySelectorAll('#replay button, #replay input')].filter((e) => window.__shown(e)).map((e) => [window.__name(e), window.__probe(e)]).filter(([, b]) => b.length));
    assert.deepEqual(bad, [], `${view}: every replay control inside the safe area and uncovered`);
    assert.equal(await page.evaluate(() => window.__overlap(document.getElementById('rpTop'), document.getElementById('rpBar'))), false, `${view}: top and bottom bars apart`);
    const p0 = (await R(page)).playing;
    await page.locator('#rpPlay').tap();
    assert.equal((await R(page)).playing, !p0, `${view}: tap play / pause`);
    for (const v of ['0.5', '2', '1']) { await page.locator(`#rpRate [data-v="${v}"]`).tap(); assert.equal((await R(page)).speed, +v, `${view}: tap ${v}x`); }
    for (const v of ['drone', 'side', 'auto']) { await page.locator(`#rpCam [data-v="${v}"]`).tap(); assert.equal((await R(page)).cam, v, `${view}: tap ${v} camera`); }
    // a one-finger drag on the view: free camera; two fingers apart: zoom in
    const spot = await page.evaluate(() => { const W = innerWidth, H = innerHeight; for (let y = H * 0.35; y < H * 0.65; y += 10) for (let x = W * 0.25; x < W * 0.5; x += 10) if (document.elementFromPoint(x, y)?.id === 'c' && document.elementFromPoint(x + 120, y)?.id === 'c') return { x, y }; return null; });
    assert.ok(spot, `${view}: an open patch of the view`);
    const cdp = await ctx.newCDPSession(page);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    await touch('touchStart', [{ x: spot.x, y: spot.y, id: 1 }]);
    const y0 = (await R(page)).free.yaw;
    for (let s = 1; s <= 4; s++) await touch('touchMove', [{ x: spot.x + s * 20, y: spot.y, id: 1 }]);
    await touch('touchEnd', []);
    await page.waitForTimeout(100);
    let r = await R(page);
    assert.equal(r.cam, 'free', `${view}: a drag switches to the free camera`);
    close(r.free.yaw - y0, -80 * 0.008, 1e-6, `${view}: the drag orbits by its length`);
    const d0 = r.free.dist;
    await touch('touchStart', [{ x: spot.x, y: spot.y, id: 1 }, { x: spot.x + 40, y: spot.y, id: 2 }]);
    for (let s = 1; s <= 4; s++) await touch('touchMove', [{ x: spot.x, y: spot.y, id: 1 }, { x: spot.x + 40 + s * 20, y: spot.y, id: 2 }]);
    await touch('touchEnd', []);
    await page.waitForTimeout(100);
    r = await R(page);
    close(r.free.dist, Math.max(1.5, d0 * 40 / 120), 0.02, `${view}: pinch apart zooms in by the spread`);
    // a photo. Software GL draws a phone frame in about a second here, and a tap whose touchend lands behind a
    // frame that long reads as a long-press (no click): tap again if the first one didn't take. (One that only took
    // just now has the photo over the button already: then there is nothing to tap)
    for (let k = 0; k < 3; k++) {
      await page.locator('#rpShot').tap({ timeout: 5000 }).catch(async (e) => { if (!await page.evaluate(() => window.__dirtline.replay.shoot || window.__dirtline.replay.shotOpen)) throw e; });
      if (await page.waitForFunction(() => window.__dirtline.replay.shoot || window.__dirtline.replay.shotOpen, null, { timeout: 4000 }).then(() => true, () => false)) break;
    }
    await page.waitForFunction(() => window.__dirtline.replay.shotOpen && document.getElementById('shotImg').src.startsWith('blob:'), null, { timeout: 90000 });
    const st = await photoStats(page);
    const vw = view === 'portrait' ? [412, 923] : [923, 412], sc = photoScale(vw[0], vw[1], 2.625);
    assert.deepEqual([st.w, st.h], [Math.floor(vw[0] * sc), Math.floor(vw[1] * sc)], `${view}: photo at the phone's full resolution`);
    assert.ok(st.sd > 8, `${view}: the photo has a picture in it`);
    const sb = await page.evaluate((ins) => { const r = document.getElementById('shot').getBoundingClientRect(); return r.left >= ins.sal && r.top >= ins.sat && r.right <= innerWidth - ins.sar && r.bottom <= innerHeight - ins.sab; }, ins);
    assert.ok(sb, `${view}: the photo fits inside the safe area`);
    for (const sel of ['#shotCap', '#shotSave', '#shotClose']) assert.deepEqual(await page.evaluate((s) => window.__probe(s), sel), [], `${view}: ${sel} reachable`);
    await page.locator('#shotCap').tap();
    assert.equal(await page.evaluate(() => document.getElementById('shotCap').getAttribute('aria-pressed')), 'false', `${view}: tap toggles the caption`);
    await page.locator('#shotCap').tap();
    await page.locator('#shotClose').tap();
    assert.equal((await R(page)).shot, false, `${view}: tap closes the photo`);
    await page.locator('#rpClose').tap();
    assert.equal(await R(page), null, `${view}: tap closes the replay`);
    assert.deepEqual(await page.evaluate(() => ['hud', 'touch'].map((id) => document.getElementById(id).classList.contains('hide'))), [false, false], `${view}: HUD and pads back`);
    await ctx.close();
    console.log(`replay ${view} ok`);
  }
  assert.deepEqual(errors, [], 'no page errors');
  console.log('replay smoke ok');
} finally {
  await browser.close();
  srv.close();
}
