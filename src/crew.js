// Riding together. Everyone near the same mountain shares a public room (a ~10 km map cell, so it
// doesn't matter which pin or link you came in from); a crew is a private room behind a 6-letter
// invite code. Riders send where they are as lat/lon + altitude, so two riders whose games were
// started from different points still line up. Pure module: no DOM, no three.js.
import { Evening } from './gamenight.js';
import { MeshTransport, linkTone, linkLabel } from './net/mesh.js';
import { BIKE, Game, cleanGame } from './bikegame.js';
import { Jam, cleanJam, canJoinJam } from './jam.js';
import { Show, cleanShow, canJoinShow } from './slopestyle.js';
import { Fox, cleanFox, canJoinFox } from './foxtail.js';
import { HideSeek, cleanHide } from './hideseek.js';
import { GAME_RIDER, Slalom, cleanSlalom } from './slalom.js';
import { Dash, cleanDash } from './dash.js';
import { Relay, cleanRelay } from './relay.js';
import { cleanYou } from './person.js';
import { cleanIn, cleanMap, cleanName } from './wordfilter.js';
import { cleanBike } from './bikes.js';
import { cleanEnduro } from './enduro.js';
import { LIE } from './runs.js';
import { SPOT, cleanSpot, spotWords } from './spot.js';
import { FAR, cleanFar } from './farflag.js';
import { BOOK as TRAPS } from './radar.js';
import { decodeTrail } from './drawn.js';
import { BALL, packBall, cleanBall, cleanHit } from './snowball.js';
import { FIRE, packFire, cleanFire } from './campfire.js';
import { BAG, packBag, cleanBag } from './airbag.js';
import { PUMP as LOOPS, packPump, cleanPump, cleanLap } from './pumptrack.js';
import { NOTE, cleanNotes, cleanThanks } from './notes.js';
import { AGAIN, cleanAgain, packAgain } from './again.js';
import { GROUP, cleanPose, packPose } from './groupshot.js';
import { cleanLate, cleanPace, lates } from './fair.js';
import { OneSky, cleanSky } from './crewsky.js';
import { BEST, CrewBests, cleanBests, cleanKey, cleanSecs, packBests } from './crewbest.js';
import { DAY, CrewDay } from './crewday.js';
import { TRICKS, TrickSession, packTrick, unpackTrick, worthTelling, trickWords } from './tricks.js';

export const SEND_HZ = 6;            // while moving with someone close enough to draw you (free realtime quota: keep it lean)
export const FAR_HZ = 2;             // moving, but everyone else is too far away to draw you: a map dot is enough
export const IDLE_HZ = 1;            // standing still: just enough to stay visible
export const DIRECT_HZ = 15;         // moving, near, over a direct peer link (costs the relay nothing)
export const PLAN_MS = 150;          // no more words than that on a trail that is being drawn
export const TRAIL_MS = 2500;        // between two drawn trails told to a crew
export const DRAW_M = 1800;          // riders further than this are listed, not drawn
export const MAX_SHOWN = 24;         // nearest riders drawn; the rest only counted
export const CELL = 0.1;             // degrees per public room cell
export const EAR_M = 2000;           // also listen to neighbouring cells this close, so a cell line never splits riders
export const GROUP_LEAD = 15000;     // ms between calling a group run and the gate dropping
export const HEAL_MS = 20000;        // a room that has been reconnecting this long is rebuilt from scratch
export const AWAY_KEEP = 10 * 60000; // a rider who switched apps stays parked on the mountain this long
export const QUIET_MS = 12000;       // a rider who stops sending (and didn't say they were away) is hidden after this
export const LAY = 10000;             // ms a call can have lain about before it is read
export const CLOCK_TRUST = 2000;     // a group-run start time from a clock this close to ours is used as is
export const REACTIONS = ['🔥', '🙌', '👋', '🤙', '👏', '😮', '💀'];
// Quick chat: a fixed set (keys 1-6 while riding, or the Riders panel), so there's nothing to moderate.
// Only the number goes over the wire.
export const SAYINGS = ['Follow me', 'Wait up', 'Race you down?', 'Nice line!', 'Lift?', 'Watch this'];
const INVITE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function makeInvite(rng = Math.random) {
  let s = '';
  for (let i = 0; i < 6; i++) s += INVITE_ABC[Math.floor(rng() * INVITE_ABC.length)];
  return s;
}
export const cleanInvite = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
export const validInvite = (s) => /^[A-HJ-NP-Z2-9]{6}$/.test(s);

const PER = Math.round(1 / CELL);
export function cellOf(lat, lon) { return `${Math.floor(lat * PER + 1e-9)}_${Math.floor(lon * PER + 1e-9)}`; }
// Stay in the current cell until the rider is `margin` degrees past its edge (no flapping on a border).
export function cellFor(cur, lat, lon, margin = 0.01) {
  if (cur) {
    const [a, b] = cur.split('_').map(Number);
    if (lat >= a / PER - margin && lat < (a + 1) / PER + margin && lon >= b / PER - margin && lon < (b + 1) / PER + margin) return cur;
  }
  return cellOf(lat, lon);
}
export const roomFor = ({ cell, crew }) => (crew ? `crew-${crew}` : `pub-${cell}`);
// Metres from a point to the nearest edge of a cell (0 inside it).
export function cellDist(cell, lat, lon) {
  const [a, b] = cell.split('_').map(Number), c = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  return geoDist(lat, lon, c(lat, a / PER, (a + 1) / PER), c(lon, b / PER, (b + 1) / PER));
}
// Every cell within m metres of a point: 1 in the middle of a cell, 2 near an edge, up to 4 near a corner.
// Each rider SENDS only to their own cell and LISTENS to all of these, so two riders closer than m always
// hear each other (the other's own cell is within m of you), and no message is ever sent twice.
export function cellsNear(lat, lon, m = EAR_M) {
  const dLat = m / M_LAT, dLon = m / (M_LAT * Math.max(0.05, Math.cos(lat * Math.PI / 180))), out = new Set();
  for (const a of [lat - dLat, lat, lat + dLat]) for (const b of [lon - dLon, lon, lon + dLon]) out.add(cellOf(a, b));
  return [...out].filter((c) => cellDist(c, lat, lon) <= m);
}

const M_LAT = 111320;                 // metres per degree of latitude
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
const r7 = (v) => Math.round(v * 1e7) / 1e7;
// One rider's state, ~80 bytes of JSON: [t, lat, lon, alt, yaw, speed, pitch, lean, flags, crouch]
// then the finer pose [steer, suspension, crash spin, body lean fore/aft, skid, and in a manual how far the front is up, and a
// trick with the hands or feet (src/style.js packStyle)] as one
// small array, and
// during a timed run [run route tag, metres along the route, run clock s] for live race standings.
export const F_CRASH = 1, F_AIR = 2, F_LIFT = 4, F_RUN = 8, F_AWAY = 16;
export function encodeState(s, t) {
  return [Math.round(t), r7(s.lat), r7(s.lon), r2(s.y), r3(s.yaw), r1(s.speed || 0), r2(s.pitch || 0), r2(s.lean || 0),
    (s.crashed ? F_CRASH : 0) | (s.air ? F_AIR : 0) | (s.lift ? F_LIFT : 0) | (s.run ? F_RUN : 0) | (s.away ? F_AWAY : 0), r2(s.crouch || 0)]
    .concat([[r2(s.steer || 0), r2(s.susp || 0), r2(s.spin || 0), r2(s.fwd || 0), r1(s.skid || 0), ...(s.style > 0 ? [0, r2(s.style)] : Math.abs(s.up || 0) > 0.02 ? [r2(s.up)] : [])]], s.run && s.race ? [s.race.tag, r1(s.race.at), r2(s.race.t)] : []);
}
// a short tag for a route key, so race states don't carry the whole key
export function raceTag(key) { let h = 2166136261; for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % 1e6; }
export function decodeState(a) {
  if (!Array.isArray(a) || a.length < 9 || !a.slice(0, 8).every(Number.isFinite)) return null;
  const [t, lat, lon, y, yaw, speed, pitch, lean, fl, crouch, fine, tag, at, rt] = a;
  const f = Array.isArray(fine) && fine.length >= 5 && fine.every(Number.isFinite) ? fine : [0, 0, 0, 0, 0];
  const cl = (v, m) => Math.max(-m, Math.min(m, v));
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const race = (fl & F_RUN) && [tag, at, rt].every(Number.isFinite) && at >= 0 && rt >= 0 && rt < 3600 ? { tag, at, t: rt } : null;
  return { t, lat, lon, y, yaw, speed, pitch, lean, crashed: !!(fl & F_CRASH), air: !!(fl & F_AIR), lift: !!(fl & F_LIFT), run: !!(fl & F_RUN), away: !!(fl & F_AWAY), crouch: crouch || 0, race,
    steer: cl(f[0], 1.5), susp: cl(f[1], 0.5), spin: cl(f[2], 50), fwd: cl(f[3], 1), skid: cl(f[4], 5), up: Math.max(-0.6, cl(f[5] || 0, 1.2)), style: Math.max(0, cl(f[6] || 0, 6.99)) };
}

const lerp = (a, b, k) => a + (b - a) * k;
const wrap = (d) => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
// Hermite blend of value p1 → p2 with slopes m1, m2 (units per ms) over dt ms, at fraction k.
function herm(p1, p2, m1, m2, dt, k) {
  const k2 = k * k, k3 = k2 * k;
  return (2 * k3 - 3 * k2 + 1) * p1 + (k3 - 2 * k2 + k) * m1 * dt + (-2 * k3 + 3 * k2) * p2 + (k3 - k2) * m2 * dt;
}

