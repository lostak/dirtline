// Pines where pines grow, spruce where spruce does (src/woods.js PINES), and the pine itself (src/foliage.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pinesAt, PINES } from '../src/woods.js';
import { Leaves, PINE, pineRadius, SPRUCE, CONIFER, inCrown, FOL } from '../src/foliage.js';
import { CROWN } from '../src/treeshade.js';
import { spireGeometry, cardOf } from '../src/farforest.js';
import { CARD, paintCards } from '../src/farpaint.js';
const { treeGeometries, World } = await import('../src/world.js');

const spot = (id) => { const j = JSON.parse(readFileSync(new URL(`../data/spots/${id}.json`, import.meta.url))); return [j.lat, j.lon]; };
const verts = (g) => { const p = g.attributes.position.array, f = g.attributes.aFol.array, n = g.attributes.normal.array, o = []; for (let i = 0; i < p.length / 3; i++) o.push({ x: p[i * 3], y: p[i * 3 + 1], z: p[i * 3 + 2], u: f[i * 3], v: f[i * 3 + 1], k: f[i * 3 + 2], ny: n[i * 3 + 1] }); return o; };
const tris = (g) => g.attributes.position.count / 3;

test('each park has the conifer that grows there', () => {
  // [park, height of its start (m), read from the game]
  for (const [id, y] of [['bend', 1191], ['northstar', 1940], ['mammoth', 2992], ['finale', 229], ['rotorua', 300], ['bentonville', 380], ['sedona', 1325], ['moab', 1408], ['fruita', 1481]]) assert.ok(pinesAt(...spot(id), y), `${id}: pines`);
  for (const [id, y] of [['pisgah', 1136], ['bigsky', 2294], ['trestle', 2767], ['keystone', 2844], ['crestedbutte', 2864], ['steamboat', 2102], ['parkcity', 2121], ['angelfire', 2563], ['sunvalley', 2225],
    ['whistler', 700], ['squamish', 100], ['northshore', 300], ['silverstar', 1600], ['kickinghorse', 1300], ['sunpeaks', 1250], ['snowshoe', 1450], ['killington', 700], ['kingdom', 400], ['mtstanne', 200],
    ['morzine', 1000], ['chatel', 1200], ['livigno', 1850], ['leogang', 800], ['saalbach', 1000], ['les2alpes', 1650], ['lenzerheide', 1500], ['winterberg', 700], ['fortwilliam', 100], ['thredbo', 1370], ['derby', 200], ['queenstown', 400]]) assert.equal(pinesAt(...spot(id), y), null, `${id}: spruce or fir`);
  assert.ok(pinesAt(39.6, -105.6, 1900) && !pinesAt(39.6, -105.6, 2700), 'Colorado: ponderosa in the foothills, spruce above');
  for (const P of PINES) assert.ok(P.broad >= 0 && P.broad <= 1 && P.box[0] < P.box[1] && P.box[2] < P.box[3], P.id);
});

test('the pine: a long bare trunk, an open round-headed crown, inside its outline', () => {
  const G = treeGeometries(true);
  for (const k of ['coniferHero', 'conifer', 'coniferLo']) {
    const V = verts(G[k]).filter((q) => q.k === 1), low = Math.min(...V.map((q) => q.y)), top = Math.max(...V.map((q) => q.y));
    assert.ok(low > PINE.BASE - 1.2 && low > SPRUCE.BASE + 1.2, `${k}: needles from ${low.toFixed(1)} m`); assert.ok(top <= PINE.TOP + 0.1 && top > PINE.TOP - 1, `${k}: ${top.toFixed(2)} m tall`);
    const far = V.map((q) => Math.hypot(q.x, q.z) - Math.max(0.5, pineRadius(Math.max(PINE.BASE, Math.min(PINE.TOP, q.y)))) * 1.15).sort((a, b) => a - b); assert.ok(far[Math.floor(far.length * 0.9)] < (k === 'coniferLo' ? 0.75 : 0.55), `${k}: ${far[Math.floor(far.length * 0.9)].toFixed(2)} m outside`);
    // needles are cut from the needle strip, never from the leaves below it
    assert.ok(V.every((q) => q.v > 0 && q.v < FOL.NEEDLE[3])); assert.ok(V.filter((q) => q.ny > 0).length > V.length * 0.6, 'lit from above');
    assert.ok(verts(G[k]).every((q) => Number.isFinite(q.x + q.y + q.z + q.u + q.v)));
  }
  assert.ok(pineRadius(9) > pineRadius(12) * 1.8 && pineRadius(8) > pineRadius(PINE.BASE), 'widest in the upper half'); assert.equal(pineRadius(PINE.BASE - 0.1), 0); assert.equal(pineRadius(PINE.TOP + 0.1), 0);
  // a tuft is a round burst, not a flat-bottomed tent: from every side its boughs' tips end at many heights, above and below its heart
  for (let i = 0; i < 12; i++) {
    const L = new Leaves(); L.tuft(6, [0, 9, 0], 1, 1, i, [0, 0, 0], [1, 1, 1], [0, 7, 0], i);
    const tips = verts(L.geometry()).filter((q) => q.v > 0.4).map((q) => q.y).sort((a, b) => a - b); assert.equal(tips.length, 12);
    assert.ok(tips[0] < 9 && tips[11] > 9.6 && tips[11] - tips[0] > 1, `tuft ${i}: ${tips[0].toFixed(2)} to ${tips[11].toFixed(2)}`); let same = 0; for (let k = 1; k < 12; k++) if (tips[k] - tips[k - 1] < 0.01) same++; assert.ok(same < 4, `tuft ${i}: a level rim`);
  }
});

test('pines cost no more than the spruces they replace, and take their places', () => {
  const S = treeGeometries(false), P = treeGeometries(true);
  for (const k of ['coniferHero', 'conifer', 'coniferLo']) assert.ok(tris(P[k]) <= tris(S[k]), `${k}: ${tris(P[k])} triangles, spruce ${tris(S[k])}`);
  assert.ok(tris(P.coniferFar) <= 6); assert.deepEqual(Object.keys(P), Object.keys(S)); for (const k of ['broadHero', 'broad', 'broadLo', 'broadFar']) assert.equal(P[k], S[k]);
  assert.equal(treeGeometries(true), P, 'made once');
});

test('a park settles on its conifer once, before planting: the forest, the camera and the shade follow', () => {
  const park = (lat, lon, y, has = true) => ({ frame: { lat0: lat, lon0: lon }, terrain: { has: () => has, ground: (x) => (x === 0 ? y : y + 5000) }, forest: { meshes: [{}, {}, {}, {}] }, tileBounds: () => [100, 200, 100, 200] });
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
  assert.equal(row(0) + row(Math.floor(CARD.PX * 0.2)), 0, 'a bare stem under the crown'); assert.ok(row(Math.floor(CARD.PX * 0.6)) > CARD.PX * 0.5);
});
