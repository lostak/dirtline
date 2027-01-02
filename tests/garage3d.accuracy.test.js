// The 3D garage (src/garage.js): every piece of kit and every trophy has a spot on a wall, nothing
// overlaps, you can't walk through walls or the turntable, and each station's camera shows the whole
// station in the space the HUD leaves free on a desktop and a Pixel 10 (portrait and landscape).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { layout, STATIONS, stationBox, fitView, BIKE_VIEW, clampWalk, lockInfo, bikeBlocks, ROOM, PLINTH } from '../src/garage.js';
import { measure } from '../src/measure.js';
import { GEAR, ACH, Progress } from '../src/progress.js';

const lay = layout();
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test('every frame, jersey, helmet and rim, and every achievement trophy, hangs exactly once at its station', () => {
  const gear = lay.filter((l) => l.kind === 'gear');
  const want = Object.entries(GEAR).flatMap(([k, list]) => list.map((g) => `${k}:${g.id}`));
  assert.deepEqual(gear.map((l) => l.id).sort(), want.sort());
  for (const l of gear) assert.equal(l.station, l.id.split(':')[0]);
  assert.deepEqual(lay.filter((l) => l.kind === 'trophy').map((l) => l.id), ACH.map((a) => a.id));
});

test('items sit on the walls inside the room and never overlap', () => {
  for (const l of lay) {
    const [x, y, z] = l.pos, st = STATIONS.find((s) => s.id === l.station);
    assert.ok(Math.abs(x) <= ROOM.x && Math.abs(z) <= ROOM.z, `${l.id} inside`);
    assert.ok(Math.abs(Math.abs(x) - ROOM.x) < 0.1 || Math.abs(Math.abs(z) - ROOM.z) < 0.1, `${l.id} on a wall`);
    assert.ok(y - st.size[1] / 2 > 0.2 && y + st.size[1] / 2 < ROOM.h - 0.3, `${l.id} at y ${y}`);
    assert.ok(x * l.n[0] + z * l.n[2] < 0, `${l.id} faces the room`);
    // nothing hangs in the open roller door (front wall, x -6.2 .. -0.6)
    if (l.n[2] === -1) assert.ok(x - st.size[0] / 2 > -0.6, `${l.id} hangs in the doorway`);
  }
  for (const st of STATIONS) {
    const its = lay.filter((l) => l.station === st.id);
    for (let i = 0; i < its.length; i++) for (let j = i + 1; j < its.length; j++) {
      const a = its[i].pos, b = its[j].pos;
      assert.ok(Math.hypot(a[0] - b[0], a[2] - b[2]) >= Math.max(st.du, st.size[0]) - 1e-9 || Math.abs(a[1] - b[1]) >= Math.max(st.dy, st.size[1]) - 1e-9, `${its[i].id} and ${its[j].id} overlap`);
    }
  }
  const boxes = STATIONS.filter((s) => s.wall).map((s) => ({ s, b: stationBox(s.id, lay) }));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    if (boxes[i].s.wall !== boxes[j].s.wall) continue;
    const A = boxes[i].b, B = boxes[j].b;
    assert.ok([0, 1, 2].some((k) => A.max[k] < B.min[k] || B.max[k] < A.min[k]), `${boxes[i].s.id} and ${boxes[j].s.id} overlap`);
  }
});

test('walking keeps you inside the walls and off the turntable', () => {
  for (let i = 0; i < 2000; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 20, z = (Math.sin(i * 78.233) * 12345.678 % 1) * 14;
    const p = clampWalk(x, z, 0.3);
    assert.ok(Math.abs(p.x) <= ROOM.x - 0.3 + 1e-9 && Math.abs(p.z) <= ROOM.z - 0.3 + 1e-9);
    assert.ok(Math.hypot(p.x - PLINTH.x, p.z - PLINTH.z) >= PLINTH.r + 0.35 - 1e-9);
  }
});

