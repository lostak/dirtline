// A hand off the bar (src/gesture.js): it leaves and comes back softly, reaches no further than an arm, and two hands up side by side meet, once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GESTURE as G, Gesture, KINDS, SAID, SENT, meet } from '../src/gesture.js';
import { REACTIONS, SAYINGS } from '../src/crew.js';

const DT = 1 / 60, after = (kind, s, hand) => { const g = new Gesture(); g.start(kind, hand); for (let t = 0; t < s; t += DT) g.step(DT); return g; };

test('each one starts and ends with the hand on the bar, moves without a jump, and stays in reach', () => {
  for (const kind of KINDS) for (const hand of [-1, 1]) {
    const g = new Gesture(); assert.equal(g.pose, null); assert.ok(g.start(kind, hand)); let was = null, top = 0;
    for (let t = 0; t < G.LAST[kind] + 1; t += DT) {
      const p = g.step(DT).pose; if (!p) { was = null; continue; } assert.equal(p.hand, hand); assert.ok(Math.hypot(...p.at) <= G.REACH + 1e-9, `${kind} reaches ${Math.hypot(...p.at)}`); assert.ok(p.at[0] * hand > 0, 'out to its own side'); top = Math.max(top, p.k);
      const now = p.at.map((v) => v * p.k); if (was) assert.ok(Math.hypot(...now.map((v, i) => v - was[i])) < 0.09, `${kind} jumps at ${t.toFixed(2)}`); was = now;
    }
    assert.equal(top, 1); assert.equal(g.kind, null, `${kind} is over`); assert.equal(g.pose, null);
  }
  assert.equal(new Gesture().start('nonsense'), false);
});

test('a rider who needs both hands takes them', () => { const g = after('five', 1); assert.equal(g.pose.k, 1); for (let t = 0; t < G.OUT + 0.05; t += DT) g.step(DT, true); assert.equal(g.pose, null); assert.equal(g.kind, null); });

test('they go with words and signs there are', () => { for (const i of Object.keys(SAID)) assert.ok(SAYINGS[i] && KINDS.includes(SAID[i])); for (const e of Object.keys(SENT)) assert.ok(REACTIONS.includes(e) && KINDS.includes(SENT[e])); });

test('a high five: two hands up, side by side and about as fast; each reaches to the side the other is on', () => {
  const five = after('five', 0.5), wave = after('wave', 0.5), me = (o) => ({ gesture: five, x: 0, z: 0, yaw: 0, speed: 3, ...o });
  // yaw 0 looks along -z, so +x is to the right
  assert.deepEqual(meet(me(), me({ x: 1.6 })), [1, -1]); assert.deepEqual(meet(me(), me({ x: -1.6 })), [-1, 1]); assert.deepEqual(meet(me({ yaw: Math.PI }), me({ yaw: Math.PI, x: 1.6 })), [-1, 1]);
  assert.deepEqual(meet(me(), me({ x: 1.6, yaw: Math.PI })), [1, 1], 'face to face');
  assert.ok(meet(me(), me({ x: 1, gesture: wave }))); assert.equal(meet(me({ gesture: wave }), me({ x: 1, gesture: wave })), null, 'two who wave only wave');
  assert.equal(meet(me(), me({ x: G.NEAR + 0.1 })), null); assert.equal(meet(me(), me({ x: 1, speed: 8 })), null); assert.equal(meet(me(), me({ x: 1, gesture: new Gesture() })), null); assert.equal(meet(me(), me({ x: 1, gesture: after('five', 0.05) })), null, 'the hand is not up yet'); assert.equal(meet(me(), me({ x: 1, gesture: after('slap', 0.3) })), null, 'nor twice');
});

test('drawn: the hand is where it says, the other stays on the bar', async () => {
  const { buildRider, poseRider } = await import('../src/model.js'), { BONES } = await import('../src/body.js'), m = buildRider({ frame: '#f00', jersey: '#00f', helmet: '#fff', rims: '#111' }), bones = m.userData.skin.skeleton.bones;
  const hands = (sign) => { poseRider(m, { sign }); m.updateMatrixWorld(true); return [0, 1].map((i) => { const e = bones[BONES.indexOf('hand' + i)].matrixWorld.elements; return [e[12], e[13], e[14]]; }); };
  const [r0, l0] = hands(null), g = after('five', 0.6, -1).pose, [r1, l1] = hands(g), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  assert.ok(dist(r0, r1) < 1e-6, 'the right hand holds on'); assert.ok(l1[1] - l0[1] > 0.5, `the left is up: ${l0[1].toFixed(2)} to ${l1[1].toFixed(2)}`); const up = hands(after('five', 0.6, 1).pose); assert.ok(up[0][1] - r0[1] > 0.5 && dist(up[1], l0) < 1e-6);
});

test('two hands meet: palm to palm between the bikes, fingers straight, also with one rider a little higher', async () => {
  const { buildRider, poseRider } = await import('../src/model.js'), { BONES } = await import('../src/body.js'), m = buildRider({ frame: '#f00', jersey: '#00f', helmet: '#fff', rims: '#111' }), bones = m.userData.skin.skeleton.bones;
  const slap = (hand, gap, rise) => { const g = new Gesture(); g.start('five', hand); for (let i = 0; i < 40; i++) g.step(DT); g.start('slap', hand, gap, rise); for (let i = 0; i < 12; i++) g.step(DT); poseRider(m, { sign: g.pose }); m.updateMatrixWorld(true); const e = (n) => bones[BONES.indexOf(n + (hand > 0 ? 0 : 1))].matrixWorld.elements.slice(); return { hand: e('hand'), tip: e('fc') }; };
  for (const gap of [0.9, 1.2, 1.6, 1.9]) for (const rise of [0, 0.15]) {
    const a = slap(1, gap, rise), b = slap(-1, gap, -rise), palm = (h) => [-h[8], -h[9], -h[10]], pa = palm(a.hand), pb = palm(b.hand);
    assert.ok(Math.abs(a.hand[12] - (b.hand[12] + gap)) < 0.12, `${gap} m apart the hands are ${(b.hand[12] + gap - a.hand[12]).toFixed(2)} m from each other`); assert.ok(Math.abs(a.hand[13] - b.hand[13] - rise) < 0.03, `one is ${(a.hand[13] - b.hand[13] - rise).toFixed(2)} m higher`);
    assert.ok(pa[0] > 0.55 && pb[0] < -0.55, `palms face each other: ${pa[0].toFixed(2)} ${pb[0].toFixed(2)}`);
    const y = Math.sin(3.5) * 0.0275, z = Math.cos(3.5) * 0.0275, tip = [0, 1, 2].map((i) => a.tip[4 + i] * y + a.tip[8 + i] * z + a.tip[12 + i] - a.hand[12 + i]), far = tip.reduce((q, v, i) => q + v * a.hand[4 + i], 0);
    assert.ok(far > 0.07 && far < 0.12, `the finger points on, ${far.toFixed(3)} m along the hand`);
  }
});
