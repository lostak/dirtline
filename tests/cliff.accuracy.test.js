// Rock walls (src/cliff.js): the colour of the cliff itself without the photo's shadows and bushes, only where it is
// steep; shaded ground without the sky's blue; loose rock (src/crags.js) in the wall's colour and none on sheer faces.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { CLIFF, rockColor, cliffShare, CLIFF_MAP, CLIFF_PARS, unblue, unshade, SHADE_BLUE, SHADE_LIFT, UNBLUE_MAP, GREENEST, natural, natureGlsl, MESA, mesaShare, stoneColor, STONE } from '../src/cliff.js';
import { earthHue } from '../src/groundcover.js';
import { srgbToLinear, photoAlbedo } from '../src/phototrue.js';
import { cragOdds, CRAGS, Crags } from '../src/crags.js';
globalThis.document ||= { createElement: () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }) };
const { groundMaterial } = await import('../src/world.js');

const lin = (...c) => c.map((v) => srgbToLinear(v / 255)), lum = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;
test('a wall keeps its own colour: red stays red, grey grey; blue shadow and green bushes become stone', () => {
  const moab = rockColor(lin(196, 130, 92)), chief = rockColor(lin(120, 120, 118)), shadow = rockColor(lin(30, 45, 80)), bush = rockColor(lin(70, 95, 50)), snow = rockColor(lin(250, 250, 252));
  assert.ok(moab[0] / moab[1] > 1.7 && moab[1] > moab[2], `red rock: ${moab}`); assert.ok(Math.max(...chief) / Math.min(...chief) < 1.06, `grey rock: ${chief}`);
  for (const [n, c] of Object.entries({ shadow, bush })) { assert.ok(c[2] <= c[0] * CLIFF.BLUE + 1e-9, `${n} is not blue`); assert.ok(c[1] <= (c[0] + c[2]) / 2 + 1e-9, `${n} is not green`); }
  for (const c of [moab, chief, shadow, bush, snow]) assert.ok(lum(c) >= CLIFF.LUM[0] - 1e-9 && lum(c) <= CLIFF.LUM[1] + 1e-9);
});

test('rock starts at 41 degrees and is everywhere past 55; a trail down a 30 degree slope is still ground', () => {
  const up = (deg) => Math.cos(deg * Math.PI / 180);
  assert.equal(cliffShare(up(30)), 0); assert.equal(cliffShare(up(41)), 0, 'an alp is green as steep as that'); assert.ok(cliffShare(up(48)) > 0.2 && cliffShare(up(48)) < 0.8); assert.equal(cliffShare(up(55)), 1);
  assert.ok(CLIFF_MAP.includes(`(steep - ${CLIFF.LEAST.toFixed(3)}) / ${(1 - CLIFF.LEAST).toFixed(3)}`) && CLIFF.LEAST < 0.05, 'a trace of it is not looked at');
  let last = 0; for (let d = 0; d < 90; d++) { const s = cliffShare(up(d)); assert.ok(s >= last); last = s; }
});

test('shaded ground loses the sky\'s blue at the same brightness; sunlit ground, soil and grass are untouched', () => {
  const wood = lin(28, 42, 66), out = unblue(wood);
  assert.ok(wood[2] > wood[1] * 1.8 && out[2] < out[1] && out[1] > out[0], `${wood} -> ${out}: dark green`); assert.ok(Math.abs(lum(out) / lum(wood) - 1) < 0.35);
  for (const c of [lin(96, 122, 62), lin(150, 110, 80), lin(190, 196, 215), lin(60, 48, 34)]) assert.deepEqual(unblue(c), c);
  // no line where it begins: a hair darker or bluer never jumps
  for (let v = 0; v < 255; v++) { const a = unblue(lin(v * 0.6, v * 0.7, v)), b = unblue(lin((v + 1) * 0.6, (v + 1) * 0.7, v + 1)); for (let i = 0; i < 3; i++) assert.ok(Math.abs(a[i] - b[i]) < 0.02); }
  assert.ok(UNBLUE_MAP.includes(SHADE_BLUE.LEFT.toFixed(3)));
});

