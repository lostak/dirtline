// Trails you draw yourself: a line down any mountain, drawn on the trail map with a finger, becomes a trail like the mapped ones, with
// berms in its corners and jumps as you asked for. It is told in a few hundred letters (its code), so a link brings it to a friend, and a
// call to ride brings it to everybody in the crew. A trail is always built from its code, never from the line as it was drawn: so
// everyone's is the same to the last root. Pure (tests/drawn.accuracy.test.js); the buttons are in src/maker.js.
import { hashStr } from './geo.js';
import { gradeOf } from './runs.js';
import { cleanMap } from './wordfilter.js';
import { BUILT, PIECES, piecesText } from './pieces.js';
export { isDrawn } from './drawnid.js';

export const DRAWN = {
  MIN: 150, MAX: 4000,        // m: how long one may be
  STEP: 3, SMOOTH: 6,         // m: a drawn line is laid out in such steps, and its trembles are smoothed over so many
  NEAR: 0.6, POINTS: 220,     // m a point may be left out by, and the most of them a code holds
  NAME: 28,                   // letters
  UNIT: 5e-6,                 // degrees: what a point is rounded to (half a metre)
  HERE: 6000, KEEP: 40,       // m from where you ride: the trails of yours that are there; how many are kept in all
  WARN: { CLIMB: 0.25, FLAT: 0.025, STEEP: 0.6 },   // of the way down that is up again; mean fall; steepest 50 m
};
// what is built on it: [smallest and biggest height, smallest and biggest gap between two, the share that are rollers] (src/trails.js)
export const STYLES = [
  { id: 'flow', label: 'Flow', says: 'Small jumps, and berms in tight bends', jumps: [0.5, 1.2, 18, 34, 0.55], type: 'dirt_jump' },
  { id: 'jumps', label: 'Jumps', says: 'Big tables all the way down', jumps: [1.1, 2.1, 42, 62, 0.05], type: 'dirt_jump' },
  { id: 'natural', label: 'Natural', says: 'Roots, rocks and the lie of the land', jumps: [0.25, 0.45, 90, 150, 1], type: '' },
  { id: 'own', label: 'Custom', says: 'Every jump where you put it', jumps: [0.9, 1.5, 24, 24, 0], type: 'dirt_jump' },   // (what it holds: src/pieces.js)
];

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const lengthOf = (P) => { let L = 0; for (let i = 1; i < P.length; i++) L += dist(P[i - 1], P[i]); return L; };
// points every step metres along a line, its two ends among them
export function every(P, step) {
  const L = lengthOf(P), n = Math.max(1, Math.round(L / step)), out = [{ x: P[0].x, z: P[0].z }]; let i = 1, gone = 0;
  for (let k = 1; k < n; k++) { const s = L * k / n; while (i < P.length - 1 && gone + dist(P[i - 1], P[i]) < s) gone += dist(P[i - 1], P[i++]); const l = dist(P[i - 1], P[i]) || 1, t = (s - gone) / l; out.push({ x: P[i - 1].x + (P[i].x - P[i - 1].x) * t, z: P[i - 1].z + (P[i].z - P[i - 1].z) * t }); }
  const e = P[P.length - 1]; out.push({ x: e.x, z: e.z }); return out;
}
// the line without the points that lie on it anyway, to within tol metres
export function fewer(P, tol) {
  const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const work = [[0, P.length - 1]];
  while (work.length) {
    const [a, b] = work.pop(), A = P[a], B = P[b], ex = B.x - A.x, ez = B.z - A.z, l2 = ex * ex + ez * ez || 1; let far = tol, at = -1;
    for (let i = a + 1; i < b; i++) { const t = Math.max(0, Math.min(1, ((P[i].x - A.x) * ex + (P[i].z - A.z) * ez) / l2)), d = Math.hypot(P[i].x - A.x - ex * t, P[i].z - A.z - ez * t); if (d > far) { far = d; at = i; } }
    if (at > 0) { keep[at] = 1; work.push([a, at], [at, b]); }
  }
  return P.filter((_, i) => keep[i]);
}
// a line as a finger drew it -> as a trail is laid: no trembles, no hooks where it was put down. m: how coarse the finger is on this map (m)
export function laid(raw, m = 0) {
  if (raw.length < 2 || lengthOf(raw) < 2 * DRAWN.STEP) return raw.map(({ x, z }) => ({ x, z }));
  const P = every(raw, DRAWN.STEP), w = Math.max(DRAWN.SMOOTH, m) / DRAWN.STEP, R = Math.ceil(w * 2), K = Array.from({ length: R + 1 }, (_, i) => Math.exp(-i * i / (w * w)));
  // (near an end over as many points as there are to it, so both ends stay where they were put)
  return P.map((p, i) => { const r = Math.min(R, i, P.length - 1 - i); let x = p.x, z = p.z, s = 1; for (let k = 1; k <= r; k++) { const q = K[k]; x += (P[i - k].x + P[i + k].x) * q; z += (P[i - k].z + P[i + k].z) * q; s += 2 * q; } return { x: x / s, z: z / s }; });
}

