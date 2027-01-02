// The start and finish gates (src/gate.js): the clock shows your time, the banner hangs as cloth does and stays clear of heads, the
// course tape follows the trail and gives way, and all of it is light and let go of again.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { ARCH, GATE, SEVEN, archHalf, clothAt, gateShape, clockText, paintClock, gateMaterial, printed } from '../src/gate.js';
import { SIGN, Signs, signSpot, runLines } from '../src/signs.js';
import { polyLen, pointAt } from '../src/trails.js';

const calls = []; const ctx = () => new Proxy({ getImageData: (x, y, width, height) => ({ width, height }), measureText: (t) => ({ width: t.length * 20 }), createLinearGradient: () => ({ addColorStop() {} }) }, { get: (o, k) => o[k] ?? ((...a) => { calls.push([k, ...a]); }), set: (o, k, v) => { o[k] = v; return true; } });
globalThis.document ||= {}; globalThis.document.createElement = () => { const c = ctx(); return { getContext: () => c }; };
const route = (pts, o = {}) => ({ name: 'Crank It Up', kind: 'mtb', diff: 1, width: 1.4, pts, len: polyLen(pts), ...o }), bend = Array.from({ length: 60 }, (_, i) => ({ x: Math.sin(i / 6) * 14, z: -i * 4 }));

test('the clock: tenths, never ahead of your time, minutes past ten without them; every sign has its bars', () => {
  for (const [t, s] of [[0, '0:00.0'], [0.05, '0:00.0'], [0.1, '0:00.1'], [59.99, '0:59.9'], [60, '1:00.0'], [161.72, '2:41.7'], [599.99, '9:59.9'], [600, '10:00'], [3599.9, '59:59'], [-1, '0:00.0']]) assert.equal(clockText(t), s, String(t));
  for (let i = 0; i < 6000; i++) { const t = i / 10, [m, s] = clockText(t).split(':'); assert.ok(Math.abs(Number(m) * 60 + Number(s) - t) < 1e-6, `${t}`); }
  const bars = Object.entries(SEVEN).filter(([k]) => k !== 'O'); assert.equal(new Set(bars.map(([, b]) => [...b].sort().join(''))).size, bars.length, 'no two alike'); for (const c of '0123456789GO') assert.ok(SEVEN[c]);
  // and it fits its box
  for (const t of ['0:00.0', '9:59.9', '59:59', 'GO', '3']) { calls.length = 0; const c = document.createElement(); paintClock(c, t); const [, ...R] = calls.filter((q) => q[0] === 'fillRect'); assert.ok(R.length > 2); for (const [, x, y, w, h] of R) assert.ok(x >= 6 && y >= 4 && x + w <= GATE.CLOCK_PX[0] - 6 && y + h <= GATE.CLOCK_PX[1] - 4, `${t}: ${[x, y, w, h]}`); }
});

