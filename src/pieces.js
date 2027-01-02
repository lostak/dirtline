// What you put on a trail of your own, piece by piece (src/drawn.js, the style "Custom"): which pieces there are, how much of the trail
// each takes, whether one fits where you want it and what it is then in the world. A piece is { k: which, size: 0..2, s: m along the trail
// of its middle }, and that is all a link has to carry: everybody builds the same from it. The berms in the bends come by themselves, and
// make room for what you put there. Pure (tests/pieces.accuracy.test.js); the buttons are in src/maker.js, the trail's own in src/trails.js.
import { pointAt, turnAt, bermAt, apexes, woodKind, GAP } from './trails.js';
import { DROP, shape } from './drops.js';
import { wallOf } from './wallride.js';
import { lay, sharpest, deckAlong, resolveDeck, LADDERS } from './ladders.js';
import { SEESAW, sawOn, resolveSaw } from './seesaw.js';
import { LOGS, logOn, resolveLog } from './logs.js';

// icon: how it looks from the side, in a box of 24 by 24
export const PIECES = [
  { id: 'jump', label: 'Jump', sizes: [0.9, 1.5, 2.2], icon: 'M2 19C6 19 7 9 8 9h8c1 0 2 10 6 10' },          // m high
  { id: 'gap', label: 'Gap', sizes: [1.1, 1.6, 2.1], icon: 'M1 19C5 19 7 9 8 9l1 9h6l1-9c1 0 3 10 7 10' },     // m high
  { id: 'rollers', label: 'Rollers', sizes: [2, 3, 5], icon: 'M1 17c2 0 2-6 4-6s2 6 4 6 2-6 4-6 2 6 4 6 2-6 4-6 2 6 2 6' },   // how many
  { id: 'drop', label: 'Drop', sizes: [0.01, 0.5, 1], icon: 'M2 8h10v9c4 0 6 2 10 3' },                       // how high it would like to be (src/drops.js)
  { id: 'wall', label: 'Wall', sizes: [0, 0.5, 1], icon: 'M3 20c9 0 15-5 17-16M8 19l-2-4M13 17l-3-5M17 12l-5-3' },   // how high (src/wallride.js)
  { id: 'bridge', label: 'Bridge', sizes: [8, 16, 28], icon: 'M1 18l5-7h12l5 7M7 11v8M12 11v8M17 11v8' },     // m long between its ramps
  { id: 'log', label: 'Log', sizes: [8, 10.5, 13], icon: 'M3 15a3 3 0 1 0 6 0a3 3 0 1 0-6 0M6 12h13a3 3 0 0 1 0 6H6' },   // m long
  { id: 'saw', label: 'See-saw', sizes: [1], icon: 'M2 17L22 9M12 13l-3 6h6z' },
  { id: 'kicker', label: 'Kicker', sizes: [2.2, 2.6, 3], icon: 'M1 19c5 0 7-5 7-12h3c3 0 5 12 12 12' },         // m high: a steep lip and a long landing, for tricks
];
export const KIND = Object.fromEntries(PIECES.map((p, i) => [p.id, i]));
export const BUILT = {
  MOST: 60,                    // on one trail
  END: 12,                     // m from either end of it
  ROOM: 4, RUN: 4,             // m between two; and so many more for each metre of height, after what you land from
  TURN: 0.35,                  // rad a trail may bend from 6 m before to 6 m after what you jump
  ROLLER: [0.55, 6, 6.4],      // m: how high one is, how long, from one to the next
  BRIDGE: [0.62, 0.72],        // m: how high, from its middle to its edge
  WALL: 7, BEND: 14,           // m: half of what a wall takes of the trail; how far off a bend may be for a wall to go to it
  TOWN: 1.35,                  // m: half as wide as a lane leaves room for
  SNAP: 24,                    // m along the trail that a piece looks for a place where it fits
  FILL: [14, 34],              // m between two of those that come by themselves
};
const B = BUILT, id = (p) => PIECES[p.k].id, sizeOf = (p) => { const S = PIECES[p.k].sizes; return S[Math.min(S.length - 1, p.size)]; };
const highOf = (p) => (id(p) === 'jump' || id(p) === 'gap' || id(p) === 'kicker' ? sizeOf(p) : id(p) === 'drop' ? 1.2 : 0);
// a kicker of h m: its lip, the flat behind it, its landing (m). At speed a quarter longer in the air than a jump of its height
export const kickerOf = (h) => ({ ramp: h * 1.5, deck: 1.4 + h * 1.15, land: h * 3.4 }), kickerLong = (h) => { const k = kickerOf(h); return k.ramp + k.deck + k.land; };
const rampOf = (h) => Math.max(3.4, h * 2.75), deckOf = (p) => (id(p) === 'gap' ? 1.6 + sizeOf(p) * 1.25 : 1 + sizeOf(p) * 0.95), bridgeRamp = () => LADDERS.RAMP[0] + LADDERS.RAMP[1] * B.BRIDGE[0];
// m of the trail to either side of its middle that it takes
export function halfOf(p) {
  switch (id(p)) {
    case 'jump': case 'gap': return rampOf(sizeOf(p)) + deckOf(p) / 2;
    case 'kicker': return kickerLong(sizeOf(p)) / 2;
    case 'rollers': return ((sizeOf(p) - 1) * B.ROLLER[2] + B.ROLLER[1]) / 2;
    case 'drop': return DROP.ROOM;
    case 'wall': return B.WALL;
    case 'bridge': return sizeOf(p) / 2 + bridgeRamp();
    case 'log': return sizeOf(p) / 2 + LOGS.RAMP;
    default: return SEESAW.LONG / 2;
  }
}
// as one text, in a trail's tags, and back
export const piecesText = (P) => P.map((p) => `${p.k}.${p.size}.${p.s}`).join(' ');
export const piecesFrom = (s) => String(s || '').split(' ').filter(Boolean).map((q) => { const [k, size, m] = q.split('.').map(Number); return { k, size, s: m }; }).filter((p) => PIECES[p.k] && p.size >= 0 && p.size < 3 && Number.isFinite(p.s)).slice(0, B.MOST);

