// Public rooms are ~10 km map cells. A cell line must never split two riders who are close together
// (one runs right through Whistler-Blackcomb at 122.9° W): each rider sends to their own cell and
// listens to every neighbouring cell within 2 km. These tests pin the geometry and the guarantees.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Crew, cellsNear, cellDist, cellOf, geoDist, EAR_M } from '../src/crew.js';
import { LocalTransport } from '../src/net/transport.js';

function hub() {
  const rooms = new Map(), log = [];
  const emit = (room) => { const r = rooms.get(room); if (r) for (const t of r) t.peerFns.forEach((f) => f([...r].filter((o) => o !== t && !o.listening).map((o) => o.me))); };
  const mk = () => {
    const t = { fns: [], peerFns: [], sent: 0, got: 0,
      async join(room, me, o = {}) { this.room = room; this.me = me; this.listening = !!o.listen; if (!rooms.has(room)) rooms.set(room, new Set()); rooms.get(room).add(this); emit(room); },
      listen(on) { this.listening = on; emit(this.room); },
      send(m) { this.sent++; log.push(this.room); for (const o of rooms.get(this.room) || []) if (o !== this) { o.got++; o.fns.forEach((f) => f({ ...m, from: this.me.id }, this.me.id)); } },
      update(me) { this.me = me; emit(this.room); },
      onMessage(f) { this.fns.push(f); }, onPeers(f) { this.peerFns.push(f); },
      leave() { const r = rooms.get(this.room); if (r) { r.delete(this); emit(this.room); } } };
    return t;
  };
  return { mk, rooms, log };
}
const pose = (lat, lon) => ({ lat, lon, y: 1000, yaw: 0, speed: 8 });
function rng(seed) { let x = seed; return () => { x = (x * 1664525 + 1013904223) % 4294967296; return x / 4294967296; }; }

test('cell geometry: distance to a cell, and which cells are within 2 km', () => {
  assert.equal(cellDist(cellOf(50.15, -122.95), 50.15, -122.95), 0, 'inside');
  // 0.001° north of the 50.2° edge = 111.3 m
  assert.ok(Math.abs(cellDist('501_-1230', 50.201, -122.95) - 111.32) < 0.05);
  assert.equal(cellsNear(50.15, -122.95).length, 1, 'middle of a cell: just that cell');
  assert.deepEqual(cellsNear(50.15, -122.9015).sort(), ['501_-1229', '501_-1230'], '107 m from the 122.9° W line: both sides');
  assert.equal(cellsNear(50.1995, -122.9005).length, 4, 'next to a corner: all four');
  for (const c of cellsNear(50.1995, -122.9005)) assert.ok(cellDist(c, 50.1995, -122.9005) <= EAR_M);
  // nothing further than EAR_M, nothing within EAR_M missed (checked against a fine grid)
  const r = rng(3);
  for (let i = 0; i < 300; i++) {
    const lat = 46 + r() * 8, lon = -124 + r() * 6, got = new Set(cellsNear(lat, lon));
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
      const c = cellOf(lat + a * 0.05, lon + b * 0.05);
      assert.equal(got.has(c), cellDist(c, lat, lon) <= EAR_M, `${c} from ${lat},${lon}`);
    }
  }
});

test('friends 140 m apart either side of a cell line see each other, and every message goes out once', async () => {
  const h = hub(); let clock = 0;
  const a = new Crew(h.mk, { id: 'a', name: 'Alpha' }, { clock: () => clock }), b = new Crew(h.mk, { id: 'b', name: 'Bravo' }, { clock: () => clock });
  const A = [50.08, -122.9010], B = [50.08, -122.8990];
  assert.ok(geoDist(...A, ...B) < 150);
  await a.place(...A); await b.place(...B);
  assert.notEqual(a.room, b.room, 'different cells');
  assert.equal(a.peers.size, 1); assert.equal(b.peers.size, 1);
  for (let i = 0; i < 20; i++) { clock += 170; a.tick(pose(A[0] + i * 1e-5, A[1])); b.tick(pose(B[0] + i * 1e-5, B[1])); }
  assert.equal(b.riders(clock + 400)[0].name, 'Alpha'); assert.equal(a.riders(clock + 400)[0].name, 'Bravo');
  // a's states went out once each, to a's own room only; b got each exactly once
  assert.ok(h.log.every((r, i, l) => r === a.room || r === b.room));
  assert.equal(b.peers.get('a').interp.buf.length, Math.min(32, a.t.sent));
  // neither is listed in the other's room: a listening neighbour isn't "here"
  assert.ok(!b.feed.some((f) => f.kind === 'join'), 'no "Alpha joined" for a rider in the next cell');
});

