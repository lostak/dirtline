// Jetties and the boats at them (src/jetty.js): where the map has them, level over the water, down to the land, to be ridden on; boats afloat beside them.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { JETTY, BOATS, Boats, boatMaterial, boatShape, middleOf, offLine, piersFromTile, planBoats, planJetties, settle } from '../src/jetty.js';
import { Bridges } from '../src/bridges.js';
import { makeFrame, latToPx, lonToPx } from '../src/geo.js';

// a lake east of x = 0, level 100; its bed falls 1 m in 6, the land rises as much
const LAKE = { cls: 'lake', flat: true, level: 100 }, water = (x) => (x > 0 ? LAKE : null), base = (x) => 100 - x / 6 + 0.02;
const jetty = (pts, more) => planJetties([{ pts }], water, more), one = () => jetty([[1, 0], [31, 0]])[0];

test('from the map tile: its lines and its outlines, in metres, and nothing but piers', () => {
  const F = makeFrame(50.1, -122.95), z = 14, tx = Math.floor(lonToPx(-122.95, z) / 256), ty = Math.floor(latToPx(50.1, z) / 256), E = 4096;
  const f = (type, cls, geom) => ({ type, tags: { class: cls }, geom }), L = { transportation: { extent: E, features: [f(2, 'pier', [[[100, 100], [150, 100]]]), f(3, 'pier', [[[200, 200], [240, 200], [240, 210], [200, 210], [200, 200]]]), f(3, 'pier', [[[-9, 200], [40, 200], [40, 210], [-9, 210]]]), f(2, 'path', [[[0, 0], [90, 90]]])] } };
  const got = piersFromTile(L, z, tx, ty, F); assert.equal(got.length, 2); assert.equal(got[0].pts.length, 2); const per = 40075016.7 * Math.cos(50.1 * Math.PI / 180) / 2 ** z / E; assert.ok(Math.abs(Math.hypot(got[0].pts[1][0] - got[0].pts[0][0], got[0].pts[1][1] - got[0].pts[0][1]) - 50 * per) < 0.2); assert.equal(got[1].ring.length, 5); assert.deepEqual(piersFromTile({}, z, tx, ty, F), []);
});

test('an outline: the line down its middle and how wide it is; none for a shape that is no jetty', () => {
  const t = 0.6, turn = ([a, b]) => [a * Math.cos(t) - b * Math.sin(t) + 40, a * Math.sin(t) + b * Math.cos(t) - 7], m = middleOf([[0, 0], [20, 0], [20, 3], [0, 3], [0, 0]].map(turn)); assert.ok(Math.abs(m.hw - 1.5) < 1e-6);
  const ends = [[0, 1.5], [20, 1.5]].map(turn); for (const e of ends) assert.ok(m.pts.some((p) => Math.hypot(p[0] - e[0], p[1] - e[1]) < 1e-6)); assert.equal(middleOf([[0, 0], [20, 0], [20, 2], [2, 2], [2, 20], [0, 20]]), null, 'an L');
  assert.equal(middleOf([[0, 0], [30, 0], [30, 20], [0, 20]]).hw, JETTY.WIDE[1]);
});

test('it is taken ashore where the map stops short of it, and its far end stays where the map has it', () => {
  const b = one(); assert.deepEqual(b.land, [true, false]); const a = b.path[0], e = b.path.at(-1); assert.ok(a.x < -JETTY.ASHORE + 0.6 && a.x > -3, `${a.x}`); assert.ok(Math.abs(e.x - 31) < 1e-6 && Math.abs(e.z) < 1e-6); assert.equal(jetty([[31, 0], [1, 0]])[0].land.join(), 'false,true');
  assert.equal(jetty([[60, 0], [80, 0]])[0].land.join(), 'false,false', 'a raft far out'); assert.equal(jetty([[-40, 0], [-10, 0]]).length, 0, 'no pier on dry land'); assert.equal(jetty([[5, 0], [7, 0]]).length, 0, 'too short'); assert.equal(jetty([[1, 0], [31, 0]], () => true).length, 0, 'a boardwalk is there already');
});

test('one of each: the map has some as a line and as an outline, or in two tiles', () => {
  const line = { pts: [[1, 0], [31, 0]] }, ring = { ring: [[1, -1.6], [31, -1.6], [31, 1.6], [1, 1.6]] }; const P = planJetties([line, ring, { pts: [[31, 0.1], [1, 0.1]] }], water); assert.equal(P.length, 1); assert.ok(Math.abs(P[0].hw - 1.6) < 1e-6);
  // a finger square to it is another; a sharp corner makes two decks that overlap
  assert.equal(planJetties([line, { pts: [[20, 1], [20, 14]] }], water).length, 2); const L = jetty([[1, 0], [21, 0], [21, 15]]); assert.equal(L.length, 2); assert.ok(L[0].path.at(-1).x > 21.5 && L[1].path[0].z < -0.5);
});

