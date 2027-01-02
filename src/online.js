// Online trail leaderboards: Dirtline's own free Supabase project (schema in supabase/migrations). Plain fetch to the PostgREST RPC endpoints:
// no client library. The anon key is public by design; the database functions check every write.
// No account needed: a random device id stands in for the rider. If the rider is signed in to
// Dirtline (supabase-js session in localStorage), that session is used instead.
import { encodeGhost, decodeGhost } from './runs.js';
import { readLook } from './ghostlook.js';
import { cleanName } from './wordfilter.js';

export const SUPABASE_URL = 'https://ybraimhrfirdwvvqgnan.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlicmFpbWhyZmlyZHd2dnFnbmFuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwMDE1MjUsImV4cCI6MjExMjU3NzUyNX0.edM8hhbMR5z-B0Zz8N9aac02-iEiupBTchJkAaJlXHQ';   // public by design; never the service_role key
export const NAME_RE = /^[A-Za-z0-9_ -]{3,16}$/;
// Live since Dec 11 2026 (migration 0001 pushed to project ybraimhrfirdwvvqgnan).
export const LEADERBOARDS_LIVE = true;

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));
export function deviceId(store = globalThis.localStorage) {
  try { let id = store.getItem('dirtline:device'); if (!id) { id = uid(); store.setItem('dirtline:device', id); } return id; } catch { return uid(); }
}
export function riderName(rng = Math.random) {
  const a = ['Loamy', 'Dusty', 'Rooty', 'Berm', 'Flow', 'Gnar', 'Tacky', 'Rocky', 'Shred', 'Drift'], b = ['Fox', 'Marmot', 'Elk', 'Lynx', 'Hawk', 'Goat', 'Bear', 'Pika'];
  return a[Math.floor(rng() * a.length)] + b[Math.floor(rng() * b.length)] + Math.floor(rng() * 90 + 10);
}

// A Dirtline sign-in, if there is one and it's still valid.
function userToken() {
  try {
    const s = JSON.parse(localStorage.getItem(`sb-${(SUPABASE_URL.match(/\/\/([^.]+)\./) || [])[1]}-auth-token`) || 'null');
    return s && s.access_token && s.expires_at * 1000 > Date.now() + 60000 ? s.access_token : null;
  } catch { return null; }
}

async function rpc(fn, body, ms = 8000) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST', signal: ctrl.signal,
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${userToken() || SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const j = await res.json().catch(() => null);
    if (!res.ok) throw new Error((j && j.message) || `HTTP ${res.status}`);
    return j;
  } finally { clearTimeout(t); }
}

// Ghosts travel with the frame origin they were recorded in, so riders whose pins differ slightly
// (same trail, another link) still see them in the right place.
// look: how its rider looks (src/ghostlook.js), if it is to go along; unpacked it is g.look
export function packGhost(frame, g, look = '') {
  const e = encodeGhost(g);
  return e ? `${frame.lat0.toFixed(6)},${frame.lon0.toFixed(6)}${look && `,${look}`}|${e}` : null;
}
export function unpackGhost(frame, s) {
  if (!s) return null;
  const bar = s.indexOf('|');
  const g = decodeGhost(bar >= 0 ? s.slice(bar + 1) : s);
  if (!g || bar < 0) return g;
  const [lat, lon] = s.slice(0, bar).split(',').map(Number); g.look = readLook(s.slice(0, bar).split(',')[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return g;
  const o = frame.toLocal(lat, lon);
  for (let i = 0; i < g.length; i += 4) { g[i] += o.x; g[i + 2] += o.z; }
  return g;
}

export class Board {
  constructor({ enabled = () => true, name = () => 'Rider' } = {}) { this.enabled = () => LEADERBOARDS_LIVE && !!SUPABASE_URL && enabled(); this.name = name; this.cache = new Map(); }
  key(place, route) { return `${place}|${route}`; }
  // -> { rank, best, improved } or throws
  async submit({ place, route, routeName, time, len, frame, ghost, look }) {
    if (!this.enabled()) return null;
    const packed = ghost && ghost.length ? packGhost(frame, ghost, look) : null;
    const r = await rpc('dirtline_submit', {
      p_device: deviceId(), p_place: place, p_route: route.slice(0, 120), p_route_name: (routeName || 'Trail').slice(0, 80),
      p_rider: this.name(), p_time: Math.round(time * 100) / 100, p_len: Math.round(len), p_ghost: packed && packed.length <= 16000 ? packed : null,
    });
    this.cache.delete(this.key(place, route));
    return Array.isArray(r) ? r[0] : r;
  }
  // -> [{ id, rider, secs, created_at, signed_in }], cached for 60 s
  async top(place, route, limit = 10) {
    if (!this.enabled()) return [];
    const k = this.key(place, route), c = this.cache.get(k);
    if (c && Date.now() - c.at < 60000 && (c.most >= limit || c.rows.length < c.most)) return c.rows.slice(0, limit);
    const rows = await rpc('dirtline_board', { p_place: place, p_route: route.slice(0, 120), p_limit: limit });
    const shown = (rows || []).map((r) => ({ ...r, rider: cleanName(r.rider, 'Rider') }));
    this.cache.set(k, { at: Date.now(), rows: shown, most: limit });
    return shown;
  }
  async ghost(id, frame) { return unpackGhost(frame, await rpc('dirtline_ghost', { p_id: id })); }
}