// ---- in the world ----
// what src/trails.js planFeatures builds of them (t.own: the trail's pieces); the walls are its berms' (wallAmong)
export function ownFeatures(t) {
  const out = []; let tables = 0; const town = !!t.lane, W = (w) => (town ? BUILT.TOWN : w);   // (on a town's stone everything is of planks: src/city.js)
  for (const p of t.own) {
    const kind = id(p), at = pointAt(t.pts, p.s), put = (f, q = at) => out.push(Object.assign(f, { ...(town && { town }), x: q.x, z: q.z, dx: q.dx, dz: q.dz, trail: t.id }));
    if (kind === 'jump' || kind === 'gap') {
      const h = sizeOf(p), ramp = rampOf(h), deck = deckOf(p), wood = town ? 1 : woodKind(t.id, tables++), gap = kind === 'gap';
      put({ kind: 'table', h, ramp, len: 2 * ramp + deck, halfW: W(1.9), wood: gap && wood === 1 ? 0 : wood, gap: gap ? Math.min(GAP.DEEP * h, GAP.STEEP * (deck - 2 * GAP.LIP) / Math.PI) : 0 });
    } else if (kind === 'kicker') { const h = sizeOf(p), K = kickerOf(h); put({ kind: 'table', h, ramp: K.ramp, land: K.land, len: kickerLong(h), halfW: 2, wood: 0, gap: 0 });
    } else if (kind === 'rollers') { const n = sizeOf(p); for (let i = 0; i < n; i++) put({ kind: 'roller', h: B.ROLLER[0], len: B.ROLLER[1], halfW: 1.5 }, pointAt(t.pts, p.s + (i - (n - 1) / 2) * B.ROLLER[2])); } else if (kind === 'drop') put({ kind: 'roller', h: 0.5, len: 6, halfW: W(1.5), ...(town && { wood: 1 }), step: Math.max(0.001, sizeOf(p)) });
  }
  return out;
}
// the wall that is to stand in the bend whose sharpest point is s m along: its size, or null. others: is something in the way of a berm there?
export const wallAmong = (t, s) => { const p = t.own.find((q) => id(q) === 'wall' && Math.abs(q.s - s) < 3); return p ? sizeOf(p) : null; };
export const inTheWay = (t, s, half) => t.own.some((p) => id(p) !== 'wall' && Math.abs(p.s - s) < halfOf(p) + half + 1);
// a wall as high as size (0..1) out of the berm f, or null: that bend doesn't take one. m0: m along the trail of f's middle
export const wallFrom = (t, f, m0, size) => wallOf(f, 0, (q) => (q.endsWith('h') ? size : 0), (m) => pointAt(t.pts, m0 + m));
// the decks: bridges of planks, logs and see-saws (as src/bridges.js keeps them)
export function ownDecks(trails) {
  const out = []; for (const t of trails) if (t.own) for (const p of t.own) { const d = deckOn(t, p); if (d) out.push(d); } return out;
}
function deckOn(t, p) {
  const kind = id(p), a = p.s - halfOf(p);
  if (kind === 'bridge') return deckAlong(lay(t.pts, a, p.s + halfOf(p), t.len), { hw: B.BRIDGE[1], high: B.BRIDGE[0], ramp: bridgeRamp(), trail: t.name || null, id: t.id, ladder: true, ragged: LADDERS.RAGGED });
  if (kind === 'log') return logOn(t, a, sizeOf(p), p.s % 2 ? 1 : -1, p.s % 4 < 2); return kind === 'saw' ? sawOn(t, a) : null;
}

