// A real ride from a file (src/realride.js): what is read is what was written, and the time it gives on a trail is the time it took there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { REAL, RideBook, entry, foundIn, hubOf, lineOf, local, packRide, readRide, timesOn, trailFrom, unpackRide, waysDown } from '../src/realride.js';
import { spotOf } from '../src/realui.js';
import { codeOf, decodeTrail, lengthOf } from '../src/drawn.js';
import { ghostAt } from '../src/runs.js';
import { pointAt } from '../src/trails.js';
import { makeFrame, rng } from '../src/geo.js';

const F = makeFrame(50.06, -122.95), T0 = Date.parse('2026-08-14T17:00:00Z') / 1000, bytes = (s) => new TextEncoder().encode(s);
// a trail that winds: 1,800 m with switchbacks 40 m apart
const winding = (x0 = 0, z0 = 0, n = 7) => { const pts = []; for (let k = 0; k < n; k++) for (let i = 0; i <= 24; i++) { const u = (k % 2 ? 1 - i / 24 : i / 24) * 240; pts.push({ x: x0 + u, z: z0 + k * 40 + 12 * Math.sin(u / 30) + i * 1.2 }); } const r = { pts, len: lengthOf(pts), kind: 'mtb', name: 'Winding' }; return r; };
const fall = 0.11;
// somebody rides it: v(s) m/s, held: [at which m, for how many s] they stand; the GPS is off by `err` m and drifts
function ridden(r, { v = (s) => 6 + 2.5 * Math.sin(s / 90), held = [], err = 3, from = 0, every = 1, top = 1400, seed = 3, wait = 20 } = {}) {
  const rnd = rng(seed), P = []; let t = 0, s = 0, ex = 0, ez = 0, next = 0, gate = null, done = null; const H = held.map((h) => [...h]); const put = () => { while (next <= t) { ex = ex * 0.9 + (rnd() - 0.5) * err * 0.87; ez = ez * 0.9 + (rnd() - 0.5) * err * 0.87; const q = pointAt(r.pts, s); P.push({ ...F.toGeo(q.x + ex, q.z + ez), e: top - s * fall, t: T0 + from + next }); next += every; } };
  while (s < r.len) { let go = t < wait ? 0 : v(s); for (const h of H) if (s >= h[0] && h[1] > 0) { go = 0; h[1] -= 0.05; } const was = s; s += go * 0.05; t += 0.05; if (gate === null && s >= REAL.GATE) gate = t; if (done === null && s >= r.len - REAL.END) done = t; put(); if (was === s && t > 4000) break; }
  for (let k = 0; k < 15; k++) { t += 1; put(); } const stood = held.reduce((a, h) => a + h[1], 0); return { P, secs: done - gate - stood, end: t };
}
const gpx = (P, name = 'Top of the World &amp; back') => `<?xml version="1.0"?><gpx version="1.1" creator="x" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>not this</name></metadata><trk><name>${name}</name><trkseg>\n${P.map((p) => `<trkpt lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}"><ele>${p.e.toFixed(1)}</ele><time>${new Date(p.t * 1000).toISOString()}</time><extensions><gpxtpx:hr>120</gpxtpx:hr></extensions></trkpt>`).join('\n')}</trkseg></trk></gpx>`;
// (a watch's file as its maker's handbook has it)
function fit(P, little = true) {
  const d = []; const n = (v, size) => { const a = []; for (let i = 0; i < size; i++) a.push(Math.floor(v / 256 ** i) & 255); d.push(...(little ? a : a.reverse())); };
  d.push(0x40, 0, little ? 0 : 1); n(20, 2); d.push(5, 253, 4, 0x86, 0, 4, 0x85, 1, 4, 0x85, 78, 4, 0x86, 3, 1, 2); d.push(0x41, 0, little ? 0 : 1); n(18, 2); d.push(1, 2, 4, 0x86);
  const half = (v) => { const x = Math.round(v / 180 * 2 ** 31); return x < 0 ? x + 2 ** 32 : x; }; P.forEach((p, i) => { d.push(0); n(p.t - 631065600, 4); n(half(p.lat), 4); n(half(p.lon), 4); n(Math.round((p.e + 500) * 5), 4); d.push(120); if (i % 50 === 0) { d.push(1); n(7, 4); } });
  const h = [14, 16, 0, 0]; for (let i = 0; i < 4; i++) h.push(d.length >> (8 * i) & 255); h.push(46, 70, 73, 84, 0, 0); return Uint8Array.from([...h, ...d, 0, 0]);
}

