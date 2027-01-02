// Ground cover up close (src/groundcover.js): what the photo shows, and the shader reading it the same way
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from '../vendor/three.module.min.js';
import { COVER, coverOf, COVER_MAP, COVER_BUMP, COVER_PARS, GRAIN, GRAIN_MAP } from '../src/groundcover.js';

// photo colours as the shader sees them: sRGB pixels decoded to linear
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const top = (w) => Object.entries(w).sort((a, b) => b[1] - a[1])[0][0];

test('cover: the photo colour says what the ground is', () => {
  const cases = {
    '#5e7a3c': 'veg',      // summer meadow
    '#a6ab98': 'veg',      // pale dry grass on a ski run (green hue, washed out)
    '#3c4f2a': 'veg',      // lush grass in shade
    '#b4b0aa': 'stone',    // grey scree
    '#c8c2b6': 'stone',    // light gravel
    '#3a332b': 'litter',   // dark forest floor
    '#2a3524': 'litter',   // shaded floor under conifers (green tint, but dark)
    '#8a6a4a': 'soil',     // brown dirt
    '#9c7a55': 'soil',     // dry earth
  };
  for (const [hex, want] of Object.entries(cases)) {
    const w = coverOf(...lin(hex));
    assert.equal(top(w), want, `${hex}: ${JSON.stringify(w)}`);
    const sum = w.veg + w.stone + w.litter + w.soil;
    assert.ok(Math.abs(sum - 1) < 1e-9 && Object.values(w).every((v) => v >= 0 && v <= 1), `${hex}: weights ${sum}`);
  }
  // decisive, not a muddy blend, for clear cases
  assert.ok(coverOf(...lin('#5e7a3c')).veg > 0.9 && coverOf(...lin('#3a332b')).litter > 0.9 && coverOf(...lin('#b4b0aa')).stone > 0.8);
});

