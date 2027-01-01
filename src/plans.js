// Building a trail together: while somebody in your crew draws one on the map (src/maker.js), the others see it grow there, and whoever joins
// in has the same trail under their own pen. Everybody sends all of it (the trail's code, src/drawn.js) with a stamp on every part: on the line, its
// name, its style, each piece on it, and each piece that was taken off. Of two words on one part the later stamp counts, for everybody the
// same one. So it comes out alike in whatever order they arrive, and one that is lost is made good by the next.
// Pure (tests/plans.accuracy.test.js); src/crew.js carries it, private crews only.
import { STYLES, decodeTrail, encodeTrail } from './drawn.js';
import { BUILT, PIECES } from './pieces.js';

export const PLAN = { EVERY: 700, BEAT: 5000, LIVE: 16000, MOST: 6, OFF: 60 };   // ms: between two tellings; when nothing changes; without a word one of them is out of it; plans at once; pieces taken off it remembers
const OWN = STYLES.findIndex((s) => s.id === 'own'), keyOf = (p) => `${p.k}.${p.size}.${p.s}`, lineOf = (pts) => pts.map((p) => `${Math.round(p.lat * 2e5)},${Math.round(p.lon * 2e5)}`).join(' ');
const stamp = (v) => (typeof v === 'number' && v > 0 && v < 1e7 ? v : 0), bySpot = (a, b) => a.s - b.s || a.k - b.k || a.size - b.size;

// one trail that is being drawn, as far as I have heard of it
export class Plan {
  constructor(id) { this.id = id; this.v = 0; this.line = { v: 0, pts: null, key: '' }; this.name = { v: 0, t: '' }; this.style = { v: 0, t: 0 }; this.P = new Map(); this.grade = 1; this.who = new Map(); this.was = ''; this.at = 0; }   // P: key -> { p, v, on }; who: id -> { name, at }, the others who draw it; was: the trail it changes, if it changes one
  get names() { return [...this.who.values()].map((w) => w.name); }
  get pieces() { return [...this.P.values()].filter((q) => q.on).map((q) => ({ ...q.p })).sort(bySpot).slice(0, BUILT.MOST); }
  get trail() { const own = this.style.t === OWN; return this.line.pts ? { name: this.name.t, style: this.style.t, grade: this.grade, pts: this.line.pts, pieces: own ? this.pieces : [] } : null; }
  // my own trail as it is now: what is different has the next stamp. tie: a little of my own, so that two never have the same one. True when something was
  mine(t, tie) {
    const v = Math.floor(this.v) + 1 + tie, key = lineOf(t.pts); let any = false; const put = (o, d) => { Object.assign(o, d, { v }); any = true; };
    if (key !== this.line.key) put(this.line, { pts: t.pts, key }); if (t.name !== this.name.t) put(this.name, { t: t.name }); if (t.style !== this.style.t || !this.style.v) put(this.style, { t: t.style }); this.grade = t.grade;
    if (t.style === OWN) { const has = new Set(t.pieces.map(keyOf)); for (const p of t.pieces) { const k = keyOf(p), q = this.P.get(k); if (!q || !q.on) { this.P.set(k, { p: { ...p }, v, on: true }); any = true; } } for (const [k, q] of this.P) if (q.on && !has.has(k)) put(q, { on: false }); }
    if (any) { this.v = v; this.trim(); } return any;
  }
  trim() { const off = [...this.P].filter(([, q]) => !q.on); if (off.length > PLAN.OFF) for (const [k] of off.sort((a, b) => a[1].v - b[1].v).slice(0, off.length - PLAN.OFF)) this.P.delete(k); }
  // as it goes to the others
  get word() { const t = this.trail, r = (v) => +v.toFixed(4); return { o: this.id, w: encodeTrail(t), s: [this.line.v, this.name.v, this.style.v].map(r), p: t.pieces.map((p) => r(this.P.get(keyOf(p)).v)), x: [...this.P.values()].filter((q) => !q.on).map((q) => [q.p.k, q.p.size, q.p.s, r(q.v)]), ...(this.was && { r: this.was }) }; }
  // theirs. t: what its code says. -> { any, line }: is something new, is the line
  hear(t, m) {
    const S = Array.isArray(m.s) ? m.s.map(stamp) : [], out = { any: false, line: false }, late = (o, v, d) => { if (v > o.v) { Object.assign(o, d, { v }); this.v = Math.max(this.v, v); return true; } return false; };
    if (late(this.line, S[0] || 0, {})) { const key = lineOf(t.pts); if (key !== this.line.key) { Object.assign(this.line, { pts: t.pts, key }); this.grade = t.grade; out.any = out.line = true; } }
    if (late(this.name, S[1] || 0, {}) && t.name !== this.name.t) { this.name.t = t.name; out.any = true; } if (late(this.style, S[2] || 0, {}) && t.style !== this.style.t) { this.style.t = t.style; out.any = true; }
    const one = (p, v, on) => { const k = keyOf(p), q = this.P.get(k); if (!v || (q && q.v >= v)) return; if (q ? q.on !== on : on) out.any = true; this.P.set(k, { p: { k: p.k, size: p.size, s: p.s }, v, on }); this.v = Math.max(this.v, v); };
    if (Array.isArray(m.p)) (t.pieces || []).forEach((p, i) => one(p, stamp(m.p[i]), true));
    if (Array.isArray(m.x)) for (const q of m.x.slice(0, PLAN.OFF * 2)) if (Array.isArray(q) && PIECES[q[0]] && [0, 1, 2].includes(q[1]) && Number.isInteger(q[2]) && q[2] >= 0 && q[2] < 5000) one({ k: q[0], size: q[1], s: q[2] }, stamp(q[3]), false);
    if (typeof m.r === 'string' && /^drawn-\w{1,20}$/.test(m.r)) this.was = m.r; this.trim(); return out;
  }
}

