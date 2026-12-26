// Birds: flocks in bounding flight, ravens, hawks circling thermals (src/birds.js). Real wingbeats, speeds and banks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from '../vendor/three.module.min.js';

const { BIRDS, bankFor, slotsFor, wingAt, birdPoint, apparentScale, birdGeometry, Flock, Birds } = await import('../src/birds.js');
const src = (f) => readFile(new URL('../src/' + f, import.meta.url), 'utf8');
const rng = (s = 7) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
const flat = (h = 1000) => () => h;
const deg = (r) => (r * 180) / Math.PI;

test('a turning bird banks by tan(bank) = v·ω/g, inside wing down', () => {
  const v = 9.5, R = 40, w = v / R;
  assert.ok(Math.abs(deg(Math.abs(bankFor(v, w))) - 13.0) < 0.3, 'hawk in a 40 m thermal ≈ 13°');
  assert.equal(bankFor(10, 0), -0);
  assert.ok(Math.abs(bankFor(30, 5)) <= BIRDS.MAX_BANK + 1e-9, 'capped');
  // ω > 0 turns toward local +x: that wing tip must be lower than the other
  const k = BIRDS.KIND.hawk, wg = { a: 0, fold: 1 }, b = { x: 0, y: 100, z: 0, head: 0.7, roll: bankFor(v, w), pitch: 0, size: 1 };
  assert.ok(birdPoint([1, 0, 0], true, b, k, wg)[1] < birdPoint([-1, 0, 0], true, b, k, wg)[1]);
});

test('hawks circle their thermal at their airspeed, facing the way they fly, inside wing down', () => {
  const f = new Flock('hawk', rng(11)), at = { x: 0, z: 0 };
  assert.ok(f.spawn(at, flat()));
  const b = f.birds[0], k = f.k;
  f.update(0.01, at, flat());
  let prev = { x: b.x, z: b.z }, speeds = [];
  for (let i = 0; i < 200; i++) {
    const cx = f.x, cz = f.z;
    f.update(0.05, at, flat());
    const r = Math.hypot(b.x - f.x, b.z - f.z);
    assert.ok(r > f.R * 0.8 && r < f.R * 1.2, 'on the circle');
    const vx = (b.x - prev.x) / 0.05 - (f.x - cx) / 0.05, vz = (b.z - prev.z) / 0.05 - (f.z - cz) / 0.05;
    speeds.push(Math.hypot(vx, vz) / (r / f.R));
    // the nose points along the velocity
    const nose = birdPoint([0, 0, 1], false, b, k, { a: 0, fold: 1 }), tail = birdPoint([0, 0, -1], false, b, k, { a: 0, fold: 1 });
    const fx = nose[0] - tail[0], fz = nose[2] - tail[2];
    assert.ok((fx * vx + fz * vz) / Math.hypot(fx, fz) / Math.hypot(vx, vz) > 0.99, 'facing its path');
    // the wing toward the thermal's centre is the low one
    const wg = { a: 0, fold: 1 }, L = birdPoint([-1, 0, 0], true, b, k, wg), Rt = birdPoint([1, 0, 0], true, b, k, wg);
    const dL = Math.hypot(L[0] - f.x, L[2] - f.z), dR = Math.hypot(Rt[0] - f.x, Rt[2] - f.z);
    assert.ok((dL < dR) === (L[1] < Rt[1]), 'inside wing lower');
    prev = { x: b.x, z: b.z };
  }
  const mean = speeds.reduce((a, s) => a + s, 0) / speeds.length;
  assert.ok(Math.abs(mean - f.speed) < 0.3, `airspeed ${mean.toFixed(2)} ≈ ${f.speed.toFixed(2)}`);
  assert.ok(f.speed >= 8 && f.speed <= 11, 'a red-tail soars at 8-11 m/s');
  assert.ok(f.y - 1000 >= k.agl[0] - 1 && f.y - 1000 <= k.agl[1] + 1, 'within its height band');
});