// What there is to say of a line. at: { height(x, z) (undefined where it is not known), house(x, z), wet(x, z), edge: m from the middle }.
// -> { len, drop, climb (m, going down it), steep, grade 0..3, known, down: is it drawn from the top, bad: why it can't be built, or '', note }
export function survey(P, at) {
  const out = { len: lengthOf(P), drop: 0, climb: 0, steep: 0, grade: 0, known: true, down: true, bad: '', note: '', where: null }; if (P.length < 2) return { ...out, bad: 'short' };
  const S = every(P, 5); let h = S.map((p) => at.height(p.x, p.z)); if (h.some((v) => !Number.isFinite(v))) out.known = false;
  for (const [why, there] of [['edge', (p) => Math.hypot(p.x, p.z) > at.edge], ['house', (p) => at.house(p.x, p.z)], ['wet', (p) => at.wet(p.x, p.z)]]) if ((out.where = S.find(there) || null)) { out.bad = why; break; }
  if (out.len > DRAWN.MAX) out.bad = 'long'; else if (out.len < DRAWN.MIN) out.bad = 'short'; if (!out.known) { out.bad ||= 'far'; return out; }
  out.down = h[0] >= h[h.length - 1]; if (!out.down) h = h.reverse(); out.drop = h[0] - h[h.length - 1];
  for (let i = 1, low = h[0]; i < h.length; i++) { if (h[i] < low) low = h[i]; else if (h[i] - low > 0.5) { out.climb += h[i] - low; low = h[i]; } }   // (what the bumps of the map's heights add is no climb)
  for (let i = 10; i < h.length; i++) out.steep = Math.max(out.steep, (h[i - 10] - h[i]) / 50);
  const mean = out.drop / out.len, W = DRAWN.WARN; out.grade = gradeOf(100 * mean + 30 * out.steep); if (out.climb > W.CLIMB * Math.max(out.drop, 4)) out.note = 'climb'; else if (mean < W.FLAT) out.note = 'flat'; else if (out.steep > W.STEEP) out.note = 'steep'; return out;
}
// how each piece of a line rides, from point i on: 'up', 'flat', 'down' or 'steep' (over some 20 m, as the legs feel it)
export function toneOf(P, height, down = true) {
  const h = P.map((p) => height(p.x, p.z)), s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + dist(P[i - 1], P[i]));
  return P.map((_, i) => { let a = i, b = Math.min(P.length - 1, i + 1); while (a > 0 && s[i] - s[a] < 10) a--; while (b < P.length - 1 && s[b] - s[i] < 10) b++; const g = (h[a] - h[b]) / (s[b] - s[a] || 1) * (down ? 1 : -1); return g < -0.03 ? 'up' : g < 0.025 ? 'flat' : g < 0.3 ? 'down' : 'steep'; });   // (unknown ground: steep, never mistaken for easy)
}
// a second stroke goes on from the end of the line it starts nearer to
export function joined(line, more) {
  if (!line.length) return more; if (!more.length) return line; const a = line[0], b = line[line.length - 1], c = more[0]; return dist(c, a) < dist(c, b) ? [...[...more].reverse(), ...line] : [...line, ...more];
}
export const SAYS = {
  short: 'A little longer: a trail starts at 150 m.', long: 'That is over 4 km. Make it a little shorter.', edge: 'Part of it is past the riding area.', house: 'It runs through a house.', wet: 'It runs through water.', far: 'The ground there is not loaded. Draw it closer to where you are.',
  climb: 'Some of it goes uphill: you will have to pedal.', flat: 'Nearly flat: you will have to pedal.', steep: 'Very steep in places.',
};

