import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SLAB, PLACES, SLAB_U, SLAB_HUE, SLAB_PARS, SLAB_MAP, SLAB_TRAIL, slabsAt, setSlabs, rag, slabAt, BED, comesOut, bedrock } from '../src/slab.js';
import { FEATURED } from '../src/spots.js';
import { World } from '../src/world.js';
import { wetSurface } from '../src/bike.js';
import { kick } from '../src/fx.js';
import { WET } from '../src/rain.js';
import { SLICK, HOLES, stoneAt, paintSlick, slickPieces } from '../src/slick-paint.js';
import { rocky, sureAt, SLICK_PARS, SLAB_JUMP } from '../src/slab.js';
import { slickTexture, rockTexture } from '../src/sward.js';

const spot = (id) => { const s = FEATURED.find((x) => x.id === id); return slabsAt(s.lat, s.lon); };
const share = (n = 160, step = 5.3) => { let k = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (slabAt(3000 + i * step, -900 + j * step) > 0.5) k++; return k / n / n; };

test('sandstone where there is slickrock, granite where there are slabs, and plain ground elsewhere', () => {
  for (const id of ['moab', 'sedona', 'fruita']) assert.equal(spot(id).kind, 'sand', id);
  for (const id of ['squamish', 'whistler', 'northshore', 'northstar', 'mammoth', 'derby']) assert.equal(spot(id).kind, 'granite', id);
  for (const id of ['livigno', 'saalbach', 'killington', 'rotorua', 'bentonville', 'leogang', 'morzine', 'finale']) assert.equal(spot(id), null, id);
  assert.deepEqual(PLACES.filter((p) => p.dash).length, 1); assert.ok(spot('moab').dash, 'only Moab paints dashes');
});

test('as much of the ground is rock as the place says, in patches you ride over for metres', () => {
  for (const p of PLACES) { setSlabs(p); const s = share(); assert.ok(Math.abs(s - p.much) < 0.09, `${p.box}: ${s.toFixed(2)} for ${p.much}`); }
  setSlabs(spot('moab')); let runs = 0, on = 0, was = false; for (let x = 0; x < 6000; x += 0.5) { const r = slabAt(x, 77) > 0.5; if (r) on++; if (r && !was) runs++; was = r; }
  const mean = on * 0.5 / runs; assert.ok(mean > 5 && mean < 40, `${mean.toFixed(1)} m a slab`);
  setSlabs(null); assert.equal(share(20), 0);
});

test('it is the same rock every time, ends in half a metre or two, and lies under the forest floor in the woods', () => {
  setSlabs(spot('squamish')); assert.equal(slabAt(123.4, -56.7), slabAt(123.4, -56.7)); let most = 0;
  for (let x = 0; x < 800; x += 0.1) most = Math.max(most, Math.abs(slabAt(x + 0.1, 40) - slabAt(x, 40))); assert.ok(most < 0.5, `${most}`);
  for (let x = 0; x < 800; x += 7) { assert.equal(slabAt(x, 40, 1), 0); assert.ok(slabAt(x, 40, 0.5) <= 0.5); } setSlabs(null);
});

test('its edge has bays in it, and there is as much rock as without them', () => {
  // along lines across the edges: how often rock begins or ends, moved and not
  let flips = 0, plain = 0, much = 0, was = 0, n = 0; const T = 0; for (let l = 0; l < 60; l++) { let a = null, b = null; for (let s = 0; s < 40; s += 0.1) { const v = (s - 20) * 0.006 * (l % 2 ? 1 : -1), x = l * 31.7 + s, z = l * 17.3, m = rag(v, x, z) > T, p = v > T; if (a !== null) { flips += m !== a; plain += p !== b; } a = m; b = p; much += m; was += p; n++; } }
  assert.ok(flips > plain * 1.8, `${flips} against ${plain}`); assert.ok(Math.abs(much - was) / n < 0.03); assert.equal(rag(SLAB.RAG[0] + 0.01, 3, 4), SLAB.RAG[0] + 0.01, 'far from it nothing moves');
  assert.ok(SLAB_PARS.includes(`p * ${SLAB.RAG[1].toFixed(3)}`) && SLAB_PARS.includes(SLAB.RAG[2].toFixed(3)));
});

