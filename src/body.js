// The rider's body: one skin of clothes over a small skeleton, so sleeves, trousers and back bend at the joints
// instead of being separate tubes. Every shape here is a loft (rings along a limb) built once, in the bind pose, and
// shared by every rider; colours come from each rider's own materials, two-tone panels from vertex colours.
// model.js works out where the joints are (landmarks) and calls pose().
import * as THREE from '../vendor/three.module.min.js';
import { PURE } from './cloth.js';
import { WET_U } from './rain.js';
import { LEG_WARM } from './winter.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const ARM = 0.31, THIGH = 0.44, SHIN = 0.42;
// where the ankle sits over the pedal axle: the ball of the foot is on the pedal, so the ankle is above and behind it
export const ANKLE = [0, 0.125, 0.085], HEEL_DROP = 0.13;
export const BONES = ['pelvis', 'chest', 'up0', 'lo0', 'hand0', 'up1', 'lo1', 'hand1', 'thigh0', 'shin0', 'foot0', 'thigh1', 'shin1', 'foot1', 'fa0', 'fb0', 'fc0', 'fa1', 'fb1', 'fc1'];   // (f: the three joints of the fingers)
const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
const X = V(1, 0, 0), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// two-bone IK: joint position for a chain root -> end with segment lengths l1, l2, bending toward `pole`
export function ik(root, end, l1, l2, pole) {
  const d = new THREE.Vector3().subVectors(end, root);
  const L = Math.min(d.length(), l1 + l2 - 1e-3);
  const dir = d.normalize();
  const a = (l1 * l1 - l2 * l2 + L * L) / (2 * L);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  return { joint: root.clone().addScaledVector(dir, a).addScaledVector(side, h), side };
}

// ---------- the skeleton: a matrix per bone from the joint positions ----------
const _n = V(), _t = V(), _b = V();
// y along `dir` (stretched by k), z toward `out` (the side the joint bends to), x across
function frame(m, o, dir, out, k = 1) {
  _t.copy(dir).normalize(); _b.copy(out).addScaledVector(_t, -out.dot(_t)).normalize(); _n.crossVectors(_t, _b);
  return m.makeBasis(_n, _t.multiplyScalar(k), _b).setPosition(o);
}
// j: { hip, chest, up, right, back, arms: [{ sh, el, grip, side, bar }], legs: [{ h, knee, ankle, side, foot (quaternion) }] }
const _d = V(), _e = V();
// the fingers lie round the grip from angle FROM to TO about the bar, R from it: three joints, FALL apart. Opened, each phalanx points on along the hand
const FINGER = { FROM: 0.1, TO: 3.5, R: 0.0275 }, FALL = (FINGER.TO - FINGER.FROM) / 3, _j = new THREE.Matrix4(), _k = new THREE.Matrix4();
function fingers(out, i, open) {
  let on = out[B['hand' + i]]; const by = open * FALL;
  for (let n = 0; n < 3; n++) {
    const m = out[B['fa' + i] + n].copy(on); on = m; if (!open) continue; const q = FINGER.FROM + n * FALL, y = Math.sin(q) * FINGER.R, z = Math.cos(q) * FINGER.R, a = n ? by : by / 2;
    m.multiply(_j.makeRotationX(a).setPosition(0, y, z)).multiply(_k.makeTranslation(0, -y, -z));
  }
}
export function boneMatrices(j, out) {
  const spine = _d.subVectors(j.chest, j.hip), L = spine.length();
  _e.copy(spine).normalize().add(j.up);
  frame(out[B.pelvis], j.hip, _e, j.back);
  frame(out[B.chest], j.chest, spine, j.back, clamp(L / 0.53, 0.85, 1.15));
  j.arms.forEach((a, i) => {
    frame(out[B['up' + i]], a.sh, _e.subVectors(a.el, a.sh), a.side, a.el.distanceTo(a.sh) / ARM);
    const lo = _e.subVectors(a.grip, a.el), k = lo.length() / ARM;
    frame(out[B['lo' + i]], a.el, lo, a.side, k);
    // the hand holds the bar: its x is the bar, its y points on along the forearm
    _n.copy(a.bar); _t.copy(lo).addScaledVector(_n, -lo.dot(_n)).normalize(); _b.crossVectors(_n, _t);
    out[B['hand' + i]].makeBasis(_n, _t, _b).setPosition(a.grip); fingers(out, i, a.open || 0);
  });
  j.legs.forEach((l, i) => {
    frame(out[B['thigh' + i]], l.h, _e.subVectors(l.knee, l.h), l.side, l.knee.distanceTo(l.h) / THIGH);
    frame(out[B['shin' + i]], l.knee, _e.subVectors(l.ankle, l.knee), l.side, l.ankle.distanceTo(l.knee) / SHIN);
    out[B['foot' + i]].makeRotationFromQuaternion(l.foot).setPosition(l.ankle);
  });
  return out;
}