// measured in Chromium with the Pixel 10's system bars (see the Kickline twin of this test)
const SCREENS = {
  desktop: { W: 1280, H: 800, free: { x: 0, y: 114, w: 932, h: 686 }, vfov: 55 },
  'Pixel 10 portrait': { W: 412, H: 923, free: { x: 0, y: 191, w: 412, h: 388 }, vfov: 62 },
  'Pixel 10 landscape': { W: 923, H: 412, free: { x: 0, y: 96, w: 587, h: 316 }, vfov: 55 },
};
function camFor(v, scr) {
  const cam = new THREE.PerspectiveCamera(scr.vfov, scr.W / scr.H, 0.05, 60), f = scr.free;
  cam.setViewOffset(scr.W, scr.H, scr.W / 2 - (f.x + f.w / 2), scr.H / 2 - (f.y + f.h / 2), scr.W, scr.H);
  cam.position.set(...v.pos); cam.lookAt(...v.look); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  return cam;
}
const toPx = (cam, scr, p) => { const v = new THREE.Vector3(...p).project(cam); return [(v.x + 1) / 2 * scr.W, (1 - v.y) / 2 * scr.H, v.z]; };
for (const [name, scr] of Object.entries(SCREENS)) {
  test(`${name}: each station's view shows all of it inside the free area`, () => {
    const view = { aspect: scr.free.w / scr.free.h, vfov: scr.vfov, frac: scr.free.h / scr.H };
    for (const st of STATIONS.filter((s) => s.wall)) {
      const v = fitView(stationBox(st.id, lay), view), cam = camFor(v, scr), b = stationBox(st.id, lay);
      assert.ok(Math.abs(v.pos[0]) < ROOM.x && Math.abs(v.pos[2]) < ROOM.z, `${st.id} camera in the room`);
      for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) {
        const [px, py, pz] = toPx(cam, scr, [x, y, z]);
        assert.ok(pz < 1, `${st.id} corner behind the camera`);
        assert.ok(px >= scr.free.x - 1 && px <= scr.free.x + scr.free.w + 1 && py >= scr.free.y - 1 && py <= scr.free.y + scr.free.h + 1, `${st.id} corner lands at ${px.toFixed(0)},${py.toFixed(0)}`);
      }
    }
    const bv = BIKE_VIEW(view), cam = camFor(bv, scr);
    for (const p of [[PLINTH.x, PLINTH.h + 0.05, PLINTH.z], [PLINTH.x, PLINTH.h + 1.75, PLINTH.z]]) {
      const [px, py] = toPx(cam, scr, p);
      assert.ok(px > scr.free.x && px < scr.free.x + scr.free.w && py > scr.free.y && py < scr.free.y + scr.free.h, `bike point at ${px.toFixed(0)},${py.toFixed(0)}`);
    }
    assert.ok(Math.abs(bv.pos[0]) <= ROOM.x - 0.3 && Math.abs(bv.pos[2]) <= ROOM.z - 0.3, 'bike view camera inside the walls');
  });
}

test('the bike fades only when it stands between you and the wall you look at', () => {
  assert.equal(bikeBlocks([0, 0, 3.5], [0, 0, -5]), true);
  assert.equal(bikeBlocks([0, 0, -2], [0, 0, -5]), false);
  assert.equal(bikeBlocks([3, 0, 3], [3, 0, -5]), false);
});

test('locked kit says exactly what unlocks it, with live numbers', () => {
  const p = new Progress(mem());
  const moss = GEAR.jersey.find((g) => g.id === 'moss');            // Trail collector: ride 10 trails
  for (const t of ['a', 'b', 'c', 'd']) p.trails.add(t);
  assert.deepEqual(lockInfo('jersey', moss, p), { locked: true, text: 'Achievement: Trail collector', sub: 'Ride 10 different trails. 4 / 10', pct: 0.4 });
  const raw = GEAR.frame.find((g) => g.id === 'raw');                // level 5
  assert.deepEqual(lockInfo('frame', raw, p), { locked: true, text: 'Reach rider level 5', sub: 'You are level 1', pct: 0.2 });
  assert.equal(lockInfo('frame', GEAR.frame[0], p).locked, false);
  p.stats.vert = 1234.6;
  const gold = GEAR.frame.find((g) => g.id === 'gold');              // Gravity addict: 50,000 m
  assert.equal(lockInfo('frame', gold, p).sub, 'Descend 50,000 m. 1,235 m / 50,000 m');
  assert.equal(measure(19.5, 'kmh'), '70 km/h'); assert.equal(measure(25000, 'km'), '25 km'); assert.equal(measure(150, 's'), '2 min');
});
