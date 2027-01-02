// Pines where pines grow, spruce where spruce does (src/woods.js PINES), and the pine itself (src/foliage.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pinesAt, PINES } from '../src/woods.js';
import { Leaves, PINE, PINETOP, SPRUCETOP, spruceRadius, foliageTexture, FOL_U, lineB, needleSin, pineRadius, SPRUCE, CONIFER, inCrown, FOL, foliageLevels, coverOf, JUNIPER, LEAFY } from '../src/foliage.js';
import * as THREE from '../vendor/three.module.min.js';
import { spireMaterial, LEAF } from '../src/farforest.js';
import { CROWN } from '../src/treeshade.js';
import { spireGeometry, cardOf } from '../src/farforest.js';
import { CARD, paintCards } from '../src/farpaint.js';
const { treeGeometries, World } = await import('../src/world.js');

const spot = (id) => { const j = JSON.parse(readFileSync(new URL(`../data/trails/${id}.json`, import.meta.url))); return [j.lat, j.lon]; };
const verts = (g) => { if (g.index) g = g.toNonIndexed(); const p = g.attributes.position.array, f = g.attributes.aFol.array, n = g.attributes.normal.array, o = []; for (let i = 0; i < p.length / 3; i++) o.push({ x: p[i * 3], y: p[i * 3 + 1], z: p[i * 3 + 2], u: f[i * 3], v: f[i * 3 + 1], k: f[i * 3 + 2], ny: n[i * 3 + 1] }); return o; };
const tris = (g) => (g.index || g.attributes.position).count / 3;

test('each park has the conifer that grows there', () => {
  // [park, height of its start (m), read from the game]
  for (const [id, y] of [['bend', 1191], ['northstar', 1940], ['mammoth', 2992], ['finale', 229], ['rotorua', 300], ['bentonville', 380], ['sedona', 1325], ['moab', 1408], ['fruita', 1481], ['golden', 1850], ['buffalocreek', 2250], ['durango', 2050], ['downieville', 1300], ['stellenbosch', 350], ['christchurch', 250], ['nelsonnz', 200]]) assert.ok(pinesAt(...spot(id), y), `${id}: pines`);
  for (const [id, y] of [['pisgah', 1136], ['bigsky', 2294], ['trestle', 2767], ['keystone', 2844], ['crestedbutte', 2864], ['steamboat', 2102], ['parkcity', 2121], ['angelfire', 2563], ['sunvalley', 2225],
    ['whistler', 700], ['squamish', 100], ['northshore', 300], ['silverstar', 1600], ['kickinghorse', 1300], ['sunpeaks', 1250], ['snowshoe', 1450], ['killington', 700], ['kingdom', 400], ['mtstanne', 200],
    ['morzine', 1000], ['chatel', 1200], ['livigno', 1850], ['leogang', 800], ['saalbach', 1000], ['les2alpes', 1650], ['lenzerheide', 1500], ['winterberg', 700], ['fortwilliam', 100], ['thredbo', 1370], ['derby', 200], ['queenstown', 400], ['oakridge', 500], ['cumberland', 250], ['copperharbor', 250], ['tignes', 2100], ['dyfi', 250]]) assert.equal(pinesAt(...spot(id), y), null, `${id}: spruce or fir`);
  assert.ok(pinesAt(39.6, -105.6, 1900) && !pinesAt(39.6, -105.6, 2700), 'Colorado: ponderosa in the foothills, spruce above');
  for (const P of PINES) assert.ok(P.broad >= 0 && P.broad <= 1 && P.box[0] < P.box[1] && P.box[2] < P.box[3], P.id);
});

