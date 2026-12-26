// Rocks and roots on trails (src/detail.js): how technical a trail is from its OSM tags, where items go,
// how tall they are to the bike, and the index physics reads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trailTech, planTrail, planDetail, itemHeight, DetailIndex, rootBend, rootThick, rootOut, rootsToStones, rootCover, ROOTED, ROOTS, ROOT_DIVE, LATER } from '../src/detail.js';
import { TestTerrain } from '../src/terrain.js';

const line = (tags = {}, extra = {}) => ({ id: 'way/' + JSON.stringify(tags).length + (extra.name || ''), kind: 'mtb', width: 1.3, diff: -1, name: '', tags, pts: [{ x: 0, z: 0 }, { x: 400, z: 0 }, { x: 800, z: 300 }], len: 900, ...extra });
const per100 = (t) => planTrail(t).length / (t.len / 100);

test('trailTech reads mtb:scale first, then difficulty, then the kind; surface and flow lines adjust it', () => {
  assert.equal(trailTech(line({ 'mtb:scale': '0' })), 0.05);
  assert.equal(trailTech(line({ 'mtb:scale': '2' })), 0.5);
  assert.equal(trailTech(line({ 'mtb:scale:dh': '4', 'mtb:scale': '1' })), 0.9, 'the DH scale wins');
  assert.equal(trailTech(line({}, { diff: 3 })), 0.7);
  assert.equal(trailTech(line({}, { kind: 'path' })), 0.3);
  assert.equal(trailTech(line({ 'mtb:scale': '2', surface: 'rock' })), 0.8);
  assert.equal(trailTech(line({ 'mtb:scale': '2', surface: 'roots' })), 0.7);
  assert.ok(Math.abs(trailTech(line({ 'mtb:scale': '2', surface: 'gravel' })) - 0.175) < 1e-9);
  assert.equal(trailTech(line({ 'mtb:scale': '2' }, { name: 'Lower Flow' })), 0.25, 'flow lines are groomed');
  assert.equal(trailTech(line({ 'mtb:scale': '5' }, { kind: 'track' })), 0.2, 'fire roads stay smooth');
  assert.equal(trailTech(line({ 'mtb:scale': '6', surface: 'rock' })), 1);
});

test('smooth trails stay smooth; harder trails carry more rock and root, at believable rates', () => {
  assert.equal(planTrail(line({ 'mtb:scale': '0', surface: 'gravel' })).length, 0, 'a gravel green trail: nothing');
  const easy = per100(line({ 'mtb:scale': '1' })), mid = per100(line({ 'mtb:scale': '2' })), hard = per100(line({ 'mtb:scale': '4' }));
  assert.ok(easy < mid && mid < hard, `per 100 m: ${easy}, ${mid}, ${hard}`);
  assert.ok(hard > 25 && hard < 120, `an expert trail: ${hard} items per 100 m`);
  assert.ok(easy < 15, `an easy trail: ${easy} items per 100 m`);
  // the same trail always gets the same rocks
  assert.deepEqual(planTrail(line({ 'mtb:scale': '3' })), planTrail(line({ 'mtb:scale': '3' })));
});

test('items sit on the tread; roots cross it at an angle; rocks are sized for a bike to ride over', () => {
  const t = line({ 'mtb:scale': '4' }), items = planTrail(t);
  const half = t.width / 2;
  for (const it of items) {
    // distance from the centre line (first leg runs along x, second along (400, 300))
    const d = it.x <= 400 ? Math.abs(it.z) : Math.abs(-0.6 * (it.x - 400) + 0.8 * it.z);
    if (it.kind === 'rock') {
      assert.ok(d <= half + 0.15 + 1e-6, `rock ${d} m off the centre line`);
      assert.ok(it.r >= 0.09 && it.r <= 0.5 && it.h > 0 && it.h <= it.r * 0.65, `rock r ${it.r} h ${it.h}`);
    } else if (it.arm) {
      assert.ok(it.len <= 1.2 && it.th < 0.1 && d <= half + 2, 'an arm: short, thin, beside its root');
    } else {
      assert.ok(d <= half * (it.len > t.width + 0.8 ? 0.3 : 0.9) + 1e-6, `root centre ${d} m off`);
      const dir = it.x <= 400 ? [1, 0] : [0.8, 0.6];
      const along = Math.abs(it.dx * dir[0] + it.dz * dir[1]);
      assert.ok(along <= Math.sin(0.6) + 1e-6, `root within 35° of square to the trail: ${along}`);
      assert.ok(it.len >= (t.width + 0.8) / 2 && it.len <= t.width + 2 && it.th >= ROOTS.TH[0] && it.th <= 0.15);
    }
  }
  assert.ok(items.some((i) => i.kind === 'rock') && items.some((i) => i.kind === 'root'));
  // surface=roots: mostly roots; surface=rock: mostly rocks
  const kinds = (tags) => { const a = planTrail(line(tags)); return a.filter((i) => i.kind === 'root').length / a.length; };
  assert.ok(kinds({ 'mtb:scale': '3', surface: 'roots' }) > 0.6);
  assert.ok(kinds({ 'mtb:scale': '3', surface: 'rock' }) < 0.3);
});