// ---------- building ----------
class Skin {
  constructor() { this.p = []; this.c = []; this.i = []; this.w = []; this.f = []; this.d = []; this.s = []; this.twins = []; }
  // w: [[bone, weight], ...] (at most 3); drape, seam: where it is on the cloth (src/cloth.js)
  vert(p, c, w, drape = [p.x, p.y, p.z, 0], seam = [0, -1, 0, 0]) {
    this.d.push(...drape); this.s.push(...seam);
    this.p.push(p.x, p.y, p.z); this.c.push(c[0], c[1], c[2]);
    for (let k = 0; k < 4; k++) { this.i.push(w[k] ? w[k][0] : 0); this.w.push(w[k] ? w[k][1] : 0); }
    return this.p.length / 3 - 1;
  }
  // rings: arrays of vertex indices of the same length; closed around
  tube(rings, capA = true, capB = true) {
    const from = this.f.length;
    for (let r = 0; r + 1 < rings.length; r++) { const a = rings[r], b = rings[r + 1], n = a.length;
      for (let k = 0; k < n; k++) { const l = (k + 1) % n; this.f.push(a[k], b[k], a[l], a[l], b[k], b[l]); } }
    if (capA) this.cap(rings[0], true); if (capB) this.cap(rings[rings.length - 1], false);
    this.outward(from);
  }
  // turn the faces from `from` on to face out (whichever way round the rings were drawn): their signed volume is positive
  outward(from = 0) {
    const { p, f } = this, a = V(), b = V(), c = V(), o = V().fromArray(p, f[from] * 3); let v = 0;
    for (let k = from; k < f.length; k += 3) { a.fromArray(p, f[k] * 3).sub(o); b.fromArray(p, f[k + 1] * 3).sub(o); c.fromArray(p, f[k + 2] * 3).sub(o); v += a.dot(b.cross(c)); }
    if (v < 0) for (let k = from; k < f.length; k += 3) { const t = f[k + 1]; f[k + 1] = f[k + 2]; f[k + 2] = t; }
  }
  cap(ring, flip) { for (let k = 1; k + 1 < ring.length; k++) flip ? this.f.push(ring[0], ring[k], ring[k + 1]) : this.f.push(ring[0], ring[k + 1], ring[k]); }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.i, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.w, 4));
    if (this.s.some((v, i) => i % 4 === 1 && v >= 0)) { g.setAttribute('drape', new THREE.Float32BufferAttribute(this.d, 4)); g.setAttribute('seam', new THREE.Float32BufferAttribute(this.s, 4)); }
    g.setIndex(this.f); g.computeVertexNormals();
    // (two rings in one place, where one colour ends and the next begins: lit as one)
    const N = g.attributes.normal, a = V(), b = V(); for (const [i, j] of this.twins) { a.fromBufferAttribute(N, i).add(b.fromBufferAttribute(N, j)).normalize(); N.setXYZ(i, a.x, a.y, a.z); N.setXYZ(j, a.x, a.y, a.z); }
    return g;
  }
}
const mix2 = (a, b, t) => t <= 0 ? [[a, 1]] : t >= 1 ? [[b, 1]] : [[a, 1 - t], [b, t]];
// table lookup with smooth steps: rows [s, v0, v1, ...]
function table(rows, s) {
  if (s <= rows[0][0]) return rows[0].slice(1);
  for (let k = 1; k < rows.length; k++) if (s <= rows[k][0]) {
    const a = rows[k - 1], b = rows[k], t = smooth(a[0], b[0], s) * 0.5 + 0.5 * (s - a[0]) / (b[0] - a[0]);
    return a.slice(1).map((v, i) => v + (b[i + 1] - v) * t);
  }
  return rows[rows.length - 1].slice(1);
}
// a point on a two-segment limb with a rounded joint, and its direction
function limbAt(a, j, b, s, l1, round) {
  const d1 = V().subVectors(j, a).normalize(), d2 = V().subVectors(b, j).normalize();
  if (s <= l1 - round) return [a.clone().addScaledVector(d1, s), d1];
  if (s >= l1 + round) return [j.clone().addScaledVector(d2, s - l1), d2];
  const t = (s - l1 + round) / (2 * round), p = j.clone().addScaledVector(d1, -round * (1 - t) ** 2).addScaledVector(d2, round * t * t);
  return [p, d1.clone().multiplyScalar(1 - t).addScaledVector(d2, t).normalize()];
}
const ring = (n, fn) => Array.from({ length: n }, (_, k) => fn((k / n) * Math.PI * 2, k));
const sup = (v, e) => Math.sign(v) * Math.abs(v) ** e;

// How cloth creases at a bent joint: in a fan, from the inside of the bend outwards. d: m along the limb from the joint, z: towards the
// outside, r: how thick the limb is; returns d as the creases count it (close together inside, far apart outside), and d itself away from the joint
export function fan(d, z, r) { const R = r * 1.3, k = Math.exp(-((d / 0.09) ** 2)); return d + (Math.atan2(d, R + z) * R - d) * k; }
// sleeves and trouser legs. rows: [s along the limb, half width across, half width in the bend's plane, offset toward the
// outside of the bend]; colour(s, angle) and fold(s, angle) in metres; edges: where (s) one colour ends sharply and the next begins;
// cloth: { at, slack(s, angle) }: which piece of cloth it is (they crease differently), how loose it hangs there, 0 .. 1
function limb(skin, { a, j, b, side, l1, rows, n, steps, round, colour, fold, weights, edges = [], cloth = null }) {
  const s0 = rows[0][0], s1 = rows[rows.length - 1][0], rings = [], E = 1e-5;
  const at = Array.from({ length: steps + 1 }, (_, r) => s0 + (s1 - s0) * r / steps).filter((s) => edges.every((e) => Math.abs(e - s) > (s1 - s0) / steps * 0.3)).concat(edges.flatMap((e) => [e - E, e + E])).sort((x, y) => x - y);
  for (const s of at) {
    const [p, t] = limbAt(a, j, b, s, l1, round), [rx, rz, off] = table(rows, s);
    const out = side.clone().addScaledVector(t, -side.dot(t)).normalize(), across = V().crossVectors(t, out), w = weights(s);
    rings.push(ring(n, (q) => { const f = fold ? fold(s, q) : 0;
      return skin.vert(p.clone().addScaledVector(across, Math.cos(q) * (rx + f)).addScaledVector(out, -Math.sin(q) * (rz + f) + off), colour(s, q), w, ...(cloth ? [[Math.cos(q) * rx, cloth.at * 3 + fan(s - l1, -Math.sin(q) * rz, rz), -Math.sin(q) * rz, cloth.slack(s, q)], [s, 1, Math.sin(q), Math.cos(q) * (cloth.out || 1)]] : [])); }));
    if (edges.some((e) => Math.abs(e + E - s) < E / 2)) rings[rings.length - 1].forEach((v, k) => skin.twins.push([v, rings[rings.length - 2][k]]));
  }
  skin.tube(rings);
}

