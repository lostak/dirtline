// Legs (src/legs.js): a human cadence, level pedals when coasting, the outside foot down in a corner, and whether a friend
// or a ghost is pedalling, judged against the real bike physics.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEGS, Legs, Pedalling, cadence, rest, push, ghostMotion, lookIn, Dab } from '../src/legs.js';
import { newBike, step, placeBike } from '../src/bike.js';
import { ghostAt } from '../src/runs.js';
import { buildRider, poseRider } from '../src/model.js';

const rpm = (w) => w * 60 / (2 * Math.PI), H = 1 / 60;
// foot heights over the bottom bracket, as poseRider turns the cranks: right, left; and how far forward the right one is
const right = (c) => Math.cos(c), left = (c) => -Math.cos(c), fore = (c) => Math.sin(c);
const ride = (l, s, secs, dt = H) => { let c; for (let t = 0; t < secs; t += dt) c = l.step(dt, s); return c; };

test('cadence: what real legs do, at every speed', () => {
  let last = 0; for (let v = 0; v <= 17; v += 0.5) { const c = rpm(cadence(v)), s = rpm(cadence(v, true)); assert.ok(c >= last && c >= 45 && c <= 92, `${v} m/s: ${c}`); assert.ok(s >= c && s <= 116); last = c; }
  assert.ok(rpm(cadence(8)) > 78, 'rolling along: over 78');
  const l = new Legs(), a = ride(l, { pedal: true, speed: 9 }, 1), b = ride(l, { pedal: true, speed: 9 }, 2); assert.ok(Math.abs((b - a) / 2 - cadence(9)) < cadence(9) * 0.02, 'and the cranks turn at it');
});

test('coasting: from any spot the feet come to level pedals in under half a second, by the short way, and stay', () => {
  for (let c0 = 0; c0 < 6.3; c0 += 0.13) for (const dt of [1 / 30, H, 1 / 144]) {
    const l = new Legs(c0), a = ride(l, { speed: 8 }, 0.6, dt); assert.ok(Math.abs(right(a)) < 0.05, `from ${c0}: ${right(a)}`); assert.ok(Math.abs(a - c0) <= Math.PI / 2 + 0.02);
    const b = ride(l, { speed: 8 }, 2, dt); assert.ok(Math.abs(b - a) < 0.06 && Math.abs(right(b)) < 1e-3);
  }
  // straight from pedalling: on the way round, never a jump, no more than half a turn on
  const l = new Legs(0.3); let c = ride(l, { pedal: true, speed: 10 }, 1.234), start = c, most = 0; for (let i = 0; i < 60; i++) { const n = l.step(H, { speed: 10 }); most = Math.max(most, Math.abs(n - c)); c = n; }
  assert.ok(most <= LEGS.EASY * H * 1.1 && Math.abs(c - start) < Math.PI * 0.8 && Math.abs(right(c)) < 1e-3, `${most} ${c - start}`);
});

test('corners: the outside foot goes down, whichever foot was forward, only when leaning, and never in the air', () => {
  for (const c0 of [Math.PI / 2, 3 * Math.PI / 2]) {
    const r = ride(new Legs(c0), { speed: 9, lean: 0.6 }, 1), l = ride(new Legs(c0), { speed: 9, lean: -0.6 }, 1);
    assert.ok(left(r) < -0.75, `right turn: left foot at ${left(r)}`); assert.ok(right(l) < -0.75, `left turn: right foot at ${right(l)}`);
    assert.ok(Math.sign(fore(r)) === Math.sign(fore(c0)) && Math.sign(fore(l)) === Math.sign(fore(c0)), 'the same foot stays in front');
    assert.ok(Math.abs(right(ride(new Legs(c0), { speed: 9, lean: 0.15 }, 1))) < 1e-3, 'level when hardly leaning');
    assert.ok(Math.abs(right(ride(new Legs(c0), { speed: 9, lean: 0.6, grounded: false }, 1))) < 1e-3, 'level in the air');
  }
  assert.equal(rest(Math.PI / 2, 0), Math.PI / 2);
  // and the model stands that way: at crank 0 the left pedal (x < 0) is the low one
  const m = buildRider(); poseRider(m, { crank: 0 }); m.updateMatrixWorld(true); const y = m.userData.arms.map(({ pedal, side }) => [side, pedal.getWorldPosition(m.position.clone()).y]); assert.ok(y.find((v) => v[0] < 0)[1] < y.find((v) => v[0] > 0)[1] - 0.3);
});

test('faster than the top gear, in a crash or off the ground nobody pedals', () => {
  for (const s of [{ speed: 20 }, { speed: 8, grounded: false }, { speed: 8, crashed: true }]) { const l = new Legs(); ride(l, { pedal: true, ...s }, 0.5); assert.equal(l.turning, false); }
  const l = new Legs(1); assert.equal(ride(l, { pedal: true, speed: 8, crashed: true }, 1), 1);
});

