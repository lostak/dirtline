// The day's card: who flew longest, rode furthest and crashed most, once friends have ridden together for a while, and the lines
// all of them took. Every rider's own game counts for them and tells the others the sums, so that everybody's card says the same.
// Only counted while somebody rides with you. Pure (tests/crewday.accuracy.test.js); src/daycard.js draws it.
export const DAY = {
  APART: 20, KEEP: 400,          // m between two points of a line at first; so many of them, then every other one goes
  ALONG: 60,                     // s somebody has to have ridden with you to be on the card
  MEET: 200,                     // ms between two looks at who is riding with you
  TELL: 15000, EVERY: 1000,      // ms: your sums go out this often while they change; one rider's are heard this often
  SAVE: 20000, FRESH: 3 * 3600e3, HOME: 15000,   // ms between two savings; this long after the last friend a new day begins; m from where it was
  RIDERS: 24, SHOWN: 8,          // remembered; on the card
  STEP: 1,                       // m down that count as down: not every roller
  KEY: 'dirtline:day',
};
// what is counted, as whole numbers, in the order it goes over the wire, and the most each can be:
// m ridden, m down, top speed (dm/s), longest flight (dm), longest manual (cs), trick points, crashes, gaps cleared, s ridden together
export const SUMS = [['dist', 2e6], ['down', 2e5], ['top', 400], ['fly', 600], ['man', 12000], ['pts', 1e7], ['falls', 5000], ['gaps', 5000], ['secs', 86400]];
export const NONE = () => Object.fromEntries(SUMS.map(([k]) => [k, 0]));
const UNIT = { top: 10, fly: 10, man: 100 };
export const packSums = (s) => SUMS.map(([k, most]) => Math.max(0, Math.min(most, Math.round((s[k] || 0) * (UNIT[k] || 1)))));
// off the wire: { dist, .. } as whole numbers, or null
export function cleanSums(d) {
  if (!Array.isArray(d) || d.length < SUMS.length || !SUMS.every(([, most], i) => Number.isInteger(d[i]) && d[i] >= 0 && d[i] <= most)) return null;
  return Object.fromEntries(SUMS.map(([k], i) => [k, d[i]]));
}
const M = 111320, metres = (a, b) => Math.hypot((b.lon - a.lon) * M * Math.cos(a.lat * Math.PI / 180), (b.lat - a.lat) * M);

// One rider's line: [lat, lon, k], k: 0 ridden, 1 up on a lift, 2 a new piece begins (set down somewhere else)
export class Line {
  constructor(pts = [], gap = DAY.APART) { this.p = pts; this.gap = gap; this.hops = null; }
  put(s, hops) {
    const L = this.p[this.p.length - 1], anew = !L || (this.hops != null && hops !== this.hops); this.hops = hops;
    if (!anew && metres({ lat: L[0], lon: L[1] }, s) < this.gap) return false;
    this.p.push([+s.lat.toFixed(5), +s.lon.toFixed(5), anew ? 2 : s.lift ? 1 : 0]);
    if (this.p.length > DAY.KEEP) { this.gap *= 2; this.p = this.p.filter((q, i) => q[2] === 2 || i % 2 === 0 || i === this.p.length - 1); if (this.p.length > DAY.KEEP) this.p.splice(0, this.p.length - DAY.KEEP); }
    return true;
  }
  // [{ lift, pts: [[lat, lon], ..] }]: whole pieces, a ride up starting where the ride down ended. A piece of one point is kept: somebody was there
  pieces() {
    const out = []; let cur = null, was = null;
    for (const [lat, lon, k] of this.p) {
      if (!cur || k === 2 || cur.lift !== (k === 1)) { const from = cur && k !== 2 ? was : null; out.push((cur = { lift: k === 1, pts: from ? [from] : [] })); }
      cur.pts.push((was = [lat, lon]));
    }
    return out;
  }
}