test('the pine: a long bare trunk, an open round-headed crown, inside its outline', () => {
  const G = treeGeometries(true);
  for (const k of ['coniferHero', 'conifer', 'coniferLo']) {
    const half = (FOL.BURST[1] + FOL.BURST[3]) / 2, V = verts(G[k]).filter((q) => q.k === 1), low = Math.min(...V.map((q) => q.y)), top = Math.max(...V.map((q) => q.y));
    assert.ok(low > PINE.BASE - 1.2 && low > SPRUCE.BASE + 1.2, `${k}: needles from ${low.toFixed(1)} m`); assert.ok(top <= PINE.TOP + 0.1 && top > PINE.TOP - 1, `${k}: ${top.toFixed(2)} m tall`);
    const tufts = V.filter((q) => q.v < half), far = (tufts.length ? tufts : [{ x: 0, z: 0, y: 8 }]).map((q) => Math.hypot(q.x, q.z) - Math.max(0.5, pineRadius(Math.max(PINE.BASE, Math.min(PINE.TOP, q.y)))) * 1.15).sort((a, b) => a - b); assert.ok(far[Math.floor(far.length * 0.9)] < (k === 'coniferLo' ? 0.75 : 0.55), `${k}: ${far[Math.floor(far.length * 0.9)].toFixed(2)} m outside`);
    // needles are cut from the painted brushes, never from the ferns or leaves beside them
    assert.ok(V.every((q) => q.u > FOL.BURST[0] && q.u < FOL.BURST[2] && q.v > FOL.BURST[1] && q.v < FOL.BURST[3])); assert.ok(V.filter((q) => q.ny > 0).length > V.length * 0.6, 'lit from above');
    assert.ok(verts(G[k]).every((q) => Number.isFinite(q.x + q.y + q.z + q.u + q.v)));
  }
  assert.ok(pineRadius(9) > pineRadius(12) * 1.8 && pineRadius(8) > pineRadius(PINE.BASE), 'widest in the upper half'); assert.equal(pineRadius(PINE.BASE - 0.1), 0); assert.equal(pineRadius(PINE.TOP + 0.1), 0);
  // a tuft is a round brush: from every side one of its cards is seen at least half open, it stays about its heart, and no two rims are level
  for (let i = 0; i < 12; i++) {
    const L = new Leaves(); L.tuft(3, [0, 9, 0], 1, 0.7, i, [0, 0, 0], [1, 1, 1], [0, 7, 0], i); const V = verts(L.geometry()); assert.equal(V.length, 18);
    const cards = [0, 1, 2].map((k) => { const [A, B] = V.slice(k * 6), l = Math.hypot(B.x - A.x, B.z - A.z); return [-(B.z - A.z) / l, (B.x - A.x) / l]; });
    for (let a = 0; a < Math.PI; a += 0.1) assert.ok(Math.max(...cards.map(([x, z]) => Math.abs(x * Math.cos(a) + z * Math.sin(a)))) > 0.5, `tuft ${i} from ${a.toFixed(1)}`);
    for (const ax of ['x', 'z']) assert.ok(Math.abs(V.reduce((t, q) => t + q[ax], 0) / 18) < 0.25); const top = [0, 1, 2].map((k) => Math.max(...V.slice(k * 6, k * 6 + 6).map((q) => q.y))).sort((p, q) => p - q);
    assert.ok(top[0] > 9.5 && top[2] < 10.5 && top[2] - top[0] > 0.01, `tuft ${i}: ${top.map((v) => v.toFixed(2))}`);
  }
  // an open crown: seen from the side, sky shows through it and the trunk shows between the clouds of needles
  const P = verts(G.coniferHero).filter((q) => q.k === 1), px = foliageLevels(true)[0].data, N = 60, H = PINE.TOP - PINE.BASE;
  for (const turn of [0, 1, 2]) {
    const co = Math.cos(turn), si = Math.sin(turn), X = (q) => q.x * co + q.z * si; let in_ = 0, on = 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const y = PINE.BASE + (i + 0.5) / N * H, x = ((j + 0.5) / N * 2 - 1) * PINE.R; if (Math.abs(x) > pineRadius(y)) continue; in_++;
      for (let t = 0; t < P.length; t += 3) {
        const [A, B, C] = [P[t], P[t + 1], P[t + 2]], ax = X(A), bx = X(B), cx = X(C), d = (B.y - C.y) * (ax - cx) + (cx - bx) * (A.y - C.y), a = ((B.y - C.y) * (x - cx) + (cx - bx) * (y - C.y)) / d, b = ((C.y - A.y) * (x - cx) + (ax - cx) * (y - C.y)) / d, c = 1 - a - b;
        if (a < 0 || b < 0 || c < 0 || !Number.isFinite(a)) continue;
        if (px[(Math.floor((A.v * a + B.v * b + C.v * c) * FOL.SIZE) * FOL.SIZE + Math.floor((A.u * a + B.u * b + C.u * c) * FOL.SIZE)) * 4 + 3] > 127) { on++; break; }
      }
    }
    assert.ok(on / in_ > 0.5 && on / in_ < 0.88, `${(on / in_ * 100).toFixed(0)}% of the crown is needles`);
  }
});