// Remote riders are drawn a little in the past, so there is a later snapshot to blend towards. How
// far in the past adapts to each rider's connection: the gap between their snapshots plus the
// network's recent worst-case wobble, so a clean link shows them sooner than before and a jittery
// one never runs dry and freezes (one stall alone doesn't make it jittery: STALL). The path through the snapshots is a smooth curve (Hermite with
// slopes from the neighbours), not straight lines with corners. If snapshots stop coming the rider
// carries on along their last heading for a moment instead of stopping dead, and when the next
// snapshot lands the difference is eased out over a few frames instead of snapping. Teleports
// (Ride to, a new trail) jump straight there. A bike goes on for a moment as it went, round its bend or through the air, so they are
// drawn LEAD ms nearer to where they are now than a snapshot to blend towards would allow.
export const DELAY = 260;             // starting delay before a rider's connection has been measured
export const LEAD = 60, MIN_DELAY = 40, MAX_DELAY = 750;
export const EXTRAP = 450;            // ms a rider keeps coasting with no fresh snapshot
export const ROLL = 400;              // ... then comes to rest over this long, no dead stop
export const coasted = (ms, full = EXTRAP, roll = ROLL) => { if (ms <= full) return ms; const u = Math.min(1, (ms - full) / roll); return full + roll * (u - u * u / 2); };
// A rider on a trail goes on along it: where it goes is known, so they may for longer, and the bend they were in gives way to it
export const ALONG = { EXTRAP: 800, ROLL: 700, FROM: 60, FULL: 320 };   // ms
const TURNS = 0.6, FALL = 9.81 / 2e6;  // rad a coasting rider turns at most; m per ms squared, half of what falling takes
export const SNAP_MS = 90;            // faster than this (m/s) between two snapshots = a teleport
const EASE = 140;                     // ms time constant for easing out a correction
export const WOB_TAU = 4000;          // ms for the measured wobble to settle back after a late snapshot
// One stall (the phone froze for a second loading land, a train went through a tunnel) is not a bad connection: everything
// held up by it lands at once, and the rider is on time again. It counts for LONE ms at most. A second one within AGAIN ms
// is a pattern, and then the delay covers them both. BURST: ms from the first late snapshot within which the others that
// the same stall held up land; one that is late after that is late for its own reasons
export const STALL = { LONE: 120, AGAIN: 10000, BURST: 150 };
const BUF = 32;
// how they sit on the bike: from one snapshot to the next, and a little (LEAN_ON ms) past the last; a correction of it is eased out like one of their place
const POSE = ['pitch', 'lean', 'crouch', 'steer', 'susp', 'fwd', 'up'], LEAN_ON = 70, bent = (a, b, k) => { const o = {}; for (const q of POSE) o[q] = lerp(a[q] || 0, b[q] || 0, k); return o; };
export class Interp {
  constructor() {
    this.buf = []; this.hops = 0; this.trips = []; this.off = null; this.lastAt = 0; this.gap = 1000 / 6; this.wob = 40;
    this.floor = null;                                   // (lat, lon) -> how high the ground is there, or NaN: where a flight ends that nobody has told us the end of
    this.on = {};                                        // (what `way` said of the last snapshot)
    this.way = null;                                     // (lat, lon, yaw) -> m -> { x, z, yaw } how they have moved and turned after so many metres of the trail they are on, or null
    this.stall = null; this.before = null;               // the last two stalls { at (first snapshot of it), w }
    this.rt = null; this.lastNow = 0; this.err = { x: 0, y: 0, z: 0, yaw: 0 }; this.offs = {}; this.o = null;
  }
  // how far our clock is ahead of the sender's, ms: the quickest of the last few trips; null: not enough heard yet
  get ahead() { return this.trips.length < 4 ? null : Math.min(...this.trips); }
  // Snapshot t is on the sender's clock; at is when it arrived on ours (defaults to t: same clock).
  push(s, at = s.t) {
    const b = this.buf, last = b[b.length - 1];
    if (last && s.t <= last.t) return false;             // late or repeated: already past it
    if (!this.o) this.o = { lat: s.lat, lon: s.lon, kx: M_LAT * Math.max(0.05, Math.cos(s.lat * Math.PI / 180)) };
    const q = { ...s, x: (s.lon - this.o.lon) * this.o.kx, z: (s.lat - this.o.lat) * M_LAT };
    // where the rider was being drawn just before this snapshot changed the path
    const pre = this.rt != null && b.length ? this.raw(this.rt) : null;
    // clock: the quickest trip seen so far marks the two clocks' offset; let it creep so drift is followed
    const tr = at - s.t; this.trips.push(tr); if (this.trips.length > BUF) this.trips.shift();
    if (this.off == null) this.off = tr;
    else { this.off = Math.min(tr, this.off + Math.max(0, at - this.lastAt) * 0.0005); }
    const w = tr - this.off;                              // how late this one was, ms
    // jumps up at once, settles slowly: over seconds of wall time, not a count of snapshots, so a rider
    // sending 15 a second over a direct link keeps as much slack for a hitch as one sending 6 over the relay
    const k = 1 - Math.exp(-Math.max(0, at - this.lastAt) / WOB_TAU);
    const late = this.lateness(w, at);
    this.wob = late > this.wob ? late : this.wob + (Math.min(w, this.wob) - this.wob) * k;
    if (last) { const g = s.t - last.t; if (g < 600) this.gap += (g - this.gap) * 0.25; }
    this.lastAt = at;
    if (last && !(s.lift && last.lift) && Math.hypot(q.x - last.x, q.z - last.z, q.y - last.y) > SNAP_MS * Math.max(s.t - last.t, 100) / 1000) {
      this.hops++; b.length = 0;                          // teleported (a long lift can run faster than that): nothing to blend from
      this.err = { x: 0, y: 0, z: 0, yaw: 0 }; this.offs = {}; this.rt = null;
    }
    b.push(q); if (b.length > BUF) b.shift();
    if (pre && this.rt != null) {
      const post = this.raw(this.rt), e = this.err;
      e.x += pre.x - post.x; e.y += pre.y - post.y; e.z += pre.z - post.z; e.yaw = wrap(e.yaw + wrap(pre.yaw - post.yaw)); for (const q of POSE) this.offs[q] = (this.offs[q] || 0) + (pre[q] || 0) - (post[q] || 0);
    }
    return true;
  }
  // how much of a snapshot's lateness w (ms) the delay has to allow for
  lateness(w, at) {
    if (w <= Math.max(this.wob, STALL.LONE)) return w;
    const S = this.stall;
    if (S && at - S.at < STALL.BURST) S.w = Math.max(S.w, w);
    else { this.before = S; this.stall = { at, w }; }
    const B = this.before;
    return B && at - B.at < STALL.AGAIN ? Math.min(w, B.w) : STALL.LONE;
  }
  get delay() { return Math.min(MAX_DELAY, Math.max(MIN_DELAY, this.gap + this.wob + 25 - LEAD)); }
  // the bare curve at sender time t, in local metres
  raw(t) {
    const b = this.buf, n = b.length;
    if (n === 1 || t <= b[0].t) return b[0];
    const L = b[n - 1];
    if (t >= L.t) {
      // coasting: carry on at the last velocity for a moment, then hold
      if (n < 2 || L.crashed || L.away) return L;
      const P = b[n - 2], dt = L.t - P.t || 1, e = coasted(t - L.t), fly = L.air && !L.lift;
      // on round the bend they are in (z runs north here, and yaw grows to the left; the last two spots say how fast they turn; TURNS rad at the most), and through the air as anything falls
      const w = fly ? 0 : wrap(L.yaw - P.yaw) / dt, on = Math.max(-TURNS, Math.min(TURNS, w * e)), a = on / 2 + Math.max(-TURNS, Math.min(TURNS, w * dt)) / 2, k = Math.abs(on) > 1e-3 ? Math.sin(on / 2) / (on / 2) : 1;
      const vx = (L.x - P.x) / dt, vz = (L.z - P.z) / dt, c = Math.cos(a) * k * e, q = Math.sin(a) * k * e;
      let x = L.x + vx * c - vz * q, z = L.z + vz * c + vx * q, y = L.y + (L.y - P.y) / dt * e - (fly ? FALL * e * (e + (P.air ? dt : 0)) : 0);
      const way = !fly && !L.lift && this.way ? (this.on.L === L ? this.on.way : (this.on = { L, way: this.way(L.lat, L.lon, L.yaw) }).way) : null;
      if (way) {
        const ms = t - L.t, far = coasted(ms, ALONG.EXTRAP, ALONG.ROLL), g = way(Math.hypot(vx, vz) * far), u = Math.min(1, Math.max(0, (ms - ALONG.FROM) / (ALONG.FULL - ALONG.FROM))), m = u * u * (3 - 2 * u), at = (x1, z1) => (this.floor ? this.floor(this.o.lat + z1 / M_LAT, this.o.lon + x1 / this.o.kx) : NaN);
        x += (L.x + g.x - x) * m; z += (L.z + g.z - z) * m; const h = at(x, z) - at(L.x, L.z); y = Number.isFinite(h) ? y + (L.y + h - y) * m : y;   // (over the ground there, where we have it)
        return { ...L, ...bent(P, L, 1 + Math.min(ms, LEAN_ON) / dt), x, z, y, yaw: L.yaw + on * (1 - m) + g.yaw * m };
      }
      const land = fly && this.floor ? this.floor(this.o.lat + z / M_LAT, this.o.lon + x / this.o.kx) : NaN;   // (down to the ground, and no further)
      const B = bent(P, L, 1 + Math.min(t - L.t, LEAN_ON) / dt); return y < land ? { ...L, ...B, x, z, y: land, yaw: L.yaw + on, air: false } : { ...L, ...B, x, z, y, yaw: L.yaw + on };
    }
    let i = n - 2; while (i > 0 && b[i].t > t) i--;
    const p0 = b[i - 1] || b[i], p1 = b[i], p2 = b[i + 1], p3 = b[i + 2] || p2;
    const dt = p2.t - p1.t, k = (t - p1.t) / dt;
    const slope = (key, a, c) => (c[key] - a[key]) / ((c.t - a.t) || 1);
    const o = { ...(k < 0.5 ? p1 : p2) };                 // flags from the nearer snapshot
    for (const key of ['x', 'y', 'z']) o[key] = herm(p1[key], p2[key], slope(key, p0, p2), slope(key, p1, p3), dt, k);
    // in the air from one to the other: the arc there is between the two, whatever they did before the lip or after they came down
    if (p1.air && p2.air && !p1.lift) o.y = lerp(p1.y, p2.y, k) + FALL * dt * dt * k * (1 - k);
    // yaw: unwrap the four around p1 so the curve never spins the long way round
    const y1 = p1.yaw, y0 = y1 - wrap(y1 - p0.yaw), y2 = y1 + wrap(p2.yaw - y1), y3 = y2 + wrap(p3.yaw - p2.yaw);
    o.yaw = herm(y1, y2, (y2 - y0) / ((p2.t - p0.t) || 1), (y3 - y1) / ((p3.t - p1.t) || 1), dt, k);
    for (const key of ['spin', 'skid']) o[key] = lerp(p1[key] || 0, p2[key] || 0, k); Object.assign(o, bent(p1, p2, k));
    return o;
  }
  // The pose to draw at local time now.
  sample(now) {
    const b = this.buf; if (!b.length) return null;
    const target = now - this.off - this.delay;
    if (this.rt == null || Math.abs(target - this.rt) > 1500) this.rt = target;
    else {
      // follow the target delay by running this rider's clock up to 8% fast or slow: no time jumps
      const el = Math.max(0, now - this.lastNow), next = this.rt + el, d = target - next;
      this.rt = next + Math.max(-0.08 * el, Math.min(0.08 * el, d));
      // ease the correction out, but no faster than about a third of the rider's speed (plus a share of
      // the error itself): a catch-up after a stall glides in instead of lurching forward, and a pull
      // back never makes a moving rider look like they braked to a crawl (a jump > 25 m snaps)
      const e = this.err, f = Math.exp(-el / EASE), L = this.buf[this.buf.length - 1];
      const mag = Math.hypot(e.x, e.y, e.z), cut = mag * (1 - f), cap = (1.5 + 0.35 * Math.abs(L.speed || 0) + 0.4 * mag) * el / 1000;
      const k = mag > 25 ? f : mag > 0 ? 1 - Math.min(cut, cap) / mag : 1;
      e.x *= k; e.y *= k; e.z *= k; e.yaw *= f; for (const q in this.offs) this.offs[q] *= f;
    }
    this.lastNow = now;
    const r = this.raw(this.rt), e = this.err, o = this.o;
    const x = r.x + e.x, z = r.z + e.z;
    const sat = {}; for (const q of POSE) sat[q] = (r[q] || 0) + (this.offs[q] || 0);
    return { ...r, ...sat, lat: o.lat + z / M_LAT, lon: o.lon + x / o.kx, y: r.y + e.y, yaw: wrap(r.yaw + e.yaw), stale: this.rt - b[b.length - 1].t, lag: Math.max(0, now - this.off - this.rt) };   // lag: ms, how far in the past this is
  }
  // where they are about now, not where they are drawn: carried on from the last snapshot to this moment (src/foxtail.js)
  atNow(now) { if (!this.buf.length) return null; const r = this.raw(now - this.off), o = this.o; return { ...r, lat: o.lat + r.z / M_LAT, lon: o.lon + r.x / o.kx }; }
  // newest known spot, for distances
  get latest() { const b = this.buf; return b.length ? b[b.length - 1] : null; }
}