test('cover: the shader uses the same thresholds as coverOf, near the rider only; the dark is grass or earth in the shade', () => {
  const f = (n) => n.toFixed(3);
  assert.ok(COVER_MAP.includes(`float dark = smoothstep(${f(COVER.DARK[1])}, ${f(COVER.DARK[0])}, lumC);`));
  assert.ok(COVER_MAP.includes(`float veg = smoothstep(${f(COVER.VEG[0])}, ${f(COVER.VEG[1])}, pc.g / max(max(pc.r, pc.b), 1e-4)) * (1.0 - clamp(`));
  assert.ok(COVER_MAP.includes(`smoothstep(${f(COVER.STONE[0])}, ${f(COVER.STONE[1])}, lumC) * (1.0 - smoothstep(${f(COVER.SAT * 0.6)}, ${f(COVER.SAT)}, satC))`));
  assert.ok(COVER_MAP.includes(`1.0 - smoothstep(${COVER.NEAR[0].toFixed(1)}, ${COVER.NEAR[1].toFixed(1)}, camD)`));
  assert.ok(COVER.NEAR[0] < COVER.NEAR[1] && COVER.NEAR[1] <= 80, 'detail only where the photo is coarser than the screen');
  // the photo's brightness is kept on average: every grain multiplier averages 1 (its texture channel averages a half,
  // tests/sward.accuracy.test.js)
  assert.ok(Math.abs((1 - GRAIN.K / 2) + GRAIN.K * 0.5 - 1) < 1e-12);
  for (const ch of ['r', 'g']) assert.ok(GRAIN_MAP.includes(`(${(1 - GRAIN.K / 2).toFixed(2)} + ${GRAIN.K.toFixed(2)} * sw.${ch})`));
  const lum = ([r, g, b]) => r * 0.3 + g * 0.59 + b * 0.11, mid = GRAIN.GREEN.map((v, i) => (v + GRAIN.DRY[i]) / 2);
  assert.ok(Math.abs(lum(mid) - 1) < 0.03, `green and dry blades average the ground's brightness: ${lum(mid)}`);
  assert.ok(Math.abs(lum(GRAIN.STRAW) - 1) < 0.15);
  assert.ok(COVER_MAP.split('GRASS_C(').length === 7 && COVER_MAP.split('moorK.rgb').length === 3 && COVER_MAP.split('SOIL_C(').length === 5 && COVER_MAP.split('brushK > 0.0').length === 3, 'all on every quality, Low too');
  assert.ok(!/litter|detailMap/.test(COVER_MAP), 'no surface of its own for the dark, and no look-ups for it');
  // all of it behind the define, and the bump's derivatives outside any branch
  assert.ok(COVER_MAP.trim().startsWith('#ifdef GROUND_COVER') && COVER_BUMP.trim().startsWith('#ifdef GROUND_COVER'));
  assert.ok(!/if\s*\(/.test(COVER_BUMP), 'dFdx/dFdy in uniform control flow');
  assert.ok(COVER_PARS.includes('float gcH = 0.0;'));
});

test('cover: on Medium and High riding tiles, never on the backdrop or far view', async () => {
  const { QUALITY } = await import('../src/world.js');
  assert.equal(!!QUALITY.low.cover, false); assert.equal(QUALITY.medium.cover, true); assert.equal(QUALITY.high.cover, true);
  const src = await readFile(new URL('../src/world.js', import.meta.url), 'utf8');
  assert.ok(src.includes('groundMaterial(null, !!this.q.cover, sea)'));
  assert.ok(src.includes('groundMaterial(this.hole, false, ') && src.includes('groundMaterial(this.farHole, false, '), 'backdrop and far ring stay plain');
  assert.ok(src.includes("if (cover) m.defines = { GROUND_COVER: '' };") && /'dirtline-ground\d+' \+ \(cover \? '-cover' : ''\)/.test(src), 'own program per variant');
  assert.ok(src.includes(".replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\\n' + COVER_BUMP + SLAB_BUMP + SNOW_DRIFTS)"));
  // cover runs on the photo's colours: before the rock blend and photoTrue
  assert.ok(src.indexOf('${COVER_MAP}') < src.indexOf('${CLIFF_MAP}') && src.indexOf('${COVER_MAP}') < src.indexOf('diffuseColor.rgb = photoTrue(diffuseColor.rgb);'));
});

test('meadow and forest floor: greener and no paler near the rider, brown under the crowns, the shader the same', async () => {
  const { MEADOW, meadow, LITTER, litterShare, LITTER_K, groundLights, BUNCH } = await import('../src/groundcover.js');
  const lum = ([r, g, b]) => r * 0.3 + g * 0.59 + b * 0.11;
  for (const [hex, pale] of [['#b9c2b0', 1], ['#8f9a7c', 1], ['#5e7a3c', 0], ['#3a4a2c', 0]]) {
    const c = lin(hex), m = meadow(c);
    if (pale) assert.ok(m[1] / m[2] > c[1] / c[2] * 1.2, `${hex}: the haze's blue taken off`);
    else assert.ok(m.every((v, i) => Math.abs(v - c[i]) < 0.04), `${hex}: grass that is already green hardly changes`);
    assert.ok(m[1] >= m[0], `${hex}: still green`);
    assert.ok(lum(m) <= lum(c) * 1.03 && lum(m) > lum(c) * 0.45, `${hex}: brightness ${(lum(m) / lum(c)).toFixed(2)}`);
  }
  // pulled down smoothly: a brighter photo never gives a darker meadow
  for (let v = 0.02; v < 0.8; v += 0.02) assert.ok(lum(meadow([v + 0.02, v + 0.02, v + 0.02])) > lum(meadow([v, v, v])));
  assert.equal(litterShare(1), 0); assert.equal(litterShare(LITTER.FROM), 0);
  assert.ok(Math.abs(litterShare(LITTER.FULL) - LITTER.K) < 1e-12 && Math.abs(litterShare(0) - LITTER.K) < 1e-12);
  for (let s = 0; s < 1; s += 0.05) assert.ok(litterShare(s) >= litterShare(s + 0.05));
  // between the trees, no crown overhead: the more trees round about the more litter, in patches; none out in a meadow
  assert.equal(litterShare(1, 0, 1), 0); assert.equal(litterShare(1, 0.02, 0.5), 0); assert.ok(Math.abs(litterShare(1, 0.6) - LITTER.K) < 1e-12);
  for (let w = 0; w < 1; w += 0.05) assert.ok(litterShare(1, w + 0.05) >= litterShare(1, w) && litterShare(0.8, w) >= litterShare(1, w));
  assert.ok(litterShare(1, 0.27, 0.8) > litterShare(1, 0.27, 0.2) + 0.2);
  assert.ok(LITTER_K.includes(`${LITTER.K.toFixed(2)} * smoothstep(${LITTER.WOODS.map((v) => v.toFixed(2)).join(', ')}, tsWoods + (dn - 0.5) * ${LITTER.PATCH.toFixed(2)})`));
  assert.ok(LITTER_K.includes(`gcTree = treeShade(vWorldP)`) && LITTER_K.includes(`${LITTER.K.toFixed(2)} * smoothstep(${LITTER.FROM.toFixed(2)}, ${LITTER.FULL.toFixed(2)}, gcTree.y)`));
  // the light loop reuses that look-up (once a pixel, not twice), and both of its uses are still there
  await import('../src/treeshade.js').then((m) => (m.installTreeShade ? import('../src/scene.js') : null));
  const chunk = THREE.ShaderChunk.lights_fragment_begin, out = groundLights(chunk);
  assert.ok(chunk.includes('treeSS = treeShade(') && !out.includes('treeShade(') && out.includes('vec2 treeSS = gcTree;') && out.includes('treeSS.x') && out.includes('treeSS.y'));
  // the same true colours on every quality: with and without the fine detail
  const { SOILK_GLSL } = await import('../src/groundcover.js'), [fine, plain] = COVER_MAP.split('#else');
  for (const half of [fine, plain]) assert.ok(half.includes(`meadowK, mix(mix(${MEADOW.K.toFixed(2)}, ${BUNCH.K.toFixed(2)}, clamp(`) && half.includes(`, 0.0, 1.0)), ${MEADOW.SHADE.toFixed(2)}, dark))`) && half.includes(`earthK, mix(${SOILK_GLSL}, ${MEADOW.SHADE.toFixed(2)}, dark))`) && half.includes(`max(lumC - ${MEADOW.PALE.toFixed(3)}, 0.0) * ${MEADOW.PULL.toFixed(2)} / (1.0 +`));
});

test('burnt-out photo ground: never lighter than real soil or gravel near the rider, snow stays white, the shader the same', async () => {
  const { MEADOW, meadow, paleOf, PALE_STONE } = await import('../src/groundcover.js');
  const { photoAlbedo } = await import('../src/phototrue.js');
  // (what the ground reflects of the light on it, once photoTrue has had the colour: 1 is white paper)
  const back = (l) => photoAlbedo([l, l, l])[1];
  assert.ok(back(1) > 4, `a burnt-out pixel as it comes: ${back(1).toFixed(1)} times paper`);
  assert.ok(back(paleOf(1)) < 0.4 && back(paleOf(1, PALE_STONE)) < 0.6, `soil ${back(paleOf(1)).toFixed(2)}, gravel ${back(paleOf(1, PALE_STONE)).toFixed(2)}`);
  assert.ok(Math.max(...meadow([1, 1, 1])) < 0.36);
  for (const how of [MEADOW, PALE_STONE]) {
    assert.equal(paleOf(how.PALE, how), 1); assert.equal(paleOf(0.01, how), 1); assert.equal(paleOf(0, how), 1);
    // brighter in the photo is still brighter here, without a step where it starts
    for (let l = 0.02; l < 1; l += 0.02) assert.ok((l + 0.02) * paleOf(l + 0.02, how) > l * paleOf(l, how), `at ${l.toFixed(2)}`);
    assert.ok(paleOf(how.PALE + 1e-6, how) > 0.9999);
  }
  // ordinary ground keeps its look: within 15% of a plain pull halfway back
  for (const l of [0.13, 0.16, 0.2]) assert.ok(Math.abs(l * paleOf(l) / (MEADOW.PALE + (l - MEADOW.PALE) * MEADOW.PULL) - 1) < 0.15);
  // the GLSL, worked out as JavaScript, gives the same numbers, on both kinds of quality
  const [fine, plain] = COVER_MAP.split('#else'), glsl = (src, from) => { const m = src.match(from); assert.ok(m, String(from)); return new Function('lumC', 'max', `return ${m[1]};`); };
  const soil = [glsl(fine, /float pale = lumC > [\d.]+ \? (.*) : 1\.0;/), glsl(plain, /pale = lumC > [\d.]+ \? (.*) : 1\.0;/)], stone = glsl(fine, /worn = lumC > [\d.]+ \? mix\(1\.0, (.*), smoothstep\(/);
  for (const l of [0.13, 0.3, 0.6, 1]) { for (const f of soil) assert.ok(Math.abs(f(l, Math.max) - paleOf(l)) < 1e-3); if (l > PALE_STONE.PALE) assert.ok(Math.abs(stone(l, Math.max) - paleOf(l, PALE_STONE)) < 1e-3); }
  // snow is no redder than it is blue; clay, gravel and scree are
  const red = (hex) => { const [r, , b] = lin(hex); return r / b; };
  for (const hex of ['#eef3fa', '#f4f7fb', '#dfe4ea']) assert.ok(red(hex) <= PALE_STONE.SNOW[0], `${hex} snow`);
  for (const hex of ['#c8c2b6', '#ffffff', '#fffdf6', '#e8e0cc']) assert.ok(red(hex) >= PALE_STONE.SNOW[1], `${hex} ${red(hex)}`);
  assert.ok(fine.includes(`smoothstep(${PALE_STONE.SNOW[0].toFixed(2)}, ${PALE_STONE.SNOW[1].toFixed(2)}, pc.r / max(pc.b, 1e-4))`));
});

test('dirt jumps: dug from the trail\'s own soil, every vertex knows its height, thin edges crumble away', async () => {
  const { JUMP, jumpMaterial } = await import('../src/world.js');
  const [r, g, b] = JUMP.COLOR; assert.ok(r > g && g > b && r < 0.3, 'dark, brown');
  // no paler than the trail it stands on: between the ribbon's ridden dirt and its loose edges (a jump used to glow orange on a brown trail)
  const deep = new THREE.Color('#5c4633'), pale = new THREE.Color('#77604a'); ['r', 'g', 'b'].forEach((k, i) => assert.ok(JUMP.COLOR[i] > deep[k] && JUMP.COLOR[i] < (deep[k] + pale[k]) / 2, k));
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  const src = await readFile(new URL('../src/world.js', import.meta.url), 'utf8');
  const cx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (...a) => (/ImageData$/.test(k) ? { data: new Uint8ClampedArray(256 * 256 * 4) } : { addColorStop() {} })), set: (t, k, v) => ((t[k] = v), true) });
  const had = globalThis.document; globalThis.document = { createElement: () => ({ getContext: () => cx }) };
  try { const m = jumpMaterial(); assert.equal(m.side, THREE.FrontSide, 'its dark underside is never seen'); assert.equal(m.shadowSide, THREE.DoubleSide); m.onBeforeCompile(sh); } finally { if (had) globalThis.document = had; else delete globalThis.document; }
  assert.ok(src.includes("fh.push(hgt)") && src.includes("setAttribute('fh'"));
  assert.ok(sh.vertexShader.includes('vDirt = vec4(position, fh)') && sh.fragmentShader.includes('discard'));
  // the ridden face is raked: next to no stones out to most of its width, all of them on the shovelled sides; and patted flat, softer on the tyres' line
  const { stonesLeft } = await import('../src/world.js'); assert.ok(stonesLeft(0) < 0.2 && stonesLeft(0.8) < 0.2 && stonesLeft(1.3) === 1 && stonesLeft(2) === 1); for (let x = 0; x < 2; x += 0.05) assert.ok(stonesLeft(x + 0.05) >= stonesLeft(x) && stonesLeft(x + 0.05) - stonesLeft(x) < 0.2);
  assert.ok(sh.fragmentShader.includes(`smoothstep(${JUMP.RAKED[0].toFixed(2)}, ${JUMP.RAKED[1].toFixed(2)}, abs(vRide.x)`) && sh.fragmentShader.includes(`(1.0 - ${(1 - JUMP.REST).toFixed(2)} * raked)`)); assert.ok(JUMP.PAT[0] > 0.25 && JUMP.PAT[0] < 0.7 && JUMP.PAT[2] <= 0.25, 'a shovel, not a brick wall');
  // the worn lines: on the ridden part of every jump, one run by the shader for each wornAt gives, crossing now and then, and they do not swerve
  const { wornAt } = await import('../src/world.js'); let cross = 0, last = null; for (let y = 0; y < 60; y += 0.1) { const w = wornAt(y), n = wornAt(y + 0.1); assert.ok(w.every((v, i) => Math.abs(v) < JUMP.LINE[0] && Math.abs(n[i] - v) < 0.012), `${w} at ${y}`); const side = w.map((v, i) => v > w[(i + 1) % 3]).join(); if (last && side !== last) cross++; last = side; } assert.ok(cross >= 6, `${cross} crossings`);
  const run = [...sh.fragmentShader.matchAll(/float w\d = vRide\.x - \(([-\d.]+)\) - ([\d.]+) \* sin\(vRide\.y \* ([\d.]+) \+ ([\d.]+)\);/g)].map((m) => m.slice(1).map(Number)); assert.deepEqual(run, JUMP.WORN);
  assert.ok(JUMP.FOOT[1] <= 0.25, 'only the last hand of height: the lip and landing are never cut');
  // a berm runs out so flat that a hand of height is a metre of ground: its rim is ragged over far less
  const { BANKED } = await import('../src/trails.js');
  assert.ok(sh.fragmentShader.includes(`* (vLip > ${BANKED.toFixed(1)} ? ${JUMP.TOE.toFixed(2)} : 1.0)) discard;`)); assert.ok(JUMP.TOE * JUMP.FOOT[1] < 0.08 && JUMP.TOE > 0);
  // the raked face keeps the grain of the earth it is made of, and none of its stones: a stone's spot (alpha 1) adds nothing
  const crumbs = new Function('raked', 'line', 'g1', 'a1', 'g2', 'a2', `const mix = (a, b, t) => a + (b - a) * t, e1 = { g: g1, a: a1 }, e2 = { g: g2, a: a2 }; const ${/float (bare1 = [^;]*crumbs = [^;]*);/.exec(sh.fragmentShader)[1]}; return crumbs;`);
  assert.equal(crumbs(1, 0, 0.9, 1, 0.1, 1), 0, 'stones'); assert.equal(crumbs(0, 0, 0.9, 0, 0.9, 0), 0, 'the unraked rim has its own'); assert.equal(crumbs(1, 0, 0.5, 0, 0.5, 0), 0, 'as bright on the whole as before');
  assert.ok(Math.abs(crumbs(1, 0, 0.6, 0, 0.6, 0) - 0.2 * JUMP.CRUMBS[0]) < 1e-9); assert.ok(crumbs(1, 1, 0.6, 0, 0.6, 0) > 0 && crumbs(1, 1, 0.6, 0, 0.6, 0) < crumbs(1, 0, 0.6, 0, 0.6, 0), 'packed smoother on the line');
  // seen at a glancing angle the grain keeps its shape: none added looking straight down, more the flatter the look, never past MOST
  const { keenAt, GLANCE } = await import('../src/groundcover.js'); assert.equal(Math.abs(keenAt(1, 1)), 0); let was = 0; for (let k = 1; k < 40; k += 0.5) { const v = keenAt(k, 1); assert.ok(v <= was && v >= -GLANCE.MOST); was = v; } assert.equal(was, -GLANCE.MOST); assert.ok(GLANCE.MOST <= 1, 'more than one copy sharper would glitter');
  assert.equal(sh.fragmentShader.split(', keen)').length - 1, 3, 'every look at the grain'); assert.ok(sh.fragmentShader.includes(`-min(${GLANCE.MOST.toFixed(2)}, ${GLANCE.SHARE.toFixed(2)} * abs(log2(`));
});

