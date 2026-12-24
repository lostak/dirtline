import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SLAB, PLACES, SLAB_U, SLAB_HUE, SLAB_PARS, SLAB_MAP, SLAB_TRAIL, slabsAt, setSlabs, slabAt } from '../src/slab.js';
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
