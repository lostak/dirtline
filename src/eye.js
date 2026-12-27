// Eyes adjust: riding out of the sun into deep forest, the view brightens over a second or two so the shade shows
// its detail; back in the open it settles again, a little faster, as a pupil (or a camera's auto exposure) does.
// Read from the tree-shade field (src/treeshade.js) under and ahead of the rider, never from the screen: nothing
// to read back from the GPU, and a white rock or a dark jersey in view can't make the picture pump.
export const EYE = {
  SUN: 0.45, SKY: 0.55,       // the two lights' shares of a clear day on open ground (as lightLevelOf)
  POW: 0.7,                   // how much of the loss is made up (1 = all of it: shade as bright as the open)
  MAX: 1.95,                  // the most the exposure rises
  UP: 1.4, DOWN: 0.55,        // s: time to adjust (1/e) into the shade, and back into the light
  AHEAD: [0, 5, 11, 18],      // m ahead of the rider looked at
};
// exposure factor for the light reaching the ground: shares of the open sun and sky, 0..1 each
export function eyeWant(sun, sky) {
  const v = Math.max(0.05, EYE.SUN * sun + EYE.SKY * sky);
  return Math.min(EYE.MAX, Math.max(1, Math.pow(v, -EYE.POW)));
}
export class Eye {
  constructor() { this.k = 1; this.cut = true; }
  reset() { this.cut = true; }
  // at(x, z) -> [sun, sky] shares there, or null where the look ahead ends (a house: what lies in it and behind it isn't seen, and counted as
  // deep shade it washed out the sunny street in front); (x, z) the rider, (dx, dz) the way they face; on: how much it adjusts (none by
  // night: there the lamp decides)
  update(dt, at, x, z, dx, dz, on = true) {
    let want = 1;
    if (on) {
      let su = 0, sk = 0, n = 0;
      for (const d of EYE.AHEAD) { const v = at(x + dx * d, z + dz * d); if (!v) break; su += v[0]; sk += v[1]; n++; }
      if (n) want = 1 + (eyeWant(su / n, sk / n) - 1) * Math.min(1, Number(on)); else want = this.k;
    }
    if (this.cut) { this.k = want; this.cut = false; } else this.k += (want - this.k) * (1 - Math.exp(-dt / (want > this.k ? EYE.UP : EYE.DOWN)));
    return this.k;
  }
}

// The other half of what a camera does: pale ground (sand, bare rock, snow) needs less light than woods and meadows. How light the land
// round the rider is comes from its own photo and the snow on it, one place a frame, so it goes slowly and nothing on the screen moves it.
export const METER = {
  Y: [0.1, 0.42],             // the ground's own lightness (0..1, linear) from which it needs less light, and at which it needs none
  R: 45, N: 9,                // m round the rider looked at, and in how many places
  T: 3,                       // s to adjust (1/e)
};
export const landNeed = (y) => { const t = Math.min(1, Math.max(0, (y - METER.Y[0]) / (METER.Y[1] - METER.Y[0]))); return 1 - t * t * (3 - 2 * t); };
export class Meter {
  constructor() { this.reset(); }
  reset() { this.k = 1; this.i = 0; this.seen = new Array(METER.N).fill(null); this.cut = true; }
  // at(x, z): the ground's lightness there, or undefined while its photo isn't in
  update(dt, at, x, z) {
    const n = METER.N, first = this.cut ? n : 1;
    for (let q = 0; q < first; q++) { const i = this.i++ % n, a = i * 2.39996, r = METER.R * Math.sqrt(i / (n - 1)), y = at(x + Math.cos(a) * r, z + Math.sin(a) * r); if (y !== undefined) this.seen[i] = y; }
    let s = 0, c = 0; for (const y of this.seen) if (y !== null) { s += y; c++; }
    if (!c) return this.k;
    const want = landNeed(s / c); if (this.cut) { this.k = want; this.cut = false; } else this.k += (want - this.k) * (1 - Math.exp(-dt / METER.T));
    return this.k;
  }
}
