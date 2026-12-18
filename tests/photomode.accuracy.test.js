// Photo mode (src/photo.js): poses keep the right wheel on the ground, rigs are complete, the orbit
// camera stays in the garage, shots are sharp with the same framing, the stamp fits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { POSES, HEADING, OPEN_YAW, poseById, poseXform, WHEEL, LIGHTS, lightById, ORBIT, targetFor, orbitPos, clampOrbit, roomReach, fitDist, snapSize, shotFov, photoFree, stampLayout, stampLines, photoName } from '../src/photomode.js';
import { ROOM, PLINTH } from '../src/room.js';

const hex = /^#[0-9a-f]{6}$/i;
// a point in the bike's frame after the pose (rotation order YXZ: roll, then pitch, then heading 0)
function place(x, p) {
  const X = poseXform(p);
  let [px, py, pz] = x;
  // roll about z
  [px, py] = [px * Math.cos(X.rz) - py * Math.sin(X.rz), px * Math.sin(X.rz) + py * Math.cos(X.rz)];
  // pitch about x
  [py, pz] = [py * Math.cos(X.rx) - pz * Math.sin(X.rx), py * Math.sin(X.rx) + pz * Math.cos(X.rx)];
  return [px, py + X.y, pz + X.z];
}

test('poses have unique ids and names; unknown falls back to Ride', () => {
  assert.equal(new Set(POSES.map((p) => p.id)).size, POSES.length);
  assert.equal(new Set(POSES.map((p) => p.name)).size, POSES.length);
  assert.equal(poseById('x').id, 'ride');
});

test('a manual keeps the back tyre on the ground and lifts the front; a stoppie the reverse', () => {
  const m = poseById('manual'), s = poseById('stoppie');
  // a tyre's lowest point is its axle's height minus the radius, whatever the bike's pitch
  const low = (z, p) => place([0, WHEEL.r, z], p)[1] - WHEEL.r;
  const axle = place([0, WHEEL.r, WHEEL.rear], m);
  assert.ok(Math.abs(axle[1] - WHEEL.r) < 1e-9 && Math.abs(axle[2] - WHEEL.rear) < 1e-9, 'back axle stays put');
  assert.ok(Math.abs(low(WHEEL.rear, m)) < 1e-9, 'back tyre on the ground');
  assert.ok(low(WHEEL.front, m) > 0.4, `front wheel up ${low(WHEEL.front, m).toFixed(2)} m`);
  const fa = place([0, WHEEL.r, WHEEL.front], s);
  assert.ok(Math.abs(fa[1] - WHEEL.r) < 1e-9 && Math.abs(fa[2] - WHEEL.front) < 1e-9, 'front axle stays put');
  assert.ok(Math.abs(low(WHEEL.front, s)) < 1e-9 && low(WHEEL.rear, s) > 0.3, 'stoppie: front tyre down, back up');
});

test('ground poses sit on the plinth, air poses clear it with both wheels', () => {
  for (const p of POSES) {
    // tyre bottoms (axle height minus radius; for rolled poses the lowest of the circle's points)
    const lows = [WHEEL.rear, WHEEL.front].map((z) => { let lo = Infinity; for (let k = 0; k < 64; k++) { const a = (k / 64) * Math.PI * 2; lo = Math.min(lo, place([0, WHEEL.r + Math.cos(a) * WHEEL.r, z + Math.sin(a) * WHEEL.r], p)[1]); } return lo; });
    if (!p.air) assert.ok(Math.min(...lows) > -2e-3 && Math.min(...lows) < 2e-3, `${p.id} touches down (${lows.map((v) => v.toFixed(3))})`);
    else assert.ok(Math.min(...lows) > 0.15, `${p.id} both wheels up (${lows.map((v) => v.toFixed(2))})`);
  }
});

test('light rigs are complete; Afternoon matches the garage as built', () => {
  assert.equal(LIGHTS[0].id, 'day');
  for (const l of LIGHTS) {
    for (const k of ['hemi', 'spot']) { assert.match(l[k][0], hex); assert.ok(l[k][1] > 0); }
    assert.match(l.sun[0], hex); assert.equal(l.sun[2].length, 3); assert.match(l.bg, hex); assert.match(l.vista, hex);
    assert.ok(l.exp > 0.8 && l.exp < 1.5);
  }
  const d = LIGHTS[0];
  assert.deepEqual([d.exp, d.hemi, d.sun, d.spot, d.wash, d.bg], [1.05, ['#cfe2ff', 0.55], ['#ffe2b8', 2.2, [-3.5, 6.5, 11]], ['#fff3e0', 26], 1, '#9cc3e0']);
  assert.equal(lightById('nope').id, 'day');
});