test('built dirt never smears: a step along any face moves on by about as much in its texture', async () => {
  const { jumpUV, JUMP } = await import('../src/world.js'); let least = 9, most = 0, old = 9;
  for (let h = 0; h < 360; h += 5) for (const slope of [0, 0.3, 0.7, 1, 1.3]) {
    // a face looking toward heading h, falling away that way; steps of 1 m on it in every direction
    const nx = Math.cos(h * Math.PI / 180), nz = Math.sin(h * Math.PI / 180), o = jumpUV(0, 0, 0, nx, nz);
    for (let d = 0; d < 180; d += 15) {
      const f = Math.cos(d * Math.PI / 180), c = Math.sin(d * Math.PI / 180), q = 1 / Math.hypot(1, f * slope), x = (nx * f - nz * c) * q, z = (nz * f + nx * c) * q, y = -slope * f * q;
      const [u, v] = jumpUV(x, y, z, nx, nz), l = Math.hypot(u - o[0], v - o[1]); least = Math.min(least, l); most = Math.max(most, l);
      old = Math.min(old, Math.hypot(x + y * JUMP.SLIDE[0], z + y * JUMP.SLIDE[1]));
    }
  }
  assert.ok(least > 0.5 && most < 1.6, `${least.toFixed(2)} to ${most.toFixed(2)} m of texture a metre`); assert.ok(old < 0.1, `one fixed way smears: ${old.toFixed(2)}`);
});