test('a pine further off is its whole crown painted on a card: the outline of the near one, ragged, and never without its trunk', () => {
  const G = treeGeometries(true), n = FOL.SIZE, px = foliageLevels(true)[0].data, [x0, , x1, y1] = FOL.BURST.map((v) => v * n), y0 = (FOL.BURST[1] + FOL.BURST[3]) / 2 * n, on = (x, y) => px[(y * n + x) * 4 + 3] > 127;
  for (const k of ['coniferHero', 'conifer', 'coniferLo']) {
    const V = verts(G[k]), C = V.filter((q) => q.k === 1 && q.v * n > y0), T = V.filter((q) => q.k < 0); assert.ok(C.length >= 24 && C.length % 12 === 0, `${k}: two cards or more, of four triangles`); assert.ok(Math.min(...T.map((q) => q.y)) < 0.05 && Math.max(...T.map((q) => q.y)) > PINE.BASE + 1, `${k}: a trunk from the ground into the crown`);
    // from any side one of the cards is seen well open
    const faces = []; for (let i = 0; i < C.length; i += 12) { const [a, b] = [C[i], C[i + 1]], l = Math.hypot(b.x - a.x, b.z - a.z); faces.push([-(b.z - a.z) / l, (b.x - a.x) / l]); } for (let a = 0; a < 3.2; a += 0.1) assert.ok(Math.max(...faces.map(([x, z]) => Math.abs(x * Math.cos(a) + z * Math.sin(a)))) > 0.7);
    // the painted needles, in metres on the card: inside the pine's outline, and reaching it
    const lo = Math.min(...C.map((q) => q.y)), hi = Math.max(...C.map((q) => q.y)), R = Math.max(...C.map((q) => Math.hypot(q.x, q.z))); let worst = 0, all = 0, cut = 0, reach = 0, rows = 0;
    for (let y = y0 + 2; y < y1 - 2; y++) { const h = lo + (y - y0) / (y1 - y0) * (hi - lo), r = pineRadius(Math.max(PINE.BASE, Math.min(PINE.TOP, h))); let w = 0, c = 0; for (let x = x0; x < x1; x++) if (on(x, y)) { c++; if (Math.abs((x + 0.5 - (x0 + x1) / 2) / (x1 - x0) * 2) > 1 - (1 - PINETOP.TIP) * Math.max(0, ((y - y0) / (y1 - y0) - PINETOP.KINK) / (1 - PINETOP.KINK))) cut++; w = Math.max(w, Math.abs((x + 0.5 - (x0 + x1) / 2) / (x1 - x0) * 2 * R)); } all += c; if (c && h > PINE.BASE) { worst = Math.max(worst, w - r); if (r > 0.8) { reach += w / r; rows++; } } }
    assert.ok(worst < 0.5, `${worst.toFixed(2)} m outside`); assert.ok(cut / all < 0.01, `${(cut / all * 100).toFixed(1)}% of the needles lost with the empty corners`); assert.ok(reach / rows > 0.8 && reach / rows < 1.15, `reaches ${(reach / rows).toFixed(2)} of it`); const share = all / ((x1 - x0) * (y1 - y0)); assert.ok(share > 0.3 && share < 0.75, `${share.toFixed(2)} of the card is needles`);
  }
  // it keeps clear of the card's edges, or they would show as straight lines
  for (let x = x0; x < x1; x++) assert.ok(!on(x, y0) && !on(x, y1 - 1)); for (let y = y0; y < y1; y++) assert.ok(!on(x0, y) && !on(x1 - 1, y));
});

