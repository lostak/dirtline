// What the land does to the ride's sounds. A rock wall across from you throws them back, as much later as sound takes there and back; between walls, in a
// canyon or a cutting, they ring; among trees they come back a little from every trunk, soft and at once; out on an open ridge they are gone. Worked out from the
// ground round you a few times a minute's riding (heardAt: pure), and played by src/sound.js over everything the ride sounds like. Tests: tests/space.accuracy.test.js.
export const SPACE = {
  EVERY: 0.7,                                    // s between two looks at the land
  AT: [14, 20, 28, 40, 56, 80, 110, 150, 200],   // m out the land is looked at, in WAYS directions
  WAYS: 12, STEEP: 0.7, OVER: 5,                // a wall: rises so many m a metre, and stands so many m over your ears
  SPEED: 343, FIRST: 24,                         // m/s; m: a wall nearer than that is heard as the place's own ring, no echo of its own
  ECHO: { LOUD: 0.4, REF: 40, TALL: 25 },        // how loud at the most, up to what distance, and how tall a wall has to stand for that
  RING: { ROCK: 0.5, NEAR: 60, WOODS: 0.14, R: 16 },   // how much rings when walls stand all round (within NEAR m), and in closed woods
  LONG: 0.55, DULL: [5200, 1500],                // s the ring lasts; Hz its treble goes to, among rocks .. in the woods
};
const c01 = (v) => (v > 0 ? Math.min(1, v) : 0);
/** at x, y (the ears), z: { echo: s until it comes back, loud, way: [x, z] to that wall, ring, rock: 0 woods .. 1 rock }. height(x, z) -> m or NaN; cover(x, z) -> 0 .. 1 or undefined */
export function heardAt(x, y, z, height, cover) {
  const S = SPACE, E = S.ECHO; let best = 0, at = 0, side = [0, 0], near = 0;
  for (let i = 0; i < S.WAYS; i++) {
    const a = i / S.WAYS * 2 * Math.PI, sx = Math.sin(a), cz = Math.cos(a), up = (r) => height(x + sx * r, z + cz * r); let r0 = 7, foot = 0, top = -Infinity;
    for (const r of S.AT) { const h = up(r); if (!(h === h)) break;
      // the first thing that stands over you: where its foot is, and whether it is steep enough there (behind a gentle hill nothing is heard)
      if (!foot && h > y + S.OVER) { let lo = r0; foot = r; for (let k = 0; k < 4; k++) { const m = (lo + foot) / 2; if (up(m) > y + S.OVER / 2) foot = m; else lo = m; } if (up(foot + 7) - up(foot - 1) < 8 * S.STEEP) { foot = 0; break; } }
      if (foot) { if (h < top) break; top = h; }
      r0 = r; }
    if (!foot) continue; const tall = c01((top - y) / E.TALL); near += foot < S.RING.NEAR ? tall : 0;
    const k = tall * Math.min(1, E.REF / foot) ** 1.5; if (foot >= S.FIRST && k > best) { best = k; at = foot; side = [sx, cz]; }
  }
  let woods = 0, n = 0; if (cover) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const c = cover(x + i * S.RING.R, z + j * S.RING.R); if (c !== undefined) { woods += c; n++; } } woods = n ? woods / n : 0;
  const rock = S.RING.ROCK * c01(near / S.WAYS * 1.4), leaf = S.RING.WOODS * c01(woods * 1.3), ring = rock + leaf * (1 - rock / S.RING.ROCK);
  return { echo: best ? 2 * at / S.SPEED : 0, loud: E.LOUD * best * (1 - 0.6 * c01(woods)), way: side, ring, rock: ring > 0 ? rock / ring : 0 };
}
/** the ring itself: noise that dies away, a different one in each ear, its first 12 ms silent */
export function ringOf(rate, seed = 7) {
  const n = Math.round(rate * SPACE.LONG), skip = Math.round(rate * 0.012), out = [new Float32Array(n), new Float32Array(n)]; let s = seed;
  for (const d of out) { let e = 0; for (let i = skip; i < n; i++) { s = Math.imul(s ^ (s >>> 15), 2246822519) + 2654435769 | 0; const k = (i - skip) / (n - skip); d[i] = ((s >>> 0) / 2147483648 - 1) * Math.exp(-5.5 * k) * (1 - k); e += d[i] * d[i]; } e = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) d[i] *= e; }
  return out;
}
/** What plays it (set: what heardAt says, with pan: -1 .. 1, how far to the right of you that wall is), hung on the ride's sound `from`, out to the speakers. c: the sound card */
export class Space {
  constructor(c, from) {
    this.c = c; const thin = c.createBiquadFilter(); thin.type = 'highpass'; thin.frequency.value = 320; from.connect(thin);   // (the wind in your ears comes back from nowhere)
    // two echoes, one fading out while the other fades in: a delay that is drawn longer while it plays howls
    this.taps = [0, 1].map(() => { const d = c.createDelay(1.5), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); f.type = 'lowpass'; f.frequency.value = 2400; g.gain.value = 0; thin.connect(d).connect(f).connect(g).connect(p).connect(c.destination); return { d, g, p, s: 0 }; }); this.on = 0;
    const [l, r] = ringOf(c.sampleRate), b = c.createBuffer(2, l.length, c.sampleRate); b.getChannelData(0).set(l); b.getChannelData(1).set(r);
    const v = c.createConvolver(); v.normalize = false; v.buffer = b; const f = this.dull = c.createBiquadFilter(), g = this.ring = c.createGain(); f.type = 'lowpass'; f.frequency.value = SPACE.DULL[1]; g.gain.value = 0; thin.connect(v).connect(f).connect(g).connect(c.destination);
  }
  set(s) {
    const t = this.c.currentTime, to = (p, v, k) => p.setTargetAtTime(v, t, k); let T = this.taps[this.on];
    if (s.loud > 0.01 && Math.abs(s.echo - T.s) > 0.02) { to(T.g.gain, 0, 0.12); T = this.taps[this.on = 1 - this.on]; T.s = s.echo; T.d.delayTime.setValueAtTime(s.echo, t); }
    to(T.g.gain, s.loud, 0.3); if (T.p.pan) to(T.p.pan, 0.7 * (s.pan || 0), 0.3); to(this.ring.gain, s.ring, 0.5); to(this.dull.frequency, SPACE.DULL[1] + (SPACE.DULL[0] - SPACE.DULL[1]) * s.rock, 0.5);
  }
}
