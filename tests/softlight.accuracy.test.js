// What Low has in place of a pass over the finished frame (src/softlight.js): halos round what shines, beams where the sun comes through the
// trees, and the shade at the foot of what stands along the roads (Street.shade, src/street.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import '../src/terrainshade.js';
import { TSH, OccField, GroundGrid } from '../src/treeshade.js';
import { SOFT, softOn, setSoft, BOARD_HALO, LAMP_HALO, boardHalo, lampHalo, looks, beamAt, overLand, Beams } from '../src/softlight.js';
import { LIGHTS } from '../src/scene.js';
import { buildRider, disposeRider } from '../src/model.js';
import { Boards, lookOf } from '../src/shopfront.js';
import { BAY, paintBays } from '../src/facade-paint.js';
import { Street, STREET } from '../src/street.js';
import { GSHADE, GroundShade } from '../src/groundshade.js';

const flat = () => 0, N = 256, W = N * TSH.CELL, G = () => { const g = new GroundGrid(N / 4 + 1, TSH.GCELL, -W / 2, -W / 2); g.h.fill(0); return g; };
const sun = new THREE.Vector3(...LIGHTS.golden.dir).normalize(), hl = Math.hypot(sun.x, sun.z), run = Math.min(TSH.MAX_RUN, hl / sun.y), RUN = [sun.x / hl * run, sun.z / hl * run];
const field = (trees) => { const F = new OccField(N, TSH.CELL, -W / 2, -W / 2); for (const [x, z] of trees) F.stamp(x, 0, z, 1, 0, sun, flat); return F; };

test('only on Low, and only by a light in which something shines', () => {
  const now = () => [softOn.value, +BOARD_HALO.visible, +LAMP_HALO.visible].join('');
  setSoft(true, 1, 1); assert.equal(now(), '111'); setSoft(false, 1, 1); assert.equal(now(), '000'); setSoft(true, 0, 0); assert.equal(now(), '000'); setSoft(true, 0.3, 0); assert.equal(now(), '110');
  setSoft(false, 0, 0); for (const k of ['day', 'night']) assert.equal(LIGHTS[k].lit > 0, k === 'night'); assert.equal(LIGHTS.night.rays, 0);
});

test('a window shines on the wall round it: most beside the pane, little at the edge of its bay, nothing without glass', () => {
  // what the texture unit holds at each smaller size: the mean of the pane's mask
  const n = BAY.N, px = paintBays(), level = (k, l) => { const m = n >> l, s = 1 << l, o = new Float32Array(m * m); for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { let v = 0; for (let b = 0; b < s; b++) for (let a = 0; a < s; a++) v += px[((k * n + y * s + b) * n + x * s + a) * 4 + 1] / 255; o[y * m + x] = v / s / s; } return { m, o }; };
  for (const kind of [BAY.CASEMENT, BAY.PAIR, BAY.SASH]) {
    const A = level(kind, SOFT.WINDOW.NEAR), B = level(kind, SOFT.WINDOW.FAR), read = ({ m, o }, u, v) => { const x = u * m - 0.5, y = v * m - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, at = (p, q) => o[((q + m) % m) * m + ((p + m) % m)]; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; };
    const glow = (u, v) => { const d = Math.min(1, Math.min(u, 1 - u) / SOFT.WINDOW.EDGE); return d * d * (3 - 2 * d) * (SOFT.WINDOW.SHARE[0] * read(A, u, v) + SOFT.WINDOW.SHARE[1] * read(B, u, v)); };
    const pane = (u, v) => px[((kind * n + Math.floor(v * n)) * n + Math.floor(u * n)) * 4 + 1] > 128; let mid = null; for (let q = 0.3; q < 0.8 && !mid; q += 0.02) if (pane(0.4, q)) mid = q; assert.ok(mid, 'has a pane');
    let left = 0.4; while (left > 0 && pane(left, mid)) left -= 0.01; const by = glow(left - 0.04, mid), off = glow(0.02, mid); assert.ok(by > 0.03, `${kind}: ${by}`); assert.ok(off < by * 0.35, `${off} ${by}`); assert.ok(glow(0.4, mid) < 0.35, 'and never washes the wall out');
  }
  const src = readFileSync(new URL('../src/buildings.js', import.meta.url), 'utf8'); assert.match(src, /softOn > 0\.5 && in1 > 0\.5 && shop < 0\.5 && rnd <= .{0,24}uLit\) halo/);
});

