// The land that throws the ride's sounds back (src/space.js): echoes as late as sound takes, a ring in canyons and woods, nothing on a ridge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FakeCtx, installGlobals } from './fakeaudio.js';
import { SPACE, Space, heardAt, ringOf } from '../src/space.js';
installGlobals(); const { Sound } = await import('../src/sound.js'), { Tape } = await import('../src/ears.js');

const wall = (d, high = 40, steep = 3) => (x) => Math.min(high, Math.max(0, (x - d) * steep));   // a cliff d m to the east

test('an open slope, a ridge and a gentle hill give nothing back', () => {
  for (const h of [() => 0, (x, z) => z * 0.4, (x, z) => -Math.hypot(x, z) * 0.5, (x) => Math.max(0, x - 20) * 0.5]) { const s = heardAt(0, 2, 0, h, () => 0); assert.equal(s.loud, 0); assert.equal(s.ring, 0); assert.equal(s.echo, 0); }
  const unknown = heardAt(0, 2, 0, () => NaN, () => undefined); assert.equal(unknown.loud, 0); assert.equal(unknown.ring, 0, 'land not there yet');
});

test('a cliff throws the sound back as late as it takes there and back, from its own side, the fainter the farther', () => {
  let last = 1; for (const d of [45, 75, 120]) { const s = heardAt(0, 2, 0, wall(d), () => 0), m = s.echo * SPACE.SPEED / 2; assert.ok(Math.abs(m - d) < d * 0.12, `a wall ${d} m off is heard as ${m.toFixed(0)}`); assert.ok(s.way[0] > 0.8, 'in the east'); assert.ok(s.loud > 0.02 && s.loud < last, `${s.loud}`); last = s.loud; }
  assert.ok(heardAt(0, 2, 0, wall(45, 12), () => 0).loud < heardAt(0, 2, 0, wall(45, 40), () => 0).loud, 'a low wall gives less'); assert.ok(heardAt(0, 2, 0, wall(45), () => 1).loud < heardAt(0, 2, 0, wall(45), () => 0).loud, 'trees swallow it');
  assert.equal(heardAt(0, 30, 0, wall(45, 32), () => 0).loud, 0, 'and one you look down on none'); assert.equal(heardAt(0, 2, 0, (x) => (x > 20 && x < 60 ? 14 : x > 60 ? Math.min(80, (x - 60) * 3) : x > 7 ? (x - 7) : 0), () => 0).loud > 0.2, false);
});

test('a canyon rings, woods do softly and dull, and it changes little from one look to the next', () => {
  const canyon = (w) => (x) => Math.min(60, Math.max(0, Math.abs(x) - w) * 3), c = heardAt(0, 2, 0, canyon(18), () => 0), w = heardAt(0, 2, 0, () => 0, () => 0.9);
  assert.ok(c.ring > 0.3 && c.ring <= SPACE.RING.ROCK && c.rock === 1, `${c.ring}`); assert.ok(w.ring > 0.1 && w.ring <= SPACE.RING.WOODS && w.rock === 0 && w.loud === 0);
  assert.ok(c.ring > heardAt(0, 2, 0, wall(18), () => 0).ring * 1.2, 'two walls more than one'); let n = 0; for (let z = 0; z < 50; z += 5) { let k = 0; heardAt(0, 2, z, (x) => { k++; return canyon(18)(x); }, () => 0); n = Math.max(n, k); } assert.ok(n <= SPACE.WAYS * (SPACE.AT.length + 6), `${n} looks at the land`);
});

test('the ring dies away, has the sound\'s own strength, and is another in each ear', () => {
  const [l, r] = ringOf(8000), e = (a, i, j) => a.slice(i, j).reduce((s, v) => s + v * v, 0), n = l.length; assert.equal(n, Math.round(8000 * SPACE.LONG)); assert.ok(Math.abs(e(l, 0, n) - 1) < 1e-4 && Math.abs(e(r, 0, n) - 1) < 1e-4);
  assert.ok(e(l, 0, n / 4) > 5 * e(l, n / 4, n / 2) && e(l, n / 4, n / 2) > 5 * e(l, n / 2, n)); assert.equal(e(l, 0, Math.floor(8000 * 0.01)), 0); let c = 0; for (let i = 0; i < n; i++) c += l[i] * r[i]; assert.ok(Math.abs(c) < 0.2, `${c}`);
});

test('the sound builds it at the first wall, moves an echo by fading to another, and a film has it too', () => {
  FakeCtx.prototype.createDelay = function () { const n = this.createGain(); n.delayTime = Object.assign(Object.create(Object.getPrototypeOf(n.gain)), { v0: 0, ev: [] }); return n; }; FakeCtx.prototype.createConvolver = function () { return this.createGain(); };
  globalThis.document.hidden = false; const s = new Sound(); s.wake(true); const c = FakeCtx.last; s.space({ echo: 0, loud: 0, pan: 0, ring: 0, rock: 0 }); assert.equal(s.room, null, 'nothing to play, nothing built');
  s.space({ echo: 0.3, loud: 0.3, pan: 1, ring: 0.2, rock: 1 }); const R = s.room; assert.ok(R instanceof Space); const [a, b] = R.taps; const gain = (q, t) => q.g.gain.at(t), on = R.taps[R.on], off = R.taps[1 - R.on]; c.currentTime = 2; assert.ok(Math.abs(gain(on, 2) - 0.3) < 0.01 && gain(off, 2) === 0 && on.d.delayTime.at(2) === 0.3); assert.ok(R.ring.gain.at(3) > 0.19);
  s.space({ echo: 0.305, loud: 0.25, pan: 1, ring: 0.2, rock: 1 }); assert.equal(R.taps[R.on], on, 'a little nearer is the same echo'); c.currentTime = 4; s.space({ echo: 0.6, loud: 0.2, pan: -1, ring: 0, rock: 0 }); assert.equal(R.taps[R.on], off); assert.equal(off.d.delayTime.at(4), 0.6); assert.equal(on.d.delayTime.at(5), 0.3, 'never drawn longer while it plays'); assert.ok(gain(on, 5) < 0.001 && gain(off, 6) > 0.19 && R.ring.gain.at(8) < 0.001); void a; void b;
  const t = new Tape(s); s.space({ echo: 0.5 }); assert.equal(t.list[0].k, 'space'); t.stop();
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'); assert.ok(main.includes('s.pan = s.way[0] * e[0] + s.way[1] * e[2]; sound.space(s);'), 'heard from the side you see it on');
});
