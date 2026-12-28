// Moving water (src/fluid.js, src/stir.js): rings go out as fast as shallow water carries them and lose no water, banks turn them back, a creek piles up before a stone
// and is white behind it, a wheel leaves a wake, and it goes along with the rider without a jump.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FLUID, Shallow } from '../src/fluid.js';
import { Stir, STIR, FLUID_U } from '../src/stir.js';
import { Creeks, flowSpeed } from '../src/creek.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b} (±${tol})`), M = FLUID.N * FLUID.CELL / 2;
const still = (d) => (x, z, o) => { o[0] = typeof d === 'function' ? d(x, z) : d; }, made = (rest, x = M, z = M) => { const s = new Shallow(rest); let n = 0; while (!s.move(x, z)) assert.ok(++n < 40, 'all of it is asked for'); return s; };
const hump = (s, h, r = 0.35) => { for (let i = 0; i < s.D.length; i++) { const x = (i % s.N + 0.5) * s.cell - M, z = (Math.floor(i / s.N) + 0.5) * s.cell - M; s.e[i] = h * Math.exp(-(x * x + z * z) / (r * r)); } s.high = h; }, sum = (a) => a.reduce((p, v) => p + v, 0);

test('a ring runs at the root of g times the depth, evenly all round, and no water is lost', () => {
  for (const d of [0.08, 0.3]) {
    const s = made(still(d)), T = 1.6 / Math.sqrt(FLUID.G * d), n = Math.round(T * 120); hump(s, 0.03); const all = sum(s.e); for (let i = 0; i < n; i++) s.step(1 / 120); near(sum(s.e), all, all * 0.02, 'as much water');
    const front = (dx, dz) => { let best = 0, at = 0; for (let r = 0.3; r < 3; r += 0.05) { const v = s.read(M + dx * r, M + dz * r).up; if (v > best) { best = v; at = r; } } return at; }, R = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7]].map(([x, z]) => front(x, z)); for (const r of R) near(r, 1.6, 0.4, `the crest at depth ${d}`); assert.ok(Math.max(...R) - Math.min(...R) < 0.4, R.join());
  }
});

test('nothing comes out of the water: dry ground stays dry, and a bank sends the waves back', () => {
  const s = made(still((x) => (x < M + 1 ? 0.2 : 0))); hump(s, 0.05); let back = 0, past = 0; for (let i = 0; i < 170; i++) { s.step(1 / 60); past = Math.max(past, Math.abs(s.read(M + 1.6, M).up)); if (i > 110) back = Math.max(back, Math.abs(s.read(M - 1, M).up)); } assert.equal(past, 0);
  const open = made(still(0.2)); hump(open, 0.05); let rest = 0; for (let i = 0; i < 170; i++) { open.step(1 / 60); if (i > 110) rest = Math.max(rest, Math.abs(open.read(M - 1, M).up)); } assert.ok(back > rest * 1.5, `${back} came back, ${rest} without a bank`);
  for (let i = 0; i < s.D.length; i++) if (!s.D[i]) { assert.equal(s.e[i], 0); assert.equal(s.px[i * 4 + 3], 0); }
});

test('a creek with a stone in it: higher before the stone, slow and white behind it, as it was further off; and it settles', () => {
  const s = made((x, z, o) => { if (Math.abs(z - M) < 1.5 && (x - M) ** 2 + (z - M) ** 2 > 0.16) { o[0] = 0.25; o[1] = 1.4; } }); for (let i = 0; i < 300; i++) s.step(1 / 60); const was = s.read(M - 0.6, M).up; for (let i = 0; i < 60; i++) s.step(1 / 60);
  const up = s.read(M - 0.6, M), down = s.read(M + 0.7, M), off = s.read(M - 2.6, M + 1); assert.ok(up.up > 0.008 && up.up > down.up + 0.008, `${up.up} before, ${down.up} behind`); near(up.up, was, 0.004, 'it stands'); assert.ok(down.foam > 0.3 && up.foam < 0.1); near(off.u, 1.4, 0.15); assert.equal(s.moving, true);
});

test('real creeks, gentle to steep: they never blow up, whatever the frame rate', () => {
  for (const grade of [0.01, 0.08, 0.3]) for (const dt of [1 / 120, 1 / 30, 0.12]) {
    const c = new Creeks({ add() {}, remove() {} }, null); c.set([{ w: 2.2, pts: [[-40, 0], [0, 2], [40, 0]] }]); const s = made((x, z, o) => c.flowAt(x, z, (a) => -a * grade, 0, o), 1, 2); assert.ok(s.runs > 500); near(Math.max(...s.Ux), flowSpeed(grade), flowSpeed(grade) * 0.1);
    for (let t = 0; t < 6; t += dt) s.step(dt); assert.ok(s.e.every((v) => Math.abs(v) <= FLUID.MOST) && s.u.every((v) => Math.abs(v) < 6), 'finite, and no wall of water');
  }
  const o = [0, 0, 0], c = new Creeks({ add() {}, remove() {} }, null); c.set([{ w: 2.2, pts: [[0, -40], [0, 40]], dry: true }]); assert.equal(c.flowAt(0, 0, () => 0, 0, o), 0, 'a wash has no water'); assert.ok(c.flowAt(0, 0, (x, z) => z * 0.05, 1, o) > 0 && o[2] < 0, 'but after rain; it runs down, whichever way the map drew it'); assert.equal(c.flowAt(9, 0, () => 0, 1, o), 0);
});