test('a board glows round its edge and fades to nothing; riders carry one halo each, gone with them, a ghost none', () => {
  assert.equal(boardHalo(0, 0, 3, 0.6), SOFT.BOARD.GAIN); assert.equal(boardHalo(1.5 + SOFT.BOARD.OUT, 0, 3, 0.6), 0); let last = 1; for (let d = 0; d < 0.7; d += 0.1) { const v = boardHalo(0, 0.3 + d, 3, 0.6); assert.ok(v < last); last = v; }
  const halos = (o) => { let n = 0; o.traverse((m) => { if (m.material === LAMP_HALO) n++; }); return n; }, r = buildRider(), g = buildRider({ ghost: true }); assert.equal(halos(r), 1); assert.equal(halos(g), 0);
  let gone = 0; const geo = lampHalo().geometry, on = () => gone++; geo.addEventListener('dispose', on); LAMP_HALO.addEventListener('dispose', on); disposeRider(r); disposeRider(g); assert.equal(gone, 0, 'the others still wear it');
  const w = geo.attributes.spot; for (let i = 0; i < 8; i++) assert.equal(Math.sign(w.getW(i)), i < 4 ? -1 : 1);   // the lamp shines ahead (-z), the red one back
});

test('the beams: all of the air lit in the open, none of it deep behind a row of trees, stripes between two', () => {
  const g = G(), open = field([]), d = (yaw, up) => { const c = Math.cos(up); return [Math.sin(yaw) * c, Math.sin(up), Math.cos(yaw) * c]; }, to = Math.atan2(sun.x, sun.z), up = Math.asin(sun.y) * 0.4;
  assert.ok(Math.abs(looks().reduce((s, q) => s + q[1], 0) - 1) < 1e-9); assert.ok(looks()[0][0] > SOFT.BEAM.FROM && looks().at(-1)[0] < SOFT.BEAM.TO);
  assert.ok(Math.abs(beamAt(open, g, 0, 2, 0, d(to, up), RUN) - 1) < 1e-6);
  // a gap in a wall of spruces 12 m ahead, toward the sun
  const px = -sun.z / hl, pz = sun.x / hl, wall = []; for (let s = -40; s <= 40; s += 1.6) for (const k of [30, 34]) if (Math.abs(s) > 3) wall.push([sun.x / hl * k + px * s, sun.z / hl * k + pz * s]);
  const F = field(wall), gap = beamAt(F, g, 0, 2, 0, d(to, 0.02), RUN), side = beamAt(F, g, px * 12, 2, pz * 12, d(to, 0.02), RUN); assert.ok(gap > side + 0.3, `${gap} ${side}`);
  assert.ok(beamAt(F, g, 0, 2, 0, d(to, -0.5), RUN) < 0.35, 'none of it from under the ground');
});

