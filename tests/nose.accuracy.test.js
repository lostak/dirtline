// The nose pivot (src/nose.js): when it comes, how it turns, what it is worth, and how it travels to friends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOSE, asks } from '../src/nose.js';
import { newBike, placeBike, step, crash } from '../src/bike.js';
import { HALF } from '../src/manual.js';
import { BOOK, packTrick, trickPoints, trickWords, unpackTrick, worthTelling, describeLanding } from '../src/tricks.js';
import { matches } from '../src/bikegame.js';
import { pointAt, polyLen } from '../src/trails.js';
import { encodeState, decodeState } from '../src/crew.js';

const DT = 1 / 120, flat = { height: () => 10, normal: () => ({ x: 0, y: 1, z: 0 }), surface: () => ({ grip: 1, roll: 0.012, onTrail: true, dir: null }) }, N = Math.hypot(1, 0.3), slope = { ...flat, height: (x, z) => 10 + 0.3 * z, normal: () => ({ x: 0, y: 1 / N, z: -0.3 / N }) };
const ride = (w, v, secs, input, each) => { const b = newBike(0, 0, 0, 0, 'trail'); placeBike(w, b, 0, 0, 0); b.v = { x: 0, y: 0, z: -v }; const ev = []; for (let i = 0; i < secs / DT; i++) { const was = { yaw: b.yaw, x: b.p.x, z: b.p.z, up: b.up }; ev.push(...step(w, b, { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, ...input(i * DT, b) }, DT)); if (each) each(b, was, i * DT); } return { b, ev }; };
const all = (side, secs) => (t) => (t < secs ? { brake: 1, steer: side, hop: true } : {});