test('ground the photo shows black (crowns, shadows) is forest floor near the rider, never black; real soil is left alone', async () => {
  const { shadowShare, SHADOWED, LITTER, LITTER_K } = await import('../src/groundcover.js');
  assert.ok(shadowShare(0.005) > 0.8 && shadowShare(0.06) === 0 && shadowShare(0.12) === 0);
  // what the ground comes to, from black to bright: never below a dark soil, and it keeps rising
  const duff = LITTER.DUFF[0] * 0.3 + LITTER.DUFF[1] * 0.59 + LITTER.DUFF[2] * 0.11; let least = 1;
  for (let l = 0; l <= 0.2; l += 0.002) { const k = shadowShare(l); least = Math.min(least, l * (1 - k) + duff * k); } assert.ok(least > 0.035, `darkest ground ${least.toFixed(3)}`);
  assert.ok(LITTER_K.includes(SHADOWED.K.toFixed(2)) && LITTER_K.includes('camD'), 'near the rider only'); const [r, g, b] = SHADOWED.GRASS; assert.ok(g > r && r > b && g < 0.12);
});

test('a jump is ridden down the middle and grown over at the sides: where each vertex is, lumps and turf', async () => {
  const { JUMP, turfShare, lumpAt } = await import('../src/world.js'), { featureGrid } = await import('../src/lod.js'), { featureProfile, featureHeight } = await import('../src/trails.js');
  const T = { kind: 'table', x: 100, z: -40, dx: 0.6, dz: 0.8, len: 12, ramp: 4, h: 1.5, halfW: 1.4 }, B = { kind: 'berm', cx: 0, cz: 0, R: 12, a0: 0.4, len: 14, w: 1.3, h: 1.2, halfW: 3.8, x: 11, z: 5 };
  for (const far of [false, true]) {
    const g = featureGrid(T, far, featureProfile, featureHeight); assert.equal(g.ls.length, g.hs.length); assert.equal(g.as.length, g.hs.length);
    g.xs.forEach((x, k) => { const rx = x - T.x, rz = g.zs[k] - T.z; assert.ok(Math.abs(rx * T.dx + rz * T.dz - g.as[k]) < 1e-9 && Math.abs((-rx * T.dz + rz * T.dx) / T.halfW - g.ls[k]) < 1e-9); });
    const b = featureGrid(B, far, featureProfile, featureHeight); assert.ok(Math.min(...b.ls) >= -0.5 && Math.max(...b.ls) > 2);
    b.xs.forEach((x, k) => { const out = Math.hypot(x, b.zs[k]) - B.R; if (out > 0) assert.ok(Math.abs(out / B.w - b.ls[k]) < 1e-9); });
  }
  // no grass where it is ridden, thick at the foot of the sides, thinner higher up
  for (const h of [0, 0.5, 1.5]) assert.equal(turfShare(JUMP.TURF[0], h), 0); assert.equal(turfShare(2, 0), 1); assert.ok(turfShare(2, 1) < turfShare(2, 0.3) && turfShare(2, 1 / JUMP.BARE) === 0);
  // lumps: never on the ridden part (the wheels roll on the smooth shape) nor at the foot, small on the sides, and there
  let most = 0; for (let i = 0; i < 4000; i++) { const x = i * 0.37, z = i * 0.71; assert.ok(!lumpAt(x, z, (i % 21) / 10 - 1, 1) && !lumpAt(x, z, 2, 0)); most = Math.max(most, Math.abs(lumpAt(x, z, 2, 1))); } assert.ok(most > JUMP.LUMP * 0.5 && most <= JUMP.LUMP, `${most}`);
});

