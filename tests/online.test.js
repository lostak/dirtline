import test from 'node:test';
import assert from 'node:assert/strict';
import { packGhost, unpackGhost, deviceId, riderName, NAME_RE } from '../src/online.js';
import { makeFrame } from '../src/geo.js';

test('leaderboard ghosts land in the right place for a rider whose pin differs', () => {
  const a = makeFrame(50.1005, -122.9555), b = makeFrame(50.1012, -122.9561);
  const g = [];
  for (let i = 0; i < 200; i++) g.push(100 + i, 900 - i * 0.5, -40 - i * 2, 0);   // 0.1 s samples
  const s = packGhost(a, g);
  assert.match(s, /^50\.100500,-122\.955500\|/);
  const got = unpackGhost(b, s);
  // the same world point, seen from frame b
  const geo = a.toGeo(g[0], g[2]), want = b.toLocal(geo.lat, geo.lon);
  assert.ok(Math.abs(got[0] - want.x) < 0.2 && Math.abs(got[2] - want.z) < 0.2, `${got[0]},${got[2]} vs ${want.x},${want.z}`);
  assert.ok(Math.abs(got[1] - g[1]) < 0.2);
  // same frame: unchanged; legacy string without origin still decodes
  assert.ok(Math.abs(unpackGhost(a, s)[0] - g[0]) < 0.2);
  assert.ok(unpackGhost(a, s.split('|')[1]).length > 10);
  assert.equal(unpackGhost(a, null), null);
});

test('device id is stable per browser; generated names are valid', () => {
  const m = new Map(), store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  const id = deviceId(store);
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.equal(deviceId(store), id);
  for (let i = 0; i < 50; i++) assert.ok(NAME_RE.test(riderName()));
  assert.ok(!NAME_RE.test('ab') && !NAME_RE.test('<script>'));
});
