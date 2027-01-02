// Accuracy of how other riders are drawn: a rider carving a circle at a steady 12 m/s, sent at 6 Hz
// over a jittery, lossy link from a device whose clock is nowhere near ours. Checks the drawn rider
// is where they really were, moves every frame at the right speed (no freezes or lurches), copes
// with gaps and teleports, and fits remote bikes to the local ground.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFrame } from '../src/geo.js';
import { TrailIndex, pointAt, trailAhead } from '../src/trails.js';
import { Interp, STALL, Crew, EXTRAP, ROLL, LEAD, MIN_DELAY, MAX_DELAY, SEND_HZ, FAR_HZ, IDLE_HZ, groundFit, geoDist, encodeState, decodeState } from '../src/crew.js';

const LAT0 = 50.1, LON0 = -122.95, KX = 111320 * Math.cos(LAT0 * Math.PI / 180);
const R = 30, V = 12, W = V / R;                       // circle radius m, speed m/s, rad/s
function truth(ms) {                                     // sender time ms → metres east/north + pose
  const a = W * ms / 1000;
  return { x: R * Math.sin(a), z: R * (1 - Math.cos(a)), yaw: a - Math.PI / 2 };   // (east, then to the left; yaw as the game has it: 0 north, a quarter to the left is west)
}
const toGeo = (p) => ({ lat: LAT0 + p.z / 111320, lon: LON0 + p.x / KX });
const toM = (g) => ({ x: (g.lon - LON0) * KX, z: (g.lat - LAT0) * 111320 });
function rng(seed) { let x = seed; return () => { x = (x * 1664525 + 1013904223) % 4294967296; return x / 4294967296; }; }

// run a link and render at 60 fps; returns per-frame records
function simulate({ jitter = 120, base = 60, loss = 0.1, skew = 5e8, seed = 7, ms = 20000, gaps = [] } = {}) {
  const it = new Interp(), r = rng(seed), inbox = [];
  for (let ts = 0; ts < ms; ts += 1000 / SEND_HZ) {
    if (r() < loss || gaps.some(([a, b]) => ts >= a && ts < b)) continue;
    const p = truth(ts), g = toGeo(p);
    inbox.push({ arrive: ts + base + r() * jitter, s: { t: Math.round(ts + skew), ...g, y: 1000, yaw: p.yaw, speed: V, pitch: 0, lean: 0 } });
  }
  inbox.sort((a, b) => a.arrive - b.arrive);
  const frames = []; let k = 0;
  for (let now = 0; now < ms; now += 1000 / 60) {
    while (k < inbox.length && inbox[k].arrive <= now) { it.push(inbox[k].s, inbox[k].arrive); k++; }
    const o = it.sample(now); if (!o) continue;
    const m = toM(o), tr = truth(it.rt - skew);
    frames.push({ now, m, err: Math.hypot(m.x - tr.x, m.z - tr.z), behind: now - (it.rt - skew), delay: it.delay });
  }
  return frames;
}
const steps = (fr) => fr.slice(1).map((f, i) => Math.hypot(f.m.x - fr[i].m.x, f.m.z - fr[i].m.z));

test('a jittery, lossy link draws the rider where they really were', () => {
  const fr = simulate().filter((f) => f.now > 2000);
  const errs = fr.map((f) => f.err), mean = errs.reduce((a, b) => a + b) / errs.length;
  assert.ok(mean < 0.25, `mean error ${mean.toFixed(3)} m`);
  assert.ok(Math.max(...errs) < 1.2, `worst error ${Math.max(...errs).toFixed(3)} m`);
});

test('the rider moves every frame at their real speed: no freezes, no lurches', () => {
  const fr = simulate().filter((f) => f.now > 2000), st = steps(fr), want = V / 60;
  const lo = Math.min(...st) / want, hi = Math.max(...st) / want;
  assert.ok(lo > 0.6, `slowest frame ${(lo * 100).toFixed(0)}% of real speed`);
  assert.ok(hi < 1.4, `fastest frame ${(hi * 100).toFixed(0)}% of real speed`);
});

