// Barspins, tailwhips, no-handers and supermans (src/style.js): on the real bike over a real jump, on the rider's body, and
// at a friend's end from a few numbers a second.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { STYLE, STYLE_KEYS, WHY, newStyle, turned, off, packStyle, StyleView, showOff, airLeft } from '../src/style.js';
import { newBike, step, placeBike, blendPose, POSE_KEYS } from '../src/bike.js';
import { encodeState, decodeState } from '../src/crew.js';
import { TestTerrain } from '../src/terrain.js';
import { buildRider, poseRider } from '../src/model.js';
import { TRICKS, BOOK, describeLanding, trickPoints, trickWords, packTrick, unpackTrick } from '../src/tricks.js';
import { matches } from '../src/bikegame.js';
import { Progress, ACH } from '../src/progress.js';
import { Recorder } from '../src/replay.js';

const DT = 1 / 120, TAU = Math.PI * 2, NONE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
// a ramp and a long slope down: 0.9 s in the air as it is, and 1.7 over the big one. inp(t): t s into the jump
function jump(inp, { up = 0.4, drop = 0.55, v = 14 } = {}) {
  const w = new TestTerrain((x, z) => (z > -14 ? 12 : z > -20 ? 12 + (-14 - z) * up : Math.max(-40, 12 + 6 * up + (z + 20) * drop))); w.surface = () => ({ grip: 1, roll: 0.012, onTrail: false, dir: null, dist: 99 });
  const b = newBike(0, 12, 0, 0); placeBike(w, b, 0, 0, 0); b.v.z = -v; const out = [];
  for (let t = 0, air = 0; t < 4; t += DT) {
    const evs = step(w, b, { ...NONE, ...(b.grounded ? {} : inp(air)) }, DT); air = b.grounded ? 0 : air + DT; if (air) out.push({ air, ...b.sty, spin: b.sty.spin && { ...b.sty.spin }, pitch: b.pitch, yaw: b.yaw });
    const end = evs.find((e) => (e.type === 'land' && e.airtime > 0.3) || e.type === 'crash'); if (end) return { end, out, b, w };
  }
  return { out, b, w };
}
const BIG = { up: 0.6, drop: 0.9, v: 18 }, tap = (at, o = {}) => (t) => ({ ...o, trick: t >= at && t < at + 0.1 }), hold = (from, to, o = {}) => (t) => ({ trick: t >= from && t < to, ...(t >= from && t < to ? o : {}) });

test('a tap in the air is a barspin: once round in its own time, back at nothing, and landed', () => {
  const { end, out } = jump(tap(0.2)), on = out.filter((s) => s.bars > 0);
  assert.equal(end.type, 'land'); assert.equal(end.bars, 1); assert.equal(end.tails, 0); assert.equal(end.whip, false, 'and not a whip as well'); assert.deepEqual(describeLanding(end), ['Barspin']);
  assert.ok(Math.abs(on.length * DT - STYLE.BARS) < 0.02, `${on.length * DT} s`); for (let i = 1; i < on.length; i++) assert.ok(on[i].bars > on[i - 1].bars && on[i].bars < TAU); assert.ok(on.at(-1).bars > 6.1);
  assert.equal(out.at(-1).bars, 0); assert.notEqual(end.quality, 'sketchy');
});

test('with the stick to one side it is a tailwhip, that way round, and the bike flies straight on', () => {
  for (const side of [1, -1]) {
    const { end, out } = jump(tap(0.05, { steer: side })); assert.equal(end.type, 'land', end.why); assert.deepEqual([end.tails, end.bars, end.spins], [1, 0, 0]);
    const most = out.reduce((m, s) => (Math.abs(s.tail) > Math.abs(m) ? s.tail : m), 0); assert.ok(Math.sign(most) === side && Math.abs(most) > 6.1);
  }
});

test('held with the stick forward it is a superman, back a no-hander: in, out, landed, and the bike keeps its own angle', () => {
  for (const [lean, key, word] of [[1, 'sup', 'Superman'], [-1, 'noh', 'No-hander']]) {
    const { end, out } = jump(hold(0.1, 0.6, { lean })), plain = jump(() => ({}));
    assert.equal(end.type, 'land', end.why); assert.deepEqual(describeLanding(end), [word]); assert.ok(Math.max(...out.map((s) => s[key])) > 1); assert.equal(end.flips, 0);
    for (const s of out.filter((q) => q.air < 0.6)) { const p = plain.out.find((q) => Math.abs(q.air - s.air) < 1e-6); assert.ok(Math.abs(p.pitch - s.pitch) < 0.1, `${key}: ${s.pitch} for ${p.pitch}`); }
  }
});

