// Rain: drops round the camera, wet ground and trails, puddles, mud, the rain hiss (src/rain.js and its users)
import { SNOW } from '../src/winter.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const R = await import('../src/rain.js');
const { RAIN, WET, WET_U, setWeather, tickWeather, wetAlbedo, wetSheen, dropAt, kickup, MUD, DUST } = R;
const src = (f) => readFile(new URL('../src/' + f, import.meta.url), 'utf8');

test('rain drops stay in the cube round the camera, fall at a raindrop speed and slant with the wind', () => {
  const cam = [1234.5, 812.25, -4321.75];
  for (let i = 0; i < 200; i++) {
    const seed = [((i * 37) % 101) / 101, ((i * 53) % 97) / 97, ((i * 71) % 89) / 89, ((i * 13) % 83) / 83];
    for (const t of [0, 0.37, 12.5, 599.9]) {
      const p = dropAt(seed, t, cam);
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(p[k] - cam[k]) <= RAIN.BOX / 2 + 1e-6, `axis ${k}: ${p[k] - cam[k]}`);
    }
    // over a short step (no wrap) a drop falls 0.85-1.15 x the terminal speed and drifts downwind
    const a = dropAt(seed, 3, cam), b = dropAt(seed, 3.01, cam);
    if ([0, 1, 2].every((k) => Math.abs(b[k] - a[k]) < 1)) {
      const v = (a[1] - b[1]) / 0.01;
      assert.ok(v > RAIN.FALL * 0.84 && v < RAIN.FALL * 1.16, `fall ${v}`);
      assert.ok((b[0] - a[0]) / 0.01 > 0 && (b[2] - a[2]) / 0.01 > 0);
    }
  }
  // the camera moving doesn't leave the rain behind: drops are always round wherever it is now
  const far = [cam[0] + 5000, cam[1], cam[2]], p = dropAt([0.5, 0.5, 0.5, 0.5], 7, far);
  assert.ok(Math.abs(p[0] - far[0]) <= RAIN.BOX / 2);
  // a ~2 mm raindrop falls at 6-9 m/s; the streak is what it covers in the shutter time (a few tens of cm)
  assert.ok(RAIN.FALL >= 6 && RAIN.FALL <= 9.5);
  const streak = RAIN.FALL * RAIN.SHUTTER; assert.ok(streak > 0.2 && streak < 0.6, `streak ${streak}`);
  // time wraps so shader floats stay precise
  WET[2] = 599.99; tickWeather(0.02); assert.ok(WET[2] < 1);
});

test('wet ground: darker albedo, a water-film sheen that grows toward grazing angles, none when dry', () => {
  assert.equal(wetAlbedo(0.5, 0), 0.5);
  assert.ok(Math.abs(wetAlbedo(0.5, 1) - 0.5 * RAIN.DARK) < 1e-12);
  assert.ok(RAIN.DARK >= 0.5 && RAIN.DARK <= 0.75, 'wet soil reflects about half to three quarters of dry');
  assert.equal(wetSheen(0.2, 0), 0);
  assert.ok(Math.abs(wetSheen(1, 1) - RAIN.SHEEN * 0.02) < 1e-12, 'head-on: water reflects 2%');
  assert.ok(wetSheen(0.1, 1) > wetSheen(0.5, 1) && wetSheen(0.5, 1) > wetSheen(1, 1));
  assert.ok(wetSheen(0, 1) <= RAIN.SHEEN + 1e-12);
  assert.equal(wetSheen(0.1, 1, 0), 0, 'steep ground sheds water: no film');
});

test('the rain preset turns the weather on; the other presets stay dry', async () => {
  const { LIGHTS } = await import('../src/scene.js');
  assert.equal(LIGHTS.rain.wet, 1); assert.equal(LIGHTS.rain.rain, 1);
  for (const [n, L] of Object.entries(LIGHTS)) if (n !== 'rain') assert.ok(!L.wet && !L.rain, n);
  assert.ok(LIGHTS.rain.fog > LIGHTS.overcast.fog, 'rain cuts visibility more than overcast');
  assert.ok(LIGHTS.rain.si < LIGHTS.overcast.si, 'and the sun is weaker under it');
  assert.ok((await src('scene.js')).includes('setWeather(L.wet || 0, L.rain || 0);'));
  setWeather(1, 0.5); assert.deepEqual([WET[0], WET[1]], [1, 0.5]); setWeather(0, 0);
  // the settings offer it, and the daily conditions don't change (past days must keep their light)
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(/data-set="light">[^\n]*data-v="rain">Rain</.test(html));
  const { CONDITIONS } = await import('../src/daily.js');
  assert.deepEqual(CONDITIONS.map((c) => c.id), ['day', 'golden', 'overcast', 'dusk']);
});

