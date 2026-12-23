// Trail bridges (src/bridges.js): where trails cross mapped streams and rivers, a plank deck along the trail,
// long enough for the creek (longer when crossing at an angle), high enough to clear it (arching if the banks
// are too low), ridden by the bike through terrain.height, ramps at both ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { planBridges, resolveBridge, deckY, Bridges, BRIDGE, box, bridgeMesh, pieces, TOP_EDGES } from '../src/bridges.js';
import { Roads } from '../src/roads.js';
import { TestTerrain } from '../src/terrain.js';

const trail = (pts, kind = 'mtb', width = 1.3, name = 'Creek Run') => ({ name, kind, width, pts: pts.map(([x, z]) => ({ x, z })) });
const creek = (pts, w = 2.2, cls = 'stream') => ({ cls, w, pts });

test('planBridges: one bridge per crossing, sized to the creek and the crossing angle', () => {
  // trail runs north-south through x = 0; stream runs east-west along z = 10
  const b = planBridges([trail([[0, -20], [0, 40]])], [creek([[-30, 10], [30, 10]])]);
  assert.equal(b.length, 1);
  const [B] = b;
  assert.ok(Math.abs(B.cx) < 1e-9 && Math.abs(B.cz - 10) < 1e-9, 'centred on the crossing');
  assert.ok(Math.abs(B.L - Math.max(BRIDGE.MIN_LEN, 2.2 + 2 * BRIDGE.END)) < 1e-9, `length ${B.L}`);
  assert.ok(Math.abs(B.x0) < 1e-9 && Math.abs(B.x1) < 1e-9 && Math.abs(Math.abs(B.z1 - B.z0) - B.L) < 1e-9, 'along the trail');
  assert.ok(Math.abs(B.hw - (1.3 / 2 + 0.35)) < 1e-9); assert.equal(B.river, false);
  // a river at 45°: span = width / sin 45° + both ends
  const [R] = planBridges([trail([[0, -50], [0, 50]])], [creek([[-30, -30], [30, 30]], 7, 'river')]);
  assert.ok(Math.abs(R.L - (7 / Math.SQRT1_2 + 2 * BRIDGE.END)) < 1e-9, `river span ${R.L}`); assert.equal(R.river, true);
  // ditches go through a culvert; parallel lines never cross; lifts and ski runs don't get bridges
  assert.equal(planBridges([trail([[0, -20], [0, 40]])], [creek([[-30, 10], [30, 10]], 1, 'ditch')]).length, 0);
  assert.equal(planBridges([trail([[0, -20], [0, 40]])], [creek([[5, -30], [5, 30]])]).length, 0);
  assert.equal(planBridges([trail([[0, -20], [0, 40]], 'aerialway'), trail([[0, -20], [0, 40]], 'run')], [creek([[-30, 10], [30, 10]])]).length, 0);
  // two trails sharing a line over the creek, and a creek wiggling across a trail twice within MERGE: one bridge
  assert.equal(planBridges([trail([[0, -20], [0, 40]]), trail([[0.5, -20], [0.5, 40]], 'path')], [creek([[-30, 10], [30, 10]])]).length, 1);
  assert.equal(planBridges([trail([[0, -20], [0, 40]])], [creek([[-30, 10], [2, 10], [2, 13], [-30, 13]])]).length, 1);
  // a long trail crossing two creeks far apart: two bridges
  assert.equal(planBridges([trail([[0, -100], [0, 100]])], [creek([[-30, -50], [30, -50]]), creek([[-30, 50], [30, 50]])]).length, 2);
});