// How finely the clothes are cut: 1 for everyone; FINE times the points round a limb and the rings along it for the one rider seen from close by (bodyParts)
let F = 1; const FINE = 1.7, more = (n) => Math.round(n * F);
// a list of rows with rows between them, on a smooth curve through its own
export function between(rows, k = F) {
  if (k <= 1) return rows; const m = Math.ceil(k), out = [], at = (i) => rows[Math.min(rows.length - 1, Math.max(0, i))];
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < m; j++) { const t = j / m, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; out.push(b.map((v, q) => v + 0.5 * t * (c[q] - a[q] + t * (2 * a[q] - 5 * v + 4 * c[q] - d[q] + t * (3 * (v - c[q]) + d[q] - a[q]))))); }
  out.push(rows[rows.length - 1]); return out;
}

const PLAIN = [1, 1, 1];
const SKIN = [0.5, 0.29, 0.175], SOCK = [0.62, 0.62, 0.6];
const DARK = [0.028, 0.03, 0.036], GREY = [0.09, 0.095, 0.11], SOLE = [0.42, 0.34, 0.24], LIGHT = [0.5, 0.52, 0.55];

// how loose the jersey hangs by t: on the back, on the chest (bent forward, that side has cloth to spare)
const HANG = [[0, 0.85, 0.8], [0.2, 1, 1], [0.42, 0.75, 1], [0.65, 0.3, 0.8], [0.85, 0.22, 0.5], [1, 0.3, 0.3]];
// the torso's outline by t (0 hem .. 1 collar): half width, half depth, squareness
const TORSO = [[0, 0.164, 0.138], [0.12, 0.158, 0.13], [0.35, 0.148, 0.113], [0.62, 0.186, 0.127], [0.8, 0.194, 0.12], [0.92, 0.136, 0.09], [1, 0.07, 0.07]];
function build(j) {
  const jersey = new Skin(), pants = new Skin(), gear = new Skin();
  // ----- torso -----
  const spine = V().subVectors(j.chest, j.hip).normalize(), back = V().crossVectors(X, spine).normalize();
  if (back.dot(j.back) < 0) back.negate();
  const S = (y, z) => j.hip.clone().addScaledVector(spine, y).addScaledVector(back, z);
  const L = j.hip.distanceTo(j.chest);
  const curve = new THREE.CatmullRomCurve3([S(-0.05, -0.01), S(0.1, 0.022), S(L * 0.55, 0.035), S(L * 0.85, 0.02), j.chest.clone().addScaledVector(spine, 0.05), j.chest.clone().add(V(0, 0.125, -0.075))], false, 'centripetal');
  const TW = (t) => mix2(B.pelvis, B.chest, smooth(0.12, 0.72, t));
  const along = new Map();
  const wrap = (t, q, out = 0) => {   // a point on the torso: q 0 = the rider's right, PI/2 = back
    let at = along.get(t);
    if (!at) { const up = V().crossVectors(X, curve.getTangent(t)).normalize(); along.set(t, at = { c: curve.getPoint(t), up: up.dot(back) < 0 ? up.negate() : up, r: table(TORSO, t) }); }
    const { up, r: [rx, rz] } = at, c = at.c.clone();
    const f = 0.0045 * Math.sin(t * 46 + Math.sin(q * 2) * 2.2) * smooth(0.5, 0.2, t) + 0.004 * Math.sin(q * 9 + t * 5) * smooth(0.12, 0, t);
    return c.addScaledVector(X, sup(Math.cos(q), 0.86) * (rx + f + out)).addScaledVector(up, sup(Math.sin(q), 0.86) * (rz + f + out));
  };
  const cut = { jersey: [], gear: [] };        // index ranges the wearer sees of themselves: forearms; gloves and shoes
  const rings = []; const NT = more(24), NQ = more(28);
  for (let r = 0; r <= NT; r++) { const t = r / NT, w = TW(t);
    // two-tone cut: dark flanks that sweep up to the armpits, dark hem and collar
    const [rx, rz] = table(TORSO, t), [sb, sf] = table(HANG, t);
    rings.push(ring(NQ, (q) => { const c = Math.cos(q), s = -Math.sin(q); return jersey.vert(wrap(t, -q), PLAIN, w, [c * rx, t * 0.56, s * rz, sf + (sb - sf) * (0.5 + 0.5 * s)], [t, 0, s, c]); })); }
  jersey.tube(rings, true, true);
  // ----- pelvis (trousers) -----
  { const c = new THREE.CatmullRomCurve3([S(0.11, 0.012), S(0.03, 0.0), S(-0.06, -0.005), S(-0.13, -0.03)]), rs = [];
    const rows = [[0, 0.12, 0.08], [0.25, 0.14, 0.1], [0.55, 0.158, 0.128], [0.8, 0.135, 0.112], [0.95, 0.08, 0.07], [1, 0.02, 0.02]];
    const NP = more(12); for (let r = 0; r <= NP; r++) { const t = r / NP, p = c.getPoint(t), [rx, rz] = table(rows, t);
      rs.push(ring(more(20), (q) => pants.vert(p.clone().addScaledVector(X, Math.cos(q) * rx).addScaledVector(back, Math.sin(q) * rz * (1 + 0.1 * Math.abs(Math.cos(q)) * Math.max(0, Math.sin(q)))), t < 0.14 ? [0.4, 0.4, 0.4] : PLAIN, [[B.pelvis, 1]], [Math.cos(q) * rx, -t * 0.26, Math.sin(q) * rz, 0.64 - 0.35 * Math.sin(q)], [t, 0, Math.sin(q), Math.cos(q)]))); }
    pants.tube(rs); }
  // ----- arms -----
  j.arms.forEach((a, i) => {
    const up = B['up' + i], lo = B['lo' + i], hand = B['hand' + i], sg = i ? -1 : 1;
    limb(jersey, { a: a.sh, j: a.el, b: a.grip, side: a.side, l1: ARM, round: 0.055, n: more(14), steps: more(26),
      rows: [[-0.075, 0.05, 0.05, 0], [-0.045, 0.082, 0.078, 0], [0.01, 0.082, 0.076, 0], [0.1, 0.066, 0.064, 0], [0.24, 0.056, 0.056, 0], [0.31, 0.055, 0.056, 0.006], [0.38, 0.054, 0.052, 0], [0.47, 0.045, 0.042, 0], [0.525, 0.036, 0.032, 0], [0.53, 0.03, 0.026, 0]],
      fold: (s, q) => 0.0042 * Math.sin(s * 95 + Math.sin(q) * 2.4) * smooth(0.16, 0.03, Math.abs(s - ARM)) + 0.003 * Math.sin(s * 70 + q * 2) * smooth(0.42, 0.5, s),
      colour: () => PLAIN, cloth: { at: 1 + i, slack: (s, q) => clamp(0.4 + 0.6 * Math.exp(-(((s - ARM) / 0.1) ** 2)) + 0.4 * Math.exp(-(((s - 0.02) / 0.07) ** 2)) * (0.5 + 0.5 * Math.sin(q)) + 0.3 * smooth(0.42, 0.5, s), 0, 1) },
      weights: (s) => s < 0.1 ? mix2(B.chest, up, smooth(-0.07, 0.07, s)) : s < 0.45 ? mix2(up, lo, smooth(ARM - 0.06, ARM + 0.06, s)) : mix2(lo, hand, smooth(0.49, 0.56, s)) });
    { const n = more(14), caps = (n - 2) * 6; cut.jersey.push([jersey.f.length - n * 6 * more(10) - caps, jersey.f.length - caps]); }     // from the elbow on, without the end caps
    // glove: the back of the hand from the wrist over the bar, four fingers and a thumb round the grip
    const m = new THREE.Matrix4(); boneMatrices(j, MATS); m.copy(MATS[hand]);
    const H = (x, y, z) => V(x, y, z).applyMatrix4(m), rs = [], hw = [[hand, 1]];
    const up3 = V().setFromMatrixColumn(m, 2).y > 0 ? 1 : -1;   // z of the hand frame: over or under the bar
    for (const [y, z, w, d] of between([[-0.105, 0.012, 0.03, 0.024], [-0.08, 0.018, 0.034, 0.024], [-0.05, 0.026, 0.042, 0.02], [-0.015, 0.033, 0.046, 0.016], [0.012, 0.03, 0.045, 0.014], [0.026, 0.02, 0.04, 0.01]]))
      rs.push(ring(more(10), (q) => gear.vert(H(Math.cos(q) * w, y, z * up3 + Math.sin(q) * d), y > -0.09 && Math.sin(q) * up3 > 0.4 ? GREY : DARK, y < -0.09 ? mix2(lo, hand, 0.5) : hw)));
    gear.tube(rs);
    const curl = (x, a0, a1, r, R, wt = () => hw) => { const fr = []; for (let k = 0; k <= 6; k++) { const q = a0 + (a1 - a0) * k / 6, rr = r * (k === 6 ? 0.55 : 1);
      fr.push(ring(more(6), (p) => { const o = R + Math.cos(p) * rr; return gear.vert(H(x + Math.sin(p) * rr, Math.sin(q) * o, Math.cos(q) * o * up3), DARK, wt(k)); })); } gear.tube(fr); };
    for (let k = 0; k < 4; k++) curl(-0.032 + k * 0.0215, FINGER.FROM, FINGER.TO, 0.0112, FINGER.R, (n) => { const f = B['fa' + i]; return !n ? hw : n === 6 ? [[f + 2, 1]] : n % 2 ? [[f + (n >> 1), 1]] : mix2(f + n / 2 - 1, f + n / 2, 0.5); });
    curl(-0.047 * sg, -0.7, -3.4, 0.0118, 0.0265);
  });
  // ----- legs -----
  j.legs.forEach((l, i) => {
    const th = B['thigh' + i], sh = B['shin' + i], ft = B['foot' + i];
    // riding shorts, loose at the knee; under them a knee pad, a bare calf and a long sock
    const bend = (s) => s < 0.16 ? mix2(B.pelvis, th, smooth(-0.07, 0.1, s)) : s < 0.62 ? mix2(th, sh, smooth(THIGH - 0.08, THIGH + 0.08, s)) : mix2(sh, ft, smooth(0.8, 0.88, s));
    limb(pants, { a: l.h, j: l.knee, b: l.ankle, side: l.side, l1: THIGH, round: 0.075, n: more(16), steps: more(16),
      rows: [[-0.07, 0.05, 0.055, 0], [-0.03, 0.082, 0.092, 0], [0.06, 0.092, 0.1, 0], [0.2, 0.087, 0.092, 0.004], [0.33, 0.082, 0.084, 0.002], [0.4, 0.082, 0.084, 0.002], [0.405, 0.074, 0.076, 0.002]],
      fold: (s, q) => 0.0055 * Math.sin(s * 64 + Math.sin(q) * 2.6) * smooth(0.12, 0.3, s) + 0.006 * Math.sin(q * 5 + i) * smooth(0.26, 0.4, s),
      colour: () => PLAIN, cloth: { at: 1 + i, out: i ? -1 : 1, slack: (s, q) => clamp(0.55 + 0.45 * Math.exp(-(((s - 0.02) / 0.1) ** 2)) + 0.4 * smooth(0.28, 0.4, s) - 0.2 * Math.sin(q) * smooth(0.3, 0.1, s), 0, 1) }, weights: bend });
    limb(gear, { a: l.h, j: l.knee, b: l.ankle, side: l.side, l1: THIGH, round: 0.075, n: more(12), steps: more(16),
      rows: [[0.37, 0.056, 0.058, 0], [0.4, 0.06, 0.062, 0.006], [0.45, 0.059, 0.062, 0.014], [0.51, 0.055, 0.057, 0.008], [0.545, 0.052, 0.054, 0.002], [0.55, 0.047, 0.049, 0], [0.62, 0.053, 0.06, -0.013], [0.7, 0.045, 0.049, -0.009], [0.78, 0.036, 0.039, -0.002], [0.83, 0.034, 0.037, 0], [0.87, 0.034, 0.037, 0], [0.915, 0.026, 0.028, 0]],   // (on into the shoe: seen from behind, a raised foot had a gap over it)
     
      colour: (s, q) => s < 0.548 ? (Math.sin(q) < -0.35 && s > 0.4 && s < 0.52 ? GREY : DARK) : s < 0.665 ? SKIN : s > 0.685 && s < 0.71 ? DARK : SOCK, edges: [0.548, 0.665, 0.685, 0.71], weights: bend });
    // shoe: from the heel (behind the ankle) to the toe, with a gum sole
    const F = (x, y, z) => V(x, y, z).applyQuaternion(l.foot).add(l.ankle), fw = [[ft, 1]], by = -ANKLE[1] + 0.012;
    const prof = [[0.072, 0.02, 0.03], [0.062, 0.032, 0.066], [0.03, 0.037, 0.093], [-0.01, 0.038, 0.096], [-0.05, 0.041, 0.074], [-0.1, 0.047, 0.056], [-0.145, 0.046, 0.046], [-0.18, 0.036, 0.036], [-0.198, 0.016, 0.022]];
    for (const [y0, y1, grow, col] of [[0.012, 1, 0, DARK], [0, 0.02, 0.004, SOLE]]) { const rs = [];
      for (const [z, w, h] of between(prof)) rs.push(ring(more(12), (q) => { const c = Math.cos(q), s = Math.sin(q), top = y1 === 1 ? h : y1;
        return gear.vert(F((w + grow) * sup(c, 0.7) * (s > 0 && y1 === 1 ? 1 - 0.32 * s : 1), by + y0 + (top - y0) * (0.5 + 0.5 * sup(s, 0.55)), z + (z < 0 ? -grow : grow)), col, fw); }));
      gear.tube(rs); }
    // laces across the tongue, a pull at the heel
    for (const [z, h, w] of [[-0.03, 0.0865, 0.02], [-0.05, 0.075, 0.023], [-0.07, 0.0675, 0.025], [-0.09, 0.0605, 0.027]]) gear.tube([-1, -0.4, 0.4, 1].map((x) => [[-0.0045, -0.003], [0, 0.0055], [0.0045, -0.003]].map(([dz, dy]) => gear.vert(F(x * w, by + h - 0.008 * x * x + dy, z + dz - 0.006 * x), LIGHT, fw))), false, false);
    gear.tube([0.03, 0.047, 0.064].map((y, k) => [[-0.007, 0], [-0.007, 0.004], [0.007, 0.004], [0.007, 0]].map(([x, dz]) => gear.vert(F(x, by + y, [0.0705, 0.0665, 0.0605][k] + dz), LIGHT, fw))));
  });
  cut.gear.push([0, gear.f.length]);
  // ----- pack: a rounded shell on the back, its straps over the shoulders -----
  { const cw = (t) => TW(t), rs = [];
    // a stiff shell lying along the back (t from T0 to T1 = the hips to just under the collar)
    const T0 = 0.33, T1 = 0.86, at = (t, x, z) => S(L * (0.34 + 0.66 * (t - T0) / (T1 - T0)), 0.03 + z).addScaledVector(X, x);
    const rows = [[0, 0.09, 0.03], [0.05, 0.112, 0.058], [0.2, 0.122, 0.08], [0.55, 0.12, 0.08], [0.85, 0.105, 0.06], [0.95, 0.09, 0.04], [1, 0.07, 0.02]];
    const NB = more(18); for (let r = 0; r <= NB; r++) { const k = r / NB, t = T0 + (T1 - T0) * k, [w, d] = table(rows, k), base = 0.096;
      rs.push(ring(more(20), (q) => { const s = sup(Math.sin(q), 0.6), c = sup(Math.cos(q), 0.6), groove = Math.abs(k - 0.62) < 0.03 || Math.abs(k - 0.3) < 0.03 ? -0.006 : 0;
        return gear.vert(at(t, -c * (w + groove), base + (s > 0 ? s * (d + groove) : s * 0.035)), Math.abs(k - 0.62) < 0.03 ? DARK : Math.abs(c) > 0.93 ? DARK : GREY, cw(t)); })); }
    gear.tube(rs);
    // the lid carries the jersey's colour: it is what a friend behind you follows
    const panel = (k0, k1, wide, hi, skin, col) => { const id = []; for (let r = 0; r <= 6; r++) { const k = k0 + (k1 - k0) * r / 6, t = T0 + (T1 - T0) * k, [w, d] = table(rows, k), base = 0.096, end = r === 0 || r === 6 ? 0.1 : 1;
      id.push(ring(14, (q) => { const x = -sup(Math.cos(q), 0.5) * wide, y = Math.sin(q); return skin.vert(at(t, x * w, base + d * (1 - 0.16 * Math.abs(x) ** 4) - 0.006 + (y > 0 ? sup(y, 0.4) * hi * end : 0)), col, cw(t)); })); } skin.tube(id); };
    panel(0.66, 0.92, 0.72, 0.017, jersey, PURE);
    panel(0.1, 0.56, 0.7, 0.02, gear, DARK);
    for (const sg of [1, -1]) for (const [q0, q1, t0, t1] of [[0.98, 0.98, 0.74, 0.93], [0.98, -0.95, 0.93, 0.93], [-0.95, -0.62, 0.93, 0.6], [-0.62, 0.75, 0.6, 0.5]]) {
      const st = [], n = 9;
      for (let k = 0; k <= n; k++) { const u = k / n, q = q0 + (q1 - q0) * u, t = t0 + (t1 - t0) * u, along = Math.abs(t1 - t0) > 0.05;
        const e = (d, o) => { const tt = along ? t : t + d * 0.045, qq = along ? q + d * 0.13 : q; return gear.vert(wrap(tt, sg > 0 ? qq : Math.PI - qq, o), DARK, cw(tt)); };
        st.push([e(-1, 0.001), e(-1, 0.01), e(1, 0.01), e(1, 0.001)]); }
      gear.tube(st);
    }
  }
  const part = (g, runs) => { const o = new THREE.BufferGeometry(); for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.setIndex(runs.flatMap(([a, b]) => Array.from(g.index.array.subarray(a, b)))); return o; };
  const bars = bodyBars(j), geo = { jersey: hollow(jersey.geometry(), bars), pants: hollow(pants.geometry(), bars), gear: hollow(gear.geometry(), bars) };
  return { ...geo, ownJersey: part(geo.jersey, cut.jersey), ownGear: part(geo.gear, cut.gear) };
}

