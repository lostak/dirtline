// Life in the sky beyond the birds: paragliders over the mountains where people fly, a rainbow when the sun comes out behind the rain, and shooting stars by
// night. All of it is worked out from the clock and the place, so a crew sees the same. Pure (tests/skylife.accuracy.test.js): src/skylife-look.js draws it and
// is fetched with this only once you ride.
import { hashStr, rng } from './geo.js';
import { equatorial, skyTurn, turned } from './stars.js';

const TAU = Math.PI * 2, rad = Math.PI / 180, G = 9.81, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------- paragliders ----------
// A wing of today's everyday class (12.5 m across laid flat, 10 m in the air, 2.5 m from front to back: Gin Avid, M) flies at 10 m/s and sinks 1.2; its
// pilot circles where the air goes up until there is height enough for the next ridge, and glides there.
export const GLIDE = {
  SLOTS: 6, CYCLE: 660, LAST: 45, FADE: 5,     // at most so many; s from one flight's start to the next in its slot; s before the end it goes; s to come and go
  V: 10, SINK: 1.2, LIFT: [1, 3.4], R: 32,     // m/s through the air; down in still air; up in a thermal; m: the circle
  START: 90, CLEAR: 70, TOP: 700,              // m over the ground a flight begins; at least, on the way; at most
  AREA: 2400, LEG: [900, 2300], LEGS: 3,       // m from the middle of the park; from one thermal to the next; how many
  ROLL: 2.2, HIGH: 250,                        // s into a turn and out of it; m between top and bottom of a mountain worth a flight
};
// where people fly, and how much of it there is: [share of the slots, south, north, west, east], the first that fits
const FLOWN = [[1, 43.5, 48.4, 5, 17], [0.7, 41.5, 43.5, -2, 4], [0.6, -47.5, -40, 165, 176], [0.5, 36, 60, -11, 32], [0.5, 48, 53, -128, -114], [0.45, 30, 49, -125, -102], [0.3, -44, -28, 138, 154]];
export const flown = (lat, lon) => (FLOWN.find(([, s, n, w, e]) => lat >= s && lat <= n && lon >= w && lon <= e) || [0.15])[0];
// no thermal without sun, nobody in the rain, in a storm, or by night
export const GLIDE_LIGHT = { day: 1, golden: 0.7, overcast: 0.4, dusk: 0, rain: 0, night: 0 };

