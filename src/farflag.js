// How far you flew: every jump with a lip keeps a little flag where you came down furthest, in the colour of your jersey, there again
// the next time you ride here. Friends who ride with you see it and leave their own beside it, the furthest of them on the other side of the
// landing. Only which jump it was and how far go over the wire. Everything but Flags at the end is pure (tests/farflag.accuracy.test.js).
import * as THREE from '../vendor/three.module.min.js';
import { along as bentAlong, spotOn } from './hips.js';

export const FAR = {
  LIP: 1.1,                // m short of the lip or past it that still is off the lip
  LEAST: 3, MOST: 40,      // m: less is no jump, more no rider has flown
  WIDE: 2.5,               // m beside the line a landing may be
  SAME: 4,                 // m: a flag off the wire, or from last week, belongs to the jump within this of it
  KEEP: 400,               // jumps you have a flag on that are remembered
  MORE: 0.05,              // m further that count as further
  EVERY: 700,              // ms between two of one rider's that are heard
  SHOWN: 24, SEE: 110,     // flags drawn at once, and from how far, m
  TAG: 38,                 // m: from here on the one ahead says whose it is
  POLE: 1.7, CLOTH: [0.62, 0.36], OUT: 0.32,   // m high; the pennant, long and wide; beside what is ridden
  KEY: 'dirtline:far',
};
const along = (f, p) => bentAlong(f, p.x, p.z);
const lipOf = (f) => f.len / 2 - f.ramp;

// A flight from p to q: { f: the jump it was off, s: 1 the way the trail was mapped or -1, d: m from its lip to where the wheels came down, along it } or null
export function measure(index, p, q) {
  let best = null;
  for (const f of index.at(p.x, p.z)) {
    if (f.kind !== 'table') continue; const [a, b] = along(f, p), [c, e] = along(f, q), s = c > a ? 1 : -1, d = c * s + lipOf(f);
    if (Math.abs(a * s + lipOf(f)) <= FAR.LIP && Math.abs(b) <= f.halfW + 0.5 && Math.abs(e) <= FAR.WIDE && d >= FAR.LEAST && d <= FAR.MOST && !(best && best.d >= d)) best = { f, s, d };
  }
  return best;
}
// where the flag for d metres stands: yours to the left of the way you fly, the best of the others to the right
export function flagAt(f, s, d, mine) { const a = (d - lipOf(f)) * s, b = (f.halfW + FAR.OUT) * s * (mine ? -1 : 1); const [x, z] = spotOn(f, a, b); return { x, z }; }
// one off the wire, d in tenths of a metre: { lat, lon, s, d } or null
export function cleanFar(m, rule = FAR) {
  const lat = Number(m && m.lat), lon = Number(m && m.lon), d = m && m.d; if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) return null;
  return Number.isInteger(d) && d >= rule.LEAST * 10 && d <= rule.MOST * 10 && (m.s === 1 || m.s === -1) ? { lat, lon, s: m.s, d: d / 10 } : null;
}

