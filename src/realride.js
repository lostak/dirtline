// A ride you did for real, from the file of a watch, a bike computer or Strava (GPX, TCX or FIT): what is in it, which ways down you took, which of the
// mapped trails you were on and how long you needed there for real, and that ride as a line to race. Nothing of it leaves your device. Pure: text or
// bytes in, points out (tests/realride.accuracy.test.js); opened and shown by src/main.js.
import { hashStr } from './geo.js';
import { DRAWN, every, fewer, laid, lengthOf, nameOf, toBytes, toText } from './drawn.js';
import { gradeOf } from './runs.js';
import { pointAt } from './trails.js';

export const REAL = {
  BYTES: 60e6, POINTS: 200000,            // the biggest file, the most points of one
  SPIKE: 32, GAP: 90, LEAP: 250,          // m/s no bike does; s and m without a point between two that end a stretch
  UP: 15, DROP: 20, LEN: 150, MEAN: 0.02, CAR: 17,   // a way down: it ends where you are this many m up again; its least fall and length, mean fall; m/s on the whole that only a car does
  FLAT: 90, ROLL: 1.2,                    // m before and after it that may be flat; m/s: slower than that you stood about
  NEAR: 15, COVER: 0.88, BACK: 20,        // m the GPS may be off a trail; the share of a trail you have to have been on; m it may seem to go back
  STOP: [4, 9],                           // no further than so many m in so many s: you stood, and the clock stands too
  GATE: 2.5, END: 15, EVERY: 0.2,         // as the game's clock runs (src/runs.js, src/field.js); s between two points of the line to race
  KEEP: 12, THIN: [6, 4],                 // rides kept; a point is kept every so many m, or s
  NEW: 250,                               // m of a way down that is on no mapped trail: from there on it is one to build
};
const R = 111320, D2R = Math.PI / 180;
const apart = (a, b) => Math.hypot((a.lat - b.lat) * R, (a.lon - b.lon) * R * Math.cos(a.lat * D2R));
const plain = (s) => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
const tag = (s, t) => { const m = new RegExp(`<(?:\\w+:)?${t}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${t}>`, 'i').exec(s); return m ? plain(m[1]).trim() : ''; };
const num = (s) => (s === '' || s == null ? NaN : Number(s)), clock = (s) => Date.parse(s) / 1000;

