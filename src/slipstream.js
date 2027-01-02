// The slipstream: close behind another rider the air is already moving with you, so there is less of it to push. Pure (tested): every phone
// works it out for its own rider from where the others are, so nothing is sent.
// Measured and worked out for riders sitting up, as ours do: 27 % less drag right on the wheel in front, 25 % a metre behind it (Blocken et al.,
// Computers & Fluids 71, 2013). Further back nobody has numbers for two bicycles: there it fades as a wake does, and is gone at FAR. Real wakes
// are narrower than WIDE, but nobody steers by a feeling they can't see.
export const WAKE = {
  MOST: 0.271, HALF: 3.4, FAR: [8, 12],     // share of the drag saved on the wheel; m of gap by which half of it is gone; m over which the rest goes
  BIKE: 1.75, BESIDE: 0.9,                  // m from axle to axle point of two riders whose wheels touch; m along at which you are beside them and in the wind again
  WIDE: [0.5, 0.06],                        // m to the side by which a good half is gone, and how much wider for each m of gap
  HEIGHT: [1, 2.4], WITH: [0.6, 0.85],      // m above or below the wake; how much the same way both go (cosine)
  SPEED: [3, 5], MORE: 0.3, CAP: 0.34,      // m/s of the rider in front; what the next rider's wake adds to the best; the most there is
  EASE: 2.5, FELT: 0.06,                    // 1/s it comes and goes; the share from which it is shown and counted
};
const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// share of the drag saved with a gap of g m between the wheels, straight behind
export const behind = (g) => (g >= WAKE.FAR[1] ? 0 : (WAKE.MOST / (1 + (Math.max(0, g) / WAKE.HALF) ** 2)) * (1 - ss(...WAKE.FAR, g)));
// what one rider o in front saves me; both: { x, y, z, yaw, speed, out }
export function wake(me, o) {
  if (me.out || o.out || !(o.speed > WAKE.SPEED[0])) return 0;
  const dx = o.x - me.x, dz = o.z - me.z, d = Math.hypot(dx, dz); if (d > WAKE.BIKE + WAKE.FAR[1] || d < 0.05) return 0;
  const turn = Math.atan2(Math.sin(o.yaw - me.yaw), Math.cos(o.yaw - me.yaw)), yaw = me.yaw + turn / 2, fx = -Math.sin(yaw), fz = -Math.cos(yaw);   // (half way between the two headings: behind them round a bend too)
  const along = dx * fx + dz * fz, side = dx * fz - dz * fx; if (along <= WAKE.BESIDE) return 0;
  const g = along - WAKE.BIKE, w = WAKE.WIDE[0] + WAKE.WIDE[1] * Math.max(0, g);
  return behind(g) * ss(WAKE.BESIDE, WAKE.BIKE, along) * Math.exp(-((side / w) ** 2) * 0.7) * ss(...WAKE.WITH, Math.cos(turn)) * (1 - ss(...WAKE.HEIGHT, Math.abs(o.y - me.y))) * ss(...WAKE.SPEED, o.speed);
}
// from all of them: the best wake, and a little more where a second one lies over it
export function shelter(me, riders) {
  let a = 0, b = 0; for (const o of riders) { const w = wake(me, o); if (w > a) { b = a; a = w; } else if (w > b) b = w; }
  return Math.min(WAKE.CAP, a + b * WAKE.MORE);
}
// as it reaches the rider: it comes and goes, it never jumps
export const easeTo = (was, to, dt) => { const v = was + (to - was) * (1 - Math.exp(-WAKE.EASE * dt)); return v < 1e-4 && !to ? 0 : v; };
// how full the little bar is, 0 .. 1, and the sound of the wind that is left
export const shown = (tow) => (tow < WAKE.FELT ? 0 : Math.min(1, tow / WAKE.MOST));
export const windLeft = (tow) => 1 - 0.55 * Math.min(1, (tow || 0) / WAKE.MOST);