// the flight in slot k that began at cycle n, or null while the land isn't known: pieces { t0, t1, turn: [cx, cz, from, by] | line: [x, z, dx, dz], h0, h1 }
// ground(x, z): m, or null. All circles are as wide and go the same way round, so the straight between two of them touches both and no heading jumps
export function flight(key, k, n, ground) {
  const r = rng(hashStr(`glide/${key}/${k}/${n}`)), way = r() < 0.5 ? 1 : -1, at = [], g = (x, z) => { const y = ground(x, z); return Number.isFinite(y) ? y : null; };
  for (let i = 0, low = Infinity, high = -Infinity; i <= GLIDE.LEGS; i++) {
    // the first from the highest of a few places, as one starts from a mountain; the next within a glide
    let best = null; for (let j = 0; j < 7; j++) {
      const a = r() * TAU, d = i ? GLIDE.LEG[0] + (GLIDE.LEG[1] - GLIDE.LEG[0]) * r() : GLIDE.AREA * Math.sqrt(r()), o = i ? at[i - 1] : { x: 0, z: 0 }, x = o.x + Math.cos(a) * d, z = o.z + Math.sin(a) * d, y = g(x, z); if (y == null) return null;
      low = Math.min(low, y); high = Math.max(high, y); const good = (Math.hypot(x, z) < GLIDE.AREA * 1.3 ? 0 : -1e4) + y; if (!best || good > best.good) best = { x, z, y, good };
    }
    at.push(best); if (i === GLIDE.LEGS && high - low < GLIDE.HIGH) return { key, n, way, parts: [], ends: 0 };
  }
  const phi = []; for (let i = 0; i < GLIDE.LEGS; i++) { const dx = at[i + 1].x - at[i].x, dz = at[i + 1].z - at[i].z, l = Math.hypot(dx, dz); phi.push({ a: Math.atan2(-way * dx / l, way * dz / l), dx: dx / l, dz: dz / l, l }); }
  const on = (i, a) => [at[i].x + Math.cos(a) * GLIDE.R, at[i].z + Math.sin(a) * GLIDE.R], parts = []; let t = 0, h = at[0].y + GLIDE.START, a = r() * TAU;
  for (let i = 0; i < GLIDE.LEGS; i++) {
    // as high as it takes to come over what lies between, CLEAR m above it all the way, and to the next one
    const P = phi[i], [x, z] = on(i, P.a), need = Math.max(...Array.from({ length: 13 }, (_, j) => { const s = P.l * j / 12, y = g(x + P.dx * s, z + P.dz * s); return y == null ? NaN : y + GLIDE.CLEAR + s / GLIDE.V * GLIDE.SINK; })); if (Number.isNaN(need)) return null;
    const top = Math.max(need, Math.min(h + 60 + 260 * r(), at[i].y + GLIDE.TOP)), up = GLIDE.LIFT[0] + (GLIDE.LIFT[1] - GLIDE.LIFT[0]) * r(), by = ((P.a - a) * way % TAU + TAU) % TAU, lap = TAU * GLIDE.R / GLIDE.V, n = Math.max(1, Math.ceil((top - h) / up / lap)), T = (by / TAU + n) * lap;
    parts.push({ t0: t, t1: t + T, turn: [at[i].x, at[i].z, a, way * (by + n * TAU)], h0: h, h1: top }); t += T;
    parts.push({ t0: t, t1: t + P.l / GLIDE.V, line: [x, z, P.dx, P.dz], h0: top, h1: top - P.l / GLIDE.V * GLIDE.SINK }); t += P.l / GLIDE.V; h = parts.at(-1).h1; a = P.a;
  }
  // and round and down where the last one is
  const e = at[GLIDE.LEGS], down = Math.max(0, h - e.y - GLIDE.CLEAR * 0.7), T = down / GLIDE.SINK; if (T > 1) parts.push({ t0: t, t1: t + T, turn: [e.x, e.z, a, way * T * GLIDE.V / GLIDE.R], h0: h, h1: h - down });
  return { key, n, way, parts, ends: Math.min(GLIDE.CYCLE, t + Math.max(0, T)) };
}
// where it is, t seconds into it: { x, y, z, yaw (as a bike's: forward is -sin, -cos), bank (rad, right +), k: 0 .. 1 how much of it there is } or null
export function gliderAt(F, t) {
  if (!F || !(t >= 0 && t < F.ends)) return null; const i = F.parts.findIndex((p) => t < p.t1), p = F.parts[i < 0 ? F.parts.length - 1 : i], f = (t - p.t0) / (p.t1 - p.t0); let x, z, dx, dz;
  if (p.turn) { const [cx, cz, from, by] = p.turn, a = from + by * f, s = Math.sign(by); x = cx + Math.cos(a) * GLIDE.R; z = cz + Math.sin(a) * GLIDE.R; dx = -Math.sin(a) * s; dz = Math.cos(a) * s; } else { const [ax, az, ux, uz] = p.line, d = (t - p.t0) * GLIDE.V; x = ax + ux * d; z = az + uz * d; dx = ux; dz = uz; }
  // over into the turn before it and out of it after, as a wing does; x east, z south: round by + is to the right
  const into = p.turn ? 1 : Math.max(1 - smooth(0, GLIDE.ROLL, t - p.t0), 1 - smooth(0, GLIDE.ROLL, p.t1 - t));
  return { x, y: p.h0 + (p.h1 - p.h0) * f, z, yaw: Math.atan2(-dx, -dz), bank: F.way * into * Math.atan(GLIDE.V ** 2 / (GLIDE.R * G)), k: smooth(0, GLIDE.FADE, t) * smooth(0, GLIDE.FADE, F.ends - t) };
}
// who flies in a slot now: [cycle, seconds into it], or null when nobody does
export function slotAt(key, k, secs, share) {
  const r = rng(hashStr(`glider/${key}/${k}`)), off = r() * GLIDE.CYCLE, n = Math.floor((secs + off) / GLIDE.CYCLE); return rng(hashStr(`glider/${key}/${k}/${n}`))() < share ? [n, secs + off - n * GLIDE.CYCLE] : null;
}