const shader = (hole) => { const L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; groundMaterial(hole).onBeforeCompile(sh); return sh.fragmentShader; };
test('the ground shader draws them with the same numbers, near land and far; far lakes keep their blue', () => {
  const near = shader(null), far = shader({ value: new THREE.Vector4(0, 0, 1, 1) });
  for (const s of [near, far]) { assert.ok(s.includes(CLIFF_MAP) && s.includes(CLIFF_PARS)); assert.ok(s.indexOf(CLIFF_MAP) < s.indexOf('photoTrue(diffuseColor.rgb)')); assert.ok(s.indexOf('float camD') < s.indexOf(CLIFF_MAP) && s.indexOf('vec3 wn') < s.indexOf(CLIFF_MAP)); }
  assert.ok(near.includes(UNBLUE_MAP) && !far.includes(UNBLUE_MAP));
  for (const v of [CLIFF.LUM[0], CLIFF.LUM[1], CLIFF.BLUE, CLIFF.GREY, CLIFF.GREEN / 2]) assert.ok(CLIFF_PARS.includes(v.toFixed(3)));
  for (const b of CLIFF.BEDS.flat()) assert.ok(CLIFF_PARS.includes(b.toFixed(3)));
});

test('red rock country has level layers of red and buff sandstone; nowhere else does a pixel of it show', () => {
  // told by the hue the ground shader is given for bare earth, and by nothing else
  assert.ok(mesaShare(earthHue(0)) < 1e-9); assert.ok(Math.abs(mesaShare(earthHue(1)) - 1) < 1e-9); let last = -1; for (let r = 0; r <= 1; r += 0.1) { const m = mesaShare(earthHue(r)); assert.ok(m > last); last = m; }
  const k = /mesa = clamp\(\(earthK\.r \/ earthK\.g - ([\d.]+)\) \* ([\d.]+)/.exec(CLIFF_MAP); for (const r of [0, 0.3, 1]) { const h = earthHue(r); assert.ok(Math.abs(Math.min(1, Math.max(0, (h[0] / h[1] - k[1]) * k[2])) - mesaShare(h)) < 2e-3, 'the shader counts the same'); }
  assert.ok(CLIFF_MAP.includes('if (mesa > 0.0)') && CLIFF_MAP.includes(`wn.y - mesa * max(${MESA.EASE.toFixed(3)}`), 'grey walls keep their own colour and their own slope');
  // a layer's colour is as light as the rock it is laid over, and red is red
  for (const h of MESA.HUES) assert.ok(Math.abs(lum(h) - 1) < 0.05, `${h}: ${lum(h)}`); const [red, buff] = MESA.HUES; assert.ok(red[0] / red[1] > 2.4 && buff[0] / buff[1] < 1.5 && buff[1] > buff[2]);
  // layers go by height alone but for a slow swell: across a mesa a kilometre wide one never runs into the next
  const at = (x, y, z) => y / MESA.LAYER + MESA.WAVE * Math.sin((x + z * 1.3) * 0.0013); for (let x = -3000; x < 3000; x += 100) assert.ok(Math.abs(at(x, 1500, 0) - at(x + 1000, 1500, 0)) < 0.4);
  assert.ok(CLIFF.FROM + MESA.EASE < Math.cos(12 * Math.PI / 180), 'however far off, land you could pedal up is not a wall');
  for (const v of [MESA.WAVE, MESA.BUFF, MESA.BED, ...MESA.TONE]) assert.ok(CLIFF_PARS.includes(v.toFixed(3))); assert.ok(CLIFF_PARS.indexOf('float cliffHash') < CLIFF_PARS.indexOf('vec3 mesaLayer'));
});

test('loose rock: most on broken slopes, none on a sheer wall, and the colour of the ground it lies on', () => {
  assert.equal(cragOdds(0.7), 0); assert.ok(cragOdds(1.35) > CRAGS.ODDS * 0.8); assert.equal(cragOdds(2.3), 0); assert.ok(cragOdds(1.95) < CRAGS.ODDS * 0.6);
  const paint = (rgb) => { const w = { has: () => true, ground: (x) => x * 1.35, clear: () => true, open: () => true, colorAt: () => rgb }, c = new Crags(new THREE.Group(), w, CRAGS.low); for (let i = 0; i < 400 && c.count < 30; i++) c.update(0, i * 1e-3, 50); assert.ok(c.count >= 30); const a = c.meshes.find((m) => m.count > 5).instanceColor.array; return [a[0], a[1], a[2]]; };
  const red = paint([196, 130, 92]), want = photoAlbedo(rockColor(lin(196, 130, 92))), plain = paint(undefined);
  assert.ok(Math.abs(red[0] / red[1] - want[0] / want[1]) < 1e-3 && Math.abs(red[2] / red[1] - want[2] / want[1]) < 1e-3); assert.ok(Math.max(...plain) / Math.min(...plain) < 1.35, `grey until the photo is in: ${plain}`);
});

test('ground the photo shows in a hill\'s black shade comes up; lit ground, leaves and the land far off keep the photo', () => {
  const L = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], black = lin(26, 24, 22), up = unshade(black);
  assert.ok(L(up) > 3 * L(black) && L(up) < SHADE_LIFT.L, `${L(black)} -> ${L(up)}`); for (let i = 0; i < 3; i++) assert.ok(Math.abs(up[i] / L(up) - black[i] / L(black)) < 1e-9, 'its hue stays');
  for (const c of [lin(150, 110, 80), lin(96, 122, 62), lin(190, 196, 215)]) assert.deepEqual(unshade(c), c);
  const wood = lin(30, 44, 24); assert.ok(L(unshade(wood)) < 1.02 * L(wood), 'woods stay dark'); assert.deepEqual(unshade(black, 2500), black);
  // brighter in the photo is never darker on the ground, and nothing jumps
  let last = 0; for (let v = 1; v < 120; v += 0.5) { const l = L(unshade(lin(v, v * 0.95, v * 0.85))); assert.ok(l >= last && l - last < 0.006, `${v}`); last = l; }
  for (const v of [SHADE_LIFT.L, SHADE_LIFT.POW, SHADE_LIFT.GAIN, SHADE_LIFT.LEAF[0], SHADE_LIFT.FAR[0]]) assert.ok(UNBLUE_MAP.includes(v.toFixed(3)));
});

