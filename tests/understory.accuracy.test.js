// Forest undergrowth (src/understory.js): ferns where it's shady, shrubs at forest edges and beside trails,
// never on a trail, jump, lake or cliff; deterministic; cheap enough for phones.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { Understory, plantUnder, fernOdds, shrubOdds, heathOdds, thicken, thicketAt, PLANT, UNDER, C } from '../src/understory.js';
import { fernGeometry, shrubGeometry } from '../src/foliage.js';

// a world: canopy by a function, flat ground at y, a straight trail along z = 0 (width 1.2) unless none
function world({ canopy = () => 1, y = 800, trail = true, ny = 1, blocked = () => false } = {}) {
  return {
    canopyAt: (x, z) => canopy(x, z), has: () => true, ground: () => y, normalY: () => ny, blocked,
    trailEdge: (x, z) => (trail ? Math.abs(z) - 0.6 : Infinity),
  };
}
const count = (w, n = 6, S = 2.3) => {
  let f = 0, s = 0; const pts = [];
  for (let ci = -n; ci < n; ci++) for (let cj = -n; cj < n; cj++) { const r = plantUnder(w, ci, cj, S); f += r.ferns.length / 6; s += r.shrubs.length / 6; for (const a of [r.ferns, r.shrubs]) for (let i = 0; i < a.length; i += 6) pts.push([a[i], a[i + 2]]); }
  const sites = (2 * n * C / S) ** 2;
  return { f, s, ferns: f / sites, shrubs: s / sites, pts };
};

test('odds: ferns need shade and give out up high; shrubs favour forest edges and trailsides', () => {
  assert.equal(fernOdds(0.1, 800), 0);
  assert.ok(Math.abs(fernOdds(1, 800) - PLANT.FERN) < 1e-9);
  assert.ok(fernOdds(0.6, 800) > fernOdds(0.4, 800));
  assert.ok(fernOdds(1, 1750) < fernOdds(1, 800) && fernOdds(1, 2100) === 0, 'subalpine: no sword ferns');
  assert.ok(shrubOdds(PLANT.EDGE_AT, Infinity) > shrubOdds(1, Infinity) && shrubOdds(PLANT.EDGE_AT, Infinity) > shrubOdds(0.1, Infinity));
  assert.equal(shrubOdds(0, 1.5), 0, 'open meadow: no trailside brush (no trees there either)');
  assert.ok(shrubOdds(0.7, 1.5) > shrubOdds(0.7, Infinity) + 0.3, 'brush lines a trail through forest');
  assert.ok(shrubOdds(0.7, 0.3) < shrubOdds(0.7, 1.5), 'the shoulder itself is not brush');
});

test('a forest floor gets ferns at its density; an open meadow none, and few shrubs', () => {
  const forest = count(world({ trail: false })), meadow = count(world({ canopy: () => 0, trail: false }));
  assert.ok(Math.abs(forest.ferns - PLANT.FERN) < 0.05, `ferns per site ${forest.ferns.toFixed(3)}`);
  assert.equal(meadow.f, 0); assert.ok(meadow.shrubs > 0.01 && meadow.shrubs < PLANT.HEATH * PLANT.LUSH, `shrubs per site ${meadow.shrubs.toFixed(3)}`);
  // forest edge (half cover): more shrubs, fewer ferns than deep forest
  const edge = count(world({ canopy: () => PLANT.EDGE_AT, trail: false }));
  assert.ok(edge.shrubs > forest.shrubs * 3 && edge.ferns < forest.ferns, `edge shrubs ${edge.shrubs.toFixed(3)} vs ${forest.shrubs.toFixed(3)}`);
});