test('a GPX, a TCX and a FIT file give the same ride, to a decimetre and the second', () => {
  const { P } = ridden(winding()), a = readRide(bytes(gpx(P)), 'x.gpx'); assert.equal(a.name, 'Top of the World back'); assert.equal(a.legs.length, 1); assert.ok(Math.abs(a.at - T0) < 1);
  const tcx = `<TrainingCenterDatabase><Activities><Activity Sport="Biking"><Lap><Track>${P.map((p) => `<Trackpoint><Time>${new Date(p.t * 1000).toISOString()}</Time><Position><LatitudeDegrees>${p.lat}</LatitudeDegrees><LongitudeDegrees>${p.lon}</LongitudeDegrees></Position><AltitudeMeters>${p.e}</AltitudeMeters></Trackpoint>`).join('')}</Track></Lap></Activity></Activities></TrainingCenterDatabase>`;
  for (const [b, file] of [[bytes(tcx), 'Evening_Ride.tcx'], [fit(P), 'Evening_Ride.fit'], [fit(P, false), 'Evening_Ride.fit.gz']]) {
    const r = readRide(b, file); assert.equal(r.name, 'Evening Ride'); assert.equal(r.legs[0].length, a.legs[0].length, file);
    r.legs[0].forEach((p, i) => { const q = a.legs[0][i]; assert.ok(Math.hypot((p.lat - q.lat) * 111320, (p.lon - q.lon) * 71000) < 0.1 && Math.abs(p.e - q.e) <= 0.2 && Math.abs(p.t - q.t) < 0.01, `${file} ${i}`); });
  }
  for (const b of [bytes(''), bytes('<gpx></gpx>'), bytes('{"a":1}'.repeat(9)), fit(P).slice(0, 40), new Uint8Array(400)]) assert.equal(readRide(b, 'x'), null);
  assert.ok(readRide(fit(P).slice(0, 3000), 'x').legs[0].length > 120, 'a file that was cut off: what there is of it');
  assert.equal(readRide(bytes(gpx(P, '<![CDATA[<img src=x onerror=alert(1)>]]>')), 'x').name.includes('<'), false);
});
test('points no bike could have been at are left out, and a pause cuts the ride in two', () => {
  const { P } = ridden(winding()), Q = P.map((p) => ({ ...p })); for (const i of [40, 90, 91, 200]) Q[i].lat += 0.01; const r = readRide(bytes(gpx(Q)), 'x'); assert.equal(r.legs.length, 1); assert.equal(r.legs[0].length, P.length - 4);
  const late = P.map((p, i) => (i < 120 ? p : { ...p, lat: p.lat + 0.02, t: p.t + 900 })); assert.deepEqual(readRide(bytes(gpx(late)), 'x').legs.map((l) => l.length), [120, P.length - 120]);
});
test('your real time on a trail is right to about a second: with the GPS off by metres, slow watches, switchbacks, and without the time you stood', () => {
  const r = winding(); assert.ok(r.len > 1700); const cases = [{}, { err: 5, seed: 9 }, { every: 4 }, { every: 3, err: 5, seed: 5 }, { held: [[500, 95]] }, { held: [[300, 40], [1100, 240]], err: 4 }, { v: () => 3.2 }, { v: (s) => 9 + 3 * Math.sin(s / 60), err: 4 }, { wait: 300, err: 5 }];
  for (const c of cases) { const R = ridden(r, c), got = timesOn(R.P.map((p) => ({ ...F.toLocal(p.lat, p.lon), t: p.t, e: p.e })), r); assert.equal(got.length, 1, JSON.stringify(c)); const wrong = got[0].secs - R.secs, room = 1.6 + (c.every || 1) * 0.6 + (c.held ? 2.5 * c.held.length : 0); assert.ok(Math.abs(wrong) < room, `${JSON.stringify(c)}: ${got[0].secs.toFixed(1)} for ${R.secs.toFixed(1)} s`); }
});
test('it takes the whole trail, downwards: half of it, or up it, gives no time; twice gives two', () => {
  const r = winding(), a = ridden(r), at = (P) => P.map((p) => ({ ...F.toLocal(p.lat, p.lon), t: p.t, e: p.e })), A = at(a.P);
  assert.equal(timesOn(A.slice(0, A.length >> 1), r).length, 0); assert.equal(timesOn(A.slice(A.length >> 2), r).length, 0); assert.equal(timesOn([...A].reverse().map((p, i) => ({ ...p, t: A[i].t })), r).length, 0);
  const b = ridden(r, { from: 2000, v: () => 8, seed: 8 }), two = timesOn([...A, ...at(b.P)], r); assert.equal(two.length, 2); assert.ok(Math.abs(two[1].secs - b.secs) < 2.5 && two[1].secs < two[0].secs, `${two[1].secs} ${b.secs}`);
  const beside = { ...r, pts: r.pts.map((p) => ({ x: p.x + 400, z: p.z })) }; assert.equal(timesOn(A, beside).length, 0);
});
test('a trail that begins and ends nearly flat is still ridden whole, and the time you stood at its top is not in it', () => {
  const r = winding(), R = ridden(r, { wait: 120 }); let s = 0; const e = (s) => 1400 - (s < 80 ? s * 0.006 : s > r.len - 60 ? 0.48 + (r.len - 140) * fall + (s - r.len + 60) * 0.008 : 0.48 + (s - 80) * fall), P = R.P.map((p, i) => { const q = F.toLocal(p.lat, p.lon); let m = Infinity; for (let a = Math.max(0, s - 5); a < Math.min(r.len, s + 40); a += 1) { const w = pointAt(r.pts, a), d = Math.hypot(w.x - q.x, w.z - q.z); if (d < m) { m = d; s = a; } } return { ...p, e: e(s) }; });
  const W = waysDown([P]); assert.equal(W.length, 1); assert.ok(Math.abs(W[0].len - r.len) < r.len * 0.08, `${W[0].len} ${r.len}`); const got = timesOn(local(W[0], F), r); assert.equal(got.length, 1); assert.ok(Math.abs(got[0].secs - R.secs) < 2.5, `${got[0].secs} ${R.secs}`);
});
test('the line to race is on the trail, is where you were, and is over the line in your time', () => {
  const r = winding(), R = ridden(r, { held: [[700, 60]], err: 4 }), got = timesOn(R.P.map((p) => ({ ...F.toLocal(p.lat, p.lon), t: p.t, e: p.e })), r)[0], g = lineOf(got, r, () => 7); let was = null;
  for (let t = 0; t < got.secs; t += 0.5) { const q = ghostAt(g, t, REAL.EVERY); assert.ok(q && Number.isFinite(q.x) && q.y === 7); let m = Infinity; for (let s = 0; s < r.len; s += 1) { const p = pointAt(r.pts, s); m = Math.min(m, Math.hypot(p.x - q.x, p.z - q.z)); } assert.ok(m < 0.8, `${m}`); if (was) assert.ok(Math.hypot(q.x - was.x, q.z - was.z) < 0.5 * 14, `no leaps: ${t}`); was = q; }
  const e = ghostAt(g, got.secs, REAL.EVERY), p = pointAt(r.pts, r.len - REAL.END); assert.ok(Math.hypot(e.x - p.x, e.z - p.z) < 3); assert.ok(Math.abs(g.length / 4 * REAL.EVERY - got.secs) < 0.5);
});
test('a day out: the ways down, without the climbs, the flat and the drive home; where it was; and which trails they were', () => {
  const A = winding(0, 0), B = winding(900, 200, 9), far = winding(300, 1600, 5), a = ridden(A), up = (from, to, t0, secs, e0, e1) => Array.from({ length: Math.round(secs / 5) }, (_, i) => { const k = i / (secs / 5); return { ...F.toGeo(from.x + (to.x - from.x) * k, from.z + (to.z - from.z) * k), e: e0 + (e1 - e0) * k, t: T0 + t0 + i * 5 }; });
  const foot = (r) => r.pts.at(-1), parts = [a.P], low = 1400 - A.len * fall; let t = a.end + 10; const lift = (x, y, e0, e1, secs) => { parts.push(up(x, y, t, secs, e0, e1)); t += secs + 10; }, go = (r, o) => { const q = ridden(r, { from: t, top: 1400, ...o }); parts.push(q.P); t += q.end + 10; return q; };
  lift(foot(A), B.pts[0], low, 1400, 700); const b = go(B, { seed: 4 }); lift(foot(B), A.pts[0], 1400 - B.len * fall, 1400, 800); const a2 = go(A, { v: () => 9, seed: 6 }); lift(foot(A), far.pts[0], low, 1400, 600); const c = go(far, { seed: 7 });
  parts.push(up(foot(far), { x: 9000, z: 9000 }, t, 300, 1400 - far.len * fall, 900)); const ride = readRide(bytes(gpx(parts.flat())), 'day.gpx'), ways = waysDown(ride.legs); assert.equal(ways.length, 4, ways.map((w) => `${w.len | 0} ${w.drop | 0} ${w.secs | 0}`).join('; '));
  ways.forEach((w, i) => { const r = [A, B, A, far][i]; assert.ok(Math.abs(w.len - r.len) < r.len * 0.08 && Math.abs(w.drop - r.len * fall) < 6, `${i}: ${w.len} ${r.len}, ${w.drop}`); });
  const hub = hubOf(ways), h = F.toLocal(hub.lat, hub.lon); assert.equal(hub.n, 4); assert.ok(Math.hypot(h.x - 500, h.z - 800) < 700);
  const got = foundIn(ways, [B, winding(-800, 0), A], F); assert.deepEqual(got.on.map((o) => [o.route === A ? 'A' : 'B', o.runs.length]), [['A', 2], ['B', 1]]); assert.ok(Math.abs(got.on[0].best.secs - a2.secs) < 2.5 && Math.abs(got.on[1].best.secs - b.secs) < 2.5);
  assert.equal(got.off.length, 1); const o = got.off[0]; assert.ok(Math.abs(o.len - far.len) < far.len * 0.1);
  // and what is on no map can be built, and your time on it is known
  const t1 = trailFrom(o, 'Secret'), d = decodeTrail(codeOf(t1.line, t1, F)); assert.ok(d); assert.equal(d.name, 'Secret'); const pts = d.pts.map((p) => F.toLocal(p.lat, p.lon)), r = { pts, len: lengthOf(pts) }, mine = timesOn(o.pts, r); assert.equal(mine.length, 1); assert.ok(Math.abs(mine[0].secs - c.secs) < c.secs * 0.05, `${mine[0].secs} ${c.secs}`);
});
test('kept in a few kilobytes: the same times come out of the book, and only your rides are in it', () => {
  const r = winding(), R = ridden(r), ride = readRide(bytes(gpx(R.P)), 'x.gpx'), e = entry(ride, 'Whistler'); assert.ok(e.w.length < 4000, `${e.w.length}`); assert.equal(e.n, 1); assert.equal((() => { const b = new RideBook({ getItem: () => JSON.stringify([{ ...e, place: '' }]), setItem() {} }); return b.all[0].place; })(), ''); const back = unpackRide(e.w); assert.equal(back.length, 1);
  const secs = timesOn(local(back[0], F), r)[0].secs; assert.ok(Math.abs(secs - R.secs) < 2.5, `${secs} ${R.secs}`); assert.equal(packRide({ at: ride.at }, back).length > 0, true);
  const m = new Map(), store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { if (v.length > 30000) throw new Error('full'); m.set(k, v); } }, book = new RideBook(store); for (let i = 0; i < 20; i++) book.add({ ...e, id: `ride-${i}` }); assert.ok(book.all.length >= 3 && book.all.length <= REAL.KEEP); assert.equal(book.all[0].id, 'ride-19'); book.drop('ride-19'); assert.equal(book.all[0].id, 'ride-18');
  m.set('dirtline:rides', '{"x":'); assert.deepEqual(book.all, []); for (const bad of ['', '!!', 'AAAA', e.w.slice(0, 50), null]) assert.ok(unpackRide(bad) === null || Array.isArray(unpackRide(bad)));
  const flat = readRide(bytes(gpx(R.P.map((p) => ({ ...p, e: 300 })))), 'x'); assert.equal(entry(flat), null);
});
test('the featured mountain it was on: the one that has most of it in reach, and none when you rode somewhere else', () => {
  const at = (x, z) => ({ id: `${x},${z}`, ...F.toGeo(x, z) }), spots = [at(5000, 3000), at(-9000, 0), at(0, 5200), at(400000, 0)], way = (r) => ({ pts: r.pts.map((p) => F.toGeo(p.x, p.z)) }), W = [way(winding()), way(winding(300, -400))];
  assert.equal(spotOf(W, spots).id, '0,5200'); assert.equal(spotOf(W, [at(0, 9000), at(-9000, 0)]), null); assert.equal(spotOf([...W, way(winding(5200, 2900)), way(winding(4200, 2000))], spots).id, '5000,3000'); assert.equal(spotOf([], spots), null);
});