test('the turf on a jump is the ground round it, and comes in with the photo', async () => {
  const { World } = await import('../src/world.js'), { meadow, LITTER } = await import('../src/groundcover.js'), { photoAlbedo, srgbToLinear } = await import('../src/phototrue.js'), THREE = await import('../vendor/three.module.min.js');
  const grass = [92, 118, 60], w = Object.create(World.prototype); let photo = null, wood = 0; w.coverAt = () => photo; w.canopyAt = () => wood;
  const a = { x: 0, z: 0, dx: 1, dz: 0, halfW: 1.4 }, b = { ...a, x: 50 }, g = new THREE.BufferGeometry(); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(20), 4)); g.setAttribute('ride', new THREE.BufferAttribute(new Float32Array(15), 3)); g.userData.turf = [[a, 2], [b, 3]];
  w.growTurf(g); assert.ok(g.attributes.color.array.every((v) => v === 0), 'bare until the photo is in');
  photo = grass; w.growTurf(g); const want = photoAlbedo(meadow(grass.map((v) => srgbToLinear(v / 255)))), C = g.attributes.color;
  for (let i = 0; i < 5; i++) for (let k = 0; k < 3; k++) assert.ok(Math.abs(C.array[i * 4 + k] - want[k]) < 1e-3, `${C.array.slice(0, 3)} ${want}`); assert.ok(want[1] > want[0] && want[0] > want[2]);
  wood = 1; const duff = w.turfAt(a); for (let k = 0; k < 3; k++) assert.ok(Math.abs(duff[k] - LITTER.DUFF[k]) < Math.abs(want[k] - LITTER.DUFF[k]) + 1e-9, 'under trees it is forest floor');
});