test('the delay adapts: short on a clean link, longer on a bad one, never unbounded', () => {
  const clean = simulate({ jitter: 5, loss: 0 }).filter((f) => f.now > 5000);
  const bad = simulate({ jitter: 250, loss: 0.2 }).filter((f) => f.now > 5000);
  const avg = (a) => a.reduce((s, f) => s + f.behind, 0) / a.length;
  // clean: about one snapshot gap plus a little, on top of the 60 ms trip (old fixed delay: 260 + trip)
  assert.ok(avg(clean) < 300, `clean link draws ${avg(clean).toFixed(0)} ms behind`);
  assert.ok(avg(bad) > avg(clean) + 80, 'a jittery link buys itself more slack');
  assert.ok(bad.every((f) => f.delay <= MAX_DELAY));
  // and still no freezes on the bad link
  const st = steps(bad); assert.ok(Math.min(...st) > 0, 'never stands still');
});

test('a dropout: the rider coasts on, then the catch-up is eased, not snapped', () => {
  const fr = simulate({ loss: 0, jitter: 20, gaps: [[8000, 8500]] });
  const around = fr.filter((f) => f.now > 8000 && f.now < 9800);
  const st = steps(around), want = V / 60;
  assert.ok(Math.min(...st) > 0, 'keeps moving through a half-second gap');
  assert.ok(Math.max(...st) < want * 3, `largest single-frame jump ${(Math.max(...st)).toFixed(2)} m`);
  const late = fr.filter((f) => f.now > 10500);
  assert.ok(Math.max(...late.map((f) => f.err)) < 0.6, 'back on the true path after the gap');
});

test('coasting slows after EXTRAP ms and comes to rest, without a dead stop, and a crashed rider never coasts', () => {
  const it = new Interp(), g = (t, z, crashed = false) => ({ t, lat: LAT0 + z / 111320, lon: LON0, y: 1000, yaw: 0, crashed });
  it.push(g(0, 0), 0); it.push(g(100, 1), 100);
  assert.ok(Math.abs(it.raw(100 + EXTRAP).z - (1 + EXTRAP / 100)) < 1e-6);
  assert.equal(it.raw(100 + EXTRAP + 3000).z, it.raw(100 + EXTRAP + ROLL).z); assert.ok(Math.abs(it.raw(100 + EXTRAP + ROLL).z - it.raw(100 + EXTRAP).z - ROLL / 200) < 1e-6);
  for (let t = 100, v = 1, z = 1; t < 1200; t += 10) { const q = it.raw(t + 10).z - it.raw(t).z; if (t > 100 + EXTRAP) assert.ok(q <= v + 1e-9 && v - q < 0.005, 'slower and slower'); v = q; z += q; }
  it.push(g(200, 2, true), 200);
  assert.equal(it.raw(900).z, it.raw(200).z);
});

test('a teleport jumps straight there instead of sliding across the mountain', () => {
  const it = new Interp(), g = (t, x) => ({ t, lat: LAT0, lon: LON0 + x / KX, y: 1000, yaw: 0 });
  let now = 0;
  for (let t = 0; t <= 2000; t += 167) { it.push(g(t, t / 1000 * 10), t + 50); now = t + 60; it.sample(now); }
  it.push(g(2170, 2000), 2220);                 // "Ride to": 2 km away
  for (let t = 2337; t < 3500; t += 167) it.push(g(t, 2000 + (t - 2170) / 100), t + 50);
  // a moment later it is drawn at the new spot, and no frame in between is part way across
  const xs = []; for (let n = 2230; n < 3500; n += 16) xs.push(toM(it.sample(n)).x);
  assert.ok(xs.every((x) => x < 40 || x > 1990), `drawn between: ${xs.filter((x) => x >= 40 && x <= 1990).map((x) => x.toFixed(0))}`);
  assert.ok(xs[xs.length - 1] > 1995);
});

