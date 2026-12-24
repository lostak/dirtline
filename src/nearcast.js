// Which part of a big joined mesh throws a shadow into the sun's shadow map. The map covers some 28 m round the rider (src/scene.js), but
// jumps, timber and bridges are joined by the hundred metres: without this every one of a chunk's triangles went through the shadow pass,
// a second time over, each frame. Each mesh knows its parts (geometry.userData.parts: [{ start, count, x, y, z, r }], in drawing order);
// while the shadow map is drawn only the run of them that reaches into its box is.

// the run [start, count] over all parts whose ball touches the box of the shadow camera. e: its matrixWorldInverse's elements
export function castRange(parts, e, { left, right, bottom, top, near = 0, far = Infinity }) {
  let a = Infinity, b = 0;
  for (const p of parts) {
    const { x, y, z, r } = p, u = e[0] * x + e[4] * y + e[8] * z + e[12], v = e[1] * x + e[5] * y + e[9] * z + e[13], w = -(e[2] * x + e[6] * y + e[10] * z + e[14]);
    if (u + r < left || u - r > right || v + r < bottom || v - r > top || w + r < near || w - r > far) continue;
    a = Math.min(a, p.start); b = Math.max(b, p.start + p.count);
  }
  return b > a ? [a, b - a] : [0, 0];
}
// the ball round corners from..to (three numbers each) of pos
export function ballOf(pos, from, to) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; let r = 0;
  for (let i = from * 3; i < to * 3; i++) { const k = i % 3; if (pos[i] < lo[k]) lo[k] = pos[i]; if (pos[i] > hi[k]) hi[k] = pos[i]; }
  const c = lo.map((v, k) => (v + hi[k]) / 2);
  for (let i = from * 3; i < to * 3; i += 3) r = Math.max(r, Math.hypot(pos[i] - c[0], pos[i + 1] - c[1], pos[i + 2] - c[2]));
  return { x: c[0], y: c[1], z: c[2], r: r + 0.01 };
}
// (the mesh stands at the origin, unturned, as those chunks do; three.js calls these round the shadow pass alone)
export function castNear(mesh) {
  let s = 0, n = Infinity;
  mesh.onBeforeShadow = (r, o, cam, sun, geo) => { const d = geo.drawRange; s = d.start; n = d.count; if (geo.userData.parts) [d.start, d.count] = castRange(geo.userData.parts, sun.matrixWorldInverse.elements, sun); };
  mesh.onAfterShadow = (r, o, cam, sun, geo) => { geo.drawRange.start = s; geo.drawRange.count = n; };
  return mesh;
}
