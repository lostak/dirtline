// Trail notes: a small wooden sign you leave beside the trail for the friends who come after you, with one of a few set phrases ("Big one
// ahead", "Best view"). You don't have to ride at the same time: your crew hears of your notes when you meet, each game keeps them, and
// they stand there on the days you ride alone. A friend can say thanks for one, and you see how many did. No free text, so there is nothing to
// moderate; nothing leaves the crew. This file is the rules, pure but for the store (tests/notes.accuracy.test.js); src/notes-look.js draws them.
export const NOTE = {
  KEY: 'dirtline:notes',
  // sort: what colour the sign's edge has: 0 heads up, 1 go for it, 2 nice here
  SAYS: [['Big one ahead', 0], ['Slow down here', 0], ['Watch the drop', 0], ['Tight corner', 0], ['Rough ground', 0], ['Crashed here', 0], ['Send it', 1], ['Pump this', 1], ['Stay low', 1], ['Best view', 2], ['My favorite', 2], ['Nailed it', 2]],
  EACH: 12, ALL: 150, FRIENDS: 12,     // on one mountain of one rider's; altogether; of how many riders
  APART: 9,                            // m between two: one nearer than this to one of your own takes its place
  DAYS: 120,                           // so long one stands
  MAX: 9000,                           // m from the middle of the park: further is no note of this mountain
  SEEN: 150, N: 14,                    // m, and how many are drawn
  READ: 16, NEAR: 4.5,                 // m: the writer's name is shown, and you can answer
  EVERY: 2500,                         // ms between two lists of one rider's that are heard
  AHEAD: [6, 8, 4, 10], SIDE: [0.9, 1.5, 2.2],   // m: up the trail from you, and off its edge
};
const DAY = 86400000, far = (a, b) => { const k = Math.cos((a.lat * Math.PI) / 180); return Math.hypot((a.lat - b.lat) * 111195, (a.lon - b.lon) * 111195 * k); };
const okId = (id) => typeof id === 'string' && id.length > 0 && id.length <= 64, okName = (v) => (typeof v === 'string' ? v.slice(0, 24) : '') || 'A friend';
// one off the wire or out of the store: [lat, lon, phrase, heading in hundredths of a radian, the day it was left] -> a note or null
export function cleanNote(a, today) {
  if (!Array.isArray(a)) return null; const [lat, lon, k, y, d] = a;
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180 && Number.isInteger(k) && NOTE.SAYS[k] && Number.isFinite(y) && Math.abs(y) <= 700 && Number.isInteger(d) && d <= today + 1 && today - d <= NOTE.DAYS ? { lat, lon, k, y: y / 100, d } : null;
}
export const packNote = (q) => [+q.lat.toFixed(6), +q.lon.toFixed(6), q.k, Math.round(Math.atan2(Math.sin(q.y), Math.cos(q.y)) * 100), q.d];
// what names one for everybody: whose it is and where it stands (about a metre)
export const noteKey = (id, q) => `${id}|${q.lat.toFixed(5)}|${q.lon.toFixed(5)}`;
export const cleanNotes = (l, today) => (Array.isArray(l) ? l.slice(0, NOTE.EACH).map((a) => cleanNote(a, today)).filter(Boolean) : []);
export const cleanThanks = (l) => (Array.isArray(l) ? l.filter((k) => typeof k === 'string' && k.length < 100).slice(0, 40) : []);

// Where the sign goes for a rider at { x, z, yaw }: beside the trail a little way on, so it is read before the place it is about, on the
// side with room. edge(x, z) -> { off: m to the trail's edge (below 0: on it), nx, nz: the way off the trail } or null far from any; room(x, z). -> { x, z, y } or null
export function notePlace(me, edge, room) {
  const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
  for (const d of NOTE.AHEAD) for (const s of NOTE.SIDE) for (const side of [1, -1]) {
    // (out from the way you look until it is clear of the trail)
    for (let w = 0.6; w < 3.6; w += 0.35) { const x = me.x + fx * d - fz * w * side, z = me.z + fz * d + fx * w * side, e = edge(x, z); if (e !== null && e < s) continue; if (room(x, z)) return { x, z, y: me.yaw }; break; }
  }
  return null;
}