test('the shaders read the same numbers as the twin, in the ground and on the trail', () => {
  assert.ok(SLAB_PARS.includes(`p * ${SLAB.PER_M[0].toFixed(3)}`) && SLAB_PARS.includes(`p * ${SLAB.PER_M[1].toFixed(3)}`) && SLAB_PARS.includes(SLAB.MIX.toFixed(3)));
  setSlabs(spot('moab')); assert.ok(SLAB_U.value[0] < 1 && SLAB_U.value[1] === 0 && SLAB_U.value[2] === 1); assert.ok(SLAB_HUE.value[0] > SLAB_HUE.value[2] * 1.5, 'orange'); setSlabs(spot('squamish')); assert.equal(SLAB_U.value[1], 1); assert.equal(SLAB_U.value[2], 0);
  setSlabs(null); assert.ok(SLAB_U.value[0] > 1, 'off: one test of a uniform is all it costs');
  const src = readFileSync(new URL('../src/world.js', import.meta.url), 'utf8'); assert.ok(src.includes('${LITTER_MAP}${ASH_MAP}${SLAB_MAP}') && src.includes('${SLAB_TRAIL') && src.split('sh.uniforms.slabK = SLAB_U; sh.uniforms.slabHue = SLAB_HUE;').length === 4 && src.includes('sh.uniforms.rockMap'), 'ground, trail and jumps');
  assert.ok(!/sin\(dot\([^)]*\)\) \* 43758/.test(SLAB_PARS + SLAB_MAP + SLAB_TRAIL), 'no sine hash');
});

test('tyres find rock there: grip, less drag, no dust; not on a jump, a road, a track, in the woods or under snow', () => {
  setSlabs(spot('moab')); let x = 0; while (slabAt(x, 10) < 0.99) x += 1;
  const trail = { width: 1.3, kind: 'mtb', tech: 0.5 }, w = Object.assign(Object.create(World.prototype), { water: { lakeAt: () => null }, roads: { at: () => null }, index: { nearest: () => ({ dist: 0.2, dir: 1, x, z: 10, trail }) }, features: null, detail: null, canopyAt: () => 0 }), was = WET[3]; WET[3] = 0;
  const s = w.surface(x, 10); assert.ok(s.slab && s.onTrail && s.paved && s.grip === SLAB.GRIP.SAND && s.roll < 0.014 && s.rough < 0.2); assert.equal(kick({ speed: 9, ...s, grounded: true }).rate, 0); assert.ok(wetSurface(s, 1).grip > wetSurface({ ...s, paved: false, rough: 0.6 }, 1).grip);
  trail.kind = 'track'; assert.ok(!w.surface(x, 10).slab); trail.kind = 'mtb';
  w.features = { height: () => 0.5, at: () => [] }; assert.ok(!w.surface(x, 10).slab); w.features = null; w.canopyAt = () => 1; assert.ok(!w.surface(x, 10).slab); w.canopyAt = () => 0;
  WET[3] = 1; assert.ok(!w.surface(x, 10).slab); WET[3] = was; let y = x; while (slabAt(y, 10) > 0) y += 1; assert.ok(!w.surface(y, 10).slab); setSlabs(null); assert.ok(!w.surface(x, 10).slab);
});