// Height to draw a grounded remote rider at: the local ground when it is close to the height they
// sent (the two games may have slightly different terrain detail loaded), else what they sent (our
// ground there isn't loaded, or they're on a feature we don't have). The switch between the two is
// eased so landing or leaving a lift doesn't pop. st keeps the easing state per rider.
export const FIT_M = 6;
export function groundFit(st, sentY, groundY, dt) {
  const use = Number.isFinite(groundY) && Math.abs(groundY - sentY) < FIT_M;
  const want = use ? groundY - sentY : 0;
  st.fit = st.fit == null ? want : st.fit + (want - st.fit) * Math.min(1, dt * 8);
  return sentY + st.fit;
}

// rough ground distance in metres between two lat/lon points (fine at riding scales)
export function geoDist(aLat, aLon, bLat, bLon) {
  const kx = M_LAT * Math.cos(((aLat + bLat) / 2) * Math.PI / 180);
  return Math.hypot((bLon - aLon) * kx, (bLat - aLat) * M_LAT);
}

// me: { id, name, frame, jersey }. makeTransport() gives a fresh transport per room.
// A finished rider's line travels with their time (about 6 bytes per 0.2 s: a 3 minute run is ~7 kB,
// far under the 256 kB broadcast limit, and sent only at the finish). Anything odd is dropped.
export const GHOST_MAX = 16000;
const GHOST_RE = /^-?\d{1,3}\.\d+,-?\d{1,3}\.\d+\|[A-Za-z0-9_-]+$/;
export function cleanGhost(g) { return typeof g === 'string' && g.length <= GHOST_MAX && GHOST_RE.test(g) ? g : null; }
const GREET_MS = 2500;
const finMsg = (key, r) => ({ type: 'fin', key, time: r.time, ...(r.ghost && { g: r.ghost }), ...(r.late && { o: r.late }) });

export class Crew {
  constructor(makeTransport, me, opts = {}) {
    this.makeTransport = makeTransport; this.me = { ...me };
    this.clock = opts.clock || (() => performance.now());
    this.now = opts.now || (() => Date.now());
    this.onChange = opts.onChange || (() => {});
    this.peers = new Map();          // id → { id, name, frame, jersey, interp, offset }
    this.feed = [];                  // { name, text, kind, at }
    this.tricks = new TrickSession(); // points for what everyone here landed (src/tricks.js)
    this.mineNow = opts.mineNow || (() => {});   // your own times are looked up before a friend's are held against them
    this.best = new CrewBests(opts.friends, this.me.id);     // who is fastest on each trail (src/crewbest.js)
    this.sky = new OneSky();         // the light and season a private crew rides in (src/crewsky.js)
    this.day = opts.day || new CrewDay(); // what everyone did while riding together, for the day's card (src/crewday.js)
    this.bike = null;                // a game of B-I-K-E or a trick jam: { s: how it stands, host: who runs it, ends, heard: clock times, game: Game when we run it }
    this.group = null;               // { key, name, at, by, byId, results: Map id → { name, time } , joined }
    this.cell = null; this.crew = null; this.room = null; this.t = null;
    this.lastSend = 0; this.lastMoved = 0; this.joining = null;
    this.status = 'off';             // off | joining | live | reconnecting
    this.downSince = 0; this.away = false; this.lastState = null; this.hops = 0; this.known = new Set(); this.knownUntil = 0; this.asked = new Map(); this.linkKept = new Set();
    this.evening = new Evening(this);
    this.later = opts.later || ((fn, ms) => setTimeout(fn, ms));
    this.ears = new Map();           // room → listen-only transport for a neighbouring public cell
    this.lists = new Map();          // transport → its latest presence list (main + ears, merged in syncPeers)
    this.mainIds = new Set();        // riders in our own room (not just a neighbouring one)
    this.earRetry = new Map();       // room → clock time before which a failed ear isn't retried
    this.lastDirect = 0;
    // Direct peer links (WebRTC) to nearby riders, with the rooms above as relay + signalling. Off where
    // there's no WebRTC (node tests) or when opts.mesh === false.
    const RTC = opts.RTC !== undefined ? opts.RTC : globalThis.RTCPeerConnection;
    this.mesh = null;
    if (opts.mesh !== false && typeof RTC === 'function') {
      const relay = this.relay = { kind: 'crew', handlers: [], peerHandlers: [], statusHandlers: [],
        async join() {}, leave() {}, send: (m) => { if (this.t) this.t.send(m); },
        onMessage(fn) { relay.handlers.push(fn); }, onPeers(fn) { relay.peerHandlers.push(fn); }, onStatus(fn) { relay.statusHandlers.push(fn); } };
      this.mesh = new MeshTransport(relay, { RTC, clock: this.clock, auto: opts.meshAuto !== false, timers: opts.timers, rng: opts.rng, want: (id) => this.wantLink(id) });
      this.mesh.onMessage((m, from) => this.receive(m, from));
      // a rider kept only because their direct link was alive goes as soon as that link does
      this.mesh.onLinks(() => { if (this.linkKept.size && [...this.linkKept].some((id) => !this.directTo(id))) this.syncPeers(); this.onChange('links'); });
    }
  }
  // the relay brought a message: through the mesh (drops copies, handles link set-up), or straight in
  inbound(m, from) {
    if (this.mesh) { for (const h of this.relay.handlers) h(m, from); } else this.receive(m, from);
  }
  // a direct link is worth it to riders close enough to be drawn (their first state comes straight
  // after they're listed, so wait for it). Far riders in a neighbouring cell may not even hear our room.
  wantLink(id) {
    const p = this.peers.get(id), l = p && p.interp && p.interp.latest, me = this.lastState;
    return !!(l && me) && geoDist(me.lat, me.lon, l.lat, l.lon) <= DRAW_M + 200;
  }
  meshPeers() {
    if (!this.mesh) return;
    if (this.t && !this.mesh.joined) { this.mesh.me = this.me; this.mesh.join(this.room, this.me); }
    const list = [...this.peers.values()].map((p) => ({ id: p.id, name: p.name }));
    for (const h of this.relay.peerHandlers) h(list);
  }
  // how each rider is reached: { route: direct|relay, rtt, loss, linking, tone, label }
  link(id) {
    const l = this.mesh ? this.mesh.link(id) : { route: 'relay', rtt: null, loss: 0 };
    const p = this.peers.get(id), stale = !!(p && p.recv != null && this.clock() - p.recv > 5000 && !(p.interp && p.interp.latest && p.interp.latest.away));
    const out = { ...l, stale };
    return { ...out, tone: linkTone(out), label: linkLabel(out) };
  }
  directTo(id) { return !!(this.mesh && this.mesh.link(id).route === 'direct'); }
  get count() { return this.peers.size + 1; }
  get joined() { return !!this.t; }