test('pines and spruces stay cheap, and take the same places', () => {
  const S = treeGeometries(false), P = treeGeometries(true);
  for (const [k, max] of [['coniferHero', 240], ['conifer', 40], ['coniferLo', 25]]) for (const T of [S, P]) assert.ok(tris(T[k]) <= max, `${k}: ${tris(T[k])} triangles`);
  assert.ok(tris(P.coniferFar) <= 6); assert.deepEqual(Object.keys(P), Object.keys(S)); for (const k of ['broadHero', 'broad', 'broadLo', 'broadFar']) assert.equal(P[k], S[k]);
  assert.equal(treeGeometries(true), P, 'made once');
});

test('a park settles on its conifer once, before planting: the forest, the camera and the shade follow', () => {
  const park = (lat, lon, y, has = true) => ({ dryAt: () => 0, frame: { lat0: lat, lon0: lon }, terrain: { has: () => has, ground: (x) => (x === 0 ? y : y + 5000) }, forest: { meshes: [{}, {}, {}, {}] }, tileBounds: () => [100, 200, 100, 200] });
  try {
    const bend = park(...spot('bend'), 1200); World.prototype.chooseConifer.call(bend, {});
    assert.ok(CONIFER.pine && bend.conifer === 'pine' && bend.pines.broad < 0.1); assert.equal(bend.forest.meshes[0].geometry, treeGeometries(true).coniferHero); assert.equal(bend.forest.meshes[2].geometry, treeGeometries(true).conifer);
    assert.ok(inCrown(1.8, 9.5, 0), 'the camera sees the pine\'s wide top'); assert.ok(!inCrown(1.2, 3, 0), 'and room to ride under it');
    const w = park(...spot('whistler'), 700); World.prototype.chooseConifer.call(w, {});
    assert.ok(!CONIFER.pine && w.conifer === 'spruce' && w.pines === null); assert.equal(w.forest.meshes[0].geometry, treeGeometries(false).coniferHero); assert.ok(!inCrown(1.8, 9.5, 0) && inCrown(1.2, 3, 0));
    bend.terrain.ground = () => 5000; World.prototype.chooseConifer.call(bend, {}); assert.equal(bend.conifer, 'pine', 'never changes its mind');
    const late = park(...spot('bend'), 1200, false); World.prototype.chooseConifer.call(late, {}); assert.equal(late.conifer, 'spruce', 'no ground at the start yet: the height of the tile that came (here 6200 m)');
  } finally { CONIFER.pine = false; }
});

test('a pine\'s shade: a trunk, then a crown no wider than the drawn one', () => {
  const C = CROWN[2]; assert.equal(C.trunk[1], PINE.BASE); for (const [y, r] of C.disc) assert.ok(y > PINE.BASE && y < PINE.TOP && r > 0 && r <= pineRadius(y), `${y} m`);
});