// ---- the file ----
// bytes: a Uint8Array -> { name, legs: [[{ lat, lon, e (m, or NaN), t (s, or NaN) }]] }, or null if there is no ride in it
export function readRide(bytes, file = '') {
  if (!bytes || bytes.length < 20 || bytes.length > REAL.BYTES) return null; const title = file.replace(/^.*[\\/]/, '').replace(/(\.(gpx|tcx|fit|gz|xml))+$/i, '').replace(/[_-]+/g, ' ').trim();
  let got = null; if (bytes[8] === 46 && bytes[9] === 70 && bytes[10] === 73 && bytes[11] === 84) got = readFit(bytes);
  else { const s = new TextDecoder().decode(bytes); if (/<(?:\w+:)?(trkpt|rtept)\b/i.test(s)) got = readGpx(s); else if (/<(?:\w+:)?Trackpoint\b/i.test(s)) got = readTcx(s); }
  const legs = got && tidy(got.pts); return legs && legs.length ? { name: nameOf(got.name || title || 'My ride'), at: (legs[0].find((p) => p.t > 0) || {}).t || 0, legs } : null;
}
export function readGpx(s) {
  const pts = [], re = /<\/(?:\w+:)?trkseg>|<(?:\w+:)?(trkpt|rtept)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?\1>)/gi, of = (a, k) => num((new RegExp(`\\b${k}\\s*=\\s*["']([^"']*)["']`, 'i').exec(a) || [])[1]); let m;
  while ((m = re.exec(s)) && pts.length < REAL.POINTS) { if (!m[1]) { pts.push(null); continue; } const b = m[3] || ''; pts.push({ lat: of(m[2], 'lat'), lon: of(m[2], 'lon'), e: num(tag(b, 'ele')), t: clock(tag(b, 'time')) }); }
  const head = /<(?:\w+:)?(?:trk|rte)\b[^>]*>([\s\S]*?)<(?:\w+:)?(?:trkseg|rtept)\b/i.exec(s); return { name: head ? tag(head[1], 'name') : '', pts };
}
export function readTcx(s) {
  const pts = [], re = /<\/(?:\w+:)?Track>|<(?:\w+:)?Trackpoint\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Trackpoint>/gi; let m;
  while ((m = re.exec(s)) && pts.length < REAL.POINTS) { if (m[1] === undefined) { pts.push(null); continue; } pts.push({ lat: num(tag(m[1], 'LatitudeDegrees')), lon: num(tag(m[1], 'LongitudeDegrees')), e: num(tag(m[1], 'AltitudeMeters')), t: clock(tag(m[1], 'Time')) }); }
  return { name: '', pts };
}
// a watch's own file: small records, each of a kind told before (the "definition"). Only the places are read: message 20, its fields 253 time,
// 0 and 1 place (half turns / 2^31), 2 or 78 height (fifths of a metre, from -500)
export function readFit(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), end = Math.min(b.length, b[0] + v.getUint32(4, true)), kinds = [], pts = []; let i = b[0], last = 0;
  const read = (at, size, little) => (size === 4 ? v.getUint32(at, little) : size === 2 ? v.getUint16(at, little) : b[at]);
  try {
    while (i < end && pts.length < REAL.POINTS) {
      const h = b[i++]; if (!(h & 128) && h & 64) {
        const little = b[i + 1] === 0, k = { little, no: v.getUint16(i + 2, little), f: [], size: 0 }; const n = b[i + 4]; i += 5;
        for (let j = 0; j < n; j++, i += 3) { k.f.push([b[i], k.size, b[i + 1]]); k.size += b[i + 1]; } if (h & 32) { const d = b[i++]; for (let j = 0; j < d; j++, i += 3) k.size += b[i + 1]; } kinds[h & 15] = k; continue;
      }
      const k = kinds[h & 128 ? h >> 5 & 3 : h & 15]; if (!k) break; const p = { lat: NaN, lon: NaN, e: NaN, t: NaN }; let t = 0;
      for (const [f, at, size] of k.f) { if (f === 253 && size === 4) t = read(i + at, 4, k.little); else if (k.no === 20) { const u = read(i + at, size, k.little); if (f < 2 && size === 4 && u !== 0x7fffffff) p[f ? 'lon' : 'lat'] = (u | 0) * 180 / 2 ** 31; else if ((f === 2 || f === 78) && u !== 0xffff && u !== 0xffffffff) p.e = u / 5 - 500; } }
      if (h & 128) { const o = h & 31; t = last + ((o - (last & 31)) & 31); } if (t) last = t; if (k.no === 20 && Number.isFinite(p.lat)) { p.t = last ? last + 631065600 : NaN; pts.push(p); } i += k.size;
    }
  } catch { /* cut off: what there was of it */ }
  return { name: '', pts };
}
// what no bike did is left out, and it is cut where it was paused
function tidy(raw) {
  const legs = []; let L = [], lone = 0;
  for (const p of raw) {
    if (!p) { if (L.length) legs.push(L); L = []; continue; } if (!(Math.abs(p.lat) <= 85 && Math.abs(p.lon) <= 180) || (!p.lat && !p.lon)) continue;
    const q = L[L.length - 1]; if (q) {
      const d = apart(q, p), dt = p.t - q.t; if (dt < 0 || (dt === 0 && d > 0) || (Number.isNaN(dt) && d === 0)) continue;
      if (dt > REAL.GAP && d > 60 || d > REAL.LEAP && !(dt > 0 && d / dt < REAL.SPIKE)) { if (Number.isNaN(dt) || dt > REAL.GAP || ++lone > 3) { legs.push(L); L = []; lone = 0; } else continue; }
      else if (dt > 0 && d / dt > REAL.SPIKE) { if (++lone > 5) { legs.push(L); L = []; lone = 0; } else continue; } else lone = 0;
    }
    L.push(p);
  }
  if (L.length) legs.push(L); return legs.filter((l) => l.length > 5);
}