test('a wheel leaves a wake at both sides alike; where there is no water, none', () => {
  const s = made(still(0.3)); for (let i = 0; i < 60; i++) { const x = 2 + i * 4 / 60; assert.equal(s.push(x - 4 / 60, M, x, M, STIR.WIDE, STIR.DEEP, 1 / 60, STIR.DRAG), true); s.step(1 / 60); }
  const steep = (x, z) => { const k = Math.floor(z / s.cell) * s.N + Math.floor(x / s.cell); return Math.abs(s.px[k * 4 + 1] / 127.5 - 1) * FLUID.REACH; }; let L = 0, R = 0; for (let d = 0.3; d < 1.8; d += 0.15) { L = Math.max(L, steep(4.4, M + d)); R = Math.max(R, steep(4.4, M - d)); } assert.ok(L > 0.03 && R > 0.03, `${L} ${R}`); near(L, R, 0.03); assert.ok(s.read(5, M).foam > 0.3);
  const dry = made(still(0)); assert.equal(dry.push(M, M, M + 0.1, M, 0.2, 0.05, 1 / 60), false); assert.equal(dry.moving, false); assert.equal(dry.step(1 / 60), false);
  for (let i = 0; i < 1500 && s.moving; i++) s.step(1 / 60); assert.equal(s.moving, false, 'it comes to rest, and is not worked out any more');
});

test('it goes along with the rider: what moved on the ground stays there, and new ground comes in a few spots a frame', () => {
  let asked = 0; const s = new Shallow((x, z, o) => { asked++; o[0] = 0.2; }); let n = 0; while (!s.move(M, M)) { assert.ok(asked <= ++n * FLUID.LOOK); } s.drop(M + 1, M, 0.05); for (let i = 0; i < 10; i++) s.step(1 / 60); const was = s.read(M + 1, M + 0.5).up;
  s.move(M + 0.6, M); assert.equal(s.read(M + 1, M + 0.5).up, was, 'the ring is where it was'); let late = 0; for (let i = 0, x = M; i < 300; i++) { x += 12 / 60; const from = asked; if (!s.move(x, M)) late++; assert.ok(asked - from <= FLUID.LOOK); s.step(1 / 60); } assert.ok(late < 6, `at 12 m/s the ground keeps up (${late} frames late)`); assert.equal(s.wetN, FLUID.N ** 2);
  s.move(900, 900); let k = 0; while (!s.move(900, 900)) k++; assert.ok(k < 30 && s.wetN === FLUID.N ** 2 && s.e.every((v) => v === 0), 'put somewhere else: all of it new and still');
});

test('the square round the rider: nothing where there is no water about, wheels by name, none from the air or across a jump', () => {
  let water = false, asked = 0; const S = new Stir((x, z, o) => { asked++; o[0] = 0.2; }, () => water), go = (x, up = 0) => { const h = S.wheels('me', x, 0, -Math.PI / 2, up, 1 / 60); S.update(1 / 60, x, 0); return h; }; for (let i = 0; i < 40; i++) go(i * 0.1); assert.equal(asked, 0); assert.equal(FLUID_U.fluidC.value.w, 0);
  water = true; for (let i = 0; i < 80; i++) go(4 + i * 0.1); assert.ok(FLUID_U.fluidT.value && FLUID_U.fluidC.value.w === 1); assert.equal(go(12), true); assert.equal(go(12.1, 1), false, 'in the air'); assert.equal(go(40), false, 'put there'); water = false; for (let i = 0; i < 60; i++) go(40); assert.equal(FLUID_U.fluidC.value.w, 0); S.dispose(); assert.equal(FLUID_U.fluidT.value, null);
});

test('still water that no wheel has touched yet is left as it is: there is no picture of its waves to read', () => {
  const S = new Stir((x, z, o) => { o[0] = 0.2; }, () => true); for (let i = 0; i < 60; i++) S.update(1 / 60, 0, 0);
  assert.equal(FLUID_U.fluidT.value, null); assert.equal(FLUID_U.fluidC.value.w, 0, 'an empty picture reads as a steep slope all over: a flat bright sheet round the rider');
  for (let i = 0; i < 40; i++) { S.wheels('me', i * 0.1, 0, -Math.PI / 2, 0, 1 / 60); S.update(1 / 60, i * 0.1, 0); } assert.ok(FLUID_U.fluidT.value && FLUID_U.fluidC.value.w === 1, 'a wheel in it, and it shows'); S.dispose();
});

test('fast enough to run beside everything else', () => {
  const s = made(still(0.2)), t0 = performance.now(); let n = 0; while (performance.now() - t0 < 250) { s.high = 1; s.step(1 / 60); n++; } assert.ok(250 / n < 3, `${(250 / n).toFixed(2)} ms a step`);
});