test('a long lift runs faster than the teleport limit: a friend on it still glides, and lag says how late the picture is', () => {
  const it = new Interp(), v = 140, g = (t) => ({ t, lat: LAT0, lon: LON0 + v * t / 1000 / KX, y: 1000, yaw: 0, lift: true }), xs = [];
  for (let n = 0, t = 0; n < 4000; n += 16) { while (t + 50 <= n) { it.push(g(t), t + 50); t += 167; } const s = it.sample(n); if (n > 1500) { xs.push(toM(s).x); assert.ok(Math.abs(toM(s).x + v * s.lag / 1000 - v * (n - 50) / 1000) < 1.5, 'where they were, plus the way since'); } }
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] > v * 0.016 * 0.6 && xs[i] - xs[i - 1] < v * 0.016 * 1.5, `${xs[i] - xs[i - 1]} m in a frame`);
});

test('remote bikes sit on the local ground, easing in, but keep their own height when ours is off', () => {
  const st = {};
  assert.equal(groundFit(st, 1000, 1002, 0.016), 1002, 'first frame: straight onto the ground');
  // ground under them now 3 m lower (they rode onto ground our copy has lower): eases over a few frames
  let y = 0; for (let i = 0; i < 3; i++) y = groundFit(st, 1000, 999, 0.016);
  assert.ok(y > 999 && y < 1002, `easing, at ${y}`);
  for (let i = 0; i < 60; i++) y = groundFit(st, 1000, 999, 0.016);
  assert.ok(Math.abs(y - 999) < 0.01);
  // our ground there is not loaded (NaN) or wildly different: use what they sent
  const s2 = {}; assert.equal(groundFit(s2, 1000, NaN, 0.016), 1000);
  const s3 = {}; assert.equal(groundFit(s3, 1000, 1040, 0.016), 1000);
});

test('send rate follows who can see you: near 6 Hz, far 2 Hz, still 1 Hz; newcomers hear at once', async () => {
  const rooms = new Set(); let clock = 0;
  // one shared room (rate test): ears for neighbouring cells just stay out of it
  const mk = () => { const t = { fns: [], pf: [], sent: 0, async join(r, me, o = {}) { this.me = me; if (o.listen) return; rooms.add(this); for (const o of rooms) o.pf.forEach((f) => f([...rooms].filter((x) => x !== o).map((x) => x.me))); },
    send(m) { this.sent++; for (const o of rooms) if (o !== this) o.fns.forEach((f) => f({ ...m, from: this.me.id }, this.me.id)); },
    update() {}, onMessage(f) { this.fns.push(f); }, onPeers(f) { this.pf.push(f); }, leave() { rooms.delete(this); } }; return t; };
  const a = new Crew(mk, { id: 'a', name: 'A' }, { clock: () => clock }), b = new Crew(mk, { id: 'b', name: 'B' }, { clock: () => clock });
  await a.place(LAT0, LON0); await b.place(LAT0, LON0);
  const run = (lat, n = 60) => { const s0 = a.t.sent; for (let i = 0; i < n; i++) { clock += 50; a.tick({ lat, lon: LON0, y: 1000, yaw: 0, speed: 10 }); } return (a.t.sent - s0) / (n * 0.05); };
  b.tick({ lat: LAT0, lon: LON0, y: 1000, yaw: 0, speed: 10 });            // b says where it is
  assert.ok(Math.abs(run(LAT0 + 0.001) - SEND_HZ) <= 1, 'b is 110 m away: full rate');
  assert.ok(Math.abs(run(LAT0 + 0.05) - FAR_HZ) <= 0.5, 'b is 5.5 km away: map-dot rate');
  for (let i = 0; i < 50; i++) { clock += 50; a.tick({ lat: LAT0, lon: LON0, y: 1000, yaw: 0, speed: 0 }); }
  const s0 = a.t.sent; for (let i = 0; i < 100; i++) { clock += 50; a.tick({ lat: LAT0, lon: LON0, y: 1000, yaw: 0, speed: 0 }); }
  assert.ok(a.t.sent - s0 <= 5 * IDLE_HZ + 1, 'standing still: 1 Hz');
  // a third rider joins: a's next tick goes out at once even though it sent a moment ago
  const c = new Crew(mk, { id: 'c', name: 'C' }, { clock: () => clock });
  const before = a.t.sent; await c.place(LAT0, LON0); clock += 1; a.tick({ lat: LAT0, lon: LON0, y: 1000, yaw: 0, speed: 0 });
  assert.equal(a.t.sent, before + 1);
  assert.equal(c.peers.get('a').interp.buf.length, 1, 'the newcomer can draw a straight away');
  assert.ok(Math.abs(geoDist(50, -122, 50.001, -122) - 111.32) < 0.01);
});