test('resolveBridge: deck sits DECK above the trail at its ends, arches when the creek needs more clearance', () => {
  const B = planBridges([trail([[0, -20], [0, 40]])], [creek([[-30, 10], [30, 10]])])[0];
  assert.equal(resolveBridge(B, () => null, () => 100), false, 'waits for the ground');
  // banks at 100 m, creek bed 1.5 m lower: plenty of room, straight deck
  assert.equal(resolveBridge(B, () => 100, (x, z) => (Math.abs(z - 10) < 2 ? 98.5 : 100)), true);
  assert.equal(B.arch, 0); assert.ok(Math.abs(deckY(B, 0) - (100 + BRIDGE.DECK)) < 1e-9 && Math.abs(deckY(B, 0.5) - (100 + BRIDGE.DECK)) < 1e-9);
  // a river with low banks: the middle rises to bed + CLEAR_RIVER + DECK
  const R = planBridges([trail([[0, -50], [0, 50]])], [creek([[-30, 0], [30, 0]], 7, 'river')])[0];
  resolveBridge(R, () => 100, () => 99.6);
  assert.ok(Math.abs(deckY(R, 0.5) - (99.6 + BRIDGE.CLEAR_RIVER + BRIDGE.DECK)) < 1e-9, `arch top ${deckY(R, 0.5)}`);
  assert.ok(Math.abs(deckY(R, 0) - (100 + BRIDGE.DECK)) < 1e-9 && Math.abs(deckY(R, 1) - (100 + BRIDGE.DECK)) < 1e-9);
});

test('Bridges.at: the deck under the wheels, smooth ramps at the ends, nothing beside it', () => {
  const br = new Bridges(new THREE.Group()), list = planBridges([trail([[0, -20], [0, 40]])], [creek([[-30, 10], [30, 10]])]);
  br.set(list);
  const B = list[0], z0 = Math.min(B.z0, B.z1), z1 = Math.max(B.z0, B.z1);
  assert.equal(br.at(0, 10, 99), null, 'not resolved yet: plain ground');
  br.build(() => 100, (x, z) => (Math.abs(z - 10) < 1.1 ? 99 : 100));
  assert.equal(br.dirty, false); assert.ok(br.mesh, 'built');
  assert.ok(Math.abs(br.at(0, 10, 99) - (100 + BRIDGE.DECK)) < 1e-9, 'deck over the creek');
  assert.ok(Math.abs(br.at(0.3, z0 + 0.1, 100) - (100 + BRIDGE.DECK)) < 1e-9, 'deck at its end');
  const mid = br.at(0, z1 + BRIDGE.RAMP / 2, 100);
  assert.ok(mid > 100 && mid < 100 + BRIDGE.DECK, `half way down the ramp ${mid}`);
  assert.ok(Math.abs(br.at(0, z1 + BRIDGE.RAMP - 1e-6, 100) - 100) < 1e-6, 'ramp meets the trail');
  assert.equal(br.at(0, z1 + BRIDGE.RAMP + 0.5, 100), null, 'past the ramp');
  assert.equal(br.at(B.hw + 0.2, 10, 99), null, 'beside the deck: into the creek');
  assert.equal(br.on(0, 10), true); assert.equal(br.on(0, z1 + BRIDGE.RAMP, 0), false);
  // the deck is never below the ground it crosses
  assert.ok(br.at(0, 10, 104) >= 104);
});

test('terrain.height rides the deck, and a rider crossing stays on it, above the creek', async () => {
  const { newBike, step, placeBike } = await import('../src/bike.js');
  const bed = (x, z) => (Math.abs(z - 10) < 1.6 ? 98.8 : 100);                   // a 1.2 m deep stream channel
  const w = new TestTerrain(bed);
  w.surface = () => ({ grip: 1, roll: 0.012, onTrail: true, dir: null, dist: 0 });
  const br = new Bridges(new THREE.Group()); br.set(planBridges([trail([[0, -40], [0, 40]])], [creek([[-30, 10], [30, 10]])]));
  br.build((x, z) => bed(x, z), bed); w.bridges = br;
  assert.ok(Math.abs(w.height(0, 10) - (100 + BRIDGE.DECK)) < 1e-9, 'height = deck');
  assert.equal(w.height(3, 10), 98.8, 'off the side: the creek bed');
  const b = newBike(0, 0, 30, 0); placeBike(w, b, 0, 30, 0); b.v = { x: 0, y: 0, z: -6 };    // heading north (-z) over z = 10
  const NONE = { pedal: 0.4, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false };
  let minOver = Infinity, crashed = false;
  for (let t = 0; t < 6 && b.p.z > -10; t += 1 / 120) {
    for (const e of step(w, b, NONE, 1 / 120)) if (e.type === 'crash') crashed = true;
    if (Math.abs(b.p.z - 10) < 1) minOver = Math.min(minOver, b.p.y);
  }
  assert.equal(crashed, false, 'rolled across');
  assert.ok(b.p.z < 5, `made it over (${b.p.z})`);
  assert.ok(minOver > 100 + BRIDGE.DECK - 0.05, `stayed on the deck over the water: lowest ${minOver}`);
});