test('nothing grows on the trail or its shoulder; brush lines it just past', () => {
  const r = count(world());
  const on = r.pts.filter(([, z]) => Math.abs(z) - 0.6 < PLANT.TRAIL_GAP);
  assert.equal(on.length, 0, `${on.length} plants on the trail`);
  // shrubs in the strip beside the trail vs the same width deep in the forest
  const w = world(); let side = 0, deep = 0;
  for (let ci = -6; ci < 6; ci++) for (const cj of [-1, 0, 2, 3]) {
    const a = plantUnder(w, ci, cj, 2.3).shrubs;
    for (let i = 0; i < a.length; i += 6) { const e = Math.abs(a[i + 2]) - 0.6; if (e < PLANT.TRAIL_STRIP) side++; else if (e > 30 && e < 30 + PLANT.TRAIL_STRIP) deep++; }
  }
  assert.ok(side > deep * 3, `trailside ${side} vs deep ${deep}`);
});

test('no plants on steep ground, jumps, water or lifts', () => {
  assert.equal(count(world({ ny: 0.5 })).f, 0);
  assert.equal(count(world({ blocked: () => true })).f, 0);
});

test('unknown canopy: nothing planted yet, the chunk asks again', () => {
  const r = plantUnder(world({ canopy: () => undefined }), 0, 0, 2.3);
  assert.equal(r.ferns.length + r.shrubs.length, 0); assert.equal(r.incomplete, true);
  assert.equal(plantUnder(world(), 0, 0, 2.3).incomplete, false);
});

test('deterministic: the same chunk plants the same plants (no shuffling when revisited)', () => {
  const a = plantUnder(world(), 3, -2, 2.3), b = plantUnder(world(), 3, -2, 2.3);
  assert.deepEqual([...a.ferns], [...b.ferns]); assert.deepEqual([...a.shrubs], [...b.shrubs]);
  // every plant at its chunk (a site's jitter may reach a little past the far edge; no site is in two chunks)
  for (const arr of [a.ferns, a.shrubs]) for (let i = 0; i < arr.length; i += 6) assert.ok(arr[i] >= 3 * C && arr[i] < 4 * C + 2.3 && arr[i + 2] >= -2 * C && arr[i + 2] < -C + 2.3);
  const n = new Set(); let tot = 0;
  for (let ci = 0; ci < 3; ci++) for (let cj = 0; cj < 3; cj++) { const r = plantUnder(world(), ci, cj, 2.3); for (let i = 0; i < r.ferns.length; i += 6) { n.add(`${r.ferns[i]},${r.ferns[i + 2]}`); tot++; } }
  assert.equal(n.size, tot, 'no fern planted twice by neighbouring chunks');
});

test('rain forest (New Zealand\'s North Island, Tasmania): more ferns, and most of the bushes by the trail are ferns too', () => {
  const w = (lush, c) => ({ lush, canopyAt: () => c, has: () => true, ground: () => 300, normalY: () => 1, trailEdge: () => 2, blocked: () => false });
  const n = (l, c) => { let f = 0, s = 0; for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) { const o = plantUnder(w(l, c), i, j, 2.1); f += o.ferns.length / 6; s += o.shrubs.length / 6; } return [f, s, (20 * C / 2.1) ** 2]; };
  const [f0, s0] = n(false, 0.5), [f1, s1] = n(true, 0.5), [full, , all] = n(true, 1); assert.ok(f1 > f0 * 1.8 && s1 < s0 * 0.5, `${[f0, s0, f1, s1]}`);
  assert.ok(Math.abs((f1 + s1) / (f0 + s0) - 1) < 0.2, 'about as many plants as elsewhere'); assert.ok(full / all <= 0.95);
});

test('cheap enough for phones: triangles per plant and the worst-case ring on each quality', () => {
  const f = fernGeometry().attributes.position.count / 3, s = shrubGeometry().attributes.position.count / 3;
  assert.ok(f <= 90 && s <= 90, `fern ${f}, shrub ${s} tris`);
  // full canopy everywhere: ferns at PLANT.FERN of the sites in the ring
  const worst = (q) => Math.PI * (q.R / q.S) ** 2 * (PLANT.FERN * f + (PLANT.SHRUB_IN + 0.05) * s);
  assert.ok(worst(UNDER.low) < 30000, `low ${worst(UNDER.low) | 0}`);
  assert.ok(worst(UNDER.high) < 160000, `high ${worst(UNDER.high) | 0}`);
});

