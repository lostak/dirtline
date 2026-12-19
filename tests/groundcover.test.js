// Ground cover up close (src/groundcover.js): what the photo shows, and the shader reading it the same way
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from '../vendor/three.module.min.js';
import { COVER, coverOf, COVER_MAP, COVER_BUMP, COVER_PARS } from '../src/groundcover.js';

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

test('cover: the shader uses the same thresholds and order as coverOf, near the rider only', () => {
  const f = (n) => n.toFixed(3);
  assert.ok(COVER_MAP.includes(`float litter = smoothstep(${f(COVER.DARK[1])}, ${f(COVER.DARK[0])}, lumC);`));
  assert.ok(COVER_MAP.includes(`float veg = (1.0 - litter) * smoothstep(${f(COVER.VEG[0])}, ${f(COVER.VEG[1])}, pc.g / max(max(pc.r, pc.b), 1e-4));`));
  assert.ok(COVER_MAP.includes(`smoothstep(${f(COVER.STONE[0])}, ${f(COVER.STONE[1])}, lumC) * (1.0 - smoothstep(${f(COVER.SAT * 0.6)}, ${f(COVER.SAT)}, satC))`));
  assert.ok(COVER_MAP.includes(`1.0 - smoothstep(${COVER.NEAR[0].toFixed(1)}, ${COVER.NEAR[1].toFixed(1)}, camD)`));
  assert.ok(COVER.NEAR[0] < COVER.NEAR[1] && COVER.NEAR[1] <= 80, 'detail only where the photo is coarser than the screen');
  // the photo's colour is kept on average: each surface's multiplier centres near 1 for mid noise (0.5)
  const mids = { grass: 0.55 + 0.5 * 0.85, litter: 0.55 + 0.5 * 0.55 + 0.5 * 0.3, soil: 0.75 + 0.5 * 0.5 };
  for (const [k, v] of Object.entries(mids)) assert.ok(v > 0.9 && v < 1.1, `${k} ${v}`);
  assert.ok(COVER_MAP.includes('vec3 grassC = pc * (0.55 + blades * 0.85)') && COVER_MAP.includes('vec3 litC = pc * (0.55 + sp * 0.55 + sp2 * 0.3)') && COVER_MAP.includes('vec3 soilC = pc * (0.75 + clod * 0.5)'));
  // all of it behind the define, and the bump's derivatives outside any branch
  assert.ok(COVER_MAP.trim().startsWith('#ifdef GROUND_COVER') && COVER_BUMP.trim().startsWith('#ifdef GROUND_COVER'));
  assert.ok(!/if\s*\(/.test(COVER_BUMP), 'dFdx/dFdy in uniform control flow');
  assert.ok(COVER_PARS.includes('float gcH = 0.0;'));
});

test('cover: on Medium and High riding tiles, never on the backdrop or far view', async () => {
  const { QUALITY } = await import('../src/world.js');
  assert.equal(!!QUALITY.low.cover, false); assert.equal(QUALITY.medium.cover, true); assert.equal(QUALITY.high.cover, true);
  const src = await readFile(new URL('../src/world.js', import.meta.url), 'utf8');
  assert.ok(src.includes('groundMaterial(null, !!this.q.cover)'));
  assert.ok(src.includes('groundMaterial(this.hole))') && src.includes('groundMaterial(this.farHole))'), 'backdrop and far ring stay plain');
  assert.ok(src.includes("if (cover) m.defines = { GROUND_COVER: '' };") && src.includes("'dirtline-ground2' + (cover ? '-cover' : '')"), 'own program per variant');
  assert.ok(src.includes(".replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\\n' + COVER_BUMP)"));
  // cover runs on the photo's colours: before the rock blend and photoTrue
  assert.ok(src.indexOf('${COVER_MAP}') < src.indexOf('float steep = smoothstep(0.8, 0.6, wn.y);') && src.indexOf('${COVER_MAP}') < src.indexOf('diffuseColor.rgb = photoTrue(diffuseColor.rgb);'));
});
