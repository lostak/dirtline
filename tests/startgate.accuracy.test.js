// The clock of a run waits at the start gate, however long you do, and starts at the moment you go through it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Run, GATE_IN, WHEEL, gateIn } from '../src/runs.js';
import { runLines } from '../src/signs.js';
import { polyLen } from '../src/trails.js';

const route = (pts, width = 1.2) => ({ id: 1, name: 'T', kind: 'mtb', width, pts, len: polyLen(pts) });
const line = (dx, dz, n = 90, step = 8) => Array.from({ length: n }, (_, i) => ({ x: dx * i * step, z: dz * i * step }));
const at = (x, z) => ({ p: { x, y: 0, z }, yaw: 0 });

test('nothing counts before the gate: not after GO, not while you roll up to it, not for minutes', () => {
  const r = route(line(0, -1)), run = new Run(r); assert.equal(run.wait(1, at(0, -10)), null, 'the lights are still on'); assert.equal(run.state, 'ready');
  run.open(); for (let i = 0; i < 60 * 180; i++) { assert.equal(run.wait(1 / 60, at(0, 0)), null); assert.equal(run.tick(1 / 60, at(0, 0)), null); }
  assert.equal(run.state, 'gate'); assert.equal(run.t, 0); assert.equal(run.ghost.length, 0);
  for (let z = 0; z < GATE_IN - WHEEL - 0.01; z += 0.02) assert.equal(run.wait(1 / 60, at(0, -z)), null); assert.equal(run.t, 0);
  assert.equal(run.wait(1 / 60, at(0, -(GATE_IN - WHEEL + 0.01))), 'go'); assert.equal(run.state, 'running'); assert.ok(run.t >= 0 && run.t <= 1 / 60);
});

test('the clock\'s line is the gate you see, and the time is the same at every frame rate, on straight and bent trails', () => {
  for (const pts of [line(0, -1), line(0.6, 0.8), Array.from({ length: 300 }, (_, i) => ({ x: Math.sin(i / 9) * 30, z: -i * 4 }))]) for (const v of [1.5, 6, 14]) for (const dt of [1 / 144, 1 / 60, 1 / 23, 0.05]) {
    const r = route(pts), L = runLines(r).start, run = new Run(r), P0 = pts[0], l = Math.hypot(pts[1].x - P0.x, pts[1].z - P0.z), ux = (pts[1].x - P0.x) / l, uz = (pts[1].z - P0.z) / l; run.open(); let t = 0, res = null;
    // (rolls along the first straight piece, a third of a metre beside the middle)
    for (let k = 0; k < 4000 && !res; k++) { res = run.wait(dt, at(P0.x + ux * v * t + uz * 0.33, P0.z + uz * v * t - ux * 0.33)); if (!res) t += dt; }
    assert.equal(res, 'go'); const through = (Math.hypot(L.x - P0.x, L.z - P0.z) - WHEEL) / v; assert.ok(Math.abs(run.t - (t - through)) < 1e-6 && run.t < dt + 1e-9, `${v} m/s, ${dt}: ${run.t} for ${t - through}`);
  }
});

test('beside the gate is not through it, the wrong way is not either, and coming back for it is', () => {
  const r = route(line(0, -1), 2), run = new Run(r); run.open(); for (let z = 4; z > -20; z -= 0.1) assert.equal(run.wait(1 / 60, at(9, z)), null, 'nine metres beside');
  for (let z = -20; z < 5; z += 0.1) assert.equal(run.wait(1 / 60, at(0, z)), null, 'up through it from below'); let res = null; for (let z = 5; z > -5 && !res; z -= 0.1) res = run.wait(1 / 60, at(0.8, z)); assert.equal(res, 'go');
  // just past a post still counts: nobody loses a run over a handlebar
  const b = new Run(r); b.open(); let out = null; for (let z = 0; z > -5 && !out; z -= 0.1) out = b.wait(1 / 60, at(3.4, z)); assert.equal(out, 'go');
  // a trail that ends where it starts: standing at its gate is not standing at its end
  const loop = route(Array.from({ length: 101 }, (_, i) => ({ x: 100 - Math.cos(i / 100 * Math.PI * 2) * 100, z: -Math.sin(i / 100 * Math.PI * 2) * 100 }))), c = new Run(loop); c.open(); let k = 0; out = null; for (; k < 60 && !out; k++) out = c.wait(1 / 60, at(0, -k * 0.1)); assert.equal(out, 'go'); assert.ok(k > 15 && k < 24, `${k}`);
});

test('ride off without going through and the run is put away, quietly; come back in time and it waits for you', () => {
  const r = route(line(0, -1)), run = new Run(r), go = (x, z, s) => { let o = null; for (let i = 0; i < s * 60 && !o; i++) o = run.wait(1 / 60, at(x, z)); return o; };
  run.open(); assert.equal(go(40, 0, 60), null, 'having a look around'); assert.equal(go(90, 0, 1), null); assert.equal(go(20, 0, 1), null); assert.equal(go(90, 0, 1), null, 'counted afresh'); assert.equal(go(90, 0, 1), 'left'); assert.equal(run.near, false);
  const by = new Run(r); by.open(); let o = null; for (let z = 0; z > -300 && !o; z -= 0.1) o = by.wait(1 / 60, at(z > -20 ? 8 : 1, z)); assert.equal(o, 'left'); assert.equal(by.near, true, 'on the trail, but not timed: told so');
});

test('from the gate on it is the same run: the time to the bottom is the time from gate to finish', () => {
  const r = route(line(0, -1, 60)), run = new Run(r), v = 9, dt = 1 / 60; run.open(); let t = 0, s = 0, res = null;
  for (let i = 0; i < 1e5 && run.state !== 'done'; i++) { t += dt; if (t > 5) s += v * dt; if (run.state === 'gate') res = run.wait(dt, at(0, -s)); else run.tick(dt, at(0, -s)); }
  assert.equal(res, 'go'); assert.ok(Math.abs(run.t - (r.len - 15 - gateIn(r.len) + WHEEL) / v) < 0.03, `${run.t}`);
});