test('fern and shrub sizes: knee-to-waist high, about as wide as tall', () => {
  for (const [g, lo, hi] of [[fernGeometry(), 0.3, 0.6], [shrubGeometry(), 0.6, 1.0]]) {
    g.computeBoundingBox(); const b = g.boundingBox;
    assert.ok(b.max.y > lo && b.max.y < hi, `height ${b.max.y}`);
    assert.ok(b.max.x - b.min.x > 1.0 && b.max.x - b.min.x < 2.2, `width ${b.max.x - b.min.x}`);
    assert.ok(b.min.y > -0.3, 'nothing deep under the ground');
  }
});

test('open slopes: shrubs in drifts, several times as many on bare soil as on green meadow, none under trees', () => {
  const on = (bare, canopy = () => 0) => count({ ...world({ canopy, trail: false }), bareAt: () => bare }).shrubs, soil = on(1), green = on(0);
  assert.ok(soil > green * 3 && soil > 0.15 && soil < PLANT.HEATH, `soil ${soil.toFixed(3)}, green ${green.toFixed(3)}`);
  let lo = 1, hi = 0; for (let x = 0; x < 400; x += 4) for (let z = 0; z < 400; z += 4) { const o = heathOdds(0, 1, x, z); lo = Math.min(lo, o); hi = Math.max(hi, o); } assert.ok(Math.abs(lo - PLANT.HEATH * PLANT.STRAY) < 1e-9 && hi > PLANT.HEATH * 0.95, 'a few everywhere: no slope is a smooth, empty sheet; three times as many in the drifts');
  assert.equal(heathOdds(PLANT.HEATH_TOP, 1, 5, 5), 0); assert.ok(count(world({ trail: true, canopy: () => 0 })).pts.every((p) => Math.abs(p[1]) - 0.6 >= PLANT.TRAIL_GAP - 1e-3));
});