test('Bridges.build: a slice per call within the budget, waits for ground, joins into one mesh', () => {
  const root = new THREE.Group(), br = new Bridges(root), T = [];
  for (let i = 0; i < 6; i++) T.push(trail([[i * 40, -20], [i * 40, 40]], 'mtb', 1.3, 'T' + i));
  br.set(planBridges(T, [creek([[-30, 10], [400, 10]])]));
  assert.equal(br.list.length, 6);
  const ground = (x) => (x < 100 ? 100 : null);                                 // only the first three have ground
  br.build(ground, ground, 0);                                                    // zero budget: one bridge
  assert.equal(root.children.length, 0, 'joined once the slice is done'); assert.equal(br.list.filter((b) => b.geo).length, 1); assert.ok(br.dirty);
  while (br.dirty) br.build(ground, ground, 0);
  assert.equal(br.list.filter((b) => b.geo).length, 3); assert.equal(br.pending, 3); assert.equal(root.children.length, 1);
  // normals: each triangle's own, unit length, and matching three's computeVertexNormals for flat triangles
  const g = br.mesh.geometry, mine = g.attributes.normal.array.slice(); g.computeVertexNormals();
  for (let i = 0; i < mine.length; i++) assert.ok(Math.abs(mine[i] - g.attributes.normal.array[i]) < 1e-3);   // (three works from the rounded corners: 8 thousandths of a mm on 5 cm)
  const n3 = br.mesh.geometry.attributes.position.count;
  br.build(() => 100, () => 100); assert.equal(br.mesh.geometry.attributes.position.count, n3, 'nothing new until touch()');
  br.touch(); br.build(() => 100, () => 100);
  assert.equal(br.pending, 0); assert.ok(!br.dirty); assert.equal(root.children.length, 1);
  assert.equal(br.mesh.geometry.attributes.position.count, n3 * 2, 'six identical bridges, one mesh');
  br.set([]); assert.equal(root.children.length, 0);
});

