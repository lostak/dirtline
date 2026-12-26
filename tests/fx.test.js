import test from 'node:test';
import assert from 'node:assert/strict';
import { Tracks, markLeft, PRINT, Dust, kick, puffs, KICK, PUFF } from '../src/fx.js';
import { DUST, MUD } from '../src/rain.js';
import * as THREE from '../vendor/three.module.min.js';

const scene = { add() {} };
const flat = () => 100;

test('tyre tracks lay quads behind the wheel, skip teleports, and fade out', () => {
  const t = new Tracks(scene, 8, 10);
  t.lay(0, 0, flat, 0);                 // first point only anchors
  for (let z = 0.4; z <= 2.0; z += 0.4) t.lay(0, z, flat, 1);
  const laid = t.laid;
  assert.equal(laid, 5);
  assert.ok(Math.abs(t.pos[1] - 100.13) < 1e-4, 'marks sit just above the ground');
  t.lay(50, 50, flat, 1);               // a respawn: no 50 m streak across the map
  assert.equal(t.laid, 5);
  t.update(0.3);
  assert.ok(t.left(1) > 0.5, 'a fresh skid mark is dark');
  t.update(11);
  assert.equal(t.left(1), 0, 'old marks are gone');
  for (let z = 0; z < 20; z += 0.4) t.lay(1, z, flat, 0);   // ring buffer wraps without growing
  assert.equal(t.life.length, 8 * 12); assert.equal(t.laid, 8);
});

test('tyre print: as wide as a trail tyre, and the knobs run on from piece to piece', () => {
  const t = new Tracks(scene, 64, 10), A = t.mesh.geometry.attributes;
  for (let z = 0; z <= 12; z += 0.4) t.lay(0, z, flat, 0);
  assert.ok(PRINT.W * 2 >= 0.055 && PRINT.W * 2 <= 0.1, `${PRINT.W * 200} cm across`);
  const n = t.laid; assert.ok(n > 20);
  for (let k = 0; k < n; k++) {
    const M = (j) => [0, 1, 2].map((c) => A.mark.array[(k * 4 + j) * 3 + c]), X = (j) => A.position.array[(k * 4 + j) * 3], Z = (j) => A.position.array[(k * 4 + j) * 3 + 2];
    assert.ok(Math.abs(Math.abs(X(0) - X(1)) - PRINT.W * 2) < 1e-6);
    assert.deepEqual([M(0)[0], M(1)[0], M(2)[0], M(3)[0]], [1, -1, 1, -1], 'edge to edge');
    assert.ok(Math.abs((M(2)[1] - M(0)[1]) - Math.abs(Z(2) - Z(0))) < 1e-4, 'metres along are metres ridden: knobs never stretch');
    if (k) assert.ok(Math.abs(M(0)[1] - A.mark.array[((k - 1) * 4 + 2) * 3 + 1]) < 1e-6, 'starts where the last piece ended');
  }
});

test('tyre print: a long ride keeps the knobs in step and the numbers small enough to stay sharp', () => {
  const t = new Tracks(scene, 8, 10); let prev = null;
  for (let i = 0; i < 500; i++) { t.lay(0, i * 0.5, flat, 0); if (!i) continue; const k = (t.i + 7) % 8, v0 = t.mark[k * 12 + 1], v1 = t.mark[k * 12 + 7]; assert.ok(v1 < PRINT.KNOB * 1000 + 1);
    if (prev !== null) { const d = Math.abs(v0 - prev) / PRINT.KNOB; assert.ok(Math.abs(d - Math.round(d)) < 1e-2, `whole knobs between pieces: ${d}`); } prev = v1; }
});