// ---- the ways down ----
// from every high point to the next low: { pts, len, drop, secs (NaN without times) }, in the order you rode them
export function waysDown(legs) {
  const out = []; for (const L of legs) {
    const E = L.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - 2); j <= Math.min(L.length - 1, i + 2); j++) if (Number.isFinite(L[j].e)) { s += L[j].e; n++; } return n ? s / n : NaN; }); if (!E.every(Number.isFinite)) continue;
    let top = 0, low = 0; const done = () => {
      let a = top, b = low; while (a < b && E[a + 1] > E[top] - 2) a++; while (b > a && E[b - 1] < E[low] + 1) b--; if (b - a < 3) return;
      // (the flat bit at its top and its foot is of the trail too, as far as you rolled along it)
      const rolls = (i, j, k, far) => apart(L[j], L[k]) < far && !(apart(L[i], L[j]) < REAL.ROLL * Math.abs(L[j].t - L[i].t)); for (const k = a; a > 0 && rolls(a, a - 1, k, REAL.FLAT);) a--; for (const k = b; b < L.length - 1 && rolls(b, b + 1, k, REAL.FLAT);) b++;
      const pts = L.slice(a, b + 1); let len = 0; for (let i = 1; i < pts.length; i++) len += apart(pts[i - 1], pts[i]);
      const drop = E[a] - E[b], secs = pts[pts.length - 1].t - pts[0].t; if (drop < REAL.DROP || len < REAL.LEN || drop / len < REAL.MEAN || (secs > 0 && len / secs > REAL.CAR)) return; out.push({ pts, len, drop, secs });
    };
    for (let i = 1; i < L.length; i++) { if (E[i] < E[low]) low = i; if (E[i] > E[low] + REAL.UP) { done(); top = low = i; } else if (low === top && E[i] >= E[top]) top = low = i; } done();
  }
  return out;
}
// where to ride it: the middle of where you went down the most, with what is within reach of it (m)
export function hubOf(ways, reach = 4000) {
  let best = null; for (const w of ways) { const c = w.pts[w.pts.length >> 1], on = ways.filter((o) => apart(c, o.pts[o.pts.length >> 1]) < reach), drop = on.reduce((s, o) => s + o.drop, 0); if (!best || drop > best.drop + 1) best = { drop, n: on.length, on }; }
  if (!best) return null; let a = 90, b = -90, c = 180, d = -180; for (const w of best.on) for (const p of w.pts) { a = Math.min(a, p.lat); b = Math.max(b, p.lat); c = Math.min(c, p.lon); d = Math.max(d, p.lon); } return { lat: (a + b) / 2, lon: (c + d) / 2, n: best.n, drop: best.drop };
}