test('a flip goes on turning while the hands come off; two different things in one jump both count', () => {
  const big = BIG, a = jump((t) => ({ lean: t < 1.55 ? -1 : 0, trick: t > 0.5 && t < 1.1 }), big);
  assert.ok(a.out.length * DT > 1.7, `${a.out.length * DT} s of air`); assert.ok(Math.abs(a.out[Math.round(1.1 / DT)].pitch) > 2.4 || a.out[Math.round(1.1 / DT)].pitch < -1, 'it is upside down by then'); assert.ok(a.b.sty.noh >= 0);
  const c = jump((t) => (t < 0.7 ? hold(0.1, 0.6, { lean: 1 })(t) : tap(0.8)(t)), big); assert.equal(c.end.type, 'land', c.end.why); assert.deepEqual(describeLanding(c.end), ['Barspin', 'Superman']);
  const d = jump((t) => ({ trick: (t > 0.1 && t < 0.2) || (t > 0.4 && t < 0.48) }), big); assert.equal(d.end.bars, 2, 'a second tap while it is still going round waits its turn'); assert.deepEqual(describeLanding(d.end), ['2x Barspin']);
});

test('hands and feet have to be back before the ground comes', () => {
  assert.deepEqual([jump(hold(0.2, 9, { lean: 1 })).end.why, jump(hold(0.2, 9, { lean: -1 })).end.why], [WHY.sup, WHY.noh]);
});

test('a spin that would not be round in time never starts: a tap at any moment of any jump lands', () => {
  let some = 0, none = 0;
  for (const up of [0.12, 0.25, 0.4, 0.6]) for (let at = 0.02; at < 1.4; at += 0.06) for (const steer of [0, 1]) {
    const { end, out } = jump((t) => ({ trick: t >= at && t < at + 0.05, steer: t >= at && t < at + 0.05 ? steer : 0 }), { up }); assert.equal(end.type, 'land', `up ${up}, at ${at.toFixed(2)}, ${steer}: ${end.why}`);
    if (out.some((s) => s.spin)) { some++; assert.equal(end.bars + end.tails, 1); } else { none++; assert.equal(end.bars + end.tails, 0); }
  }
  assert.ok(some > 30 && none > 40, `${some} with, ${none} without`);
});

test('the time left in the air is told to a twentieth of a second', () => {
  const { out, b, w } = jump(() => ({})); const T = out.length * DT; assert.ok(b.grounded);
  assert.ok(Math.abs(airLeft({ height: () => 0 }, { x: 0, y: 5, z: 0 }, { x: 3, y: 4, z: 0 }) - (4 + Math.sqrt(16 + 2 * 9.81 * 5)) / 9.81) < 0.051); assert.equal(airLeft({ height: () => -999 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }), 2); assert.ok(T > 0.8 && w);
});

test('drawn between two steps, a spin never runs back when it comes round', () => {
  for (const k of STYLE_KEYS) assert.ok(POSE_KEYS.includes(k)); const at = (bars) => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, lean: 0, wheel: 0, up: 0, bars, tail: -bars, sup: 0.2, noh: 0 }), o = {};
  assert.ok(blendPose(at(6.2), at(0), 0.5, o)); assert.ok(Math.abs(o.bars - (6.2 + TAU) / 2) < 1e-9 && Math.abs(o.tail + o.bars) < 1e-9); assert.equal(o.sup, 0.2);
  const r = new Recorder({ hz: 30, keep: 5 }); for (const bars of [0, 0.7, 1.5, 2.2, 3, 3.7, 4.5, 5.2, 5.9, 0]) r.tick(1 / 30, { ...at(bars), tail: 0 }); const c = r.clip(); let was = -1; for (let t = 0; t < 0.296; t += 0.004) { const b = c.sample(t).bars; assert.ok(b >= was - 1e-6, `${b} after ${was}`); was = b; }
});