test('the full pose crosses the wire: steering, suspension, crash spin, body lean, skid', () => {
  const s = { lat: LAT0, lon: LON0, y: 1000, yaw: 0.5, speed: 9, steer: 0.4321, susp: 0.1234, spin: 2.345, fwd: -0.66, skid: 1.26, crashed: true };
  const d = decodeState(JSON.parse(JSON.stringify(encodeState(s, 0))));
  assert.deepEqual([d.steer, d.susp, d.spin, d.fwd, d.skid], [0.43, 0.12, 2.35, -0.66, 1.3]);
  assert.ok(JSON.stringify(encodeState(s, 0)).length < 110, 'still small');
  // older senders (no fine pose) and junk decode to a neutral pose; wild values are clamped
  const old = decodeState(encodeState(s, 0).slice(0, 10));
  assert.deepEqual([old.steer, old.susp, old.spin, old.fwd, old.skid], [0, 0, 0, 0, 0]);
  const wild = decodeState([...encodeState(s, 0).slice(0, 10), [99, 99, 999, 99, 99]]);
  assert.deepEqual([wild.steer, wild.susp, wild.spin, wild.fwd, wild.skid], [1.5, 0.5, 50, 1, 5]);
  // and it blends between snapshots like the rest of the pose
  const it = new Interp(), g = (t, steer, susp) => ({ t, lat: LAT0 + t * 1e-8, lon: LON0, y: 1000, yaw: 0, steer, susp });
  it.push(g(0, 0, 0), 0); it.push(g(100, 0.4, 0.2), 100);
  const m = it.raw(50);
  assert.ok(Math.abs(m.steer - 0.2) < 1e-9 && Math.abs(m.susp - 0.1) < 1e-9);
});

test('a sender that stalls for a second (tab hitch): the catch-up glides, never faster than 1.8x real speed (was 4.5x)', () => {
  const fr = simulate({ loss: 0, jitter: 20, gaps: [[8000, 9000]] });
  const st = steps(fr.filter((f) => f.now > 8000 && f.now < 11000)), want = V / 60;
  assert.ok(Math.max(...st) <= want * 1.8, `largest frame ${(Math.max(...st) / want).toFixed(2)}x real speed`);
  assert.ok(Math.max(...fr.filter((f) => f.now > 12000).map((f) => f.err)) < 0.6, 'back on the true path two seconds later');
});

test('corrections never make a moving rider look stopped: the slowest frame stays above 40% of real speed (dropouts up to 0.4 s; longer ones hold, see above)', () => {
  for (const [jitter, loss, gaps] of [[120, 0.1, []], [250, 0.2, []], [20, 0, [[8000, 8400]]], [60, 0.05, [[5000, 5400], [12000, 12350]]]]) {
    const fr = simulate({ jitter, loss, gaps }).filter((f) => f.now > 2000), st = steps(fr), want = V / 60;
    const lo = Math.min(...st) / want, hi = Math.max(...st) / want;
    assert.ok(lo > 0.4 && hi < 1.8, `jitter ${jitter}, loss ${loss}, gaps ${JSON.stringify(gaps)}: frames from ${(lo * 100).toFixed(0)}% to ${(hi * 100).toFixed(0)}% of real speed`);
  }
});

