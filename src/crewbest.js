// Who in the crew is fastest on each trail. Everybody brings their own best times of the mountain along; a private crew's game puts
// them side by side, says so when somebody takes a trail from somebody else, and lets you ride against that rider's own line. The times
// travel as one short list, a line only to the rider who asks for it. Pure: no DOM, no net (src/crew.js, src/together.js).
export const BEST = {
  MOST: 40,                    // times to a list
  KEY: 100,                    // letters of a trail's key: 'cell|kind:name'
  SECS: [3, 7200],
  ASK_MS: 1500, WAIT_MS: 7000, // between two lines sent to one rider; how long you wait for one
  SHOWN: 6,                    // trails in the Riders panel
  RIDERS: 24,
};
const okKey = (k) => typeof k === 'string' && k.length > 2 && k.length <= BEST.KEY && !/[\u0000-\u001f]/.test(k);
const okSecs = (t) => Number.isFinite(t) && t >= BEST.SECS[0] && t <= BEST.SECS[1];
// [[key, seconds]] -> as it goes over the wire: hundredths, whole
export const packBests = (list) => list.filter(([k, t]) => okKey(k) && okSecs(t)).slice(0, BEST.MOST).map(([k, t]) => [k, Math.round(t * 100)]);
export const cleanBests = (b) => (Array.isArray(b) ? b.slice(0, BEST.MOST).filter((e) => Array.isArray(e) && okKey(e[0]) && Number.isInteger(e[1]) && okSecs(e[1] / 100)).map(([k, t]) => [k, t / 100]) : []);
export const cleanKey = (k) => (okKey(k) ? k : null);
export const cleanSecs = (t) => (okSecs(t) ? t : null);

export class CrewBests {
  // friends: those of other days (src/friends.js), whose times stand here too; me: your own id
  constructor(friends = null, me = null) { this.friends = friends; this.me = me; this.mine = new Map(); this.who = new Map(); this.clear(); }        // key -> seconds; rider id -> { name, t: Map(key -> seconds), kept: from another day }
  clear() { const had = [...this.who.values()].some((w) => !w.kept); this.who = new Map(this.friends ? this.friends.who(this.me) : []); return had; }
  mineAre(list) { this.mine = new Map(packBests(list).map(([k, t]) => [k, t / 100])); }
  // the fastest on a trail: { id: null for you, name, secs, next: the next best's time or null }, or null when nobody has one. A dead heat is
  // whose it was: yours for you, theirs for them, as neither beat the other
  top(key) {
    let a = this.mine.has(key) ? { id: null, name: 'You', secs: this.mine.get(key) } : null, next = null;
    for (const [id, w] of this.who) { const t = w.t.get(key); if (t == null) continue; if (!a || t < a.secs) { next = a ? a.secs : null; a = { id, name: w.name, secs: t }; } else if (next == null || t < next) next = t; }
    return a && { ...a, next };
  }
  // somebody's times (cleaned). -> the trails they are fastest on since, each { key, secs, beat: the seconds they were faster than you by, when it was yours }
  hear(id, name, list) {
    let w = this.who.get(id); if (!w) { if ([...this.who.values()].filter((x) => !x.kept).length >= BEST.RIDERS) return []; this.who.set(id, w = { name, t: new Map() }); } w.name = name; w.kept = false; if (this.friends && id !== this.me) this.friends.hear(id, name, list); const news = [];
    for (const [key, secs] of list) {
      const had = w.t.get(key); if (had != null && had <= secs) continue; const was = this.top(key); if (had == null && w.t.size >= BEST.MOST * 4) continue; w.t.set(key, secs);
      if (was && was.id !== id && secs < was.secs) news.push({ key, secs, beat: was.id === null ? was.secs - secs : 0 }); else if (!was) news.push({ key, secs, beat: 0 });
    }
    return news;
  }
  // the board: only trails known here (names: key -> name) that a friend has ridden. First those where a friend is just ahead of you, then those you
  // have not ridden, then your own. gap: seconds to the leader (theirs), or to who is next (yours)
  rows(names) {
    const out = [], seen = new Set(); for (const w of this.who.values()) for (const key of w.t.keys()) {
      if (seen.has(key) || !names.has(key)) continue; seen.add(key); const a = this.top(key), my = this.mine.get(key);
      out.push({ key, trail: names.get(key), id: a.id, name: a.name, secs: a.secs, gap: a.id === null ? a.next - a.secs : my == null ? null : my - a.secs });
    }
    const rank = (r) => (r.id === null ? 2 : r.gap == null ? 1 : 0); return out.sort((a, b) => rank(a) - rank(b) || (a.gap ?? 0) - (b.gap ?? 0) || (a.trail < b.trail ? -1 : 1));
  }
}
export const secsWords = (s) => `${Math.max(0.01, s).toFixed(s < 1 ? 2 : 1)} s`;
// a line for the news that somebody is fastest on a trail now
export const newsWords = (name, trail, n, fmt) => (n.beat > 0 ? `${name} beat your time on ${trail} by ${secsWords(n.beat)}` : `${name} is the crew's fastest on ${trail}: ${fmt(n.secs)}`);
// under a finished run: how it stands against your friends. top: CrewBests.top of the trail with this run in it; secs: this run
export function runWords(top, secs) {
  if (!top) return ''; if (top.id === null) return top.next == null ? '' : secs > top.secs + 0.005 ? 'Your best is still the fastest among your friends' : `Fastest among your friends by ${secsWords(top.next - top.secs)}`;
  return `${top.name} is ${secsWords(secs - top.secs)} faster`;
}