test('ground, trails and water read the one shared weather array', async () => {
  const THREE = await import('../vendor/three.module.min.js');
  const { trailMaterial } = await import('../src/world.js');
  const { waterMaterial } = await import('../src/water.js');
  const sh = () => ({ uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <normal_fragment_begin>\n#include <normal_fragment_maps>\n#include <opaque_fragment>' });
  const t = sh(); trailMaterial().onBeforeCompile(t);
  assert.equal(t.uniforms.wetP, WET_U); assert.equal(t.uniforms.wetP.value, WET, 'by reference: a copied number would never change');
  assert.ok(t.fragmentShader.includes(`diffuseColor.rgb *= 1.0 - ${(1 - RAIN.DARK).toFixed(2)} * wetP.x;`));
  assert.ok(/float lvl = puddleLevel\(deep, rutD, .*vNormal/.test(t.fragmentShader) && t.fragmentShader.includes(`smoothstep(${RAIN.PUDDLE.SHORE.toFixed(3)} - shoreW, ${RAIN.PUDDLE.SHORE.toFixed(3)} + shoreW, lvl)`), 'puddles sit in the ruts');
  assert.ok(t.fragmentShader.indexOf('tPud = ') < t.fragmentShader.indexOf('if (tPud > 0.01) {\n          stirred = fluidAt'), 'puddle mask before the normal');
  assert.ok(/wetFlat \*=\s*1\.0 - pk/.test(t.fragmentShader) && t.fragmentShader.includes('wetFres(ndvW)'));
  const w = sh(); waterMaterial({ value: 0 }).onBeforeCompile(w);
  assert.equal(w.uniforms.wetP.value, WET); assert.ok(w.fragmentShader.includes('wg += wetRings(wp)'));
  // the ground material builds a canvas texture (no DOM here): check its source instead
  const world = await src('world.js');
  assert.ok(world.includes('sh.uniforms.wetP = WET_U;') && world.includes("diffuseColor.rgb *= 1.0 - ${(1 - RAIN.DARK).toFixed(2)} * wetP.x;\n        ${SNOW_GROUND}\n        float wetFlat"));
  assert.ok(world.includes(".replace('#include <opaque_fragment>', WET_SKY + SLAB_POOL + WET_SHEEN + (sea ?"));
  // rings only show while it rains (scaled by wetP.y)
  assert.ok(R.WET_PARS.includes('return g * wetP.y;'));
  void THREE;
});

test('the rain mesh: one draw call, drops by quality, hidden when dry, shader uses the same numbers as dropAt', async () => {
  const THREE = await import('../vendor/three.module.min.js');
  const scene = new THREE.Scene(), r = new R.Rain(scene, RAIN.N.high);
  assert.equal(scene.children.length, 1);
  assert.equal(r.mat.side, THREE.DoubleSide, 'a streak quad faces either way round: one-sided, half the rain vanished');
  setWeather(0, 0); r.update(new THREE.Vector3(1, 2, 3)); assert.equal(r.mesh.visible, false);
  setWeather(1, 1); r.update(new THREE.Vector3(1, 2, 3), new THREE.Color(0.5, 0.5, 0.5), RAIN.N.low);
  assert.equal(r.mesh.visible, true); assert.equal(r.mesh.geometry.instanceCount, RAIN.N.low);
  r.update(new THREE.Vector3(), null, 1e9); assert.equal(r.mesh.geometry.instanceCount, RAIN.N.high, 'never more than it holds');
  assert.ok(RAIN.N.low < RAIN.N.medium && RAIN.N.medium < RAIN.N.high && RAIN.N.high <= 8000);
  const vs = r.mat.vertexShader;
  assert.ok(vs.includes('uniform float box, high;') && vs.includes(`${(-RAIN.FALL).toFixed(2)}`) && vs.includes('(0.85 + seed.w * 0.3)'));
  assert.ok(vs.includes('p = camP + mod(p - camP + box * 0.5, box) - box * 0.5;'), 'same wrap as dropAt');
  assert.ok(vs.includes('step(seed.w, wetP.y)'), 'lighter rain draws fewer drops');
  r.dispose(); setWeather(0, 0);
});

test('rain on a phone: as thick as on a big screen, never thinner than a pixel, and it comes at you when you ride into it', async () => {
  const THREE = await import('../vendor/three.module.min.js');
  // fewer drops, but in a smaller cube: at least as many in each cubic metre
  const thick = (q) => RAIN.N[q] / RAIN.CUBE[q] ** 3; assert.ok(thick('low') >= thick('medium') && thick('medium') >= thick('high') && RAIN.CUBE.low >= 12);
  // the cube sits before the camera, which stays inside it, and what is at its far end has faded out by then
  assert.ok(RAIN.AHEAD > 0.2 && RAIN.AHEAD < 0.45 && 0.5 + RAIN.AHEAD >= 0.8);
  const r = new R.Rain(new THREE.Scene(), RAIN.N.high), vs = r.mat.vertexShader; setWeather(1, 1);
  assert.ok(vs.includes('smoothstep(box * 0.5, box * 0.8, d)'));
  r.update(new THREE.Vector3(10, 5, 0), null, RAIN.N.low, RAIN.CUBE.low, new THREE.Vector3(0, 0, -1)); assert.equal(r.box.value, RAIN.CUBE.low);
  assert.ok(Math.abs(r.cam.z + RAIN.CUBE.low * RAIN.AHEAD) < 1e-6 && r.cam.x === 10);
  // the width in pixels, worked as the shader does: from right before the lens to the far end, on a small picture and a large one
  assert.ok(vs.includes(`wide = max(own, d * ${(2 * RAIN.PIXEL).toFixed(3)} / (projectionMatrix[1][1] * high))`));
  for (const high of [500, 900, 2000]) for (const f of [0.9, 1.4]) for (let d = 1; d < 25; d += 1) {
    const own = RAIN.WIDTH * (1 + d * 0.02), wide = Math.max(own, d * 2 * RAIN.PIXEL / (f * high)), px = 2 * wide * f * high / (2 * d);
    assert.ok(px >= 2 * RAIN.PIXEL - 1e-6, `${px} px at ${d} m`);
  }
  // standing still a streak falls almost straight; at speed it leans towards you, by no more than MOVE allows
  const still = R.streakOf(), fast = R.streakOf([0, 0, -12]), mad = R.streakOf([0, 0, -50]);
  assert.ok(Math.abs(still[1]) > 3 * Math.hypot(still[0], still[2])); assert.ok(fast[2] > 0.4 && fast[2] > still[2]); assert.ok(Math.abs(mad[2] - R.streakOf([0, 0, -RAIN.MOVE])[2]) < 1e-9);
  assert.ok(vs.includes('vec3 seen = vel - move') && vs.includes(`wp = p - seen * ${RAIN.SHUTTER.toFixed(3)}`));
  // how fast the camera goes is found from where it was: 10 m/s settles at 10, and a jump to another place is no speed
  const p = new THREE.Vector3(); r.update(p, null, 10, 15, null, 1 / 60); for (let i = 0; i < 120; i++) { p.z -= 10 / 60; r.update(p, null, 10, 15, null, 1 / 60); }
  assert.ok(Math.abs(r.move.z + 10) < 0.1, `${r.move.z}`); const was = r.move.z; p.x += 3000; r.update(p, null, 10, 15, null, 1 / 60); assert.ok(Math.abs(r.move.x) < 1e-6 && Math.abs(r.move.z) < Math.abs(was));
  r.dispose(); setWeather(0, 0);
});

test('drops hit the ground before you: on it, in view, gone in a moment, and none when it is dry', async () => {
  const THREE = await import('../vendor/three.module.min.js'), { DRIPS, dripAt } = R;
  let close = 0; for (let i = 0; i < 1000; i++) { const [a, b] = dripAt(i / 1000, (i * 0.618) % 1); assert.ok(a >= DRIPS.NEAR && a <= DRIPS.FAR && Math.abs(b) <= a * DRIPS.WIDE + 1e-9); if (a < (DRIPS.NEAR + DRIPS.FAR) / 2) close++; }
  assert.ok(close > 550, 'more of them close by, where they can be seen');
  const s = new THREE.Scene(), D = new R.Drips(s), at = new THREE.Vector3(100, 52, -40), look = new THREE.Vector3(0, -0.4, -0.9), hill = (x, z) => 50 + 0.1 * (x - 100) - 0.05 * (z + 40);
  setWeather(0, 0); D.update(0.016, at, look, hill, null); assert.equal(D.points.visible, false);
  setWeather(1, 1); for (let i = 0; i < 60; i++) D.update(1 / 60, at, look, hill, null, DRIPS.N.low);
  assert.equal(D.points.visible, true); assert.equal(D.points.geometry.drawRange.count, DRIPS.N.low);
  let ages = new Set(); for (let i = 0; i < DRIPS.N.low; i++) { const [x, y, z] = [0, 1, 2].map((k) => D.pos[i * 3 + k]); assert.ok(Math.abs(y - hill(x, z) - 0.02) < 1e-3, `on the ground: ${y - hill(x, z)}`); assert.ok(z < at.z - 1, 'ahead'); assert.ok(D.age[i] >= 0 && D.age[i] < DRIPS.LIFE + 1e-6); ages.add(Math.floor(D.age[i] / DRIPS.LIFE * 5)); }
  assert.ok(ages.size >= 4, 'not all at once');
  // where the ground is not loaded yet nothing lands
  for (let i = 0; i < 30; i++) D.update(1 / 60, at, look, () => NaN, null, DRIPS.N.low); for (let i = 0; i < DRIPS.N.low; i++) assert.ok(D.pos[i * 3 + 1] > 1e5);
  assert.ok(DRIPS.N.low <= 100 && DRIPS.N.high <= 300); setWeather(0, 0);
});

test('wet trails: mud instead of dust, deeper and longer-lasting tyre ruts, the rain hiss', async () => {
  const THREE = await import('../vendor/three.module.min.js');
  const { Dust, Tracks } = await import('../src/fx.js');
  assert.equal(kickup(0), DUST); assert.equal(kickup(1), MUD);
  const lum = (h) => { const c = new THREE.Color(h); return c.r + c.g + c.b; };
  assert.ok(lum(MUD.color) < lum(DUST.color) * 0.6, 'mud is dark');
  // mean height of a burst after 0.6 s: mud flicks up and drops; dust hangs in the air
  const mean = (kind) => {
    const d = new Dust(new THREE.Scene(), 200); d.setKind(kind);
    d.emit(0, 0, 0, 200, 1, 1);
    for (let i = 0; i < 36; i++) d.update(1 / 60);
    let y = 0, n = 0; for (let i = 0; i < 200; i++) if (d.life[i] > 0) { y += d.pos[i * 3 + 1]; n++; }
    return y / Math.max(n, 1);
  };
  assert.ok(mean(MUD) < mean(DUST) - 0.15, `mud ${mean(MUD)} vs dust ${mean(DUST)}`);
  const tr = new Tracks(new THREE.Scene(), 10);
  const now = () => tr.U.uAge.value.toArray().slice(1), dry = now(); tr.setWet(1);
  assert.ok(now()[0] > dry[0] && now()[1] > dry[1] * 2); tr.setWet(0); assert.deepEqual(now(), dry);
  const { rainGain } = await import('../src/sound.js');
  assert.equal(rainGain(0), 0); assert.ok(rainGain(1) > 0.05 && rainGain(1) < 0.2); assert.equal(rainGain(3), rainGain(1));
  assert.ok((await src('sound.js')).includes("'hub', 'rain',"), 'the rain loop is on the lease like every loop');
  const main = await src('main.js');
  assert.ok(main.includes('sound.rainLevel = snowing() ? 0 : WET[1]; dust.setKind(kickup(WET[0], WET[3])); spray.wet = WET[0] > 0.5; tracks.setWet(WET[0]);'));
});

test('everything outdoors gets wet: rocks, logs, jumps, bridges, roads and roofs, each in its own way', async () => {
  const THREE = await import('../vendor/three.module.min.js');
  const { wetten, wettenAs, WET_LOOK } = R;
  const { roadMaterial } = await import('../src/roads.js');
  const { facadeMaterial } = await import('../src/buildings.js');
  const lambert = () => ({ uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader });
  // the darkening lands AFTER the material's own colour code (the road shader sets diffuseColor outright)
  const road = roadMaterial(), sh = lambert(); road.onBeforeCompile(sh);
  const f = sh.fragmentShader, dark = f.indexOf(`diffuseColor.rgb *= 1.0 - ${(1 - WET_LOOK.asphalt[0]).toFixed(2)} * wetP.x;`);
  assert.ok(dark > f.indexOf('diffuseColor.rgb = mix(c,') && dark < f.indexOf('#include <alphamap_fragment>'));
  assert.ok(f.indexOf('wetFlatG') < f.indexOf('#include <opaque_fragment>') && f.includes(`${WET_LOOK.asphalt[1].toFixed(2)} * wetFres(`));
  assert.equal(sh.uniforms.wetP.value, WET);
  assert.ok(road.customProgramCacheKey().startsWith(`dl-road-13|wet${WET_LOOK.asphalt[0]}/${WET_LOOK.asphalt[1]}/0|of-asphalt`), 'its own program, not shared with dry roads');
  const fac = facadeMaterial(), fs = lambert(); fac.onBeforeCompile(fs);
  assert.ok(fs.fragmentShader.includes('uniform float uLit;') && fs.fragmentShader.includes('wetP.x'), 'facade code kept, wet added');
  // plain materials: two different looks never share a program
  const a = wettenAs(new THREE.MeshLambertMaterial(), 'rock'), b = wettenAs(new THREE.MeshLambertMaterial(), 'wood');
  assert.notEqual(a.customProgramCacheKey(), b.customProgramCacheKey());
  // the looks: asphalt shines most, walls barely change; all darken, none brighten
  for (const [kind, [k, sheen]] of Object.entries(WET_LOOK)) assert.ok(k > 0.4 && k < 1 && sheen >= 0 && sheen <= 0.5, kind);
  assert.ok(WET_LOOK.asphalt[1] > WET_LOOK.soil[1] && WET_LOOK.wall[1] < WET_LOOK.rock[1]);
  void wetten;
  // every outdoor material site uses it
  const uses = { 'world.js': ["'wood'", "'soil'"], 'crags.js': ["'rock'"], 'rocks.js': ["'rock'", "'wood'"], 'forest.js': ["'rock'"], 'deadwood.js': ["'wood'"], 'bridges.js': ["'wood'"], 'buildings.js': ["'roof'"], 'roads.js': ["'asphalt'"] };
  for (const [file, kinds] of Object.entries(uses)) { const s = await src(file); for (const k of kinds) assert.ok(s.includes(`, ${k})`) || s.includes(`, ${k}, `), `${file} wets ${k}`); }
});

test('puddles stand in the deep of a rut on level trail, seldom where it falls away, and mirror trees before a sky no brighter than the real one', async () => {
  const { puddleLevel, mirrorTop, PUDDLE_PARS, WET_SKY } = R, P = RAIN.PUDDLE, M = RAIN.MIRROR, wet = (...a) => puddleLevel(...a) > P.SHORE;
  const grade = (g) => 1 / Math.hypot(1, g);   // world normal.y on a trail that falls g m a metre
  assert.ok(!wet(0.95, 0, 0, grade(0.35)), 'not even the deepest rut holds any on a steep fall'); assert.ok(wet(0.7, 0) && !wet(0.5, 0), 'deep ruts hold water, shallow ones do not'); assert.ok(!wet(0.9, 1), 'never up to the brim of the rut');
  for (let d = 0.5; d < 1; d += 0.05) for (let o = 0; o < 1; o += 0.1) assert.ok(puddleLevel(d, o + 0.1) < puddleLevel(d, o) && puddleLevel(d + 0.05, o) > puddleLevel(d, o));
  // how much of the line is under water by grade
  const share = (g) => { let k = 0; for (let i = 0; i < 20000; i++) { const d = R.puddleDeep(i * 0.05); assert.ok(d > 0 && d < 1); if (wet(d, 0, 0, grade(g))) k++; } return k / 20000; };
  assert.ok(share(0) > 0.15 && share(0) < 0.5, `${share(0)} of a level line`); assert.ok(Math.abs(share(0.08) - share(0)) < 0.03, 'a gentle grade is as good as level'); assert.ok(share(0.35) < 0.06, `${share(0.35)} of a steep one`);
  // the trees in it: deep in the woods far taller than in the open, never the same twice running, never over their top
  let a = 0, b = 0; for (let i = 0; i < 400; i++) { const az = -Math.PI + i * 0.0157, o = mirrorTop(az, 0), w = mirrorTop(az, 1); assert.ok(o >= M.OPEN[0] - 1e-9 && o <= M.OPEN[1] && w >= M.WOODS[0] - 1e-9 && w <= M.WOODS[1]); a += o; b += w; } assert.ok(b > a * 2.5);
  // the sky the wet film and the puddles take is the haze's colour cut to what the sky is drawn at, and the trees are darker still
  assert.ok(WET_SKY.includes(`fogColor * ${RAIN.SKY.toFixed(2)}`) && RAIN.SKY <= 0.6 && M.K <= 1 && M.DARK.every((v) => v < M.K / 4)); assert.ok(PUDDLE_PARS.includes(P.BOWL.toFixed(3)) && PUDDLE_PARS.includes(P.DRAIN.toFixed(3)));
});

test('grass, shrubs, ferns, sprigs, leaves and far shrubs darken in the rain with the ground, after their own colour, and not when dry', async () => {
  const THREE = await import('../vendor/three.module.min.js'), { DAMP } = R, { plantMaterial } = await import('../src/understory.js'), { strewMaterial } = await import('../src/strew.js'), { scrubMaterial } = await import('../src/scrub.js');
  assert.ok(DAMP >= RAIN.DARK && DAMP < 0.85, 'about as much as the ground');
  const L = THREE.ShaderLib.lambert, U = { value: 1 }, had = globalThis.document; globalThis.document = { createElement: () => ({ getContext: () => null }) };
  try {
    for (const m of [plantMaterial(U, true), plantMaterial(U, false), strewMaterial(U), scrubMaterial(U)]) {
      const sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; m.onBeforeCompile(sh); const f = sh.fragmentShader, i = f.indexOf(`diffuseColor.rgb *= 1.0 - ${(1 - DAMP).toFixed(2)} * wetP.x;`);
      assert.equal(sh.uniforms.wetP, WET_U); assert.equal(f.split('uniform vec4 wetP;').length, 2, 'declared once'); assert.ok(i > f.indexOf('diffuseColor = ') && i > f.lastIndexOf('diffuseColor.rgb = v') && i < f.indexOf('#include <opaque_fragment>'));
    }
  } finally { if (had) globalThis.document = had; else delete globalThis.document; }
  assert.match(await src('grass.js'), /dampen\(sh\);\n {4}if \(!flower\) sh\.fragmentShader[^\n]*\n {4}if \(!flower\) \{ lightOnce/);
});

test('the wheels know the water you see: the same sums as the trail shader, on straight and bent trails, and none on dry, steep or built ground', async () => {
  const { World } = await import('../src/world.js'), { TrailIndex } = await import('../src/trails.js'), { puddleDeep, puddleBend, rutSide, puddleLevel, PUDDLE_PARS } = R, was = [...WET];
  // a trail round a bend, sampled every 1.5 m as areaSteps does
  const line = (width) => { const pts = Array.from({ length: 401 }, (_, i) => ({ x: 80 * Math.sin(i / 400 * 2.4), z: 80 - 80 * Math.cos(i / 400 * 2.4) })), t = { kind: 'mtb', width, pts, samples: [] }; let s = 0; pts.forEach((p, i) => { if (i) s += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z); if (i % 3 === 0) t.samples.push({ ...p, s }); }); return t; };
  const world = (t, slope = 0, built = 0) => ({ index: new TrailIndex([t]), deepAt: () => 0, features: { height: () => built }, height: (x, z) => slope * 80 * Math.atan2(x, 80 - z) }), at = (w, x, z) => World.prototype.poolAt.call(w, x, z);
  try {
    setWeather(1, 1);
    for (const width of [1.3, 3.2]) {
      const t = line(width), w = world(t), hw = width / 2, S = t.samples; let wet = 0, n = 0;
      for (let i = 2; i < S.length - 2; i++) for (const lat of [-0.8, -0.45, -0.2, 0, 0.2, 0.45, 0.8]) {
        const a = S[i - 1], b = S[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / L, dz = (b.z - a.z) / L, l = lat * hw, got = at(w, S[i].x - dz * l, S[i].z + dx * l);
        const want = Math.min(1, Math.max(0, (puddleLevel(puddleDeep(S[i].s), rutSide(l, hw), puddleBend(l, S[i].s)) - RAIN.PUDDLE.SHORE) / 0.12)); assert.ok(Math.abs(got - want) < 0.06, `${got} for ${want} at ${S[i].s.toFixed(1)} m, ${l.toFixed(2)} to the side`); n++; if (got > 0) wet++;
      }
      assert.ok(wet > n * 0.08 && wet < n * 0.5, `${wet} of ${n}`);
      assert.ok(S.every((p) => at(world(t, 0, 0.5), p.x, p.z) === 0), 'none on a jump'); assert.ok(at(w, S[20].x + 40, S[20].z + 40) === 0, 'none off the trail');
      const rut = width > 2 ? hw * 0.45 : 0, up = S.slice(2, -2).map((p) => { const r = Math.hypot(p.x, 80 - p.z), k = 1 + rut / r; return { x: p.x * k, z: 80 - (80 - p.z) * k }; }), steep = up.filter((p) => at(world(t, 0.5), p.x, p.z) > 0).length, level = up.filter((p) => at(w, p.x, p.z) > 0).length;
      if (width > 2) assert.ok(S.every((p) => at(w, p.x, p.z) === 0), 'a wide trail is dry between its two ruts'); assert.ok(level > up.length * 0.15 && steep < level * 0.4, `${steep} on a trail that climbs, ${level} were it level`);
    }
    setWeather(0, 0); const t = line(1.3), w = world(t); assert.ok(t.samples.every((p) => at(w, p.x, p.z) === 0), 'dry: no water');
  } finally { WET.set(was); }
  // the shader's own words for how deep a rut is, run here
  const body = PUDDLE_PARS.match(/float puddleDeep\(float al\) \{ return ([^;]+); \}/)[1], glsl = new Function('al', 'sin', `return ${body}`); for (let al = 0; al < 4000; al += 7.3) assert.ok(Math.abs(glsl(al, Math.sin) - puddleDeep(al)) < 1e-9);
  // ... and for how its outline bends: no puddle is an oval, yet none grows or shrinks by it on the whole
  const bent = PUDDLE_PARS.match(/float puddleBend\(vec2 q\) \{ return ([^;]+); \}/)[1].replace(/q\.x/g, 'x').replace(/q\.y/g, 'y'), bend = new Function('x', 'y', 'sin', `return ${bent}`); let sum = 0, big = 0, k = 0;
  for (let al = 0; al < 400; al += 0.31) for (let lat = -1.5; lat <= 1.5; lat += 0.25) { const v = puddleBend(lat, al); assert.ok(Math.abs(bend(lat, al, Math.sin) - v) < 1e-9); sum += v; big = Math.max(big, Math.abs(v)); k++; } assert.ok(Math.abs(sum / k) < 0.01 && big > 0.08 && big < 0.17, `${sum / k} ${big}`);
  const code = await src('world.js'); assert.match(code, /\+ puddleBend\(q\), \(vec4/); assert.match(code, /rutD = min\(d1, mix\(9\.0, d2, wide\)\) \/ \(hw \* mix\(0\.8, 0\.45, wide\)\)/); assert.match(code, /float deep = puddleDeep\(al\)/);
});