export class CrewDay {
  // store: localStorage or null; now: the clock on the wall
  constructor({ store = null, now = () => Date.now() } = {}) { this.store = store; this.now = now; this.v = 0; this.clear(); }
  clear() { this.me = NONE(); this.line = new Line(); this.riders = new Map(); this.company = false; this.last = null; this.seen = 0; this.told = ''; this.toldAt = this.savedAt = -1e9; this.fly = null; this.due = false; }
  // every frame: you. s: { lat, lon, y, speed, air, crashed, lift }; hops counts how often you were set down somewhere else
  step(clock, s, hops) {
    const L = this.last, dt = L ? (clock - L.clock) / 1000 : 0, same = L && L.hops === hops && dt < 1, me = this.me;
    if (!same) { this.low = s.y; this.fly = null; }
    else if (this.company) {
      if (!s.lift) {
        if (!s.crashed) { if (s.speed > 0.3 && s.speed < 40) { me.dist += s.speed * dt; me.top = Math.max(me.top, s.speed); } if (s.crashed !== L.crashed) this.fly = null; }
        else if (!L.crashed) { me.falls++; this.fly = null; }
        if (s.y < this.low - DAY.STEP) { me.down += this.low - s.y; this.low = s.y; } else if (s.y > this.low) this.low = s.y;
        if (s.air && !L.air && !s.crashed) this.fly = { lat: L.lat, lon: L.lon };
        else if (!s.air && this.fly) { if (!s.crashed) me.fly = Math.max(me.fly, metres(this.fly, s)); this.fly = null; }
      } else { this.low = s.y; this.fly = null; }
      this.line.put(s, hops);
    } else this.low = s.y;
    this.last = { lat: s.lat, lon: s.lon, air: s.air, crashed: s.crashed, clock, hops };
  }
  // a few times a second: who rides with you. along: [{ id, name, jersey, s, hops }]
  meet(clock, along) {
    const was = this.meetAt, dt = was == null ? 0 : Math.min(1, (clock - was) / 1000), t = this.now(); this.meetAt = clock; this.company = along.length > 0;
    if (!this.company) return;
    if (this.seen && t - this.seen > DAY.FRESH) { this.clear(); this.company = true; }
    this.seen = t; this.me.secs += dt;
    for (const a of along) { const r = this.rider(a); r.along += dt; if (a.s) r.line.put(a.s, a.hops); }
  }
  rider({ id, name, jersey }) {
    let r = this.riders.get(id);
    if (!r) {
      this.riders.set(id, (r = { id, along: 0, sums: null, line: new Line(), heard: -1e9 }));
      if (this.riders.size > DAY.RIDERS) { let least = null; for (const q of this.riders.values()) if (q !== r && (!least || q.along < least.along)) least = q; this.riders.delete(least.id); }
    }
    if (name) r.name = name; if (jersey) r.jersey = jersey; return r;
  }
  // you landed something that is worth points (src/tricks.js)
  trick(ev, points) { const me = this.me; me.pts += points; if (ev.gap) me.gaps++; if (ev.type === 'manual') me.man = Math.max(me.man, ev.time || 0); }
  // somebody's own sums: they only ever grow, so what comes late or twice changes nothing
  hear(clock, who, m) {
    const d = cleanSums(m && m.d); if (!d) return false; const r = this.rider(who); if (clock - r.heard < DAY.EVERY) return false;
    r.heard = clock; r.sums ||= NONE(); for (const [k] of SUMS) r.sums[k] = Math.max(r.sums[k], d[k]); return true;
  }
  // your sums for the others, or null when there is nothing new to tell. soon: now, not when it is time again
  tell(clock, soon = false) {
    if (this.toldAt < 0 && !soon) this.toldAt = clock;   // (just met: nothing done yet)
    // (told twice within a second the others hear only the first: then once more when they listen again, or the last thing you did is never known)
    const again = this.due && clock - this.toldAt > DAY.EVERY * 1.2;
    if (!this.company || (!soon && !again && clock - this.toldAt < DAY.TELL)) return null; const d = packSums(this.me), k = d.slice(0, -1).join(); if (k === this.told && !soon && !again) return null;
    this.due = soon && clock - this.toldAt < DAY.EVERY * 1.2; this.told = k; this.toldAt = clock; return d;
  }
  // everyone on the card: [{ id, name, jersey, sums or null, line, you }], the same order for everybody
  rows(me) {
    const others = [...this.riders.values()].filter((r) => r.along >= DAY.ALONG && r.name).sort((a, b) => b.along - a.along || (a.id < b.id ? -1 : 1)).slice(0, DAY.SHOWN - 1);
    const all = [{ id: me.id, name: me.name || 'Rider', jersey: me.jersey, sums: cleanSums(packSums(this.me)), line: this.line, you: true }, ...others.map((r) => ({ id: r.id, name: r.name, jersey: r.jersey, sums: r.sums, line: r.line, you: false }))], won = awards(all);
    return all.map((r) => ({ ...r, won: won.get(r.id) })).sort((a, b) => b.won.got.length - a.won.got.length || (b.sums ? b.sums.dist : -1) - (a.sums ? a.sums.dist : -1) || (a.id < b.id ? -1 : 1));
  }
  get ready() { for (const r of this.riders.values()) if (r.along >= DAY.ALONG && r.name) return true; return false; }
  // a phone throws a page away when it likes: the day goes on where it was
  save(clock, key, id, at, soon = false) {
    if (!this.store || !this.ready || (!soon && clock - this.savedAt < DAY.SAVE)) return; this.savedAt = clock; const line = (l) => ({ g: l.gap, p: l.p });
    const o = { v: 1, key, id, at, seen: this.seen, me: this.me, line: line(this.line), riders: [...this.riders.values()].map((r) => ({ id: r.id, name: r.name, jersey: r.jersey, along: Math.round(r.along), sums: r.sums, line: line(r.line) })) };
    try { this.store.setItem(DAY.KEY, JSON.stringify(o)); } catch { /* full, or not allowed */ }
  }
  // key: the crew, or '' among everybody; at: where you are. A crew's day goes on wherever it rides
  load(key, id, at) {
    let o = null; try { o = JSON.parse((this.store && this.store.getItem(DAY.KEY)) || 'null'); } catch { /* not ours */ }
    if (!o || o.v !== 1 || o.key !== key || o.id !== id || !(this.now() - o.seen < DAY.FRESH) || !(this.now() >= o.seen) || !Array.isArray(o.riders) || (!key && !(metres(o.at, at) < DAY.HOME))) return false;
    const line = (l) => { const n = new Line(l.p.filter((q) => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite)), Math.max(DAY.APART, l.g || 0)); n.hops = -1; return n; };   // (-1: whatever comes next begins anew)
    try {
      const riders = o.riders.map((r) => [r.id, { id: r.id, name: r.name, jersey: r.jersey, along: r.along, sums: r.sums && cleanSums(SUMS.map(([k]) => r.sums[k])), line: line(r.line), heard: -1e9 }]), mine = line(o.line);
      for (const [k] of SUMS) this.me[k] = Math.max(0, Number(o.me[k]) || 0); this.line = mine; this.riders = new Map(riders); this.seen = o.seen; return true;
    } catch { this.clear(); return false; }
  }
}

