// What stands round the rider and is laid out by hand (grass, bushes, trees) leaves out what the camera can't see.
// Is a square of ground (centre dx, dz from the camera, half its diagonal r) in view? view: { fx, fz (the way the camera
// faces, level, unit), tan (of half its sideways view) }. TURN leaves room to turn before the tufts are laid out again.
export const TURN = 0.14;    // rad: about 8 degrees
export function inView(dx, dz, r, view) {
  const on = dx * view.fx + dz * view.fz + r, off = Math.abs(dx * view.fz - dz * view.fx);
  return on > 0 && off <= on * view.tan + r;
}
export function viewOf(camera) {
  const e = camera.matrixWorld.elements, fx = -e[8], fz = -e[10], l = Math.hypot(fx, fz);
  const v = Math.tan(camera.fov * Math.PI / 360) / (camera.zoom || 1), h = v * camera.aspect; let half = Math.atan(h) + TURN * 1.5;
  // looking up or down, or leaning, a corner of the picture sees further round than its middle
  for (const a of [-h, h]) for (const b of [-v, v]) {
    const x = a * e[0] + b * e[4] - e[8], z = a * e[2] + b * e[6] - e[10]; half = Math.max(half, Math.abs(Math.atan2(x * fz - z * fx, x * fx + z * fz)) + TURN * 1.05);
  }
  // looking almost straight up or down, or very wide: everything round about may show
  return l < 0.35 || half > 1.35 ? null : { fx: fx / l, fz: fz / l, tan: Math.tan(half) };
}