test('pines on the mountainside: a card of two triangles like the others, painted clear of the ground', () => {
  const raw = [0, 1, 2].flatMap((k) => [k * 20000, 30000, 30000 & 255, 90, 110, 70]), at = (kind) => spireGeometry(raw, (u, v) => [u * 100, 5, v * 100, kind], [0, 0, 0]);
  for (const kind of ['pine', false, true]) { const g = at(kind); assert.equal(g.attributes.position.count, 12); assert.equal(g.index.count, 18); for (let i = 0; i < 12; i++) assert.equal(g.attributes.form.getZ(i), cardOf(kind, 0)[0]); }
  const px = paintCards(), W = CARD.PX * CARD.COLS, [cell] = CARD.pine[0], row = (y) => { let n = 0; for (let x = 0; x < CARD.PX; x++) n += px[((Math.floor(cell / CARD.COLS) * CARD.PX + y) * W + (cell % CARD.COLS) * CARD.PX + x) * 4 + 3] > 127 ? 1 : 0; return n; };
  // a bare stem under the crown, as thick as a trunk; then clouds of needles, wider and narrower, up to a rounded top
  for (const y of [0, 0.1, 0.2, 0.3]) assert.ok(row(Math.floor(CARD.PX * y)) >= 3 && row(Math.floor(CARD.PX * y)) < CARD.PX * 0.2, `${y}: ${row(Math.floor(CARD.PX * y))} px`);
  const R = Array.from({ length: Math.round(CARD.PX * 0.53) }, (_, k) => row(Math.round(CARD.PX * 0.375) + k)); assert.ok(Math.max(...R) > CARD.PX * 0.7); let turns = 0; for (let k = 1; k < R.length - 1; k++) if (R[k] < R[k - 1] && R[k] <= R[k + 1]) turns++; assert.ok(turns >= 3, `${turns} waists`);
  assert.ok(row(CARD.PX - CARD.EDGE - 1) < CARD.PX * 0.35, 'narrow at the top');
  // as slim on the mountainside as beside the trail (it was twice as wide)
  const wide = Math.max(...R) / (CARD.PX - 2 * CARD.EDGE) * CARD.pine[0][1] * 2, near = PINE.R * 2 / PINE.TOP; assert.ok(wide > near * 0.75 && wide < near * 1.25, `${wide.toFixed(2)} of its height, near ones ${near.toFixed(2)}`);
});

test('a pine keeps to its leaf budget (what a phone pays for is painted area, not triangles), in brushes of uneven height', async () => {
  const { pine } = await import('../src/foliage.js');
  const area = (g) => { const p = g.attributes.position.array, f = g.attributes.aFol.array; let s = 0; for (let i = 0; i < p.length; i += 9) { if (f[i + 2] !== 1) continue; const a = [0, 1, 2].map((k) => p[i + 3 + k] - p[i + k]), b = [0, 1, 2].map((k) => p[i + 6 + k] - p[i + k]); s += Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]) / 2; } return s; };
  for (const [how, most] of [[[19, 3, 11, 1.04, 5], 136], [[9, 2, 0, 1.34, 3], 71], [[5, 2, 0, 1.5, 0], 52]]) { const a = area(pine(...how)); assert.ok(a < most && a > most * 0.85, `${how}: ${a.toFixed(1)} m2, budget ${most}`); }
  // no two brushes alike: a crown of the same flat cushion over and over read as topiary
  const g = pine(19, 3, 0, 1.04, 0), p = g.attributes.position.array, tall = []; for (let i = 0; i < 18; i++) { let lo = 1e9, hi = -1e9, l = 1e9, r = -1e9; for (let v = i * 18; v < i * 18 + 18; v++) { lo = Math.min(lo, p[v * 3 + 1]); hi = Math.max(hi, p[v * 3 + 1]); l = Math.min(l, p[v * 3]); r = Math.max(r, p[v * 3]); } tall.push((hi - lo) / (r - l)); }
  assert.ok(Math.max(...tall) > Math.min(...tall) * 1.35, tall.map((v) => v.toFixed(2)).join(' '));
});

