// The line. Riding behind somebody faster is how you learn a trail: you see where they go, where they brake and what they jump. So their line is drawn
// on the trail in front of you: that of the friend ahead, or in a timed run that of the ghost you race, your own best included. Its colour is for you,
// not for them: pale where you can go as fast as you are going, amber and red, with ever broader arrows, where they were so much slower that you have to
// brake now. Where they flew it leaves the ground and shows the jump. Nothing is sent for it: a friend's line is where they were seen to ride.
// Trace and the sums are pure (tested); Line draws it, in one call.
import * as THREE from '../vendor/three.module.min.js';

export const LINE = {
  STEP: 0.6,               // m between two points of a line
  KEEP: 120,               // m of a friend's line that are remembered
  HOP: 12,                 // m in one go that are no riding (a lift, a new start): the line begins again
  FROM: [2.6, 6], TO: [42, 62],   // m ahead of you at which it fades in, and out
  BACK: [2, 6],            // m behind the friend's rear wheel where it ends
  NEAR: 9, LOST: 25,       // m to the side at which a line is somebody else's trail; at which you have lost the ghost's
  FRIEND: 110,             // m away at most
  BRAKE: [1, 4.5],         // m/s2 you would have to brake with: from amber on, all red
  AIR: 0.35,               // m over the ground that is flying
  WIDE: 0.17, LIFT: 0.035, // m
  FRESH: 1.5,              // s until the ground under a point is asked for again (it may have come in finer)
  PALE: [0.14, 0.6, 0.85], AMBER: [1, 0.36, 0.02], RED: [0.95, 0.05, 0.03],
};
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), ramp = ([a, b], v) => clamp01((v - a) / (b - a));
// how hard you would have to brake to be as slow as they were there, d m on
export const brakeFor = (mine, theirs, d) => Math.max(0, mine * mine - theirs * theirs) / (2 * Math.max(d, 1));
export const redness = (a) => ramp(LINE.BRAKE, a);
export const lineColour = (k) => { const [a, b, t] = k < 0.5 ? [LINE.PALE, LINE.AMBER, k * 2] : [LINE.AMBER, LINE.RED, k * 2 - 1]; return a.map((v, i) => v + (b[i] - v) * t); };

