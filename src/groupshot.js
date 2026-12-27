// A group photo of a crew: one of you calls it, everybody near counts down three seconds, and each gets the same picture of you all, taken from
// in front, to keep or send on. The picture is a moment of the replay (src/replay.js, src/company.js), so nothing but the call goes over the wire. Pure.
export const GROUP = {
  NEAR: 22,                     // m from whoever called it to be in it
  SLOW: 4,                      // m/s: faster than this you are riding, and the photo goes without you
  SECS: 3, REST: 6000,          // the countdown; ms between two calls
  FILL: 0.9, FOOT: 0.52,        // of the picture's half width and height the riders may fill; and down to here, over the caption
  TALL: 1.95, HALF: 0.7,        // m a rider on a bike stands high, with a hand up; and to each side
  RISE: 0.17, LOW: 1.1,         // how high the camera stands over them, m per m of its distance; and m over the ground at least
  FROM: 3.6, FAR: 34,           // m from their middle, at least and at most
  UP: [0.3, 0.2, 0.1, 0, -0.1, -0.18],   // how far over their middle it looks, of the picture's half height: the first that has them all in
  WAYS: 32,                     // places round them tried
};
export const packPose = (g) => ({ lat: +g.lat.toFixed(6), lon: +g.lon.toFixed(6) });
export function cleanPose(m) { return m && Number.isFinite(m.lat) && Number.isFinite(m.lon) && Math.abs(m.lat) <= 90 && Math.abs(m.lon) <= 180 ? { lat: m.lat, lon: m.lon } : null; }
// what each does with a hand: by their id, so that it is the same in everybody's picture
export const handOf = (id) => { let h = 7; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return ['wave', 'shaka', 'fist'][h % 3]; };

const sub = (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// where a point is in a picture taken from eye towards look: [x, y] in -1 .. 1, and m in front of it. tan: of half the height angle
export function seenAt(p, eye, look, tan, aspect) {
  const f = sub(look, eye), l = Math.hypot(...f) || 1; for (let i = 0; i < 3; i++) f[i] /= l; const h = Math.hypot(f[0], f[2]) || 1e-6, r = [-f[2] / h, 0, f[0] / h], u = [-f[1] * f[0] / h, h, -f[1] * f[2] / h], d = sub(p, eye), z = dot(d, f);
  return [dot(d, r) / (z * tan * aspect), dot(d, u) / (z * tan), z];
}
// the corners a rider takes up
function* corners(r) { for (const y of [0, GROUP.TALL]) for (const [x, z] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) yield { x: r.x + x * GROUP.HALF, y: r.y + y, z: r.z + z * GROUP.HALF }; }
const holds = (riders, eye, look, tan, aspect) => { for (const r of riders) for (const c of corners(r)) { const [x, y, z] = seenAt(c, eye, look, tan, aspect); if (!(z > 0.5) || Math.abs(x) > GROUP.FILL || y > GROUP.FILL || y < -GROUP.FOOT) return false; } return true; };
// Where to take it from: { eye, look }. riders: [{ x, y, z, yaw }]; tan, aspect: the picture's; ground(x, z) -> m; hid(eye, point): is something in between;
// sun: [x, y, z] towards it, or null. In front of most of them, near enough to fill the picture, nobody behind a rise or behind another, the sun at the camera's back
export function groupEye(riders, { tan, aspect, ground, hid = () => false, sun = null }) {
  const n = riders.length, mid = { x: 0, y: 0, z: 0 }; for (const r of riders) { mid.x += r.x / n; mid.y += r.y / n; mid.z += r.z / n; }
  let best = null;
  for (let i = 0; i < GROUP.WAYS; i++) {
    const a = i / GROUP.WAYS * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a); let eye, look, d = GROUP.FROM, ok = false;
    for (; d <= GROUP.FAR; d *= 1.07) {
      eye = { x: mid.x + dx * d, y: 0, z: mid.z + dz * d }; eye.y = Math.max(mid.y + 0.9 + d * GROUP.RISE, ground(eye.x, eye.z) + GROUP.LOW);
      // (as low in the picture as the caption lets them stand: what is over them is the mountain)
      for (const up of GROUP.UP) { look = { x: mid.x, y: mid.y + GROUP.TALL / 2 + up * d * tan, z: mid.z }; if (ok = holds(riders, eye, look, tan, aspect)) break; } if (ok) break;
    }
    let face = 0, behind = 0; const at = [];
    for (const r of riders) {
      const l = Math.hypot(eye.x - r.x, eye.z - r.z) || 1; face += (-Math.sin(r.yaw) * (eye.x - r.x) - Math.cos(r.yaw) * (eye.z - r.z)) / l / n;
      if (hid(eye, { x: r.x, y: r.y + 1.5, z: r.z })) behind++; const [x, , z] = seenAt({ x: r.x, y: r.y + 1, z: r.z }, eye, look, tan, aspect); at.push([x * z, z]);
    }
    let over = 0; for (let p = 0; p < n; p++) for (let q = 0; q < p; q++) { const gap = Math.abs(at[p][0] / at[p][1] - at[q][0] / at[q][1]) * tan * aspect * Math.min(at[p][1], at[q][1]); over += Math.max(0, 1 - gap / 0.8); }
    const s = sun && Math.hypot(sun[0], sun[2]) > 0.2 ? (sun[0] * dx + sun[2] * dz) / Math.hypot(sun[0], sun[2]) : 0, score = face * 1.2 + s * 0.35 - behind / n * 3 - over / n * 1.4 - d * 0.03 - (ok ? 0 : 5);
    if (!best || score > best.score + 1e-9) best = { eye, look, score, ok };
  }
  return best;
}
// what the countdown says
export const poseWords = (by, k) => (k > 0 ? `${by ? `${by} takes a group photo` : 'Group photo'} in ${k}` : 'Smile!');