// a steady 40 ms link at 15 a second; whatever should land while our own screen is frozen lands when it wakes
function frozen(stalls, { ms = 24000, hz = 15, jitter = 8, every = 0 } = {}) {
  const it = new Interp(), r = rng(11), inbox = [], frames = []; let k = 0, n = 0;
  for (let ts = 0; ts < ms; ts += 1000 / hz) {
    let at = ts + 40 + r() * jitter; if (every && n++ % every === 0) at += 260;   // every: each so many snapshots, one comes late
    for (const [a, b] of stalls) if (at >= a && at < b) at = b + (ts - a) * 1e-3;
    const p = truth(ts); inbox.push({ at, s: { t: ts, ...toGeo(p), y: 1000, yaw: p.yaw, speed: V } });
  }
  for (let i = 1; i < inbox.length; i++) inbox[i].at = Math.max(inbox[i].at, inbox[i - 1].at);   // in order, as the relay delivers
  for (let now = 0; now < ms; now += 1000 / 60) {
    if (stalls.some(([a, b]) => now >= a && now < b)) continue;
    while (k < inbox.length && inbox[k].at <= now) { it.push(inbox[k].s, inbox[k].at); k++; }
    const o = it.sample(now); if (!o) continue; const m = toM(o), tr = truth(now); frames.push({ now, m, off: Math.hypot(m.x - tr.x, m.z - tr.z), delay: it.delay });
  }
  return frames;
}
const during = (fr, a, b, k) => { const q = fr.filter((f) => f.now >= a && f.now < b); return q.reduce((s, f) => s + f[k], 0) / q.length; };

test('one freeze of a second (land loading on a phone): the friend is back where they are, not most of a second behind for ten', () => {
  const calm = during(frozen([]), 9000, 12000, 'off'), fr = frozen([[8000, 9100]]);
  assert.ok(calm < 2.6, `steady link: ${calm.toFixed(1)} m behind at ${V} m/s`);
  const after = during(fr, 9700, 12000, 'off'); assert.ok(after < calm + 1.5, `${after.toFixed(1)} m behind afterwards, ${calm.toFixed(1)} before (was 4.5)`);
  assert.ok(Math.max(...fr.filter((f) => f.now > 9100).map((f) => f.delay)) <= 1000 / 15 + STALL.LONE + 40, 'the delay never jumps for it');
  // and they glide there
  const q = fr.filter((f) => f.now > 9900), st = steps(q); assert.ok(Math.max(...st) < 1.5 * V / 60 && Math.min(...st) > 0.5 * V / 60, `${(Math.min(...st) * 60 / V).toFixed(2)}..${(Math.max(...st) * 60 / V).toFixed(2)} of their speed`);
});

test('freezes that keep coming, and a link that keeps being late, still buy slack', () => {
  const again = frozen([[6000, 6600], [9000, 9600], [12000, 12600], [15000, 15600]]);
  assert.ok(Math.max(...again.filter((f) => f.now > 9600 && f.now < 10500).map((f) => f.delay)) > 500, 'the second one within ten seconds is a pattern');
  const late = frozen([], { every: 5 });   // every fifth 260 ms late, all the time
  assert.ok(during(late, 6000, 20000, 'delay') > 250, `${during(late, 6000, 20000, 'delay').toFixed(0)} ms`);
  const st = steps(late.filter((f) => f.now > 6000)); assert.ok(Math.min(...st) > 0.5 * V / 60 && Math.max(...st) < 1.5 * V / 60, 'so nobody freezes or lurches on it');
  // far apart, each one stands alone
  assert.ok(Math.max(...frozen([[4000, 5000], [17000, 18000]]).filter((f) => f.now > 5000).map((f) => f.delay)) < 250);
});