test('nothing on jumps or berms', () => {
  const avoid = (x) => x > 100 && x < 200;
  for (const it of planTrail(line({ 'mtb:scale': '4' }), avoid)) assert.ok(!avoid(it.x));
});

test('itemHeight: a rock is h tall at its centre and nothing at its edge; a root th tall on its axis', () => {
  const rock = { kind: 'rock', x: 5, z: 5, r: 0.3, h: 0.15 };
  assert.equal(itemHeight(rock, 5, 5), 0.15);
  assert.ok(itemHeight(rock, 5.3, 5) < 1e-12);
  assert.ok(itemHeight(rock, 5.15, 5) > 0.04 && itemHeight(rock, 5.15, 5) < 0.15);
  const root = { kind: 'root', x: 0, z: 0, dx: 0, dz: 1, len: 2.4, th: 0.08, bow: 0, wave: 0 };
  const clear = (t) => 0.08 * rootOut(root, t); assert.ok(Math.abs(itemHeight(root, 0, 0) - clear(0)) < 1e-12);
  assert.equal(itemHeight(root, 0.08 * 1.3, 0), 0, 'nothing past its width');
  assert.equal(itemHeight(root, 0, 1.25), 0, 'nothing past its end');
  assert.ok(Math.abs(itemHeight(root, 0, 1.0) - Math.min(0.08 * 0.5, clear(1 / 2.4))) < 1e-9, 'tapers into the soil over its last 0.4 m');
});

test('DetailIndex: height is the tallest item there; near() finds exactly the items within R', () => {
  const items = planDetail([line({ 'mtb:scale': '4' }), line({ 'mtb:scale': '3' }, { name: 'b', pts: [{ x: 50, z: -100 }, { x: 60, z: 200 }], len: 300 })], () => false);
  const idx = new DetailIndex(items);
  for (let x = 40; x < 80; x += 0.07) for (let z = -2; z < 2; z += 0.09) {
    let h = 0; for (const it of items) h = Math.max(h, itemHeight(it, x, z));
    assert.equal(idx.height(x, z), h);
  }
  const near = idx.near(120, 0, 20), want = items.filter((it) => Math.hypot(it.x - 120, it.z) < 20);
  assert.equal(near.length, want.length); assert.ok(want.length > 3);
});

test('the bike rides over them: Terrain.height = tread + rock', () => {
  const T = new TestTerrain(() => 100);
  const rock = { kind: 'rock', x: 0, z: 0, r: 0.3, h: 0.12 };
  T.detail = new DetailIndex([rock]);
  assert.ok(Math.abs(T.height(0, 0) - 100.12) < 1e-12);
  assert.equal(T.base(0, 0), 100, 'base() is the ground without rocks (what the ribbon and rocks are drawn on)');
});

test('DetailIndex.drop: dropped rocks and roots no longer raise the ground; the rest stay, cells tidy', async () => {
  const { DetailIndex } = await import('../src/detail.js');
  const a = { kind: 'rock', x: 0, z: 0, r: 0.4, h: 0.2 }, b = { kind: 'rock', x: 3, z: 0, r: 0.4, h: 0.2 }, c = { kind: 'root', x: 10, z: 0, dx: 1, dz: 0, len: 2, th: 0.06 };
  const D = new DetailIndex([a, b, c]);
  assert.ok(D.height(0, 0) > 0.19 && D.height(10, 0) > 0.03);
  D.drop([a, c]);
  assert.equal(D.height(0, 0), 0); assert.equal(D.height(10, 0), 0);
  assert.ok(Math.abs(D.height(3, 0) - 0.2) < 1e-9, 'others untouched');
  assert.deepEqual(D.items, [b]); assert.deepEqual(D.near(0, 0, 20), [b]);
  for (const arr of D.map.values()) assert.ok(arr.length > 0, 'no empty cells left behind');
});