  // Call when the rider moves (lat/lon) or when the crew code changes; switches rooms as needed.
  async place(lat, lon) {
    if (!this.crew) this.cell = cellFor(this.cell, lat, lon);
    const room = roomFor({ cell: this.cell, crew: this.crew });
    if (room !== this.room) {
      const ear = this.ears.get(room);
      if (ear && this.t && !this.crew) this.promote(room, ear);   // rode into a cell we already hear: swap roles, no gap
      else await this.switchTo(room);
    }
    this.updateEars(lat, lon);
  }
  // Our own room becomes a neighbour we listen to, and the neighbour we rode into becomes our own room.
  promote(room, ear) {
    const old = this.t, oldRoom = this.room;
    this.ears.delete(room);
    this.t = ear; this.room = room;
    if (ear.listen) ear.listen(false);
    if (old) { if (old.listen) old.listen(true); this.ears.set(oldRoom, old); }
    this.lastSend = -Infinity;
    this.onChange('room');
  }
  // Keep listening to every neighbouring public cell within EAR_M (and let go a little further out, so
  // riding along a cell line doesn't open and close channels).
  updateEars(lat, lon) {
    if (this.crew || !this.t) { this.dropEars(); return; }
    const want = new Set(cellsNear(lat, lon, EAR_M).map((c) => roomFor({ cell: c })));
    want.delete(this.room);
    for (const [r, t] of this.ears) if (!want.has(r) && cellDist(r.slice(4), lat, lon) > EAR_M + 400) this.dropEar(r, t);
    const now = this.clock();
    for (const r of want) if (!this.ears.has(r) && !(this.earRetry.get(r) > now)) this.openEar(r);
  }
  openEar(room) {
    const t = this.makeTransport();
    this.wireLink(t);
    this.ears.set(room, t);
    Promise.resolve(t.join(room, this.me, { listen: true })).catch(() => {
      if (this.ears.get(room) === t) this.dropEar(room, t);
      this.earRetry.set(room, this.clock() + 10000);
    });
  }
  dropEar(room, t) {
    this.ears.delete(room);
    try { t.leave(); } catch { /* gone */ }
    if (this.lists.delete(t)) this.syncPeers();
  }
  dropEars() { for (const [r, t] of [...this.ears]) this.dropEar(r, t); }
  owns(t) { if (this.t === t) return true; for (const e of this.ears.values()) if (e === t) return true; return false; }
  wireLink(t) {
    t.onMessage((m, from) => { if (this.owns(t)) this.inbound(m, from); });
    t.onPeers((list) => { if (this.owns(t)) this.syncPeers(list, t); });
    if (t.onStatus) t.onStatus((st) => { if (this.t === t) this.setStatus(st); });
  }
  async setCrew(code, lat, lon) {
    const was = this.crew, next = code && validInvite(code) ? code : null; if (next !== was) this.endDay(); this.crew = next; if (next !== was) { this.quitBike(); this.tricks.clear(); if (this.sky.clear()) this.onChange('sky', null); if (this.best.clear()) this.onChange('best', { news: [] }); }   // other riders: a new session
    if (lat != null) this.cell = cellOf(lat, lon);
    this.group = null;
    await this.switchTo(roomFor({ cell: this.cell, crew: this.crew }));
  }
  async switchTo(room) {
    this.leaveRoom(true);
    this.room = room;
    const t = this.makeTransport();
    this.wireLink(t);
    this.t = t;
    this.setStatus('joining');
    this.onChange('room');
    try { await t.join(room, this.me); } catch (e) {
      try { t.leave(); } catch { /* never joined */ }   // don't leave a half-open channel retrying in the background
      if (this.t === t) { this.t = null; this.room = null; this.setStatus('off'); }
      this.onChange('error', e); throw e;
    }
    if (this.t === t) this.setStatus('live');
  }
  setStatus(st) {
    if (st === this.status) return;
    const was = this.status;
    this.status = st;
    if (st === 'reconnecting') this.downSince = this.clock();
    if (st === 'live' && was === 'reconnecting') { this.lastSend = -Infinity; this.reannounce(); }   // back: catch everyone up
    if (this.mesh && (st === 'live' || st === 'reconnecting')) this.mesh.setStatus(st);   // direct links carry on while the relay is down
    this.onChange('status', st);
  }
  // Called every frame: a room stuck reconnecting (the library's own retries gave up, or the socket died
  // while the tab slept) is rebuilt, quietly: riders still there don't show up as "joined" again.
  heal() {
    if (this.status !== 'reconnecting' || !this.room || this.healing || this.clock() - this.downSince < HEAL_MS) return null;
    this.healing = true;
    return this.switchTo(this.room).catch(() => { this.downSince = this.clock(); }).finally(() => { this.healing = false; });
  }
  // keepLinks: switching rooms (a new cell, a rebuild) keeps direct links to riders who are still near
  leaveRoom(keepLinks = false) {
    if (!keepLinks && this.mesh && this.mesh.joined) this.mesh.leave();
    if (this.t) { try { this.t.leave(); } catch { /* gone */ } }
    for (const t of this.ears.values()) { try { t.leave(); } catch { /* gone */ } }
    this.ears.clear(); this.lists.clear(); this.mainIds.clear();
    this.t = null; this.room = null; this.status = 'off';
    if (this.peers.size) { this.known = new Set(this.peers.keys()); this.knownUntil = this.clock() + 15000; this.peers.clear(); this.onChange('peers'); }
  }
  leave() { this.evening.quit(); this.quitBike(); this.tricks.clear(); this.endDay(); this.leaveRoom(); this.cell = null; this.group = null; }
  // who we are, for a rider whose presence list hasn't got us (see 'who')
  card() { const m = this.me; return { name: m.name, frame: m.frame, jersey: m.jersey, helmet: m.helmet, rims: m.rims, you: m.you, bike: m.bike }; }
  ask(id) {
    const now = this.clock();
    if (this.asked.get(id) > now) return;
    this.asked.set(id, now + 4000);          // the answer can drop too: ask again while still nameless
    this.send({ type: 'who' }, id);
  }
  rename(name, colors = {}) { Object.assign(this.me, { name }, colors); if (this.t) this.t.update(this.me); }