// ---------- how much of the light round it a spot gets ----------
// Under the arms, behind the pack, between the legs and under the helmet's rim less of the sky is to be seen. Worked out once
// for every corner, in the pose the body is built in: each limb is a rounded bar, and one that stands before a spot
// takes the share of the view it fills. Costs a picture nothing but a multiplication (wearHollows).
export const HOLLOW = { K: 1.35, LEAST: 0.34, SUN: 0.55 };   // how much a bar counts; the darkest corner; how much of it the sun loses too
const _q = new THREE.Vector3(), _r = new THREE.Vector3();
// bars: [end, other end, radius]; p, n: a spot and which way it faces. 1: open, LEAST: a deep corner
export function openAt(p, n, bars) {
  let open = 1;
  for (const [a, b, r] of bars) {
    _q.subVectors(b, a); const l2 = _q.lengthSq(), t = l2 ? clamp(_r.subVectors(p, a).dot(_q) / l2, 0, 1) : 0;
    _q.multiplyScalar(t).add(a).sub(p); const d = Math.max(_q.length(), 1e-4), face = _q.dot(n) / d;
    if (face > 0) open *= 1 - Math.min(0.9, HOLLOW.K * face * Math.min(1, (r / d) ** 2));
  }
  return Math.max(HOLLOW.LEAST, open);
}
export function bodyBars(j) {
  const spine = V().subVectors(j.chest, j.hip).normalize(), back = V().crossVectors(X, spine).normalize(); if (back.dot(j.back) < 0) back.negate();
  const on = (y, z) => j.hip.clone().addScaledVector(spine, y).addScaledVector(back, z), L = j.hip.distanceTo(j.chest), bars = [];
  for (const x of [-0.05, 0.05]) bars.push([j.hip.clone().addScaledVector(X, x), j.chest.clone().addScaledVector(X, x), 0.115]);
  bars.push([on(L * 0.45, 0.135), on(L * 0.88, 0.125), 0.075], [j.chest.clone().add(V(0, 0.24, -0.13)), j.chest.clone().add(V(0, 0.24, -0.13)), 0.14]);   // the pack; the head
  for (const a of j.arms) bars.push([a.sh, a.el, 0.055], [a.el, a.grip, 0.045]);
  for (const l of j.legs) bars.push([l.h, l.knee, 0.075], [l.knee, l.ankle, 0.045]);
  return bars;
}
function hollow(g, bars) {
  const P = g.attributes.position, N = g.attributes.normal, out = new Float32Array(P.count), p = V(), n = V();
  for (let i = 0; i < P.count; i++) out[i] = openAt(p.fromBufferAttribute(P, i), n.fromBufferAttribute(N, i), bars);
  g.setAttribute('hollow', new THREE.BufferAttribute(out, 1)); return g;
}
// the material's part, over whatever else it does; every shape it is put on needs the numbers (hollow above)
export function wearHollows(m) {
  const own = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    own.call(m, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float hollow;\nvarying float vHollow;').replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvHollow = hollow;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHollow;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.indirectDiffuse *= vHollow; reflectedLight.indirectSpecular *= vHollow; { float sunny = mix(1.0, vHollow, ${HOLLOW.SUN.toFixed(2)}); reflectedLight.directDiffuse *= sunny; reflectedLight.directSpecular *= sunny; }`);
  };
  m.customProgramCacheKey = () => key + '-hollow1';
  return m;
}