test('a root bends, thins from the tree outward and dives in at its ends; the bump follows the bend', () => {
  const it = { kind: 'root', x: 0, z: 0, dx: 1, dz: 0, len: 3, th: 0.08, bow: 0.25, wave: 0.12, thin: 0.5 };
  for (let t = -0.35; t <= 0.35; t += 0.05) {
    const x = t * it.len, z = rootBend(it, t), h = itemHeight(it, x, z);
    assert.ok(Math.abs(h - it.th * rootThick(it, t) * rootOut(it, t)) < 1e-9, `on the bent line at ${t.toFixed(2)}: ${h}`);
    let top = 0, at = 0; for (let q = -0.5; q <= 0.5; q += 0.002) { const v = itemHeight(it, x, q); if (v > top) { top = v; at = q; } } assert.ok(!h || Math.abs(at - z) < 0.004, 'its crest is where it is drawn');
  }
  assert.ok(rootThick(it, -0.5) > 1.2 && rootThick(it, 0.5) < 0.8); assert.equal(itemHeight(it, 1.51, rootBend(it, 0.5)), 0);
  const D = new DetailIndex([it]); for (let x = -1.5; x <= 1.5; x += 0.03) for (let z = -0.5; z <= 0.5; z += 0.03) assert.equal(D.height(x, z), itemHeight(it, x, z), 'the index reaches the whole bend');
});

test('roots come in clusters, not like the ties of a railway, and split', () => {
  const items = planTrail(line({ 'mtb:scale': '4', surface: 'roots' })), main = items.filter((i) => i.kind === 'root' && !i.arm), arms = items.filter((i) => i.arm);
  const s = main.map((i) => (i.x <= 400 ? i.x : 400 + 0.8 * (i.x - 400) + 0.6 * i.z)).sort((a, b) => a - b), gaps = s.slice(1).map((v, k) => v - s[k]).filter((g) => g < 6);
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length, dev = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
  assert.ok(dev / mean > 0.45, `spacing varies by ${(100 * dev / mean).toFixed(0)}% of ${mean.toFixed(2)} m`);
  assert.ok(arms.length > main.length * 0.5 && arms.length < main.length * 1.6); assert.ok(main.some((i) => i.dz > 0) && main.some((i) => i.dz < 0), 'trees on both sides');
  // every arm starts on a root
  for (const a of arms) { const x = a.x - a.dx * a.len * 0.42, z = a.z - a.dz * a.len * 0.42; assert.ok(main.some((m) => { const al = (x - m.x) * m.dx + (z - m.z) * m.dz, u = -(x - m.x) * m.dz + (z - m.z) * m.dx; return Math.abs(al / m.len) < 0.5 && Math.abs(u - rootBend(m, al / m.len)) < 0.01; }), 'an arm on its own'); }
});

test('roots are worn into the trail: mostly thin, half of them partway over, each under the dirt here and there', () => {
  const t = line({ 'mtb:scale': '4', surface: 'roots' }), main = planTrail(t).filter((i) => i.kind === 'root' && !i.arm), share = (f) => main.filter(f).length / main.length;
  assert.ok(main.length > 60); const ths = main.map((i) => i.th).sort((a, b) => a - b), mid = ths[main.length >> 1];
  assert.ok(mid > 0.035 && mid < 0.065, `half are under ${(mid * 100).toFixed(1)} cm`); assert.ok(share((i) => i.th > 0.08) > 0.05 && share((i) => i.th > 0.08) < 0.35, 'and a few are thick');
  const short = share((i) => i.len < t.width + 0.8); assert.ok(Math.abs(short - ROOTS.SHORT) < 0.12, `${(short * 100).toFixed(0)}% stop partway`);
  // a short one starts from the tree's side: its thick end is off the tread, its thin end on it
  for (const i of main.filter((i) => i.x < 395 && i.len < t.width + 0.8)) { const thick = i.z - i.dz * i.len / 2, thin = i.z + i.dz * i.len / 2; assert.ok(Math.abs(thick) > Math.abs(thin), `${thick.toFixed(2)} .. ${thin.toFixed(2)}`); }
  let buried = 0, clear = 0, n = 0; for (const i of main) for (let q = -0.45; q <= 0.45; q += 0.01) { const o = rootOut(i, q); assert.ok(o >= 0 && o <= 1); n++; if (o < 0.05) buried++; if (o > 0.95) clear++; }
  assert.ok(buried / n > 0.08 && buried / n < 0.35 && clear / n > 0.25, `buried ${(100 * buried / n).toFixed(0)}%, clear ${(100 * clear / n).toFixed(0)}%`);
  // no step anywhere along it: a wheel rolling along a root never meets an edge steeper than its end
  for (const i of main.slice(0, 40)) for (let q = -0.5; q < 0.5; q += 0.002) assert.ok(Math.abs(rootOut(i, q + 0.002) - rootOut(i, q)) * i.th < 0.002 * i.len * 0.5);
});