test('the orbit camera never leaves the garage for any pose', () => {
  for (const p of POSES) {
    const t = targetFor(p);
    assert.ok(Math.abs(t[1] - (PLINTH.h + 0.75 + (p.air || 0) * 0.9)) < 1e-9);
    for (let i = 0; i < 300; i++) {
      const o = clampOrbit({ yaw: i * 0.53, pitch: -0.6 + (i % 11) * 0.2, dist: 0.3 + (i % 13) }, t), [x, y, z] = orbitPos(o, t);
      assert.ok(Math.abs(x) <= ROOM.x - ORBIT.wall + 1e-6 && Math.abs(z) <= ROOM.z - ORBIT.wall + 1e-6 && y >= 0.15 - 1e-6 && y <= ROOM.h - ORBIT.wall + 1e-6, `${p.id} ${i}`);
      assert.ok(o.dist >= ORBIT.minDist - 1e-9 || roomReach(o.yaw, o.pitch, t) < ORBIT.minDist);
    }
  }
});

test('the opening shot fits rider and bike on desktop, phone and landscape phone', () => {
  for (const [vfov, aspect] of [[55, 1.6], [62, 0.59], [55, 2.8]]) {
    const d = fitDist(vfov, aspect), t = Math.tan((vfov * Math.PI) / 360);
    assert.ok(1.2 / d <= t && 1.0 / d <= t * aspect, `${vfov} ${aspect}`);
  }
});

test('shots are 2560 px on the long edge with the screen\'s framing; the stamp fits', () => {
  const a = snapSize(412, 700); assert.equal(Math.max(a.w, a.h), 2560); assert.ok(Math.abs(a.w / a.h - 412 / 700) < 0.002);
  assert.deepEqual([snapSize(3840, 2000).w, snapSize(3840, 2000).h], [3840, 2000]);
  assert.ok(Math.abs(shotFov(55, 800, 800) - 55) < 1e-9);
  assert.ok(Math.abs(Math.tan((shotFov(60, 400, 800) * Math.PI) / 360) - Math.tan(Math.PI / 6) / 2) < 1e-9);
  const L = stampLayout(2560, 1300); assert.ok(L.big > L.small && L.y < 1300 && L.y - 2 * L.big > 0);
  assert.deepEqual(stampLines({ name: 'Rad Rider', level: 7, title: 'Trail rat' }), { mark: 'DIRTLINE', line: 'Rad Rider  ·  Lv 7 · Trail rat' });
  assert.equal(photoName(new Date('2026-12-18T21:04:09Z')), 'dirtline-20261218-210409.jpg');
});

test('the opening shot is side-on to the bike (a touch to the front), not from behind', () => {
  const fwd = [-Math.sin(HEADING), -Math.cos(HEADING)], cam = [Math.sin(OPEN_YAW), Math.cos(OPEN_YAW)];
  const cos = fwd[0] * cam[0] + fwd[1] * cam[1];
  assert.ok(cos > 0.2 && cos < 0.5, `between side-on and 3/4 front (cos ${cos.toFixed(2)})`);
});

test('the photo frames the screen above the bar, or beside it when the bar runs down the side', () => {
  assert.deepEqual(photoFree(1280, 800, null), { x: 0, y: 0, w: 1280, h: 800, W: 1280, H: 800 });
  assert.deepEqual(photoFree(412, 923, { left: 8, top: 780, width: 396, height: 135 }), { x: 0, y: 0, w: 412, h: 776, W: 412, H: 923 });
  assert.deepEqual(photoFree(923, 412, { left: 665, top: 8, width: 250, height: 396 }), { x: 0, y: 0, w: 661, h: 412, W: 923, H: 412 });
  assert.equal(photoFree(400, 300, { left: 0, top: 50, width: 400, height: 150 }).h, 120, 'never squeezed below 120 px');
});