test('hawks start over the high ground (ridges make the thermals)', () => {
  // ground rises toward +x: the hawk's spot is on the high side of the rider
  let east = 0; const ramp = (x) => 1000 + x * 0.5;
  for (let s = 1; s <= 30; s++) { const f = new Flock('hawk', rng(s * 97)); f.spawn({ x: 0, z: 0 }, ramp); if (f.x > 0) east++; }
  assert.ok(east >= 27, `${east}/30 on the high side`);
});

test('flocks fly at their speed, keep their height over the ground and climb no faster than CLIMB', () => {
  for (const kind of ['finch', 'raven']) {
    const f = new Flock(kind, rng(kind.length * 31)), k = f.k, at = { x: 0, z: 0 };
    // a slope rising 0.25 m per m eastward and northward
    const ground = (x, z) => 900 + (x + z) * 0.25;
    f.spawn(at, ground);
    assert.ok(f.birds.length >= k.n[0] && f.birds.length <= k.n[1]);
    for (let i = 0; i < 1200; i++) {
      const x0 = f.x, z0 = f.z, y0 = f.y;
      f.update(0.05, at, ground);
      assert.ok(Math.abs(Math.hypot(f.x - x0, f.z - z0) / 0.05 - f.speed) < 1e-6);
      assert.ok(Math.abs(f.y - y0) / 0.05 <= BIRDS.CLIMB + 1e-9);
      for (const b of f.birds) assert.ok(b.y - ground(b.x, b.z) > 6, `${kind} clear of the ground`);
    }
    assert.ok(f.speed >= k.speed * 0.9 && f.speed <= k.speed * 1.1);
    // they wander but stay round the rider
    assert.ok(Math.hypot(f.x, f.z) < BIRDS.DROP, `${kind} stayed near (${Math.hypot(f.x, f.z).toFixed(0)} m)`);
  }
});

test('wings beat at the real rates: finches bound (burst, tuck), ravens mostly flap, hawks mostly glide', () => {
  const beats = (k, T) => {
    let n = 0, prev = 0, flapT = 0, tuck = 0;
    for (let t = 0; t < T; t += 0.0005) {
      const w = wingAt(t, k, 0.3), c = (t / k.cycle + 0.3) % 1, flapping = c > 0.06 && c < k.duty - 0.06;
      if (flapping) { const s = Math.sign(w.a - k.glide); if (prev < 0 && s > 0) n++; prev = s; flapT += 0.0005; } else prev = 0;
      if (w.fold < 0.5) tuck += 0.0005;
    }
    return { hz: n / flapT, tuck: tuck / T };
  };
  const fi = beats(BIRDS.KIND.finch, 30), ra = beats(BIRDS.KIND.raven, 60);
  assert.ok(Math.abs(fi.hz - 17) < 1, `finch ${fi.hz.toFixed(1)} Hz`);
  assert.ok(Math.abs(ra.hz - 3.5) < 0.4, `raven ${ra.hz.toFixed(1)} Hz`);
  assert.ok(fi.tuck > 0.3 && fi.tuck < 0.5, `finch wings tucked ${(fi.tuck * 100).toFixed(0)}% of the time`);
  assert.equal(ra.tuck, 0, 'ravens never tuck');
  // a hawk's wings sit at a glide dihedral ~94% of the time
  let glide = 0; const h = BIRDS.KIND.hawk;
  for (let t = 0; t < 140; t += 0.01) if (Math.abs(wingAt(t, h, 0.1).a - h.glide) < 1e-3) glide += 0.01;
  assert.ok(glide / 140 > 0.85, `hawk glides ${(glide / 1.4).toFixed(0)}%`);
  assert.ok(h.glide > 0.05 && h.glide < 0.25, 'slight dihedral');
});

