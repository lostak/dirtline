// Trail bridges (src/bridges.js): where trails cross mapped streams and rivers, a plank deck along the trail,
// long enough for the creek (longer when crossing at an angle), high enough to clear it (arching if the banks
// are too low), ridden by the bike through terrain.height, ramps at both ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { planBridges, resolveBridge, deckY, Bridges, BRIDGE, box, pole, boards, parts, bridgeMesh, pieces, flatNormals, gapShare, bridgeMaterial, KIND, WOODWORK, SIDES, RAMPS, SINK, THICK } from '../src/bridges.js';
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
  assert.equal(br.dirty, false); assert.equal(br.meshes.size, 1, 'built');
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
  // every corner of the one mesh has all it is drawn by, in the bridges' order
  const g = [...br.meshes.values()][0].geometry; let at = 0; for (const b of br.list) if (b.geo) { for (const [name, k] of [['position', 'pos'], ['normal', 'nrm'], ['color', 'col'], ['wood', 'wood']]) for (const i of [0, 1, 2, b.geo.pos.length - 1]) assert.ok(Math.abs(g.attributes[name].array[at + i] - b.geo[k][i]) < 1e-4, name); at += b.geo.pos.length; } assert.equal(at, g.attributes.position.array.length);
  const n3 = [...br.meshes.values()][0].geometry.attributes.position.count;
  br.build(() => 100, () => 100); assert.equal([...br.meshes.values()][0].geometry.attributes.position.count, n3, 'nothing new until touch()');
  br.touch(); br.build(() => 100, () => 100);
  assert.equal(br.pending, 0); assert.ok(!br.dirty); assert.equal(root.children.length, 1);
  assert.equal([...br.meshes.values()][0].geometry.attributes.position.count, n3 * 2, 'six identical bridges, one mesh');
  br.set([]); assert.equal(root.children.length, 0);
});

// each triangle's own normal, and whether the corners' normals agree with it
const outward = (g, from) => { const F = flatNormals(g.pos); for (let k = 0; k < g.pos.length; k += 9) { const c = [0, 1, 2].map((i) => (g.pos[k + i] + g.pos[k + 3 + i] + g.pos[k + 6 + i]) / 3 - from(k)[i]); assert.ok(c[0] * F[k] + c[1] * F[k + 1] + c[2] * F[k + 2] > 0, 'face points out'); for (let j = 0; j < 9; j += 3) { const d = F[k] * g.nrm[k + j] + F[k + 1] * g.nrm[k + j + 1] + F[k + 2] * g.nrm[k + j + 2]; assert.ok(d > 0.8, `lit from outside: ${d}`); assert.ok(Math.abs(Math.hypot(g.nrm[k + j], g.nrm[k + j + 1], g.nrm[k + j + 2]) - 1) < 1e-6); } } };

test('boxes, poles and boards face out, and are lit that way', () => {
  for (const [ux, uz] of [[1, 0], [0, 1], [-0.6, 0.8]]) {
    const g = parts(); box(g, new THREE.Color(1, 1, 1), 5, 2, 3, ux, uz, 1, 0.5, 0.25); assert.equal(g.pos.length, 36 * 3); for (const k of ['col', 'nrm', 'wood']) assert.equal(g[k].length, g.pos.length, k); outward(g, () => [5, 2, 3]);
    const q = parts(); boards(q, new THREE.Color(1, 1, 1), (i) => ({ x: ux * i, y: 2, z: uz * i, a: i }), 1, ux, uz, 0.6); assert.equal(q.pos.length, 4 * 6 * 3); outward(q, () => [ux * 0.5, 2 - THICK / 2, uz * 0.5]);
  }
  for (const B of [[3, 0, 0], [0, 2, 0], [1, 0.4, -2]]) { const g = parts(); pole(g, new THREE.Color(1, 1, 1), [0, 0, 0], B, 0.1); outward(g, () => B.map((v) => v / 2)); assert.equal(g.pos.length / 9, SIDES * 2 + 2 * (SIDES - 2)); assert.equal(g.wood.length, g.pos.length);
    const L = Math.hypot(...B); for (let k = 0; k < g.pos.length; k += 3) { const p = g.pos.slice(k, k + 3), t = p.reduce((s, v, i) => s + v * B[i], 0) / L; assert.ok(t > -1e-9 && t < L + 1e-9 && Math.abs(Math.sqrt(Math.max(0, Math.hypot(...p) ** 2 - t * t)) - 0.1) < 1e-6, 'round, 10 cm thick'); } }
});