test('no trees, no roots: open ground gets a few stones instead; unknown ground is left alone', () => {
  const items = planTrail(line({ 'mtb:scale': '4' })), roots = items.filter((i) => i.kind === 'root'), main = roots.filter((i) => !i.arm);
  const [gone, stones] = rootsToStones(items, () => 0); assert.equal(gone.length, roots.length); assert.ok(stones.length > main.length * 0.4 && stones.length < main.length * 0.8);
  for (const s of stones) assert.ok(s.kind === 'rock' && s.r >= 0.09 && s.r <= 0.24 && s.h <= s.r * 0.5);
  assert.deepEqual(rootsToStones(items, () => undefined), [[], []]); assert.equal(rootsToStones(items, () => 0.6)[0].length, 0);
  // a forest edge at x = 100: roots stay up to REACH outside it
  // in the desert dark scrub is not woods; a real wood still has roots there; in wet country nothing changes; what is not known stays so
  assert.equal(rootsToStones(items, () => rootCover(0.75, 1))[0].length, roots.length); assert.equal(rootsToStones(items, () => rootCover(0.95, 1))[0].length, 0); assert.equal(rootsToStones(items, () => rootCover(0.55, 0))[0].length, 0); assert.deepEqual(rootsToStones(items, () => rootCover(undefined, 1)), [[], []]);
  const [out] = rootsToStones(items, (x) => (x < 100 ? 0.8 : 0)); assert.ok(out.every((i) => i.x > 100 + ROOTED.REACH - 0.01) && out.length); assert.ok(roots.filter((i) => i.x > 100 + ROOTED.REACH).every((i) => out.includes(i)));
  const D = new DetailIndex(items); D.drop(gone); D.add(stones); assert.equal(D.items.length, items.length - gone.length + stones.length); assert.ok(stones.every((s) => D.height(s.x, s.z) >= s.h - 1e-9), 'and the bike feels them');
});

