// Birds: a little life in the sky. Small flocks in bounding flight, ravens in ones and twos, and hawks circling in
// thermals over the ridges. All birds are one instanced mesh (one draw call, 11 triangles a bird); the CPU moves up
// to BIRDS.MAX birds a frame (positions, heading, bank) and the vertex shader beats the wings.
//
// The numbers are real ones: wingspans, airspeeds and wingbeat rates from field measurements, and a turning bird
// banks by tan(bank) = v·ω/g, the angle that makes lift balance the turn (a hawk circling a 40 m thermal at 9.5 m/s
// banks ≈ 13°).
import * as THREE from '../vendor/three.module.min.js';

const G = 9.81;
export const BIRDS = {
  KIND: {
    // finches/siskins (span ~24 cm, ~10 m/s): bursts of ~17 beats a second, then wings tucked (bounding flight)
    finch: { span: 0.24, len: 0.14, speed: 10, flap: 17, amp: 0.8, glide: 0.05, cycle: 0.9, duty: 0.55, fold: 0.3, agl: [22, 50], n: [6, 13], spread: 5, turn: 0.35, tone: '#4a4036' },
    // common raven (span ~1.25 m, 10-12 m/s, ~3.5 beats a second), glides now and then
    raven: { span: 1.25, len: 0.62, speed: 11, flap: 3.5, amp: 0.5, glide: 0.06, cycle: 3.4, duty: 0.72, fold: 1, agl: [30, 90], n: [1, 3], spread: 10, turn: 0.18, tone: '#121214' },
    // red-tailed hawk (span ~1.25 m, soars at 8-11 m/s with a slight dihedral, rarely beats its wings)
    hawk: { span: 1.25, len: 0.55, speed: 9.5, flap: 3.0, amp: 0.45, glide: 0.13, cycle: 14, duty: 0.06, fold: 1, agl: [70, 200], n: [1, 1], spread: 4, radius: [28, 60], tone: '#5a442f' },
  },
  ORDER: ['finch', 'raven', 'hawk'],
  SLOTS: { low: [1, 1, 1], medium: [2, 1, 2], high: [3, 2, 2] },   // flocks of each kind by quality
  // how many of those fly in each light: hawks need thermals (sunshine), and few birds fly in the rain
  MIX: { day: [1, 1, 1], golden: [1, 1, 0.5], overcast: [0.67, 1, 0.5], dusk: [0.67, 0.5, 0], rain: [0.34, 0.5, 0], night: [0, 0, 0] },
  RANGE: [170, 480],    // m from the rider where a flock appears
  DROP: 720,            // m: a flock this far away fades and comes back somewhere near
  HOME: 520,            // m: flocks past this turn back toward the rider
  FADE: 2.5,            // s: birds grow in and shrink out (they're specks at that range; no pop)
  CLIMB: 3,             // m/s: the fastest a flock climbs or sinks to keep its height over the ground
  LOOK: 40,             // m: flocks look ahead this far for rising ground
  MAX_BANK: 0.7,        // rad
  MINPX: 1.4,           // a bird is drawn at least this many pixels wide (a speck, not a flicker)
  MAX: 64,
  // calls: seconds between them (a range) and how far away one is still heard (src/sound.js plays them)
  CALLS: { finch: { every: [3, 8], reach: 160 }, raven: { every: [7, 18], reach: 420 }, hawk: { every: [20, 50], reach: 650 } },
};