test('the banner: tied at the beam, hanging through between the ties, never low, loose only at the hem', () => {
  for (const w of [2.7, 4.2, 6.5]) {
    const n = clothAt(0, 1, w).ties; assert.ok(w / n > 0.6 && w / n < 1.4); for (let i = 0; i <= n; i++) { const c = clothAt(i / n, 1, w); assert.ok(Math.abs(c.y - ARCH.HIGH - ARCH.BAND) < 1e-6, 'at a tie'); } assert.ok(clothAt(0.5 / n, 1, w).y < ARCH.HIGH + ARCH.BAND - 0.03, 'between two');
    for (let u = 0; u <= 1; u += 0.01) for (const v of [0, 0.5, 1]) { const c = clothAt(u, v, w); assert.ok(c.y > ARCH.HIGH - GATE.SAG && Math.abs(c.z - 0.13) < 0.07); assert.ok(Math.abs(c.x) <= w / 2 + 1e-9); }
  }
  const L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }, m = gateMaterial(null); m.onBeforeCompile(sh); assert.match(sh.vertexShader, /transformed\.z \+= \(sin\(gX\)/); assert.match(sh.vertexShader, /objectNormal = normalize\(objectNormal - vec3/); assert.match(sh.fragmentShader, /outgoingLight \+= diffuseColor\.rgb \* vec3\(1\.0, 0\.86, 0\.66\) \* gateLit/);
  // a printed face keeps its paint: put back after the snow and the wet
  const f = sh.fragmentShader; assert.ok(f.indexOf('vec3 plainFace') > 0 && f.indexOf('vec3 plainFace') < f.indexOf('wetP.x;') && f.lastIndexOf('diffuseColor.rgb = plainFace') > f.indexOf('diffuseColor.rgb *= 1.0 -')); assert.notEqual(printed(L.fragmentShader, 0.25), L.fragmentShader);
});

test('course tape runs down both sides of the trail as it bends, off the dirt, on the ground, short of the board; none where it is taken', () => {
  const ground = (x, z) => 40 + z * 0.12 + x * 0.05, S = (clear) => new Signs({ add() {}, remove() {} }, { ground, trail: ground, has: () => true, clear }), r = route(bend), s = S(() => true), at = runLines(r), board = signSpot(r, () => true);
  for (const [word, p] of [['START', at.start], ['FINISH', at.finish]]) {
    const yaw = Math.atan2(-p.dx, -p.dz), y = ground(p.x, p.z), out = s.stakes({ word, p, r }, yaw, y); let n = 0;
    out.forEach((side, i) => side.forEach(([x, h, z], j) => { n++; const X = p.x + x * Math.cos(yaw) + z * Math.sin(yaw), Z = p.z - x * Math.sin(yaw) + z * Math.cos(yaw); assert.ok(Math.abs(y + h - ground(X, Z)) < 1e-6, 'on the ground'); let d = 1e9; for (let q = 0; q < r.len; q += 0.1) { const o = pointAt(r.pts, q); d = Math.min(d, Math.hypot(o.x - X, o.z - Z)); } assert.ok(d > r.width / 2 + 0.4 && d < r.width / 2 + GATE.OFF + 0.05, `${d.toFixed(2)} m from the middle`); assert.ok(i ? x > 0 : x < 0, 'on its own side'); assert.ok(word === 'START' ? z < -1 : z > 1, 'past the start, before the finish'); assert.ok(Math.abs(Math.abs(z) - GATE.TAPE[j]) < 0.9); assert.ok(Math.hypot(board.x - X, board.z - Z) > SIGN.W / 2); }));
    assert.ok(n >= 3, `${n} stakes`);
  }
  assert.deepEqual(S(() => false).stakes({ word: 'START', p: at.start, r }, 0, 0), [[], []]);
});

test('the bales lie on the land, also where it rises beside the trail', () => {
  const land = (x, z) => x * 0.3 + z * 0.1, s = gateShape(1.6, [-0.5, 0], [[], []], land), straw = []; for (let i = 0; i < s.p.length / 3; i++) { const [u, v] = [s.t[i * 2], s.t[i * 2 + 1]]; if (u > 0.64 && u < 0.83 && v < 0.29 && v > 0.05) straw.push(s.p.slice(i * 3, i * 3 + 3)); }
  assert.equal(straw.length, 4 * 20); for (let k = 0; k < 4; k++) { const b = straw.slice(k * 20, k * 20 + 20), m = [0, 1, 2].map((q) => (Math.min(...b.map((p) => p[q])) + Math.max(...b.map((p) => p[q]))) / 2); assert.ok(Math.abs(m[1] - GATE.BALE[1] / 2 + 0.05 - land(m[0], m[2])) < 1e-6); assert.ok(b.every((p) => Math.abs(p[0]) > 1.2), 'off the trail'); }
});

test('light, whole and let go of: under 3000 corners, one mesh and a clock, the clock told only when you can read it', () => {
  for (const w of [1.2, 6]) { const s = gateShape(archHalf({ width: w }), [0, -0.5], [[[-2, 0, -2], [-2, 0, -4]], [[2, 0, -2]]]); assert.ok(s.p.length / 3 < 3000, `${s.p.length / 3}`); assert.ok(s.t.every((v) => v >= 0 && v <= 1)); assert.ok(s.n.every(Number.isFinite) && s.p.every(Number.isFinite)); }
  const kids = new Set(), S = new Signs({ add: (m) => kids.add(m), remove: (m) => kids.delete(m) }, { ground: () => 5, has: () => true, trail: () => 5, clear: () => true }), r = route(Array.from({ length: 40 }, (_, i) => ({ x: 0, z: -i * 10 }))); S.run(r); assert.equal(kids.size, 1); S.update(0, 0); assert.equal(kids.size, 2);
  const [a, b] = S.gates; assert.equal(a.clock.text, '0:00.0'); S.time('0:12.3', 0, 0); assert.equal(a.clock.text, '0:12.3'); assert.equal(b.clock.text, '0:00.0', 'far off: not painted for nobody'); S.time('1:02.3', 0, -360); assert.equal(b.clock.text, '1:02.3'); assert.equal(b.clock.show('1:02.3'), false, 'nor twice');
  assert.ok(a.clock.mesh.position.y > ARCH.HIGH + ARCH.BAND + 0.2); let gone = 0; a.clock.map.addEventListener('dispose', () => gone++); S.run(null); assert.equal(kids.size, 0); assert.equal(gone, 1); assert.equal(S.gates.length, 0);
});

test('a mass start has room: that trail\'s board and the tape past its gate are away for it, and back after', () => {
  const kids = new Set(), S = new Signs({ add: (m) => kids.add(m), remove: (m) => kids.delete(m) }, { ground: () => 5, has: () => true, trail: () => 5, clear: () => true }), r = route(Array.from({ length: 40 }, (_, i) => ({ x: 0, z: -i * 10 })));
  S.set([r]); S.run(r); for (let i = 0; i < 5; i++) S.update(0, 0); const names = () => [...kids].map((m) => m.name).sort().join(), all = names(), size = () => S.gates[0].mesh.geometry.attributes.position.count, was = size(); assert.ok(all.includes('sign'));
  S.pack(r); for (let i = 0; i < 5; i++) S.update(0, 0); assert.ok(!names().includes('sign')); assert.ok(size() < was, 'no tape'); assert.ok(S.gates[0].mesh && S.gates[1].mesh);
  S.pack(null); for (let i = 0; i < 5; i++) S.update(0, 0); assert.equal(names(), all); assert.equal(size(), was);
});