test('tyre tracks: one unbroken band round a bend, thinning out where it starts and stops, and only what is new is sent', () => {
  const t = new Tracks(scene, 64, 10), at = (k, j) => [t.pos[(k * 4 + j) * 3], t.pos[(k * 4 + j) * 3 + 2]], sent = (a) => a.updateRanges.reduce((n, r) => n + r.count, 0), A = t.mesh.geometry.attributes;
  for (let i = 0; i <= 20; i++) t.lay(4 * Math.cos(i / 8), 4 * Math.sin(i / 8), flat, i / 20);
  assert.equal(t.laid, 20);
  for (let k = 1; k < 20; k++) { assert.deepEqual([at(k, 0), at(k, 1)], [at(k - 1, 2), at(k - 1, 3)], `piece ${k} begins where the last one ended`); assert.ok(Math.abs(t.left(k, 0) - t.left(k - 1, 2)) < 1e-6, 'as dark, too: a skid comes and goes softly'); }
  assert.equal(t.left(0, 0), 0); assert.ok(t.left(0, 2) > 0.1 && t.left(19, 2) > 0.3, 'nothing where it starts, all of it a piece further');
  t.lift(); assert.equal(t.left(19, 2), 0); assert.equal(t.left(19, 3), 0); assert.ok(t.left(19, 0) > 0.3, 'and nothing where it stops');
  assert.ok(sent(A.position) === 20 * 12 && sent(A.position) < A.position.array.length, 'only the pieces laid');
  // nothing drawn for minutes: not a list without end, and nothing missed
  for (let i = 0; i < 5000; i++) t.lay(0, i * 0.5, flat, 0); assert.ok(A.position.updateRanges.length < 63 && A.position.updateRanges.some((r) => r.count === A.position.array.length));
  // an old line whose place in the ring has been taken over is left alone
  const u = new Tracks(scene, 8, 10); u.lay(0, 0, flat, 0, undefined, 'bo'); u.lay(0, 0.5, flat, 0, undefined, 'bo'); for (let i = 0; i < 9; i++) u.lay(3, i * 0.5, flat, 0); const was = [...u.life]; u.lift('bo'); assert.deepEqual([...u.life], was);
});

test('tyre tracks: the graphics chip fades them by the same line as here', () => {
  const t = new Tracks(scene, 8, 10), sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>' }; t.mesh.material.onBeforeCompile(sh); assert.equal(sh.uniforms.uAge, t.U.uAge);
  const line = /float whole = (.*?); vLeft = (.*?);\)?/s.exec(sh.vertexShader), run = new Function('max', 'uAge', 'life', 'mark', `const whole = ${line[1]}; return ${line[2]};`);
  for (const wet of [0, 1]) for (const snow of [0, 1]) for (const s of [0, 0.7]) for (const age of [0, 4, 9, 40, 300]) for (const end of [0, 1]) { t.setWet(wet); const [, y, z] = t.U.uAge.value.toArray(); assert.ok(Math.abs(run(Math.max, { x: 100 + age, y, z }, { x: 100, y: snow, z: end }, { z: s }) - markLeft(age, s, snow, y, z, end)) < 1e-3); }
});

test('dirt thrown up: by how fast you go and what you are on, the same at every frame rate', () => {
  const at = (o) => kick({ speed: 12, ...o }).rate;
  assert.equal(at({ speed: 2, skid: 1 }), 0); assert.equal(at({ grounded: false }), 0); assert.equal(at({ crashed: true, skid: 1 }), 0);
  assert.equal(at({ speed: KICK.FROM }), 0, 'a slow roll on a trail raises nothing'); assert.equal(at({ speed: 40 }), KICK.TRAIL);
  for (let v = 4; v < 20; v++) assert.ok(at({ speed: v + 1 }) >= at({ speed: v }));
  assert.ok(at({ skid: 1 }) > at({}) * 2 && kick({ speed: 12, skid: 1 }).thick > kick({ speed: 12 }).thick * 1.5, 'a skid throws far more');
  assert.equal(at({ onTrail: false, paved: true }), 0, 'no dust off tarmac'); assert.ok(at({ onTrail: false }) > 0);
  assert.ok(at({ onTrail: false, paved: true, skid: 1 }) < at({ skid: 1 }) / 2);
  // a rate a second, not a chance a frame: 30, 60 and 144 fps throw the same
  for (const fps of [30, 60, 144]) { let n = 0, k = 0; const chance = () => ((k++ * 0.618034) % 1); for (let i = 0; i < fps * 60; i++) n += puffs(KICK.TRAIL, 1 / fps, chance()); assert.ok(Math.abs(n / 60 - KICK.TRAIL) < 0.3, `${fps} fps: ${n / 60} a second`); }
  // even a long skid never runs out of puffs before the first have faded
  assert.ok(KICK.SKID / 0.9 <= 160, `${KICK.SKID / 0.9} in the air at once`);
});