test('level over the water, down to the land without a step, and the bike rides on it', () => {
  const b = one(); assert.equal(b.settle, settle); const own = LAKE.level; LAKE.level = null; assert.equal(settle(b, base), false, 'the lake is not measured yet'); LAKE.level = own; assert.equal(settle(b, () => null), false); assert.equal(settle(b, base), true);
  const D = 100 + 0.06 + JETTY.HIGH.lake; b.path.forEach((p, i) => { if (p.x > 0) assert.ok(Math.abs(b.y[i] - D) < 1e-9); }); assert.ok(Math.abs(b.y[0] - (base(b.path[0].x) - JETTY.SINK)) < 1e-9, 'its foot in the ground');
  for (let i = 1; i < b.y.length; i++) assert.ok(Math.abs(b.y[i] - b.y[i - 1]) <= 0.5 * (b.path[i].s - b.path[i - 1].s) + 1e-9, `step ${b.y[i] - b.y[i - 1]}`);
  const G = new Bridges(new THREE.Group()); G.set([b]); G.build(base, base); assert.ok(b.geo && b.geo.pos.length > 0); for (const x of [2, 10.3, 30.9]) assert.ok(Math.abs(G.at(x, 0.4, base(x)) - D) < 1e-6, 'on the boards'); assert.equal(G.at(31.6, 0, base(31.6)), null, 'off its end'); assert.equal(G.at(10, 1.2, base(10)), null, 'beside it'); const up = G.tilt(15, 0, base(15)); assert.ok(up.y > 0.999);
  // its posts stand in the bed and come up past the boards
  let lo = Infinity, hi = -Infinity; for (let i = 1; i < b.geo.pos.length; i += 3) { lo = Math.min(lo, b.geo.pos[i]); hi = Math.max(hi, b.geo.pos[i]); } assert.ok(lo < base(30) && lo > base(31) - 1); assert.ok(Math.abs(hi - (D + JETTY.POSTS)) < 0.02, `${hi - D}`); G.dispose();
});

test('by the sea it stands higher, over the tide', () => { const S = { cls: 'ocean', flat: true, level: 0 }, b = planJetties([{ pts: [[1, 0], [31, 0]] }], (x) => (x > 0 ? S : null))[0]; assert.ok(settle(b, (x) => -x / 6)); assert.ok(Math.abs(b.y.at(-1) - 0.06 - JETTY.HIGH.ocean) < 1e-9); for (let i = 1; i < b.y.length; i++) assert.ok(Math.abs(b.y[i] - b.y[i - 1]) < 0.55 * (b.path[i].s - b.path[i - 1].s) + 1e-9); });

test('the boats: afloat beside the boards, clear of them and of each other, the same for everyone', () => {
  const P = planJetties([0, 30, 60, 90, 120].map((z) => ({ pts: [[1, z], [41, z]] })), water), B = planBoats(P, water); assert.equal(P.length, 5); assert.ok(B.length > 15 && B.length < 50, `${B.length}`); assert.ok(B.some((b) => b.kind === 'sail') && B.some((b) => b.kind === 'row'));
  for (const b of B) { const K = BOATS.KINDS[b.kind]; assert.ok(b.x - K.long / 2 > 0, 'none ashore'); for (const j of P) assert.ok(offLine(j.path.map((p) => [p.x, p.z]), b.x, b.z) >= j.hw + K.half + BOATS.GAP - 1e-6); assert.ok(Math.abs(Math.hypot(b.dx, b.dz) - 1) < 1e-6); }
  for (let i = 0; i < B.length; i++) for (let k = 0; k < i; k++) assert.ok(Math.hypot(B[i].x - B[k].x, B[i].z - B[k].z) > BOATS.KINDS[B[i].kind].half + BOATS.KINDS[B[k].kind].half); assert.deepEqual(planBoats(planJetties([0, 30, 60, 90, 120].map((z) => ({ pts: [[1, z], [41, z]] })), water), water).map((b) => [b.x, b.z, b.kind, b.tint]), B.map((b) => [b.x, b.z, b.kind, b.tint]));
});

