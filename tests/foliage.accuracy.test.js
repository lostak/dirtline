// Needles, leaves and fronds (src/foliage.js): the painted texture, the tree shapes against the outline the shadows
// and labels use, and the window that keeps the rider in sight.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { TWIGS } from '../src/foliage-paint.js';
import { FOL, SPRAY, foliageLevels, coverOf, SPRUCE, spruceRadius, LEAFY, sphereDirs, inCrown, SEE_GLSL, WINDOW, setSee, seeHole, SEE, LOOK, NEEDLES, needleB, needleSin, wearFoliage, fernGeometry, shrubGeometry, sprigGeometry, leafyTree, BARK, BARK_U, wrapOf } from '../src/foliage.js';
import { treeGeometries } from '../src/world.js';
import { readFileSync } from 'node:fs';
import { BARE } from '../src/foliage-paint.js';
import { BARKS } from '../src/bark-paint.js';
import { CROWN } from '../src/treeshade.js';

const G = treeGeometries(), tris = (g) => g.attributes.position.count / 3;
const verts = (g) => { if (g.index) g = g.toNonIndexed(); const P = g.attributes.position, F = g.attributes.aFol, C = g.attributes.color; return Array.from({ length: P.count }, (_, i) => ({ x: P.getX(i), y: P.getY(i), z: P.getZ(i), u: F.getX(i), v: F.getY(i), k: F.getZ(i), c: [C.getX(i), C.getY(i), C.getZ(i)] })); };
const REGIONS = { needle: FOL.NEEDLE, leaf: FOL.LEAF, fern: FOL.FERN, burst: FOL.BURST };

test('texture: far away a branch keeps as much leaf as close up (no crowns thinning to twigs or filling in solid)', () => {
  for (const L of [foliageLevels(), foliageLevels(true)]) {
  assert.equal(L.length, FOL.LEVELS);
  L.forEach((l, i) => assert.equal(l.width, FOL.SIZE >> i));
  for (const [name, r] of Object.entries(REGIONS)) {
    const c = L.map((l) => coverOf(l.data, l.width, r.map((v) => v * l.width)));
    assert.ok(c[0] > 0.2 && c[0] < 0.95, `${name}: ${c[0].toFixed(2)} covered`);
    // down to 16 px a side (level 5) the cut-out covers the same share
    for (let i = 1; i <= 4; i++) assert.ok(Math.abs(c[i] - c[0]) < 0.08, `${name} level ${i}: ${c[i].toFixed(3)} vs ${c[0].toFixed(3)}`);
  }
  }
});

test('needles: each one says which way it points, and splits into strands that way only when it is near', () => {
  for (let a = -1.5; a <= 1.5; a += 0.1) { const b = Math.round(needleB(a) * 255) / 255; assert.ok(b >= 0 && b <= 1 && Math.abs(needleSin(b) - Math.sin(a)) < 0.006, `${a}`); }
  // on the painted strip: about as many point left as right, and most lean well off the bough
  const px = foliageLevels()[0].data, n = FOL.SIZE, sn = []; for (let y = n * 0.25; y < n * 0.45; y += 3) for (let x = 0; x < n; x += 3) { const k = (y * n + x) * 4; if (px[k + 3] > 250) sn.push(needleSin(px[k + 2] / 255)); }
  const mean = sn.reduce((t, v) => t + v, 0) / sn.length, lean = sn.filter((v) => Math.abs(v) > 0.3).length / sn.length;
  assert.ok(Math.abs(mean) < 0.1 && lean > 0.6, `mean ${mean.toFixed(3)}, leaning ${lean.toFixed(2)}`);
  // solid leaf (alpha 1) opens only between strands, clear air (0) never fills in by itself where the gaps are
  const a = (al, st) => al + (st - 0.55) * NEEDLES.CUT; assert.ok(a(1, 0.3) > FOL.CUT && a(1, 0) < FOL.CUT && a(0, 0.8) < FOL.CUT);
  assert.ok(NEEDLES.FADE[0] >= 0.5 && NEEDLES.FADE[1] < 2.5 && NEEDLES.STRANDS / 2 * NEEDLES.FADE[1] < 1, 'gone before a strand is thinner than a pixel');
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <normal_fragment_begin>' }; wearFoliage(sh);
  const at = sh.fragmentShader.indexOf('float strand'); assert.ok(at > 0 && at < sh.fragmentShader.indexOf('seeHole(vFogV, 0.0) >'), 'before the window that keeps the rider in sight');
});

test('a twig too far off to see its needles has a soft edge, and still covers as much', () => {
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <alphatest_fragment>\n#include <normal_fragment_begin>' }; wearFoliage(sh); const f = sh.fragmentShader, [a, b] = NEEDLES.FUZZ, at = f.indexOf(`smoothstep(${a.toFixed(2)}`);
  assert.ok(at > f.indexOf('#ifdef ALPHA_TO_COVERAGE') && at < f.indexOf('#include <alphatest_fragment>'), 'soft where the frame is smoothed, a plain cut elsewhere'); assert.ok(b - a > 0.4 && a > 0.1);
  const ramp = (v) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); }, l = foliageLevels()[2], n = l.width; let soft = 0, hard = 0; for (let y = Math.floor(n * 0.2); y < n * 0.45; y++) for (let x = 0; x < n; x++) { const v = l.data[(y * n + x) * 4 + 3] / 255; soft += ramp(v); hard += v > FOL.CUT; }
  assert.ok(Math.abs(soft / hard - 1) < 0.1, `${(soft / hard).toFixed(3)} of what it was`);
});