test('granite comes out on knolls and steep ground, not on a valley floor or in a hollow; no rock shows through a green meadow', () => {
  const hill = (sl) => [0, sl * BED.AT, -sl * BED.AT, 0, 0], knoll = (h) => [0, -h, -h, -h, -h], grey = [150, 146, 138], green = [94, 122, 60], pale = [166, 171, 152];
  assert.equal(comesOut(hill(0), grey, true), 0); assert.equal(comesOut(hill(0.1), grey, true), 0); assert.ok(comesOut(hill(0.27), grey, true) > 0.4); assert.equal(comesOut(hill(0.5), grey, true), 1);
  assert.equal(comesOut(knoll(1), grey, true), 1); assert.equal(comesOut(knoll(-1), grey, true), 0); assert.equal(comesOut(hill(0.5).map((v, i) => v + (i ? 1 : 0)), grey, true), 0, 'a gully on a steep hill');
  assert.equal(comesOut(hill(0), [186, 120, 84], false), 1, 'slickrock lies flat as well'); assert.equal(comesOut(hill(0), green, false), 0, 'a lawn at Moab'); assert.equal(comesOut(hill(0.5), green, true), 0); assert.equal(comesOut(hill(0.5), pale, true), 1, 'dry grass is no meadow'); assert.equal(comesOut(hill(0.5), null, true), 1, 'no photo yet');
});

test('the map of it round the rider: right all round as he rides on, the same for tyres and picture, cheap, and off where there is no rock', () => {
  setSlabs(null); let asked = 0; const flatThenHill = (x) => (asked++, x > 0 ? 0.6 * x : 0), grey = () => [150, 146, 138]; bedrock.update(0, 0, flatThenHill, grey); assert.equal(asked, 0); assert.equal(bedrock.at(5, 5), 1);
  setSlabs(spot('squamish')); assert.equal(bedrock.at(-60, 0), 1, 'not looked at yet: as before'); bedrock.update(0, 0, flatThenHill, grey);
  const right = (cx, cz) => { for (let x = -130; x <= 130; x += 13) for (let z = -130; z <= 130; z += 26) { const X = cx + x, Z = cz + z; if (Math.abs(X) < 20) continue; assert.equal(bedrock.at(X, Z), X > 0 ? 1 : 0, `${X}, ${Z} from ${cx}, ${cz}`); } };
  right(0, 0); asked = 0; bedrock.update(0, 0, flatThenHill, grey); assert.equal(asked, BED.TICK * 5, 'a few cells a frame after that');
  // 15 m/s, 60 frames a second, a kilometre of it along the foot of the hill and into it
  for (let i = 0; i < 4000; i++) { bedrock.update(i * 0.05, i * 0.24, flatThenHill, grey); if (i % 800 === 799) right(i * 0.05, i * 0.24); }
  // rock only where it says so, and there as much of it as ever
  let flat = 0, steep = 0, n = 0; for (let x = 25; x < 125; x += 2.3) for (let z = -120; z < 120; z += 2.3) { n++; if (slabAt(200 + x - 75, 960 + z) > 0.5) steep++; } setSlabs(null); setSlabs(spot('squamish')); bedrock.update(-200, 0, flatThenHill, grey); for (let x = -120; x < 120; x += 2.3) for (let z = -120; z < 120; z += 2.3) if (slabAt(-200 + x, z) > 0.5) flat++;
  assert.equal(flat, 0); assert.ok(steep / n > 0.08, `${steep / n}`);
  // blended between cells as the texture blends it, across the seam where it wraps round
  bedrock.px.fill(0); bedrock.px[0] = 153; bedrock.px[BED.N - 1] = 51; const N = BED.N * BED.CELL; for (const [x, v] of [[2.5, 1], [0, 2 / 3], [-2.5, 1 / 3], [N, 2 / 3], [5, 0.5]]) assert.ok(Math.abs(bedrock.at(x, 2.5) - v) < 1e-9, `${x}: ${bedrock.at(x, 2.5)}`);
  const t = bedrock.U.value; assert.equal(t.wrapS, t.wrapT); assert.equal(t.image.width, BED.N); bedrock.all(); for (let k = 0; k < N; k++) assert.equal(t.image.data[k * 2], bedrock.px[k]); assert.ok(SLAB_PARS.includes(`p * ${(1 / N).toFixed(6)}`) && SLAB_PARS.includes(BED.DROP.toFixed(3)) && SLAB_PARS.includes(BED.SURE.toFixed(3))); setSlabs(null);
  // photo and ground that are not there yet: no rock, and it comes when they do
  setSlabs(spot('squamish')); bedrock.update(0, 0, () => null, () => null); assert.equal(bedrock.at(60, 0), 0); for (let i = 0; i < Math.ceil(BED.N ** 2 / BED.TICK); i++) bedrock.update(0, 0, flatThenHill, () => null); right(0, 0); setSlabs(null);
});