// ---- the code ----
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', BACK = new Map([...B64].map((c, i) => [c, i]));
export const toText = (b) => { let s = ''; for (let i = 0; i < b.length; i += 3) { const v = b[i] << 16 | (b[i + 1] || 0) << 8 | (b[i + 2] || 0); s += B64[v >> 18] + B64[v >> 12 & 63] + (i + 1 < b.length ? B64[v >> 6 & 63] : '') + (i + 2 < b.length ? B64[v & 63] : ''); } return s; };
export const toBytes = (s) => { const out = []; for (let i = 0; i < s.length; i += 4) { const q = [0, 1, 2, 3].map((k) => (i + k < s.length ? BACK.get(s[i + k]) : 0)), n = Math.min(4, s.length - i); if (n === 1 || q.some((v) => v === undefined)) return null; const v = q[0] << 18 | q[1] << 12 | q[2] << 6 | q[3]; out.push(v >> 16); if (n > 2) out.push(v >> 8 & 255); if (n > 3) out.push(v & 255); } return out; };
// a name as it may be shown: no signs that do something, and not longer than there is room for
export const nameOf = (s) => String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').replace(/[\p{C}<>&"`]/gu, '').replace(/ +/g, ' ').trim().slice(0, DRAWN.NAME).trim() || 'My trail';
// { name, style: 0..3, grade: 0..3, pts: [{ lat, lon }] from the top, pieces: what you put on it, if that is its style } -> text for a link
export function encodeTrail({ name, style, grade, pts, pieces = [] }) {
  const b = [16 | (style & 3) << 2 | (grade & 3)], num = (v) => { let z = v < 0 ? -2 * v - 1 : 2 * v; do { b.push(z % 128 + (z > 127 ? 128 : 0)); z = Math.floor(z / 128); } while (z > 0); }, label = new TextEncoder().encode(nameOf(name)); num(label.length); b.push(...label);
  if (STYLES[style] && STYLES[style].id === 'own') { let m = 0; num(pieces.length); for (const p of pieces) { num(p.k * 3 + p.size); num(p.s - m); m = p.s; } }
  let a = 0, o = 0; for (const p of pts) { const x = Math.round(p.lat / DRAWN.UNIT), y = Math.round(p.lon / DRAWN.UNIT); num(x - a); num(y - o); a = x; o = y; } return toText(b);
}
// back: { name, style, grade, pts, code, id }, or null if it is none (it comes from a link: anything may be in it)
export function decodeTrail(code) {
  if (typeof code !== 'string' || code.length < 12 || code.length > 2400) return null; const b = toBytes(code); if (!b || b[0] >> 4 !== 1) return null; let i = 1;
  const num = () => { let v = 0, k = 1; for (;;) { if (i >= b.length || k > 2 ** 35) return NaN; const q = b[i++]; v += (q & 127) * k; if (q < 128) break; k *= 128; } return v % 2 ? -(v + 1) / 2 : v / 2; };
  const style = b[0] >> 2 & 3, grade = b[0] & 3, n = num(); if (!(n >= 0 && n <= 120) || i + n > b.length || !STYLES[style]) return null; const name = cleanMap(nameOf(new TextDecoder().decode(new Uint8Array(b.slice(i, i + n))))); i += n;
  const from = i, pieces = [];
  if (STYLES[style].id === 'own') { const k = num(); if (!(k >= 0 && k <= BUILT.MOST)) return null; let m = 0; for (let j = 0; j < k; j++) { const w = num(), d = num(); m += d; if (!(w >= 0 && d >= 0 && m <= DRAWN.MAX * 1.1) || !PIECES[Math.floor(w / 3)]) return null; pieces.push({ k: Math.floor(w / 3), size: w % 3, s: m }); } }
  const pts = []; let a = 0, o = 0; while (i < b.length) { a += num(); o += num(); if (!Number.isFinite(a) || !Number.isFinite(o) || pts.length >= DRAWN.POINTS + 2) return null; pts.push({ lat: a * DRAWN.UNIT, lon: o * DRAWN.UNIT }); }
  if (pts.length < 2 || pts.some((p) => Math.abs(p.lat) > 85 || Math.abs(p.lon) > 180)) return null;
  const k = 111320, c = Math.cos(pts[0].lat * Math.PI / 180), len = pts.reduce((s, p, j) => (j ? s + Math.hypot((p.lat - pts[j - 1].lat) * k, (p.lon - pts[j - 1].lon) * k * c) : 0), 0); if (len < DRAWN.MIN * 0.9 || len > DRAWN.MAX * 1.1) return null;
  // (what it is known by: where it runs and what is on it, not what it is called)
  return { name, style, grade, pts, ...(STYLES[style].id === 'own' ? { pieces } : {}), code, id: `drawn-${[hashStr(`${b[0]}:${b.slice(from).join()}`), hashStr(`${b.slice(from).reverse().join()}:${b[0]}`)].map((v) => (v >>> 0).toString(36)).join('')}` };
}
// a line on the map -> its code: from the top, no more points than it needs (same: it came out of a code, and stays as it is). frame: the ride's (src/geo.js makeFrame)
export function codeOf(P, { name, style, grade, down, pieces, same }, frame) {
  const L = down === false ? [...P].reverse() : P; let tol = DRAWN.NEAR, Q = same && L.length <= DRAWN.POINTS + 2 ? L : fewer(L, tol); while (Q.length > DRAWN.POINTS) Q = fewer(L, tol *= 1.3);
  return encodeTrail({ name, style, grade, pieces, pts: Q.map((p) => frame.toGeo(p.x, p.z)) });
}

