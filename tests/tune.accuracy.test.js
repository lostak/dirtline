// A trail's tune (src/tune.js) and who plays it (src/band.js): always the same for a name, in key, in its place, growing with the ride; and never heard once the frames stop.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TUNE, MODES, BEATS, tuneOf, notesAt, chordNotes, chordOf, scaleOf, stepOf, whenOf, Energy } from '../src/tune.js';
import { Band, BAND } from '../src/band.js';
import { FakeCtx, FakeParam } from './fakeaudio.js';

const names = Array.from({ length: 300 }, (_, i) => `Trail ${i}`), all = (t, layers, bars = 8) => Array.from({ length: bars * 16 }, (_, s) => notesAt(t, Math.floor(s / 16), s % 16, layers).map((n) => ({ ...n, s }))).flat();
test('the same name gives the same tune, whatever its case; different names spread over all keys, modes and beats', () => {
  assert.deepEqual(tuneOf('A-Line'), tuneOf('A-Line')); assert.deepEqual({ ...tuneOf('A-LINE'), name: 0 }, { ...tuneOf('a-line'), name: 0 }); const T = names.map(tuneOf), share = (f) => { const c = {}; for (const t of T) c[f(t)] = (c[f(t)] || 0) + 1 / T.length; return c; };
  const m = share((t) => t.mode), b = share((t) => t.beat), r = share((t) => t.root); assert.equal(Object.keys(r).length, 12); for (const k in MODES) assert.ok(m[k] > 0.15, `${k} ${m[k]}`); for (const k in BEATS) assert.ok(b[k] > 0.22, `${k} ${b[k]}`);
  assert.ok(new Set(T.map((t) => JSON.stringify([t.root, t.mode, t.beat, t.bpm, t.chords, t.line.map((o) => o.n)]))).size >= 298);
});
test('every note is in the key and in its part of the keyboard, chords are never diminished, the bass is on them', () => {
  for (const name of names.slice(0, 120)) {
    const t = tuneOf(name), S = scaleOf(t); assert.ok(t.bpm >= BEATS[t.beat].bpm[0] && t.bpm <= BEATS[t.beat].bpm[1]);
    for (const n of all(t, 4)) { if (!n.m) continue; assert.ok(S.includes(n.m % 12), `${name} ${n.p} ${n.m}`); const [a, b] = { pad: TUNE.PAD, bass: [TUNE.BASS[0], TUNE.BASS[1] + 12], pluck: [TUNE.LEAD[0] - 6, TUNE.LEAD[1] + 6], arp: [TUNE.PAD[0] + 12, TUNE.PAD[1] + 12] }[n.p]; assert.ok(n.m >= a && n.m <= b, `${name} ${n.p} ${n.m}`); }
    for (let bar = 0; bar < 8; bar++) { const M = MODES[t.mode].at, d = chordOf(t, bar), up = (k) => M[(d + k) % 7] + 12 * Math.floor((d + k) / 7) - M[d]; assert.equal(up(4), 7, `${t.mode} ${d}: a pure fifth`); const C = chordNotes(t, bar); assert.equal(C.length, 4); const first = notesAt(t, bar, BEATS[t.beat].bass[0][0], 1).find((n) => n.p === 'bass'); assert.equal(first.m % 12, (t.root + M[d]) % 12, 'the bass on the root'); }
  }
});
test('on the beat the melody rests on the chord, and it comes back: bars 1 and 2 are bars 3 and 4', () => {
  for (const name of names.slice(0, 80)) { const t = tuneOf(name), L = all(t, 2).filter((n) => n.p === 'pluck'); assert.ok(L.length >= 20 && L.length <= 32, `${L.length}`); for (const n of L) if (n.s % 8 === 0) { const C = chordNotes(t, Math.floor(n.s / 16)).map((m) => m % 12); assert.ok(C.includes(n.m % 12), `${name} at ${n.s}`); }
    const part = (k) => L.filter((n) => Math.floor(n.s / 32) === k).map((n) => n.s % 32).join(); assert.equal(part(0), part(1)); assert.equal(part(0), part(3)); }
});
test('the faster, the more of it: each layer adds, nothing drops out, and in the air there are no drums', () => {
  for (const name of names.slice(0, 40)) { const t = tuneOf(name), n = [0, 1, 2, 3, 4].map((l) => all(t, l).length); for (let i = 1; i < 5; i++) assert.ok(n[i] > n[i - 1], `${name}: ${n}`); assert.ok(!all(t, 0).some((q) => ['bass', 'kick', 'snare', 'hat'].includes(q.p))); for (let s = 0; s < 64; s++) assert.ok(!notesAt(t, s >> 4, s & 15, 4, false).some((q) => ['kick', 'snare', 'hat'].includes(q.p))); }
});
test('time goes on evenly, the odd sixteenths a little late', () => { for (const name of names.slice(0, 30)) { const t = tuneOf(name); for (let s = 0; s < 64; s++) assert.ok(whenOf(t, s + 1) - whenOf(t, s) > stepOf(t) * 0.8); assert.ok(Math.abs(whenOf(t, 64) - 64 * stepOf(t)) < 1e-9); } });
test('it grows quickly, goes slowly, holds in the air, and the clock asks for a beat', () => {
  const E = new Energy(), run = (s, o) => { let r; for (let t = 0; t < s; t += 1 / 60) r = E.step(1 / 60, { speed: 0, ...o }); return r; }; assert.equal(run(1, {}).layers, 0); assert.equal(run(4, { speed: 9 }).layers, 3); assert.equal(run(2, { speed: 14 }).layers, 4);
  assert.equal(run(1, { speed: 2 }).layers, 3, 'a slow corner is not the end of it'); const up = run(1, { speed: 14, air: true }); assert.equal(up.drums, false); const down = E.step(1 / 60, { speed: 14 }); assert.ok(down.landed && down.drums); assert.ok(!E.step(1 / 60, { speed: 14 }).landed); run(0.3, { speed: 14, air: true }); assert.ok(!E.step(1 / 60, { speed: 14 }).landed, 'a hop is no flight');
  run(20, { speed: 0 }); assert.equal(run(3, { race: true }).layers, 2); run(20, {}); assert.equal(run(5, { speed: 14, calm: true }).layers, 1);
});

