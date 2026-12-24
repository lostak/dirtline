import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SLAB, PLACES, SLAB_U, SLAB_HUE, SLAB_PARS, SLAB_MAP, SLAB_TRAIL, slabsAt, setSlabs, slabAt, BED, comesOut, bedrock } from '../src/slab.js';
import { FEATURED } from '../src/spots.js';
import { World } from '../src/world.js';
import { wetSurface } from '../src/bike.js';
import { kick } from '../src/fx.js';
import { WET } from '../src/rain.js';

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
  for (let x = 0; x < 800; x += 0.1) most = Math.max(most, Math.abs(slabAt(x + 0.1, 40) - slabAt(x, 40))); assert.ok(most < 0.3, `${most}`);
  for (let x = 0; x < 800; x += 7) { assert.equal(slabAt(x, 40, 1), 0); assert.ok(slabAt(x, 40, 0.5) <= 0.5); } setSlabs(null);
});

test('the shaders read the same numbers as the twin, in the ground and on the trail', () => {
  assert.ok(SLAB_PARS.includes(`p * ${SLAB.PER_M[0].toFixed(3)}`) && SLAB_PARS.includes(`p * ${SLAB.PER_M[1].toFixed(3)}`) && SLAB_PARS.includes(SLAB.MIX.toFixed(3)));
  setSlabs(spot('moab')); assert.ok(SLAB_U.value[0] < 1 && SLAB_U.value[1] === 0 && SLAB_U.value[2] === 1); assert.ok(SLAB_HUE.value[0] > SLAB_HUE.value[2] * 1.5, 'orange'); setSlabs(spot('squamish')); assert.equal(SLAB_U.value[1], 1); assert.equal(SLAB_U.value[2], 0);
  setSlabs(null); assert.ok(SLAB_U.value[0] > 1, 'off: one test of a uniform is all it costs');
  const src = readFileSync(new URL('../src/world.js', import.meta.url), 'utf8'); assert.ok(src.includes('${LITTER_MAP}${SLAB_MAP}') && src.includes('${SLAB_TRAIL') && src.split('sh.uniforms.slabK = SLAB_U; sh.uniforms.slabHue = SLAB_HUE;').length === 3 && src.includes('sh.uniforms.rockMap'), 'ground and trail both');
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
  bedrock.px.fill(0); bedrock.px[0] = 255; bedrock.px[BED.N - 1] = 51; const N = BED.N * BED.CELL; for (const [x, v] of [[2.5, 1], [0, 0.6], [-2.5, 0.2], [N, 0.6], [5, 0.5]]) assert.ok(Math.abs(bedrock.at(x, 2.5) - v) < 1e-9, `${x}: ${bedrock.at(x, 2.5)}`);
  const t = bedrock.U.value; assert.equal(t.wrapS, t.wrapT); assert.equal(t.image.width, BED.N); assert.equal(t.image.data, bedrock.px); assert.ok(SLAB_PARS.includes(`p * ${(1 / N).toFixed(6)}`) && SLAB_PARS.includes(`* ${BED.DROP.toFixed(3)}`)); setSlabs(null);
  // photo and ground that are not there yet: no rock, and it comes when they do
  setSlabs(spot('squamish')); bedrock.update(0, 0, () => null, () => null); assert.equal(bedrock.at(60, 0), 0); for (let i = 0; i < Math.ceil(BED.N ** 2 / BED.TICK); i++) bedrock.update(0, 0, flatThenHill, () => null); right(0, 0); setSlabs(null);
});