test('a butte: hard beds stand as cliffs, scrub grows on the soft ones between; level land and the ground at your wheels never turn to rock', () => {
  const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, up = (deg) => Math.cos(deg * Math.PI / 180);
  const hard = (fr) => sm(MESA.HARD[0], MESA.HARD[1], fr) * (1 - sm(MESA.HARD[2], 1, fr)), ledge = (fr) => -MESA.STAND[1] + (MESA.STAND[0] + MESA.STAND[1]) * hard(fr);
  const rock = (deg, fr) => { const l = ledge(fr); return sm(CLIFF.FROM, CLIFF.FULL + MESA.SHEER * Math.max(l, 0), up(deg) - l); };
  assert.ok(rock(36, 0.7) > 0.8, 'a slope of 36 degrees is a cliff in a hard bed'); assert.equal(rock(36, 0.1), 0, 'and scrub in a soft one');
  for (const fr of [0, 0.3, 0.5, 0.7, 0.97]) { assert.equal(rock(14, fr), 0, 'land you could pedal up is no wall'); assert.ok(rock(65, fr) > 0.9, 'a sheer face is rock all the way up'); }
  const share = Array.from({ length: 200 }, (_, i) => hard(i / 200)).reduce((a, b) => a + b) / 200; assert.ok(share > 0.4 && share < 0.65, `${share} of it is hard`);
  assert.ok(Math.abs(hard(0) - hard(0.9999)) < 1e-3, 'no seam where one bed ends and the next begins');
  assert.ok(MESA.NIGH[0] >= 40 && CLIFF_MAP.includes(`camD > ${MESA.NIGH[0].toFixed(3)}`)); assert.ok(CLIFF_MAP.includes('mesa > 0.05 &&'), 'nowhere else is a pixel asked for it');
  for (const v of [MESA.LEDGE, MESA.RAGGED, ...MESA.HARD, MESA.STAND[0], -MESA.STAND[1]]) assert.ok(CLIFF_PARS.includes(v.toFixed(3)));
  assert.ok(CLIFF_MAP.includes(`${CLIFF.FULL.toFixed(3)} + ${MESA.SHEER.toFixed(3)} * max(ledge, 0.0)`));
});

