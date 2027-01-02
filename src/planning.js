// What a friend is drawing just now, on your trail map: their line in their colour with what is on it, and a button to join in; then there is one
// trail under both your pens, and when one of you builds it you both stand at its top. What goes over the wire: src/plans.js; the pen: src/maker.js.
import { Plans } from './plans.js';
import { PIECES } from './pieces.js';
import { lengthOf } from './drawn.js';

const $ = (id) => document.getElementById(id), EVERY = 120, AGAIN = 60000;   // ms: between two looks at it; before it is said again that the same friend draws
export const namesOf = (N) => (N.length > 2 ? `${N[0]} and ${N.length - 1} others` : N.join(' and '));
export class Planning {
  // o: { maker, map, crew(): the private crew with somebody in it, or null; frame(); here(pts): on this mountain?; color(id): of their jersey; has(id): is that trail of a friend's on my mountain; toast(text, ms); build(trail, was): as if it was mine }
  constructor(o) {
    this.o = o; this.at = 0; this.told = new Map(); this.key = null; this.last = null; this.lines = new Map();
    this.plans = new Plans({ clock: () => performance.now(), draft: () => o.maker.draft(), busy: () => o.maker.busy, show: (p, news) => o.maker.take(p, news), send: (m) => { const c = o.crew(); if (c) c.send(m); }, id: () => Math.random().toString(36).slice(2, 10).padEnd(8, 'x') });
    o.maker.withs = () => (this.plans.own ? this.plans.own.names : []); o.maker.onClose = () => this.leave(); o.map.plans = () => this.drawn(); $('tmJoin').onclick = () => this.join();
  }
  get shown() { const p = this.plans.first; return p && this.o.frame() && this.o.here(p.trail.pts) ? p : null; }
  // every frame, but it looks only now and then
  tick(now, key) {
    if (now < this.at) return; this.at = now + EVERY; const c = this.o.crew(), P = this.plans; if (key !== this.key || !c) { this.key = key; if (P.live.size || P.own) { P.reset(); this.fresh(); } this.last = null; if (!c) return; }
    let gone = false; for (const p of [...P.live.values(), ...(P.own ? [P.own] : [])]) for (const id of p.who.keys()) if (!c.peers.has(id)) gone = P.gone(id) || gone;
    if (P.tick(this.o.maker.was || '') || gone) this.fresh();
  }
  hear({ id, name, w }) {
    const r = this.plans.hear(id, name, w), o = this.o; if (!r) return; if (r.k === 'built') { this.built(r, id); return; }
    if (r.k === 'new' && r.plan.trail && o.here(r.plan.trail.pts) && performance.now() - (this.told.get(id) ?? -1e9) > AGAIN) { this.told.set(id, performance.now()); o.toast(o.map.isOpen ? `${name} is drawing a trail` : `${name} is drawing a trail. Open the map to see it or join in.`, 4200); }
    if (r.came) o.toast(`${name} draws with you`, 2600); this.fresh();
  }
  // they built what we drew together: it is built here too. What I only looked at comes as a friend's trail always does (friendDrew in src/main.js)
  built(r, id) { this.last = null; if (r.mine) { const m = this.o.maker; m.close(true); m.forget(); this.o.toast(`${r.name} built it`, 2600); this.o.build(r.trail, this.o.has(r.was) ? r.was : null); } this.told.delete(id); this.fresh(); }
  join(p = this.shown) { if (!p) return; const t = this.plans.join(p); this.last = null; this.o.maker.load({ ...t, id: this.o.has(p.was) ? p.was : null }); this.o.maker.show(); this.fresh(); }
  // the pen is taken up again: where others went on meanwhile, it goes on from there. True when it did
  resume() { const p = this.last && this.plans.live.get(this.last); this.last = null; if (!p || !p.trail) return false; this.join(p); return true; }
  leave(built = '') { const M = this.plans.own; if (!M) return; this.last = built || !M.who.size ? null : M.id; this.plans.leave(built); this.fresh(); }
  fresh() {
    const p = this.shown, m = this.o.maker, free = !!p && (!m.on || !m.line.length); $('tmWith').classList.toggle('hide', !free); if (free) { const n = p.pieces.length, text = `${namesOf(p.names)} ${p.who.size > 1 ? 'are' : 'is'} drawing ${p.trail.name}${n && p.trail.pieces.length ? `, ${n} ${n === 1 ? 'piece' : 'pieces'}` : ''}`; if ($('tmWho').textContent !== text) $('tmWho').textContent = text; }
    if (m.on) m.render(); if (this.o.map.isOpen) this.o.map.draw();
  }
  // for the map: [{ pts (its own metres), name, color, marks }]
  drawn() {
    const f = this.o.frame(), out = []; if (!f) return out;
    for (const p of this.plans.live.values()) {
      const t = p.trail; if (!t || !this.o.here(t.pts)) continue; let L = this.lines.get(p.id); if (!L || L.key !== p.line.key || L.f !== f) { const pts = t.pts.map((g) => f.toLocal(g.lat, g.lon)); this.lines.set(p.id, L = { key: p.line.key, f, pts, len: lengthOf(pts) }); }
      const at = (s) => { let i = 1, g = 0, l = 0; for (; i < L.pts.length; i++) { l = Math.hypot(L.pts[i].x - L.pts[i - 1].x, L.pts[i].z - L.pts[i - 1].z); if (g + l >= s || i === L.pts.length - 1) break; g += l; } const a = L.pts[i - 1], b = L.pts[i], u = Math.min(1, (s - g) / (l || 1)); return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u }; };
      out.push({ pts: L.pts, name: namesOf(p.names), color: this.o.color([...p.who.keys()][0]), marks: t.pieces.map((q) => ({ ...at(q.s), icon: PIECES[q.k].icon })) });
    }
    if (this.lines.size > 12) this.lines.clear(); return out;
  }
}