// ---- the body ----
const r = buildRider(), u = r.userData;
test('the rider does it with their own arms and legs, and nothing jumps', () => {
  const V = () => new THREE.Vector3(), pts = () => { r.updateMatrixWorld(true); return [u.head, ...u.skin.skeleton.bones].map((o) => V().setFromMatrixPosition(o.matrixWorld).applyMatrix4(u.skin.skeleton.bones.includes(o) ? u.body.matrixWorld : new THREE.Matrix4())); };
  const go = (st) => { r.position.set(0, 0, 0); r.rotation.set(0, 0, 0); poseRider(r, { crouch: 0.25, air: 1, style: { ...newStyle(), ...st } }); return pts(); };
  const none = go({}), names = u.skin.skeleton.bones.map((b) => b.name);
  for (const [key, to, secs] of [['bars', TAU, STYLE.BARS], ['tail', TAU, STYLE.TAIL], ['tail', -TAU, STYLE.TAIL], ['sup', 1, 0.45], ['noh', 1, 0.45]]) {
    let was = none; const n = Math.round(secs * 60);
    for (let i = 1; i <= n; i++) { const now = go({ [key]: i === n && Math.abs(to) > 1 ? 0 : to * (Math.abs(to) > 1 ? turned(i / n) : i / n) }); now.forEach((p, j) => assert.ok(p.distanceTo(was[j]) < 0.24, `${key} ${i}/${n} ${names[j - 1] || 'head'}: ${p.distanceTo(was[j]).toFixed(3)} m in a frame`)); was = now; }
    if (Math.abs(to) > 1) was.forEach((p, j) => assert.ok(p.distanceTo(none[j]) < 1e-6, 'and all of it is back')); assert.ok(was.every((p) => Number.isFinite(p.x + p.y + p.z)));
  }
});
test('in a tailwhip the front wheel and the bars stay, and the back wheel goes all the way round them', () => {
  const at = (o) => { r.updateMatrixWorld(true); return new THREE.Vector3().setFromMatrixPosition(o.matrixWorld); }, go = (st) => poseRider(r, { air: 1, style: { ...newStyle(), ...st } }), [rear, front] = u.wheels; go({}); const f0 = at(front), b0 = at(rear), mid = f0.clone().add(b0).multiplyScalar(0.5); assert.ok(mid.y > 0);
  let far = 0; for (let a = 0; a < TAU; a += 0.2) { go({ tail: a }); assert.ok(at(front).distanceTo(f0) < 0.002, 'the front wheel'); far = Math.max(far, at(rear).distanceTo(b0)); } assert.ok(far > 1.9, `the back wheel gets ${far} m away`);
  go({ tail: 1.2 }); assert.ok(at(rear).x > b0.x + 0.5 || at(rear).x < b0.x - 0.5);
  for (let a = 0.2; a < 6; a += 0.4) { go({ bars: a }); assert.ok(at(rear).distanceTo(b0) < 1e-6, 'in a barspin the back stays'); }
  assert.equal(off(0), 0); assert.ok(off(Math.PI) > 0.999 && off(-Math.PI) > 0.999); assert.ok(turned(0) === 0 && Math.abs(turned(1) - 1) < 1e-12);
});

// ---- the others ----
test('a friend sees the same trick, once, from as few as six numbers a second', () => {
  for (const hz of [6, 15]) for (const [inp, key, n, want] of [[tap(0.2), 'bars', 1, 1], [tap(0.1, { steer: -1 }), 'tail', 1, -1], [(t) => ({ trick: (t > 0.1 && t < 0.2) || (t > 0.5 && t < 0.58) }), 'bars', 2, 1], [hold(0.1, 0.8, { lean: 1 }), 'sup', 1, 1], [hold(0.1, 0.8, { lean: -1 }), 'noh', 1, 1]]) for (const phase of [0, 0.4, 0.8]) {
    const { out } = jump(inp, BIG), v = new StyleView(); let next = phase / hz, code = 0, seen = 0, was = 0;
    for (const s of [...out, ...Array(90).fill(newStyle())]) {
      if ((next -= DT) <= 0) { next += 1 / hz; const d = decodeState(JSON.parse(JSON.stringify(encodeState({ lat: 50, lon: 7, y: 0, yaw: 0, style: packStyle(s) }, 1)))); code = d.style; assert.equal(d.up, 0); }
      const y = v.step(DT, code), now = Math.abs(y[key]) > (key === 'bars' || key === 'tail' ? 0 : 0.6); if (now && !was) seen++; was = now; if (now) assert.equal(Math.sign(y[key]), want); for (const k of STYLE_KEYS) if (k !== key) assert.ok(Math.abs(y[k]) < 0.05, `${k} during ${key}`);
    }
    assert.equal(seen, n, `${key} at ${hz} a second, ${phase}`); assert.ok(STYLE_KEYS.every((k) => v.y[k] === 0));
  }
  assert.equal(decodeState([1, 50, 7, 0, 0, 0, 0, 0, 0, 0, [0, 0, 0, 0, 0, 0.3]]).style, 0, 'a page from before'); assert.ok(decodeState([1, 50, 7, 0, 0, 0, 0, 0, 0, 0, [0, 0, 0, 0, 0, 0, 1e9]]).style < 7);
  assert.equal(encodeState({ lat: 50, lon: 7, y: 0, yaw: 0, style: 0 }, 1)[10].length, 5, 'nothing more is sent when nobody does anything');
});