test('the drawn root: the shader bends it as the bump does, and it stands as high', async () => {
  const { rootGeometry, rootShape, ROOT_GLSL, ROOT_LOOK } = await import('../src/rocks.js'), G = rootGeometry(), P = G.attributes.position, S = G.attributes.aFeed, it = { len: 2.6, th: 0.07, bow: -0.2, wave: 0.1, thin: 0.5 }, a = [0, 0, 0, 0]; rootShape(it, a, 0);
  assert.ok(Math.abs(a[3] - ROOT_DIVE / it.len) < 1e-9 && /4\.0 \* t \* t/.test(ROOT_GLSL) && /sin\(t \* 6\.2832\)/.test(ROOT_GLSL));
  const W = Number(ROOT_GLSL.match(/sin\(t \* ([\d.]+) \/ aRoot\.w \+ aRoot\.x \+ aRoot\.y\)/)[1]); assert.ok(ROOT_GLSL.includes(`max(0.0, ${ROOTS.OUT.toFixed(3)} + ${ROOTS.SWING.toFixed(3)} * sin(`));
  for (const t of [-0.4, -0.1, 0, 0.2, 0.45]) assert.ok(Math.abs(Math.min(1, Math.max(0, ROOTS.OUT + ROOTS.SWING * Math.sin(t * W / a[3] + a[0] + a[1]))) - rootOut(it, t)) < 1e-3, 'buried where the bump is');
  // the shader's lines, in JS: the crest is as high as the bump, and over it but for the small wander
  const high = ROOT_GLSL.match(/transformed\.y \*= \(1\.0 - aRoot\.z \* t\) \* \(([\d.]+) \+ ([\d.]+) \* in_\)/).slice(1).map(Number); assert.ok(Math.abs(high[0] + high[1] - 1) < 1e-9);
  const top = new Map(); for (let i = 0; i < P.count; i++) { if (S.getX(i)) continue; const t = P.getX(i), k = Math.round(t * 1000), y = P.getY(i) * (1 - a[2] * t) * (high[0] + high[1] * rootOut(it, t) * Math.min(1, (0.5 - Math.abs(t)) / a[3])) * it.th; if (!(top.get(k)?.[0] > y)) top.set(k, [y, P.getZ(i), t]); }
  assert.equal(top.size, 19); for (const [y, z, t] of top.values()) { const h = itemHeight({ ...it, x: 0, z: 0, dx: 1, dz: 0 }, t * it.len, rootBend(it, t)); assert.ok(Math.abs(y - h) < 0.02, `at ${t.toFixed(2)}: drawn ${y.toFixed(3)}, felt ${h.toFixed(3)}`); assert.equal(z, 0); }
  assert.ok(Math.abs((a[0] * 4 * 0.09 + a[1] * Math.sin(0.3 * 6.2832)) * it.th - rootBend(it, 0.3)) < 1e-6); assert.ok(ROOT_LOOK.WANDER * 1.6 < 0.55, 'it wanders by less than half its thickness');
});

test('the drawn root: only its upper side, facing up and out and fading into the dirt, as wide as the bump at half its height, with thin feeders; it lies along the ground', async () => {
  const { rootGeometry, ROOT_LOOK, ROOT_GLSL, ROOT_BARK, TrailDetailView, rootLie, ENDS } = await import('../src/rocks.js'), G = rootGeometry(), P = G.attributes.position, N = G.attributes.normal, S = G.attributes.aFeed;
  for (let i = 0; i < P.count; i++) assert.ok(N.getY(i) > 0.2 && P.getZ(i) * N.getZ(i) >= -1e-6, 'every corner looks up and out (inside out it was drawn black)');
  // half the bump's height is felt this far from its middle: (1 - (u / 1.3)^2)^2 = 1/2
  const half = 1.3 * Math.sqrt(1 - Math.sqrt(0.5)); const wide = Number(ROOT_GLSL.match(/\(0\.7 \+ 0\.3 \* in_\) \* ([\d.]+)/)[1]); assert.ok(Math.abs(wide * ROOT_LOOK.EDGE - half) < 0.01, `drawn ${wide}, felt ${half.toFixed(2)}`);
  // no outline: the sides run out under the dirt, and there the paint has faded away
  const last = ROOT_LOOK.PROFILE.at(-1), fade = ROOT_BARK.match(/smoothstep\(0\.55, ([\d.]+), w\)/)[1]; assert.ok(last[1] < 0 && last[0] > +fade && ROOT_LOOK.PROFILE[0][0] === -last[0]);
  // its side is bark in shade, not a black line; and where a pixel takes in a third of its width it is one plain colour with no dark rim
  const n = (re) => { const m = ROOT_BARK.match(re); assert.ok(m, String(re)); return m.slice(1).map(Number); }, [side] = n(/mix\(mix\(([\d.]+), 1\.0, smoothstep\(0\.0, 0\.55, up\)\)/), [, b1] = n(/blur = smoothstep\(([\d.]+), ([\d.]+), fwidth\(vRoot\.y\)\)/), [mean] = n(/worn \* 0\.6\), ([\d.]+), blur\)/);
  assert.ok(side >= 0.55 && side < 0.8 && mean >= side && mean <= 1 && b1 <= 2 / 3 + 1e-9, `${side} ${b1} ${mean}`); assert.match(ROOT_BARK, /float damp = .* \* \(1\.0 - blur\);/);
  const V = new TrailDetailView({ add() {} }, 20); assert.ok(V.roots.material.transparent && !V.roots.material.depthWrite && V.roots.renderOrder > 1.1 && V.roots.renderOrder < 1.9, 'over trails and roads, under the shadows');
  assert.ok(G.index.count / 3 <= 320, `${G.index.count / 3} triangles`);
  // the feeders start on the root and stay within its length
  assert.equal(new Set(Array.from({ length: P.count }, (_, i) => S.getX(i)).filter(Boolean)).size, 2, 'to both sides');
  for (const [at, s, l] of ROOT_LOOK.FEED) assert.ok(Math.abs(s) === 1 && at > -0.4 && at + l < 0.45);
  // a straight slope: tilted, not curved; a hollow or a hump: its middle and both sampled ends lie on the ground
  const g = (x) => 2 + 0.12 * x - 0.05 * x * x, len = 3, [rise, curve] = rootLie(len, g(0), g(-len * ENDS), g(len * ENDS));
  for (const t of [-ENDS, 0, 0.2, ENDS]) assert.ok(Math.abs(g(0) + rise * t * len + curve * t * t - g(t * len)) < 1e-9, `at ${t}`);
  assert.equal(rootLie(2, 5, 5, 5)[1], 0); assert.ok(/transformed\.y \+= aRootY \* t \* t/.test(ROOT_GLSL));
});