test('slickrock is painted as it lies: a half on average, level on the whole, layered, with sand in level potholes, and it tiles', () => {
  const N = 256, px = paintSlick(N), at = (x, y, c) => px[(((y % N) + N) % N * N + ((x % N) + N) % N) * 4 + c], n = N * N; const sum = [0, 0, 0, 0]; for (let i = 0; i < n * 4; i++) sum[i & 3] += px[i];
  assert.ok(Math.abs(sum[0] / n - 127.5) < 1.5, `tone ${sum[0] / n}`); assert.ok(Math.abs(sum[2] / n - 128) < 1.5 && Math.abs(sum[3] / n - 128) < 1.5, 'no lean on the whole'); assert.ok(sum[1] / n / 255 > 0.004 && sum[1] / n / 255 < 0.05, `floor ${sum[1] / n / 255}`);
  // the seam is no rougher than anywhere else
  const jump = (c, x) => { let s = 0; for (let y = 0; y < N; y++) s += Math.abs(at(x, y, c) - at(x - 1, y, c)); return s / N; }, inside = [40, 90, 150, 210].map((x) => jump(2, x)); assert.ok(jump(2, 0) < Math.max(...inside) * 1.4, 'across'); const down = (y) => { let s = 0; for (let x = 0; x < N; x++) s += Math.abs(at(x, y, 3) - at(x, y - 1, 3)); return s / N; }; assert.ok(down(0) < Math.max(...[40, 90, 150, 210].map(down)) * 1.4, 'up');
  // a pothole's floor is lower than its rim and level; the slopes are those of its heights
  const o = {}; for (const [x, y, r] of HOLES) { stoneAt(x, y, o); const h0 = o.h; assert.ok(o.g > 0.95, 'sand in the middle'); let rim = 0; for (let k = 0; k < 8; k++) { stoneAt(((x + Math.cos(k * 0.785) * r * 1.6 / SLICK.M) % 1 + 1) % 1, ((y + Math.sin(k * 0.785) * r * 1.6 / SLICK.M) % 1 + 1) % 1, o); rim += o.h / 8; } assert.ok(rim - h0 > 0.02, `${rim - h0} m deep`); const X = Math.round(x * N), Y = Math.round(y * N); assert.ok(Math.abs(at(X, Y, 2) - 128) < 14 && Math.abs(at(X, Y, 3) - 128) < 14, 'level'); }
  // painted in pieces, it is the same picture
  let r; const it = slickPieces(64); let pieces = 0; do { r = it.next(); pieces++; } while (!r.done); assert.deepEqual(r.value, paintSlick(64)); assert.ok(pieces > 4);
  // what stands in until it is painted is its mean: nothing changes colour, nothing leans
  assert.deepEqual([...slickTexture().image.data.slice(0, 4)], [128, 0, 128, 128]); assert.notEqual(slickTexture(), rockTexture());
  assert.ok(SLICK_PARS.includes((1 / SLICK.M).toFixed(5)) && SLAB_PARS.includes((SLICK.MOST / 127).toFixed(6)) && SLAB_JUMP.includes('slickStone('));
});