  // Who's here: the union of our room's presence and every neighbouring room we listen to. src is the
  // transport the list came from (none: just recompute after a neighbour was dropped).
  syncPeers(list, src = this.t) {
    if (list && src) this.lists.set(src, cleanIn(list, 'Rider'));
    const merged = new Map();
    this.mainIds = new Set();
    for (const [t, l] of this.lists) for (const p of l) {
      if (!p || !p.id || p.id === this.me.id) continue;
      if (t === this.t) { this.mainIds.add(p.id); merged.set(p.id, p); } else if (!merged.has(p.id)) merged.set(p.id, p);
    }
    list = [...merged.values()];
    const ids = new Set(list.map((p) => p.id)), joined = [], left = [];
    const now = this.clock();
    this.linkKept.clear();
    for (const [id, p] of this.peers) {
      if (ids.has(id)) continue;
      if (!p.unlisted && this.directTo(id) && heard(p, now)) { this.linkKept.add(id); continue; }
      // heard but never listed (their presence hasn't reached us): keep them while they keep sending
      if (p.unlisted && heard(p, now)) continue;
      this.peers.delete(id); if (p.main) left.push(p.name);
    }
    const fresh = [];
    for (const p of list) {
      if (!p || !p.id) continue;
      const cur = this.peers.get(p.id);
      const look = { frame: String(p.frame || ''), jersey: String(p.jersey || ''), helmet: String(p.helmet || ''), rims: String(p.rims || ''), you: cleanYou(p.you), bike: cleanBike(p.bike) };
      if (!cur) {
        this.peers.set(p.id, { id: p.id, name: String(p.name || 'Rider').slice(0, 16), ...look, interp: this.follow() });
        fresh.push(p.id);
        // not news: back after our own reconnect, or only heard in a neighbouring cell (they're near, not here)
        if (!(this.known.has(p.id) && this.clock() < this.knownUntil) && this.mainIds.has(p.id)) joined.push(p.name);
      }
      else Object.assign(cur, { name: String(p.name || cur.name).slice(0, 16), ...look, unlisted: false });
      const q = this.peers.get(p.id), here = this.mainIds.has(p.id);
      // (a friend who rode beside you is known from their direct link before they have joined your crew, and what they were told then they could not use)
      if (cur && here && !q.main && this.crew) fresh.push(p.id);
      q.main = here;
    }
    const g = this.group;   // a call or a time that arrived before we knew who sent it: name it now
    if (g) { const p = this.peers.get(g.byId); if (p) g.by = p.name; for (const [id, r] of g.results) { const q = this.peers.get(id); if (q) r.name = q.name; } }
    for (const [id, w] of this.best.who) { const q = this.peers.get(id); if (q && !q.unlisted) w.name = q.name; }
    if (fresh.length) this.lastSend = -Infinity;   // say where you are straight away, don't make them wait
    for (const id of fresh) { this.reannounce(id); this.greet(id); }
    this.meshPeers();
    for (const n of joined) this.addFeed({ name: n, text: 'joined', kind: 'join' });
    for (const n of left) this.addFeed({ name: n, text: 'left', kind: 'leave' });
    this.onChange('peers');
  }
  receive(m, from) {
    if (m.type !== 's') m = cleanIn(m.type === 'group' && typeof m.name === 'string' ? { ...m, name: cleanMap(m.name) } : m, 'Rider');   // (a group's name is its trail's)
    const p = this.peers.get(from), name = p ? p.name : 'A rider';
    if (m.type === 's') {
      const s = decodeState(m.d); if (!s) return;
      let q = p; if (!q) { q = { id: from, name: 'Rider', interp: this.follow(), unlisted: true }; this.peers.set(from, q); this.meshPeers(); this.onChange('peers'); }
      if (q.interp.push(s, this.clock()) && s.race) raceLog(q, s.race);
      q.recv = this.clock();
      if (q.unlisted && !q.named) this.ask(from);
    } else if (m.type === 'who') {           // someone hears us but doesn't know who we are
      this.send({ type: 'me', me: this.card() }, from);
      this.reannounce(from);
    } else if (m.type === 'me') {
      const c = m.me || {};
      if (p && typeof c.name === 'string' && c.name) {
        Object.assign(p, { name: c.name.slice(0, 16), frame: str(c.frame), jersey: str(c.jersey), helmet: str(c.helmet), rims: str(c.rims), you: cleanYou(c.you), bike: cleanBike(c.bike), named: true });
        const g = this.group; if (g) { if (g.byId === from) g.by = p.name; const r = g.results.get(from); if (r) r.name = p.name; }
        this.onChange('peers');
      }
    } else if (m.type === 'group') {
      const at = groupStart(m, this.now(), layFor(m, p, this.clock())); if (at == null || typeof m.key !== 'string') return;
      const key = m.key.slice(0, 120);
      if (this.group && !this.groupOver()) {
        const e = cleanEnduro(m.e), was = this.group.enduro;     // the next stage of the enduro you are in: on to it
        if (e && was && e.id === was.id && e.i > was.i && this.group.byId === from) { this.group = this.heardGroup(m, key, at, name, from, this.group.joined); this.onChange('group'); return; }
        if (this.group.key !== key) return;                    // one at a time
        if (this.group.byId === from && !this.group.joined) this.group.at = at;   // a repeat from the caller: same run
        return;
      }
      this.group = this.heardGroup(m, key, at, name, from, false);
      this.onChange('group');
    } else if (m.type === 'fin') {
      const g = this.group, time = Number(m.time);
      if (!g || m.key !== g.key || !(time > 0 && time < 3600)) return;
      const ghost = cleanGhost(m.g), had = g.results.get(from);
      if (had && had.time === time) {                                        // a repeat: only a ghost can be new
        if (ghost && !had.ghost) { had.ghost = ghost; this.onChange('group'); }
        return;
      }
      const late = g.fair ? cleanLate(m.o) : 0;
      const look = p && (p.named || !p.unlisted) ? { frame: p.frame, jersey: p.jersey, helmet: p.helmet, rims: p.rims, bike: p.bike, you: p.you } : null;   // (their ghost looks as they do now, also once they have left)
      g.results.set(from, ghost ? { name, time, ghost, ...(look && { look }), ...(late && { late }) } : { name, time, ...(late && { late }) });
      this.addFeed({ name, text: `finished ${g.name} in ${fmt(time)}`, kind: 'fin' });
      this.onChange('group');
    } else if (m.type === 'pace') {         // how long they will take down the trail of a run with a fair start (src/fair.js), and how much later they dropped
      const g = this.group, s = cleanPace(m.s); if (!g || !g.fair || m.key !== g.key || !s) return; g.paces.set(from, s); if (m.o != null) g.lates.set(from, cleanLate(m.o)); this.onChange('group');
    } else if (m.type === 'say') {
      const text = SAYINGS[m.i];
      if (Number.isInteger(m.i) && text) { this.addFeed({ name, text: `“${text}”`, kind: 'say', id: from }); this.onChange('say', { id: from, name, text, i: m.i }); }
    } else if (m.type === 'trick') {
      const ev = unpackTrick(m.k, m.l), now = this.clock(); if (!ev || !p || now - (p.trickAt ?? -1e9) < TRICKS.GAP / 2) return;
      p.trickAt = now; this.landBike(from, ev); if (!this.together(p)) return;
      const got = this.tricks.add(from, name, ev, m.n), text = trickWords(ev);
      this.addFeed({ name, text: `landed ${text}, +${got.points}`, kind: 'trick', id: from }); this.onChange('trick', { id: from, name, text, secs: ev.time ?? ev.airtime ?? 0, ...got });
    } else if (m.type === 'spot') {         // somebody points a spot out (src/spot.js)
      const s = cleanSpot(m), me = this.lastState; if (!s || !p || (me && geoDist(me.lat, me.lon, s.lat, s.lon) > (this.crew ? SPOT.MAX : SPOT.PUBLIC_M))) return;
      this.onChange('spot', { id: from, name, ...s });
    } else if (m.type === 'far' || m.type === 'trap') {          // how far they flew off a jump (src/farflag.js), how fast they came through a speed trap (src/radar.js)
      const c = m.type === 'far' ? cleanFar(m) : cleanFar(m, TRAPS), now = this.clock(), at = `${m.type}At`; if (!c || !p || now - (p[at] ?? -1e9) < FAR.EVERY || !this.together(p)) return;
      p[at] = now; this.onChange(m.type, { id: from, name, jersey: p.jersey, ...c });
    } else if (m.type === 'trail') {        // a trail they drew on this mountain (src/drawn.js): private crews only
      const now = this.clock(); if (!this.crew || !p || now - (p.trailAt ?? -1e9) < TRAIL_MS / 2) return; p.trailAt = now;
      const t = decodeTrail(m.w); if (t) this.onChange('trail', { id: from, name, trail: t });
    } else if (m.type === 'plan') {         // the trail they are drawing just now (src/plans.js): private crews only
      const now = this.clock(), w = this.crew && p && cleanPlan(m); if (!w || (!w.e && now - (p.planAt ?? -1e9) < PLAN_MS)) return; p.planAt = now; this.onChange('plan', { id: from, name, w });
    } else if (m.type === 'best') {         // their best times on this mountain (src/crewbest.js): private crews only
      if (!this.crew) return; this.mineNow(); const w = this.best.who.get(from), back = !!w && !!w.kept, news = this.best.hear(from, name, cleanBests(m.b)); this.onChange('best', { id: from, name, news, fresh: m.f === 1, back });   // (back: a friend of another day, for the first time today)
    } else if (m.type === 'ask') {          // they want to ride against my line
      const key = cleanKey(m.k), now = this.clock(); if (!this.crew || !key || !p) return; const answer = () => { p.askedAt = this.clock(); this.onChange('ask', { id: from, key: p.askKey }); p.askKey = null; }, soon = BEST.ASK_MS - (now - (p.askedAt ?? -1e9)), waits = !!p.askKey; p.askKey = key;
      if (soon <= 0 && !waits) answer(); else if (!waits) this.later(() => { if (this.peers.get(from) === p) answer(); }, soon);   // (two of theirs may come bunched up: the last one is answered as soon as it may be, or they would wait for nothing)
    } else if (m.type === 'line') {         // the line I asked for
      const w = this.waits, key = cleanKey(m.k), secs = cleanSecs(m.t), ghost = cleanGhost(m.g); if (!this.crew || !w || w.id !== from || w.key !== key) return; this.waits = null; this.onChange('line', { id: from, name, key, secs, ghost: secs && ghost, quiet: w.quiet });
    } else if (m.type === 'sky') {          // the crew's light and season (src/crewsky.js): private crews only
      const c = cleanSky(m), d = this.crew && c && this.sky.hear(c); if (!d) return;
      const by = this.peers.get(c.b); this.onChange('sky', { ...c, d, name: by ? by.name : name });
    } else if (m.type === 'again') {        // they ride one jump again and again (src/again.js): private crews only
      const now = this.clock(), c = cleanAgain(m); if (!this.crew || !p || !c || now - (p.againAt ?? -1e9) < AGAIN.MS / 2) return;
      p.againAt = now; this.addFeed({ name, text: 'is working on a jump', kind: 'spot', id: from }); this.onChange('again', { id: from, name, ...c });
    } else if (m.type === 'pose') {         // they call everybody near for a group photo (src/groupshot.js): private crews only
      const now = this.clock(), c = cleanPose(m), me = this.lastState; if (!this.crew || !p || !c || !me || now - (p.poseAt ?? -1e9) < GROUP.REST / 2 || geoDist(me.lat, me.lon, c.lat, c.lon) > GROUP.NEAR) return;
      p.poseAt = now; this.onChange('pose', { id: from, name });
    } else if (m.type === 'fire') {         // a campfire they lit, or one that burns already for who comes later (src/campfire.js)
      const now = this.clock(), c = cleanFire(m), me = this.lastState; if (!c || !p || now - (p.fireAt ?? -1e9) < 1500 || me && geoDist(me.lat, me.lon, c.lat, c.lon) > (this.crew ? FIRE.MAX : FIRE.PUBLIC_M)) return;
      p.fireAt = now; this.onChange('fire', { id: from, name, ...c });
    } else if (m.type === 'pump') {         // a pump track of theirs, the same way, or a lap they rode on one (src/pumptrack.js)
      const now = this.clock(), me = this.lastState; if (!p) return; if (m.lap !== undefined) { const t = cleanLap(m.lap); if (t == null || now - (p.lapAt ?? -1e9) < 6000) return; p.lapAt = now; this.onChange('pumplap', { id: from, name, time: t }); return; }
      if (now - (p.pumpAt ?? -1e9) < 1500) return; if (m.off === 1) { p.pumpAt = now; this.onChange('pumpoff', { id: from, name }); return; }
      const c = cleanPump(m); if (!c || me && geoDist(me.lat, me.lon, c.lat, c.lon) > (this.crew ? LOOPS.MAX : LOOPS.PUBLIC_M)) return; p.pumpAt = now; this.onChange('pump', { id: from, name, ...c });
    } else if (m.type === 'bag') {          // an air bag they put up, or one that stands already for who comes later; off: they took it down (src/airbag.js)
      const now = this.clock(), me = this.lastState; if (!p || now - (p.bagAt ?? -1e9) < 1500) return; if (m.off === 1) { p.bagAt = now; this.onChange('bagoff', { id: from, name }); return; }
      const c = cleanBag(m); if (!c || me && geoDist(me.lat, me.lon, c.lat, c.lon) > (this.crew ? BAG.MAX : BAG.PUBLIC_M)) return; p.bagAt = now; this.onChange('bag', { id: from, name, ...c });
    } else if (m.type === 'note') {         // the trail notes they left on this mountain, and which of yours they thank you for (src/notes.js): private crews only
      const now = this.clock(); if (!this.crew || !p) return; const had = (p.noteAt || []).filter((t) => now - t < NOTE.EVERY * 4); if (had.length >= 5) return; p.noteAt = [...had, now];
      this.onChange('note', { id: from, name, list: m.l === undefined ? null : cleanNotes(m.l, Math.floor(Date.now() / 86400000)), thanks: cleanThanks(m.t) });
    } else if (m.type === 'ball') {         // a snowball (src/snowball.js)
      const now = this.clock(), c = cleanBall(m); if (!p || !c || now - (p.ballAt ?? -1e9) < BALL.REST / 2) return; p.ballAt = now; this.onChange('ball', { id: from, name, ...c });
    } else if (m.type === 'hit') {          // theirs met somebody
      const now = this.clock(), c = cleanHit(m); if (!p || !c || now - (p.hitAt ?? -1e9) < BALL.REST / 2) return; p.hitAt = now; this.onChange('hit', { id: from, name, ...c });
    } else if (m.type === 'day') {          // their sums for the day's card (src/crewday.js)
      if (p && (p.named || !p.unlisted) && this.together(p)) this.day.hear(this.clock(), p, m);
    } else if (m.type === 'bike' || m.type === 'jam' || m.type === 'fox' || m.type === 'hide' || m.type === 'slalom' || m.type === 'dash' || m.type === 'relay' || m.type === 'show') {
      this.hearBike(m, from, p);
    } else if (m.type === 'night') {         // a game night (src/gamenight.js)
      this.evening.hear(m, from, p);
    } else if (m.type === 'vc') {            // voice (src/net/voice.js): private crews only
      if (this.crew) this.onChange('voice', { from, m });
    } else if (m.type === 'react') {
      if (REACTIONS.includes(m.e)) { this.addFeed({ name, text: m.e, kind: 'react', id: from }); this.onChange('react', { id: from, e: m.e }); }
    }
  }
  addFeed(item) { this.feed.unshift({ ...item, at: this.now() }); this.feed.length = Math.min(this.feed.length, 30); this.onChange('feed', item); }

