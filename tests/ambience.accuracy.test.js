// What the land sounds like (src/ambience.js, src/sound.js): a creek is heard from its own side, louder nearer and where it
// drops; crickets only after dark and not in the rain; and neither outlives the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeCtx, installGlobals } from './fakeaudio.js';
installGlobals();
const { lavaGain, BROOK, CRICKETS, brookAt, brookGain, brookPan, cricketGain, cricketLoop } = await import('../src/ambience.js');
const { Sound, LEASE } = await import('../src/sound.js'), { Creeks, CREEK } = await import('../src/creek.js');

const line = (g, w = 3) => Array.from({ length: 120 }, (_, i) => ({ x: (i - 60) * CREEK.STEP, z: 0, w, g }));

test('a creek: louder the nearer, the wider and the steeper, nothing past its reach', () => {
  const at = (g, w, d) => { const b = brookAt(line(g, w), 0, d); return b ? b.loud : 0; };
  for (const g of [0, 0.05, 0.2]) { let was = 2; for (const d of [0, 3, 8, 15, 30, 50, 65]) { const v = at(g, 3, d); assert.ok(v < was && v > 0 && v <= 1, `${d} m: ${v}`); was = v; } assert.equal(at(g, 3, BROOK.REACH + 1), 0); }
  assert.ok(at(0.2, 3, 5) > at(0.05, 3, 5) && at(0.05, 3, 5) > at(0, 3, 5)); assert.ok(at(0.1, 3, 5) > at(0.1, 1, 5)); assert.equal(at(-0.1, 3, 5), at(0.1, 3, 5), 'whichever way its line was drawn');
  assert.ok(at(0.2, 3, 30) < 0.25 * at(0.2, 3, 3) && at(0.2, 3, 30) > 0.08, 'heard, but far off, at 30 m');
  assert.equal(brookAt([], 0, 0), null); assert.equal(brookAt(line(0), 0, 0).rush, 0); assert.equal(brookAt(line(0.3), 0, 0).rush, 1);
});

test('it comes from its own side, and from all round when you stand in it', () => {
  const pan = (z, rx, rz) => { const b = brookAt(line(0.1), 0, z); return brookPan(b, 0, z, rx, rz); };
  // looking north (-z) your right is +x; looking east (+x) it is +z
  assert.ok(Math.abs(pan(20, 1, 0)) < 0.05, 'ahead: in the middle'); assert.ok(pan(-20, 0, 1) > 0.6, 'on the right'); assert.ok(pan(20, 0, 1) < -0.6, 'on the left'); assert.ok(Math.abs(pan(0, 0, 1)) < 0.05);
});

test('the pieces of a creek near a place, with the grade they have there', () => {
  const c = new Creeks(null, null); c.set([{ w: 2, pts: [[0, 0], [400, 0]] }, { w: 4, pts: [[0, 5000], [400, 5000]] }]);
  const near = c.around(200, 10, 75, (x) => 500 - x * 0.08); assert.ok(near.length > 38 && near.length < 46, `${near.length}`);
  for (const p of near) { assert.ok(Math.hypot(p.x - 200, p.z - 10) <= 75 && p.w === 2); assert.ok(Math.abs(p.g - 0.08) < 1e-9); }
  assert.equal(c.around(200, 10, 75, () => null).length, 0, 'no ground yet'); assert.equal(new Creeks(null, null).around(0, 0, 75, () => 0).length, 0);
});

test('crickets: a loop that closes, chirps with silence between them, none by day or in the rain', () => {
  const rate = 16000, L = cricketLoop(rate); assert.equal(L.length, rate * CRICKETS.SECS); let most = 0, still = 0; for (const v of L) { most = Math.max(most, Math.abs(v)); if (Math.abs(v) < 0.02) still++; }
  assert.ok(Math.abs(most - 1) < 1e-6); assert.ok(still / L.length > 0.5 && still / L.length < 0.97, `${still / L.length} silent`); assert.ok(Math.abs(L[0] - L[L.length - 1]) < 0.15);
  assert.deepEqual(cricketLoop(rate), L); assert.equal(cricketGain(0, 0), 0); assert.equal(cricketGain(1, 0), CRICKETS.GAIN); assert.equal(cricketGain(1, 0.8), 0);
});

test('played: nothing is built until there is a creek or a night; both stop by themselves when frames do', () => {
  globalThis.document.hidden = false; const s = new Sound(); s.wake(true); const c = FakeCtx.last, before = c.sources.length;
  const frames = (n, b, dark) => { for (let i = 0; i < n; i++) { c.currentTime += 1 / 60; s.brook(b && { ...b }); s.crickets(dark); } };
  frames(60, null, 0); assert.equal(c.sources.length, before); assert.ok(!s.creek && !s.chirps);
  frames(90, { loud: 0.8, rush: 1, pan: 0.7 }, 1); const now = c.currentTime; assert.equal(c.sources.length, before + 3, 'once each');
  const low = s.creek.low.g.gain, high = s.creek.high.g.gain; assert.ok(Math.abs(low.at(now) - brookGain(0.8)) < 0.01 && high.at(now) > low.at(now)); assert.ok(s.creek.out.pan.at(now) > 0.5); assert.ok(s.chirps.gain.at(now) > CRICKETS.GAIN * 0.95);
  for (const g of [low, high, s.chirps.gain]) assert.ok(g.at(now + LEASE + 1) < 1e-3, 'silent a second after the last frame');
  frames(60, null, 0); assert.ok(low.at(c.currentTime) < 1e-3 && s.chirps.gain.at(c.currentTime) < 1e-3, 'gone when you have ridden on, or the sun is up');
  frames(60, { loud: 0.8, rush: 0, pan: 0 }, 0); assert.ok(high.at(c.currentTime) < 0.3 * low.at(c.currentTime), 'calm water only murmurs');
  s.sleep(); assert.ok(low.at(c.currentTime + 1) < 1e-3); s.shut(); s.brook({ loud: 1, rush: 1, pan: 0 }); s.crickets(1);
});

test('a lake of lava: a rumble from its own side, built when you come near, gone when you leave or the frames stop', () => {
  globalThis.document.hidden = false; const s = new Sound(); s.wake(true); const c = FakeCtx.last, before = c.sources.length, go = (n, b) => { for (let i = 0; i < n; i++) { c.currentTime += 1 / 60; s.lava(b && { ...b }); } };
  go(30, null); assert.ok(!s.magma && c.sources.length === before); go(90, { loud: 1, pan: -0.8 }); const { deep, gulp, out } = s.magma, now = c.currentTime; assert.equal(c.sources.length, before + 2);
  assert.ok(Math.abs(deep.g.gain.at(now) - lavaGain(1)) < 0.02); assert.ok(gulp.g.gain.at(now) > 0); assert.ok(out.pan.at(now) < -0.4); assert.ok(deep.g.gain.at(now + LEASE + 1) < 1e-3); go(90, null); assert.ok(deep.g.gain.at(c.currentTime) < 1e-3); go(30, { loud: 1, pan: 0 }); s.sleep(); assert.ok(deep.g.gain.at(c.currentTime + 1) < 1e-3); s.shut(); s.lava({ loud: 1, pan: 0 });
});
