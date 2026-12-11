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
