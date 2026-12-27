// The friends you have ridden with in a private crew, remembered by your own game: their best times on each trail, and the lines
// they rode them on. So a friend can be raced on a day they are not there, and when you meet again each hears what the other has beaten.
// Nothing of it leaves this device. Pure but for the store (src/crewbest.js, src/crew.js and src/together.js use it).
export const KEPT = {
  KEY: 'dirtline:friends',
  FRIENDS: 12,                 // the last ones you rode with
  TIMES: 80,                   // of each
  EACH: 6, LINES: 24,          // lines of one friend, and of all (some 5 KB each)
  DAYS: 120,                   // not ridden with for so long: forgotten
  ASK_S: 6,                    // between two lines asked for quietly
};
const DAY_MS = 86400000, okName = (n) => (typeof n === 'string' ? n.slice(0, 24) : '') || 'A friend', okId = (id) => typeof id === 'string' && id.length > 0 && id.length <= 64;
const okT = (t) => Number.isFinite(t) && t > 0;

export class Friends {
  constructor({ store = null, now = () => Date.now() } = {}) {
    this.store = store; this.now = now; this.all = new Map();   // id -> { name, at, t: Map(key -> seconds), lines: Map(key -> { secs, ghost, at }) }
    let o = null; try { o = JSON.parse(store && store.getItem(KEPT.KEY)); } catch { /* none, or not allowed */ }
    for (const f of o && Array.isArray(o.f) ? o.f : []) {
      if (!f || !okId(f.id) || !Number.isFinite(f.at) || now() - f.at > KEPT.DAYS * DAY_MS) continue;
      const t = new Map((Array.isArray(f.t) ? f.t : []).filter((e) => Array.isArray(e) && typeof e[0] === 'string' && okT(e[1])));
      const lines = new Map((Array.isArray(f.l) ? f.l : []).filter((e) => Array.isArray(e) && t.has(e[0]) && okT(e[1]) && typeof e[2] === 'string').map(([k, secs, ghost, at]) => [k, { secs, ghost, at: Number(at) || 0 }]));
      this.all.set(f.id, { name: okName(f.name), at: f.at, t, lines });
    }
  }
  save() {
    const out = (lines) => JSON.stringify({ f: [...this.all].map(([id, f]) => ({ id, name: f.name, at: f.at, t: [...f.t], l: lines ? [...f.lines].map(([k, l]) => [k, l.secs, l.ghost, l.at]) : [] })) });
    if (!this.store) return; try { this.store.setItem(KEPT.KEY, out(true)); } catch { try { this.store.setItem(KEPT.KEY, out(false)); } catch { /* full, or not allowed */ } }   // (no room for the lines: the times at least)
  }
  // for a board of times (src/crewbest.js): everybody but `me`
  who(me = null) { return [...this.all].filter(([id]) => id !== me).map(([id, f]) => [id, { name: f.name, t: new Map(f.t), kept: true }]); }
  // their times [[key, seconds]], as they ride with you
  hear(id, name, list) {
    if (!okId(id) || !list.length) return; let f = this.all.get(id); if (!f) this.all.set(id, f = { name: '', at: 0, t: new Map(), lines: new Map() }); f.name = okName(name); f.at = this.now();
    for (const [k, secs] of list) { const had = f.t.get(k); if (had != null && had <= secs) continue; f.t.delete(k); f.t.set(k, secs); }
    while (f.t.size > KEPT.TIMES) { const k = f.t.keys().next().value; f.t.delete(k); f.lines.delete(k); }
    while (this.all.size > KEPT.FRIENDS) { let old = null; for (const [i, g] of this.all) if (i !== id && (!old || g.at < old[1])) old = [i, g.at]; this.all.delete(old[0]); }
    this.save();
  }
  // the line of one of those times
  keep(id, key, secs, ghost) {
    const f = this.all.get(id); if (!f || !f.t.has(key) || !okT(secs) || typeof ghost !== 'string' || !ghost) return false;
    f.lines.set(key, { secs, ghost, at: this.now() });
    const oldest = (list) => list.reduce((a, b) => (b[1].at < a[1].at ? b : a));
    while (f.lines.size > KEPT.EACH) f.lines.delete(oldest([...f.lines].filter(([k]) => k !== key))[0]);
    for (;;) { const every = [...this.all].flatMap(([i, g]) => [...g.lines].map(([k, l]) => [[i, k], l])); if (every.length <= KEPT.LINES) break; const [i, k] = oldest(every.filter(([w]) => w[0] !== id || w[1] !== key))[0]; this.all.get(i).lines.delete(k); }
    this.save(); return true;
  }
  // { name, secs, ghost }: the time is the line's own, which may be an older one than their best
  line(id, key) { const f = this.all.get(id), l = f && f.lines.get(key); return l ? { name: f.name, secs: l.secs, ghost: l.ghost } : null; }
  // the first of these trails you have no line of theirs for, or an older one than their best; skip: what there is no use in asking for
  wants(id, keys, skip = new Set()) {
    const f = this.all.get(id); if (!f) return null; let left = KEPT.EACH;
    for (const k of keys) { const t = f.t.get(k); if (t == null) continue; if (left-- <= 0) return null; const l = f.lines.get(k); if ((!l || l.secs > t + 0.011) && !skip.has(`${id}|${k}|${t}`)) return k; }
    return null;
  }
}
// what you hear when a friend is back who has beaten times of yours since: news from CrewBests.hear, names: key -> trail
export function apartWords(name, news, names, secsWords) {
  const mine = news.filter((n) => n.beat > 0 && names.has(n.key)).sort((a, b) => b.beat - a.beat); if (!mine.length) return '';
  return `Since you last rode together, ${name} beat your time on ${names.get(mine[0].key)} by ${secsWords(mine[0].beat)}${mine.length > 1 ? `, and on ${mine.length - 1} more ${mine.length > 2 ? 'trails' : 'trail'}` : ''}`;
}