// What there is to win, first what counts most. least: less wins nothing. second: how whoever came next to it is told
export const AWARDS = [
  { k: 'fly', least: 40, name: 'Longest flight', second: 'Second longest flight' },
  { k: 'top', least: 50, name: 'Fastest', second: 'Second fastest' },
  { k: 'pts', least: 100, name: 'Most style', second: 'Second most style' },
  { k: 'down', least: 50, name: 'Most downhill', second: 'Second most downhill' },
  { k: 'gaps', least: 1, name: 'Most gaps cleared', second: 'Second most gaps' },
  { k: 'man', least: 150, name: 'Longest manual', second: 'Second longest manual' },
  { k: 'dist', least: 500, name: 'Furthest ridden', second: 'Second furthest' },
  { k: 'falls', least: 2, name: 'Most crashes', second: '' },
];
export const UPRIGHT = { k: 'up', name: 'Never crashed', FROM: 1000 };   // m ridden without a crash, while somebody else had one
// For everyone: { got: [{ k, name, v }], what they won, .. and when that is nothing, extra: { k, name, v } or null }. Level: nobody's
export function awards(rows) {
  const out = new Map(rows.map((r) => [r.id, { got: [], extra: null }])), with_ = rows.filter((r) => r.sums), fell = with_.some((r) => r.sums.falls > 0), next = new Map();
  if (with_.length < 2) return out;
  for (const a of AWARDS) {
    const by = with_.map((r) => [r.id, r.sums[a.k]]).sort((p, q) => q[1] - p[1]), [one, two, three] = by; if (one[1] < a.least || one[1] === two[1]) continue;
    out.get(one[0]).got.push({ k: a.k, name: a.name, v: one[1] });
    if (a.second && with_.length > 2 && two[1] >= a.least && !(three && three[1] === two[1])) { const q = two[1] / one[1], had = next.get(two[0]); if (!had || q > had.q) next.set(two[0], { q, k: a.k, name: a.second, v: two[1] }); }
  }
  for (const r of with_) {
    const o = out.get(r.id); if (o.got.length) continue;
    if (fell && !r.sums.falls && r.sums.dist >= UPRIGHT.FROM) o.extra = { k: UPRIGHT.k, name: UPRIGHT.name, v: 0 }; else if (next.has(r.id)) { const { k, name, v } = next.get(r.id); o.extra = { k, name, v }; }
  }
  return out;
}
// a sum in words. f: { len(m), alt(m), speed(m/s), near(m, one place) } in the reader's own units
export function sumWords(k, v, f) {
  return k === 'fly' ? f.near(v / 10) : k === 'top' ? f.speed(v / 10) : k === 'man' ? `${(v / 100).toFixed(1)} s` : k === 'pts' ? v.toLocaleString('en-US') : k === 'dist' ? f.len(v) : k === 'down' ? f.alt(v) : k === 'up' ? '' : String(v);
}
export function timeWords(s) { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; }
// the line under the place's name
export function dayLine(rows, f) {
  const n = rows.length, secs = Math.max(...rows.map((r) => (r.sums ? r.sums.secs : 0))), dist = rows.reduce((a, r) => a + (r.sums ? r.sums.dist : 0), 0);
  return [`${n} riders`, timeWords(secs), dist >= 100 ? `${f.len(dist)} between them` : ''].filter(Boolean).join(' · ');
}