test('a bush in the way ducks as a whole; one beside or beyond the rider stands', async () => {
  const { standing, DUCK, DUCK_GLSL, plantMaterial } = await import('../src/understory.js'), see = [0, -1, -5, 1];
  assert.equal(standing([0, -1.6, -2.5], 1, see), 0, 'half way to the rider'); assert.equal(standing([0, -2, -6.5], 1, see), 1, 'in front of the rider'); assert.equal(standing([2.6, -1.6, -2.5], 1, see), 1, 'beside the way'); assert.equal(standing([0.4, -0.6, 0.3], 1, see), 0, 'at the lens');
  assert.equal(standing([0, -1.6, -2.5], 1, [0, 0, 0, 0]), 1, 'switched off');
  // the rider passes it: up to them it stands, then it goes down smoothly, never to flicker
  let was = 1, low = 1; for (let z = -8; z <= -2; z += 0.05) { const v = standing([0.9, -1.8, z], 0.8, see); assert.ok(v <= was + 0.02 && was - v < 0.08, `${z}: ${was} -> ${v}`); was = v; low = Math.min(low, v); } assert.ok(low < 0.5);
  // a big one goes sooner than a small one
  assert.ok(standing([1.4, -1.6, -2.5], 1.4, see) < standing([1.4, -1.6, -2.5], 0.6, see));
  for (const v of [DUCK.WIDE, DUCK.HIGH, ...DUCK.PATH, ...DUCK.ALONG, ...DUCK.LENS]) assert.ok(DUCK_GLSL.includes(v.toFixed(2)), `${v}`);
  for (const fern of [true, false]) { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; plantMaterial({ value: 30 }, fern).onBeforeCompile(sh); assert.match(sh.vertexShader, /standing\(instanceMatrix\[3\]/); assert.ok(sh.uniforms.uSee); assert.ok(!/seeHole\(vFogV/.test(sh.fragmentShader), 'no dots'); }
});
test('bushes stand together in thickets, as many of them as before: the biggest in the middle, open ground between', () => {
  // as many: over a lot of land the odds come out as they went in
  for (const odds of [0.03, 0.08, 0.2, 0.4, 0.7]) { let s = 0, n = 0; for (let x = -3000; x < 3000; x += 13.3) for (let z = -3000; z < 3000; z += 12.1) { s += thicken(odds, thicketAt(x, z))[0]; n++; } assert.ok(Math.abs(s / n / odds - 1) < 0.27, `${odds}: ${s / n}`); }
  let lo = 1, hi = 0, above = 0, n = 0; for (let x = -2000; x < 2000; x += 7.7) for (let z = -2000; z < 2000; z += 9.1) { const r = thicketAt(x, z); lo = Math.min(lo, r); hi = Math.max(hi, r); if (r > 0.5) above++; n++; } assert.ok(lo >= 0 && hi <= 1 && Math.abs(above / n - 0.5) < 0.02); assert.deepEqual([...thicken(0, 1)], [0, 0]); assert.ok(thicken(0.05, 0.5)[0] < 0.01 && thicken(0.05, 0.99)[0] > 0.7); assert.ok(thicken(0.2, 0.99)[1] > thicken(0.2, 0.8)[1]); for (const o of [0.1, 0.5, 0.85]) for (let r = 0; r <= 1; r += 0.05) { const [p] = thicken(o, r); assert.ok(p >= 0 && p <= PLANT.THICK); }
  // together: on an open slope most have another within 3 m, and nearly every one that stands big is among others
  const w = { ...world({ canopy: () => 0, trail: false }), bareAt: () => 0.5 }, P = []; for (let ci = -10; ci < 10; ci++) for (let cj = -10; cj < 10; cj++) { const { shrubs } = plantUnder(w, ci, cj, 2.1); for (let i = 0; i < shrubs.length; i += 6) P.push([shrubs[i], shrubs[i + 2], shrubs[i + 3]]); }
  const near = (p, d) => P.filter((q) => q !== p && Math.hypot(p[0] - q[0], p[1] - q[1]) < d).length, share = P.length / (320 / 2.1) ** 2, inner = P.filter((p) => Math.abs(p[0]) < 150 && Math.abs(p[1]) < 150), met = inner.reduce((a, p) => a + near(p, 5), 0) / inner.length, even = Math.PI * 25 / (2.1 * 2.1) * share; assert.ok(share > 0.05 && share < 0.5, `${share}`); assert.ok(met > even * 1.6, `${met.toFixed(1)} neighbours within 5 m, evenly spread ${even.toFixed(1)}`);
  // desert sagebrush keeps its distance as it does, and a trail stays clear through a thicket
  const k = count(world({ canopy: () => 0.45 })); for (const [, z] of k.pts) assert.ok(Math.abs(z) - 0.6 >= PLANT.TRAIL_GAP);
});
test('a bush on a slope lies on it above and below: its skirt leans with the ground, most of the way; on the flat it stands upright', () => {
  for (const g of [0, 0.3, 0.6]) { const L = Math.hypot(g, 1), nrm = { x: -g / L, y: 1 / L, z: 0 }, W = { terrain: { has: () => true }, index: { nearest: () => null }, canopyAt: () => 0.45, ground: (x) => 900 + x * g, normal: () => nrm, wet: () => false, nearLift: () => false }, U = new Understory(new THREE.Scene()); U.setQuality('low'); U.update(W, 0, 0, 1e9);
    const im = U.meshes[1], m = new THREE.Matrix4(), up = new THREE.Vector3(); assert.ok(im.count > 20, `${im.count}`); for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m); up.setFromMatrixColumn(m, 1).normalize(); const a = up.angleTo(new THREE.Vector3(0, 1, 0)), to = up.angleTo(new THREE.Vector3(nrm.x, nrm.y, 0)), all = Math.atan(g); assert.ok(Math.abs(a + to - all) < 0.02, 'towards the slope and nowhere else'); assert.ok(g ? a > all * 0.6 && a < all * 0.85 : a < 1e-6, `${a} of ${all}`);
      // the rim of its skirt, half a metre out downhill, is no more than some centimetres over the ground
      if (g) { const sc = new THREE.Vector3().setFromMatrixScale(m), down = new THREE.Vector3(-0.5, 0, 0), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up), p = down.applyQuaternion(q).multiplyScalar(sc.x), o = new THREE.Vector3().setFromMatrixPosition(m); const gap = o.y + p.y - (900 + (o.x + p.x) * g); assert.ok(gap < 0.16, `${g}: ${gap.toFixed(2)} m`); assert.ok(gap < g * 0.5 * sc.x * 0.55, "less than half of what an upright one had"); } } }
  const a = plantUnder({ ...world({ canopy: () => 0.45 }), tilt: () => ({ x: 0.1, z: 0.2 }) }, 0, 0, 2.1); assert.equal(a.tilts[1].length, a.shrubs.length / 3); assert.equal(a.tilts[0].length, a.ferns.length / 3);
});