// ---- on the mapped trails ----
// the way down in the ride's own metres: [{ x, z, t, e }]
export const local = (way, frame) => way.pts.map((p) => ({ ...frame.toLocal(p.lat, p.lon), t: p.t, e: p.e }));
// how far along a trail each point of P is, every time you went down all of it -> [{ secs, T, S }]: T s since the gate, S m along. route: { pts, len }
export function timesOn(P, route, cover = REAL.COVER) {
  const end = route.len - REAL.END, gate = Math.min(REAL.GATE, route.len * 0.1), out = []; if (end < 60) return out;
  const grid = [], STEP = 2; for (let s = 0; s <= route.len; s += STEP) { const q = pointAt(route.pts, s); grid.push(q.x, q.z); } const N = grid.length / 2;
  const near = (p, from, to) => { let m = Infinity, at = -1; for (let i = Math.max(0, Math.floor(from / STEP)); i <= Math.min(N - 1, Math.ceil(to / STEP)); i++) { const d = (grid[i * 2] - p.x) ** 2 + (grid[i * 2 + 1] - p.z) ** 2; if (d < m) { m = d; at = i; } } return [at * STEP, Math.sqrt(m)]; };
  for (let i = 0; i < P.length; i++) {
    const [s0, d0] = near(P[i], 0, 24); if (d0 > REAL.NEAR || s0 > 20) continue;
    // on from here, as long as it goes down the trail
    let s = s0, on = 0, off = 0, j = i, fits = true; const T = [P[i].t], S = [s0];
    for (j = i + 1; j < P.length && s < end; j++) {
      const a = P[j - 1], b = P[j], gone = Math.hypot(b.x - a.x, b.z - a.z), [q, d] = near(b, s - REAL.BACK, s + gone * 1.6 + 25 + off);
      if (d <= REAL.NEAR) { if (s < 20 && q < 6) { T.length = S.length = 0; on = 0; } on += Math.max(0, q - s); s = Math.max(s - 4, q); T.push(b.t); S.push(s); off = 0; } else { off += gone; if (off > Math.max(60, route.len * 0.08)) { fits = false; break; } }
    }
    if (s < end && route.len - s < REAL.END + REAL.NEAR && fits) { T.push(T[T.length - 1] + (end - s + 0.1) / 5); S.push(end + 0.1); s = end + 0.1; }   // (the file ends at the foot of it)
    if (!fits || s < end || on < (end - s0) * cover || S.length < 5) { if (S.length > 20 && fits === false) i = Math.max(i, j - 20 > i ? i + 3 : i); continue; }
    const r = paced(T, S, gate, end); if (r) out.push(r); i = j - 1;
  }
  return out;
}
// the clock from the gate to the end, without the time you stood; the shaking of the GPS evened out
function paced(T, S, gate, end) {
  if (!T.every(Number.isFinite)) return null; const n = T.length, E = S.map((_, i) => { let v = 0, w = 0; for (let j = i; j >= 0 && T[i] - T[j] <= 4; j--) { const k = Math.exp(-((T[i] - T[j]) ** 2) / 4); v += k * S[j]; w += k; } for (let j = i + 1; j < n && T[j] - T[i] <= 4; j++) { const k = Math.exp(-((T[i] - T[j]) ** 2) / 4); v += k * S[j]; w += k; } return v / w; });
  E[0] = S[0]; E[n - 1] = S[n - 1]; for (let i = 1; i < n; i++) E[i] = Math.max(E[i], E[i - 1]);
  const [FAR, LONG] = REAL.STOP, C = [0]; let hold = 0; for (let i = 1; i < n; i++) { let a = i - 1; while (a > 0 && E[i] - E[a - 1] < FAR) a--; let b = i; while (b < n - 1 && E[b + 1] - E[i - 1] < FAR) b++; const dt = T[i] - T[i - 1]; const stood = (T[i] - T[a] >= LONG && E[i] - E[a] < FAR) || (T[b] - T[i - 1] >= LONG && E[b] - E[i - 1] < FAR); C.push(C[i - 1] + (stood ? Math.min(dt, (E[i] - E[i - 1]) / 4) : dt)); if (stood) hold += dt; }
  const when = (s) => { let i = 1; while (i < n - 1 && E[i] < s) i++; const d = E[i] - E[i - 1]; return C[i - 1] + (d > 0 ? (s - E[i - 1]) / d : 0) * (C[i] - C[i - 1]); }, from = when(Math.max(gate, E[0])), lead = E[0] > gate ? (E[0] - gate) / 4 : 0, t1 = when(end), secs = t1 - from + lead; if (!(secs > 5) || (end - gate) / secs > 20) return null;
  const A = [0], B = [gate]; for (let i = 0; i < n; i++) { const t = C[i] - from + lead; if (t > A[A.length - 1] + 0.05 && t < secs - 0.05) { A.push(t); B.push(Math.max(B[B.length - 1], Math.min(end, E[i]))); } } A.push(secs); B.push(end); return { secs, stood: hold, T: A, S: B };
}
// that run as a line to race: x, height, z, which way, five times a second (as src/runs.js ghostAt wants it)
export function lineOf(run, route, height, every = REAL.EVERY) {
  const g = []; let i = 1; for (let t = 0; t <= run.secs + every; t += every) { while (i < run.T.length - 1 && run.T[i] < t) i++; const k = Math.min(1, Math.max(0, (t - run.T[i - 1]) / (run.T[i] - run.T[i - 1] || 1))), q = pointAt(route.pts, run.S[i - 1] + (run.S[i] - run.S[i - 1]) * k); g.push(q.x, height(q.x, q.z), q.z, Math.atan2(-q.dx, -q.dz)); } return Float32Array.from(g);
}
// all that is in a ride of a mountain: on: [{ route, runs, best }] the trails you rode, the one you rode first in front; off: [{ pts, len, drop, run }] what is on no map
export function foundIn(ways, routes, frame) {
  const on = new Map(), off = [], box = (P) => { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const p of P) { a = Math.min(a, p.x); b = Math.max(b, p.x); c = Math.min(c, p.z); d = Math.max(d, p.z); } return [a, b, c, d]; }, RB = routes.map((r) => box(r.pts));
  for (const way of ways) {
    const P = local(way, frame), B = box(P), M = REAL.NEAR, by = routes.filter((_, i) => RB[i][0] < B[1] + M && RB[i][1] > B[0] - M && RB[i][2] < B[3] + M && RB[i][3] > B[2] - M);
    for (const r of by) for (const run of timesOn(P, r)) { const o = on.get(r) || { route: r, runs: [], best: null }; o.runs.push(run); if (!o.best || run.secs < o.best.secs) o.best = run; on.set(r, o); }
    // what is left of it: on no trail for a good while
    const cells = new Map(), C = 20; for (const r of by) for (let s = 0; s <= r.len; s += 4) { const q = pointAt(r.pts, s), k = `${Math.floor(q.x / C)},${Math.floor(q.z / C)}`; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(q); }
    const there = (p) => { const x = Math.floor(p.x / C), z = Math.floor(p.z / C); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const q of cells.get(`${x + i},${z + j}`) || []) if (Math.hypot(q.x - p.x, q.z - p.z) < M) return true; return false; };
    let run = [], hits = 0; const cut = () => { const Q = run.slice(0, run.length - hits); run = []; hits = 0; if (Q.length < 5) return; const len = lengthOf(Q), drop = Q[0].e - Q[Q.length - 1].e; if (len < REAL.NEW || drop / len < REAL.MEAN) return; for (const q of parts(Q, len)) off.push(q); };
    for (const p of P) { if (there(p)) { if (run.length) { run.push(p); let d = 0; hits++; for (let i = run.length - 1; i > run.length - hits; i--) d += Math.hypot(run[i].x - run[i - 1].x, run[i].z - run[i - 1].z); if (d > 40) cut(); } } else { hits = 0; run.push(p); } } cut();
  }
  return { on: [...on.values()], off: twice(off) };
}
// no longer than a trail may be
function parts(Q, len) {
  const n = Math.ceil(len / (DRAWN.MAX - 100)), out = []; if (n < 2) return [{ pts: Q, len, drop: Q[0].e - Q[Q.length - 1].e }];
  let a = 0, gone = 0; for (let i = 1; i < Q.length; i++) { gone += Math.hypot(Q[i].x - Q[i - 1].x, Q[i].z - Q[i - 1].z); if (gone >= len / n || i === Q.length - 1) { const P = Q.slice(a, i + 1); if (P.length > 4 && gone > DRAWN.MIN) out.push({ pts: P, len: gone, drop: P[0].e - P[P.length - 1].e }); a = i; gone = 0; } } return out;
}
// a way ridden three times is one trail
function twice(off) {
  const out = []; for (const o of off) { const S = every(o.pts, 25), same = out.find((q) => { const T = every(q.pts, 12), near = S.filter((p) => T.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 22)).length; return near > S.length * 0.7; }); if (same) { same.n++; same.all.push(o.pts); } else out.push({ ...o, n: 1, all: [o.pts] }); } return out;
}
// one of those as a trail to build: a smooth line (the GPS shakes), and how hard it is. style 2: as it lies (src/drawn.js STYLES)
export function trailFrom(o, name, style = 2) { const P = laid(o.pts, 9), mean = o.drop / o.len; let steep = 0; const E = o.pts, s = [0]; for (let i = 1; i < E.length; i++) s.push(s[i - 1] + Math.hypot(E[i].x - E[i - 1].x, E[i].z - E[i - 1].z)); for (let i = 0, j = 0; i < E.length; i++) { while (j < E.length - 1 && s[j] - s[i] < 60) j++; if (s[j] - s[i] >= 50) steep = Math.max(steep, (E[i].e - E[j].e) / (s[j] - s[i])); } return { line: P, name, style, grade: gradeOf(100 * mean + 30 * steep), down: true }; }

