// Split times of a timed run: places down the trail where the clock is read, as in a downhill race, what it says against your best run, the rider
// you chase or the others in the race, and afterwards which part of the trail won or lost the time. The places go by the trail's length alone, so
// they are the same for everybody. Pure logic; src/signs.js puts up the flags, src/main.js shows it.
import { pointAt } from './trails.js';

export const SPLIT = {
  STEPS: [260, 800, 1900],     // m of trail from which there is one split, two, three
  END: 15,                     // m before a trail's end the finish is taken (src/runs.js Run.tick)
  LAG: 0.1,                    // s: when the first entry of a recorded line was made
  WIDE: 25,                    // m to the side of a place that still counts as coming by there
  SHOW: 3.6,                   // s it stays under the clock
  MOST: 900,                   // s: more than that is no comparison
};
export const splitPlaces = (len) => { const n = SPLIT.STEPS.filter((s) => len >= s).length; return Array.from({ length: n }, (_, i) => (len - SPLIT.END) * (i + 1) / (n + 1)); };

// When a recorded line came by each place: g is [x, y, z, yaw] * n, one every `every` s (src/runs.js Run.ghost). null where it never did
// (its first entry was made LAG s after the gate)
export function lineSplits(route, places, g, every = 0.1) {
  const n = g ? Math.floor(g.length / 4) : 0; let i = 1;
  return places.map((s) => {
    const p = pointAt(route.pts, s), over = (k) => (g[k * 4] - p.x) * p.dx + (g[k * 4 + 2] - p.z) * p.dz;
    for (let k = i; k < n; k++) {
      const b = over(k); if (b < 0) continue; const a = over(k - 1); if (a >= 0 || Math.hypot(g[k * 4] - p.x, g[k * 4 + 2] - p.z) > SPLIT.WIDE) continue;
      i = k; return SPLIT.LAG + (k - 1 + a / (a - b)) * every;
    }
    return null;
  });
}

// What the clock read at each place of the run you ride. tick(at, t) after every step: at: m along (never less than before), t: the run's clock
export class Splits {
  constructor(route) { this.places = splitPlaces(route.len); this.times = []; this.was = null; }
  // -> { i, t } as you come by one, else null
  tick(at, t) {
    const w = this.was; this.was = [at, t]; const i = this.times.length; if (i >= this.places.length || at < this.places[i]) return null;
    const s = this.places[i], time = w && at > w[0] ? w[1] + (t - w[1]) * Math.max(0, Math.min(1, (s - w[0]) / (at - w[0]))) : t; this.times.push(time); return { i, t: time };
  }
}

// how far one is ahead (less than 0) or behind, as it is said
export const sayGap = (d) => `${d < 0 ? '−' : '+'}${Math.abs(d) < 9.995 ? Math.abs(d).toFixed(2) : Math.abs(d).toFixed(1)}`;
const fair = (d) => d != null && Number.isFinite(d) && Math.abs(d) < SPLIT.MOST;

// At split i in t s. ref: { name, times } whom you are timed against, or null; others: [s or null]: when the others in the race came by, null: not yet
// -> { label, gap: text or '', good, of }
export function splitWords(i, t, ref, others = null) {
  const label = `Split ${i + 1}`;
  if (others) {
    const by = others.filter((o) => o != null && o > 0), first = by.length ? Math.min(...by) : null, place = 1 + by.filter((o) => o < t).length; if (!others.length) return { label, gap: '', good: true, of: '', place: 0 };
    return { label, gap: first == null ? '' : sayGap(t - first), good: place === 1, of: first == null ? 'first here' : place === 1 ? 'on the next' : 'on the first', place };
  }
  const d = ref ? t - ref.times[i] : null; return ref && ref.times[i] != null && fair(d) ? { label, gap: sayGap(d), good: d <= 0, of: `on ${ref.name}`, place: 0 } : { label, gap: '', good: true, of: '', place: 0 };
}

// The parts between the splits: how long each took and how much of that against the other. times and other.times with the finish as their last
// -> [{ t, d }] (d null: nothing to hold it against), or [] if a split is missing
export function sections(times, other = null) {
  if (times.length < 2 || times.some((t) => !(t > 0))) return []; const o = other && other.length === times.length && other.every((t) => t > 0) ? other : null;
  return times.map((t, i) => { const a = t - (i ? times[i - 1] : 0), b = o ? o[i] - (i ? o[i - 1] : 0) : null, d = b == null ? null : a - b; return { t: a, d: fair(d) ? d : null }; });
}
// what to make of it, in one line: where most of the time went, or where you won it
export function verdict(S, name) {
  const D = S.map((s) => s.d); if (!S.length || D.some((d) => d == null)) return ''; const sum = D.reduce((a, b) => a + b, 0), worst = D.indexOf(Math.max(...D)), best = D.indexOf(Math.min(...D)), part = (i) => (i === 0 ? 'the first part' : i === D.length - 1 ? 'the last part' : `part ${i + 1}`);
  if (D.every((d) => d < 0)) return `Faster than ${name} in every part.`; if (sum <= 0) return `You won it in ${part(best)}.`;
  return D[worst] > 0.05 ? `Most of it went in ${part(worst)}.` : '';
}
export function sectionsHtml(S, name, esc = (s) => s) {
  if (!S.length) return ''; const most = Math.max(0.3, ...S.map((s) => Math.abs(s.d ?? 0))), say = verdict(S, esc(name));
  return `<div class="parts" style="--n:${S.length}">${S.map((s, i) => `<div class="${s.d == null ? '' : s.d <= 0 ? 'up' : 'down'}"><small>Part ${i + 1}</small><b>${s.t.toFixed(1)} s</b>${s.d == null ? '' : `<i style="--k:${(Math.abs(s.d) / most).toFixed(3)}"></i><em>${sayGap(s.d)}</em>`}</div>`).join('')}</div>${S[0].d == null ? '' : `<p class="partsay">Against ${esc(name)}. ${say}</p>`}`;
}
