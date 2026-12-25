// The other rider on the trail: rides as a rider can (corners, lips, landings), lets you by, never pops up in front of you, and is
// there only when you ride alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LOCALS as L, Local, Locals, lineAt, bend, comesOut } from '../src/locals.js';
import { GESTURE } from '../src/gesture.js';
import { FeatureIndex, planFeatures, progressAlong } from '../src/trails.js';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`);
// a winding trail down a hill, with its jumps and berms
const trail = (wind = 1.1, n = 120) => { const pts = []; let x = 0, z = 0; for (let i = 0; i < n; i++) { pts.push({ x, z }); const h = Math.sin(i * 0.35) * wind; x += Math.sin(h) * 7; z -= Math.cos(h) * 7; } return { id: 'q', name: 'Q', kind: 'mtb', gravity: true, diff: 2, width: 1.4, pts, len: (n - 1) * 7 }; };
const hill = (run, jumps = true) => { const F = new FeatureIndex(jumps ? planFeatures([run]) : []); return (x, z) => 500 + z * 0.14 + F.height(x, z); };
const STEP = 1 / 60;

test('they ride a whole trail: on its line, in the air off its jumps, down again onto the ground, and stop at the bottom', () => {
  const run = trail(), H = hill(run), o = new Local(run, 20, 0.8); let flights = 0, was = 0, high = 0, t = 0;
  for (; t < 200 && !o.done; t += STEP) {
    const y0 = o.y; o.step(STEP, H); assert.ok([o.x, o.y, o.z, o.yaw, o.pitch, o.lean, o.v].every(Number.isFinite));
    const p = lineAt(run.pts, o.s); near(Math.hypot(o.x - p.x, o.z - p.z), 0, 1e-6, 'on the line'); assert.ok(progressAlong(run, o.x, o.z).dist < 1.2);
    if (o.air && !was) flights++; was = o.air; const over = o.y - H(o.x, o.z); high = Math.max(high, over); assert.ok(over > -0.16, `${over} into the ground at ${o.s}`); if (!o.air) assert.ok(over < 0.3, `${over} above it, and not in the air`);
    if (y0 != null) assert.ok(Math.abs(o.y - y0) < 0.2, 'no jolt'); assert.ok(o.air < 1.6, 'nobody flies for ever'); assert.ok(o.v < L.PACE[1] + 0.01 && Math.abs(o.lean) <= L.LEAN);
  }
  assert.ok(o.done && o.s > run.len - 4 && o.s <= run.len, `stopped at ${o.s} of ${run.len}`); assert.ok(flights >= 5 && high > 0.3, `${flights} jumps, ${high} m`); assert.ok(run.len / t > 3.5, 'at a rider\'s pace');
});

test('corners: no faster than the tyres hold, leaning into them and turning the way the trail does', () => {
  const run = trail(1.5), H = hill(run, false), o = new Local(run, 20, 1); let tight = 0, off = 0, both = [0, 0];
  for (let t = 0; t < 200 && o.s < run.len - 40; t += STEP) {
    o.step(STEP, H); const k = bend(run.pts, o.s), g = o.v * o.v * Math.abs(k); assert.ok(g < L.GRIP * 1.25, `${g} m/s² sideways at ${o.s}`); if (g > 3 && t > 1) { tight++; assert.ok(o.lean * k > 0, 'into the corner'); both[k > 0 ? 1 : 0]++; off += Math.abs(Math.tan(o.lean) - o.v * o.v * k / L.G); }
  }
  assert.ok(tight > 100 && both[0] > 20 && both[1] > 20); assert.ok(off / tight < 0.12, `as far as it takes: ${off / tight}`);
  // right is right: towards +x while riding to -z is a lean to the right
  const pts = Array.from({ length: 30 }, (_, i) => ({ x: 20 - 20 * Math.cos(i / 20), z: -20 * Math.sin(i / 20) })); assert.ok(bend(pts, 15) > 0); near(bend(pts, 15), 1 / 20, 0.01, 'of a bend 20 m wide');
});

test('the same ride at 20 frames a second as at 120', () => {
  const at = (hz) => { const run = trail(), o = new Local(run, 20, 0.6), H = hill(run); for (let i = 0; i < 40 * hz; i++) o.step(1 / hz, H); return o.s; }, a = at(20), b = at(120); near(a, b, 6, 'm along after 40 s'); assert.ok(b > 200);
});

test('with you on their wheel they pull over and ease off, and go back to the line when you are past', () => {
  const run = trail(0.2), H = hill(run, false), o = new Local(run, 30, 0.5), you = { x: 0, z: 0, speed: 10, s: 0 }; let widest = 0, out = null, met = null;
  for (let t = 0; t < 40; t += STEP) {
    you.s += 9.6 * STEP; const side0 = o.side; o.step(STEP, H, you); const gap = o.s - you.s; assert.ok(Math.abs(o.side - side0) <= L.OVER * STEP + 1e-9, 'no sideways snap');
    if (gap > L.WHEEL + 0.5) assert.equal(o.side, 0, 'on the line until you are there'); if (Math.abs(gap) < 0.1 && met == null) met = Math.abs(o.side); widest = Math.max(widest, Math.abs(o.side)); if (gap < -L.PAST - 9) { out = o.side; break; }
  }
  assert.ok(met > 0.9, `room to pass: ${met}`); near(widest, L.ASIDE, 1e-6); near(out, 0, 0.35, 'back on the line');
  const slow = { x: 0, z: 0, speed: 0, s: 22 }, p = new Local(run, 30, 0.5); p.step(STEP, H, slow); assert.equal(p.want, 0, 'nobody makes way for a parked bike'); p.step(STEP, H, { ...slow, s: null, speed: 9 }); assert.equal(p.want, 0, 'nor for one on another trail');
});

test('where they come out: ahead of you on your trail, never in sight close by, not when little trail is left', () => {
  const run = trail(1.1, 200);
  for (let r = 0; r < 1; r += 0.05) {
    const open = comesOut(run, 100, () => false, r), hid = comesOut(run, 100, () => true, r);
    assert.ok(open >= 100 + L.OPEN && open <= 100 + L.AHEAD[1], 'in plain sight only from afar'); assert.ok(hid >= 100 + L.AHEAD[0] && hid <= 100 + L.AHEAD[1]);
    assert.equal(comesOut(run, run.len - L.LEFT - L.AHEAD[0] + 1, () => true, r), null);
  }
});

// a mountain with one trail, and the things main.js hands over
const world = (run) => ({ index: { nearest: (x, z) => { const q = progressAlong(run, x, z); return q.dist < 4 ? { trail: run, dist: q.dist } : null; } }, ground: hill(run, false), height: hill(run) });
const rig = () => { const log = { built: 0, dropped: 0, posed: 0, kicks: 0, marks: 0, unmarks: 0, added: 0 }; const v = () => ({ set(...a) { this.at = a; } }); return [log, new Locals({ scene: { add() { log.added++; } }, kits: 6, build: () => { log.built++; return { visible: true, position: v(), rotation: v() }; }, pose: () => log.posed++, drop: () => log.dropped++, dust() {}, kick: () => log.kicks++, mark: () => log.marks++, unmark: () => log.unmarks++ })]; };
const ride = (l, w, run, { secs = 60, v = 8, alone = true, s = 30, seen = () => true, lift = false } = {}, each) => { let out = null; for (let t = 0; t < secs; t += STEP) { s += v * STEP; const p = lineAt(run.pts, s), you = { x: p.x, z: p.z, speed: v, lift }; out = l.update(STEP, w, [run], you, typeof alone === 'function' ? alone(t) : alone, seen, { x: p.x - p.dx * 5, z: p.z - p.dz * 5 }); if (each && each(out, t, s) === false) break; } return out; };

test('there when you ride alone, and only then', () => {
  const run = trail(1.1, 300), w = world(run);
  let [, l] = rig(), first = null; ride(l, w, run, {}, (o, t, s) => { if (o) { first = { t, d: o.d, ahead: l.one.s - s }; return false; } }); assert.ok(first && first.t >= L.FIRST[0] - 0.1 && first.t < L.FIRST[1] + 4, `after ${first && first.t} s`); assert.ok(first.ahead > L.OPEN - 1 && first.d > 40, 'far off');
  for (const o of [{ alone: false }, { lift: true }, { v: 1 }]) { [, l] = rig(); assert.equal(ride(l, w, run, o), null); assert.equal(l.one, null); }
  // a friend arrives, or a race begins: gone at once, model and tracks as well
  let log; [log, l] = rig(); l.wait = 0; ride(l, w, run, { secs: 20 }); assert.ok(l.one); assert.equal(ride(l, w, run, { secs: 0.1, alone: false }), null); assert.equal(l.one, null); assert.ok(log.unmarks > 0); assert.equal(log.built, log.dropped);
  [, l] = rig(); l.on = false; assert.equal(ride(l, w, run), null);
});

test('drawn whole up close and as one light shape further off, never both, nothing out of the picture; and forgotten once left behind', () => {
  const run = trail(1.1, 400), w = world(run), [log, l] = rig(); l.wait = 0; let far = 0, full = 0, kit = null, met = false, swaps = 0, was = null;
  ride(l, w, run, { secs: 200, v: 10.5 }, (o, t, s) => {
    if (!o) { if (met) return false; return; }
    kit ||= l.kit; assert.equal(!!o.far, !o.model, 'one of the two'); if (was !== null && was !== !!o.far) swaps++; was = !!o.far; if (o.far) { far++; assert.deepEqual(o.far.kit, kit); near(o.far.x, l.one.x, 1e-9); assert.ok(!l.model || !l.model.visible); } else { full++; assert.ok(l.model.visible); near(l.model.position.at[1], l.one.y, 1e-9); } if (l.one.s < s) met = true;
  });
  assert.ok(met && far > 100 && full > 100); assert.ok(swaps <= 6, `${swaps} swaps: no flicker at the edge`); assert.ok(log.kicks > 100 && log.marks > 100);
  const [log2, m] = rig(); m.wait = 0; ride(m, w, run, { secs: 3, seen: (x, y, z) => false }, (o) => { if (o) assert.equal(o.far, null, 'behind you: not drawn'); }); assert.equal(log2.posed, 0);
  // stand still: they ride out of reach and are forgotten
  const [log3, n] = rig(); n.wait = 0; ride(n, w, run, { secs: 1 }); assert.ok(n.one); ride(n, w, run, { secs: 60, v: 0, s: 38 }); assert.equal(n.one, null); assert.equal(log3.built, log3.dropped); assert.ok(n.wait >= L.AGAIN[0] - 60 && n.wait <= L.AGAIN[1]);
});

test('somebody you ride up to greets you, once, and waves back when you wave', () => {
  const run = trail(1.1, 400), w = world(run), [, l] = rig(), up = l.update.bind(l), said = []; let waves = null, one = null, was = null; l.wait = 0; l.update = (dt, ww, runs, you, ...a) => up(dt, ww, runs, { ...you, waves }, ...a);
  ride(l, w, run, { secs: 200, v: 10.5 }, (o) => {
    if (!o) return one ? false : undefined; one ||= l.one; const g = l.fig.spin.sign; if (g.kind && (!was || g.t < was)) said.push([g.kind, o.d]); was = g.kind ? g.t : null; if (said.length === 1 && !g.kind) waves = 'wave';
  });
  assert.deepEqual(said.map((x) => x[0]), ['hi', 'wave']); assert.ok(said[0][1] <= GESTURE.HELLO + 0.5 && said[0][1] > 3, `greeted at ${said[0][1].toFixed(1)} m`);
});