test('a bridge: deck, ramps, beams, abutments; rails on long ones, low logs on short ones; within its footprint, and cheap', () => {
  const make = (w, kind, bed) => { const B = planBridges([trail([[0, -20], [0, 40]])], [creek([[-30, 10], [30, 10]], w, kind)])[0]; resolveBridge(B, () => 100, () => bed); return [B, bridgeMesh(B, () => bed, () => 100)]; };
  const [S, s] = make(2.5, 'stream', 99), [R, r] = make(7, 'river', 98), [A, a] = make(7, 'river', 99.8); assert.equal(pieces(S), 1, 'straight deck: in one piece'); assert.ok(pieces(A) > 2, 'arched: beams follow it');
  for (const [B, g] of [[S, s], [R, r], [A, a]]) {
    const of = (kind) => { const o = []; for (let k = 0; k < g.pos.length; k += 3) if (g.wood[k + 2] === kind) o.push([g.pos[k], g.pos[k + 1], g.pos[k + 2], g.wood[k], g.wood[k + 1]]); return o; };
    assert.equal(of(KIND.STONE).length, 2 * 36, 'two abutments'); assert.equal(of(KIND.DECK).length, (pieces(B) + 2 * RAMPS) * 24);
    // the drawn deck is where the wheels are: on it to the mm, on the ramps to the depth their foot is sunk
    const br = new Bridges(new THREE.Group()); br.set([B]); for (const [x, y, z, along, across] of of(KIND.DECK)) { const t = along / B.L, on = t >= 0 && t <= 1, under = Math.abs(Math.abs(across) - 1) < 1e-9; assert.ok(under); const h = br.at(B.x0 + (B.x1 - B.x0) * t, B.z0 + (B.z1 - B.z0) * t, 100) ?? 100, gap = h - y; assert.ok((gap > -1e-6 && gap <= (on ? 0 : SINK) + 1e-6) || Math.abs(gap - THICK) <= (on ? 0 : SINK) + 1e-6, `${along.toFixed(2)} m: ${gap.toFixed(3)}`); }
    const top = Math.max(...g.pos.filter((_, k) => k % 3 === 1)), rail = top - Math.max(deckY(B, 0.5), deckY(B, 0)); if (B === S) assert.ok(rail > 0.1 && rail < 0.2, `a log to stop a wheel: ${rail}`); else assert.ok(rail > 0.9 && rail < 1.1, `a rail at the hip: ${rail}`);
    for (let k = 0; k < g.pos.length; k += 3) assert.ok(Math.abs(g.pos[k]) <= B.hw + 0.13 && g.pos[k + 1] >= (B === S ? 99 : B === R ? 98 : 99.8) - 0.41);
  }
  assert.ok(s.pos.length / 9 < 200, `a stream bridge is cheap: ${s.pos.length / 9} triangles`); assert.ok(a.pos.length / 9 < 1300, `${a.pos.length / 9}`);
});

test('the gaps between the boards: dark lines near by, their exact share of the light further off, so they never flicker', () => {
  const G = WOODWORK.GAP; assert.ok(Math.abs(G - BRIDGE.GAP / (BRIDGE.PLANK + BRIDGE.GAP)) < 1e-9);
  assert.ok(gapShare(5.05, 0.01) > 0.99 && gapShare(5.5, 0.01) === 0, 'near: a line'); for (const w of [1, 2, 5]) for (let x = 0; x < 3; x += 0.13) assert.ok(Math.abs(gapShare(x, w) - G) < 1e-9, 'whole boards to a pixel: the mean');
  for (const w of [0.3, 0.7, 1.6, 3.3]) { let s = 0; const n = 2000; for (let i = 0; i < n; i++) { const v = gapShare(i / n * 40, w); assert.ok(v >= -1e-9 && v <= 1); s += v; } assert.ok(Math.abs(s / n - G) < 0.004, `the same light at any distance: ${s / n}`); }
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; bridgeMaterial().onBeforeCompile(sh);
  assert.match(sh.vertexShader, /attribute vec3 wood/); for (const v of [G, WOODWORK.STEP, WOODWORK.COURSE, WOODWORK.LONG]) assert.ok(sh.fragmentShader.includes(v.toFixed(3)), `${v}`); assert.match(sh.fragmentShader, /gapI\(vec2\(x \+ 0\.5 \* w, x - 0\.5 \* w\)\)/);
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
  const w = Object.create(World.prototype); Object.assign(w, { trails: [trail([[0, -20], [0, 90]])], planned: P, featureList: P.featureList, features: P.features, terrain: {}, water: { lines: [creek([[-30, 10], [30, 10]])], lakeAt: () => null }, bridges: new Bridges(new THREE.Group()), roads: new Roads(new THREE.Group()), detail: { items: [{ x: 0, z: 60 }, { x: 0, z: 80 }], near: () => [], drop(a) { this.gone = a; }, height: () => 0 } });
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
    // no step where one piece of the deck, or a ramp, meets the next: every corner of the top has its neighbour's height
    const g = bridgeMesh(B, h, h), at = new Map(); for (let k = 0; k < g.pos.length; k += 3) if (g.wood[k + 2] === KIND.DECK && g.nrm[k + 1] > 0.5) { const key = g.wood[k].toFixed(4), y = g.pos[k + 1]; const w = at.get(key); if (w !== undefined && Math.abs(g.wood[k + 1]) === 1) assert.ok(Math.abs(w - y) < 1e-6, `a step of ${((w - y) * 100).toFixed(1)} cm at a fall of ${fall}`); at.set(key, y); }
    assert.ok(at.size >= pieces(B) + 1 + 2 * RAMPS);
  }
});

test('a bridge too far off to make out is not drawn; a longer one is seen from further; nothing flickers at the edge', () => {
  const make = (w) => { const br = new Bridges(new THREE.Group()); br.set(planBridges([trail([[0, -60], [0, 60]])], [creek([[-30, 0], [30, 0]], w)])); br.build(() => 100, () => 100); return br; }, br = make(4), m = [...br.meshes.values()][0], far = m.userData.far, r = m.geometry.boundingSphere.radius;
  assert.ok(far > BRIDGE.SEEN && far < 1400, `${far}`); br.look(0, 0); assert.ok(m.visible); br.look(far - 5, 0); assert.ok(m.visible); br.look(far * 1.04 + r + 5, 0); assert.ok(!m.visible); br.look(far + r + 10, 0); assert.ok(!m.visible, 'still hidden a little nearer'); br.look(far - 5, 0); assert.ok(m.visible); br.look(far + r + 10, 0); assert.ok(m.visible, 'still shown a little further');
  const long = [...make(14).meshes.values()][0].userData.far; assert.ok(long > far + 30, `${long} against ${far}`);
});