test('no news for a moment: they ride on round their bend, and come down out of the air onto the ground, no further', () => {
  // a circle of 30 m at 12 m/s, and the last snapshot is half a second old
  const it = new Interp(); for (let t = 0; t <= 1000; t += 100) { const p = truth(t); it.push({ t, ...toGeo(p), y: 1000, yaw: p.yaw, speed: V }, t); }
  const o = it.raw(1450), w = truth(1450), m = toM({ lat: LAT0, lon: LON0 }), at = { x: it.o.lon === LON0 ? o.x : o.x + toM(it.o).x - m.x, z: o.z + toM(it.o).z - m.z }, off = Math.hypot(at.x - w.x, at.z - w.z);
  assert.ok(off < 0.25, `${off.toFixed(2)} m off after 450 ms`); const straight = { x: truth(1000).x + (truth(1000).x - truth(900).x) * 4.5, z: truth(1000).z + (truth(1000).z - truth(900).z) * 4.5 }; assert.ok(Math.hypot(straight.x - w.x, straight.z - w.z) > 0.5, 'straight on it was over half a metre');
  // off a lip at 4 m/s up, over level ground at 1000
  const fly = (t) => 1000 + 4 * t / 1000 - 9.81 / 2 * (t / 1000) ** 2, up = new Interp(); up.floor = () => 1000;
  for (let t = 0; t <= 300; t += 100) up.push({ t, lat: LAT0 + t * 1e-7, lon: LON0, y: fly(t), yaw: 0, speed: 11, air: t > 0 }, t);
  for (const t of [350, 500, 700]) assert.ok(Math.abs(up.raw(t).y - fly(t)) < 0.02, `at ${t} ms ${up.raw(t).y} for ${fly(t)}`); assert.ok(up.raw(1100).y === 1000 && up.raw(1100).air === false && up.raw(700).air, 'down, and then it rolls');
  for (const t of [140, 250]) assert.ok(Math.abs(up.raw(t).y - fly(t)) < 1e-6, 'between two snapshots in the air it is the very arc');
  // ground not loaded yet: it falls on
  const no = new Interp(); no.floor = () => NaN; for (let t = 0; t <= 300; t += 100) no.push({ t, lat: LAT0, lon: LON0, y: fly(t), yaw: 0, speed: 11, air: true }, t); assert.ok(no.raw(1100).air && Number.isFinite(no.raw(1100).y));
});

test('a turn goes the way the game turns: a bike steered left by its own numbers is still going left when nothing more is heard', () => {
  const F = makeFrame(LAT0, LON0); for (const turn of [0.6, -0.6]) { let x = 0, z = 0, yaw = 1, t = 0; const it = new Interp(), step = (s) => { for (let i = 0; i < s * 1000; i++, t++) { yaw += turn / 1000; x += -Math.sin(yaw) * 0.012; z += -Math.cos(yaw) * 0.012; } };   // (as src/bike.js moves it)
    for (let n = 0; n < 8; n++) { it.push({ t, ...F.toGeo(x, z), y: 1000, yaw, speed: 12 }, t); step(0.1); } step(0.35); const o = it.raw(t), g = F.toLocal(it.o.lat + o.z / 111320, it.o.lon + o.x / it.o.kx); assert.ok(Math.hypot(g.x - x, g.z - z) < 0.3, `${turn}: ${Math.hypot(g.x - x, g.z - z).toFixed(2)} m off`); assert.ok(Math.abs(o.yaw - yaw) < 0.03); }
});