test('the mesh: 11 triangles, wingtips at the full span, the body the bird length', () => {
  const g = birdGeometry();
  assert.equal(g.pos.length / 9, 11);
  for (const kind of BIRDS.ORDER) {
    const k = BIRDS.KIND[kind], b = { x: 0, y: 0, z: 0, head: 0, roll: 0, pitch: 0, size: 1 }, w = { a: 0, fold: 1 };
    const span = birdPoint([1, 0, 0], true, b, k, w)[0] - birdPoint([-1, 0, 0], true, b, k, w)[0];
    assert.ok(Math.abs(span - k.span) < 1e-9, kind);
    // tucked finch wings: a third of the span
    if (kind === 'finch') assert.ok(Math.abs(birdPoint([1, 0, 0], true, b, k, { a: 0, fold: k.fold })[0] * 2 - k.span * k.fold) < 1e-9);
    // wings up at the top of the beat
    assert.ok(birdPoint([1, 0, 0], true, b, k, { a: k.amp, fold: 1 })[1] > 0);
  }
  // real sizes: finch ~24 cm, raven and hawk ~1.25 m
  assert.ok(BIRDS.KIND.finch.span < 0.3 && BIRDS.KIND.raven.span > 1.1 && BIRDS.KIND.hawk.span > 1.1);
});

test('distant birds stay specks of at least MINPX, near ones are their real size', () => {
  const px = (2 * Math.tan((56 * Math.PI) / 360)) / 1080;
  const s = apparentScale(0.24, 300, px);
  assert.ok(s > 1);
  assert.ok(Math.abs((0.24 * s) / (300 * px) - BIRDS.MINPX) < 1e-9);
  assert.equal(apparentScale(1.25, 30, px), 1);
});

test('how many fly: hawks only with thermals (none in rain or at dusk), fewer birds in rain, fewer on Low', () => {
  assert.deepEqual(slotsFor('high', 'day'), [3, 2, 2]);
  assert.equal(slotsFor('high', 'rain')[2], 0);
  assert.equal(slotsFor('high', 'dusk')[2], 0);
  assert.ok(slotsFor('high', 'rain')[0] < slotsFor('high', 'day')[0]);
  assert.ok(slotsFor('low', 'day').every((n) => n >= 1));
  assert.deepEqual(slotsFor('nope', 'nope'), slotsFor('medium', 'day'));
  // every slot's birds fit the instance buffer
  const n = BIRDS.ORDER.reduce((a, k, i) => a + BIRDS.SLOTS.high[i] * BIRDS.KIND[k].n[1], 0);
  assert.ok(n <= BIRDS.MAX, `${n} birds max`);
});

test('Birds: one draw call, grow in, leave a teleport behind and come back round the rider', () => {
  const scene = new THREE.Scene(), B = new Birds(scene, 99);
  assert.equal(scene.children.filter((c) => c.name === 'birds').length, 1);
  const L = { sun: new THREE.DirectionalLight('#fff', 1.5), hemi: new THREE.HemisphereLight('#fff', '#444', 1), fog: new THREE.FogExp2('#ccc', 0.0001), sunDir: new THREE.Vector3(0, 1, 0), camera: new THREE.PerspectiveCamera(56, 1.7), height: 1080 };
  let at = { x: 0, z: 0 };
  B.update(0.016, at, flat(), 'high', 'day', L);
  for (let i = 0; i < 60; i++) B.update(0.05, at, flat(), 'high', 'day', L);
  const want = slotsFor('high', 'day'), on = B.flocks.map((l) => l.filter((f) => f.on).length);
  assert.deepEqual(on, want);
  assert.ok(B.count > 6 && B.count <= BIRDS.MAX && B.mesh.geometry.instanceCount === B.count && B.mesh.visible);
  const P = B.iPos.array;
  assert.ok(P[3] > 0 && P[3] < 1.3, 'growing in');
  for (let i = 0; i < B.count; i++) assert.ok(P[i * 4 + 1] > 1000 + 15, 'above the ground');
  // light changes: rain sends the hawks away (they fade out over FADE)
  for (let i = 0; i < 80; i++) B.update(0.05, at, flat(), 'high', 'rain', L);
  assert.equal(B.flocks[2].filter((f) => f.on).length, 0);
  // teleport 5 km: flocks fade out, then new ones appear round the new spot
  at = { x: 5000, z: 0 };
  for (let i = 0; i < 120; i++) B.update(0.05, at, flat(), 'high', 'day', L);
  for (const l of B.flocks) for (const f of l) if (f.on) assert.ok(Math.hypot(f.x - at.x, f.z) < BIRDS.DROP, 'all near the new spot');
  // no ground known yet: nothing spawns
  B.hide(); B.update(0.05, at, () => null, 'high', 'day', L);
  assert.equal(B.count, 0); assert.equal(B.mesh.visible, false);
  B.dispose();
});