// ---- kept in this browser ----
// the ways down in a few kilobytes: every few metres a point
export function packRide(ride, ways) {
  const b = [], put = (v) => { let z = v < 0 ? -2 * v - 1 : 2 * v; do { b.push(z % 128 + (z > 127 ? 128 : 0)); z = Math.floor(z / 128); } while (z > 0); }; put(ways.length); let la = 0, lo = 0, t = Math.floor(ride.at || 0) * 2, e = 0; put(t);
  for (const w of ways) { const P = []; for (const p of w.pts) { const q = P[P.length - 1]; if (!q || p === w.pts[w.pts.length - 1] || apart(p, q) >= REAL.THIN[0] || p.t - q.t >= REAL.THIN[1]) P.push(p); } const timed = P.every((p) => Number.isFinite(p.t)); put(P.length); put(timed ? 1 : 0); for (const p of P) { const x = Math.round(p.lat / DRAWN.UNIT * 2), y = Math.round(p.lon / DRAWN.UNIT * 2), h = Math.round(p.e), c = timed ? Math.round(p.t * 2) : t; put(x - la); put(y - lo); put(h - e); put(c - t); la = x; lo = y; e = h; t = c; } } return toText(b);
}
export function unpackRide(text) {
  const b = typeof text === 'string' && text.length < 2e6 ? toBytes(text) : null; if (!b) return null; let i = 0; const get = () => { let z = 0, k = 1; for (;;) { if (i >= b.length) throw 0; const v = b[i++]; z += (v & 127) * k; if (v < 128) break; k *= 128; } return z % 2 ? -(z + 1) / 2 : z / 2; };
  try { const n = get(), ways = []; let la = 0, lo = 0, t = get(), e = 0; for (let k = 0; k < n; k++) { const m = get(), timed = get(), pts = []; for (let j = 0; j < m; j++) { la += get(); lo += get(); e += get(); t += get(); pts.push({ lat: la * DRAWN.UNIT / 2, lon: lo * DRAWN.UNIT / 2, e, t: timed ? t / 2 : NaN }); } let len = 0; for (let j = 1; j < m; j++) len += apart(pts[j - 1], pts[j]); ways.push({ pts, len, drop: pts[0].e - pts[m - 1].e, secs: pts[m - 1].t - pts[0].t }); } return ways; } catch { return null; }
}
const BOOK = 'dirtline:rides';
export class RideBook {
  constructor(store = globalThis.localStorage) { this.s = store; }
  get all() { try { return JSON.parse(this.s.getItem(BOOK) || '[]').filter((r) => r && typeof r.id === 'string' && typeof r.w === 'string' && Number.isFinite(r.lat) && Number.isFinite(r.lon)).map((r) => ({ ...r, name: nameOf(r.name), place: r.place ? nameOf(r.place) : '' })); } catch { return []; } }
  // the newest first; when there is no room, the oldest go
  put(list) { for (let L = list.slice(0, REAL.KEEP); ; L = L.slice(0, -1)) try { this.s.setItem(BOOK, JSON.stringify(L)); return L.length > 0 || !list.length; } catch { if (!L.length) return false; } }
  add(r) { return this.put([r, ...this.all.filter((o) => o.id !== r.id)]); }
  drop(id) { return this.put(this.all.filter((o) => o.id !== id)); }
}
// what the book keeps of it: { id, name, at, lat, lon, place, n (ways down), drop, w }, or null: nowhere does it go down
export function entry(ride, place = '') {
  const ways = waysDown(ride.legs), hub = hubOf(ways); if (!hub) return null; const w = packRide(ride, ways); return { id: `ride-${(hashStr(w) >>> 0).toString(36)}`, name: ride.name, at: ride.at, lat: hub.lat, lon: hub.lon, place, n: ways.length, drop: Math.round(ways.reduce((s, o) => s + o.drop, 0)), w };
}
