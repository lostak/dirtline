// The daily trail: one bike-park trail a day for everyone, with its own leaderboard. Picked from the
// featured parks (their trail data ships with the site, so every rider gets the same trail).
import { hashStr } from './geo.js';

export const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);   // UTC day: a new trail at 00:00 UTC
export function dailySpot(day, spots) {
  const parks = spots.filter((s) => s.kind === 'park' && (!s.added || s.added <= day)).sort((a, b) => (a.id < b.id ? -1 : 1));
  return parks.length ? parks[hashStr('spot:' + day) % parks.length] : null;
}
// a proper descent with a name, chosen the same way on every device
export function dailyRoute(day, routes) {
  const ok = routes.filter((r) => r.kind === 'mtb' && r.name && (r.drop || 0) >= 60 && r.len >= 600)
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.len - b.len));
  const names = [...new Set(ok.map((r) => r.name))];
  if (!names.length) return null;
  const name = names[hashStr('trail:' + day) % names.length];
  return ok.filter((r) => r.name === name).sort((a, b) => b.len - a.len)[0];
}
export const dailyBoard = (day) => `day:${day}`;
export function msToNextDay(now = Date.now()) { const d = new Date(now); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - now; }

// Daily trail streak from the set of UTC day keys you finished the daily on (Dec 18 2026).
// current = consecutive days up to today, or up to yesterday while today's is still open;
// best = longest run ever.
export function dailyStreak(days, today = dayKey()) {
  // real calendar days only: '2026-13-45' used to throw (Invalid time value) and '2026-02-30' counted as a day
  const real = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(Date.parse(d + 'T00:00:00Z') || 0).toISOString().slice(0, 10) === d;
  const set = new Set([...(days || [])].filter(real));
  const prev = (d) => new Date(Date.parse(d + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
  let best = 0;
  for (const d of set) {
    if (set.has(prev(d))) continue; // count each run once, from its first day
    let n = 0, x = d;
    while (set.has(x)) { n++; x = new Date(Date.parse(x + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10); }
    best = Math.max(best, n);
  }
  let current = 0, x = set.has(today) ? today : prev(today);
  while (set.has(x)) { current++; x = prev(x); }
  return { current, best, doneToday: set.has(today) };
}