test('stones lie in the colour of the rock they broke from: iron-red in Sedona and Moab, also before the photo is in; elsewhere as they were', async () => {
  const { redStone } = await import('../src/soil.js'), { slabsAt } = await import('../src/slab.js'), rg = (c) => c[0] / c[1];
  for (const tint of [null, [142, 102, 71], [187, 153, 123], [100, 110, 70]]) for (const tone of [0.1, 0.9]) { const c = stoneColor(redStone(tint, 1), tone); assert.ok(rg(c) > 1.8 && c[1] > c[2], `${tint}: ${c}`); assert.ok(lum(c) >= STONE.LUM[0] - 1e-9 && lum(c) <= STONE.LUM[1] + 1e-9); }
  assert.equal(redStone(null, 0), null); const t = [142, 102, 71]; assert.equal(redStone(t, 0), t); assert.ok(rg(stoneColor(t, 0.5)) < 1.6); assert.ok(rg(stoneColor(null, 0.5)) < 1.1);
  let last = 0; for (let r = 0; r <= 1; r += 0.1) { const q = rg(stoneColor(redStone(t, r), 0.5)); assert.ok(q >= last - 1e-6); last = q; }
  assert.equal(slabsAt(34.8697, -111.761).red, 1); assert.ok(slabsAt(38.57, -109.4).red > 0.6); assert.equal(slabsAt(50.1, -122.95).red, undefined);
});
test('a grey wall near by wears the boulders\' face, moss only where the grass is green, and red rock neither', async () => {
  const { meadowHue } = await import('../src/groundcover.js'), M = CLIFF.MOSS, [a, b] = M.DRY, bare = (dry) => { const h = meadowHue(dry), t = Math.min(1, Math.max(0, (h[0] / h[1] - a) / (b - a))); return t * t * (3 - 2 * t); };
  assert.ok(bare(0) < 0.05 && bare(1) === 1, `${bare(0)} ${bare(1)}`); assert.ok(CLIFF_MAP.includes('nigh = (1.0 - red) *') && CLIFF_MAP.includes(`smoothstep(${CLIFF.NIGH[0].toFixed(3)}, ${CLIFF.NIGH[1].toFixed(3)}, camD)`));
  assert.ok(CLIFF_PARS.includes('texture2D(rockMap') && CLIFF.FACE[1] / CLIFF.FACE[0] % 1 > 0.1, 'the two do not repeat in step'); assert.ok(M.HUE[1] > M.HUE[0] && M.HUE[0] > M.HUE[2]);
  const { paintRock } = await import('../src/rock-paint.js'), r = paintRock(128), px = r.px || r.data || r; let s = 0, n = 0; for (let i = 0; i < px.length; i += 4) { s += (0.3 + 1.4 * px[i] / 255); n++; } assert.ok(Math.abs(s / n - 1) < 0.12, `the wall keeps its brightness: ${s / n}`);
});

test('no leaf is an emerald: a photo that lost its red gets some back, as bright as it was, and what is natural stays', () => {
  const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], wood = [0.004, 0.05, 0.02], out = natural(wood, GREENEST.CROWN); assert.ok(Math.abs(lum(out) - lum(wood)) < 1e-9); assert.ok(Math.abs(out[0] / out[1] - GREENEST.CROWN) < 1e-9); assert.ok(Math.abs(out[2] / out[1] - 0.4) < 1e-9, 'its blue keeps its share');
  for (const c of [[0.2, 0.3, 0.1], [0.4, 0.2, 0.1], [0.5, 0.5, 0.5], [0, 0, 0], [0.02, 0.03, 0.09]]) natural(c, GREENEST.LAND).forEach((v, i) => assert.ok(Math.abs(v - c[i]) < 1e-9, `${c}`));
  assert.ok(GREENEST.LAND < GREENEST.CROWN && GREENEST.LAND > 0.45, 'a lawn may be greener than a wood'); assert.ok(natureGlsl('c', GREENEST.CROWN).includes(GREENEST.CROWN.toFixed(3)));
});