test('trails planned when first needed: the same rocks and roots as all at once, there before anything asks, a bit at a time for the rest', () => {
  const kinds = [{ 'mtb:scale': '4' }, { 'mtb:scale': '3' }, { 'mtb:scale': '2' }, { 'mtb:scale': '5', surface: 'roots' }, { 'mtb:scale': '0' }], many = [];
  for (let i = 0; i < 40; i++) { const x = (i % 8) * 150, z = Math.floor(i / 8) * 260, pts = []; for (let s = 0; s <= 240; s += 6) pts.push({ x: x + 30 * Math.sin(s / 37 + i), z: z + s }); let len = 0; for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z); many.push(line(kinds[i % 5], { name: `t${i}`, id: `w${i}`, pts, len, width: 1 + (i % 4) })); }
  const avoid = (x) => Math.abs(x - 300) < 4, key = (it) => [it.kind, it.x, it.z, it.r ?? it.len].join(), names = (l) => l.map(key).sort(), whole = planDetail(many, avoid), A = new DetailIndex(whole), make = () => new DetailIndex([]).later(many, avoid);
  assert.ok(whole.length > 2000); const reach = Math.max(...many.flatMap((t) => planTrail(t, avoid).map((it) => { let d = 1e9; for (let k = 1; k < t.pts.length; k++) { const a = t.pts[k - 1], b = t.pts[k], ex = b.x - a.x, ez = b.z - a.z, u = Math.max(0, Math.min(1, ((it.x - a.x) * ex + (it.z - a.z) * ez) / (ex * ex + ez * ez))); d = Math.min(d, Math.hypot(it.x - a.x - ex * u, it.z - a.z - ez * u)); } return d + DetailIndex.reach(it); }))); assert.ok(reach < LATER.REACH, `${reach.toFixed(1)} m`);
  // asked anywhere first, it answers as the one that has them all; what nobody asked about is still to come
  for (const it of whole.filter((_, i) => i % 211 === 0)) { const B = make(); assert.equal(B.height(it.x, it.z), A.height(it.x, it.z)); assert.ok(B.waiting && B.todo.size > 20, `${B.todo.size} left`); assert.deepEqual(names(B.near(it.x, it.z, 40)), names(A.near(it.x, it.z, 40))); }
  const B = make(); assert.equal(B.items.length, 0); assert.deepEqual(B.near(150, 100, 60, [], true), [], 'only what there is'); assert.equal(B.items.length, 0); B.near(150, 100, 60); assert.ok(B.items.length > 0 && B.todo.size > 25);
  // the rest while riding: never much at once, and the ground in the middle of it is right too
  let calls = 0; while (!B.work(performance.now() + 0.02)) { if (++calls % 9 === 0) { const it = whole[(calls * 97) % whole.length]; assert.equal(B.height(it.x, it.z), A.height(it.x, it.z)); } assert.ok(calls < 5000); } assert.ok(calls > 5, `${calls} goes`); assert.equal(B.waiting, null); assert.deepEqual(names(B.items), names(whole));
  // what may not stay is taken out of the late ones as well
  const C = make(); C.sift = (l) => l.filter((it) => it.x < 500); assert.deepEqual(names(C.all()), names(whole.filter((it) => it.x < 500))); assert.equal(C.height(whole.find((it) => it.x > 520).x, whole.find((it) => it.x > 520).z), 0);
});