test('the shader beats the wings like wingAt and the game drives the birds each frame', async () => {
  const s = await src('birds.js');
  // same flap formula in GLSL and JS
  assert.match(s, /float a = iA\.z \+ \(iA\.y \* sin\(6\.2831853 \* \(time \* iA\.x \+ iB\.z \* 7\.0\)\) - iA\.z\) \* on;/);
  assert.match(s, /const a = k\.glide \+ \(k\.amp \* Math\.sin\(6\.2831853 \* \(t \* k\.flap \+ phase \* 7\)\) - k\.glide\) \* on;/);
  const m = await src('main.js');
  assert.match(m, /birds\.update\(dt, at, \(x, z\) => world\.shadeHeight\(x, z\), P\.life \|\| 'none', S\.light, birdLight\)/);
  assert.equal((m.match(/world\.dispose\(\); world = null; \} birds\.hide\(\);/g) || []).length, 2);
  const sc = await src('scene.js');
  assert.match(sc, /get light\(\) \{ return lightName; \}/);
});

test('birds call now and then: hawks every 20-50 s, finches every few seconds, only when near enough to hear', () => {
  const count = (kind, dist, mins = 10) => {
    const f = new Flock(kind, rng(kind.length * 13 + dist)), at = { x: 0, z: 0 };
    f.spawn(at, flat());
    let n = 0;
    for (let t = 0; t < mins * 60; t += 0.05) {
      f.update(0.05, at, flat());
      // pin the flock at the distance asked (birds wander; this checks the timer and the reach)
      f.x = dist; f.z = 0; f.place(); f.leaving = false;
      const c = f.calling(0.05, at);
      if (c) { n++; assert.equal(c.kind, kind); assert.ok(Number.isFinite(c.x + c.y + c.z)); assert.ok(c.n >= 1 && c.n <= 5); }
    }
    return n;
  };
  const hawk = count('hawk', 100), finch = count('finch', 40), raven = count('raven', 120);
  assert.ok(hawk >= 600 / 50 - 2 && hawk <= 600 / 20 + 2, `hawk ${hawk} calls in 10 min`);
  assert.ok(finch >= 600 / 8 - 5 && finch <= 600 / 3 + 5, `finch ${finch}`);
  assert.ok(raven >= 600 / 18 - 3 && raven <= 600 / 7 + 3, `raven ${raven}`);
  assert.equal(count('finch', 400, 2), 0, 'finches too far to hear');
  assert.equal(count('hawk', 900, 2), 0, 'hawk too far to hear');
});

test('Birds collects the frame\'s calls; none from flocks still growing in, none once hidden', () => {
  const B = new Birds(new THREE.Scene(), 5), at = { x: 0, z: 0 };
  let early = 0, total = 0;
  for (let i = 0; i < 40; i++) { B.update(0.05, at, flat(), 'high', 'day'); early += B.calls.length; }   // < FADE: still growing in
  assert.equal(early, 0);
  for (let i = 0; i < 2400; i++) { B.update(0.05, at, flat(), 'high', 'day'); total += B.calls.length; for (const c of B.calls) assert.ok(BIRDS.CALLS[c.kind]); }
  assert.ok(total > 5, `${total} calls in 2 min`);
  B.hide(); assert.equal(B.calls.length, 0);
});