test('bridge meshes: boxes face out; planks, ramps, abutments; rails on long bridges, guards on short ones', () => {
  for (const [ux, uz] of [[1, 0], [0, 1], [-0.6, 0.8]]) {
    const pos = [], col = []; box(pos, col, new THREE.Color(1, 1, 1), 5, 2, 3, ux, uz, 1, 0.5, 0.25);
    assert.equal(pos.length, 36 * 3); assert.equal(col.length, pos.length);
    for (let k = 0; k < pos.length; k += 9) {
      const a = new THREE.Vector3(pos[k], pos[k + 1], pos[k + 2]), b = new THREE.Vector3(pos[k + 3], pos[k + 4], pos[k + 5]), c = new THREE.Vector3(pos[k + 6], pos[k + 7], pos[k + 8]);
      const n = b.clone().sub(a).cross(c.clone().sub(a)), m = a.clone().add(b).add(c).divideScalar(3).sub(new THREE.Vector3(5, 2, 3));
      assert.ok(n.dot(m) > 0, 'face points out');
    }
  }
  const tris = (B) => { const pos = [], col = []; resolveBridge(B, () => 100, () => 99); bridgeMesh(B, () => 99, pos, col, () => 100); assert.equal(pos.length, col.length); return pos; };
  const S = planBridges([trail([[0, -20], [0, 40]])], [creek([[-30, 10], [30, 10]])])[0];
  const R = planBridges([trail([[0, -20], [0, 40]])], [creek([[-30, 10], [30, 10]], 7, 'river')])[0];
  const A = planBridges([trail([[0, -20], [0, 40]])], [creek([[-30, 10], [30, 10]], 7, 'river')])[0];
  const pa = []; resolveBridge(A, () => 100, () => 99.8); bridgeMesh(A, () => 99.8, pa, [], () => 100);
  const ps = tris(S), pr = tris(R);
  const planks = (B) => Math.floor(B.L / (BRIDGE.PLANK + BRIDGE.GAP)), ramps = 2 * Math.max(2, Math.round(BRIDGE.RAMP / (BRIDGE.PLANK + BRIDGE.GAP)));
  const T = 6 * 3 * 3, BOX = 12 * 3 * 3;                                        // floats per plank (top + 2 edges), per box
  assert.equal(pieces(S), 1, 'straight deck: beams in one piece'); assert.ok(pieces(A) > 2, 'arched: beams follow it');
  // short stream bridge: planks + ramps (3 faces) + 2 stringers + 2 abutments + 2 wheel guards
  assert.equal(ps.length, (planks(S) + ramps) * T + (2 * pieces(S) + 2 + 2 * pieces(S)) * BOX);
  // river bridge: planks + ramps + stringers + abutments + posts (both sides) + top and mid rails (both sides)
  const posts = Math.max(2, Math.round(R.L / 1.5)) + 1;
  assert.equal(pr.length, (planks(R) + ramps) * T + (2 * pieces(R) + 2 + 2 * posts + 4 * pieces(R)) * BOX);
  assert.equal(pa.length, (planks(A) + ramps) * T + (2 * pieces(A) + 2 + 2 * posts + 4 * pieces(A)) * BOX);
  assert.ok(ps.length / 9 < 350, `a stream bridge is cheap: ${ps.length / 9} triangles`);
  // a plank's three faces all face out too
  const pp = []; box(pp, [], new THREE.Color(), 0, 0, 0, 1, 0, 1, 1, 1, 1, TOP_EDGES);
  assert.equal(pp.length, T);
  // everything stays within the bridge's footprint (plus ramps) and above the creek bed - abutment footing
  for (let k = 0; k < pr.length; k += 3) {
    assert.ok(Math.abs(pr[k]) <= R.hw + 0.13 && pr[k + 1] >= 99 - 0.41 - 1e-9 && pr[k + 1] <= deckY(R, 0.5) + 1.01);
  }
});

// ---------- jumps and berms keep off the creeks ----------
import { inTheWay, CLEAR_STEP } from '../src/bridges.js';
import { TrailIndex, FeatureIndex, featureHeight } from '../src/trails.js';
import { World } from '../src/world.js';
const jump = (x, z) => ({ kind: 'table', x, z, dx: 0, dz: 1, len: 9.5, ramp: 3.5, halfW: 1.4, h: 1.1 });

test('a jump on a deck or across a creek goes; one beside them, or by a ditch in a culvert, stays', () => {
  const probe = [jump(0, 10), jump(0, 60), jump(18, 10), jump(40, 40)], idx = new FeatureIndex(probe); assert.ok(probe.every((f) => featureHeight(f, f.x, f.z) > 0.3), 'the made-up jumps are jumps');
  const lines = [creek([[-30, 10], [30, 10]]), creek([[30, 40], [50, 40]], 1, 'ditch')], list = planBridges([trail([[0, -20], [0, 90]])], lines);
  const gone = inTheWay(idx, list, lines, featureHeight); assert.deepEqual(new Set(gone), new Set([probe[0], probe[2]]));
  // a berm that only reaches the approach ramp is in the way as well; two metres further it is not
  const b = list[0], end = Math.max(b.z0, b.z1) + BRIDGE.RAMP, near = jump(0, end + 3.5), off = jump(0, end + 4.5 + 2); assert.deepEqual(inTheWay(new FeatureIndex([near, off]), list, [], featureHeight), [near]);
  assert.deepEqual(inTheWay(new FeatureIndex([]), list, lines, featureHeight), []); assert.ok(CLEAR_STEP < 2 * 1.1, 'no jump is narrow enough to slip between two looks');
});