test('no news while on a trail: they ride on along it, as far to its side as they were, either way, and for longer; off it they go round their bend', () => {
  // an S of two bends; the last that is heard of them is on the straight before it
  const pts = []; { let x = 0, z = 0, h = 0; for (let m = 0; m <= 90; m++) { pts.push({ x, z }); h += m > 30 && m <= 42 ? 0.09 : m > 42 && m <= 54 ? -0.09 : 0; x += -Math.sin(h); z += -Math.cos(h); } }
  const F = makeFrame(LAT0, LON0), t0 = { id: 'a', kind: 'mtb', width: 1.6, pts, len: 90 }, index = new TrailIndex([t0]), at = (m, side) => { const a = pointAt(pts, m), b = pointAt(pts, m + 1), c = pointAt(pts, m - 1), L = Math.hypot(b.x - c.x, b.z - c.z); return { x: a.x - (b.z - c.z) / L * side, z: a.z + (b.x - c.x) / L * side }; };
  for (const [from, dir] of [[24, 1], [60, -1]]) for (const known of [true, false]) {
    const it = new Interp(); if (known) it.way = (lat, lon, yaw) => trailAhead(index, F, lat, lon, yaw); const V = 10; for (let t = 0; t <= 500; t += 100) { const p = at(from - dir * (500 - t) / 1000 * V, 0.4), q = pointAt(pts, from); it.push({ t, ...F.toGeo(p.x, p.z), y: 1000, yaw: Math.atan2(-q.dx * dir, -q.dz * dir), speed: V }, t); }
    const miss = (ms) => { const o = it.raw(500 + ms), g = F.toLocal(it.o.lat + o.z / 111320, it.o.lon + o.x / it.o.kx), w = at(from + dir * ms / 1000 * V, 0.4); return Math.hypot(g.x - w.x, g.z - w.z); };
    if (known) for (const ms of [50, 200, 400, 600, 800]) assert.ok(miss(ms) < 0.25, `${dir} ${ms} ms: ${miss(ms).toFixed(2)} m`); else assert.ok(miss(800) > 1, `${miss(800)}`);
    let last = null; for (let ms = 0; ms < 2000; ms += 16) { const o = it.raw(500 + ms); if (last) { const d = Math.hypot(o.x - last.x, o.z - last.z); assert.ok(d < V * 0.016 * 1.3, `${d}`); } last = o; } assert.ok(Math.abs(it.raw(3000).x - it.raw(5000).x) < 1e-9, 'and comes to rest');
  }
  // across a trail, or beside it, is not on it
  const p = at(20, 0), g = F.toGeo(p.x, p.z), far = F.toGeo(p.x + 3, p.z); assert.equal(trailAhead(index, F, g.lat, g.lon, 1.2), null); assert.equal(trailAhead(index, F, far.lat, far.lon, 0), null); assert.ok(trailAhead(index, F, g.lat, g.lon, 0));
  // past the trail's end: straight on
  const e = at(88, 0), G = F.toGeo(e.x, e.z), on = trailAhead(index, F, G.lat, G.lon, 0)(12); assert.ok(Math.abs(Math.hypot(on.x, on.z) - 12) < 0.01);
});

test('a friend beside you is drawn nearer to where they are now, sits steady on the bike, and a correction of how they lean is eased', () => {
  const clean = simulate({ jitter: 5, loss: 0 }).filter((f) => f.now > 5000), behind = clean.reduce((s, f) => s + f.behind, 0) / clean.length, gap = 1000 / SEND_HZ; assert.ok(behind < 60 + 5 + gap + 60 - LEAD && MIN_DELAY < gap, `${behind} ms`);
  const it = new Interp(), lean = (t) => 0.5 * Math.sin(t / 250); let last = null, most = 0; for (let t = 0, n = 0; t < 8000; t += 16) { if (t >= n * 66) { if (n % 7 !== 3) it.push({ t: n * 66, lat: LAT0, lon: LON0, y: 1000, yaw: 0, speed: 0, lean: lean(n * 66) }, t + (n % 5) * 9); n++; } const o = it.sample(t); if (o && t > 2000) { if (last != null) most = Math.max(most, Math.abs(o.lean - last)); assert.ok(Math.abs(o.lean - lean(it.rt)) < 0.12, `${o.lean} for ${lean(it.rt)}`); } last = o && o.lean; }
  assert.ok(most < 0.5 * 16 / 250 * 2.2, `the most it turned in a frame ${most}`);
});

test('the crew tells every rider it follows where the ground is, also those who came before the land', () => {
  const c = new Crew(() => ({ onMessage() {}, onPeers() {} }), { id: 'me', name: 'A' }), it = c.follow(); assert.ok(Number.isNaN(it.floor(50, -122))); c.ground = (lat, lon) => lat + lon; assert.equal(it.floor(50, -122), -72); assert.equal(it.way(50, -122, 0), null); c.wayOf = (lat, lon, yaw) => yaw; assert.equal(it.way(50, -122, 3), 3);
});