test('a spruce bough: twigs that carry twigs, none like the next one, finer than two centimetres, as light as it was', () => {
  const L = foliageLevels()[0], px = L.data, n = FOL.SIZE, on = (x, y) => px[(y * n + ((x % n) + n) % n) * 4 + 3] > 127, w = n / FOL.BOUGHS; assert.equal(L.width, n); assert.ok(n >= 2 * FOL.UNIT);
  // one bough is not the next one moved along, nor its own mirror image (the old ones were: a ladder)
  const alike = (f) => { let s = 0, c = 0; for (let y = Math.floor(n * 0.25); y < n * 0.42; y += 2) for (let x = 0; x < n; x += 2) { const p = on(x, y), q = on(Math.round(f(x)), y); if (p || q) c++; if (p && q) s++; } return s / c; };
  for (let k = 1; k < FOL.BOUGHS; k++) assert.ok(alike((x) => x + k * w) < 0.75, `bough ${k}: ${alike((x) => x + k * w).toFixed(2)}`); for (let i = 0; i < FOL.BOUGHS; i++) assert.ok(alike((x) => 2 * (i + 0.5) * w - x) < 0.75, `mirrored at ${i}`);
  // fine: from light to dark and back within a few texels, a texel at the crown's rim being about a centimetre
  const texel = 2 * Math.PI * SPRUCE.R / n; assert.ok(texel < 0.014); const twig = 2 * TWIGS.NEEDLE * Math.sin(0.8) * (n / FOL.UNIT) * texel; assert.ok(twig > 0.03 && twig < 0.08, `a twig with its needles is ${(twig * 100).toFixed(1)} cm across: more, and they look like leaves`); let turns = 0, all = 0; for (let y = Math.floor(n * 0.2); y < n * 0.4; y += 3) for (let x = 1; x < n - 1; x++) if (on(x - 1, y) && on(x, y) && on(x + 1, y)) { all++; const a = px[(y * n + x - 1) * 4], b = px[(y * n + x) * 4], c = px[(y * n + x + 1) * 4]; if ((b - a) * (c - b) < -9) turns++; } assert.ok(turns / all > 0.12, `${(turns / all).toFixed(3)}`);
  // light and depth, from the trunk outward
  const band = (a, b) => { let s = 0, c = 0; for (let y = Math.floor(a * n); y < b * n; y++) for (let x = 0; x < n; x++) if (on(x, y)) { s += px[(y * n + x) * 4]; c++; } return [s / c, c / ((b - a) * n * n)]; }, B = [[0, 0.06], [0.12, 0.18], [0.25, 0.31], [0.37, 0.43]].map((q) => band(...q)); for (let i = 1; i < 4; i++) assert.ok(B[i][0] > B[i - 1][0] * 1.08 && B[i][1] <= B[i - 1][1] + 0.02, B.map((q) => q.map((v) => v.toFixed(2)).join(' ')).join(', ')); assert.ok(B[0][0] < 70 && B[2][0] > 95 && B[2][0] < 140, B.join(' ')); assert.ok(B[3][1] > 0.3 && B[3][1] < 0.7, 'open at its end');
  let top = 0; for (let x = 0; x < n; x++) if (on(x, n / 2 - 2)) top++; assert.ok(top < n * 0.004, `${top} dots cut off at the strip's edge`);
});

test('pine tufts: painted as brushes of separate needles, lit on top, with sky between them', () => {
  const px = foliageLevels(true)[0].data, n = FOL.SIZE, [x0, y0, x1, y1] = FOL.BURST.map((v) => v * n), at = (x, y) => (y * n + x) * 4;
  for (const c of [0]) {   // (the upper half is a whole crown: tests/pines.accuracy.test.js)
    const lo = y0 + c * (y1 - y0) / 2, hi = lo + (y1 - y0) / 2; let runs = 0, top = 0, tn = 0, low = 0, ln = 0, edge = 0;
    for (let y = lo; y < hi; y++) for (let x = x0; x < x1; x++) {
      const on = px[at(x, y) + 3] > 127; if (on && x > x0 && px[at(x - 1, y) + 3] <= 127) runs++;
      if (on && (x === x0 || x === x1 - 1 || y === lo || y === hi - 1)) edge++;
      if (on) { if (y > (lo + hi) / 2 + 12) { top += px[at(x, y)]; tn++; } else if (y < (lo + hi) / 2 - 12) { low += px[at(x, y)]; ln++; } }
    }
    assert.equal(edge, 0, 'a brush keeps clear of its neighbour'); assert.ok(runs / (hi - lo) > 3, `${(runs / (hi - lo)).toFixed(1)} separate needles a row`);
    assert.ok(top / tn > low / ln * 1.25, `top ${(top / tn).toFixed(0)}, underside ${(low / ln).toFixed(0)}`);
  }
});

test('texture: the needle strip wraps round a whorl without a seam', () => {
  const px = foliageLevels()[0].data, n = FOL.SIZE, h = n * (FOL.NEEDLE[3] - FOL.NEEDLE[1]);
  const diff = (a, b) => { let d = 0; for (let y = 0; y < h; y++) d += Math.abs(px[(y * n + a) * 4 + 3] - px[(y * n + b) * 4 + 3]); return d / h; };
  let mean = 0; for (let x = 0; x < n - 1; x++) mean += diff(x, x + 1) / (n - 1);
  assert.ok(diff(n - 1, 0) < mean * 3 + 1, `across the seam ${diff(n - 1, 0).toFixed(1)}, elsewhere ${mean.toFixed(1)}`);
});