test('any two riders within 1.9 km see each other, wherever the cell lines fall', async () => {
  const r = rng(11);
  for (let i = 0; i < 200; i++) {
    const h = hub();
    // put the first rider near a random cell line or corner, the second a random distance under 1.9 km away
    const lat = 45 + Math.floor(r() * 80) / 10 + (r() < 0.5 ? r() * 0.02 : 0.1 - r() * 0.02);
    const lon = -124 + Math.floor(r() * 60) / 10 + (r() < 0.5 ? r() * 0.03 : 0.1 - r() * 0.03);
    const d = r() * 1900, ang = r() * 2 * Math.PI;
    const lat2 = lat + d * Math.cos(ang) / 111320, lon2 = lon + d * Math.sin(ang) / (111320 * Math.cos(lat * Math.PI / 180));
    const a = new Crew(h.mk, { id: 'a', name: 'A' }, { clock: () => 0 }), b = new Crew(h.mk, { id: 'b', name: 'B' }, { clock: () => 0 });
    await a.place(lat, lon); await b.place(lat2, lon2);
    assert.ok(a.peers.has('b') && b.peers.has('a'), `${lat.toFixed(4)},${lon.toFixed(4)} and ${lat2.toFixed(4)},${lon2.toFixed(4)} (${d.toFixed(0)} m)`);
    a.tick(pose(lat, lon)); b.tick(pose(lat2, lon2));
    assert.ok(b.peers.get('a').interp.latest && a.peers.get('b').interp.latest, 'states reach both ways');
  }
});

test('riding across a cell line: no flicker, no "left"/"joined", and the room behind stays in earshot', async () => {
  const h = hub(); let clock = 0;
  const a = new Crew(h.mk, { id: 'a', name: 'Alpha' }, { clock: () => clock }), b = new Crew(h.mk, { id: 'b', name: 'Bravo' }, { clock: () => clock });
  await b.place(50.08, -122.905);                       // b waits 360 m west of the line
  await a.place(50.08, -122.915);
  const seen = b.peers.get('a'), feedLen = b.feed.length, before = a.room;
  // a rides east across 122.9° W in 50 m steps
  let last = 0;
  for (let lon = -122.915; lon < -122.88; lon += 0.0007) { clock += 170; await a.place(50.08, lon); a.tick(pose(50.08, lon)); last = lon; }
  assert.notEqual(a.room, before, 'a now sends to the eastern cell');
  assert.equal(b.peers.get('a'), seen, 'b kept the same rider the whole way (no remove and re-add)');
  assert.equal(b.feed.length, feedLen, 'no left/joined noise');
  assert.ok(a.ears.has(before), 'a still hears the cell it left');
  assert.ok(Math.abs(b.peers.get('a').interp.latest.lon - last) < 1e-6, 'b still gets a\'s states from the far side (b is 1.8 km away now)');
  // far enough east, the western cell is let go
  for (let lon = -122.88; lon < -122.84; lon += 0.002) { clock += 170; await a.place(50.08, lon); }
  assert.ok(!a.ears.has(before));
});

test('private crews and riders deep inside a cell open no extra channels', async () => {
  const h = hub();
  const a = new Crew(h.mk, { id: 'a', name: 'A' });
  await a.place(50.15, -122.95); assert.equal(a.ears.size, 0);
  await a.place(50.15, -122.9015); assert.equal(a.ears.size, 1);
  await a.setCrew('ABC234', 50.15, -122.9015); await a.place(50.15, -122.9015);
  assert.equal(a.ears.size, 0); assert.equal(a.room, 'crew-ABC234');
});

test('LocalTransport listen-only: hears the room and who is there, without being listed', async () => {
  const room = 'ear-' + Math.random().toString(36).slice(2);
  const m = new LocalTransport(), e = new LocalTransport();
  const mp = [], ep = [], got = [];
  m.onPeers((l) => mp.push(l.map((p) => p.id))); e.onPeers((l) => ep.push(l.map((p) => p.id)));
  e.onMessage((x) => got.push(x.type));
  const until = async (f) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < 4000) await new Promise((r) => setTimeout(r, 10)); return f(); };
  try {
    await m.join(room, { id: 'm', name: 'M' });
    await e.join(room, { id: 'e', name: 'E' }, { listen: true });
    assert.ok(await until(() => ep.length && ep.at(-1).includes('m')), 'the listener learns who is there (from the heartbeat)');
    m.send({ type: 's' });
    assert.ok(await until(() => got.includes('s')));
    assert.ok(!mp.some((l) => l.includes('e')), 'the listener is never listed');
    e.listen(false);
    assert.ok(await until(() => mp.length && mp.at(-1).includes('e')), 'promoted: now listed');
  } finally { m.leave(); e.leave(); }
});
