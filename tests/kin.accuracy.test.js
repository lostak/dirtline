// Every place its own broadleaf trees (src/kin.js): the right kind in each featured park, aspens in groves in their belt of
// the mountain and where the photo shows them, birches in their share, tree ferns in wet woods only; and the shapes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { kinAt, birchAt, aspenShare, beltAt, groves, paleWoods, PALE, ASPEN, fernsAt, fernShare, TREE_FERNS, bloomsAt, BLOOMS, BLOOM, setBlooms, bloomAt } from '../src/kin.js';
import { habitOf, HABIT, plantUnder } from '../src/understory.js';
import { scrubChunk } from '../src/scrub.js';
import { BARK, BARK_MAP, KINDS, ASPENS, GUMS, LEAFY, PINE, TREE_FERN, treeFernGeometry, isBirch, underCrown } from '../src/foliage.js';
import { plantChunk, CHUNK } from '../src/forest.js';
import { treeGeometries } from '../src/world.js';
import { FEATURED } from '../src/spots.js';

const spot = (id) => { const s = FEATURED.find((f) => f.id === id); assert.ok(s, id); return [s.lat, s.lon]; };
test('the kind of broadleaf tree in the featured parks', () => {
  for (const [kind, ids] of Object.entries({ aspen: ['trestle', 'crestedbutte', 'steamboat', 'keystone', 'parkcity', 'angelfire', 'bigsky'], gum: ['derby', 'thredbo'], birch: ['killington', 'kingdom', 'mtstanne', 'fortwilliam', 'winterberg', 'kickinghorse', 'sunpeaks'], maple: ['pisgah', 'bentonville', 'snowshoe', 'finale', 'rotorua', 'northstar'] }))
    for (const id of ids) assert.equal(kinAt(...spot(id)), kind, id);
  assert.deepEqual(FEATURED.filter((f) => fernsAt(f.lat, f.lon)).map((f) => f.id).sort(), ['derby', 'maydena', 'nelsonnz', 'rotorua', 'smithfield']);
  for (const id of ['killington', 'fortwilliam']) assert.ok(birchAt(...spot(id)) >= 0.2 && birchAt(...spot(id)) <= 0.5); assert.equal(birchAt(...spot('pisgah')), 0);
});
test('aspens grow in their belt of the mountain, in groves with a sharp edge', () => {
  const [lat, lon] = spot('steamboat'), at = (e, n, y = 2500) => aspenShare(lat + n / 111320, lon + e / (111320 * Math.cos(lat * Math.PI / 180)), y);
  assert.equal(beltAt(39, 1700), 0); assert.equal(beltAt(39, 3500), 0); assert.equal(beltAt(39, 2700), 1); assert.equal(beltAt(45, 1700), 1, 'lower down further north');
  let n = 0, sum = 0, between = 0; for (let e = 0; e < 3000; e += 12) for (let k = 0; k < 3000; k += 12) { const s = at(e, k); sum += s; n++; if (s > 0.2 && s < 0.8) between++; }
  assert.ok(sum / n > 0.35 && sum / n < 0.65, `share ${sum / n}`); assert.ok(between / n < 0.16, `${between / n} at an edge`);
  // how far across: the length of a run inside one, along lines
  const runs = []; for (let k = 0; k < 3000; k += 60) { let r = 0; for (let e = 0; e < 3000; e += 4) { if (at(e, k) > 0.5) r += 4; else if (r) { runs.push(r); r = 0; } } }
  runs.sort((a, b) => a - b); const mid = runs[runs.length >> 1]; assert.ok(mid > 35 && mid < 160, `${mid} m across`);
  let lo = 0; for (let e = 0; e < 3000; e += 12) lo = Math.max(lo, at(e, 500, 1500)); assert.equal(lo, 0);
});
test('the photo has a say: smooth pale woods are aspens, dark woods with black gaps are not', () => {
  // colours measured in the satellite photo: Steamboat's aspens, Keystone's spruces, a meadow
  const N = 512, px = new Uint8ClampedArray(N * N * 4), green = (r, g, b) => g >= r * 0.98 && 0.299 * r + 0.587 * g + 0.114 * b < 105;
  for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k += 4) {
    const h = ((Math.imul(x * 73856093 ^ y * 19349663, 1274126177) >>> 8) & 255) / 255, c = x < 170 ? [58, 77, 50].map((v) => v * (0.85 + 0.3 * h)) : x < 340 ? [41, 51, 28].map((v) => v * (0.3 + 1.2 * h)) : [150, 145, 110];
    px[k] = c[0]; px[k + 1] = c[1]; px[k + 2] = c[2]; px[k + 3] = 255;
  }
  const P = paleWoods(px, N, green), G = PALE.G, mean = (a, b) => { let s = 0, n = 0; for (let y = 10; y < G - 10; y++) for (let x = a; x < b; x++) { s += P[y * G + x]; n++; } return s / n; };
  assert.equal(P.length, G * G); const aspen = mean(10, 75), spruce = mean(95, 160), open = mean(180, 246);
  assert.ok(aspen > 200, `aspens ${aspen}`); assert.ok(spruce < 70, `spruces ${spruce}`); assert.equal(open, 128, 'nothing to say about a meadow');
  assert.equal(paleWoods(px.subarray(0, 100 * 100 * 4), 100, green), null, 'a photo that does not fit the grid');
  const [lat, lon] = spot('steamboat'), avg = (pale) => { let s = 0; for (let i = 0; i < 2000; i++) s += aspenShare(lat + i * 0.0002, lon + ((i * 37) % 200) * 0.0002, 2500, pale); return s / 2000; };
  const no = avg(null), dark = avg(spruce / 255), pale = avg(aspen / 255); assert.ok(Math.abs(avg(0.5) - no) < 1e-9); assert.ok(dark < 0.2 && dark < no * 0.5, `dark ${dark}`); assert.ok(pale > 0.75, `pale ${pale}`);
});
test('birches: their share of the trees, wherever they stand', () => {
  for (const share of [0.2, 0.4]) for (const o of [0, -4000, 9000]) { let n = 0; for (let i = 0; i < 90; i++) for (let j = 0; j < 90; j++) if (isBirch(o + i * 4.4 + ((i * 7 + j * 3) % 11) * 0.3, o * 0.7 + j * 4.4 + ((i * 5 + j * 13) % 7) * 0.4, share)) n++; assert.ok(Math.abs(n / 8100 - share) < 0.03, `${n / 8100} of ${share} at ${o}`); }
});
const verts = (g) => { if (g.index) g = g.toNonIndexed(); const p = g.attributes.position, f = g.attributes.aFol, out = []; for (let i = 0; i < p.count; i++) out.push({ x: p.getX(i), y: p.getY(i), z: p.getZ(i), k: f.getZ(i) }); return out; };
test('their shapes: own bark, crowns inside their outline, about as many triangles as the maple', () => {
  const M = treeGeometries(false, false, 'maple');
  for (const [kind, bark] of [['aspen', -2], ['gum', -4], ['birch', -3]]) {
    const G = treeGeometries(false, false, kind), K = KINDS[kind]; assert.equal(G.coniferHero, M.coniferHero, 'the conifers are shared');
    for (const slot of ['broadHero', 'broad', 'broadLo', 'broadFar']) {
      const V = verts(G[slot]), B = V.filter((q) => q.k < -0.5); assert.ok(B.every((q) => q.k === bark), `${kind} ${slot}`); assert.ok(V.length <= verts(M[slot]).length + (slot === 'broadHero' ? 132 : 36), `${kind} ${slot}: ${V.length / 3} triangles`);
      if (slot === 'broadFar') continue; if (slot === 'broadHero') assert.ok(Math.min(...B.map((q) => q.y)) <= 0 && Math.max(...B.map((q) => q.y)) > K.C[1]);
      const e = V.filter((q) => q.k === 1).map((q) => Math.sqrt((q.x / K.R[0]) ** 2 + (q.z / K.R[2]) ** 2 + ((q.y - K.C[1]) / K.R[1]) ** 2)).sort((a, b) => a - b); assert.ok(e[Math.floor(e.length * 0.9)] < 1.4, `${kind} ${slot} ${e[Math.floor(e.length * 0.9)]}`);
    }
  }
  const foot = (K) => K.FORK.R[0]; assert.ok(foot(ASPENS) < foot(LEAFY) * 0.75 && ASPENS.FORK.Y > LEAFY.FORK.Y * 1.4 && GUMS.FORK.Y > LEAFY.FORK.Y * 1.3); assert.ok(verts(treeGeometries(false).coniferHero).filter((q) => q.k < -0.5).every((q) => q.k === -1));
});
test('tree ferns: a trunk under a wheel of arching fronds', () => {
  const V = verts(treeFernGeometry()), T = TREE_FERN, bark = V.filter((q) => q.k < -0.5), top = Math.max(...bark.map((q) => q.y)); assert.ok(Math.abs(top - T.TALL) < 0.01 && V.length / 3 < 260, `${V.length / 3} triangles`);
  const F = V.filter((q) => q.k === 1), wide = Math.max(...F.map((q) => Math.hypot(q.x, q.z))), high = Math.max(...F.map((q) => q.y)); assert.ok(wide > 1.9 && wide < 3.1, `${wide}`); assert.ok(high > T.TALL + 0.6 && high < T.TALL + 2);
  const G = verts(treeFernGeometry(true)), g = G.filter((q) => q.k === 1), w2 = Math.max(...g.map((q) => Math.hypot(q.x, q.z))); assert.ok(G.length < V.length * 0.3, `${G.length / 3} of ${V.length / 3}`); assert.ok(Math.abs(w2 / wide - 1) < 0.15 && Math.abs(Math.max(...g.map((q) => q.y)) - high) < 0.7, 'the same tree from far off');
  // the outermost tips hang lower than the fronds' backs
  const mid = F.filter((q) => { const r = Math.hypot(q.x, q.z); return r > 0.9 && r < 1.5 && q.y > T.TALL; }), out = F.filter((q) => Math.hypot(q.x, q.z) > wide * 0.85); assert.ok(out.reduce((s, q) => s + q.y, 0) / out.length < mid.reduce((s, q) => s + q.y, 0) / mid.length);
  assert.ok(F.some((q) => q.y < T.TALL - 0.8 && Math.hypot(q.x, q.z) < 1.1), 'dead ones hang down by the trunk');
});
test('tree ferns stand in woods only, in their share, and not where nobody has them', () => {
  const [lat, lon] = spot('derby'), world = (c, more = {}) => ({ canopyAt: () => c, clear: () => true, has: () => true, ground: () => 300, leafyAt: () => 1, ...more }), S = 3.9;
  const fernAt = (x, z, y) => fernShare(lat - z / 111320, lon + x / 81000, y), count = (w) => { let n = 0, all = 0, want = 0; for (let i = -10; i < 10; i++) for (let j = -10; j < 10; j++) { const a = plantChunk(w, i, j, S).trees; for (let k = 0; k < a.length; k += 5) { all++; if (a[k + 4] === 3) { n++; assert.ok(a[k + 3] >= TREE_FERNS.LOW.SIZE[0] - 1e-6 && a[k + 3] <= 1.26); if (w.room) assert.ok(a[k + 3] >= 0.76 || a[k + 3] * TREE_FERN.LEN * 0.85 <= w.room(), 'a small one keeps its fronds off the trail'); assert.equal(a[k + 1], 300); } } if (w.fernAt) want += w.fernAt((i + 0.5) * CHUNK, (j + 0.5) * CHUNK, 300) * (CHUNK / S) ** 2; } return [n, all, want]; };
  const [n, , want] = count(world(1, { fernAt })); const both = want * (1 + TREE_FERNS.LOW.SHARE); assert.ok(Math.abs(n / both - 1) < 0.12, `${n} of ${both.toFixed(0)}: the tall and the young`);
  assert.ok(count(world(1, { fernAt, room: () => 1.7 }))[0] < n * 0.95); assert.ok(n < 20 ** 2 * (CHUNK / S) ** 2 * TREE_FERNS.SHARE * (1 + TREE_FERNS.LOW.SHARE) * 0.8, 'there is room for them');
  { const at = spot('rotorua'), dry = Math.min(...Array.from({ length: 60 }, (_, i) => fernShare(at[0] + i * 0.004, at[1] + i * 0.003, 300))); assert.ok(dry >= 0.2, 'New Zealand: between the gullies too'); }
  assert.equal(count(world(1))[0], 0); assert.equal(count(world(0.2, { fernAt }))[0], 0, 'not in thin woods'); assert.equal(fernShare(lat, lon, TREE_FERNS.TOP + 1), 0);
  // aspens stand as close as spruces do, other hardwoods further apart
  const aspens = count(world(1, { slim: true }))[1], maples = count(world(1))[1]; assert.ok(maples / aspens > 0.55 && maples / aspens < 0.72, `${maples / aspens}`); assert.ok(aspens / ((20 * CHUNK / S) ** 2) > 0.97);
});
test('bushes in flower: the ones a place is known for, in their share, the same near and far', () => {
  const at = (id) => bloomsAt(...spot(id)), first = (id) => { const c = at(id)[0]; return c && c[0]; }, hue = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return r > 200 && g > 160 && b < 90 ? 'yellow' : r > g * 1.4 && b > g ? 'pink' : Math.min(r, g, b) > 210 ? 'white' : '?'; };
  for (const [id, want] of Object.entries({ pisgah: 'pink', snowshoe: 'pink', fortwilliam: 'yellow', bpw: 'yellow', finale: 'yellow', stellenbosch: 'pink', leogang: 'pink', morzine: 'pink', derby: 'yellow', thredbo: 'yellow', rotorua: 'white', queenstown: 'white', whistler: 'pink', steamboat: 'yellow' })) assert.equal(hue(first(id)), want, id);
  for (const B of BLOOMS) assert.ok(B.of.length <= 2 && B.of.reduce((s, [, k]) => s + k, 0) < 0.7, B.id);
  setBlooms([['#eebb12', 0.36], ['#a868b0', 0.24, 'low']]); assert.ok(Math.abs(BLOOM.A.value[0] - ((0xee / 255 + 0.055) / 1.055) ** 2.4) < 1e-6);
  const n = [0, 0, 0]; let N = 0; for (let i = 0; i < 120; i++) for (let j = 0; j < 120; j++) { const x = i * 2.6 - 900 + ((i * 5 + j * 7) % 13) * 0.17, z = j * 2.6 + 400 + ((i * 11 + j * 3) % 13) * 0.17, b = bloomAt(x, z); n[b + 1]++; N++; if (b === 1) assert.deepEqual(habitOf(1.2, x, z), HABIT[2], 'heather is low'); }
  assert.ok(Math.abs(n[1] / N - 0.36) < 0.03 && Math.abs(n[2] / N - 0.24) < 0.03, n.join());
  // far shrubs: the same colour and outline as the near one on the same spot
  const w = { canopyAt: () => 0, has: () => true, ground: () => 0, normalY: () => 1, trailEdge: () => Infinity, blocked: () => false, bareAt: () => 1 }, S = 2.6, far = scrubChunk(w, 3, 5, S), near = plantUnder(w, 3, 5, S, 32, true).shrubs; assert.ok(far.n > 20); let yellow = 0;
  for (let i = 0; i < far.n; i++) { const [x, , z, sc] = far.at.subarray(i * 4, i * 4 + 4), L = far.look.subarray(i * 4, i * 4 + 4); let k = -1; for (let j = 0; j < near.length; j += 6) if (Math.fround(x) === near[j] && z === near[j + 2]) k = j; assert.ok(k >= 0); const [, wide, high] = habitOf(near[k + 4], x, z); assert.ok(Math.abs(Math.abs(sc) - near[k + 3] * high) < 1e-5 && Math.abs(Math.abs(L[3] * sc) - near[k + 3] * wide) < 1e-5); if (bloomAt(x, z) === 0) { yellow++; assert.ok(L[0] > L[1] && L[1] > L[2] * 2.5, `yellow ${L}`); } else if (bloomAt(x, z) < 0) assert.ok(L[1] > L[0], 'green'); }
  assert.ok(yellow > 3); setBlooms([]); assert.equal(bloomAt(12.3, 45.6), -1);
});
test('a tree fern has a head: dark, round on top, and its fronds grow out of its sides', () => {
  for (const far of [false, true]) {
    const V = verts(treeFernGeometry(far)), T = TREE_FERN, bark = V.filter((q) => q.k < -0.5), at = (y) => bark.filter((q) => Math.abs(q.y - y) < 0.01).map((q) => Math.hypot(q.x, q.z));
    assert.ok(Math.max(...at(T.TALL)) < 0.01, 'no flat top'); assert.ok(Math.max(...at(T.TALL - T.HEAD)) > T.TRUNK);
    const live = V.filter((q) => q.k === 1 && Math.hypot(q.x, q.z) < T.WIDTH * 1.6 && q.y > T.TALL - 0.6); assert.ok(live.some((q) => q.y < T.TALL - 0.25), 'from below its top');
  }
});
test('a pine trunk is in the shade where its own crown begins, and in the light further down; nobody else\'s is touched', () => {
  const light = (y) => underCrown(y).reduce((a, b) => a + b) / 3; assert.equal(light(1), 1); assert.equal(light(PINE.BASE - 2.5), 1);
  for (let y = 0; y < 12; y += 0.2) { assert.ok(light(y + 0.2) <= light(y) + 1e-12); assert.ok(light(y) - light(y + 0.2) < 0.12, 'no edge'); }
  assert.ok(light(PINE.BASE) < 0.5 && light(PINE.BASE + 0.5) < 0.38);
  const line = BARK_MAP.split('\n').filter((l) => l.includes('smoothstep(' + BARK.UNDER.map((v) => v.toFixed(2)).join(', ') + ', vFall.y)')); assert.equal(line.length, 1); assert.match(line[0], /if \(kind > [\d.]+\) diffuseColor\.rgb \*= mix\(vec3/);
});