test('the trail ribbon hands over to the built dirt: solid on the ground, gone by JUMP.RIB up a jump', async () => {
  const { World, JUMP } = await import('../src/world.js');
  const w = Object.create(World.prototype);
  w.terrain = { base: () => 10, ground: () => 10, built: (x) => Math.max(0, x) }; w.features = { height: (x) => Math.max(0, x) };   // a ramp rising along +x
  const [from, to] = JUMP.RIB; assert.ok(from >= JUMP.FOOT[1], 'not before the ragged foot of the jump is whole dirt: grass showed through both');
  const pts = [-1, 0, from, (from + to) / 2, to, 1].map((x) => ({ x, z: 0, s: x })), col = [];
  for (const far of [false, true]) {
    col.length = 0; w.ribbon(pts, { width: 1.2 }, [], col, [], [], { r: 1, g: 1, b: 1 }, far);
    const n = col.length / 4 / pts.length, a = pts.map((_, i) => col[i * n * 4 + 3]);
    [0.92, 0.92, 0.92, 0.46, 0, 0].forEach((v, i) => assert.ok(Math.abs(a[i] - v) < 1e-6, `at ${pts[i].x}: ${a[i]}`));
  }
});

test('shade in the photo is turfed like the ground beside it, on every quality: no band of bare, teal photo between turf and forest floor', async () => {
  const { MEADOW, meadow, meadowK } = await import('../src/groundcover.js'), plain = COVER_MAP.split('#else')[1]; assert.match(plain, /diffuseColor\.rgb = mix\(pc, pale \* near, mfade\);/);
  // a shaded meadow as the photo has it: how blue it is after the turf's hue, at brightnesses from the forest floor's to the soil's
  assert.equal(meadowK(COVER.DARK[1]), MEADOW.K); assert.ok(Math.abs(meadowK(COVER.DARK[0]) - MEADOW.SHADE) < 1e-12); assert.ok(meadow([0.0165, 0.034, 0.036]).every((v, i, a) => i < 2 || v < a[1] * 0.5), 'next to nothing of the blue is left in the darkest');
  for (const lum of [0.03, 0.04, 0.05, 0.06, 0.07]) {
    const teal = [0.55, 1.12, 1.2].map((v) => v * lum), [r, g, b] = meadow(teal); assert.ok(teal[2] > teal[1], 'teal'); assert.ok(g > b * 1.4 && g > r, `turf at ${lum}: ${[r, g, b].map((v) => v.toFixed(3))}`);
    const l = teal[0] * 0.3 + teal[1] * 0.59 + teal[2] * 0.11, e = teal.map((v, i) => v + (l * MEADOW.SOIL.HUE[i] - v) * MEADOW.SOIL.K); assert.ok(e[2] < e[1] && e[0] > e[1] * 0.9, `soil at ${lum}: ${e.map((v) => v.toFixed(3))}`);
  }
});

