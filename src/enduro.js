// An enduro, as mountain bikers race them: a few timed stages down different trails, and the lowest time over all of them wins.
// Alone against the game's riders (src/field.js: the same ones on every stage), or with friends: whoever calls it calls each stage as a
// group run (src/crew.js) that says which stage it is, what the others are and the times so far, so nothing more goes over the wire and
// a friend who was away for one knows how it stands. Pure module; src/stages.js runs one in the game.
export const ENDURO = {
  STAGES: 3, MOST: 5,
  LEN: [450, 4500], DROP: 25,   // m long and down: what makes a stage
  NEAR: 3000,        // m between the start of the first and the others'
  LIKE: { NEAR: 1, DIFF: 0.6, LEN: 0.7 },   // how much it counts, choosing stages: a km off, a grade harder or easier, twice or half as long
  LATE: 30,          // s on top of the slowest there for a stage you have no time on
  LEAD: 16000,       // ms from calling the next stage to its gate: the land there has to come in
  SEE: 9000, WAIT: 90000,   // ms the caller leaves everybody to look at the times; and at the most waits for who is still on the trail
};
const N = ENDURO;

// may this trail be a stage? (its drop, where it isn't known yet, doesn't count against it)
export const isStage = (r) => !!r && r.kind === 'mtb' && !!r.name && r.pts.length > 2 && r.len >= N.LEN[0] && r.len <= N.LEN[1] && !((r.fall ?? (r.statsOk ? r.drop : N.DROP)) < N.DROP);   // (how far down is not known before its land has come)

// The stages after the first: trails near it, of its kind of difficulty and length, the hardest going last. key(r) names a trail
export function pickStages(first, routes, key, n = N.STAGES) {
  const seen = new Set([key(first)]), a = first.pts[0], diff = (r) => (r.diff >= 0 ? r.diff : 1), all = [];
  for (const r of routes) {
    const k = key(r); if (seen.has(k) || !isStage(r)) continue; seen.add(k);
    const d = Math.hypot(r.pts[0].x - a.x, r.pts[0].z - a.z); if (d > N.NEAR) continue;
    all.push({ r, k, far: N.LIKE.NEAR * d / 1000 + N.LIKE.DIFF * Math.abs(diff(r) - diff(first)) + N.LIKE.LEN * Math.abs(Math.log2(r.len / Math.max(1, first.len))) });
  }
  all.sort((x, y) => x.far - y.far || (x.k < y.k ? -1 : 1));
  return [first, ...all.slice(0, n - 1).map((x) => x.r).sort((x, y) => diff(x) - diff(y) || x.len - y.len)];
}

const str = (v, n) => String(v ?? '').slice(0, n), time = (v) => { const t = Math.round(Number(v) * 1000) / 1000; return t > 0 && t < 3600 ? t : 0; };
// What a call says of the enduro it is part of { id, i, s: [[key, name]], t: [[id, name, time per stage or 0]] }, or null
export function cleanEnduro(m) {
  if (!m || typeof m !== 'object' || !Array.isArray(m.s) || m.s.length < 2 || m.s.length > N.MOST || !m.s.every((s) => Array.isArray(s) && typeof s[0] === 'string' && s[0])) return null;
  const i = Number(m.i), id = str(m.id, 16); if (!id || !Number.isInteger(i) || i < 0 || i >= m.s.length) return null;
  const t = (Array.isArray(m.t) ? m.t : []).slice(0, 24).filter((r) => Array.isArray(r) && r[0]).map((r) => [str(r[0], 48), str(r[1], 24), ...m.s.map((_, k) => (k < i ? time(r[k + 2]) : 0))]);
  return { id, i, s: m.s.map((s) => [str(s[0], 120), str(s[1] || 'Trail', 60)]), t };
}

export class Enduro {
  // stages: [[key, name]]
  constructor({ id, stages, i = 0 }) { this.id = id; this.stages = stages; this.i = i; this.riders = new Map(); }
  get last() { return this.i === this.stages.length - 1; }
  // a time on a stage: the first one counts
  put(i, id, name, t, more = {}) {
    if (!(i >= 0 && i < this.stages.length)) return false; let r = this.riders.get(id); if (!r) this.riders.set(id, r = { id, name, times: this.stages.map(() => 0) }); Object.assign(r, more); if (name) r.name = name;
    if (r.times[i] || !time(t)) return false; r.times[i] = time(t); return true;
  }
  has(i, id) { const r = this.riders.get(id); return !!r && r.times[i] > 0; }
  // what goes with the call of stage i; the game's riders are not in it: every game works them out alike
  wire() { return { id: this.id, i: this.i, s: this.stages, t: [...this.riders.values()].filter((r) => !r.bot && r.times.slice(0, this.i).some((t) => t)).map((r) => [r.id, r.name, ...r.times]) }; }
  // the caller's word on the stages before this one
  hear(w, me) { this.i = Math.max(this.i, w.i); for (const [id, name, ...t] of w.t) t.forEach((v, k) => { if (v) this.put(k, id, id === me ? null : name, v); }); }
  // How it stands after the first n stages: rows by total time { id, name, times, total, late: stages without a time, gap: s behind the first, place, up: places won on the last stage }
  table(n = this.i + 1) {
    const rows = this.sums(n), was = n > 1 ? new Map(this.sums(n - 1).map((r) => [r.id, r.place])) : null;
    return rows.map((r) => ({ ...r, up: was ? was.get(r.id) - r.place : 0 }));
  }
  sums(n) {
    const R = [...this.riders.values()].filter((r) => r.times.slice(0, n).some((t) => t)), slow = this.stages.map((_, k) => Math.max(0, ...R.map((r) => r.times[k])) + N.LATE);
    const rows = R.map((r) => ({ ...r, late: r.times.slice(0, n).filter((t) => !t).length, total: Math.round(r.times.slice(0, n).reduce((s, t, k) => s + (t || slow[k]), 0) * 1000) / 1000 }));
    rows.sort((a, b) => a.total - b.total || a.late - b.late || (a.id < b.id ? -1 : 1)); return rows.map((r, k) => ({ ...r, place: k + 1, gap: Math.round((r.total - rows[0].total) * 1000) / 1000 }));
  }
}
