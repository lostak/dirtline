// What things are made of (src/matter.js): the shine against three's own formulas, what a surface sends back never more than what falls on it, each kind
// against what is measured of such things, and every material on the ground says what it is of
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import '../src/scene.js';
import { BY_WET, EARTH, FOLIAGE, MATTER, MATTER_AT, MATTER_GLSL, SHINE, installMatter, isMatter, matterAs, partOf, roughOf, shine, skyShine } from '../src/matter.js';
import { wettenAs } from '../src/rain.js';
import { groundMaterial, jumpMaterial, trailMaterial, treeMaterial } from '../src/world.js';
import { fab } from './three-light.js';

const norm = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const between = (R, F, l, v) => { const h = norm(l.map((c, i) => c + v[i])); return shine(R, F, l[1], v[1], Math.max(0, h[1]), Math.max(0, dot(v, h))); };
const dir = (up, round) => { const s = Math.sqrt(1 - up * up); return [s * Math.cos(round), up, s * Math.sin(round)]; };
// three's: GGX with Smith's height-correlated shadowing, as in its lights_physical_pars_fragment
const ggx = (R, F, nl, nv, nh, vh) => { const a2 = R ** 4, d = nh * nh * (a2 - 1) + 1, V = 0.5 / (nl * Math.sqrt(a2 + (1 - a2) * nv * nv) + nv * Math.sqrt(a2 + (1 - a2) * nl * nl)); return a2 / (Math.PI * d * d) * V * (F + (1 - F) * (1 - vh) ** 5); };

test('the sun\'s shine is GGX: three\'s own, the same both ways round, and brightest where the light bounces to', () => {
  let worst = 0; for (const R of [0.25, 0.4, 0.6, 0.8, 0.95]) for (const lu of [0.2, 0.5, 0.9]) for (const vu of [0.2, 0.5, 0.9]) for (const r of [0, 0.7, 1.6, 2.6, Math.PI]) {
    const l = dir(lu, 0), v = dir(vu, r), h = norm(l.map((c, i) => c + v[i])), mine = between(R, 0.04, l, v), theirs = ggx(R, 0.04, lu, vu, h[1], dot(v, h));
    worst = Math.max(worst, Math.abs(mine / theirs - 1)); assert.ok(Math.abs(mine - between(R, 0.04, v, l)) < 1e-9 * mine + 1e-12, 'Helmholtz');
  }
  assert.ok(worst < 1e-6, `off by ${worst}`);
  for (const R of [0.2, 0.4, 0.55]) { const l = dir(0.6, 0), there = between(R, 0.04, l, dir(0.6, Math.PI)); for (const r of [0, 1, 2]) assert.ok(there > 3 * between(R, 0.04, l, dir(0.6, r)), `R ${R}: ${r}`); }
});

test('no surface sends back more light than falls on it, and a flat look along it always shows more of what is before it', () => {
  // the light that leaves, summed over the half round: what it mirrors, and what is left of its own colour (white paint, the worst there is)
  for (const [k, m] of Object.entries(MATTER)) for (const lu of [0.15, 0.4, 0.8, 1]) {
    const l = dir(lu, 0), N = 60, A = 90; let out = 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < A; j++) { const up = (i + 0.5) / N, v = dir(up, (j + 0.5) / A * 2 * Math.PI), h = norm(l.map((c, n) => c + v[n])), F0 = m.F + (0.9 - m.F) * m.M, F = F0 + (1 - F0) * (1 - Math.max(0, dot(v, h))) ** 5; out += (Math.sqrt(m.K) * between(m.R, F0, l, v) + (1 - m.M) * (1 - F) * 0.88 / Math.PI) * up * 2 * Math.PI / (N * A); }
    assert.ok(out < 1.03 && out > 0.45, `${k}, sun at ${lu}: ${out.toFixed(3)}`);
  }
  for (const m of Object.values(MATTER)) { let was = 0; for (const nv of [1, 0.7, 0.4, 0.2, 0.05]) { const [a, b] = skyShine(m.R, nv), e = m.F * a + b; assert.ok(e >= was - 0.002 && e > 0 && e < 1, `${m.R} ${nv}`); was = e; } }
});