test('grass on a jump is never black, however dark the photo of its slope is', async () => {
  const { turfLift, TURF_LEAST } = await import('../src/world.js'), lum = (c) => 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2], dark = turfLift([0.0276, 0.0233, 0.0131]);
  assert.ok(Math.abs(lum(dark) - TURF_LEAST) < 1e-12); assert.ok(Math.abs(dark[0] / dark[1] - 0.0276 / 0.0233) < 1e-9, 'the same hue'); assert.deepEqual(turfLift([0.2, 0.2, 0.1]), [0.2, 0.2, 0.1]); assert.deepEqual(turfLift([0, 0, 0]), [0, 0, 0]);
});

test('a jump is as wide in dirt as the trail over it, widest at the lip, and grass stands on its sides alone', async () => {
  const { dirtWide, JUMP } = await import('../src/world.js'), { belowLip, grownSide, featureHeight, featureProfile, FeatureIndex } = await import('../src/trails.js');
  const T = { kind: 'table', x: 100, z: -40, dx: 0.6, dz: 0.8, len: 12, ramp: 4, h: 1.5, halfW: 1.4 }, R = { ...T, kind: 'roller', x: 300, len: 6, h: 0.6, halfW: 1.1 }, B = { kind: 'berm', cx: 500, cz: 0, R: 12, a0: 0, len: 14, w: 1.3, h: 1.2, halfW: 3.8, x: 512, z: 0 };
  // the lip: where the profile stops rising, on both ends
  for (const s of [-1, 1]) { assert.ok(Math.abs(belowLip(T, s * 2)) < 1e-9 && featureProfile(T, s * 1.99) === 1.5 && featureProfile(T, s * 2.1) < 1.5); assert.ok(belowLip(T, 0) < 0 && Math.abs(belowLip(T, s * 6) - 4) < 1e-9, 'its foot a ramp away'); }
  assert.ok(belowLip(R, 0) > JUMP.NARROW[3], 'a roller is as wide as its trail all over');
  const [foot, top] = dirtWide(T, { width: 1.3 }); assert.ok(foot * T.halfW > 0.65 && foot * T.halfW < 0.9 && top > foot && top <= 1); assert.deepEqual(dirtWide(T, { width: 4 }), [1, 1]); assert.deepEqual(dirtWide(B, { width: 1.3 }), [1, 1]);
  // grass: anywhere beside them, on their sides, never where somebody rides or lands, nor against planks
  const ix = new FeatureIndex([T, R, B]); let sides = 0;
  for (const f of [T, R]) for (let a = -7; a <= 7; a += 0.25) for (let b = -4; b <= 4; b += 0.1) { const x = f.x + f.dx * a - f.dz * b, z = f.z + f.dz * a + f.dx * b, up = featureHeight(f, x, z) > 0.02; if (up && Math.abs(b) <= f.halfW) assert.ok(!ix.grown(x, z), `${a} ${b}`); if (!up) assert.ok(ix.grown(x, z)); if (up && ix.grown(x, z)) sides++; }
  assert.ok(sides > 100); assert.ok(!ix.grown(512, 0) && !ix.grown(513.2, 0) && ix.grown(513.9, 0), 'a berm: only down the back of its wall'); assert.ok(!grownSide({ ...T, wood: 1 }, 100 - 0.8 * 2, -40 + 0.6 * 2));
});

test('a berm stays under the trail that lies on its foot: no bare wedge comes up through it, and none of it sinks into the ground', async () => {
  const { bankLift, ribAlpha, RIBBON_LIFT, JUMP } = await import('../src/world.js'), { DRESS } = await import('../src/lod.js'), sag = DRESS.ribbonNear.maxRise;
  for (let h = 0.045; h <= JUMP.RIB[0]; h += 0.005) assert.ok(h + bankLift(h) <= h + RIBBON_LIFT - sag + 1e-9, `${h.toFixed(3)} m up: ${bankLift(h).toFixed(3)}`);
  let last = -1; for (let h = 0.02; h < 0.6; h += 0.005) { const y = h + bankLift(h); assert.ok(y > 0 && y >= last - 1e-9, 'over the ground, and never a dip on the way up'); last = y; }
  assert.equal(ribAlpha(JUMP.RIB[1]), 0); assert.ok(Math.abs(bankLift(JUMP.RIB[1]) - 0.04) < 1e-9 && bankLift(0) < 0, 'as it was above that; its rim ends in the ground');
});