export class Plans {
  // o: { send(m): to the crew; clock(): ms; draft(): the trail under my pen { name, style, grade, pts, pieces }, or null; busy(): is a finger on it; show(plan, news): mine has changed by others; id(): for a new plan }
  constructor(o) { this.o = o; this.live = new Map(); this.own = null; this.last = -Infinity; this.wait = []; this.news = false; this.done = new Set(); this.tie = Math.ceil(Math.random() * 9998) / 1e4; }   // live: the others' plans, id -> Plan; own: the one under my pen; wait: what came while my finger was on it; done: those that are built
  // the one to look at: what somebody touched last
  get first() { let a = null; for (const p of this.live.values()) if (p.trail && (!a || p.at > a.at)) a = p; return a; }
  join(p) { this.live.delete(p.id); this.own = p; this.last = -Infinity; return p.trail; }
  sync() { const t = this.o.draft(); if (!t) return false; this.own ||= new Plan(this.o.id()); if (this.own.mine(t, this.tie)) this.news = true; return this.news; }   // news: something the others have not heard yet
  // now and then. was: the trail this one changes. -> true when somebody is not there any more
  tick(was = '') {
    const now = this.o.clock(); let gone = false; for (const p of [...this.live.values(), ...(this.own ? [this.own] : [])]) for (const [k, w] of p.who) if (now - w.at > PLAN.LIVE) { p.who.delete(k); gone = true; } for (const [id, p] of this.live) if (!p.who.size) this.live.delete(id);
    if (!this.o.busy() && this.wait.length) { const W = this.wait; this.wait = []; for (const w of W) this.hear(...w); }
    if (now - this.last > PLAN.EVERY) { const news = this.sync(); if (was && this.own) this.own.was = was; if (this.own && this.own.trail && (news || now - this.last > PLAN.BEAT)) { this.last = now; this.news = false; this.o.send({ type: 'plan', ...this.own.word }); } }
    return gone;
  }
  // I am out of it; built: this is what it came to (its code), for everybody in it
  leave(built = '') { const M = this.own; this.own = null; this.wait = []; if (!M || !M.trail || this.last === -Infinity) return; this.last = -Infinity; if (built) this.done.add(M.id); this.o.send({ type: 'plan', o: M.id, ...(built ? { e: 2, w: built, ...(M.was && { r: M.was }) } : { e: 1 }) }); if (!built && M.who.size) this.live.set(M.id, M); }
  reset() { this.live.clear(); this.own = null; this.wait = []; this.last = -Infinity; }
  gone(id) { let any = false; for (const [k, p] of this.live) if (p.who.delete(id)) { any = true; if (!p.who.size) this.live.delete(k); } if (this.own && this.own.who.delete(id)) any = true; return any; }
  // a word of theirs -> what it means to me: { k: 'new' (they began one) | 'live' (it goes on) | 'over', plan }, { k: 'mine', plan, news, came: they have just joined in }, { k: 'built', trail, was, mine }, or null
  hear(from, name, m) {
    const id = typeof m.o === 'string' && /^\w{4,16}$/.test(m.o) ? m.o : '', now = this.o.clock(), M = this.own && this.own.id === id ? this.own : null, p = M || this.live.get(id); if (!id || this.done.has(id)) return null;
    if (m.e === 1) { if (!p || !p.who.delete(from)) return null; if (!M && !p.who.size) this.live.delete(id); return { k: M ? 'mine' : 'over', plan: p, name }; }
    const t = decodeTrail(m.w); if (!t) return null;
    if (m.e === 2) { this.done.add(id); this.live.delete(id); if (!p) return null; if (M) { this.own = null; this.wait = []; this.last = -Infinity; } return { k: 'built', trail: t, was: p.was, mine: !!M, name }; }
    if (M) {
      const came = !M.who.has(from); M.who.set(from, { name, at: now }); if (came) this.last = Math.min(this.last, now - PLAN.BEAT - 1);   // (they hear from me soon)
      if (this.o.busy()) { this.wait = this.wait.filter((w) => w[0] !== from); this.wait.push([from, name, m]); return { k: 'mine', plan: M, news: null, came, name }; }
      this.sync(); const news = M.hear(t, m); if (news.any) { M.at = now; this.o.show(M, news); } return { k: 'mine', plan: M, news, came, name };
    }
    if (!p && this.live.size >= PLAN.MOST) return null; const q = p || new Plan(id); q.who.set(from, { name, at: now }); if (q.hear(t, m).any) q.at = now; if (!p) this.live.set(id, q); return { k: p ? 'live' : 'new', plan: q, name };
  }
}