  // Every frame with the local rider (geo + pose). Sends only when someone is there to see it.
  tick(s) {
    const o = this.lastState, now = this.clock(), jump = o && !s.lift && Math.hypot(geoDist(o.lat, o.lon, s.lat, s.lon), s.y - o.y); if (jump > SNAP_MS * Math.max(100, now - this.stateAt) / 1000) this.hops++;   // (set down somewhere else)
    this.lastState = s; this.stateAt = now;
    if (this.away) this.setAway(false);
    this.dayTick(now, s);
    if (!this.t || !this.peers.size) return;
    if (s.speed > 0.5 || s.air || s.lift) this.lastMoved = now;
    const idle = now - this.lastMoved >= 2000, near = !idle && this.nearest(s.lat, s.lon) <= DRAW_M + 200;
    const hz = idle ? IDLE_HZ : near ? SEND_HZ : FAR_HZ;
    if (!this.mesh) {
      if (now - this.lastSend < 1000 / hz) return;
      this.lastSend = now;
      this.t.send({ type: 's', d: encodeState(s, now) });
      return;
    }
    // riders on direct links get the full rate; the relay carries states only for riders it alone reaches
    const k = this.mesh.relayPeers(), direct = this.peers.size - k;
    const dDirect = direct > 0 && now - this.lastDirect >= 1000 / (near ? DIRECT_HZ : hz);
    const dRelay = k > 0 && now - this.lastSend >= 1000 / hz;
    if (!dDirect && !dRelay) return;
    if (dDirect) this.lastDirect = now;
    if (dRelay) this.lastSend = now;
    this.mesh.send({ type: 's', d: encodeState(s, now) }, { direct: dDirect, relay: dRelay });
  }
  // The tab went to the background (phone: switched apps) or came back. Frames stop while hidden, so
  // say so now: the others keep you parked where you are instead of dropping you as gone quiet.
  setAway(on) {
    on = !!on; if (on === this.away) return;
    this.away = on; if (on) this.tellDay(true);
    if (this.t && this.peers.size && this.lastState) { this.lastSend = this.lastDirect = this.clock(); this.send({ type: 's', d: encodeState({ ...this.lastState, speed: 0, away: on }, this.clock()) }); }
  }
  // The day's card (src/crewday.js): what you do while somebody rides with you, and who that is
  dayTick(now, s) {
    const D = this.day; D.step(now, s, this.hops); if (now - (D.meetAt ?? -1e9) < DAY.MEET) return;
    const along = []; if (this.t) for (const p of this.peers.values()) { const l = p.interp.latest; if (l && !l.away && (p.named || !p.unlisted) && heard(p, now) && this.together(p)) along.push({ id: p.id, name: p.name, jersey: p.jersey, s: l, hops: p.interp.hops }); }
    if (along.length && this.dayAt !== this.room) { this.dayAt = this.room; if (!D.seen) D.load(this.crew || '', this.me.id, s); }
    D.meet(now, along); this.tellDay(); D.save(now, this.crew || '', this.me.id, { lat: s.lat, lon: s.lon });
  }
  tellDay(soon = false) {
    const D = this.day, now = this.clock(), d = D.tell(now, soon); if (d) this.send({ type: 'day', d });
    if (soon && this.lastState) D.save(now, this.crew || '', this.me.id, { lat: this.lastState.lat, lon: this.lastState.lon }, true);
  }
  endDay() { this.tellDay(true); if (this.day.ready) this.onChange('day', this.day.rows(this.me)); this.day.clear(); }   // (kept: back among the same riders, it goes on)
  send(msg, to) {
    if (!this.t) return;
    const m = to ? { ...msg, to } : msg;
    if (this.mesh && this.mesh.joined) this.mesh.send(m); else this.t.send(m);
  }
  // Catch a newcomer (or everyone, after a reconnect) up on the group run: the caller repeats the call
  // while the gate is still to drop, and everyone repeats their own finish time.
  reannounce(to) {
    const g = this.group; if (!g || this.groupOver()) return;
    const now = this.now();
    if (g.byId === this.me.id && now < g.at + 20000) this.send({ type: 'group', key: g.key, name: g.name, at: g.at, in: g.at - now, c: Math.round(this.clock()), f: g.field || undefined, e: g.enduro || undefined, s: g.start || undefined, w: g.drawn || undefined, h: g.fair ? 1 : undefined }, to);
    if (g.fair && g.paces.has(this.me.id)) this.send(this.paceMsg(), to);
    const mine = g.results.get(this.me.id);
    if (mine) this.send(finMsg(g.key, mine), to);
  }
  // metres to the closest other rider (0 when one hasn't said where they are yet: assume close)
  nearest(lat, lon) {
    let d = Infinity;
    for (const p of this.peers.values()) { const l = p.interp && p.interp.latest; d = Math.min(d, l ? geoDist(lat, lon, l.lat, l.lon) : 0); }
    return d;
  }
  say(i) {
    if (!Number.isInteger(i) || !SAYINGS[i]) return null;
    const now = this.clock();
    if (this.lastSay != null && now - this.lastSay < 1500) return null;   // one at a time: no spamming the whole mountain
    this.lastSay = now;
    this.addFeed({ name: this.me.name, text: `“${SAYINGS[i]}”`, kind: 'say', self: true });
    this.send({ type: 'say', i });
    return SAYINGS[i];
  }
  // Point a spot out to the others: true when it went
  spot(s) {
    const c = cleanSpot(s), now = this.clock(); if (!c || (this.lastSpot != null && now - this.lastSpot < SPOT.EVERY)) return false;
    this.lastSpot = now; this.addFeed({ name: this.me.name, text: spotWords('', c.k).trim(), kind: 'spot', self: true });
    this.send({ type: 'spot', lat: +c.lat.toFixed(6), lon: +c.lon.toFixed(6), k: c.k }); return true;
  }
  // Your furthest off a jump, or (type 'trap') your fastest through a speed trap, for those here who have not heard it yet: true when it went. key: which one
  far(key, c, type = 'far') {
    const now = this.clock(), who = [...this.peers.values()].filter((p) => this.together(p)).map((p) => p.id); if (!who.length || now - ((this.lastFar ||= {})[type] ?? -1e9) < FAR.EVERY * 1.4) return false;
    const told = (this.farTold ||= new Map()).get(key); if (told && told.d === c.d && who.every((id) => told.who.has(id))) return false;
    this.lastFar[type] = now; this.farTold.set(key, { d: c.d, who: new Set(who) }); this.send({ type, lat: +c.lat.toFixed(6), lon: +c.lon.toFixed(6), s: c.s, d: Math.round(c.d * 10) }); return true;
  }
  // A trail you drew here, for those in your crew who have not heard of it: true when it went
  trail(t) {
    const now = this.clock(), who = this.crew ? [...this.peers.keys()] : []; if (!who.length || now - (this.lastTrail ?? -1e9) < TRAIL_MS) return false;
    const told = (this.trailTold ||= new Map()).get(t.id); if (told && who.every((id) => told.has(id))) return false;
    this.lastTrail = now; this.trailTold.set(t.id, new Set(who)); this.send({ type: 'trail', w: t.code }); return true;
  }
  // You change the light or the season: for your whole crew. true when it went
  pickSky(l, s) { const v = this.crew ? this.sky.pick(l, s, this.me.id) : null; if (v) this.send({ type: 'sky', ...v }); return !!v; }
  // what a newcomer has to know of a private crew: its sky and everybody's times. Twice, as they may be in the room before they can hear
  greet(id) {
    if (!this.crew) return; const crew = this.crew, tell = () => { if (this.crew !== crew || !this.peers.has(id)) return; this.tellSky(id); this.onChange('newcomer', id); };
    tell(); this.later(tell, GREET_MS);
  }
  tellSky(to) { if (this.crew && this.sky.tells(this.me.id, [...this.peers.keys()].filter((id) => id !== to))) this.send({ type: 'sky', ...this.sky.now }, to); }
  // Your best times of this mountain, for one who came or for everybody; fresh: just ridden
  tellBests(list, to, fresh = false) { const b = this.crew ? packBests(list) : []; if (!b.length) return false; this.send(fresh ? { type: 'best', b, f: 1 } : { type: 'best', b }, to); return true; }
  // the line of who is fastest on a trail, from them, or of the rider `of`: it comes as onChange('line'), its ghost null when they have none.
  // quiet: nobody waits for it, so it steps back for one that is waited for
  askLine(key, of = null, quiet = false) {
    const a = this.crew && (of === null ? this.best.top(key) : this.best.who.has(of) ? { id: of, name: this.best.who.get(of).name } : null); if (!a || a.id === null || !this.peers.has(a.id)) return false;
    if (quiet && this.waits) return false; if (this.waits && this.waits.id === a.id && this.waits.key === key) { this.waits.quiet = false; return true; }
    const w = (this.waits = { id: a.id, key, quiet }), rest = Math.max(0, (this.askedAt ?? -1e9) + BEST.ASK_MS + 200 - this.clock()), ask = () => { if (this.waits !== w) return; this.askedAt = this.clock(); this.send({ type: 'ask', k: key }, a.id); };
    if (rest) this.later(ask, rest); else ask();   // (they answer one at a time)
    this.later(() => { if (this.waits === w) { this.waits = null; this.onChange('line', { id: a.id, name: a.name, key, secs: null, ghost: null, quiet: w.quiet }); } }, BEST.WAIT_MS + rest); return true;
  }
  sendLine(to, key, secs, ghost) { const g = cleanGhost(ghost); this.send(g ? { type: 'line', k: key, t: secs, g } : { type: 'line', k: key }, to); }
  // You ride one jump again and again, from here: your crew can drop in. true when it went
  again(s) {
    const now = this.clock(); if (!this.crew || !this.peers.size || now - (this.lastAgain ?? -1e9) < AGAIN.MS) return false;
    this.lastAgain = now; this.send({ type: 'again', ...packAgain(s) }); return true;
  }
  // You call those near you for a group photo, from here: true when it went
  pose(g) {
    const now = this.clock(); if (!this.crew || !this.peers.size || now - (this.lastPose ?? -1e9) < GROUP.REST) return false;
    this.lastPose = now; this.send({ type: 'pose', ...packPose(g) }); return true;
  }
  // You lit a campfire: true when it went or nobody is here to hear of it, false so soon after your last
  fire(f) {
    const now = this.clock(); if (now - (this.lastFire ?? -1e9) < FIRE.REST) return false; this.lastFire = now;
    this.addFeed({ name: this.me.name, text: 'lit a campfire', kind: 'spot', self: true }); if (this.peers.size) this.send({ type: 'fire', ...packFire(f) }); return true;
  }
  // one of yours that still burns, for one who came later
  tellFire(f, to) { if (this.peers.has(to)) this.send({ type: 'fire', ...packFire(f) }, to); }
  // You set up a pump track, or were round one; both as with the air bag. A lap goes to all who are here, a quicker one than your last told
  pump(b) {
    const now = this.clock(); if (now - (this.lastPump ?? -1e9) < LOOPS.REST) return false; this.lastPump = now;
    this.addFeed({ name: this.me.name, text: 'set up a pump track', kind: 'spot', self: true }); if (this.peers.size) this.send({ type: 'pump', ...packPump(b) }); return true;
  }
  pumpOff() { if (this.peers.size) this.send({ type: 'pump', off: 1 }); }
  tellPump(b, to) { if (this.peers.has(to)) this.send({ type: 'pump', ...packPump(b) }, to); }
  pumpLap(t) { t = cleanLap(t); if (t != null && this.peers.size) this.send({ type: 'pump', lap: t }); }
  // You put up an air bag: true when it went or nobody is here to hear of it, false so soon after your last
  bag(b) {
    const now = this.clock(); if (now - (this.lastBag ?? -1e9) < BAG.REST) return false; this.lastBag = now;
    this.addFeed({ name: this.me.name, text: 'put up an air bag', kind: 'spot', self: true }); if (this.peers.size) this.send({ type: 'bag', ...packBag(b) }); return true;
  }
  bagOff() { if (this.peers.size) this.send({ type: 'bag', off: 1 }); }
  tellBag(b, to) { if (this.peers.has(to)) this.send({ type: 'bag', ...packBag(b) }, to); }
  // your trail notes of this mountain (null: only thanks), for all or for one, and the ones of theirs you thank them for
  tellNotes(l, to, t = []) { if (!this.crew || !(l && l.length) && !t.length && !(l && !to)) return false; this.send({ type: 'note', ...(l ? { l } : {}), ...(t.length ? { t } : {}) }, to); return true; }
  // a snowball of yours, and whom it met
  ball(b) { if (this.peers.size) this.send({ type: 'ball', ...packBall(b) }); }
  ballHit(i, who) { if (this.peers.has(who)) this.send({ type: 'hit', i, w: who }); }
  // riding with this one: the same private crew, or near enough to be seen
  together(p) { if (this.crew) return true; const s = this.lastState, l = p.interp && p.interp.latest; return !s || !l || geoDist(s.lat, s.lon, l.lat, l.lon) <= DRAW_M; }
  // You landed something (src/bike.js 'land'): it counts, and the others see it, when someone is riding with you
  trick(ev) {
    const inGame = this.inBike(); if (!worthTelling(ev) || !(inGame || [...this.peers.values()].some((p) => this.together(p)))) return null;
    const now = this.clock(), got = this.tricks.add(this.me.id, this.me.name, ev); this.day.trick(ev, got.points);
    if (now - (this.lastTrick ?? -1e9) >= TRICKS.GAP * (inGame ? 0.6 : 1)) { this.lastTrick = now; this.send({ type: 'trick', k: packTrick(ev), n: got.row.total, l: ev.link || undefined }); }   // (your count goes along, so one not sent isn't lost)
    this.addFeed({ name: this.me.name, text: `landed ${trickWords(ev)}, +${got.points}`, kind: 'trick', self: true });
    this.landBike(this.me.id, ev); return got;
  }
  // everyone here who has landed something, most points first
  trickBoard() { return this.tricks.standings().filter((r) => r.id === this.me.id || this.peers.has(r.id)).map((r) => ({ ...r, you: r.id === this.me.id })); }
  // ---------- a game of B-I-K-E (src/bikegame.js), a trick jam (src/jam.js), Foxtail (src/foxtail.js), hide and seek (src/hideseek.js), a dual slalom (src/slalom.js), a race to a spot (src/dash.js), a relay (src/relay.js) or a slopestyle contest (src/slopestyle.js): one at a time, all kept in step the same way ----------
  inBike() { const b = this.bike; return !!b && b.s.ph !== 'over' && b.s.p.some((r) => r[0] === this.me.id); }
  // course: a dual slalom's, where a race goes, a relay's trail, or the code of a slopestyle course; seed: who the game's rider is in a slalom
  callBike(kind = 'bike', course = null, seed = 1) {
    if (this.bike && this.bike.s.ph !== 'over') return null;
    const now = this.clock(), id = Math.random().toString(36).slice(2, 10) || 'game', me = this.me.id, alone = ![...this.peers.values()].some((p) => this.together(p));
    const game = kind === 'show' ? new Show(id, me, now, alone, course) : kind === 'relay' ? new Relay(id, me, now, course) : kind === 'slalom' ? new Slalom(id, me, now, alone, course, seed) : kind === 'dash' ? new Dash(id, me, now, alone, { ...course, with: this.lastDash().filter((q) => this.peers.has(q)) }) : kind === 'hide' ? new HideSeek(id, me, now) : kind === 'fox' ? new Fox(id, me, now) : kind === 'jam' ? new Jam(id, me, now, alone) : new Game(id, me, now);
    this.bike = { game, host: this.me.id, told: -1e9 }; this.tellBike(now); return this.bike;
  }
  // who rode the race you called just now: they are in the next one as well
  lastDash() { const b = this.bike; return b && b.game && b.game.kind === 'dash' && b.s.ph === 'over' ? b.game.riders : []; }
  gameKind() { const b = this.bike; return b && (b.game ? b.game.kind : b.s && b.s.k) || 'bike'; }
  canJoin() { const b = this.bike; return !!b && !b.game && !this.inBike() && (b.s.k === 'jam' ? canJoinJam(b.s, b.ends - this.clock()) : b.s.k === 'show' ? canJoinShow(b.s, b.ends - this.clock()) : b.s.k === 'fox' ? canJoinFox(b.s, b.ends - this.clock()) : b.s.ph === 'lobby'); }
  joinBike() { const b = this.bike; if (this.canJoin()) { b.asked = true; this.send({ type: this.gameKind(), j: b.s.id }, b.host); } }
  // out of the game; whoever runs it ends it for all
  quitBike() {
    const b = this.bike, type = this.gameKind(); if (!b) return; this.bike = null; this.shut = b.s.id;
    if (b.s.ph !== 'over') { if (b.game) { b.game.over(this.clock()); b.game.win = null; this.send({ type, s: b.game.tell(this.clock()) }); } else this.send({ type, q: b.s.id }, b.host); } else if (type === 'dash' && !b.game && b.s.p.some((r) => r[0] === this.me.id)) this.send({ type, q: b.s.id }, b.host);   // (not in the next one)
    this.onChange('bike', { was: b.s, s: null });
  }
  tellBike(now) { const b = this.bike, s = b.game.tell(now); b.told = now; this.send({ type: this.gameKind(), s, at: Math.round(now) }); this.standBike(s, now); }   // (at: told when, on our ride clock)
  // lay: how long ago it was so, ms. A phone that was busy reads the word late: without it its start gate dropped as much later than the others'
  standBike(s, now, lay = 0) { const b = this.bike, was = b.s; b.s = s; b.ends = now + s.left - lay; b.heard = now; if (!was || was.n !== s.n) this.onChange('bike', { was, s }); }
  landBike(id, ev) { const b = this.bike, now = this.clock(); if (b && b.game && b.game.land(id, ev, now)) this.tellBike(now); }
  hearBike(m, from, p) {
    const now = this.clock(), b = this.bike;
    if (b && b.game) { if (m.j === b.s.id ? b.game.join(from, now) : m.q === b.s.id && b.game.quit(from, now) || m.d === b.s.id && b.game.done && b.game.done(from, m.r, m.t, m.m, now)) this.tellBike(now); return; }
    const s = m.type === 'show' ? cleanShow(m.s) : m.type === 'relay' ? cleanRelay(m.s) : m.type === 'hide' ? cleanHide(m.s) : m.type === 'fox' ? cleanFox(m.s) : m.type === 'jam' ? cleanJam(m.s) : m.type === 'slalom' ? cleanSlalom(m.s) : m.type === 'dash' ? cleanDash(m.s) : cleanGame(m.s); if (!s || !p) return;
    if (b && b.s.ph !== 'over' && (b.s.id !== s.id || b.host !== from || s.n < b.s.n)) return;     // one game at a time, told by the one who runs it
    if (!b || b.s.id !== s.id) { if (s.ph === 'over' || s.id === this.shut || !this.together(p)) return; this.bike = { host: from }; }   // (a game you closed stays closed)
    this.standBike(s, now, layFor({ c: m.at }, p, now));
  }
  // a dual slalom: you (or the game's rider) are down. A slopestyle contest: you are, with your score for a time. A race to a spot: you are there, or out of it. Whoever keeps the score is told, twice, since a message can get lost
  down(id, run, ms, missed) {
    const b = this.bike, now = this.clock(); if (!b || (b.s.k !== 'slalom' && b.s.k !== 'dash' && b.s.k !== 'show')) return; if (b.game) { if (b.game.done(id, run, ms, missed, now)) this.tellBike(now); return; }
    if (id !== this.me.id) return; const m = { type: b.s.k, d: b.s.id, r: run, t: ms, m: missed }, say = () => { if (this.bike === b && !(b.s.p.find((r) => r[0] === id) || [])[1 + run * 2]) this.send(m, b.host); }; say(); for (const t of [700, 1800]) this.later(say, t);
  }
  // where everyone is right now, in metres, for a game that is won by riding (src/foxtail.js): as near to this moment as can be told
  whereabouts(now) {
    const out = new Map(), me = this.lastState; if (!me) return out; const o = this.bike.o ||= me;
    const put = (id, s, hops, away) => out.set(id, { x: geoDist(o.lat, o.lon, o.lat, s.lon) * Math.sign(s.lon - o.lon), y: s.y, z: (s.lat - o.lat) * M_LAT, lat: s.lat, lon: s.lon, hops, down: !!s.crashed, here: !s.lift && !away });
    put(this.me.id, me, this.hops, this.away);
    for (const p of this.peers.values()) { const s = heard(p, now) && p.interp.atNow(now); if (s) put(p.id, s, p.interp.hops, s.away); }
    return out;
  }
  // m a rider of this game still has to go to (lat, lon), or null
  stillToGo(id, lat, lon) { const s = id === this.me.id ? this.lastState : ((p) => p && p.interp && p.interp.latest)(this.peers.get(id)); return s ? geoDist(s.lat, s.lon, lat, lon) : null; }
  // now and then (a few times a second), also while the tab is hidden
  tickBike() {
    const b = this.bike, now = this.clock(); if (!b) return;
    if (b.game) {
      let changed = false; for (const id of [...b.game.p.keys()]) if (id !== this.me.id && id !== GAME_RIDER && !this.peers.has(id)) changed = b.game.quit(id, now) || changed;
      if (b.game.see) changed = b.game.see(now, this.whereabouts(now)) || changed;
      if (b.game.tick(now) || changed || (b.s.ph !== 'over' && now - b.told >= BIKE.TELL)) this.tellBike(now);
    }
    if (b.s.ph === 'over' ? now > b.ends : !b.game && now - b.heard > BIKE.LOST) { this.bike = null; this.onChange('bike', { was: b.s, s: null, lost: b.s.ph !== 'over' }); }
  }
  react(e) { if (!REACTIONS.includes(e)) return; this.addFeed({ name: this.me.name, text: e, kind: 'react', self: true }); this.send({ type: 'react', e }); }