// ---- does it fit? ----
export const WHY = {
  ends: 'Too close to the start or the end.', close: 'Too close to another piece.', bend: 'The trail bends too much there.', straight: 'A wall needs a bend. Put it in a corner.',
  drop: 'A drop needs a steady slope, neither flat nor very steep.', rough: 'The ground is too steep or too rough there.', many: 'That is as much as one trail holds.', trail: 'Another trail is in the way there.', creek: 'A creek runs there. It gets a bridge by itself.',
};
const roomAfter = (p) => B.ROOM + B.RUN * highOf(p);
// why p can't stand on t beside the others, or ''. at: { ground(x, z): m (NaN: not known), other(x, z, r): is another trail within r m, creek(x, z): and a creek right by }, or nothing of the land is asked
export function fits(t, p, others, at = null) {
  const kind = id(p), half = halfOf(p), a = p.s - half, b = p.s + half; if (a < B.END || b > t.len - B.END) return 'ends'; if (others.length >= B.MOST) return 'many';
  for (const o of others) { const [u, v] = o.s < p.s ? [o, p] : [p, o]; if (v.s - halfOf(v) < u.s + halfOf(u) + roomAfter(u)) return 'close'; }
  // (a berm is built only where nothing else has its middle within 14 m: src/trails.js)
  const m = pointAt(t.pts, p.s), ground = at && ((x, z) => at.ground(x, z)), base = ground && ((x, z) => { const y = ground(x, z); return Number.isFinite(y) ? y : null; });
  // (what stands in another trail's way is not built either: src/trails.js blocking)
  if (at && at.creek) for (let q = -half; q <= half; q += 2) { const e = pointAt(t.pts, p.s + q); if (at.creek(e.x, e.z)) return 'creek'; }
  if (at && at.other && PIECES[p.k].id !== 'log') for (let q = -half; q <= half; q += 2) { const e = pointAt(t.pts, p.s + q); if (at.other(e.x, e.z, LADDERS.APART)) return 'trail'; }
  if (kind === 'wall') { const c = bendAt(t, p.s); if (!c || c.s !== p.s) return 'straight'; if (others.some((o) => near(t, o, m, 14.5))) return 'close'; return ''; }
  if (others.some((o) => id(o) === 'wall' && near(t, p, pointAt(t.pts, o.s), 14.5))) return 'close';
  if (kind === 'jump' || kind === 'gap' || kind === 'kicker') { for (const q of [-half, 0, half]) if (turnAt(t.pts, p.s + q) >= B.TURN) return 'bend'; if (turnOver(t, a, b) >= B.TURN * 1.4) return 'bend'; }
  if (kind === 'rollers') { for (let s = a; s <= b; s += 3) if (turnAt(t.pts, s) >= B.TURN * 1.5) return 'bend'; }
  if (kind === 'drop') {
    if (!runsStraight(t, p.s)) return 'bend'; if (!ground) return '';
    const f = ownFeatures({ ...t, own: [p] })[0], d = shape(f, ground); if (!d || Object.values(d).some((v) => Number.isNaN(v))) return 'drop';
  }
  if (kind === 'bridge' && sharpest(lay(t.pts, a, b, t.len)) >= 1 / LADDERS.BEND) return 'bend'; if (kind === 'saw' && sharpest(lay(t.pts, a - SEESAW.RUN, b + SEESAW.RUN, t.len)) > SEESAW.STRAIGHT) return 'bend';
  if (kind === 'bridge' || kind === 'log' || kind === 'saw') {
    const d = deckOn(t, p); if (!d) return 'bend'; if (!at) return ''; if (kind === 'log' && at.other && d.path.some((q) => at.other(q.x, q.z, 2.6))) return 'trail';
    const ok = kind === 'bridge' ? resolveDeck(d, base) : kind === 'log' ? resolveLog(d, base) : resolveSaw(d, base); if (!ok || d.none) return 'rough';
  }
  return '';
}
// does the middle of anything that p is built of come within r m of m?
function near(t, p, m, r) { const S = id(p) === 'rollers' ? Array.from({ length: sizeOf(p) }, (_, i) => p.s + (i - (sizeOf(p) - 1) / 2) * B.ROLLER[2]) : [p.s]; return S.some((s) => { const q = pointAt(t.pts, s); return Math.hypot(q.x - m.x, q.z - m.z) < r; }); }
// how far the trail turns in all from a to b, rad
function turnOver(t, a, b) { const p = pointAt(t.pts, a + 0.5), q = pointAt(t.pts, b - 0.5); return Math.abs(Math.atan2(p.dx * q.dz - p.dz * q.dx, p.dx * q.dx + p.dz * q.dz)); }
function runsStraight(t, s) {
  const p = pointAt(t.pts, s), a = pointAt(t.pts, s - 4), b = pointAt(t.pts, s + 4), L = Math.hypot(b.x - a.x, b.z - a.z); if (!(L > 7.5)) return false; const dx = (b.x - a.x) / L, dz = (b.z - a.z) / L;
  for (let m = -DROP.ROOM; m <= DROP.ROOM; m += 2.5) { const q = pointAt(t.pts, s + m), x = q.x - p.x, z = q.z - p.z; if (Math.abs(x * dz - z * dx) > DROP.BEND[0] + DROP.BEND[1] * Math.abs(m) || Math.abs(x * dx + z * dz - m) > 1.5) return false; } return true;
}
// the bend nearest to s, within BEND m, that takes a wall: { s: its sharpest point (a whole metre, as a code tells it) }, or null
export function bendAt(t, s) {
  let best = null; for (const [q, turn] of apexes(t)) { const m = Math.round(q), d = Math.abs(m - s); if (d > B.BEND || (best && d >= Math.abs(best.s - s))) continue; const f = bermAt(t, q, turn, () => 0.5); if (f && wallFrom(t, f, q, 0.5)) best = { s: m }; } return best;
}
// The place nearest to s where p fits: { p, why: '' }, or { p: null, why } with what is wrong where you wanted it
export function place(t, p, others, at = null, reach = B.SNAP) {
  const s0 = Math.round(p.s); if (id(p) === 'wall') { const c = bendAt(t, s0), q = c && { ...p, s: c.s }, why = q ? fits(t, q, others, at) : 'straight'; return why ? { p: null, why } : { p: q, why }; }
  let why = ''; for (let d = 0; d <= reach; d++) for (const s of d ? [s0 + d, s0 - d] : [s0]) { const q = { ...p, s }, w = fits(t, q, others, at); if (!w) return { p: q, why: '' }; why ||= w; } return { p: null, why };
}
// those of P that (still) fit on t, in their order along it; the others are moved a little if that helps
export function refit(t, P, at = null, reach = 8) { const out = []; for (const p of P) { const q = place(t, { ...p, s: Math.max(0, Math.min(t.len, p.s)) }, out, at, reach).p; if (q) out.push(q); } return out.sort((a, b) => a.s - b.s); }