test('the sun behind a mountain sends none, and with the back to it nothing is drawn', () => {
  const c = { x: 0, y: 2, z: 0 }; assert.equal(overLand(c, sun, flat), 1); const l = hl, hill = (x, z) => Math.max(0, (x * sun.x + z * sun.z) / l - 300) * 0.6; assert.equal(overLand(c, sun, hill), 0); assert.equal(overLand(c, sun, () => null), 1);
  const s = new THREE.Scene(), B = new Beams(s), cam = new THREE.PerspectiveCamera(60, 0.5), shade = { field: field([]) }, go = (on = true, rays = LIGHTS.golden.rays, high = flat) => { for (let i = 0; i < 60; i++) B.update(0.1, on, cam, sun, rays, new THREE.Color(1, 0.9, 0.7), shade, high); return B.mesh.visible; };
  cam.lookAt(sun.x, 0, sun.z); cam.updateMatrixWorld(); assert.ok(go()); const at = new THREE.Vector3().setFromMatrixPosition(B.mesh.matrix); assert.ok(at.distanceTo(sun.clone().multiplyScalar(SOFT.BEAM.FROM)) < 1e-6, 'right in front of the sun');
  // with the pass over the finished frame (Medium, High) they are there too, handed over as linear light
  go(); const tint = B.mat.uniforms.tint.value, low = tint.toArray(), hue = [1, 0.9, 0.7]; B.update(0.1, true, cam, sun, LIGHTS.golden.rays, new THREE.Color(...hue), shade, flat, true); assert.ok(B.mesh.visible);
  tint.toArray().forEach((v, i) => assert.ok(Math.abs(v / low[i] - hue[i] ** 1.2 * SOFT.BEAM.DEEP / SOFT.BEAM.GAIN) < 0.01, `${v} for ${low[i]}`));
  assert.ok(!go(true, 0)); assert.ok(go()); assert.ok(!go(true, 0.6, hill)); assert.ok(!go(false)); go(); cam.lookAt(-sun.x, 0, -sun.z); cam.updateMatrixWorld(); assert.ok(!go());
});

test('what stands along the road has shade at its foot: each once, on the slope, no shadow where the shadow map draws it', () => {
  const slope = (x, z) => 5 + x * 0.03 - z * 0.02, S = new Street(new THREE.Group(), { ground: slope, roads: { list: [] }, region: 'west' }), L = [[0, 0, 0.08, 5.4], [3, 1, 0.1, 1.3], [7.9, -8.1, 0.24, 0.95], [40, 2, 0.15, 8], [200, 0, 0.1, 1]];
  const CELL = 8, ck = (a, b) => a * 73856093 ^ b * 19349663; for (const [x, z, r, tall] of L) { const k = ck(Math.floor(x / CELL), Math.floor(z / CELL)); S.posts.set(k, [...(S.posts.get(k) || []), { x, y: slope(x, z), z, r, tall }]); }
  const a = S.shade(0, 0, 55, false); assert.equal(a.lying.length, 4, 'not the one 200 m off'); for (const p of a.lying) { assert.equal(p.y, slope(p.x, p.z)); assert.ok(Math.abs(p.fx + 0.03) < 1e-9 && Math.abs(p.fz - 0.02) < 1e-9); assert.ok(p.h <= STREET.SHADE.H && p.r >= STREET.SHADE.R); }
  const t = a.turn; assert.equal(S.shade(3, 0, 55, false).turn, t, 'not gathered again for a few metres'); assert.ok(S.shade(20, 0, 55, false).turn > t); assert.ok(S.shade(20, 0, 55, true).lying.every((p) => p.h === 0));
  const D = new GroundShade(new THREE.Scene()), none = { chunks: new Map() }; D.setQuality('low'); D.update(0, 0, sun, 1, slope, null, none, none, null, null, null, null, S.shade(0, 0, GSHADE.low.R, false)); assert.equal(D.mesh.geometry.instanceCount, 4); S.reset(); assert.equal(S.shade(0, 0, 55, false).lying.length, 0);
});

test('wired in: halos and beams set every frame, before the first one too, and loaded beforehand', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal((main.match(/setSoft\(!pic\.post && P\.glow, windowLight\.value, S\.lamp\)/g) || []).length, 2); assert.match(main, /beams\.update\(dt, P\.beams, S\.camera[^;]*, !!pic\.post\);/); assert.ok(html.includes('src/softlight.js'));
  assert.equal(typeof Boards.prototype.lay, 'function'); assert.ok(lookOf({ id: 3, kind: 'inn' })[0].startsWith('#'));
});