// ---------- shooting stars ----------
// The year's showers, as the International Meteor Organization lists them (imo.net/resources/calendar): peak (month, day), meteors an hour at its best, where
// they come from (degrees), km/s, and how fast it fades a day from the peak (a power of ten)
export const SHOWERS = [
  ['Quadrantids', 1, 3.9, 80, 229.5, 49.5, 41, 2], ['Lyrids', 4, 23, 18, 271, 34, 49, 0.22], ['Eta Aquariids', 5, 6, 50, 338, -1, 67, 0.08], ['Southern delta Aquariids', 7, 31, 25, 340, -16.4, 41, 0.09],
  ['Perseids', 8, 13, 100, 48, 57.6, 60, 0.2], ['Orionids', 10, 21, 20, 95, 15.5, 67, 0.12], ['Leonids', 11, 17, 10, 152, 21.6, 71, 0.4], ['Geminids', 12, 14, 150, 112, 32.2, 35, 0.4], ['Ursids', 12, 22, 10, 217, 74.8, 32, 0.6],
];
export const METEOR = { ALONE: 9, MORE: 4, SLOT: 3, UP: 95, LASTS: [0.25, 1], TAIL: 0.16, LOW: 12, YEAR: 365.2422 };   // ALONE: an hour that belong to no shower; MORE: times as many as by nature (a ride is short); s a slot; km up; s; s of its way that glows; degrees over the horizon
const dayOf = (ms) => { const d = new Date(ms), a = Date.UTC(d.getUTCFullYear(), 0, 1); return (ms - a) / 864e5; }, peakDay = (m, d) => (Date.UTC(2027, m - 1, 1) - Date.UTC(2027, 0, 1)) / 864e5 + d - 1;
// the showers at ms over (lat, lon): [{ name, rate (an hour, as high as it stands), from: unit vector (x east, y up, z south), v }]
export function showersAt(lat, lon, ms) {
  const m = skyTurn(lat, lon, ms), day = dayOf(ms); return SHOWERS.map(([name, mo, d, zhr, ra, dec, v, fall]) => { const o = Math.abs(day - peakDay(mo, d)), off = Math.min(o, METEOR.YEAR - o), from = turned(m, equatorial(ra, dec)); return { name, rate: zhr * 10 ** (-fall * off) * Math.max(0, from[1]), from, v }; }).filter((s) => s.rate > 0.5);
}
// the one in slot n, or null: { at (s), lasts, a, b (unit vectors: where it lights up, where it goes out), bright 0 .. 1, of: its shower or null }
export function meteorIn(key, n, showers) {
  const r = rng(hashStr(`meteor/${key}/${n}`)), sum = showers.reduce((a, s) => a + s.rate, METEOR.ALONE); if (r() >= sum * METEOR.MORE * METEOR.SLOT / 3600) return null;
  let pick = r() * sum - METEOR.ALONE, of = null; if (pick > 0) for (const s of showers) { if ((pick -= s.rate) <= 0) { of = s; break; } }
  const el = Math.asin(Math.sin(METEOR.LOW * rad) + (1 - Math.sin(METEOR.LOW * rad)) * r()), az = r() * TAU, a = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)], e2 = Math.asin(0.1 + 0.9 * r()), z2 = r() * TAU, from = of ? of.from : [Math.cos(e2) * Math.cos(z2), Math.sin(e2), Math.cos(e2) * Math.sin(z2)];
  // away from where its shower comes from, and the slower the nearer to it: at v km/s, UP km over the ground
  const c = a[0] * from[0] + a[1] * from[1] + a[2] * from[2], s = Math.sqrt(Math.max(1e-6, 1 - c * c)), go = [0, 1, 2].map((i) => (a[i] * c - from[i]) / s), lasts = METEOR.LASTS[0] + (METEOR.LASTS[1] - METEOR.LASTS[0]) * r() ** 1.6, turn = (of ? of.v : 15 + 50 * r()) / (METEOR.UP / a[1]) * s * lasts;
  return { at: (n + r() * (1 - METEOR.LASTS[1] / METEOR.SLOT)) * METEOR.SLOT, lasts, a, b: a.map((v, i) => v * Math.cos(turn) + go[i] * Math.sin(turn)), turn, bright: 0.3 + 0.7 * r() ** 2.4, of: of ? of.name : null };
}
// its head and tail, age s after it lit up: { head, tail (unit vectors), k: how bright } or null
export function streakOf(m, age) {
  if (!m || !(age >= 0 && age < m.lasts + METEOR.TAIL)) return null; const u = (q) => { const f = clamp(q / m.lasts, 0, 1), s = Math.sin(m.turn) || 1e-6; const p = Math.sin((1 - f) * m.turn) / s, w = Math.sin(f * m.turn) / s; return m.a.map((v, i) => v * p + m.b[i] * w); };
  const f = age / m.lasts; return { head: u(age), tail: u(age - METEOR.TAIL), k: m.bright * smooth(0, 0.25, f) * (1 - smooth(0.75, 1 + METEOR.TAIL / m.lasts, f)) };
}

// ---------- the rainbow ----------
// Round the point opposite the sun, where its light comes back out of the drops: red outside at 42.4 degrees, violet inside at 40.6; the second bow, fainter and
// the other way round, between 50.4 and 53.5, and the sky darker between the two. None when the sun stands higher than it is wide
export const BOW = { MAIN: [40.6, 42.4], TWO: [53.5, 50.4], FAINT: 0.3, AFTER: 170, GO: 45, COME: 6, SLOT: 600, SHOWER: 0.2, FAR: 0.6, LIGHTS: ['day', 'golden'] };   // [violet, red]; s it stands after the rain, goes in, comes in; s: in one of so many a shower passes far off at the golden hour; how bright that one is
export const bowTop = (sunUp) => BOW.MAIN[1] - Math.asin(clamp(sunUp, -1, 1)) / rad;   // degrees over the horizon its top stands
// 0 .. 1. since: s since it rained here (Infinity: not today), sunUp: the sun's height (sine)
export function bowNow({ light, since, sunUp, key, secs }) {
  if (!BOW.LIGHTS.includes(light) || bowTop(sunUp) < 2) return 0; const after = since < Infinity ? smooth(0, BOW.COME, since) * (1 - smooth(BOW.AFTER, BOW.AFTER + BOW.GO, since)) : 0;
  const n = Math.floor(secs / BOW.SLOT), t = secs - n * BOW.SLOT, far = light === 'golden' && rng(hashStr(`bow/${key}/${n}`))() < BOW.SHOWER ? BOW.FAR * smooth(0, 60, t) * (1 - smooth(BOW.SLOT - 120, BOW.SLOT - 40, t)) : 0; return Math.max(after, far);
}