test('red rock country: the bare earth beside a trail is as red as the trail, elsewhere the photo keeps its say, and no grass there is a lawn', async () => {
  const { MEADOW, REDDER, SOILK_GLSL, earthHue, redness, soilK, meadowHue } = await import('../src/groundcover.js'), { World } = await import('../src/world.js');
  assert.equal(redness(earthHue(0)), 0); assert.ok(Math.abs(redness(earthHue(1)) - 1) < 1e-9); assert.equal(soilK(earthHue(0)), MEADOW.SOIL.K, 'nothing changes where the land is not red'); assert.ok(Math.abs(soilK(earthHue(1)) - REDDER) < 1e-9);
  // the shader counts the same
  const k = /^mix\(([\d.]+), ([\d.]+), clamp\(\(earthK\.r \/ earthK\.g - ([\d.]+)\) \* ([\d.]+), 0\.0, 1\.0\)\)$/.exec(SOILK_GLSL).slice(1).map(Number);
  for (const r of [0, 0.3, 0.7, 1]) { const h = earthHue(r), t = Math.min(1, Math.max(0, (h[0] / h[1] - k[2]) * k[3])); assert.ok(Math.abs(k[0] + (k[1] - k[0]) * t - soilK(h)) < 3e-3, `at ${r}`); }
  // Sedona's washed-out photo of open ground (sRGB 104, 101, 72): iron-red at the wheels, as far from the rock's own red as it was from brown
  const pc = [104, 101, 72].map((v) => ((v / 255 + 0.055) / 1.055) ** 2.4), l = pc[0] * 0.3 + pc[1] * 0.59 + pc[2] * 0.11, hue = earthHue(1), at = (K) => pc.map((v, i) => v + (l * hue[i] - v) * K), rg = (c) => c[0] / c[1];
  assert.ok(rg(at(soilK(hue))) > 2.2 && rg(at(MEADOW.SOIL.K)) < 2, `${rg(at(soilK(hue)))} ${rg(at(MEADOW.SOIL.K))}`);
  // the grass: straw to olive on red land however much rain the map gives it, as before anywhere else
  const straw = (dry, red) => World.prototype.strawAt.call({ dryAt: () => dry, redLand: () => red }, 0, 0); assert.equal(straw(0, 0), 0); assert.ok(straw(0, 1) >= 0.7); assert.equal(straw(1, 0), 1); assert.equal(straw(1, 1), 1); const g = meadowHue(straw(0, 1)); assert.ok(g[0] > g[1], `${g}`);
});

test('red rock country has bunch grass with bare earth between, straw and olive, and green country keeps its meadows', async () => {
  const { BUNCH, GRAIN, GRAIN_MAP, COVER_MAP, bunchShare } = await import('../src/groundcover.js'), { sunDried } = await import('../src/grass.js');
  for (const n of [0, 0.4, 1]) assert.equal(bunchShare(0, n), 1, 'nothing changes where the land is not red'); assert.ok(bunchShare(1, 0.2) < 0.1 && bunchShare(1, 0.7) === 1); let last = 0; for (let n = 0; n <= 1; n += 0.05) { assert.ok(bunchShare(1, n) >= last); last = bunchShare(1, n); }
  assert.equal(COVER_MAP.split(`* ${BUNCH.MOST.toFixed(2)} * (1.0 - smoothstep(${BUNCH.PATCH.map((v) => v.toFixed(2)).join(', ')}, dn * 0.6 + sw.r * 0.4))`).length, 3, 'on every quality, Low too');
  // the grass's tint, blades and clumps taken at their average: green in a wet country, redder than it is green in a desert
  const m = /clamp\(sw\.b \* ([\d.]+) \+ dn \* ([\d.]+) - ([\d.]+) \+ ([\d.]+) \* \(1\.0 - turfy\)/.exec(GRAIN_MAP); assert.ok(m, 'the shader goes by how dry it is');
  const tint = (turfy) => { const k = Math.min(1, Math.max(0, m[1] * 0.5 + m[2] * 0.5 - m[3] + m[4] * (1 - turfy))); return GRAIN.GREEN.map((g, i) => g + (GRAIN.DRY[i] - g) * k); }, wet = tint(1), dry = tint(0); assert.ok(wet[1] > wet[0] && dry[0] > dry[1], `${wet} / ${dry}`);
  assert.equal(sunDried(0, 1), 0); for (const lot of [0, 0.5, 1]) assert.ok(sunDried(1, lot) >= 0.7 && sunDried(1, lot) <= 1);
});
