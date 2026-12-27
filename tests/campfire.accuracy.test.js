// Campfires: one burns as long as it should for everybody, stands where there is room for it, and a friend is sat down beside it and not in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIRE, Campfires, flame, fireLight, crackleAt, firePlace, seatAt, packFire, cleanFire } from '../src/campfire.js';
import { crackleLoop } from '../src/ambience.js';
import { EveningLight, LightField } from '../src/lightfield.js';
import { Crew } from '../src/crew.js';
import { SPOT, cleanSpot } from '../src/spot.js';

test('it grows within seconds, burns ten minutes and dies down', () => {
  assert.equal(flame(-1), 0); assert.ok(flame(0) > 0 && flame(0) < 0.3); assert.equal(flame(FIRE.GROW), 1); assert.equal(flame(300), 1); assert.ok(flame(FIRE.BURN - 5) < 0.3); assert.equal(flame(FIRE.BURN), 0);
  let last = 1; for (let t = FIRE.BURN - FIRE.DIE; t <= FIRE.BURN; t++) { assert.ok(flame(t) <= last); last = flame(t); }
});
test('its light falls off with the distance and ends where it is said to', () => {
  let last = [2, 2]; for (let r = 0; r <= FIRE.LIGHT; r += 0.5) { const v = fireLight(r * r); assert.ok(v[0] <= last[0] && v[1] <= last[1] && v[0] >= 0, `${r} m`); last = v; } assert.equal(last[0], 0);
  assert.ok(fireLight(1)[0] > 0.4); assert.ok(fireLight(9)[1] > 0.15, 'on the faces of those who sit round it'); assert.ok(fireLight(100)[0] < 0.1);
});
test('a fire is put in front of you, or else to a side, and nowhere when there is no room', () => {
  const me = { x: 10, z: 20, yaw: 0.7 }, on = firePlace(me, () => true), dx = on.x - 10, dz = on.z - 20; assert.ok(Math.abs(Math.hypot(dx, dz) - FIRE.AHEAD[0]) < 1e-9); assert.ok(dx * -Math.sin(0.7) + dz * -Math.cos(0.7) > 2.5, 'ahead'); assert.ok(dx * Math.cos(0.7) - dz * Math.sin(0.7) > 1, 'to the right');
  const trail = (x) => Math.abs(x) > 2.6, p = firePlace({ x: 0, z: 0, yaw: 0 }, trail); assert.ok(p && trail(p.x), 'off the trail you stand on'); assert.ok(Math.hypot(p.x, p.z) < 8); assert.equal(firePlace(me, () => false), null);
});
test('who joins faces it, where nobody sits yet', () => {
  const f = { x: 5, z: -3 }, riders = []; for (let i = 0; i < 6; i++) {
    const s = seatAt(f, riders); assert.ok(Math.abs(Math.hypot(s.x - f.x, s.z - f.z) - FIRE.SEAT) < 1e-9); const dx = (f.x - s.x) / FIRE.SEAT, dz = (f.z - s.z) / FIRE.SEAT, ahead = -Math.sin(s.yaw) * dx - Math.cos(s.yaw) * dz, right = Math.cos(s.yaw) * dx - Math.sin(s.yaw) * dz; assert.ok(ahead > 0.85 && right > 0.3, `the fire is ahead and to the right: ${ahead} ${right}`);
    for (const r of riders) assert.ok(Math.hypot(r.x - s.x, r.z - s.z) > 1.5, `seat ${i}`); riders.push(s);
  }
  const s = seatAt(f, [], (x) => x < 4); assert.ok(s.x < 4, 'not in the tree');
});
test('one fire is one fire, also when it is heard of twice; the longer it burns counts', () => {
  const F = new Campfires(), a = F.light('ana', 0, 0, 100, { s: 300 }); assert.ok(a.news); const b = F.light('ana', 0.4, 0.2, 101, { s: 310 }); assert.ok(!b.news && b.f === a.f && a.f.till === 411); assert.equal(F.all.length, 1);
  assert.ok(F.light('ben', 9, 0, 102).news); assert.equal(F.round(0, 0, 110).length, 2); assert.ok(F.round(0, 0, 110)[0].k > 0.99); assert.ok(F.round(0, 0, 420)[0].x === 9 || F.round(0, 0, 420).find((q) => q.x === 0).k === 0, 'gone out');
  for (let i = 0; i < 40; i++) F.light('x', 100 + i * 10, 0, 200); assert.ok(F.all.length <= 12); assert.ok(F.round(100, 0, 201).length <= FIRE.N);
});
test('the camps\' own burn after dark, not all of them, never in the snow, and the same ones for everybody', () => {
  const rings = Array.from({ length: 60 }, (_, i) => ({ x: (i % 8) * 6, z: Math.floor(i / 8) * 6, id: i * 7717 + 3 })), F = new Campfires(), G = new Campfires(), on = (C, dark, snow) => { const s = new Set(); for (const r of rings) for (const f of C.round(r.x, r.z, 5, [r], dark, snow)) s.add(f.id); return [...s]; };
  assert.equal(on(F, 0).length, 0); assert.equal(on(F, 1, true).length, 0); const lit = on(F, 1); assert.ok(lit.length > 30 && lit.length < 56, `${lit.length} of 60`); assert.deepEqual(lit, on(G, 1));
  // a cold ring can be lit, one that burns cannot
  const r = rings[0]; F.round(r.x, r.z, 5, [], 0); assert.equal(F.ring(r.x + 2, r.z, [r]), r); assert.equal(F.ring(r.x + 9, r.z, [r]), null); F.light('me', r.x, r.z, 5, { own: true, ring: true }); F.round(r.x, r.z, 8, [r], 1); assert.equal(F.up.length, 1, 'not two in one ring'); assert.equal(F.ring(r.x + 2, r.z, [r]), null);
  assert.equal(F.mine(8).length, 1); assert.equal(F.mine(5 + FIRE.BURN).length, 0);
});
test('sitting round it counts with a friend who stops there too, once', () => {
  const F = new Campfires(); F.light('me', 0, 0, 0); F.round(2, 0, 10); const me = { x: 2, z: 0, speed: 0 }, go = (riders, n = 80) => { let got = []; for (let i = 0; i < n; i++) got = got.concat(F.sit(0.1, me, riders)); return got; };
  assert.deepEqual(go([]), []); assert.deepEqual(go([{ id: 'a', name: 'Ana', x: -3, z: 0, speed: 8 }]), [], 'she rides past'); assert.deepEqual(go([{ id: 'a', name: 'Ana', x: -30, z: 0, speed: 0 }]), []);
  assert.deepEqual(go([{ id: 'a', name: 'Ana', x: -3, z: 0, speed: 0 }], 30), [], 'not yet'); assert.deepEqual(go([{ id: 'a', name: 'Ana', x: -3, z: 0, speed: 0 }]), ['Ana']); assert.deepEqual(go([{ id: 'a', name: 'Ana', x: -3, z: 0, speed: 0 }]), []);
});
test('you hear it from its side, and not from afar', () => {
  const f = [{ x: 5, z: 0, k: 1 }], b = crackleAt(f, 0, 0, 1, 0), l = crackleAt(f, 0, 0, -1, 0); assert.ok(b.pan > 0.4 && l.pan < -0.4 && b.loud > 0.2); assert.equal(crackleAt(f, 40, 0, 1, 0), null); assert.ok(crackleAt(f, 4, 0, 1, 0).loud > b.loud);
  const d = crackleLoop(8000); let most = 0, bad = 0; for (const v of d) { most = Math.max(most, Math.abs(v)); if (!Number.isFinite(v)) bad++; } assert.equal(bad, 0); assert.ok(Math.abs(most - 1) < 1e-6); assert.ok(Math.abs(d[0] - d[d.length - 1]) < 0.2, 'no click where it starts over');
});
test('its light lies on the ground round it at dusk, where no house or lamp is', () => {
  const world = { ground: () => 3, buildings: { list: [], built: 0 }, street: null }, E = new EveningLight(null), up = [{ x: 4, z: -6, k: 1, id: 1 }]; let now = 0;
  const go = (fires, lit = 1) => { for (let i = 0; i < 9000; i++) { E.update(world, 0, 0, lit, (now += 16), fires); if (i > 200 && !E.job) break; } }; go([]); assert.equal(E.at(4, 3, -4), 0);
  now += 5000; go(up); go(up); assert.ok(E.at(4, 3, -4.5) > 0.25, `${E.at(4, 3, -4.5)}`); assert.ok(E.at(4, 3, 20) < 0.001); assert.ok(E.at(4, 4, -9, 0) > 0.15, 'on who sits there'); assert.ok(new LightField(4, 1, 0, 0));
});
test('over the wire it is where it was, and nonsense is dropped', () => {
  const m = packFire({ lat: 39.1234567, lon: -106.7654321, s: 599.7 }); assert.deepEqual(cleanFire(JSON.parse(JSON.stringify(m))), { lat: 39.123457, lon: -106.765432, s: 600 }); assert.ok(!('n' in m));
  for (const x of [null, {}, { lat: 1, lon: 2 }, { lat: 'a', lon: 2, s: 3 }, { lat: 91, lon: 2, s: 3 }, { lat: 1, lon: 2, s: -3 }, { lat: 1, lon: 2, s: NaN }]) assert.equal(cleanFire(x), null); assert.equal(cleanFire({ lat: 1, lon: 2, s: 1e9 }).s, FIRE.BURN); assert.ok(cleanSpot({ lat: 1, lon: 2, k: SPOT.FIRE }));
});
