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
  // at(x, z) -> [sun, sky] shares there; (x, z) the rider, (dx, dz) the way they face; on: how much it adjusts (none by
  // night: there the lamp decides)
  update(dt, at, x, z, dx, dz, on = true) {
    let want = 1;
    if (on) {
      let su = 0, sk = 0;
      for (const d of EYE.AHEAD) { const [a, b] = at(x + dx * d, z + dz * d); su += a; sk += b; }
      want = 1 + (eyeWant(su / EYE.AHEAD.length, sk / EYE.AHEAD.length) - 1) * Math.min(1, Number(on));
    }
    if (this.cut) { this.k = want; this.cut = false; } else this.k += (want - this.k) * (1 - Math.exp(-dt / (want > this.k ? EYE.UP : EYE.DOWN)));
    return this.k;
  }
}