// the helmet's shell: its paint and its openings, with sharp edges at any size (attribute shows, headParts)
export function wearShell(m) {
  const own = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    own.call(m, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 shows;\nvarying vec2 vShows;').replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvShows = shows;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vShows;').replace('#include <color_fragment>', `#include <color_fragment>
      { if (vShows.y > 0.0) discard; vec2 w = max(fwidth(vShows), vec2(1e-5)); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.1, 0.105, 0.12), clamp(vShows.x / w.x + 0.5, 0.0, 1.0)) * (0.25 + 0.75 * clamp(-vShows.y / (w.y + 0.012), 0.0, 1.0)); }`);
  };
  m.customProgramCacheKey = () => key + '-shell1';
  return m;
}
// what is of the rider's own in the gear, all in one drawing: the tone of the skin (as SKIN is painted), socks and hair (HAIR), and
// the shins' bare skin becomes tights where snow lies (src/winter.js). who: { skin, sock, hair }, colours (src/person.js)
const HAIR = [0.9, 0.1, 0.9];
export function wearTights(m, who = {}) {
  const lin = (c, by, or) => { const o = c ? new THREE.Color(c) : null; return { value: o ? new THREE.Vector3(o.r / by[0], o.g / by[1], o.b / by[2]) : new THREE.Vector3(...or) }; }, U = { whoSkin: lin(who.skin, SKIN, PLAIN), whoSock: lin(who.sock, SOCK, PLAIN), whoHair: lin(who.hair, PLAIN, [0.02, 0.015, 0.01]) };
  const own = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    own.call(m, sh, r); sh.uniforms.wetP = WET_U; Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 wetP;\nuniform vec3 whoSkin, whoSock, whoHair;\nfloat skinK = 0.0;   // (src/subsurface.js)').replace('#include <color_fragment>', `{ vec3 leg = vColor.rgb; ${LEG_WARM('leg')}
      // (skin is the one thing so much redder than blue, socks the one so pale, hair the one with no green)
      float bare = smoothstep(2.1, 2.6, leg.r / max(leg.b, 0.001)), sock = smoothstep(0.53, 0.59, leg.g), hair = step(leg.g * 4.0, leg.b); skinK = bare;
      leg *= mix(vec3(1.0), whoSkin, bare) * mix(vec3(1.0), whoSock, sock); if (hair > 0.5) leg = whoHair * (0.75 + 0.5 * leg.r); diffuseColor.rgb *= leg; }`);
  };
  m.defines = { ...m.defines, SKIN: '' };
  m.customProgramCacheKey = () => key + '-tights3';
  return m;
}

// ---------- shared by every rider ----------
const MATS = BONES.map(() => new THREE.Matrix4());
const shared = {};
// bind: the joints of the neutral riding pose (model.js); the clothes are built round them
// detail 2: the finer cut, for the rider seen from close by (your own on High, the garage's)
export function bodyParts(bind, detail = 1) {
  const k = detail > 1 ? 2 : 1; if (shared[k]) return shared[k];
  F = k > 1 ? FINE : 1; try { return (shared[k] = { geo: build(bind), inv: boneMatrices(bind, BONES.map(() => new THREE.Matrix4())).map((m) => m.invert()) }); } finally { F = 1; }
}
export const UNSEEN = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
// the three skinned meshes of one rider. mats: { jersey, pants, gear }
export function buildBody(bind, mats, detail = 1) {
  let { geo, inv } = bodyParts(bind, detail), mine = false;
  // loose bones (no parents): their matrices are in the body's own frame, so nothing loses precision far from the origin
  const bones = BONES.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
  const skeleton = new THREE.Skeleton(bones, inv), mats4 = bones.map((b) => b.matrixWorld);
  const sphere = new THREE.Sphere(V(0, 1, 0), 1.25), meshes = [];
  for (const k of ['jersey', 'pants', 'gear']) {
    const m = new THREE.SkinnedMesh(geo[k], mats[k]);
    m.bindMode = THREE.DetachedBindMode; m.bind(skeleton, new THREE.Matrix4());
    m.castShadow = true; m.boundingSphere = sphere; meshes.push(m);
  }
  // seen from the helmet: the torso and pack are left out of the picture (the camera is right behind them) but still
  // cast their shadow, through two meshes that write nothing
  const unseen = ['jersey', 'gear'].map((k) => { const m = new THREE.SkinnedMesh(geo[k], UNSEEN); m.bindMode = THREE.DetachedBindMode; m.bind(skeleton, new THREE.Matrix4()); m.castShadow = true; m.boundingSphere = sphere; m.visible = false; return m; });
  const own = (on) => { mine = on; meshes[0].geometry = on ? geo.ownJersey : geo.jersey; meshes[2].geometry = on ? geo.ownGear : geo.gear; for (const m of unseen) m.visible = on; };
  const cut = (k) => { geo = bodyParts(bind, k).geo; meshes[1].geometry = geo.pants; unseen[0].geometry = geo.jersey; unseen[1].geometry = geo.gear; own(mine); };   // the same clothes, finer or plainer
  const pose = (j) => { boneMatrices(j, mats4); sphere.center.copy(j.hip); };
  pose(bind);
  return { meshes, unseen, own, cut, pose, skeleton };
}

// ---------- the helmet: a full-face shell with vents, a peak, goggles and a strap ----------
let head = null;
export function headParts() {
  if (head) return head;
  const NA = 52, NE = 28, shell = new Skin(), dark = new Skin(), lens = new Skin(), W = [[0, 1]];
  // a: heading round the head (0 = front), e: height angle (-1.15 .. PI/2)
  const surf = (a, e, out = 0) => {
    const c = Math.cos(e), f = Math.cos(a), low = smooth(0.1, -0.55, e), front = smooth(0.35, 0.95, f);
    const ridge = 0.007 * smooth(0.3, 0.9, e) * Math.exp(-(((Math.abs(Math.sin(a) * c) - 0.34) / 0.12) ** 2));
    const r = 1 + out / 0.14, rz = (f > 0 ? 0.146 : 0.158) + 0.05 * low * front;
    return V(Math.sin(a) * c * (0.124 - 0.014 * low + ridge) * r, 0.02 + Math.sin(e) * (0.138 + ridge) * r, -f * Math.max(c, 0.72 * low) * rz * r);
  };
  const E0 = -0.95, el = (k) => E0 + (Math.PI / 2 - E0) * k / NE, az = (k) => (k / NA) * Math.PI * 2 - Math.PI;
  // painted and cut out, each as a distance (over 0: inside it) that runs evenly from corner to corner: the edges are cut from it dot by dot (wearShell)
  const box = (v, lo, hi) => Math.min(v - lo, hi - v), both = Math.min;
  const open = (a, e) => { const A = Math.abs(a), v = Math.abs(A - Math.PI);
    return Math.max((1 - Math.sqrt((A / 1.02) ** 4 + ((e + 0.02) / 0.34) ** 4)) * 0.2,                                  // the face
      both(0.34 - A, box(e, -0.66, -0.48)), both(box(A, 0.55, 0.85), box(e, -0.62, -0.46)),                              // at the mouth
      both(Math.max(0.2 - v, box(A, 2.25, 2.62)), box(e, 0.42, 0.62)), both(Math.max(box(A, 2.45, 2.8), box(A, 0.5, 0.85)), box(e, 0.72, 0.98)), both(A - 2.62, box(e, 0.12, 0.27))); };   // the vents
  // two dark stripes back over the crown, and the shell's dark lower half behind the ears
  const paint = (a, e) => { const x = Math.abs(Math.sin(a) * Math.cos(e)), A = Math.abs(a); return Math.max(both(e - 0.28, box(x, 0.3, 0.52)), both(A - 1.15, -0.28 - 0.25 * smooth(2.2, 1.2, A) - e)); };
  const grid = (skin, col, out = 0) => { const id = []; for (let y = 0; y <= NE; y++) { id.push([]); for (let x = 0; x < NA; x++) id[y].push(skin.vert(surf(az(x), el(y), out), col, W)); } return id; };
  const gs = grid(shell, PLAIN), gd = grid(dark, DARK, -0.008), shows = []; for (let y = 0; y <= NE; y++) for (let x = 0; x < NA; x++) shows.push(paint(az(x), el(y)), open(az(x), el(y)));
  const quad = (f, g, x, y) => { const l = (x + 1) % NA; f.push(g[y][x], g[y + 1][x], g[y][l], g[y][l], g[y + 1][x], g[y + 1][l]); };
  const FS = [], FD = [];
  for (let y = 0; y < NE; y++) for (let x = 0; x < NA; x++) { const c = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => shows[(y + j) * NA * 2 + ((x + i) % NA) * 2 + 1]); if (Math.min(...c) <= 0) quad(FS, gs, x, y); let near = false; for (let j = -1; j < 3 && !near; j++) for (let i = -1; i < 3; i++) if (y + j >= 0 && y + j <= NE && shows[(y + j) * NA * 2 + ((x + i + NA) % NA) * 2 + 1] > 0) near = true; if (near) quad(FD, gd, x, y); }   // (what is behind an opening, and a little round it: seen from the side)
  shell.f = FS; dark.f = FD;
  // rolled edge at the bottom, turned in to the neck
  { const rs = [0, 1, 2].map((k) => ring(NA, (q, i) => { const p = surf(az(i), E0); return dark.vert(V(p.x * (1 - 0.12 * k), p.y - [0, 0.007, 0][k], p.z * (1 - 0.12 * k)), DARK, W); })); dark.tube(rs, false, false); }
  // neck (a dark collar of the base layer)
  dark.tube([[0.0, 0.062, 0], [-0.09, 0.06, 0.012], [-0.14, 0.059, 0.026], [-0.185, 0.05, 0.03]].map(([y, r, z]) => ring(12, (q) => dark.vert(V(Math.cos(q) * r, y, z - Math.sin(q) * r), y > -0.02 ? DARK : SKIN, W))).reverse());
  // goggle frame and lens in the opening; strap round the back of the shell
  const patch = (skin, a0, a1, e0, e1, out, col, na, ne, bulge = 0) => { const id = []; for (let y = 0; y <= ne; y++) { id.push([]); for (let x = 0; x <= na; x++) { const a = a0 + (a1 - a0) * x / na, k = (2 * y / ne - 1), e = (e0 + e1) / 2 + (e1 - e0) / 2 * k; id[y].push(skin.vert(surf(a, e, out + bulge * (1 - k * k) * (1 - (2 * x / na - 1) ** 6)), col, W)); } }
    for (let y = 0; y < ne; y++) for (let x = 0; x < na; x++) skin.f.push(id[y][x], id[y + 1][x], id[y][x + 1], id[y][x + 1], id[y + 1][x], id[y + 1][x + 1]); };
  patch(dark, -0.9, 0.9, -0.25, 0.24, -0.004, GREY, 14, 4, 0.006);
  patch(lens, -0.74, 0.74, -0.17, 0.17, 0.002, PLAIN, 14, 5, 0.008);
  patch(dark, 0.98, Math.PI * 2 - 0.98, -0.1, 0.08, 0.004, GREY, 30, 1);
  // the peak: a curved blade out over the goggles, two sides
  { const P = (x, y, lift) => { const a = -0.92 + 1.84 * x, b = surf(a, 0.36 + 0.14 * Math.cos(a), 0.001), k = y * (0.1 - 0.05 * Math.abs(2 * x - 1) ** 2.5); return V(b.x * (1 + 0.05 * y), b.y + k * 0.22 + lift - 0.012 * y * (2 * x - 1) ** 2, b.z - k); };
    for (const [lift, flip, col] of [[0.004, 0, PLAIN], [-0.003, 1, [0.3, 0.3, 0.3]]]) { const id = []; for (let y = 0; y <= 4; y++) { id.push([]); for (let x = 0; x <= 14; x++) id[y].push(shell.vert(P(x / 14, y / 4, lift), col, W)), shows.push(flip ? -1 : Math.min(0.13 - Math.abs(x / 14 - 0.5), y / 4 - 0.12), -1); }
      for (let y = 0; y < 4; y++) for (let x = 0; x < 14; x++) { const q = [id[y][x], id[y][x + 1], id[y + 1][x], id[y + 1][x + 1]]; flip ? shell.f.push(q[0], q[1], q[2], q[2], q[1], q[3]) : shell.f.push(q[0], q[2], q[1], q[1], q[2], q[3]); } } }
  // under the rim, at the neck, it is dark; and under the peak
  const bars = [[V(0, 0.02, 0), V(0, 0.02, 0), 0.13], [V(-0.06, 0.09, -0.19), V(0.06, 0.09, -0.19), 0.045], [V(-0.1, -0.24, 0.1), V(0.1, -0.24, 0.1), 0.09]];
  const done = (s) => { const g = hollow(s.geometry(), bars); g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); return g; };
  const bald = done(dark);
  // long hair, out from under the shell and down the back: LOCKS of it side by side, each a little longer or shorter
  for (const [x, out, end] of [[0, 0.004, 0.3], [-0.03, 0, 0.27], [0.03, 0, 0.28], [-0.016, 0.008, 0.25], [0.017, 0.007, 0.23]]) {
    const c = new THREE.CatmullRomCurve3([V(x * 1.3, -0.075, 0.1), V(x * 1.25, -0.115, 0.135 + out), V(x, -0.165, 0.18 + out), V(x * 0.8, -0.115 - end * 0.5, 0.17 + end * 0.35 + out), V(x * 0.4, -0.115 - end * 0.72, 0.17 + end * 0.62 + out)]), rs = [];
    for (let k = 0; k <= 9; k++) { const t = k / 9, p = c.getPoint(t), g = c.getTangent(t), up = V(0, 1, 0).cross(g).cross(g).normalize().negate(), w = 0.02 * (0.75 + 0.5 * Math.sin(t * 2.6)) * (k === 9 ? 0.25 : 1), l = 0.9 + 0.3 * Math.sin(k * 2.1 + x * 90);
      rs.push(ring(7, (q) => dark.vert(p.clone().add(V(Math.cos(q) * w, 0, 0)).addScaledVector(up, Math.sin(q) * w * 0.62), [HAIR[0] * l, HAIR[1] * l, HAIR[2] * l], W))); }
    dark.tube(rs);
  }
  const crown = done(shell); crown.setAttribute('shows', new THREE.Float32BufferAttribute(shows, 2)); return (head = { shell: crown, dark: bald, long: done(dark), lens: done(lens) });
}
export const isBodyGeo = (g) => !!(Object.values(shared).some((s) => Object.values(s.geo).includes(g)) || (head && Object.values(head).includes(g)));