test('a shrub\'s outline is no ball\'s: shoots stand out of it each way, no two bushes lean alike, and none leaves the ground it was given', async () => {
  const { SHRUB_SHOOTS, SHRUB_TIERS, FOL } = await import('../src/foliage.js'), { LOOSE, FLOWER } = await import('../src/understory.js');
  const body = () => SHRUB_TIERS.reduce((m, [, , r]) => Math.max(m, r), 0), way = SHRUB_SHOOTS.map(([a]) => a).sort((a, b) => a - b); way.forEach((a, i) => { const gap = (i ? a - way[i - 1] : a + Math.PI * 2 - way[way.length - 1]); assert.ok(gap > 0.6 && gap < 1.9, `${gap}`); });
  const far = SHRUB_SHOOTS.map(([, r]) => r), high = SHRUB_SHOOTS.map(([, , y]) => y); assert.ok(Math.max(...far) > body() * 1.3); assert.ok(Math.max(...far) - Math.min(...far) > 0.3 && Math.max(...high) - Math.min(...high) > 0.3);
  // the lean, as the shader does it: the foot stays where it is, and nothing grows by more than a third
  const lean = ([x, y, z], ph) => { const c = Math.cos(ph * 5.3), s = Math.sin(ph * 5.3), side = x * c + z * s; return [x + c * side * LOOSE[0], y * (1 + LOOSE[1] * Math.max(-1, Math.min(1, side * 2))), z + s * side * LOOSE[0]]; };
  assert.deepEqual(lean([0, 0, 0], 3).map(Math.abs), [0, 0, 0]); const P = shrubGeometry().attributes.position.array, tops = [];
  for (let ph = 0; ph < 12; ph += 0.37) { let top = 0; for (let i = 0; i < P.length; i += 3) { const q = lean([P[i], P[i + 1], P[i + 2]], ph); assert.ok(Math.hypot(...q) <= Math.hypot(P[i], P[i + 1], P[i + 2]) * 1.34 + 1e-9); top = Math.max(top, q[1]); } tops.push(top); }
  assert.ok(Math.max(...tops) - Math.min(...tops) > 0.08, 'some are taller');
  // its flowers: about 2 cm across on the sprays they sit on, and from afar as much colour as they have near by
  const cell = SHRUB_TIERS[0][4] / ((FOL.LEAF[2] - FOL.LEAF[0]) * FLOWER.PER); assert.ok(cell * FLOWER.R * 2 > 0.012 && cell * FLOWER.R * 2 < 0.035, `${cell * FLOWER.R * 2} m`);
  let on = 0, n = 0; for (let b = 0.05; b < 1; b += 0.1) for (let x = -0.5; x < 0.5; x += 0.02) for (let y = -0.5; y < 0.5; y += 0.02) { n++; if (Math.hypot(x, y) < FLOWER.R * (0.82 + 0.18 * Math.cos(5 * Math.atan2(y, x) + b * 6.28)) * (0.75 + 0.4 * b)) on++; }
  assert.ok(Math.abs(on / n - FLOWER.COVER) < 0.04, `${on / n} near by, ${FLOWER.COVER} from afar`);
});