test('every textured corner reads from one part of the texture, inside its edges', () => {
  for (const [name, g] of Object.entries({ ...G, fern: fernGeometry(), shrub: shrubGeometry() })) {
    const V = verts(g);
    for (let i = 0; i < V.length; i += 3) {
      const T = V.slice(i, i + 3);
      assert.ok(T.every((q) => q.k === T[0].k) && [-5, -1, 0, 1].includes(T[0].k), `${name}: one kind per triangle`);
      if (T[0].k !== 1) continue;
      // needles repeat round the whorl (u wraps); the others stay in their box
      assert.ok(Object.values(REGIONS).some((r) => T.every((q) => (r === FOL.NEEDLE || (q.u >= r[0] && q.u <= r[2])) && q.v >= r[1] && q.v <= r[3])), `${name}: triangle ${i / 3}`);
    }
    const N = g.attributes.normal;
    for (let i = 0; i < N.count; i++) assert.ok(Math.abs(Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) - 1) < 1e-3, `${name}: unit normals`);
  }
});

test('tree budgets: thousands are drawn, so near ones stay cheap and far ones tiny', () => {
  for (const [k, max] of Object.entries({ coniferHero: 240, broadHero: 250, conifer: 60, broad: 76, coniferLo: 30, broadLo: 30, coniferFar: 10, broadFar: 8 })) assert.ok(tris(G[k]) <= max, `${k}: ${tris(G[k])} triangles`);
});

test('the drawn crowns fit the outline that shadows, labels and hits use', () => {
  for (const k of ['coniferHero', 'conifer', 'coniferLo']) {
    let top = 0, low = Infinity, reach = 0;
    for (const q of verts(G[k])) if (q.k === 1) { top = Math.max(top, q.y); low = Math.min(low, q.y); const y = Math.max(SPRUCE.BASE, Math.min(SPRUCE.TOP - 1.5, q.y)); reach = Math.max(reach, Math.hypot(q.x, q.z) / spruceRadius(y)); }
    assert.ok(top > SPRUCE.TOP - 0.6 && top <= SPRUCE.TOP + 1e-6 && low > 1.2 && low < SPRUCE.BASE + 0.3, `${k}: crown ${low.toFixed(2)} to ${top.toFixed(2)} m`);
    assert.ok(reach > 0.9 && reach < 1.5, `${k}: ${reach.toFixed(2)} x the outline`);
  }
  for (const k of ['broadHero', 'broad']) {
    const L = verts(G[k]).filter((q) => q.k === 1), e = L.map((q) => Math.sqrt((q.x ** 2 + q.z ** 2) / LEAFY.R[0] ** 2 + ((q.y - LEAFY.C[1]) / LEAFY.R[1]) ** 2)).sort((a, b) => a - b);
    assert.ok(e[Math.floor(e.length * 0.9)] < 1.3 && e.at(-1) < 1.7 && e.at(-1) > 0.9, `${k}: 90% within ${e[Math.floor(e.length * 0.9)].toFixed(2)}, furthest ${e.at(-1).toFixed(2)}`);
  }
  // the shadow's discs are the same shapes
  for (const [y, r] of CROWN[0].disc.slice(0, -1)) { assert.ok(inCrown(r * 0.95, y, 0), `spruce disc at ${y}`); }
  for (const [y, r] of CROWN[1].disc) { assert.ok(inCrown(r * 0.95, y, 0), `leafy disc at ${y}`); assert.ok(!inCrown(LEAFY.R[0] + 1, y, 0)); }
  assert.ok(!inCrown(0.5, 1, 0) && !inCrown(0, SPRUCE.TOP + 0.1, 0));
  for (let y = SPRUCE.BASE; y < SPRUCE.TOP; y += 0.5) assert.ok(spruceRadius(y + 0.5) < spruceRadius(y), 'narrows all the way up');
});

test('the broadleaf forks like a tree: the trunk narrows to the top without a break, limbs start in it and end in leaves', () => {
  const { FORK: F, LOBES, C, R } = LEAFY, bark = verts(G.broadHero).filter((q) => q.k === LEAFY.BARK);
  assert.ok(F.R[1] < F.R[0] && F.R[1] > F.R[0] * 0.5, 'narrower at the fork');
  assert.equal(new Set(F.LIMBS.map((l) => l[0])).size, LOBES.length - 2, 'a limb for each lobe but the top one (the trunk) and one small one');
  const ys = F.LIMBS.map((l) => l[1]).sort((a, b) => a - b); for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] >= 0.25, 'they leave the trunk one above the other');
  for (const [i, y] of F.LIMBS) assert.ok(y < LOBES[i][1] - 0.5, `limb ${i} rises to its leaves`);
  // no bark sticks out of the crown's outline, and none ends in the open: every open end (few corners near its height)
  // is inside the leaves
  for (const q of bark) if (q.y > C[1]) assert.ok((q.x ** 2 + q.z ** 2) / R[0] ** 2 + ((q.y - C[1]) / R[1]) ** 2 < 1, `bark at ${q.x.toFixed(2)}, ${q.y.toFixed(2)}, ${q.z.toFixed(2)} is outside the leaves`);
  const top = Math.max(...bark.map((q) => q.y)); assert.ok(Math.abs(top - (LOBES[0][1] - 0.2)) < 1e-6, `the trunk reaches into the top lobe: ${top}`);
  // at every height the trunk is there, near the axis, and never wider than below
  let last = Infinity; for (const y of [0.55, F.Y, top]) { const ring = bark.filter((q) => Math.abs(q.y - y) < 1e-6); const cx = y === top ? LOBES[0][0] : 0, cz = y === top ? LOBES[0][2] : 0, r = Math.min(...ring.map((q) => Math.hypot(q.x - cx, q.z - cz))); assert.ok(ring.length && r < last, `ring at ${y}: ${r}`); last = r; }
});