test('a trail the map says is rock, or that is called so, runs on rock all along, woods or not; its jumps are humps of it', () => {
  for (const [t, is] of [[{ name: 'Slickrock', tags: { surface: 'ground' } }, 1], [{ name: 'Slick Rock Alternate' }, 1], [{ tags: { surface: 'bare_rock' } }, 1], [{ tags: { surface: 'rock/sand' } }, 1], [{ name: 'The Doo Bop Slab' }, 1], [{ name: 'Rock Garden' }, 0], [{ name: 'Slabtown Road' }, 0], [{ tags: { surface: 'ground' } }, 0], [{ kind: 'track', tags: { surface: 'rock' } }, 0], [null, 0]]) assert.equal(rocky(t), !!is, JSON.stringify(t));
  assert.equal(sureAt(0), 1); assert.equal(sureAt(BED.NEAR[1]), 0); assert.equal(sureAt(Infinity), 0);
  for (const id of ['moab', 'squamish']) {
    setSlabs(null); setSlabs(spot(id)); const on = (z) => { let k = 0, n = 0; for (let x = -100; x <= 100; x += 1.7) { n++; if (slabAt(x, z, 0.9) > 0.5) k++; } return k / n; }, flat = () => 0, grey = () => [186, 120, 84];
    bedrock.update(0, 0, flat, grey); assert.equal(on(3), 0, 'forest floor'); setSlabs(null); setSlabs(spot(id)); bedrock.update(0, 0, flat, grey, (x, z) => Math.abs(z)); const along = [-4, -2, 0, 2, 4].map(on); assert.ok(along.reduce((a, b) => a + b) / 5 > 0.8 && Math.min(...along) > 0.7, `${id}: ${along} on it`); assert.equal(on(40), 0, 'and as ever beside it');
  }
  setSlabs(null); setSlabs(spot('moab')); const slick = { id: 'way/1', name: 'Slickrock', kind: 'mtb' }, dirt = { id: 'way/2', name: 'Dirt', kind: 'mtb' }, near = (t) => (x, z, m, f) => (f && !f(t) ? null : { dist: 0.5, dir: 1, x, z, trail: t });
  const w = (t) => Object.assign(Object.create(World.prototype), { slabs: spot('moab'), water: { lakeAt: () => null }, roads: { at: () => null }, index: { trails: [slick, dirt], nearest: near(t) }, features: { height: () => 0.5, at: () => [] }, detail: null, canopyAt: () => 0 }), was = WET[3]; WET[3] = 0;
  assert.ok(w(slick).ofStone({ trail: 'way/1' })); assert.ok(!w(slick).ofStone({ trail: 'way/2' })); assert.equal(w(slick).bareRock(0, 0), 1); assert.equal(w(dirt).bareRock(0, 0), 0, 'a dirt jump is dirt'); assert.ok(!Object.assign(w(slick), { slabs: null }).ofStone({ trail: 'way/1' }), 'no bare rock in this park'); WET[3] = was; setSlabs(null);
});

test('the strip cleared for a trail through the woods has no bare granite beside it either: the ground goes by the woods the tyres go by', () => {
  setSlabs(null); setSlabs(spot('derby')); const hill = (x) => 0.6 * x, grey = () => [150, 146, 138], woods = (x) => (x < 0 ? 0.9 : undefined), B = bedrock.both, N = BED.N, cell = (x, z) => (((Math.floor(z / BED.CELL) % N) + N) % N * N + ((Math.floor(x / BED.CELL) % N) + N) % N) * 2;
  bedrock.update(0, 0, hill, grey, null, woods); assert.equal(bedrock.U.value.image.data, B); assert.equal(bedrock.U.value.image.data.length, N * N * 2);
  for (const z of [-90, 3, 71]) { assert.equal(B[cell(-60, z) + 1], Math.round(0.9 * 255)); assert.equal(B[cell(60, z) + 1], 0, 'not known yet: none'); assert.equal(B[cell(-60, z)], B[cell(60, z)], 'how likely rock is, is another thing'); }
  // they fill up as the woods do, and go with the place
  for (let i = 0; i < Math.ceil(N * N / BED.TICK); i++) bedrock.update(0, 0, hill, grey, null, () => 0.5); assert.equal(B[cell(60, 3) + 1], 128); setSlabs(null); assert.ok(B.every((v, k) => k % 2 === 0 || v === 0));
  assert.match(SLAB_PARS, /vec2 seen = texture2D\(bedMap[^;]*\)\.rg;.*slabWood = seen\.g;/); assert.match(SLAB_MAP, /1\.0 - max\(duffK, slabWood\) \* \(1\.0 - slabSwept\)/);
});