test('a puff: left behind the rear wheel, in the light of its spot; mud flies as clods', () => {
  const d = new Dust(scene, 40); d.lightAt = (x) => (x > 0 ? 0.3 : 1);
  d.emit(5, 1, 0, 3, 1, 1, 0.45); d.emit(-5, 1, 0, 2);
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => +d.puff[i * 3 + 2].toFixed(3)), [0.3, 0.3, 0.3, 1, 1]); assert.ok(Math.abs(d.puff[1] - 0.45) < 1e-6 && d.puff[10] === 1);
  const e = new Dust(scene, 40); let n = 0; for (let i = 0; i < 30; i++) n += e.ride(0, 0, 0, 0, -1, { speed: 14, onTrail: true }, 1 / 30);
  assert.ok(n > KICK.TRAIL - 12 && n < KICK.TRAIL + 12, `${n} in a second`); for (let i = 0; i < n; i++) assert.ok(e.pos[i * 3 + 2] > 0.35, 'behind a rider heading for -z');
  const u = d.points.material.uniforms; d.setKind(MUD); assert.equal(u.clod.value, 1); d.setKind(DUST); assert.equal(u.clod.value, 0);
  assert.ok(PUFF.CLOD < 0.08 && PUFF.SIZE[1] <= 1.2, 'metres');
  // the trail, roads and tyre tracks are see-through layers too: dust drawn before them is painted over (it was, on every trail)
  const t = new Tracks(scene); assert.ok(d.points.renderOrder > t.mesh.renderOrder && t.mesh.renderOrder > 1, 'dust comes after the ground layers');
  // sized for the picture it is drawn into
  d.points.onBeforeRender({ getRenderTarget: () => ({ height: 500 }) }); assert.equal(u.high.value, 500);
  d.points.onBeforeRender({ getRenderTarget: () => null, getDrawingBufferSize: (v) => v.set(300, 900) }); assert.equal(u.high.value, 900);
});

test('through a puddle: water and no dirt, more the faster, out to both sides and along with the bike; none in the air, dry or at a crawl', async () => {
  const { Dust, kick, spray, SPLASH } = await import('../src/fx.js'), { WATER, MUD } = await import('../src/rain.js');
  assert.deepEqual(kick({ speed: 12, pool: 1 }), { rate: 0, thick: 0 }); assert.ok(kick({ speed: 12, pool: 0 }).rate > 0);
  assert.equal(spray({ speed: 9, pool: 1 }), SPLASH.RATE); assert.ok(spray({ speed: 4, pool: 1 }) < SPLASH.RATE / 2 && spray({ speed: 9, pool: 0.1 }) < SPLASH.RATE / 2 && spray({ speed: 9, pool: 0.1 }) > 0);
  for (const o of [{ speed: 9 }, { speed: 9, pool: 0 }, { speed: 1, pool: 1 }, { speed: 9, pool: 1, grounded: false }, { speed: 9, pool: 1, crashed: true }]) assert.equal(spray(o), 0);
  const scene = new THREE.Scene(), W = new Dust(scene, 200), d = new Dust(scene, 160, W); d.setKind(MUD); W.setKind(WATER); W.wet = true;
  assert.ok(W.points.material.uniforms.sheet.value === 1 && W.points.material.uniforms.clod.value === 0 && d.points.material.uniforms.sheet.value === 0);
  // half a second at 9 m/s towards -z: it keeps up with the wheels, spreads both ways, and comes down again
  let z = 0; for (let i = 0; i < 30; i++) { z -= 9 / 60; d.ride(0, 0, z, 0, -1, { speed: 9, onTrail: true, pool: 1 }, 1 / 60); d.update(1 / 60); }
  const live = Array.from({ length: 200 }, (_, i) => i).filter((i) => W.life[i] > 0); assert.ok(live.length > 80 && live.length <= 200, `${live.length} drops`); assert.ok(!d.life.some((l) => l > 0), 'no mud');
  assert.ok(live.some((i) => W.pos[i * 3] > 0.5) && live.some((i) => W.pos[i * 3] < -0.5)); assert.ok(live.every((i) => W.pos[i * 3 + 2] - z < 2.6), 'never far behind'); assert.ok(live.every((i) => W.pos[i * 3 + 1] < 1.4));
  for (let i = 0; i < 60; i++) d.update(1 / 60); assert.ok(!W.life.some((l) => l > 0), 'gone in a second'); W.wet = false; d.update(1 / 60); assert.equal(W.points.visible, false, 'no draw call on a dry day');
});