test('bark: the furrows run on over every joint of a trunk, and a spruce is dark inside with lighter tips', () => {
  for (const [name, g, joints] of [['broadHero', G.broadHero, [0.55, LEAFY.FORK.Y]], ['coniferHero', G.coniferHero, [0.55]]]) for (const y of joints) {
    // the pieces below and above meet corner to corner: each corner must be at the same place in the pattern round the trunk
    const at = new Map(); for (const q of verts(g)) if (q.k < -0.5 && Math.abs(q.y - y) < 1e-6) { const k = `${q.x.toFixed(3)},${q.z.toFixed(3)}`; at.set(k, [...(at.get(k) || []), q.u]); }
    assert.ok(at.size >= 5, `${name} at ${y}: ${at.size} corners`);
    const seam = [...at.values()].filter((u) => Math.max(...u) - Math.min(...u) > 1e-3);
    assert.ok(seam.length <= 1, `${name} at ${y}: ${seam.length} corners break the pattern (one may: where it closes round the back)`);
  }
  const g = G.coniferHero.toNonIndexed(), c = g.attributes.color, light = (i) => 0.2126 * c.getX(i) + 0.7152 * c.getY(i) + 0.0722 * c.getZ(i), inn = [], out = [];
  verts(g).forEach((q, i) => { if (q.k === 1) (Math.hypot(q.x, q.z) < 0.1 ? inn : Math.hypot(q.x, q.z) > 0.8 ? out : []).push(light(i)); if (q.k === 1) assert.ok(c.getY(i) > c.getX(i) && c.getX(i) > c.getZ(i) * 0.8, 'green, neither yellow nor blue'); });
  const mean = (a) => a.reduce((t, v) => t + v, 0) / a.length, k = mean(out) / mean(inn);
  assert.ok(k > 3 && k < 8, `the tips are ${k.toFixed(1)} times as light as the inside`);
});

test('a broadleaf spray: leaves of a real size, in clumps with dark between them, on twigs', () => {
  const m = LEAFY.CARD / (FOL.LEAF[2] * FOL.UNIT), long = [0.75, 1.25].map((k) => SPRAY.L * k * m * 100), wide = SPRAY.W * 2 * m * 100;   // cm on a tree of size 1 (most are 1 to 2)
  assert.ok(long[0] > 3.5 && long[1] < 9 && wide > 2 && wide < 4, `${long.map((v) => v.toFixed(1))} x ${wide.toFixed(1)} cm`);
  // light and dark from clump to clump, not only leaf to leaf: means over blocks as big as a clump differ
  const n = FOL.SIZE, px = foliageLevels()[0].data, b = 32, means = []; let lo = 255, hi = 0;
  for (let by = 0; by < 8; by++) for (let bx = 0; bx < 8; bx++) { let s = 0, c = 0; for (let y = 0; y < b; y++) for (let x = 0; x < b; x++) { const k = ((n / 2 + by * b + y) * n + bx * b + x) * 4; if (px[k + 3] > 127) { s += px[k]; c++; lo = Math.min(lo, px[k]); hi = Math.max(hi, px[k]); } } if (c > b * b * 0.5) means.push(s / c); }
  const M = means.reduce((p, q) => p + q, 0) / means.length, sd = Math.sqrt(means.reduce((p, q) => p + (q - M) ** 2, 0) / means.length);
  assert.ok(means.length > 12 && sd / M > 0.06, `clumps ${(sd / M).toFixed(3)}`); assert.ok(lo < 60 && hi > 160, `${lo}-${hi}`); assert.ok(M > 85 && M < 130, `as light as before: ${M.toFixed(0)}`);
});

test('leaf sprays: unit directions, spread round the lobe', () => {
  const D = sphereDirs(11);
  for (const d of D) assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-9);
  for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) assert.ok(D.some((d) => d[0] * sx + d[2] * sz > 0.4), `one faces ${sx},${sz}`);
});