test('the world rides and draws without them, and gets them back with another plan', () => {
  const keep = jump(0, 60), drop = jump(0, 10), P = { featureList: [drop, keep], features: new FeatureIndex([drop, keep]) };
  const w = Object.create(World.prototype); Object.assign(w, { trails: [trail([[0, -20], [0, 90]])], planned: P, featureList: P.featureList, features: P.features, terrain: {}, water: { lines: [creek([[-30, 10], [30, 10]])] }, bridges: new Bridges(new THREE.Group()), roads: new Roads(new THREE.Group()), detail: { items: [{ x: 0, z: 60 }, { x: 0, z: 80 }], near: () => [], drop(a) { this.gone = a; }, height: () => 0 } });
  w.planCrossings(false); assert.deepEqual(w.featureList, [keep]); assert.equal(w.terrain.features, w.features); assert.equal(w.features.height(0, 10), 0); assert.ok(w.features.height(0, 60) > 0.3); assert.equal(P.featureList.length, 2, 'the plan itself is kept');
  w.water.lines = []; w.planCrossings(false); assert.equal(w.features, P.features); assert.equal(w.featureList, P.featureList);
  // a road takes the jump on it, and the rock
  w.roads.set([{ cls: 'minor', w: 5.5, paved: true, bridge: false, lined: false, pts: [[-40, 60], [40, 60]] }]); w.planCrossings(false);
  assert.deepEqual(w.featureList, [drop]); assert.deepEqual(w.detail.gone, [w.detail.items[0]]); assert.ok(w.roads.dirty);
  // tarmac under the tyres where the trail goes over it, and it is still the trail
  w.index = new TrailIndex(w.trails); const on = w.surface(0, 60), off = w.surface(0, 30); assert.ok(on.onTrail && on.paved && on.rough < 0.1 && on.trail === w.trails[0]); assert.ok(off.onTrail && !off.paved);
  assert.equal(w.trailDirt(0, 60), 1); assert.equal(w.trailDirt(12, 60), 0); assert.ok(w.trailDirt(3, 60) > 0.2 && w.trailDirt(3, 60) < 0.9);
});

import { deckGrade } from '../src/bridges.js';
test('a bridge down a slope is a slope, not a staircase: every plank meets the next', () => {
  for (const [fall, bed] of [[0, 98.5], [0.25, 98], [0.5, 97], [0.3, 101]]) {
    const B = planBridges([trail([[0, -20], [0, 40]])], [creek([[-30, 10], [30, 10]])])[0], h = (x, z) => 100 - (z - 10) * fall; assert.ok(resolveBridge(B, h, (x, z) => (Math.abs(z - 10) < 2 ? bed : h(x, z))));
    for (const t of [0.1, 0.5, 0.9]) assert.ok(Math.abs(deckGrade(B, t) - (deckY(B, t + 1e-4) - deckY(B, t - 1e-4)) / (2e-4 * B.L)) < 1e-6, 'the slope is the deck\'s own');
    const pos = [], col = []; bridgeMesh(B, h, pos, col, h);
    // the planks come first, each the same number of corners: the top edges of neighbours, across their gap
    const step = BRIDGE.PLANK + BRIDGE.GAP, n = Math.floor(B.L / step); let worst = 0;
    const one = []; for (let i = 0; i < n; i++) { let a = null, b = null; for (let k = i * per0(); k < (i + 1) * per0(); k += 3) { const y = pos[k + 1], z = pos[k + 2]; if (!a || z < a[0] - 1e-6 || (Math.abs(z - a[0]) < 1e-6 && y > a[1])) a = [z, y]; if (!b || z > b[0] + 1e-6 || (Math.abs(z - b[0]) < 1e-6 && y > b[1])) b = [z, y]; } one.push([a, b]); }
    for (let i = 1; i < n; i++) { const [p, q] = one[i][0][0] > one[i - 1][0][0] ? [one[i - 1][1], one[i][0]] : [one[i - 1][0], one[i][1]]; worst = Math.max(worst, Math.abs(p[1] - q[1])); }
    const steep = Math.max(Math.abs(deckGrade(B, 0)), Math.abs(deckGrade(B, 1))); assert.ok(worst < steep * BRIDGE.GAP * 1.6 + 0.005, `a step of ${(worst * 100).toFixed(1)} cm at a fall of ${fall}`);
  }
  function per0() { return 6 * 3 * [...TOP_EDGES.toString(2)].filter((c) => c === '1').length; }
});