export class Notes {
  // store: localStorage; now(): ms
  constructor({ store = null, now = () => Date.now() } = {}) {
    this.store = store; this.now = now; this.who = new Map();   // id ('me': you) -> { name, at, l: [note] }
    this.liked = new Set(); this.likes = new Map();   // the keys you said thanks for; your own notes' key -> the ids of who did
    let o = null; try { o = JSON.parse(store && store.getItem(NOTE.KEY)); } catch { /* none, or not allowed */ }
    if (o && Array.isArray(o.w)) for (const w of o.w) if (w && okId(w.id)) { const l = (Array.isArray(w.l) ? w.l : []).map((a) => cleanNote(a, this.today())).filter(Boolean); if (l.length) this.who.set(w.id, { name: okName(w.name), at: Number(w.at) || 0, l }); }
    if (o) { this.liked = new Set(cleanThanks(o.y)); for (const e of Array.isArray(o.t) ? o.t : []) if (Array.isArray(e) && typeof e[0] === 'string' && Array.isArray(e[1])) this.likes.set(e[0], new Set(e[1].filter(okId))); }
  }
  today() { return Math.floor(this.now() / DAY); }
  save() { if (this.store) try { this.store.setItem(NOTE.KEY, JSON.stringify({ w: [...this.who].map(([id, w]) => ({ id, name: w.name, at: w.at, l: w.l.map(packNote) })), y: [...this.liked].slice(-200), t: [...this.likes].map(([k, s]) => [k, [...s]]) })); } catch { /* full, or not allowed: they stand for today */ } }
  // You leave one, at { lat, lon, y }. -> it
  leave(k, at) {
    const w = this.mine(), q = { lat: +at.lat.toFixed(6), lon: +at.lon.toFixed(6), k, y: at.y, d: this.today() }; w.l = w.l.filter((o) => { const near = far(o, q) < NOTE.APART; if (near) this.likes.delete(noteKey('', o)); return !near; }); w.l.push(q);
    const here = w.l.filter((o) => far(o, q) < NOTE.MAX); if (here.length > NOTE.EACH) w.l.splice(w.l.indexOf(here[0]), 1); w.at = this.now(); this.trim(); this.save(); return q;
  }
  mine() { let w = this.who.get('me'); if (!w) this.who.set('me', w = { name: 'You', at: this.now(), l: [] }); return w; }
  take(q) { const w = this.mine(), i = w.l.findIndex((o) => far(o, q) < 1); if (i < 0) return false; this.likes.delete(noteKey('', w.l[i])); w.l.splice(i, 1); this.save(); return true; }
  // yours on the mountain round { lat, lon }, as they go over the wire
  tell(c) { return this.mine().l.filter((q) => far(q, c) < NOTE.MAX).slice(-NOTE.EACH).map(packNote); }
  // what a friend tells of this mountain takes the place of what was known of it. -> the ones that are new
  hear(id, name, list, c) {
    if (!okId(id) || id === 'me') return []; let w = this.who.get(id); const had = w ? w.l : [], old = new Set(had.map((q) => noteKey(id, q) + q.k)), l = list.filter((q) => far(q, c) < NOTE.MAX); if (!w && !l.length) return [];
    if (!w) this.who.set(id, w = { name: '', at: 0, l: [] }); w.name = okName(name); w.at = this.now(); w.l = [...had.filter((q) => far(q, c) >= NOTE.MAX), ...l]; if (!w.l.length) this.who.delete(id); this.trim(id); this.save(); return l.filter((q) => !old.has(noteKey(id, q) + q.k));
  }
  trim(keep = 'me') {
    const others = () => [...this.who].filter(([id]) => id !== 'me' && id !== keep).sort((a, b) => a[1].at - b[1].at), count = () => [...this.who.values()].reduce((s, w) => s + w.l.length, 0);
    while (this.who.size > NOTE.FRIENDS + 1 && others().length) this.who.delete(others()[0][0]); while (count() > NOTE.ALL && others().length) this.who.delete(others()[0][0]);
  }
  // thanks: yours for theirs, for the keys over the wire (`me`: your id there) ... and theirs for yours -> how many are new
  like(id, q) { const k = noteKey(id, q); if (this.liked.has(k)) return false; this.liked.add(k); this.save(); return true; }
  thanksFor(id) { return [...this.liked].filter((k) => k.startsWith(`${id}|`)).map((k) => k.slice(id.length + 1)).slice(-40); }
  thanked(from, keys) { let news = 0; const own = new Set(this.mine().l.map((q) => noteKey('', q).slice(1))); for (const k of keys) { if (!own.has(k)) continue; const s = this.likes.get(`|${k}`) || new Set(); if (s.has(from)) continue; s.add(from); this.likes.set(`|${k}`, s); news++; } if (news) this.save(); return news; }
  count(q) { const s = this.likes.get(noteKey('', q)); return s ? s.size : 0; }
  // the nearest to (x, z) that are drawn: [{ x, z, y, k, d, id, name, own, key, q }]. place(q) -> { x, z } in this ride's metres
  round(x, z, place) {
    const out = [], today = this.today(); for (const [id, w] of this.who) for (const q of w.l) { if (today - q.d > NOTE.DAYS) continue; const p = place(q), d = Math.hypot(p.x - x, p.z - z); if (d < NOTE.SEEN) out.push({ x: p.x, z: p.z, y: q.y, k: q.k, d, id, name: w.name, own: id === 'me', key: noteKey(id, q), q }); }
    return out.sort((a, b) => a.d - b.d).slice(0, NOTE.N);
  }
  // every one on this mountain, for its map
  all(c) { const out = []; for (const [id, w] of this.who) for (const q of w.l) if (far(q, c) < NOTE.MAX) out.push({ ...q, id, name: w.name, own: id === 'me' }); return out; }
}