test('keeping the rider in sight: branches in the way dissolve, the forest beside and behind does not', () => {
  setSee({ x: 100, y: 50, z: 20 }, { x: 100, y: 49, z: 14 });   // 6 m ahead of the camera, 1 m lower
  assert.deepEqual([...SEE], [0, -1, -6, 1]);
  const gone = 1 - WINDOW.KEEP;
  assert.ok(Math.abs(seeHole([0, -0.5, -3]) - gone) < 1e-6, 'half way to the rider: dissolved');
  assert.equal(seeHole([2, -0.5, -3]), 0, '2 m to the side: solid');
  assert.equal(seeHole([0, -1.2, -7.5]), 0, 'behind the rider: solid');
  assert.equal(seeHole([0, -5, -30]), 0, 'the forest ahead: solid');
  assert.ok(Math.abs(seeHole([0.3, 0.2, 0.4]) - gone) < 1e-6, 'against the lens, any side: dissolved');
  assert.equal(seeHole([0, 0, 3]), 0);
  // no popping: moving a branch through the edge changes it a little at a time
  let last = seeHole([0, -0.5, -3]);
  for (let x = 0; x <= 2.5; x += 0.02) { const v = seeHole([x, -0.5, -3]); assert.ok(Math.abs(v - last) < 0.06 && v <= last + 1e-9, `at ${x}`); last = v; }
  // a camera on the rider (helmet cam) still works, and off is off
  setSee({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
  assert.ok(Number.isFinite(seeHole([1, 1, 1])) && seeHole([5, 0, 0]) === 0);
  setSee({ x: 0, y: 0, z: 0 }, null); assert.equal(seeHole([0, 0, -0.5]), 0);
  // the shader uses the same numbers
  for (const v of [WINDOW.IN, WINDOW.OUT, ...WINDOW.END, ...WINDOW.LENS, 1 - WINDOW.KEEP]) assert.ok(SEE_GLSL.includes(v.toFixed(2)), `${v}`);
});

test('flat sprays, pine tufts and painted crowns seen edge-on thin away; boughs, fronds and bark never do', () => {
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <normal_fragment_begin>' };
  wearFoliage(sh);
  const m = sh.fragmentShader.match(/if \(leafy > 0\.5 && \(vFol\.x < ([\d.]+) \|\| vFol\.x > ([\d.]+)\) && vFol\.y > ([\d.]+)\) \{[^}]*diffuseColor\.a \*= smoothstep\(([\d.]+), ([\d.]+), turnV\)/);
  assert.ok(m); const [u, w, v, a, b] = m.slice(1).map(Number); assert.deepEqual([a, b], LOOK.EDGE_ON);
  const hit = (q) => q.k === 1 && (q.u < u || q.u > w) && q.v > v;
  assert.ok(verts(G.broadHero).filter((q) => q.k === 1).every(hit) && !verts(G.coniferHero).some((q) => hit(q) && q.v < 0.7) && verts(G.conifer).filter((q) => q.k === 1).every(hit) && !verts(fernGeometry()).some(hit) && verts(treeGeometries(true).coniferHero).filter((q) => q.k === 1).every(hit));
  // a solid leaf (alpha 1) is cut within ~16 degrees of edge-on, where a round spray is a strand hanging in the sky; a crown keeps its fullness
  const cut = Math.asin(a + (b - a) * 0.5) * 57.3; assert.ok(cut > 12 && cut < 18, `cut at ${cut.toFixed(1)} degrees`);
  assert.ok(FOL.CUT > 0 && sh.fragmentShader.indexOf('turnV') < sh.fragmentShader.indexOf('seeDots(gl_FragCoord.xy)) diffuseColor.a'));
});

test('a shrub and a sprig are full from every side and stand on the ground: no umbrellas over bare earth', () => {
  // how much of the plant's middle, from the ground up to most of its height, some leaf spray covers, seen from the saddle
  // (18 degrees down) from side `a`. A spray is round within its card, and one seen nearly edge-on is not drawn.
  const full = (g, a, high, wide) => {
    const f = g.index ? g.toNonIndexed() : g, P = f.attributes.position, d = 0.314, C = Math.cos(a), S = Math.sin(a), eye = [C * Math.cos(d), Math.sin(d), S * Math.cos(d)], right = [S, 0, -C], up = [-C * Math.sin(d), Math.cos(d), -S * Math.sin(d)];
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], v = (i) => [P.getX(i), P.getY(i), P.getZ(i)], cards = [];
    for (let i = 0; i < P.count; i += 6) { const p = v(i), q = v(i + 1), r = v(i + 2), c = p.map((x, k) => (x + r[k]) / 2), n = new THREE.Vector3(...q.map((x, k) => x - p[k])).cross(new THREE.Vector3(...r.map((x, k) => x - q[k]))).normalize().toArray(); cards.push({ c, n, r: Math.hypot(...q.map((x, k) => x - p[k])) * 0.45, t: Math.abs(dot(n, eye)) }); }
    let on = 0, all = 0; for (let y = 0.02; y < high; y += high / 14) for (let x = -wide; x <= wide + 1e-9; x += wide / 3) {
      const o = [right[0] * x, y, right[2] * x]; all++; if (cards.some(({ c, n, r, t }) => { if (t < 0.25) return false; const k = dot(c.map((q, j) => q - o[j]), n) / dot(eye, n), h = o.map((q, j) => q + eye[j] * k); return Math.hypot(h[0] - c[0], h[1] - c[1], h[2] - c[2]) < r; })) on++;
    }
    return on / all;
  };
  for (const [name, g, high, wide] of [['shrub', shrubGeometry(), 0.6, 0.25], ['sprig', sprigGeometry(), 0.22, 0.1]]) {
    const L = Array.from({ length: 24 }, (_, i) => full(g, i * Math.PI / 12, high, wide)); assert.ok(Math.min(...L) > 0.85, `${name}: ${L.map((v) => v.toFixed(2))}`);
  }
});

test('leaves are leaf green, not lime: a third to two thirds as much blue as green, less red than green, in crowns and shrubs alike', () => {
  for (const [name, g] of Object.entries({ broadleaf: leafyTree(24), shrub: shrubGeometry(), sprig: sprigGeometry() })) {
    const C = g.attributes.color, F = g.attributes.aFol, s = [0, 0, 0]; for (let i = 0; i < C.count; i++) if (F.getZ(i) > 0.5) { s[0] += C.getX(i); s[1] += C.getY(i); s[2] += C.getZ(i); }
    assert.ok(s[2] / s[1] > 0.33 && s[2] / s[1] < 0.67, `${name}: blue ${(s[2] / s[1]).toFixed(2)} of green`); assert.ok(s[0] < s[1] * 0.85, `${name}: red ${(s[0] / s[1]).toFixed(2)}`);
  }
});

test('leaves in the way fold back to their trunk, whole and without dots; a spruce\'s boughs sooner, bark not at all', async () => {
  const { folded, foldReach2, FOLD, FOLD_GLSL } = await import('../src/foliage.js'), { treeMaterial } = await import('../src/world.js');
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  treeMaterial().onBeforeCompile(sh); const m = sh.vertexShader.match(/if \(aFol\.z > -0\.5 && dot\(footV, footV\) < foldReach2\(\)\) \{\s*float back = folded\(.*aFol\.z < 0\.5 \|\| aFol\.y < ([\d.]+)\);[^]*transformed\.xz \*= 1\.0 - back \* \(aFol\.z < 0\.5 \? ([\d.]+) : 1\.0\);/); assert.ok(m);
  const y = +m[1], leaf = (g) => verts(g).filter((q) => q.k === 1); assert.equal(+m[2], FOLD.HEART); assert.ok(leaf(G.coniferHero).every((q) => q.v < y || q.y > 6), 'boughs up to well over your head'); assert.ok(!leaf(G.broadHero).some((q) => q.v < y) && !leaf(treeGeometries(true).coniferHero).some((q) => q.v < y));
  // a spruce's heart, bared, is its trunk going on up: bark from where the bark ends, no thicker, and it says so after the plain wood has been read
  const heart = verts(G.coniferHero).filter((q) => q.k === 0 && q.v > 0), foot = Math.min(...heart.map((q) => q.y)), rad = (q) => Math.hypot(q.x, q.z), bark = verts(G.coniferHero).filter((q) => q.k === -1), end = Math.max(...bark.map((q) => q.y));
  assert.ok(heart.length && foot < end, `the heart starts ${foot}, the bark ends ${end}`); assert.ok(Math.max(...heart.map(rad)) * (1 - FOLD.HEART) < SPRUCE.TRUNK, 'no thicker than the trunk'); assert.ok(heart.every((q) => Math.abs(q.v - q.y) < 1e-6), 'the pattern runs on');
  const V = sh.vertexShader; assert.ok(V.indexOf('heartBark = back') > 0 && V.indexOf('vFol.z = -heartBark') > V.indexOf('heartBark = back'), 'set once vFol is'); assert.ok(FOLD.BARK.every((v) => v > 3 && v < 6));
  assert.match(sh.fragmentShader, /leafy < 0\.5 && .*seeDots/, 'only wood goes in dots'); for (const v of [...LOOK.LENS, FOLD.FAT, 1 - WINDOW.KEEP, 2 * FOLD.CROWN ** 2]) assert.ok(FOLD_GLSL.includes(v.toFixed(2)), `${v}`);
  setSee({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: -5 });
  assert.ok(Math.abs(folded([0, -0.5, -2.5], false) - 1) < 1e-6, 'in the way: all the way'); assert.equal(folded([0, -1, -8], false), 0, 'behind the rider: not'); assert.equal(folded([2.5, 0.5, -4], false), 0, 'beside them: not');
  assert.equal(folded([0, 4, 0], false), 0); assert.ok(folded([0, 3.4, 0], true) === 1 && folded([0, 5, 0], true) > 0.4 && folded([0, 6.9, 0], true) === 0, 'a spruce: from 7 m, and nothing of it nearer than 3.4: there one bough was streaks over half the sky');
  // no jump as you ride by: a hand's breadth changes little
  for (const needles of [false, true]) { let was = folded([0, 0.5, -2.5], needles); for (let x = 0; x < 7; x += 0.02) { const v = folded([x, 0.5, -2.5], needles); assert.ok(v <= was + 1e-9 && was - v < 0.06); was = v; } assert.equal(was, 0); }
  // the short cut by the tree's foot never leaves out a leaf that should fold
  for (const R of [0.5, 2, 4.5, 12, 45]) { setSee({ x: 0, y: 0, z: 0 }, { x: 0, y: -0.2 * R, z: -R }); const far = Math.sqrt(foldReach2()); for (let a = 0; a < 6.28; a += 0.05) for (const up of [-1, 0, 1, 3]) for (const [needles, r] of [[false, LEAFY.R[0] + LEAFY.CARD], [true, SPRUCE.R * 1.1]]) { const d = far - r * 1.36 + 0.01; assert.equal(folded([Math.cos(a) * d, up, Math.sin(a) * d], needles), 0, `rider ${R} m off`); } }
  setSee({ x: 0, y: 0, z: 0 }, null); assert.equal(folded([0, 0, -1], true), 0);
});

test('under a spruce you look up at its trunk going on, not into a black box', () => {
  const V = verts(G.coniferHero).filter((q) => q.k === 0), foot = Math.min(...V.map((q) => q.y)), low = V.filter((q) => q.y < foot + 0.01); assert.ok(low.length && low.every((q) => q.c[0] > q.c[2] && q.c[0] > 0.04), 'its foot is bark brown');
  const r = Math.max(...low.map((q) => Math.hypot(q.x, q.z))); assert.ok(r * (1 - 0.66) > 0.1 && r * (1 - 0.66) < SPRUCE.TRUNK, `folded it is as thick as the trunk: ${(r * 0.34).toFixed(2)} m`);
});

test('a broadleaf a little way off forks as well: no bare pole under its crown, every limb ends in its leaves', () => {
  const bark = verts(G.broad).filter((q) => q.k === LEAFY.BARK), F = LEAFY.FORK, tips = [...new Set(bark.filter((q) => q.y > F.Y + 1).map((q) => [q.x, q.y, q.z].map((v) => v.toFixed(3)).join()))].map((t) => t.split(',').map(Number));
  assert.equal(tips.length, LEAFY.FEW.length); LEAFY.FEW.forEach(([x, y, z, r]) => assert.ok(tips.some((t) => Math.hypot(t[0] - x, t[1] - y, t[2] - z) < r * 0.5), `a limb into the leaves at ${x}, ${y}, ${z}`));
  // each limb starts inside the trunk
  for (const q of bark) if (q.y > 0.6 && q.y < F.Y + 0.2) assert.ok(Math.hypot(q.x, q.z) < F.R[0] + 1e-6);
});

test('limbs curve and fork: no kink sharper than a bend in a branch, thinner all the way, each out of the trunk it leaves, every end in the leaves', async () => {
  const { KINDS, Leaves, leafyTree: tree } = await import('../src/foliage.js'), was = Leaves.prototype.limb, all = [];
  Leaves.prototype.limb = function (n, way, r, c, steps, bark) { const at = this.pos.length; was.call(this, n, way, r, c, steps, bark); all.push({ n, way, r, c, steps, pos: this.pos.slice(at), nor: this.nor.slice(at) }); };
  try {
    for (const [kind, K] of Object.entries(KINDS)) {
      all.length = 0; tree(11, { trunkSides: 5, kind }); const F = K.FORK, [tx, ty, tz] = K.LOBES[0]; assert.equal(all.length, F.LIMBS.length * 2, `${kind}: a bough on every limb`);
      all.forEach((l, q) => {
        const P = Array.from({ length: l.steps + 1 }, (_, i) => l.way(i / l.steps)), d = P.slice(1).map((p, i) => p.map((v, k) => v - P[i][k])).map((v) => v.map((o) => o / Math.hypot(...v))), who = `${kind} ${q}`;
        for (let i = 1; i < d.length; i++) assert.ok(d[i].reduce((s, v, k) => s + v * d[i - 1][k], 0) > Math.cos(0.75), `${who}: bends ${Math.acos(d[i].reduce((s, v, k) => s + v * d[i - 1][k], 0)).toFixed(2)}`);
        for (let i = 1; i <= l.steps; i++) assert.ok(l.r(i / l.steps) < l.r((i - 1) / l.steps) && l.r(i / l.steps) > 0.005, `${who}: thinner`);
        // its rings: as thick as it says, and every surface looks away from its middle
        for (let i = 0; i < l.pos.length; i += 3) { const p = [l.pos[i], l.pos[i + 1], l.pos[i + 2]], k = P.map((o) => Math.hypot(o[0] - p[0], o[1] - p[1], o[2] - p[2])), m = k.findIndex((v, j) => Math.abs(v - l.r(j / l.steps)) < 1e-9); assert.ok(m >= 0, `${who}: off its way`); assert.ok(p.reduce((s, v, j) => s + (v - P[m][j]) * l.nor[i + j], 0) > l.r(m / l.steps) * 0.999); }
        const e = P.at(-1), lobes = K.LOBES.some(([x, y, z, r]) => Math.hypot(e[0] - x, e[1] - y, e[2] - z) < r * 1.05); assert.ok(lobes, `${who} ends in the open at ${e.map((v) => v.toFixed(2))}`);
        if (q % 2) { const m = all[q - 1], f = Math.min(...Array.from({ length: 101 }, (_, i) => { const o = m.way(i / 100); return Math.hypot(o[0] - P[0][0], o[1] - P[0][1], o[2] - P[0][2]); })); assert.ok(f < 0.02 && l.r(0) < m.r(0) * 0.8, `${who}: out of its limb`); return; }
        // the ring it starts with is inside the trunk
        const y = P[0][1], u = Math.max(0, (y - F.Y) / (ty - 0.2 - F.Y)), R = u ? F.R[1] + (0.03 - F.R[1]) * u : F.R[1]; assert.ok(Math.hypot(P[0][0] - tx * u, P[0][2] - tz * u) + l.r(0) < R * 1.02, `${who}: starts outside its trunk, ${l.r(0).toFixed(3)} in ${R.toFixed(3)}`);
      });
    }
  } finally { Leaves.prototype.limb = was; }
});

test('bark: one look at its painted sheet, asked for outside any branch, and a stand-in as light as the sheet until it is painted', () => {
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <normal_fragment_begin>' }; wearFoliage(sh); const F = sh.fragmentShader;
  assert.equal(F.split('texture(barkMap').length, 2); assert.equal(sh.uniforms.barkMap, BARK_U); assert.ok(!/sin\([^)]*\) \* 43758/.test(F));
  // the light leans by the sheet's slopes only where it is bark, and only after the plain normal
  assert.ok(F.indexOf('#include <normal_fragment_begin>') < F.indexOf('barkLean.x * cross(')); assert.ok(BARK.DEEP > 0 && BARK.DEEP <= 1, 'no deeper than it is');
  // no two trunks alike: each turned its own way by where it stands, the height for its moss left alone
  assert.ok(sh.vertexShader.includes('fract(instanceMatrix[3].xz') && F.includes('smoothstep(0.2, 1.6, vFall.y)'));
  const { data, width, height, depth } = BARK_U.value.image; assert.deepEqual([width, height, depth], [1, 1, BARKS.N]); for (let k = 0; k < BARKS.N; k++) assert.deepEqual([data[k * 4], data[k * 4 + 1], data[k * 4 + 2], data[k * 4 + 3]], [128, Math.round(BARKS.MEAN[k] * 255), 128, 128]);
});

test('a trunk wears whole sheets of its bark, so there is no seam up its back, each no more than half as wide again as it is', () => {
  for (let r = 0.03; r < 0.9; r += 0.007) { const n = wrapOf(r) / BARKS.M[0]; assert.ok(Math.abs(n - Math.round(n)) < 1e-9 && n >= 1); if (r > 0.09) { const k = wrapOf(r) / (2 * Math.PI * r); assert.ok(k > 0.66 && k < 1.5, `${r}: ${k}`); } }
});

test('limbs go dark into the crown: from a little way off a wood is not a row of pale forks, and its leaves end raggedly', async () => {
  const { KINDS, leafyTree: tree } = await import('../src/foliage.js'), lum = (q) => 0.2126 * q.c[0] + 0.7152 * q.c[1] + 0.0722 * q.c[2];
  const all = (g) => { const p = g.attributes.position, c = g.attributes.color, f = g.attributes.aFol; return Array.from({ length: p.count }, (_, i) => ({ y: p.getY(i), c: [c.getX(i), c.getY(i), c.getZ(i)], bark: f.getZ(i) < -0.5 })); };
  for (const [kind, K] of Object.entries(KINDS)) for (const [name, g] of [['near', tree(11, { trunkSides: 5, kind })], ['a little way off', tree(9, { lobes: 3, size: 1.25, trunkSides: 3, limbs: false, kind })]]) {
    const V = all(g), bark = V.filter((q) => q.bark), mean = (l) => l.reduce((s, q) => s + lum(q), 0) / l.length, foot = mean(bark.filter((q) => q.y < 0.6)), end = mean(bark.filter((q) => q.y > K.C[1] - 0.4)), fork = mean(bark.filter((q) => Math.abs(q.y - K.FORK.Y) < 0.02));
    assert.ok(end < foot * 0.6 && fork < foot * 1.25, `${kind}, ${name}: ${foot.toFixed(3)} at the foot, ${fork.toFixed(3)} where it forks, ${end.toFixed(3)} at the ends`);
    assert.ok(K.FORK.R[0] / (K.C[1] + K.R[1]) < 0.021, `${kind}: not a post`);
  }
  // the lowest leaves of the three lobes: not level with each other
  const g = tree(9, { lobes: 3, size: 1.25, trunkSides: 3, limbs: false }), low = LEAFY.FEW.map(([x, , z]) => { const p = g.attributes.position, f = g.attributes.aFol; let m = Infinity; for (let i = 0; i < p.count; i++) if (f.getZ(i) > 0.5 && Math.hypot(p.getX(i) - x, p.getZ(i) - z) < 0.7) m = Math.min(m, p.getY(i)); return m; });
  assert.ok(Math.max(...low) - Math.min(...low) > 0.15 && Math.min(...low) < 4 && Math.min(...low) > 2, low.map((v) => v.toFixed(2)).join());
});

test('bare twigs in winter: at every distance one connected net of thin branches, never dots, and no thicker than they must be', () => {
  const L = foliageLevels(); for (let l = 0; l < 6; l++) {
    const n = L[l].width, h = n / 2, on = new Uint8Array(h * h); let cover = 0; for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) if (L[l].data[((y + h) * n + x) * 4 + 2] >= FOL.CUT * 255) { on[y * h + x] = 1; cover++; }
    // the pieces it falls into (a step to any of the eight dots round one)
    const seen = new Uint8Array(h * h), size = []; for (let s = 0; s < on.length; s++) { if (!on[s] || seen[s]) continue; const q = [s]; seen[s] = 1; for (let k = 0; k < q.length; k++) { const x = q[k] % h, y = (q[k] - x) / h; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const X = x + a, Y = y + b, i = Y * h + X; if (X >= 0 && Y >= 0 && X < h && Y < h && on[i] && !seen[i]) { seen[i] = 1; q.push(i); } } } size.push(q.length); }
    size.sort((a, b) => b - a); const big = size.slice(0, BARE.ARMS).reduce((a, b) => a + b, 0) / cover; assert.ok(big > 0.97, `level ${l}: ${(big * 100).toFixed(0)}% of it hangs together, in ${size.length} pieces`);
    assert.ok(cover / (h * h) > 0.1 && cover / (h * h) < 0.45, `level ${l}: ${(cover / (h * h)).toFixed(2)} covered`);
    // nothing in the corners: the card's own edge must not show
    for (const [x, y] of [[0, 0], [h - 1, 0], [0, h - 1], [h - 1, h - 1]]) assert.equal(on[y * h + x], 0);
  }
  // the leaves on it are as they were: the twigs have only the blue
  const px = L[0].data, n = FOL.SIZE; let bare = 0, leaf = 0; for (let y = n / 2; y < n; y += 3) for (let x = 0; x < n / 2; x += 3) { const k = (y * n + x) * 4; if (px[k + 2] > 127) bare++; if (px[k + 3] > 127) leaf++; } assert.ok(leaf > bare * 1.6);
  const s = readFileSync(new URL('../src/foliage.js', import.meta.url), 'utf8'); assert.ok(s.includes('diffuseColor.a = mix(fol.a, fol.b, -vSnow);')); assert.ok(/vFol\.y > \$\{FOL\.NEEDLE\[3\][^?]*\? fol\.r : fol\.b\) - 0\.5\)/.test(s), 'and so their blue turns no leaf');
});