  // Group runs: anyone calls one on a trail; the gate drops for everyone at the same wall-clock time.
  // field: riders to race besides (src/field.js drawField's n, ref and seed), or null
  // enduro: which stage of what this is (src/enduro.js wire), or null
  // start: [lat, lon] of where that trail begins: a map can have two trails of one name
  // fair: who takes longest drops first (src/fair.js)
  callGroup(key, name, lead = GROUP_LEAD, field = null, enduro = null, start = null, drawn = '', fair = false) {
    const at = this.now() + lead;
    this.group = { key, name, at, by: this.me.name, byId: this.me.id, results: new Map(), joined: true, mine: true, field: cleanField(field), enduro: cleanEnduro(enduro), start: cleanStart(start), drawn: cleanDrawn(drawn), fair: !!fair, paces: new Map(), lates: new Map() };
    this.send({ type: 'group', key, name, at, in: lead, c: Math.round(this.clock()), f: this.group.field || undefined, e: this.group.enduro || undefined, s: this.group.start || undefined, w: this.group.drawn || undefined, h: fair ? 1 : undefined });
    this.onChange('group');
    return this.group;
  }
  heardGroup(m, key, at, by, byId, joined) { return { key, name: String(m.name || 'Trail').slice(0, 60), at, by, byId, results: new Map(), joined, field: cleanField(m.f), enduro: cleanEnduro(m.e), start: cleanStart(m.s), drawn: cleanDrawn(m.w), fair: m.h === 1, paces: new Map(), lates: new Map() }; }
  // a fair start: how long you will take, told to the others. Said twice, as broadcasts can drop
  tellPace(secs) { const g = this.group, s = cleanPace(secs); if (!g || !g.fair || !g.joined || !s) return; g.paces.set(this.me.id, s); this.send(this.paceMsg()); this.later(() => { if (this.group === g) this.send(this.paceMsg()); }, 1500); }
  paceMsg() { const g = this.group, o = g.lates.get(this.me.id); return { type: 'pace', key: g.key, s: g.paces.get(this.me.id), ...(o != null && { o }) }; }
  // s after the first one that a rider drops: 0 where the start is the same for all. Yours stands from the moment the first one is off
  late(id = this.me.id) {
    const g = this.group; if (!g || !g.fair) return 0; if (g.lates.has(id)) return g.lates.get(id); const v = lates(g.paces).get(id) ?? 0;
    if (id === this.me.id && g.joined && g.paces.has(id) && this.now() >= g.at) { g.lates.set(id, v); this.send(this.paceMsg()); } return v;
  }
  groupOver() { const g = this.group; return !g || this.now() > g.at + 15 * 60000; }
  // ghost: the run's line, packed (see online.js packGhost) so crew mates can race it; optional
  finish(key, time, ghost) {
    const g = this.group;
    if (!g || g.key !== key || !g.joined) return null;
    if (g.results.has(this.me.id)) return null;          // the group result is your first finish; later laps are your own
    const late = this.late(), mine = { name: this.me.name, time, you: true, ...(late && { late }) }, gh = cleanGhost(ghost);
    if (gh) mine.ghost = gh;
    g.results.set(this.me.id, mine);
    this.send(finMsg(key, mine));
    this.later(() => { if (this.group === g) this.send(finMsg(key, mine)); }, 2000);   // broadcasts can drop: say it twice
    this.onChange('group');
    return this.standings();
  }
  // when the others in it came by a place so far down the trail: s of their own clocks, null: not there yet
  // (on your clock: whoever dropped before you has been riding for longer. own: on theirs)
  passed(at, own = false) {
    const g = this.group, out = []; if (!g || !g.joined) return out; const tag = raceTag(g.key);
    for (const p of this.peers.values()) if (p.race && p.race.tag === tag) { const d = own || !g.fair ? 0 : this.late(p.id) - this.late(), on = (v) => (v == null ? null : v + d); out.push({ id: p.id, name: p.name, t: on(timeAt(p.race.hist, at)), time: on((g.results.get(p.id) || {}).time) }); }
    return out;
  }
  // Live order during a group run you're riding: everyone on the same trail, nearest the finish first
  // (finished riders by time ahead of all), each with the time gap to you. me = { at, t, hist }.
  race(me, now = this.clock()) {
    const g = this.group; if (!g || !g.joined) return [];
    const tag = raceTag(g.key), rows = [{ id: this.me.id, name: this.me.name, you: true, at: me.at, t: me.t, gap: 0 }];
    for (const p of this.peers.values()) {
      const fin = g.results.get(p.id), r = p.race, d = g.fair ? this.late(p.id) - this.late() : 0;   // (d: how much later than you they dropped)
      if (fin) { rows.push({ id: p.id, name: p.name, done: true, time: fin.time, at0: fin.time + d, gap: null }); continue; }
      if (!r || r.tag !== tag || now - p.recv > 5000) continue;
      const last = r.now, at = soonAt(r, me.t - d);   // (their last word is a moment old, you and the riders you race are not)
      // ahead: how much earlier they passed the spot you're at now; behind: how much later they'll reach yours
      const gap = last[0] >= me.at ? -(me.t - d - timeAt(r.hist, me.at)) : timeAt(me.hist, last[0]) == null ? null : last[1] + d - timeAt(me.hist, last[0]);
      const over = (last[0] >= me.at) !== (at >= me.at);   // level with you by now
      rows.push({ id: p.id, name: p.name, at, t: last[1], gap: over ? 0 : gap == null ? null : Math.round(gap * 10) / 10 });
    }
    const mine = g.results.get(this.me.id);
    if (mine) Object.assign(rows[0], { done: true, time: mine.time, at0: mine.time });
    rows.sort((a, b) => (a.done && b.done ? a.at0 - b.at0 : a.done ? -1 : b.done ? 1 : b.at - a.at));
    return rows.map((r, i) => ({ ...r, place: i + 1 }));
  }
  standings() {
    const g = this.group; if (!g) return [];
    return [...g.results.entries()].map(([id, r]) => ({ id, ...r, you: id === this.me.id })).sort((a, b) => a.time + (a.late || 0) - b.time - (b.late || 0));
  }