// ---- in the world ----
// as the map's own trails come (src/trails.js parseArea)
export function wayOf(t) {
  const S = STYLES[t.style]; return { type: 'way', id: t.id, geometry: t.pts, tags: { highway: 'path', name: t.name, oneway: 'yes', bicycle: 'designated', 'dirtline:drawn': 'yes', 'dirtline:jumps': S.jumps.join(' '), ...(t.pieces ? { 'dirtline:pieces': piecesText(t.pieces) } : {}), ...(S.type ? { 'mtb:scale:dh': String(t.grade), 'mtb:type': S.type } : { 'mtb:scale': String(t.grade) }) } };
}
// the trails of `list` that begin within reach of (lat, lon)
export const hereOf = (list, lat, lon) => { const c = Math.cos(lat * Math.PI / 180); return list.filter((t) => Math.hypot((t.pts[0].lat - lat) * 111320, (t.pts[0].lon - lon) * 111320 * c) < DRAWN.HERE); };
// yours, kept in this browser: their codes, the newest first. Beside them the log: when each was drawn (s), and when one was taken off the
// mountain (as less than nothing): so that your other devices take it off as well, and do not bring it back (out and take: src/account.js)
const LOG = 'dirtline:drawnlog';
export class Sketchbook {
  constructor(store = globalThis.localStorage, now = () => Math.floor(Date.now() / 1000)) { this.s = store; this.now = now; }
  get all() { try { return JSON.parse(this.s.getItem('dirtline:drawn') || '[]').map(decodeTrail).filter(Boolean); } catch { return []; } }
  put(list) { try { this.s.setItem('dirtline:drawn', JSON.stringify(list.slice(0, DRAWN.KEEP).map((t) => t.code))); return true; } catch { return false; } }
  get log() { try { return cleanLog(JSON.parse(this.s.getItem(LOG) || '{}')); } catch { return {}; } }
  note(log) { try { this.s.setItem(LOG, JSON.stringify(Object.fromEntries(Object.entries(log).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, DRAWN.KEEP * 3)))); } catch { /* full, or not allowed */ } }
  add(t) { this.note({ ...this.log, [t.id]: this.now() }); return this.put([t, ...this.all.filter((o) => o.id !== t.id)]); }
  drop(id) { const k = String(id).replace('way/', ''); this.note({ ...this.log, [k]: -this.now() }); return this.put(this.all.filter((o) => o.id !== k)); }
  has(id) { return this.all.some((o) => `way/${o.id}` === id || o.id === id); }
  // for your account, and what comes back from it: of each trail the later word counts. True when something is different now
  out() { return { t: this.all.map((t) => t.code), log: this.log }; }
  take(o) {
    if (!o || typeof o !== 'object' || !Array.isArray(o.t)) return false;
    const mine = this.all, log = this.log, theirs = cleanLog(o.log), was = mine.map((t) => t.id).join(), all = new Map(mine.map((t) => [t.id, t]));
    for (const c of o.t.slice(0, DRAWN.KEEP)) { const t = decodeTrail(c); if (t && !all.has(t.id)) { all.set(t.id, t); if (!theirs[t.id]) theirs[t.id] = 1; } }   // (one from before there was a log)
    for (const [id, at] of Object.entries(theirs)) if (Math.abs(at) > Math.abs(log[id] || 0)) log[id] = at;
    const list = [...all.values()].filter((t) => !(log[t.id] < 0)).sort((a, b) => (log[b.id] || 1) - (log[a.id] || 1)).slice(0, DRAWN.KEEP); this.note(log);
    if (list.map((t) => t.id).join() === was) return false; this.put(list); return true;
  }
}
const cleanLog = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([id, at]) => /^drawn-[a-z0-9]{2,20}$/.test(id) && Number.isInteger(at)).slice(0, 400));