class Ctx extends FakeCtx {
  constructor() { super(); this.rate = 8000; }
  createDelay() { const n = this.createGain(); n.delayTime = new FakeParam(0); return n; }
  createDynamicsCompressor() { const n = this.createGain(); for (const k of ['threshold', 'ratio', 'attack', 'release']) n[k] = new FakeParam(0); return n; }
  createOscillator() { const o = super.createOscillator(), s = o.start; o.detune = new FakeParam(0); o.start = (t) => { o.started = t; s.call(o, t); }; return o; }
}
test('the band writes a quarter of a second ahead and no further, ends every note, and is silent soon after the last frame', () => {
  const c = new Ctx(), b = new Band(c, c.destination), o = { speed: 14, air: false, calm: false }; b.play('A-Line'); for (let i = 0; i < 60 * 12; i++) { c.currentTime = i / 60; b.frame(1 / 60, o, 2); }
  const now = c.currentTime, N = [...c.oscs, ...c.sources]; assert.ok(N.length > 200, `${N.length}`); for (const n of N) { assert.ok(n.started <= now + BAND.AHEAD[0] + 0.2, `${n.started}`); assert.ok(n.stopped > n.started && n.stopped < n.started + 5); }
  assert.ok(b.out.gain.at(now + 0.1) > 0.5); assert.ok(b.out.gain.at(now + 2) < 0.002); const quiet = c.oscs.length; b.stop(); assert.ok(b.out.gain.at(now + 1) < 0.001); b.frame(1 / 60, o, 2); assert.equal(c.oscs.length, quiet, 'nothing more once it is off');
});
test('on a slow machine it writes further ahead: no gap in the music at two frames a second, and quick again once the frames are', () => {
  const c = new Ctx(), b = new Band(c, c.destination), o = { speed: 14, air: false, calm: false }; b.play('A-Line'); let dry = 0, low = 9; for (let i = 0; i < 40; i++) { c.currentTime = i * 0.5; b.frame(0.5, o, 2); if (i > 6) { if (b.next < c.currentTime + 0.5) dry++; low = Math.min(low, b.out.gain.at(c.currentTime + 0.49)); } }
  assert.equal(dry, 0, 'written to the next frame and past it'); assert.ok(low > 0.5, `${low}`); assert.equal(Band.ahead(1 / 60), BAND.AHEAD[0]); assert.equal(Band.ahead(9), BAND.AHEAD[1]);
  for (let i = 1; i < 300; i++) { c.currentTime = 20 + i / 60; b.frame(1 / 60, o, 2); } assert.equal(Band.ahead(b.slow), BAND.AHEAD[0]);
});
test('another trail waits for the end of the phrase, the clock does not; a page that stood still goes on without a burst', () => {
  const c = new Ctx(), b = new Band(c, c.destination), o = { speed: 9, air: false, calm: false }; let t = 0; const go = (s) => { for (const end = t + s; t < end; t += 1 / 60) { c.currentTime = t; b.frame(1 / 60, o, 1); } };
  b.play('A-Line'); go(5); b.play('Dirt Merchant'); go(1); assert.equal(b.tune.name, 'A-Line'); go(8 * 16 * stepOf(b.tune)); assert.equal(b.tune.name, 'Dirt Merchant'); go(3); b.play('Crank It Up', true); assert.equal(b.tune.name, 'Crank It Up'); assert.equal(b.step, 0); go(3);
  const n = c.oscs.length; t += 60; go(0.3); assert.ok(c.oscs.length - n < 60, `${c.oscs.length - n}`); assert.ok(b.next > t - 0.1);
});
test('it builds up by its own clock: as soon on a machine with few frames, whose game runs behind', () => {
  const after = (every, dt) => { const c = new Ctx(), b = new Band(c, c.destination), o = { speed: 12, air: false, calm: false }; b.play('A-Line'); for (let t = 0; t < 20; t += every) { c.currentTime = t; b.frame(dt, o, 2); if (b.now.layers >= 3) return t; } return 99; };
  const fast = after(1 / 60, 1 / 60), slow = after(1, 0.05); assert.ok(fast < 12, `${fast}`); assert.ok(slow < fast + 2.1, `${slow} s against ${fast} s`);
});