  // ground, wayOf: set by the game (src/together.js)
  follow() { const it = new Interp(); it.floor = (lat, lon) => (this.ground ? this.ground(lat, lon) : NaN); it.way = (lat, lon, yaw) => (this.wayOf ? this.wayOf(lat, lon, yaw) : null); return it; }
  // Remote riders posed for drawing now (see Interp for the smoothing).
  riders(now = this.clock()) {
    const out = [];
    for (const p of this.peers.values()) {
      const last = p.interp.latest; if (!last) continue;
      if (!heard(p, now)) {                                                      // gone quiet: don't draw a frozen rider
        if (p.unlisted) { this.peers.delete(p.id); this.asked.delete(p.id); this.onChange('peers'); }   // and nothing else says they're here
        continue;
      }
      const st = p.interp.sample(now);
      if (st) st.away = last.away;
      if (st) out.push({ id: p.id, name: p.name, frame: p.frame, jersey: p.jersey, helmet: p.helmet, rims: p.rims, you: p.you, bike: p.bike, s: st });
    }
    return out;
  }
}
// A rider's run so far as [metres along, run clock] pairs, a point every 2 m; a new run starts over.
export function raceLog(p, race) {
  let r = p.race;
  if (!r || r.tag !== race.tag || race.t < r.hist[r.hist.length - 1][1] - 0.5 || (r.now && race.at < r.now[0] - 40)) r = p.race = { tag: race.tag, hist: [] };
  const h = r.hist, last = h[h.length - 1];
  if (!last || race.at >= last[0] + 2) h.push([race.at, race.t]);
  if (h.length > 4000) h.splice(0, h.length - 4000);
  r.now = [Math.max(race.at, r.now ? r.now[0] : 0), race.t];   // where they are now (the log lags up to 2 m)
  return r;
}
// Run clock when the rider first reached `at` metres (null if they haven't yet)
// how far along they are by t s of the race, going on as they last went (for 1.5 s at the most)
export function soonAt({ hist, now }, t) {
  const h = hist, a = h[Math.max(0, h.length - 4)], dt = now[1] - a[1], v = dt > 0.2 ? Math.min(25, Math.max(0, (now[0] - a[0]) / dt)) : 0;
  return now[0] + v * Math.min(1.5, Math.max(0, t - now[1]));
}
export function timeAt(hist, at) {
  if (!hist || !hist.length || at > hist[hist.length - 1][0]) return null;
  if (at <= hist[0][0]) return hist[0][1] * (hist[0][0] ? at / hist[0][0] : 0);
  let lo = 0, hi = hist.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (hist[m][0] < at) lo = m; else hi = m; }
  const a = hist[lo], b = hist[hi];
  return a[1] + (b[1] - a[1]) * ((at - a[0]) / ((b[0] - a[0]) || 1));
}

// The riders a group run brings along, as they come over the wire: how many, the trail's reference time (s), the number they are drawn from,
// and how the trail falls (src/runs.js lieOf), so that they go down it alike on a phone that is still loading its land
const cleanLie = (l) => Array.isArray(l) && l.length >= 1 && l.length <= LIE.MAX && l.every((v) => typeof v === 'number' && Math.abs(v) <= LIE.MOST);
export const cleanStart = (s) => (Array.isArray(s) && s.length === 2 && s.every((v, i) => typeof v === 'number' && Math.abs(v) <= (i ? 180 : 90)) ? [+s[0].toFixed(6), +s[1].toFixed(6)] : null);
// r: the real riders among them (src/field.js withReal): [[id on the trail's board, name, s], ...]
const cleanReal = (r) => (Array.isArray(r) ? r.filter((o) => Array.isArray(o) && (Number.isSafeInteger(o[0]) || (typeof o[0] === 'string' && /^[\w-]{1,40}$/.test(o[0]))) && typeof o[1] === 'string' && Number.isFinite(o[2]) && o[2] > 5 && o[2] < 3600).slice(0, 10).map(([id, name, s]) => [id, cleanName(name.slice(0, 24), 'Rider'), Math.round(s * 100) / 100]) : []);
export function cleanField(f) {
  if (!f || typeof f !== 'object') return null; const n = Math.round(Number(f.n)), ref = Math.round(Number(f.ref) * 100) / 100;
  return n >= 1 && n <= 30 && ref > 5 && ref < 3600 ? { n, ref, seed: String(f.seed ?? '').slice(0, 24), ...(cleanLie(f.lie) && { lie: f.lie.map(Math.round) }), ...(cleanReal(f.r).length && { r: cleanReal(f.r).slice(0, n) }) } : null;
}
// how long a call has lain about before it was read, ms: its ride-clock time (c) against the quickest trip of the caller's own positions
export function layFor(m, p, clock) { const c = Number(m.c), ahead = p && p.interp ? p.interp.ahead : null, lay = Number.isFinite(c) && ahead != null ? clock - c - ahead : 0; return lay > 0 && lay < LAY ? lay : 0; }
// the code of a trail somebody drew (src/drawn.js), or ''
export const cleanDrawn = (s) => (typeof s === 'string' && /^[\w-]{12,2400}$/.test(s) ? s : '');
// a word on a trail somebody is drawing just now (src/plans.js), or null
export function cleanPlan(m) {
  if (!m || typeof m.o !== 'string' || !/^\w{4,16}$/.test(m.o)) return null; if (m.e === 1) return { o: m.o, e: 1 }; const w = cleanDrawn(m.w); if (!w) return null;
  const A = (a, n) => (Array.isArray(a) ? a.slice(0, n) : []); return { o: m.o, w, ...(m.e === 2 ? { e: 2 } : { s: A(m.s, 3), p: A(m.p, 200), x: A(m.x, 120) }), ...(typeof m.r === 'string' && { r: m.r.slice(0, 32) }) };
}
// When a group run's gate drops, on our clock. The call carries the start on the caller's wall clock
// (at) and how long until then (in). Phone and PC clocks are usually within a fraction of a second, so
// at is used when it agrees with in; a device whose clock is off would otherwise start the race early or
// never, so then in (counted from when the call arrived) wins. That is late by as long as the call lay about while a phone
// was busy loading the next trail: lay (layFor) is taken off it. Returns null for a stale or bogus call.
export function groupStart(m, now, lay = 0) {
  const at = Number(m.at), inMs = Number(m.in);
  let t = Number.isFinite(inMs) && inMs > -20000 && inMs < 60000 ? now + inMs - lay : null;
  if (Number.isFinite(at) && (t == null ? at > now - 2000 && at < now + 60000 : Math.abs(at - t) <= CLOCK_TRUST)) t = at;
  if (t == null || t < now - 20000 || t > now + 60000) return null;
  return t;
}
// still heard from: sent something lately (an away rider gets much longer: their tab is asleep)
const heard = (p, now) => { const l = p.interp && p.interp.latest; return now - (p.recv || 0) <= (l && l.away ? AWAY_KEEP : QUIET_MS); };
const str = (v) => String(v ?? '').slice(0, 24);
function fmt(t) { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; }
