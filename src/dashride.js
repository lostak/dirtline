// A race to a spot out on the mountain (src/dash.js has the rules): the finish as one mesh, a ring of chalk squares on the ground with four feather
// flags round it, and your own race there. Only fetched once somebody calls one.
import * as THREE from '../vendor/three.module.min.js';
import { Loose, baseMaterial, feather } from './base.js';
import { DASH, DashRun, dashNews, slotAt } from './dash.js';

const D = DASH, TINT = '#ffc931', DARK = '#17181a', CHALK = '#f4f4f0';
// the finish round (x, z), in metres from there and from the ground's height there. ground(x, z) -> m
export function finishShape(x, z, ground) {
  const S = new Loose(), y = ground(x, z), n = 132, P = (a, r, up = 0.06) => { const X = Math.cos(a) * r, Z = Math.sin(a) * r; return [X, ground(x + X, z + Z) - y + up, Z]; };
  for (let i = 0; i < n; i++) for (const k of [0, 1]) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, r = D.REACH - 0.8 + k * 0.4; S.quad(P(b, r), P(b, r + 0.4), P(a, r + 0.4), P(a, r), ((i / 3 | 0) + k) % 2 ? DARK : CHALK); }
  for (let i = 0; i < 4; i++) { const a = (i + 0.5) * Math.PI / 2, p = P(a, D.REACH + 0.5, 0); S.at(p[0], p[1] - 0.05, p[2], Math.cos(a), Math.sin(a)); feather(S); } S.m = null;
  return S;
}

export class DashRide {
  // h: { scene, me() -> id, world(), bike(), toLocal(lat, lon), land(x, z, yaw) -> the nearest place to stand, put(x, z, yaw, ms): there and hold until the word
  //      in ms, down(id, run, ms, missed): tell the game, goal({ lat, lon, name } | null, ms): the shaft of light over it, told(news): 'go' | 'there' | 'cut' }
  constructor(h) { this.h = h; this.s = this.id = this.goal = this.run = this.mesh = null; }
  // how the game stands now (null: it is over with); ends: ms until this part of it ends
  news(was, s, ends) {
    if (!s || s.k !== 'dash') return this.clear(); const me = this.h.me(), i = s.p.findIndex((r) => r[0] === me); this.s = s;
    if (this.id !== s.id) { this.clear(); this.s = s; this.id = s.id; this.goal = { ...this.h.toLocal(s.g[0] / 1e7, s.g[1] / 1e7), name: s.w }; }
    if (i >= 0 || s.ph === 'lobby') this.h.goal({ lat: s.g[0] / 1e7, lon: s.g[1] / 1e7, name: s.w }, s.ph === 'over' ? ends : 6e5);
    const n = dashNews(was, s, me); if (s.ph === 'over') { this.run = null; return; } if (i < 0) return;
    if (n === 'set' || (n === 'go' && !this.run)) this.run = new DashRun(this.goal, s.p.length === 1);
    if (n === 'set') { const o = this.h.toLocal(s.f[0] / 1e7, s.f[1] / 1e7), yaw = s.f[2] / 1e4, q = slotAt(o, yaw, i, s.p.length); this.h.put(q.x, q.z, yaw, ends); }
  }
  // a frame of riding: dt s of the game's own time, after the word
  step(dt) {
    const R = this.run; if (!R || this.s.ph !== 'run') return; const b = this.h.bike(), n = R.step(dt, b.p.x, b.p.z); if (!n) return;
    if (n !== 'go') this.h.down(this.h.me(), 0, n === 'there' ? Math.max(1000, R.ms) : D.LOST, 0); this.h.told(n);
  }
  draw() { const w = this.h.world(), g = this.goal; if (g && w && !this.mesh && w.terrain.has(g.x, g.z) && w.readyAround(g.x, g.z, 0)) this.build(w); }
  build(w) {
    const g = this.goal, on = (x, z) => w.height(x, z), m = this.mesh = new THREE.Mesh(finishShape(g.x, g.z, on).geometry(TINT), this.mat ||= baseMaterial()); m.name = 'dash'; m.position.set(g.x, on(g.x, g.z), g.z);
    m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); this.h.scene.add(m);
  }
  clear() { if (this.id) this.h.goal(null, 0); if (this.mesh) { this.h.scene.remove(this.mesh); this.mesh.geometry.dispose(); } this.s = this.id = this.goal = this.run = this.mesh = null; }
}