// Points of a way, STEP apart: { s: m along it, x, y, z, v: how fast there (m/s) }
export class Trace {
  constructor() { this.clear(); }
  clear() { this.p = []; this.last = null; this.s = 0; this.at = 0; }
  // the rider is at (x, y, z) now, this fast
  push(x, y, z, v) {
    const l = this.last; if (!l) { this.last = { x, y, z, v }; this.p.push({ s: this.s, x, y, z, v }); return this; }
    const d = Math.hypot(x - l.x, z - l.z); if (d > LINE.HOP) { this.clear(); return this.push(x, y, z, v); }
    if (d < 0.02) return this;
    for (let next = this.p[this.p.length - 1].s + LINE.STEP; next <= this.s + d; next += LINE.STEP) { const t = (next - this.s) / d; this.p.push({ s: next, x: l.x + (x - l.x) * t, y: l.y + (y - l.y) * t, z: l.z + (z - l.z) * t, v: l.v + (v - l.v) * t }); }
    this.s += d; this.last = { x, y, z, v }; return this;
  }
  // forget what is long behind them
  trim() { const from = this.s - LINE.KEEP; let k = 0; while (k < this.p.length && this.p[k].s < from) k++; if (k > 40) { this.p.splice(0, k); this.at = Math.max(0, this.at - k); } return this; }
  // a whole recorded run (src/runs.js ghosts: x, y, z, yaw every `step` s)
  static of(g, step) {
    const T = new Trace(), n = g.length / 4, at = (i) => [g[i * 4], g[i * 4 + 1], g[i * 4 + 2]];
    for (let i = 0; i < n; i++) { const a = at(Math.max(0, i - 1)), b = at(Math.min(n - 1, i + 1)), span = Math.min(n - 1, i + 1) - Math.max(0, i - 1); T.push(...at(i), span ? Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (span * step) : 0); }
    return T;
  }
  // the point nearest to (x, z): looked for round the last one, and one far along the way counts as farther off (a trail can come back
  // beside itself); all over when lost: { i, d }
  nearest(x, z, all = false) {
    const P = this.p, n = P.length; if (!n) return null; let i = -1, best = Infinity; const from = Math.max(0, this.at - 25), to = Math.min(n, this.at + 60), off = (k) => Math.hypot(P[k].x - x, P[k].z - z);
    if (!all) for (let k = from; k < to; k++) { const c = off(k) + Math.abs(k - this.at) * LINE.STEP * 0.2; if (c < best) { best = c; i = k; } }
    if (i < 0 || off(i) > LINE.NEAR || (i === to - 1 && to < n) || (i === from && from > 0)) { best = Infinity; for (let k = 0; k < n; k++) { const d = off(k); if (d < best) { best = d; i = k; } } }
    this.at = i; return { i, d: off(i) };
  }
}
// What of a trace is to be seen by a rider at (x, z) going v m/s: [{ p: point, d: m ahead, red: 0..1, a: how plain 0..1 }]; end: the friend is there, at its end
export function ahead(T, x, z, v, end = false, out = []) {
  out.length = 0; const n = T.nearest(x, z); if (!n || n.d > (end ? LINE.NEAR : LINE.LOST)) return out;
  const s0 = T.p[n.i].s, last = T.s, side = 1 - ramp([LINE.NEAR, LINE.LOST], n.d); let hard = 0;
  for (let i = n.i; i < T.p.length; i++) { const p = T.p[i], d = p.s - s0; if (d < LINE.FROM[0]) continue; if (d > LINE.TO[1]) break;
    out.push({ p, d, red: redness(brakeFor(v, p.v, d)), a: side * ramp(LINE.FROM, d) * (1 - ramp(LINE.TO, d)) * (end ? ramp(LINE.BACK, last - p.s) : 1) }); }
  // the red begins where the braking has to: everything on the way to a slow corner is as red as the corner asks for
  for (let i = out.length - 1; i >= 0; i--) { hard = Math.max(out[i].red, hard); out[i].red = hard; }
  return out;
}
// Which friend's line: the one whose line passes you and who is least far along it. riders: [{ id, d: m away }], traces: id -> Trace
export function leader(riders, traces, x, z) {
  let best = null, least = Infinity; for (const r of riders) { const T = traces.get(r.id); if (!T || r.d > LINE.FRIEND || r.d < 3) continue; const n = T.nearest(x, z); if (!n || n.d > LINE.NEAR) continue; const gap = T.s - T.p[n.i].s; if (gap > 4 && gap < least) { least = gap; best = r.id; } }
  return best;
}