test('points, words, the wire and the game of B-I-K-E know them all', () => {
  const land = (o) => ({ spins: 0, flips: 0, flipDir: 0, whip: false, scrub: false, airtime: 1, quality: 'clean', ...o });
  assert.equal(trickPoints(land({ bars: 1 })), 300); assert.equal(trickPoints(land({ tails: 2, noh: true })), Math.round((700 + 180 + 100) * 1.25 / 10) * 10); assert.equal(trickWords(land({ flips: 1, flipDir: -1, tails: 1, sup: true })), 'Backflip + Tailwhip + Superman');
  for (const bars of [0, 1, 3]) for (const tails of [0, 2]) for (const sup of [false, true]) for (const noh of [false, true]) for (const whip of [false, true]) {
    const ev = land({ bars, tails, sup, noh, whip, airtime: 1.4 }), back = unpackTrick(JSON.parse(JSON.stringify(packTrick(ev)))); assert.deepEqual(describeLanding(back), describeLanding(ev)); assert.equal(trickPoints(back), trickPoints(ev));
    assert.ok(matches(packTrick(ev), ev)); if (bars) assert.ok(!matches(packTrick(ev), { ...ev, bars: bars - 1 })); if (sup) assert.ok(!matches(packTrick(ev), { ...ev, sup: false, scrub: true }));
  }
  assert.equal(unpackTrick([0, 0, 12, 12, 1]), null, 'a manual in the air'); assert.equal(unpackTrick([0, 0, 513, 12, 1]), null); assert.equal(unpackTrick([0, 0, 512, 12, 1]).wall, true, 'a wall ride: tests/wallride.accuracy.test.js'); assert.equal(unpackTrick([0, 0, 4, 30, 1]).manual, true);
  assert.ok(TRICKS.POINTS.tail > TRICKS.POINTS.bars);
});

test('each has its trophy, and its line in the trick book', () => {
  const store = {}, p = new Progress({ getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }), got = p.landed({ airtime: 1.2, quality: 'clean', bars: 2, tails: 1, sup: true, noh: true }).map((x) => x.id ?? x.ach?.id ?? x);
  assert.deepEqual([p.stats.barspins, p.stats.tailwhips, p.stats.supermans, p.stats.nohanders], [2, 1, 1, 1]); assert.ok(Object.keys(p.unlocked).filter((id) => ['bar1', 'tail1', 'noh1', 'super1'].includes(id)).length === 4, JSON.stringify(got));
  for (const t of BOOK) { assert.ok(t.stat in p.stats, t.name); assert.ok(t.key && t.touch && t.points > 0); assert.ok(!/<kbd>/.test(t.touch) && !/TRICK|PUMP/.test(t.key), t.name); } assert.equal(new Set(ACH.map((a) => a.id)).size, ACH.length);
});

test('the riders you meet do tricks they have the time for, about every other big jump', () => {
  let n = 0; for (let i = 0; i < 1000; i++) {
    const left = 0.3 + (i % 40) / 25, t = showOff(left, i / 1000); if (!t) { continue; } n++; assert.ok(left > 0.6);
    const v = new StyleView(); for (let s = 0; s < left; s += DT) v.step(DT, t(s)); assert.ok(!v.y.spin && v.y.sup < 0.3 && v.y.noh < 0.3, `${left} s: they land with ${JSON.stringify(v.y)}`);
  }
  assert.ok(n > 250 && n < 550, `${n} of 1000`);
});