test('a spruce further off, and the top of a near one, is a painted crown: a ragged spire inside its outline, not stacked cones', () => {
  const G = treeGeometries(false), n = FOL.SIZE, px = foliageLevels(false)[0].data, [x0, y0, x1, y1] = FOL.BURST.map((v) => v * n), on = (x, y) => px[(y * n + x) * 4 + 3] > 127, [w0, KINK, w1, TIP] = SPRUCETOP.SHAPE;
  for (const k of ['conifer', 'coniferLo']) {
    const V = verts(G[k]), C = V.filter((q) => q.k === 1); assert.ok(C.length >= 24 && C.length % 12 === 0 && C.every((q) => q.v > 0.5), `${k}: nothing but cards`);
    const faces = []; for (let i = 0; i < C.length; i += 12) { const [a, b] = [C[i], C[i + 1]], l = Math.hypot(b.x - a.x, b.z - a.z); faces.push([-(b.z - a.z) / l, (b.x - a.x) / l]); } for (let a = 0; a < 3.2; a += 0.1) assert.ok(Math.max(...faces.map(([x, z]) => Math.abs(x * Math.cos(a) + z * Math.sin(a)))) > 0.7);
    const lo = Math.min(...C.map((q) => q.y)), hi = Math.max(...C.map((q) => q.y)), R = Math.max(...C.map((q) => Math.hypot(q.x, q.z))); let worst = 0, all = 0, cut = 0; const wide = [];
    for (let y = y0; y < y1; y++) { const j = (y - y0) / (y1 - y0), h = lo + j * (hi - lo), edge = j < KINK ? w0 + (w1 - w0) * j / KINK : w1 + (TIP - w1) * (j - KINK) / (1 - KINK); let w = 0; for (let x = x0; x < x1; x++) if (on(x, y)) { const o = Math.abs((x + 0.5 - (x0 + x1) / 2) / (x1 - x0) * 2); all++; if (o > edge) cut++; w = Math.max(w, o * R); } wide.push([h, w]); if (h > SPRUCE.BASE) worst = Math.max(worst, w - spruceRadius(Math.min(h, SPRUCE.TOP - 0.3))); }
    assert.ok(worst < 0.5, `${worst.toFixed(2)} m outside`); assert.ok(cut / all < 0.015, `${(cut / all * 100).toFixed(1)}% of the needles lost with the empty corners`);
    // slim at the top, wide at the foot, and its edge goes in and out all the way: eight stacked cones turn 16 times
    const at = (a, b) => { const v = wide.filter(([h]) => h > a && h < b).map(([, w]) => w); return v.reduce((t, w) => t + w, 0) / v.length; }; assert.ok(at(11, 12) < 0.55 && at(3, 5) > 1.1 && at(3, 5) < SPRUCE.R, `${at(11, 12).toFixed(2)} m, ${at(3, 5).toFixed(2)} m`);
    let turns = 0; for (let i = 2; i < wide.length; i++) if ((wide[i][1] - wide[i - 1][1]) * (wide[i - 1][1] - wide[i - 2][1]) < 0) turns++; assert.ok(turns > 25, `${turns} turns`);
  }
  for (let x = x0; x < x1; x++) assert.ok(!on(x, y0) && !on(x, y1 - 1)); for (let y = y0; y < y1; y++) assert.ok(!on(x0, y) && !on(x1 - 1, y));
  // the near one: whorls you can look up into, and no whorl where it stands against the sky
  const H = verts(G.coniferHero).filter((q) => q.k === 1), whorls = H.filter((q) => q.v < 0.5), top = H.filter((q) => q.v > 0.5);
  assert.ok(Math.max(...whorls.map((q) => q.y)) < SPRUCE.TOP - 2 && Math.max(...top.map((q) => q.y)) > SPRUCE.TOP - 0.1 && Math.min(...top.map((q) => q.y)) < Math.max(...whorls.map((q) => q.y)) - 1, 'the two overlap');
});