const MAX = Math.ceil((LINE.TO[1] - LINE.FROM[0]) / LINE.STEP) + 3, f = (v) => v.toFixed(3);
export class Line {
  constructor(scene) {
    const g = new THREE.BufferGeometry(); this.pos = new Float32Array(MAX * 6); this.way = new Float32Array(MAX * 8);   // way: across -1..1, m along, how red, how plain
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('way', new THREE.BufferAttribute(this.way, 4).setUsage(THREE.DynamicDrawUsage));
    const idx = []; for (let k = 0; k < MAX - 1; k++) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 2, k * 2 + 1, k * 2 + 3); g.setIndex(idx); g.setDrawRange(0, 0);
    const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 way;\nvarying vec4 vWay;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWay = way;');
      // soft edges, and arrows a metre and a half apart that point the way: broader the harder it is to brake, so that it can be read without its colour
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vWay;').replace('#include <color_fragment>', `#include <color_fragment>
        { float a = abs(vWay.x), w = fwidth(vWay.x) + 0.02, r = clamp(vWay.z, 0.0, 1.0), u = (vWay.y + a * 0.22) / 1.5, fw = fwidth(u) + 0.01, t = abs(fract(u) - 0.5) * 2.0, wide = 0.2 + 0.42 * r;
          float arrow = mix(1.0 - smoothstep(wide - fw * 2.0, wide + fw * 2.0, 1.0 - t), wide, smoothstep(0.25, 0.7, fw));
          vec3 c = r < 0.5 ? mix(vec3(${LINE.PALE.join(', ')}), vec3(${LINE.AMBER.join(', ')}), r * 2.0) : mix(vec3(${LINE.AMBER.join(', ')}), vec3(${LINE.RED.join(', ')}), r * 2.0 - 1.0);
          diffuseColor = vec4(c, vWay.w * (1.0 - smoothstep(1.0 - 2.0 * w - 0.25, 1.0, a)) * (0.2 + 0.12 * r + 0.5 * arrow)); }`);
    };
    m.customProgramCacheKey = () => 'dl-line-1';
    this.mesh = new THREE.Mesh(g, m); this.mesh.name = 'line'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 2.1; this.mesh.visible = false; scene.add(this.mesh);
    this.traces = new Map(); this.ghosts = new WeakMap(); this.seen = []; this.t = 0;
  }
  reset() { this.traces.clear(); this.hide(); }
  hide() { this.mesh.visible = false; this.seen.length = 0; }
  // where the friends ride: riders as in src/train.js (id, x, y, z, speed, out)
  watch(riders) { const on = new Set(); for (const r of riders) { on.add(r.id); let T = this.traces.get(r.id); if (r.out) { if (T) T.clear(); continue; } if (!T) this.traces.set(r.id, (T = new Trace())); T.push(r.x, r.y, r.z, r.speed).trim(); } for (const id of this.traces.keys()) if (!on.has(id)) this.traces.delete(id); }
  // of: { ghost, every } (a recorded run) or null: then the friend ahead's. me: { x, y, z, speed }; height(x, z)
  update(dt, me, of, riders, height) {
    this.t += dt; let T = null, end = false;
    if (of) { T = this.ghosts.get(of.ghost); if (!T) this.ghosts.set(of.ghost, (T = Trace.of(of.ghost, of.every))); } else { const id = leader(riders, this.traces, me.x, me.z); T = id && this.traces.get(id); end = true; }
    if (!T) return this.hide(); const L = ahead(T, me.x, me.z, me.speed, end, this.seen); if (L.length < 2) return this.hide();
    const P = this.pos, W = this.way, n = Math.min(L.length, MAX), O = this.mesh.position.set(me.x, me.y, me.z);
    for (let i = 0; i < n; i++) {
      const { p, red, a } = L[i], q = L[Math.max(0, i - 1)].p, r = L[Math.min(n - 1, i + 1)].p, l = Math.hypot(r.x - q.x, r.z - q.z) || 1, nx = -(r.z - q.z) / l * LINE.WIDE / 2, nz = (r.x - q.x) / l * LINE.WIDE / 2;
      if (!(p.t > this.t)) { p.t = this.t + LINE.FRESH * (0.7 + 0.6 * ((i * 7) % 10) / 10); const h = height(p.x, p.z); p.hl = height(p.x + nx, p.z + nz); p.hr = height(p.x - nx, p.z - nz); p.up = h == null || p.y - h > LINE.AIR; }
      const hl = p.up || p.hl == null ? p.y : p.hl, hr = p.up || p.hr == null ? p.y : p.hr;
      P[i * 6] = p.x + nx - O.x; P[i * 6 + 1] = hl + LINE.LIFT - O.y; P[i * 6 + 2] = p.z + nz - O.z; P[i * 6 + 3] = p.x - nx - O.x; P[i * 6 + 4] = hr + LINE.LIFT - O.y; P[i * 6 + 5] = p.z - nz - O.z;
      for (const [k, side] of [[0, 1], [4, -1]]) { W[i * 8 + k] = side; W[i * 8 + k + 1] = p.s % 1500; W[i * 8 + k + 2] = red; W[i * 8 + k + 3] = a; }
    }
    const g = this.mesh.geometry; for (const k of ['position', 'way']) { const A = g.attributes[k]; A.clearUpdateRanges(); A.addUpdateRange(0, n * 2 * A.itemSize); A.needsUpdate = true; }
    g.setDrawRange(0, (n - 1) * 6); this.mesh.visible = true;
  }
}
