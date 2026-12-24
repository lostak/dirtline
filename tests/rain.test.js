// Rain: drops round the camera, wet ground and trails, puddles, mud, the rain hiss (src/rain.js and its users)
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
  assert.ok(t.fragmentShader.indexOf('tPud = ') < t.fragmentShader.indexOf('if (tPud > 0.01) {\n          vec2 rg = wetRings'), 'puddle mask before the normal');
  assert.ok(/wetFlat \*=\s*1\.0 - pk/.test(t.fragmentShader) && t.fragmentShader.includes('wetFres(ndvW)'));
  const w = sh(); waterMaterial({ value: 0 }).onBeforeCompile(w);
  assert.equal(w.uniforms.wetP.value, WET); assert.ok(w.fragmentShader.includes('wg += wetRings(wp)'));
  // the ground material builds a canvas texture (no DOM here): check its source instead
  const world = await src('world.js');
  assert.ok(world.includes('sh.uniforms.wetP = WET_U;') && world.includes("diffuseColor.rgb *= 1.0 - ${(1 - RAIN.DARK).toFixed(2)} * wetP.x;\n        float wetFlat"));
  assert.ok(world.includes(".replace('#include <opaque_fragment>', WET_SKY + WET_SHEEN + (sea ?"));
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
  assert.ok(vs.includes(`float box = ${RAIN.BOX.toFixed(1)};`) && vs.includes(`${(-RAIN.FALL).toFixed(2)}`) && vs.includes('(0.85 + seed.w * 0.3)'));
  assert.ok(vs.includes('p = camP + mod(p - camP + box * 0.5, box) - box * 0.5;'), 'same wrap as dropAt');
  assert.ok(vs.includes('step(seed.w, wetP.y)'), 'lighter rain draws fewer drops');
  r.dispose(); setWeather(0, 0);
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
  const dry = [tr.base, tr.fade]; tr.setWet(1);
  assert.ok(tr.base > dry[0] && tr.fade > dry[1] * 2); tr.setWet(0); assert.deepEqual([tr.base, tr.fade], dry);
  const { rainGain } = await import('../src/sound.js');
  assert.equal(rainGain(0), 0); assert.ok(rainGain(1) > 0.05 && rainGain(1) < 0.2); assert.equal(rainGain(3), rainGain(1));
  assert.ok((await src('sound.js')).includes("'hub', 'rain']"), 'the rain loop is on the lease like every loop');
  const main = await src('main.js');
  assert.ok(main.includes('sound.rainLevel = WET[1]; dust.setKind(kickup(WET[0])); tracks.setWet(WET[0]);'));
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
  assert.equal(road.customProgramCacheKey(), `dl-road-3|wet${WET_LOOK.asphalt[0]}/${WET_LOOK.asphalt[1]}`, 'its own program, not shared with dry roads');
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
  const uses = { 'world.js': ["'wood'", "'soil'"], 'crags.js': ["'rock'"], 'rocks.js': ["'rock'", "'wood'"], 'forest.js': ["'rock'", "'wood'"], 'bridges.js': ["'wood'"], 'buildings.js': ["'roof'"], 'roads.js': ["'asphalt'"] };
  for (const [file, kinds] of Object.entries(uses)) { const s = await src(file); for (const k of kinds) assert.ok(s.includes(`, ${k})`), `${file} wets ${k}`); }
});

test('puddles stand in the deep of a rut on level trail, seldom where it falls away, and mirror trees before a sky no brighter than the real one', async () => {
  const { puddleLevel, mirrorTop, PUDDLE_PARS, WET_SKY } = R, P = RAIN.PUDDLE, M = RAIN.MIRROR, wet = (...a) => puddleLevel(...a) > P.SHORE;
  const grade = (g) => 1 / Math.hypot(1, g);   // world normal.y on a trail that falls g m a metre
  assert.ok(wet(0.7, 0) && !wet(0.5, 0), 'deep ruts hold water, shallow ones do not'); assert.ok(!wet(0.9, 1), 'never up to the brim of the rut');
  for (let d = 0.5; d < 1; d += 0.05) for (let o = 0; o < 1; o += 0.1) assert.ok(puddleLevel(d, o + 0.1) < puddleLevel(d, o) && puddleLevel(d + 0.05, o) > puddleLevel(d, o));
  // on the noise the shader draws from (two octaves of it, .62 and .38), how much of the line is under water by grade
  const h = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); }, n1 = (x) => { const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return h(i) * (1 - s) + h(i + 1) * s; };
  const share = (g) => { let k = 0; for (let i = 0; i < 20000; i++) if (wet(n1(i * 0.05 * 0.19 + 7) * 0.62 + n1(i * 0.05 * 0.47 + 91) * 0.38, 0, 0, grade(g))) k++; return k / 20000; };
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
  assert.match(await src('grass.js'), /dampen\(sh\);\n {4}if \(!flower\) \{ lightOnce/);
});