test('a spruce ends in one point: its cards meet at the tip, and the painted top is slim however small it is drawn', () => {
  // (they stood 0.3 m beside each other all the way up: two to four sticks on a flat top against the sky)
  for (const pines of [false, true]) { const G = treeGeometries(pines); for (const k of ['coniferHero', 'conifer', 'coniferLo']) { const C = verts(G[k]).filter((q) => q.k === 1 && q.v > 0.5), hi = Math.max(...C.map((q) => q.y)), tip = C.filter((q) => q.y > hi - 1e-4);
    if (pines && k === 'coniferHero') continue;   // (its top is a tuft)
    for (let i = 0; i < tip.length; i++) { const twin = tip.find((q) => Math.abs(q.x + tip[i].x) < 1e-5 && Math.abs(q.z + tip[i].z) < 1e-5); assert.ok(twin, `${k}: a card's tip isn't over the stem`); } } }
  const L = foliageLevels(false);
  for (let l = 0; l < 4; l++) { const n = L[l].width, px = L[l].data, [x0, y0, x1, y1] = FOL.BURST.map((v) => v * n), half = (j) => { const y = Math.floor(y0 + j * (y1 - y0)); let w = 0; for (let x = x0; x < x1; x++) if (px[(y * n + x) * 4 + 3] >= FOL.CUT * 255) w = Math.max(w, Math.abs(x + 0.5 - (x0 + x1) / 2)); return w / ((x1 - x0) / 2); };
    const mean = (a, b) => { let t = 0; for (let i = 0; i < 12; i++) t += half(a + (b - a) * (i + 0.5) / 12) / 12; return t; }, W = [mean(0.94, 0.965), mean(0.88, 0.94), mean(0.76, 0.88), mean(0.6, 0.76)];
    assert.ok(W[0] < 0.115 && W[0] < W[1] * 0.85 && W[1] < W[2] * 0.85 && W[2] < W[3], `level ${l}: ${W.map((v) => v.toFixed(3)).join(' ')}`); }
});

test('the texture changes with the kind of conifer: only its last part, the same however it came to be painted', () => {
  const S = foliageLevels(false), P = foliageLevels(true, S), P2 = foliageLevels(true); for (let l = 0; l < FOL.LEVELS; l++) assert.deepEqual(P[l].data, P2[l].data, `level ${l}`);
  for (let l = 0; l < 5; l++) { const m = S[l].width; for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { if (x >= m * 0.75 && y >= m / 2) continue; const k = (y * m + x) * 4; if (S[l].data[k] !== P[l].data[k] || S[l].data[k + 3] !== P[l].data[k + 3]) assert.fail(`level ${l} at ${x}, ${y}`); } }
  const a = foliageTexture(false); assert.equal(FOL_U.value, a); const b = foliageTexture(true); assert.ok(FOL_U.value === b && a !== b); assert.equal(foliageTexture(false), a, 'painted once');
  // a hanging needle is written as the line it lies on
  for (let q = -3.1; q < 3.1; q += 0.1) { const s = needleSin(lineB(q)), c = Math.sqrt(Math.max(0, 1 - s * s)); assert.ok(Math.abs(s * Math.cos(q) - c * Math.sin(q)) < 1e-6, `${q}`); }
});

// ---- the desert's juniper (src/foliage.js juniperTree) ----
const DES = () => treeGeometries(false, true), cardsOf = (g) => verts(g).filter((q) => q.k === 1), barkOf = (g) => verts(g).filter((q) => q.k === -5);
test('a juniper stands on the ground on several stems, its plumes down to the ground, inside the outline its shade and the camera go by', () => {
  const G = DES(), S = treeGeometries(false, false); assert.equal(DES(), G, 'made once'); assert.deepEqual(Object.keys(G), Object.keys(S)); for (const k of ['coniferHero', 'conifer', 'coniferLo', 'coniferFar', 'broadFar']) assert.equal(G[k], S[k]);
  assert.ok(tris(G.broadHero) <= tris(S.broadHero) + 10 && tris(G.broad) <= 88 && tris(G.broadLo) <= tris(S.broadLo), 'as light as the trees it stands in for');
  // where the ground is: sunk by SINK, as src/forest.js plants it
  assert.equal(JUNIPER.FOOT, JUNIPER.SINK); const C = cardsOf(G.broadHero), ys = C.map((q) => q.y).sort((a, b) => a - b);
  assert.ok(ys[0] < JUNIPER.FOOT + 0.4 && ys[0] > JUNIPER.FOOT - 0.6, `lowest plume ${ys[0]}`); assert.ok(Math.abs(ys.at(-1) - (LEAFY.C[1] + LEAFY.R[1])) < 0.6, `top ${ys.at(-1)}`);
  const out = C.filter((q) => ((q.x / (LEAFY.R[0] + 0.45)) ** 2 + (q.z / (LEAFY.R[2] + 0.45)) ** 2 + ((q.y - LEAFY.C[1]) / (LEAFY.R[1] + 0.45)) ** 2) > 1).length / C.length; assert.ok(out < 0.1, `${out} of it outside`);
  // wider low down than up high: not a ball on a stick
  const wide = (a, b) => Math.max(...C.filter((q) => q.y >= a && q.y < b).map((q) => Math.hypot(q.x, q.z))); assert.ok(wide(4, 6) > wide(7.8, 9) * 1.4);
  // the stems: from under the ground at one foot, apart by their elbows
  const B = barkOf(G.broadHero); assert.ok(Math.min(...B.map((q) => q.y)) === 0, 'and on down, for one that stands as tall as a broadleaf'); const at = (y) => B.filter((q) => Math.abs(q.y - y) < 1e-3);
  assert.ok(Math.max(...at(JUNIPER.FOOT - 0.5).map((q) => Math.hypot(q.x, q.z))) < 0.25); for (const [x, y, z] of JUNIPER.STEMS) assert.ok(at(y).some((q) => Math.hypot(q.x - x, q.z - z) < 0.12), 'an elbow'); assert.equal(JUNIPER.STEMS.length, 4);
});