test('a boat: its own length and width, dry inside, all its faces outward or into the hold', () => {
  for (const [kind, K] of Object.entries(BOATS.KINDS)) {
    const g = boatShape(kind).geometry(); g.computeBoundingBox(); const b = g.boundingBox; assert.ok(Math.abs(b.max.x - K.half) < 0.05 && Math.abs(b.min.x + K.half) < 0.05, kind); assert.ok(b.max.z - b.min.z < K.long + 0.25 && b.max.z - b.min.z > K.long * 0.97); assert.ok(b.min.y < -0.1 && b.min.y > -0.35, `${b.min.y}`); assert.ok(g.attributes.position.count / 3 < 900, `${g.attributes.position.count / 3}`);
    // looked at from above on its middle, there is a floor over the water, and it faces up
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial()), ray = new THREE.Raycaster(); for (const [x, z] of [[0.3, -0.7], [-0.3, 0.3], [0.05, -1.1]]) { ray.set(new THREE.Vector3(x, 9, z), new THREE.Vector3(0, -1, 0)); const h = ray.intersectObject(m)[0]; assert.ok(h && h.point.y > 0.06, `${kind} ${h && h.point.y}`); }
    // from beside it, down into it, never through a wall that is only there from its other side
    const wall = ray; for (const s of [1, -1]) { wall.set(new THREE.Vector3(s * 3, 2.2, -1.2), new THREE.Vector3(-s * 3.35, -1.95, 0).normalize()); const h = wall.intersectObject(m)[0]; assert.ok(h && h.point.y > 0.05, `${kind} from ${s}`); }
    // the one for further off: as long, as wide and as high, of far fewer faces, and no water in it either
    const f = boatShape(kind, true).geometry(); f.computeBoundingBox(); for (const k of ['x', 'y', 'z']) assert.ok(Math.abs(f.boundingBox.max[k] - b.max[k]) < 0.12, `${kind} ${k}`); assert.ok(f.attributes.position.count < g.attributes.position.count * 0.5, `${f.attributes.position.count / 3}`); const M = new THREE.Mesh(f, new THREE.MeshBasicMaterial()); ray.set(new THREE.Vector3(0.1, 9, -0.6), new THREE.Vector3(0, -1, 0)); const h = ray.intersectObject(M)[0]; assert.ok(h && h.point.y > 0.06, `${kind} far`);
  }
});

test('drawn: those near you, none on a frozen lake or where it is too shallow; you can run into one', () => {
  const root = new THREE.Group(); let ice = false; const o = { water, ground: base, ice: () => ice }, P = planJetties([0, 30, 60].map((z) => ({ pts: [[1, z], [41, z]] })), water), S = new Boats(root, o); S.set(P); S.update(5, 30, 1); assert.ok(root.children.length >= 2); const n = () => root.children.reduce((s, c) => s + c.count, 0);
  assert.ok(n() > 5 && n() === S.out.length, `${n()}`); for (const b of S.out) assert.ok(base(b.x) < 100 - BOATS.ROOM[1]); const b = S.out[0]; assert.match(S.hit(b.x, 100.3, b.z), /boat/); assert.equal(S.hit(b.x, 104, b.z), null); assert.equal(S.hit(10, 100.5, 0), null, 'not on the boards');
  ice = true; S.update(5, 30, 2); assert.equal(n(), 0); assert.equal(S.hit(b.x, 100.3, b.z), null); ice = false; S.update(5, 30, 3); assert.ok(n() > 5); S.update(5000, 30, 4); assert.equal(n(), 0); S.dispose(); assert.equal(root.children.length, 0);
});

test('its shader: painted in its own colour, and rocking', () => {
  const m = boatMaterial(), L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; m.onBeforeCompile(sh); assert.ok(sh.vertexShader.includes('mix(color, instanceColor.rgb, tinted)') && sh.vertexShader.includes('uBob * 1.1')); assert.ok(sh.uniforms.uBob); m.dispose();
});

test('by the sea the height data can have land where the map has water: the boards lie on it and go down to the level ones as a ramp', () => {
  const sea = { cls: 'ocean', level: 0 }, water = (x) => (x > 0 ? sea : null), [b] = planJetties([{ pts: [[-1, 0], [60, 0]], hw: 1.2 }], water, () => false);
  // a cliff 9 m high that goes on 12 m into the "sea" and then falls off
  const base = (x) => (x < 12 ? 9 : x < 16 ? 9 - (x - 12) * 3 : -3); assert.ok(settle(b, base)); const D = 0.06 + b.high;
  b.path.forEach((p, i) => {
    if (b.wet[i]) assert.ok(b.y[i] >= base(p.x) + 0.05, `under the ground at ${p.x}: ${b.y[i]}`);
    if (p.x > 34) assert.ok(Math.abs(b.y[i] - D) < 1e-9, `level over the water at ${p.x}`);
    if (i && b.wet[i] && b.wet[i - 1]) assert.ok(b.y[i - 1] - b.y[i] <= JETTY.DOWN * (p.s - b.path[i - 1].s) + 1e-9, `a step at ${p.x}`);
  });
  const [c] = planJetties([{ pts: [[-1, 0], [60, 0]], hw: 1.2 }], water, () => false); assert.ok(settle(c, (x) => (x > 0 ? -3 : 0.3))); c.path.forEach((p, i) => c.wet[i] && assert.ok(Math.abs(c.y[i] - D) < 1e-9, 'a common one is as it was'));
});