// ---------- the numbers (pure; tested) ----------
// the bank angle that balances a turn: lift tilts toward the turn's centre. Signed as the roll the mesh uses
// (a turn with ω > 0 turns toward local +x, so that wing goes down)
export const bankFor = (v, w) => -Math.max(-BIRDS.MAX_BANK, Math.min(BIRDS.MAX_BANK, Math.atan((v * w) / G)));
// how many flocks of each kind fly for a quality and light
export function slotsFor(quality, light) {
  if (quality === 'none') return [0, 0, 0]; const s = BIRDS.SLOTS[quality] || BIRDS.SLOTS.medium, m = BIRDS.MIX[light] || BIRDS.MIX.day;
  return s.map((n, i) => Math.round(n * m[i]));
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const fract = (x) => x - Math.floor(x);
// the wing at time t (JS twin of the vertex shader): angle (rad, + = up) and span scale (tucked < 1)
export function wingAt(t, k, phase) {
  const c = fract(t / k.cycle + phase);
  const on = smooth(0, 0.06, c) * smooth(k.duty, k.duty - 0.06, c);
  const a = k.glide + (k.amp * Math.sin(6.2831853 * (t * k.flap + phase * 7)) - k.glide) * on;
  return { a, fold: k.fold + (1 - k.fold) * on };
}
// a point of the bird mesh in world space (JS twin of the shader transform): local x span (wing) or body, + nose = +z
export function birdPoint(local, wing, b, k, w) {
  let x, y, z;
  if (wing) {
    const s = Math.abs(local[0]), side = Math.sign(local[0]) || 1, a2 = w.a * 1.6, i = Math.min(s, 0.5), o = Math.max(s - 0.5, 0);
    const hs = k.span / 2;
    x = side * (i * Math.cos(w.a) + o * Math.cos(a2)) * hs * w.fold; y = (i * Math.sin(w.a) + o * Math.sin(a2)) * hs * w.fold; z = local[2] * hs;
  } else { x = local[0] * k.len; y = local[1] * k.len; z = local[2] * k.len; }
  const sz = b.size;
  x *= sz; y *= sz; z *= sz;
  // roll (about +z), pitch (about +x, nose up for p > 0), then heading (about +y; ψ = atan2(vx, vz))
  const cr = Math.cos(b.roll), sr = Math.sin(b.roll);
  [x, y] = [x * cr - y * sr, x * sr + y * cr];
  const cp = Math.cos(b.pitch), sp = Math.sin(b.pitch);
  [y, z] = [y * cp + z * sp, -y * sp + z * cp];
  const ch = Math.cos(b.head), sh = Math.sin(b.head);
  [x, z] = [x * ch + z * sh, -x * sh + z * ch];
  return [b.x + x, b.y + y, b.z + z];
}
// a bird's size scale so it's never thinner than MINPX on screen (pxAngle: radians per pixel)
export const apparentScale = (span, dist, pxAngle) => Math.max(1, (BIRDS.MINPX * pxAngle * dist) / span);

// the mesh: body (3 tris) + two wings of two segments each (8 tris). x of a wing vertex = signed span fraction
const BODY = [[0, 0, 0.55], [-0.09, 0, 0.1], [0.09, 0, 0.1], [-0.09, 0, 0.1], [0.09, 0, 0.1], [0, 0.02, -0.3], [0, 0, -0.25], [-0.13, 0, -0.52], [0.13, 0, -0.52]];
function wingTris(side) {
  const r = [[0.08, 0, 0.2], [0.08, 0, -0.22]], m = [[0.5, 0, 0.18], [0.5, 0, -0.18]], t = [[1, 0, 0.04], [1, 0, -0.12]];
  const f = (p) => [p[0] * side, p[1], p[2]];
  return [r[0], r[1], m[0], m[0], r[1], m[1], m[0], m[1], t[0], t[0], m[1], t[1]].map(f);
}
export function birdGeometry() {
  const pos = [], wing = [];
  for (const p of BODY) { pos.push(...p); wing.push(0); }
  for (const s of [1, -1]) for (const p of wingTris(s)) { pos.push(...p); wing.push(1); }
  return { pos, wing };
}

// ---------- flight ----------
function rng(seed) { let s = seed % 2147483647 || 1; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; }

export class Flock {
  constructor(kind, rnd) { this.kind = kind; this.k = BIRDS.KIND[kind]; this.rnd = rnd; this.on = false; this.fade = 0; this.birds = []; }
  // start somewhere around the rider; ground(x, z) -> height or null. Hawks pick the highest of a few spots (ridges)
  spawn(at, ground) {
    const k = this.k, r = this.rnd;
    let best = null;
    for (let i = 0; i < (k.radius ? 6 : 2); i++) {
      const a = r() * Math.PI * 2, d = BIRDS.RANGE[0] + r() * (BIRDS.RANGE[1] - BIRDS.RANGE[0]);
      const x = at.x + Math.sin(a) * d, z = at.z + Math.cos(a) * d, g = ground(x, z);
      if (g != null && (!best || g > best.g)) best = { x, z, g };
    }
    if (!best) return false;
    this.x = best.x; this.z = best.z;
    this.agl = k.agl[0] + r() * (k.agl[1] - k.agl[0]);
    this.y = best.g + this.agl; this.vy = 0;
    this.head = r() * Math.PI * 2; this.w = 0; this.t = r() * 100;
    this.speed = k.speed * (0.9 + r() * 0.2);
    this.R = k.radius ? k.radius[0] + r() * (k.radius[1] - k.radius[0]) : 0;
    const n = k.n[0] + Math.floor(r() * (k.n[1] - k.n[0] + 1));
    this.birds = [];
    for (let i = 0; i < n; i++) {
      this.birds.push({ off: [(r() - 0.5) * 2 * k.spread, (r() - 0.5) * k.spread * 0.4, (r() - 0.5) * 2 * k.spread], ph: r(), wob: 0.4 + r() * 0.5, size: 0.9 + r() * 0.2,
        x: 0, y: 0, z: 0, head: 0, roll: 0, pitch: 0 });
    }
    this.on = true; this.fade = 0; this.leaving = false;
    this.callT = this.nextCall() * r();
    return true;
  }
  nextCall() { const e = BIRDS.CALLS[this.kind].every; return e[0] + this.rnd() * (e[1] - e[0]); }
  // a call this frame? (only once fully in, and only near enough to hear)
  calling(dt, at) {
    this.callT -= dt;
    if (this.callT > 0) return null;
    this.callT = this.nextCall();
    const b = this.birds[Math.floor(this.rnd() * this.birds.length)];
    if (this.fade < 1 || this.leaving || !b || Math.hypot(b.x - at.x, b.z - at.z) > BIRDS.CALLS[this.kind].reach) return null;
    return { kind: this.kind, x: b.x, y: b.y, z: b.z, n: this.kind === 'raven' ? 1 + Math.floor(this.rnd() * 3) : 3 + Math.floor(this.rnd() * 3) };
  }
  // the ground under the flock's path, looking ahead (and round the circle for a hawk)
  floor(ground) {
    const k = this.k, fx = Math.sin(this.head), fz = Math.cos(this.head);
    let g = ground(this.x, this.z);
    const pts = k.radius ? [[this.R, 0], [-this.R, 0], [0, this.R], [0, -this.R]] : [[fx * BIRDS.LOOK, fz * BIRDS.LOOK], [fx * BIRDS.LOOK * 2, fz * BIRDS.LOOK * 2]];
    for (const [dx, dz] of pts) { const h = ground(this.x + dx, this.z + dz); if (h != null && (g == null || h > g)) g = h; }
    return g;
  }
  update(dt, at, ground) {
    const k = this.k;
    this.t += dt;
    this.fade = Math.max(0, Math.min(1, this.fade + (this.leaving ? -dt : dt) / BIRDS.FADE));
    const dx = at.x - this.x, dz = at.z - this.z, dist = Math.hypot(dx, dz);
    if (dist > BIRDS.DROP) this.leaving = true;
    if (k.radius) {
      // a hawk: the thermal drifts slowly; the bird circles it at v/R and rides it up and down
      this.x += Math.sin(this.t * 0.013) * 0.8 * dt; this.z += Math.cos(this.t * 0.011) * 0.8 * dt;
      this.w = this.speed / this.R;
      this.agl = k.agl[0] + (k.agl[1] - k.agl[0]) * (0.5 + 0.5 * Math.sin(this.t * 0.02));
    } else {
      // a flock wanders: its turn rate is two slow waves; past HOME it turns back toward the rider
      let w = k.turn * (Math.sin(this.t * 0.31 + this.birds.length) * 0.7 + Math.sin(this.t * 0.083) * 0.5);
      if (dist > BIRDS.HOME) {
        const want = Math.atan2(dx, dz), d = Math.atan2(Math.sin(want - this.head), Math.cos(want - this.head));
        w += Math.sign(d) * k.turn * Math.min(1, Math.abs(d));
      }
      this.w = w;
      this.head += w * dt;
      this.x += Math.sin(this.head) * this.speed * dt; this.z += Math.cos(this.head) * this.speed * dt;
    }
    const g = this.floor(ground);
    if (g != null) {
      const want = g + this.agl, vy = Math.max(-BIRDS.CLIMB, Math.min(BIRDS.CLIMB, (want - this.y) * 0.5));
      this.vy = vy; this.y += vy * dt;
    }
    this.place();
    return !(this.leaving && this.fade <= 0);
  }
  place() {
    const k = this.k, v = this.speed, bank = bankFor(v, this.w), pitch = Math.atan2(this.vy, v);
    for (const b of this.birds) {
      if (k.radius) {
        // each hawk on its own part of the circle; heading = the tangent
        const th = this.t * this.w + b.ph * Math.PI * 2, r = this.R * (0.85 + b.ph * 0.3);
        b.x = this.x + Math.sin(th) * r; b.z = this.z + Math.cos(th) * r; b.y = this.y + b.off[1];
        b.head = th + Math.PI / 2; b.roll = bankFor(v, this.w); b.pitch = 0;
        continue;
      }
      const s = Math.sin(this.head), c = Math.cos(this.head);
      const wx = Math.sin(this.t * b.wob + b.ph * 6) * 1.2, wy = Math.sin(this.t * b.wob * 1.3 + b.ph * 9) * 0.8;
      const ox = b.off[0] + wx, oz = b.off[2];
      b.x = this.x + ox * c + oz * s; b.z = this.z - ox * s + oz * c; b.y = this.y + b.off[1] + wy;
      b.head = this.head + Math.cos(this.t * b.wob + b.ph * 6) * 0.08; b.roll = bank; b.pitch = pitch;
    }
  }
}

// ---------- drawing ----------
export class Birds {
  constructor(scene, seed = 4242) {
    const rnd = rng(seed);
    this.flocks = BIRDS.ORDER.map((kind) => Array.from({ length: BIRDS.SLOTS.high[BIRDS.ORDER.indexOf(kind)] }, () => new Flock(kind, rnd)));
    const geo = birdGeometry(), g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(geo.pos, 3));
    g.setAttribute('wing', new THREE.Float32BufferAttribute(geo.wing, 1));
    const n = BIRDS.MAX, at = (k) => new THREE.InstancedBufferAttribute(new Float32Array(n * k), k);
    this.iPos = at(4); this.iRot = at(4); this.iA = at(4); this.iB = at(4); this.iC = at(4);
    this.iPos.setUsage(THREE.DynamicDrawUsage); this.iRot.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.iPos); g.setAttribute('iRot', this.iRot);
    g.setAttribute('iA', this.iA); g.setAttribute('iB', this.iB); g.setAttribute('iC', this.iC);
    g.instanceCount = 0;
    this.u = {
      time: { value: 0 }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() },
      skyCol: { value: new THREE.Color() }, gndCol: { value: new THREE.Color() }, fogCol: { value: new THREE.Color() }, fogD: { value: 0 }, pxA: { value: 0.001 },
    };
    this.mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, fog: false, uniforms: this.u,
      vertexShader: `
        uniform float time, pxA; uniform vec3 sunDir, sunCol, skyCol, gndCol, fogCol; uniform float fogD;
        attribute float wing; attribute vec4 iPos, iRot, iA, iB, iC; varying vec3 vCol;
        // iPos: xyz, size. iRot: heading, roll, pitch, -. iA: flap Hz, amp, glide, fold. iB: cycle, duty, phase, span. iC: len, tone rgb
        vec3 turn(vec3 p) {
          float cr = cos(iRot.y), sr = sin(iRot.y); p.xy = vec2(p.x * cr - p.y * sr, p.x * sr + p.y * cr);
          float cp = cos(iRot.z), sp = sin(iRot.z); p.yz = vec2(p.y * cp + p.z * sp, -p.y * sp + p.z * cp);
          float ch = cos(iRot.x), sh = sin(iRot.x); p.xz = vec2(p.x * ch + p.z * sh, -p.x * sh + p.z * ch);
          return p;
        }
        void main() {
          float c = fract(time / iB.x + iB.z);
          float on = smoothstep(0.0, 0.06, c) * smoothstep(iB.y, iB.y - 0.06, c);
          float a = iA.z + (iA.y * sin(6.2831853 * (time * iA.x + iB.z * 7.0)) - iA.z) * on;
          float fold = iA.w + (1.0 - iA.w) * on;
          vec3 p, n = vec3(0.0, 1.0, 0.0);
          if (wing > 0.5) {
            float s = abs(position.x), side = position.x < 0.0 ? -1.0 : 1.0, a2 = a * 1.6, i = min(s, 0.5), o = max(s - 0.5, 0.0), hs = iB.w * 0.5;
            p = vec3(side * (i * cos(a) + o * cos(a2)) * hs * fold, (i * sin(a) + o * sin(a2)) * hs * fold, position.z * hs);
            float an = s > 0.5 ? a2 : a; n = vec3(-side * sin(an), cos(an), 0.0);
          } else p = position * iC.x;
          vec3 toCam = cameraPosition - iPos.xyz; float d = length(toCam);
          float sz = iPos.w * max(1.0, ${BIRDS.MINPX.toFixed(2)} * pxA * d / iB.w);
          vec3 wp = iPos.xyz + turn(p * sz);
          n = turn(n); if (dot(n, toCam) < 0.0) n = -n;
          // lit like the land (Lambert: albedo/π times the light): sky above, bounce below, a little sun; birds are mostly silhouettes
          vec3 hemi = mix(gndCol, skyCol, n.y * 0.5 + 0.5);
          vCol = iC.yzw * (hemi + sunCol * max(dot(n, sunDir), 0.0));
          float f = 1.0 - exp(-fogD * fogD * d * d);
          vCol = mix(vCol, fogCol, f);
          gl_Position = iPos.w > 0.0 ? projectionMatrix * viewMatrix * vec4(wp, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: 'varying vec3 vCol; void main() { gl_FragColor = vec4(vCol, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.name = 'birds'; this.mesh.visible = false;
    scene.add(this.mesh);
    this.count = 0; this.time = 0; this.calls = [];   // calls: this frame's bird calls { kind, x, y, z, n }
  }
  // at: the rider; ground(x, z) -> height or null; light: the preset's name; L: { sun, hemi, fog, sunDir, camera, height }
  update(dt, at, ground, quality, light, L) {
    this.time = (this.time + dt) % 600;
    this.calls.length = 0;
    const want = slotsFor(quality, light);
    BIRDS.ORDER.forEach((kind, i) => this.flocks[i].forEach((f, j) => {
      if (f.on) { f.leaving = f.leaving || j >= want[i]; if (!f.update(dt, at, ground)) f.on = false; else { const c = f.calling(dt, at); if (c) this.calls.push(c); } }
      else if (j < want[i]) f.spawn(at, ground);
    }));
    let n = 0;
    const P = this.iPos.array, R = this.iRot.array, A = this.iA.array, B = this.iB.array, C = this.iC.array, col = new THREE.Color();
    for (const list of this.flocks) for (const f of list) {
      if (!f.on) continue;
      const k = f.k;
      col.set(k.tone);   // Color.set takes sRGB hex to the linear working space
      for (const b of f.birds) {
        if (n >= BIRDS.MAX) break;
        const o = n * 4;
        P[o] = b.x; P[o + 1] = b.y; P[o + 2] = b.z; P[o + 3] = b.size * smooth(0, 1, f.fade);
        R[o] = b.head; R[o + 1] = b.roll; R[o + 2] = b.pitch;
        A[o] = k.flap * (0.94 + b.ph * 0.12); A[o + 1] = k.amp; A[o + 2] = k.glide; A[o + 3] = k.fold;
        B[o] = k.cycle; B[o + 1] = k.duty; B[o + 2] = b.ph; B[o + 3] = k.span * b.size;
        C[o] = k.len * b.size; C[o + 1] = col.r; C[o + 2] = col.g; C[o + 3] = col.b;
        n++;
      }
    }
    this.count = n;
    const g = this.mesh.geometry;
    g.instanceCount = n;
    for (const a of [this.iPos, this.iRot, this.iA, this.iB, this.iC]) { a.needsUpdate = true; a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); }
    this.mesh.visible = n > 0;
    if (!n || !L) return;
    const u = this.u;
    u.time.value = this.time;
    u.sunDir.value.copy(L.sunDir);
    u.sunCol.value.copy(L.sun.color).multiplyScalar(L.sun.intensity / Math.PI);
    u.skyCol.value.copy(L.hemi.color).multiplyScalar(L.hemi.intensity / Math.PI);
    u.gndCol.value.copy(L.hemi.groundColor).multiplyScalar(L.hemi.intensity / Math.PI);
    u.fogCol.value.copy(L.fog.color); u.fogD.value = L.fog.density;
    u.pxA.value = (2 * Math.tan((L.camera.fov * Math.PI) / 360)) / Math.max(1, L.height);
  }
  hide() { this.calls.length = 0; this.mesh.visible = false; for (const l of this.flocks) for (const f of l) f.on = false; this.count = 0; }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mat.dispose(); }
}