test('the sky\'s share is three\'s own fit', () => { for (const R of [0.2, 0.5, 0.9]) for (const nv of [0.05, 0.3, 0.7, 1]) { const a = skyShine(R, nv), b = fab(R, nv); assert.ok(Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9); } });

test('each kind of thing is as rough as such things are, and mirrors as much', () => {
  const R = (k) => MATTER[k].R; assert.ok(R('steel') < R('paint') + 0.05 && R('paint') < R('wood') && R('leaf') > 0.7 && R('needle') > R('leaf') && R('wood') < R('rock') && R('rock') < R('asphalt') && R('asphalt') < R('bark') && R('bark') < R('soil'));
  for (const [k, m] of Object.entries(MATTER)) { assert.ok(m.R > 0.3 && m.R <= 0.95 && m.K > 0 && m.K <= 1, k); assert.ok(m.M ? m.F >= 0.5 : m.F >= 0.02 && m.F <= 0.05, `${k}: what is no metal mirrors 2 to 5 % head on`); }
  // pale and worn is smoother, wet much smoother, and never a mirror whose spark is smaller than a dot
  for (const k of Object.keys(MATTER)) { assert.ok(roughOf(k, 0.6) <= roughOf(k, 0.18) && roughOf(k, 0.18) <= roughOf(k, 0.02), k); assert.ok(roughOf(k, 0.18, 1) < 0.6 * roughOf(k) + 1e-9 || roughOf(k, 0.18, 1) === SHINE.LEAST); for (const l of [0, 0.2, 1]) for (const w of [0, 1]) { const r = roughOf(k, l, w); assert.ok(r >= SHINE.LEAST && r <= 1); } }
  assert.ok(Math.abs(roughOf('rock') - MATTER.rock.R) < 1e-9, 'the middle grey is the kind\'s own');
});

test('it is in three\'s Lambert light once, a material that says nothing is as it was, and what lies on the ground says what it is', () => {
  const C = THREE.ShaderChunk, L = C.lights_lambert_pars_fragment; assert.equal(installMatter(), false); assert.equal(L.split(MATTER_GLSL.trim().split('\n')[1]).length, 2);
  assert.ok(L.includes('float matR = 0.0'), 'chalk unless said'); assert.ok(L.includes('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );') && L.includes('reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );'), 'three\'s own still there');
  assert.ok(C.lights_fragment_begin.includes('treeSS_y = treeSS.y;'), 'under a tree less of the sky is mirrored');
  const shader = (m) => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; m.onBeforeCompile(sh); return sh.fragmentShader; };
  for (const k of Object.keys(BY_WET)) { const m = wettenAs(new THREE.MeshLambertMaterial(), k), f = shader(m); assert.ok(f.includes(isMatter(BY_WET[k])) && f.indexOf(isMatter(BY_WET[k])) < f.indexOf(MATTER_AT), k); assert.ok(m.customProgramCacheKey().endsWith(`|of-${BY_WET[k]}`)); }
  const a = wettenAs(new THREE.MeshLambertMaterial(), 'roof'), b = wettenAs(new THREE.MeshLambertMaterial(), 'roof', undefined, 'rock'); assert.notEqual(a.customProgramCacheKey(), b.customProgramCacheKey(), 'two kinds are two programs');
  assert.ok(!shader(wettenAs(new THREE.MeshLambertMaterial(), 'roof', undefined, null)).includes('matter('), 'null: it says so itself');
  for (const m of [groundMaterial(), trailMaterial()]) assert.ok(shader(m).includes(EARTH)); assert.ok(shader(wettenAs(jumpMaterial(), 'wood', 0, 'soil', EARTH)).includes(EARTH));
  assert.ok(shader(treeMaterial()).includes(isMatter('leaf')) && FOLIAGE('x').includes(partOf('needle', '1.0')));
});

test('two materials with other parts have other programs', () => {
  const k = (more) => matterAs(new THREE.MeshLambertMaterial(), 'paint', more).customProgramCacheKey(); assert.notEqual(k('matR = 0.1;'), k('matR = 0.2;'));
});

test('no file writes a roughness of its own: the kinds are in one place', () => {
  const dir = new URL('../src/', import.meta.url); for (const n of readdirSync(dir)) if (n.endsWith('.js') && n !== 'matter.js') assert.ok(!/matter\(vec4/.test(readFileSync(new URL(n, dir), 'utf8')), n);
});