// Whose flag stands where; rule: the same book keeps the speed traps' best, in m/s (src/radar.js). A row: { lat, lon, s, me: m or 0, top: { id, name, jersey, d } or null }, for one jump ridden one way
export class FarBook {
  constructor(store = null, rule = FAR) {
    this.rule = rule; this.store = store; this.rows = []; this.v = 0;
    try { for (const [lat, lon, s, d] of JSON.parse((store && store.getItem(this.rule.KEY)) || '[]')) { const c = cleanFar({ lat, lon, s, d }, this.rule); if (c) this.rows.push({ lat, lon, s, me: c.d, top: null }); } } catch { /* nothing kept, or not by us */ }
  }
  row(lat, lon, s) {
    const k = Math.cos(lat * Math.PI / 180); let r = null, bd = this.rule.SAME;
    for (const q of this.rows) { if (q.s !== s) continue; const d = Math.hypot(q.lat - lat, (q.lon - lon) * k) * 111195; if (d < bd) { bd = d; r = q; } }
    return r;
  }
  at(lat, lon, s) { let r = this.row(lat, lon, s); if (!r) this.rows.push((r = { lat, lon, s, me: 0, top: null })); return r; }
  // you came down d metres off this one: { row, d, first: your first here, best: further than ever, by (how much, m), past: who had the furthest and has it no longer }
  land(lat, lon, s, d) {
    const r = this.at(lat, lon, s), was = r.me, best = d > was + this.rule.MORE, beat = r.top && best && was <= r.top.d && d > r.top.d ? r.top : null;
    if (best) { r.me = Math.round(d * 100) / 100; this.rows.splice(this.rows.indexOf(r), 1); this.rows.push(r); this.v++; this.save(); }
    return { row: r, d, first: !was, best, by: best && was ? d - was : 0, past: beat };
  }
  // somebody else did: { row, lead: it is the furthest here now, past: m you had, when it was yours until then }
  hear(who, c) {
    const r = this.at(c.lat, c.lon, c.s), had = r.top; if (had && had.d >= c.d) { if (had.id === who.id) had.jersey = who.jersey; return { row: r, lead: false, past: 0 }; }
    r.top = { ...who, d: c.d }; this.v++; return { row: r, lead: c.d > r.me, past: r.me && c.d > r.me && !(had && had.d >= r.me) ? r.me : 0 };
  }
  save() { try { if (this.store) this.store.setItem(this.rule.KEY, JSON.stringify(this.out())); } catch { /* full, or not allowed */ } }
  // yours, for your account, and what comes back from it: of each jump the further one stays. How many were further
  out() { return this.rows.filter((r) => r.me).slice(-this.rule.KEEP).map((r) => [+r.lat.toFixed(6), +r.lon.toFixed(6), r.s, Math.round(r.me * 10)]); }
  take(list) {
    let n = 0; for (const [lat, lon, s, d] of (Array.isArray(list) ? list.slice(-this.rule.KEEP) : []).filter(Array.isArray)) { const c = cleanFar({ lat, lon, s, d }, this.rule); if (!c) continue; const r = this.at(lat, lon, s); if (c.d > r.me + this.rule.MORE) { r.me = c.d; n++; } }
    if (n) { this.v++; this.save(); } return n;
  }
  // the flags of the jumps that stand here: [{ x, z, d, mine, name, jersey, f }]. frame: src/geo.js; index: of the jumps
  flags(frame, index) {
    const out = [];
    for (const r of this.rows) {
      const p = frame.toLocal(r.lat, r.lon); if (!(Math.hypot(p.x, p.z) < 40000)) continue; let f = null, bd = FAR.SAME; for (const q of index.at(p.x, p.z)) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (q.kind === 'table' && d < bd) { bd = d; f = q; } } if (!f) continue;
      if (r.me) out.push({ ...flagAt(f, r.s, r.me, true), d: r.me, mine: true, name: '', jersey: null, f }); if (r.top) out.push({ ...flagAt(f, r.s, r.top.d, false), d: r.top.d, mine: false, name: r.top.name, jersey: r.top.jersey, f });
    }
    return out;
  }
}
// the flag that says whose it is: the nearest in front of you, of two side by side the further one. eye: { x, z }, dir: the way you look
export function telling(list, eye, dir) {
  let best = null, bd = 1e9;
  for (const q of list) { const x = q.x - eye.x, z = q.z - eye.z, d = Math.hypot(x, z); if (d > FAR.TAG || x * dir.x + z * dir.z < d * 0.6) continue; if (d < bd - 3 || (Math.abs(d - bd) <= 3 && (!best || q.d > best.d))) { best = q; bd = d; } }
  return best;
}