// a friend as their device sends them (20 a second, speed to 0.1 m/s, pitch to 0.01), ridden by the real physics
function friend(slope, input, secs, v0 = 6) {
  const h = (x, z) => 500 + z * slope, n = 1 / Math.hypot(1, slope), world = { height: h, normal: () => ({ x: 0, y: n, z: -slope * n }), surface: () => ({ onTrail: true, grip: 1, roll: 0.014, rough: 0.1, dir: null }) };
  const b = newBike(); placeBike(world, b, 0, 0, 0); b.v = { x: 0, y: -v0 * slope * n, z: -v0 * n }; b.speed = v0; const eye = new Pedalling(); let on = 0, all = 0, flips = 0, was = false;
  for (let i = 0; i < secs * 60; i++) { step(world, b, { pedal: 0, brake: 0, steer: 0, lean: 0, ...input(i / 60, b) }, H); if (i % 3) continue;
    const p = eye.see(0.05, Math.round(b.speed * 10) / 10, Math.round(b.pitch * 100) / 100, b.grounded); if (i > 60) { all++; on += p; flips += p !== was; } was = p; }
  return { share: on / all, flips, v: b.speed };
}
test('a friend pedals when they do: on the flat, uphill and down, judged by how they move', () => {
  for (const slope of [-0.06, 0, 0.05]) { const r = friend(slope, () => ({ pedal: 1 }), 8); assert.ok(r.share > 0.85, `slope ${slope} pedalling at ${r.v.toFixed(1)}: ${r.share}`); assert.ok(r.flips <= 2); }
  for (const slope of [0, 0.05, 0.1, 0.2]) { const r = friend(slope, () => ({}), 6, 9); assert.ok(r.share < 0.1, `slope ${slope} coasting at ${r.v.toFixed(1)}: ${r.share}`); assert.ok(r.flips <= 2); }
  const b = friend(0.15, () => ({ brake: 0.4 }), 5, 10); assert.equal(b.share, 0, 'braking');
  // three seconds on, three off: it follows within half a second or so
  const s = friend(0, (t) => ({ pedal: Math.floor(t / 3) % 2 ? 0 : 1 }), 12); assert.ok(s.share > 0.4 && s.share < 0.62 && s.flips <= 5, JSON.stringify(s));
  assert.ok(Math.abs(push(0, 0, 0) - LEGS.ROLL * 9.81) < 1e-9);
});

test('a ghost rides its line: its speed, its slope, leaning into the turn like the bike does', () => {
  // a circle of 20 m to the right at 8 m/s, dropping 1 in 10, sampled as runs are
  for (const every of [0.1, 0.2]) {
    const g = [], R = 20, v = 8, w = v / R; for (let t = 0; t < 12; t += every) { const a = w * t; g.push(R - R * Math.cos(a), 100 - v * t * 0.1, -R * Math.sin(a), -a); }
    const m = ghostMotion(g, 5, every, ghostAt); assert.ok(Math.abs(m.speed - 8) < 0.15, `${m.speed}`); assert.ok(Math.abs(m.pitch + Math.atan(0.1)) < 0.01); assert.ok(Math.abs(m.turn - w) < 0.01, 'to the right'); assert.ok(Math.abs(m.lean - Math.atan(v * w / 9.81)) < 0.02);
    let last = null; for (let t = 0; t < 11; t += 1 / 60) { const n = ghostMotion(g, t, every, ghostAt); if (last) assert.ok(Math.abs(n.lean - last.lean) < 0.03 && Math.abs(n.pitch - last.pitch) < 0.03, `smooth at ${t}`); last = n; }
    assert.equal(ghostMotion(g, 99, every, ghostAt).speed, 0); assert.ok(Math.sign(lookIn(8, m.lean)) > 0 && Math.abs(lookIn(8, m.lean) - 0.3 * w) < 0.01);
  }
});

test('in a slide the inside foot comes off its pedal, skims over the ground, and goes back, without a jerk', () => {
  const slide = { speed: 8, lean: 0.35, skid: 0.9 }, run = (d, s, secs, dt = H, each) => { for (let t = 0; t < secs; t += dt) { d.step(dt, s); if (each) each(d); } return d; };
  let d = run(new Dab(), { ...slide, skid: 0 }, 2); assert.equal(d.k, 0, 'a clean turn is ridden on both pedals'); assert.equal(run(new Dab(), { ...slide, lean: 0 }, 1).k, 0, 'skidding straight on, too'); assert.equal(run(new Dab(), { ...slide, speed: 20 }, 1).k, 0); assert.equal(run(new Dab(), { ...slide, grounded: false }, 1).k, 0);
  d = new Dab(); let was = 0; run(d, slide, 1, H, (q) => { assert.ok(q.k >= was - 1e-9 && q.k - was < 0.09, `${was} ${q.k}`); was = q.k; }); assert.ok(d.k > 0.98 && d.side === 1); run(d, { ...slide, skid: 0 }, 1, H, (q) => { assert.ok(was - q.k < 0.09); was = q.k; }); assert.equal(d.k, 0);
  // over to the other side: back on the pedal first
  d = run(new Dab(), slide, 1); let low = 1; run(d, { ...slide, lean: -0.35 }, 1.5, H, (q) => { if (q.side === 1) low = q.k; }); assert.equal(d.side, -1); assert.ok(low < 0.1 && d.k > 0.95, `${low} ${d.k}`);
  // where the foot is: on that side, ahead of the pedals, over the ground and never in it, however far the bike leans; the other one stays on
  for (const lean of [0.2, 0.45, 0.7, -0.45]) { d = run(new Dab(), { ...slide, lean }, 1); const m = buildRider({}); m.rotation.order = 'YXZ'; m.rotation.z = -lean; let P = null; const pose = m.userData.skin.pose; m.userData.skin.pose = (j) => { P = j; return pose.call(m.userData.skin, j); }; poseRider(m, { dab: d, lean }); m.updateMatrixWorld(true);
    const at = (i) => { const q = P.legs[i].ankle.clone(); m.userData.body.localToWorld(q); return q; }, i = lean > 0 ? 0 : 1, out = at(i), other = at(1 - i); assert.ok(out.y > 0.1 && out.y < 0.3, `${lean}: ${out.y}`); assert.ok(Math.sign(out.x) === Math.sign(lean) && Math.abs(out.x) > 0.3, `${out.x}`); poseRider(m, { lean }); m.updateMatrixWorld(true); assert.ok(at(1 - i).distanceTo(other) < 1e-6, 'the other foot stays where it was'); }
});