test('desert parks have scaly sprays where the leaves were and everything else as it was, however the texture came about', () => {
  const S = foliageLevels(false), D = foliageLevels(false, S, true), D2 = foliageLevels(false, null, true), back = foliageLevels(false, D, false); for (let l = 0; l < FOL.LEVELS; l++) { assert.deepEqual(D[l].data, D2[l].data); assert.deepEqual(back[l].data, S[l].data); }
  const n = FOL.SIZE; let same = 0, all = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = (y * n + x) * 4, eq = S[0].data[k] === D[0].data[k] && S[0].data[k + 3] === D[0].data[k + 3]; if (x < n / 2 && y >= n / 2) { all++; same += eq; } else if (!eq) assert.fail(`${x}, ${y}`); }
  assert.ok(same / all < 0.75, 'other leaves'); const c = coverOf(D[0].data, n, [0, n / 2, n / 2, n]); assert.ok(c > 0.27 && c < 0.45, `cover ${c}: neither bare nor a disc`);
  const t = foliageTexture(false, true); assert.equal(FOL_U.value, t); assert.notEqual(foliageTexture(false, false), t); assert.equal(foliageTexture(false, true), t); foliageTexture(false, false);
});

test('junipers are for the driest parks alone, near and far', () => {
  const park = (dry) => ({ dryAt: () => dry, frame: { lat0: 34.87, lon0: -111.76 }, terrain: { has: () => true, ground: () => 1300 }, forest: { meshes: [{}, {}, {}, {}] }, tileBounds: () => [0, 1, 0, 1] });
  try {
    for (const [dry, want] of [[1, true], [0.75, true], [0.66, false], [0.3, false], [0, false]]) {
      const w = park(dry); World.prototype.chooseConifer.call(w, {}); assert.equal(CONIFER.desert, want, `${dry}`); const G = treeGeometries(); assert.equal(w.forest.meshes[1].geometry, G.broadHero); assert.equal(w.forest.meshes[3].geometry, G.broad); assert.equal(G.broadHero === treeGeometries(CONIFER.pine, true).broadHero, want);
    }
  } finally { CONIFER.pine = CONIFER.desert = false; foliageTexture(false, false); }
  const vs = (desert) => { const L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }, m = spireMaterial({ value: [1, 1] }, desert); m.onBeforeCompile(sh); return [sh.vertexShader, m.customProgramCacheKey()]; };
  const [a, ka] = vs(true), [b, kb] = vs(false); assert.ok(a.includes(`vec3(${LEAF.JUNIPER})`) && !b.includes(`vec3(${LEAF.JUNIPER})`)); assert.notEqual(ka, kb); assert.ok(LEAF.JUNIPER[1] / LEAF.JUNIPER[0] < 1.2, 'olive, not green');
});