test('it takes the brake, the bars and HOP, slowly; any other way HOP is a hop and the brake a brake', () => {
  assert.ok(asks({ hop: true, brake: 1, steer: -1 })); for (const q of [{ hop: false, brake: 1, steer: 1 }, { hop: true, brake: 0, steer: 1 }, { hop: true, brake: 1, steer: 0.1 }]) assert.ok(!asks(q));
  for (const v of [1, 3, 5.5]) assert.ok(ride(flat, v, 1, all(1, 0.6)).ev.some((e) => e.type === 'nose'), `${v}`); const fast = ride(flat, 9, 0.5, all(1, 0.3)); assert.ok(!fast.ev.some((e) => e.type === 'nose') && fast.ev.some((e) => e.type === 'hop'));
  const hop = ride(flat, 3, 0.6, (t) => ({ hop: t < 0.3 })); assert.ok(hop.ev.some((e) => e.type === 'hop')); const loaded = ride(flat, 3, 0.9, (t) => (t < 0.3 ? { hop: true } : t < 0.5 ? { hop: true, brake: 1, steer: 1 } : {})); assert.ok(loaded.ev.some((e) => e.type === 'hop') && !loaded.ev.some((e) => e.type === 'nose'), 'a hop loaded already stays a hop');
  const late = ride(flat, 3, 0.9, (t) => ({ hop: t < 0.6, brake: t > 0.05 && t < 0.6 ? 1 : 0, steer: t > 0.05 && t < 0.6 ? 1 : 0 })); assert.ok(late.ev.some((e) => e.type === 'nose') && !late.ev.some((e) => e.type === 'hop'), 'the thumbs need not be at once');
});
test('round as far as one holds it, on its front wheel, either way alike, and it rolls out of it', () => {
  for (const w of [flat, slope]) for (const v of [2, 4]) {
    const right = ride(w, v, 0.75, all(1, 0.6)), left = ride(w, v, 0.75, all(-1, 0.6)), e = right.ev.find((q) => q.type === 'nose'); assert.ok(right.b.yaw < -1.4 && Math.abs(right.b.yaw + left.b.yaw) < 1e-6 && Math.abs(right.b.p.x + left.b.p.x) < 1e-6, `${right.b.yaw}`); assert.ok(e.turned > 1.2 && e.turned < 0.6 * NOSE.TURN + 0.01); assert.ok(right.b.up === 0 || right.b.up > -0.1, 'the wheel is down again'); assert.ok(!right.ev.some((q) => /crash|launch/.test(q.type)));
  }
  assert.ok(ride(flat, 3, 0.9, all(1, 0.5)).b.speed > 1.2, 'still rolling'); const near = ride(flat, 3, 0.4, all(1, 0.2)); assert.ok(!near.ev.some((e) => e.type === 'nose'), 'a flick is nothing to tell');
  // the front wheel rolls on along its way while the bike goes round it: it never jumps
  let far = 0; ride(flat, 1, 0.6, all(1, 0.6), (b, was) => { const F = (x, z, y) => [x - Math.sin(y) * HALF, z - Math.cos(y) * HALF], [a, c] = F(was.x, was.z, was.yaw), [d, e] = F(b.p.x, b.p.z, b.yaw); far = Math.max(far, Math.hypot(d - a, e - c)); }); assert.ok(far < 0.02, `${far} m a step`);
});
test('smoothly in, smoothly out, and not for ever', () => {
  let last = 0, kick = 0, low = 0; const r = ride(flat, 3, 2.4, all(1, 2), (b, was) => { const v = (was.yaw - b.yaw) / DT, d = Math.atan2(Math.sin(was.yaw - b.yaw), Math.cos(was.yaw - b.yaw)) / DT; kick = Math.max(kick, Math.abs(d - last)); last = d; low = Math.min(low, b.up); assert.ok(Math.abs(b.up - was.up) <= NOSE.RISE * DT + 1e-9); }); assert.ok(kick < 0.6, `${kick} rad/s from one step to the next`); assert.ok(low >= -NOSE.UP - 1e-9 && low < -NOSE.UP + 0.01);
  const e = r.ev.filter((q) => q.type === 'nose'); assert.equal(e.length, 1); assert.ok(e[0].time <= NOSE.MOST + 2 * DT); assert.equal(r.b.up, 0); assert.ok(!r.ev.some((q) => q.type === 'hop'), 'HOP still held is no hop after it');
  const b = newBike(0, 0, 0, 0, 'trail'); placeBike(flat, b, 0, 0, 0); b.v.z = -3; for (let i = 0; i < 30; i++) step(flat, b, { pedal: 0, brake: 1, steer: 1, lean: 0, hop: true }, DT); assert.ok(b.nose && b.up < 0); crash(b, [], 'x'); assert.ok(!b.nose && b.up === 0 && b.swing === 0);
});
test('round a hairpin of 1.3 m, where steering alone runs off the trail', () => {
  const R = 1.3, pts = [{ x: -15, z: -R }]; for (let i = 0; i <= 20; i++) pts.push({ x: Math.sin(i / 20 * Math.PI) * R, z: -Math.cos(i / 20 * Math.PI) * R }); pts.push({ x: -15, z: R }); const L = polyLen(pts), go = (pivot) => { const b = newBike(-6, 0, -R, -Math.PI / 2, 'trail'); placeBike(flat, b, -6, -R, -Math.PI / 2); b.v = { x: 3.4, y: 0, z: 0 }; let worst = 0, far = 9, t = 0;
    for (; t < 12 && far < L - 8; t += DT) { let m = 9e9; for (let s = Math.max(0, far - 1); s < Math.min(L, far + 2.5); s += 0.1) { const q = pointAt(pts, s), d = Math.hypot(q.x - b.p.x, q.z - b.p.z); if (d < m) { m = d; far = s; } } worst = Math.max(worst, m); const to = pointAt(pts, far + 1.6), e = Math.atan2(-(to.x - b.p.x), -(to.z - b.p.z)) - b.yaw, er = -Math.atan2(Math.sin(e), Math.cos(e)), turn = pivot && Math.abs(er) > 0.55 && b.speed > 0.5; step(flat, b, { pedal: turn || b.speed > 3.2 ? 0 : 1, brake: turn ? 1 : 0, steer: turn ? Math.sign(er) : Math.max(-1, Math.min(1, er * 2.5)), lean: 0, hop: !!turn }, DT); }
    return { worst, t, done: far >= L - 8 }; }, with_ = go(true), without = go(false); assert.ok(with_.done && with_.worst < 0.75, JSON.stringify({ with_, without })); assert.ok(without.worst > with_.worst + 0.2, JSON.stringify({ with_, without }));
});
test('its words, its points, and the five numbers it goes to friends as', () => {
  const ev = { type: 'nose', turned: Math.PI / 2, time: 0.5 }; assert.equal(trickWords(ev), 'Nose pivot 90°'); assert.equal(trickPoints(ev), 150); assert.equal(trickPoints({ ...ev, turned: Math.PI }), 300); assert.equal(trickPoints({ ...ev, link: 2 }), 230); assert.ok(worthTelling(ev)); assert.deepEqual(describeLanding(ev), ['Nose pivot']);
  const k = packTrick(ev), back = unpackTrick(k, 2); assert.deepEqual(k, [0, 0, 1024, 18, 1]); assert.equal(trickWords(back), 'Nose pivot 90°'); assert.equal(trickPoints(back), 230); for (const bad of [[0, 0, 1024, 4, 1], [0, 0, 1024, 120, 1], [1, 0, 1024, 18, 1], [0, 0, 1025, 18, 1]]) assert.equal(unpackTrick(bad), null, JSON.stringify(bad));
  assert.ok(BOOK.some((t) => t.stat === 'noses' && t.points === 150 && /Space/.test(t.key) && /HOP/.test(t.touch)));
  // B-I-K-E: one is answered by one as far round, or nearly; a wall ride by a wall ride
  assert.ok(matches(k, ev) && matches(k, { ...ev, turned: 1.5 }) && !matches(k, { ...ev, turned: 0.8 }) && !matches(k, { type: 'land', airtime: 2, spins: 1, quality: 'clean' })); const wall = packTrick({ type: 'wall', time: 1.5, up: 1 }); assert.ok(matches(wall, { type: 'wall', time: 1.5 }) && !matches(wall, { type: 'wall', time: 0.5 }) && !matches(wall, ev) && !matches(wall, { type: 'land', airtime: 3, quality: 'clean' })); assert.ok(!matches(packTrick({ type: 'land', airtime: 1.2, quality: 'clean' }), { type: 'wall', time: 3 }));
});
test('friends see the back wheel up, as they see the front one in a manual', () => {
  const at = { lat: 50, lon: -120, y: 10, yaw: 1, speed: 2 }, up = (v) => decodeState(JSON.parse(JSON.stringify(encodeState({ ...at, up: v }, 5)))).up; assert.equal(up(-0.48), -0.48); assert.equal(up(0.6), 0.6); assert.equal(up(0), 0); assert.ok(up(-9) >= -0.6);
});