// a pole stuck in the ground and a pennant on it: two shapes, so that only the cloth takes the colour
function shapes() {
  const pole = new THREE.CylinderGeometry(0.014, 0.02, FAR.POLE + 0.3, 5); pole.translate(0, FAR.POLE / 2 - 0.15, 0);
  const [L, W] = FAR.CLOTH, N = 7, pos = [], idx = []; for (let i = 0; i <= N; i++) { const u = i / N, w = W / 2 * (1 - u * 0.86), y = FAR.POLE - W / 2 - 0.02; pos.push(u * L, y - w, 0, u * L, y + w, 0); if (i < N) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); }
  const cloth = new THREE.BufferGeometry(); cloth.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cloth.setIndex(idx); cloth.computeVertexNormals(); return { pole, cloth };
}
export class Flags {
  // h: { scene, book, colour(jersey), mine(): your jersey }
  constructor(h) {
    this.h = h; const { pole, cloth } = shapes(); this.t = { value: 0 }; this.list = []; this.v = -1; this.wait = 0; this.M = new THREE.Matrix4(); this.C = new THREE.Color();
    const wave = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }); wave.customProgramCacheKey = () => 'dirtline-farflag1';
    wave.onBeforeCompile = (s) => { s.uniforms.flagT = this.t; s.vertexShader = 'uniform float flagT;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nfloat fu = position.x / ${FAR.CLOTH[0].toFixed(3)}, fp = position.x * 15.0 - flagT * 6.5 + instanceMatrix[3].x * 3.1;\ntransformed.z += fu * 0.055 * sin(fp); transformed.y -= fu * fu * 0.05 + fu * 0.018 * sin(fp * 0.6);`).replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nobjectNormal.x -= position.x / ${FAR.CLOTH[0].toFixed(3)} * 0.8 * cos(position.x * 15.0 - flagT * 6.5 + instanceMatrix[3].x * 3.1);`); };
    this.poles = new THREE.InstancedMesh(pole, new THREE.MeshLambertMaterial({ color: '#d9dcd8' }), FAR.SHOWN); this.cloths = new THREE.InstancedMesh(cloth, wave, FAR.SHOWN); this.cloths.setColorAt(0, this.C.set('#fff'));
    for (const m of [this.poles, this.cloths]) { m.frustumCulled = false; m.visible = false; m.count = 0; m.name = 'distance flag'; h.scene.add(m); }
  }
  // world, frame: where you ride; eye: { x, z }; dir: the way you look; -> the flag to name, or null
  update(dt, world, frame, eye, dir) {
    this.t.value = (this.t.value + dt) % 1000; if (!world || !frame || !world.features) { this.clear(); return null; }
    this.wait -= dt; const news = this.of !== world.features || this.v !== this.h.book.v; if (news) { this.of = world.features; this.v = this.h.book.v; this.all = this.h.book.flags(frame, world.features); }
    if (news || this.wait <= 0) this.plant(world, eye);
    return this.list.length ? telling(this.list, eye, dir) : null;
  }
  plant(world, eye) {
    this.wait = 0.5; this.list = this.all.length ? this.all.map((q) => ({ q, r: Math.hypot(q.x - eye.x, q.z - eye.z) })).filter((o) => o.r < FAR.SEE).sort((a, b) => a.r - b.r).slice(0, FAR.SHOWN).map((o) => o.q) : [];
    let n = 0; for (const q of this.list) { const y = world.height(q.x, q.z); if (!Number.isFinite(y)) continue; q.y = y; this.M.makeRotationY(0.6 + (Math.abs(q.x) % 1) * 0.5).setPosition(q.x, y, q.z); this.poles.setMatrixAt(n, this.M); this.cloths.setMatrixAt(n, this.M); this.cloths.setColorAt(n++, this.C.set(this.h.colour(q.mine ? this.h.mine() : q.jersey))); }
    for (const m of [this.poles, this.cloths]) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; } if (this.cloths.instanceColor) this.cloths.instanceColor.needsUpdate = true;
  }
  clear() { if (!this.list.length && !this.poles.visible) return; this.list = []; this.of = null; this.poles.visible = this.cloths.visible = false; }
}