// A whole trail's worth of them, by luck r(): walls in some of the bends, and between them what fits, no two alike in a row; bigger ones the
// harder and the longer it gets (none of the biggest before you have any speed). grade: 0..3
export function filled(t, grade, r, at = null) {
  const out = [], put = (p, reach) => { const q = place(t, p, out, at, reach).p; if (q) out.push(q); return q; };
  for (const [s] of apexes(t)) if (r() < 0.45) put({ k: KIND.wall, size: Math.floor(r() * 3), s }, 0);
  const BAG = ['jump', 'jump', 'jump', 'gap', 'gap', 'rollers', 'rollers', 'drop', 'drop', 'bridge', 'log', 'saw', 'kicker']; let last = '';
  for (let s = 24; s < t.len - 24;) {
    const u = s / t.len, top = Math.min(s < 70 ? 1 : 2, Math.floor((grade + 1) * 0.55 + u * 1.2 + r() * 0.9)); let got = null;
    for (let j = 0; j < 5 && !got; j++) { const k = BAG[Math.floor(r() * BAG.length)]; if (k === last || (grade === 0 && (k === 'gap' || k === 'saw' || k === 'kicker'))) continue; const p = { k: KIND[k], size: PIECES[KIND[k]].sizes.length > 1 ? top : 0, s: 0 }; p.s = s + halfOf(p); got = put(p, 6); if (got) last = k; }
    s = (got ? got.s + halfOf(got) + roomAfter(got) * 0.5 : s) + B.FILL[0] + (B.FILL[1] - B.FILL[0]) * r() * (got ? 1 : 0.3);
  }
  return out.sort((a, b) => a.s - b.s);
}
