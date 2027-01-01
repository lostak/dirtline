// Saves that last: best times with more trails than the browser has room for (src/runs.js Records, keep), progress beside them,
// and the key a browser's leaderboard times are kept under (src/online.js timesKey, moveTimes).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Records, keep, LINES } from '../src/runs.js';
import { Progress } from '../src/progress.js';
import { Board, deviceId, timesKey, moveTimes } from '../src/online.js';
import { PORTALS, SAVE } from '../src/portal.js';

// localStorage with a limit, as browsers count it: the characters of keys and values
class Store {
  constructor(limit = Infinity, init = {}) { this.m = new Map(Object.entries(init)); this.limit = limit; }
  get length() { return this.m.size; }
  get used() { let n = 0; for (const [k, v] of this.m) n += k.length + v.length; return n; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { v = String(v); const had = this.m.has(k) ? k.length + this.m.get(k).length : 0; if (this.used - had + k.length + v.length > this.limit) throw new Error('QuotaExceededError'); this.m.set(k, v); }
  removeItem(k) { this.m.delete(k); }
}
// a line as Run records it: x, y, z, yaw ten times a second
const line = (secs, seed = 1) => { const g = []; for (let i = 0; i < secs * 10; i++) g.push(Math.round((seed * 7 + i * 1.13) * 10) / 10, Math.round((2100 - i * 0.31) * 10) / 10, Math.round((-900 - i * 0.77) * 10) / 10, Math.round(Math.sin(i / 9) * 100) / 100); return JSON.parse(JSON.stringify(g)); };
const clocked = (fn) => { const real = Date.now; let t = 1_790_000_000_000; Date.now = () => (t += 60000); try { return fn(); } finally { Date.now = real; } };
const PLACE = '50.10,-122.95';

for (const [who, limit, room] of [['a computer', 5_000_000, undefined], ['an iPhone', 2_500_000, undefined], ['the portal build', SAVE.LIMIT, PORTALS.crazygames.lines]]) test(`400 trails on ${who}: every time and all progress is kept, and the newest lines`, () => clocked(() => {
  const s = new Store(limit), R = new Records(s, room), p = new Progress(s), secs = (i) => 20 + (i * 37) % 200;
  for (let i = 0; i < 400; i++) {
    assert.equal(R.submit(PLACE, `mtb:t${i}`, secs(i), line(secs(i), i), 'look').best, true);
    p.finished({ trailKey: `t${i}`, medal: 2 }); p.save(); assert.equal(p.dirty, false, `progress saved after trail ${i}`);
  }
  const back = new Records(s, room), p2 = new Progress(s);
  for (let i = 0; i < 400; i++) { const r = back.get(PLACE, `mtb:t${i}`); assert.equal(r && r.time, secs(i), `time on trail ${i}`); assert.equal(r.look, 'look'); assert.ok(r.at > 0); }
  assert.equal(p2.trails.size, 400); assert.equal(p2.stats.runs, 400);
  const with_ = Array.from({ length: 400 }, (_, i) => i).filter((i) => back.get(PLACE, `mtb:t${i}`).ghost), most = room || LINES.ROOM;
  assert.ok(with_.length >= 12, `${with_.length} lines kept`); assert.deepEqual(with_, Array.from({ length: with_.length }, (_, i) => 400 - with_.length + i), 'the newest ones');
  assert.deepEqual(back.get(PLACE, 'mtb:t399').ghost, line(secs(399), 399)); assert.ok(s.used < most + 200_000, `${s.used} characters in all`);
  assert.deepEqual([back.submit(PLACE, 'mtb:t0', secs(0) + 1, line(5), 'look').best, back.submit(PLACE, 'mtb:t0', 9, line(9), 'look').prev], [false, secs(0)], 'a time without its line is still the one to beat');
  assert.deepEqual(back.get(PLACE, 'mtb:t0').ghost, line(9));
}));

test('a browser that is already full of lines gets its room back at the start', () => clocked(() => {
  const s = new Store(5_000_000);
  for (let i = 0; ; i++) { try { s.setItem(`dirtline:best:${PLACE}:mtb:t${i}`, JSON.stringify({ time: 100 + i, ghost: line(150, i), at: Date.now() })); } catch { break; } }
  const n = s.length; assert.ok(n > 100 && s.used > 4_900_000); new Records(s).trim();
  assert.ok(s.used < LINES.ROOM + 20_000); assert.equal(s.length, n); for (let i = 0; i < n; i++) assert.equal(new Records(s).get(PLACE, `mtb:t${i}`).time, 100 + i);
}));

test('keep: old lines go one by one, and only when something does not fit', () => clocked(() => {
  const s = new Store(100_000), R = new Records(s); for (let i = 0; i < 3; i++) R.submit(PLACE, `mtb:t${i}`, 90, line(90, i));
  const has = () => [0, 1, 2].filter((i) => R.get(PLACE, `mtb:t${i}`).ghost); assert.deepEqual(has(), [0, 1, 2]);
  assert.equal(keep(s, 'small', 'x'), true); assert.deepEqual(has(), [0, 1, 2]);
  assert.equal(keep(s, 'big', 'x'.repeat(s.limit - s.used)), true); assert.deepEqual(has(), [1, 2], 'the oldest made way');
  const was = s.getItem('big'); assert.equal(keep(s, 'big', 'x'.repeat(200_000)), false); assert.equal(s.getItem('big'), was); assert.equal(R.get(PLACE, 'mtb:t2').time, 90);
  assert.equal(keep(null, 'a', 'b'), false); assert.equal(keep({ setItem() { throw new Error('off'); } }, 'a', 'b'), false);
}));

// ---------- the key of this browser's times ----------
const rpcs = async (answer, fn) => {
  const real = globalThis.fetch, seen = [];
  globalThis.fetch = async (url, o) => { const name = String(url).split('/rpc/')[1], body = JSON.parse(o.body); seen.push([name, body]); const a = await answer(name, body); return new Response(JSON.stringify(a.body ?? null), { status: a.status || 200 }); };
  try { await fn(seen); } finally { globalThis.fetch = real; delete globalThis.localStorage; }
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, run = { place: PLACE, route: 'mtb:a', routeName: 'A', time: 60, len: 900, frame: { lat0: 50.1, lon0: -122.95 }, ghost: null };

test('a new browser: its times have a key of their own from the first run, whichever is asked for first', async () => {
  for (const first of [deviceId, timesKey]) {
    const s = globalThis.localStorage = new Store(); first(s);
    assert.match(timesKey(s), UUID); assert.match(deviceId(s), UUID); assert.notEqual(timesKey(s), deviceId(s)); assert.equal(timesKey(s), timesKey(s));
    await rpcs(() => ({ body: [{ rank: 1, best: 60, improved: true }] }), async (seen) => {
      globalThis.localStorage = s; await new Board().submit(run);
      assert.deepEqual(seen.map((x) => x[0]), ['dirtline_submit'], 'nothing to move'); assert.equal(seen[0][1].p_device, timesKey(s));
      assert.ok(!JSON.stringify(seen).includes(deviceId(s)));
    });
  }
});

test('a browser that rode before: its times are brought over once, and it stays who it was to its friends', async () => {
  const OLD = '11111111-1111-4111-8111-111111111111', s = new Store(Infinity, { 'dirtline:device': OLD }); let up = false;
  await rpcs((name) => (name === 'dirtline_move_times' && !up ? { status: 404, body: { message: 'no such function' } } : { body: name === 'dirtline_move_times' ? 3 : [{ rank: 1, best: 60, improved: true }] }), async (seen) => {
    globalThis.localStorage = s;
    await moveTimes(); await new Board().submit(run);          // the database is not ready for it: all goes on as before
    assert.deepEqual(seen.map((x) => x[0]), ['dirtline_move_times', 'dirtline_move_times', 'dirtline_submit']); assert.equal(seen[2][1].p_device, OLD);
    up = true; seen.length = 0; await Promise.all([moveTimes(), new Board().submit(run)]);
    assert.deepEqual(seen.map((x) => x[0]), ['dirtline_move_times', 'dirtline_submit']);
    const key = seen[1][1].p_device; assert.match(key, UUID); assert.notEqual(key, OLD); assert.deepEqual(seen[0][1], { p_from: OLD, p_to: key });
    seen.length = 0; await moveTimes(); await new Board().submit(run); assert.deepEqual(seen.map((x) => [x[0], x[1].p_device]), [['dirtline_submit', key]], 'once');
    assert.equal(deviceId(s), OLD);
  });
});

test('a browser that can not save anything more keeps the times it has', () => {
  const OLD = '11111111-1111-4111-8111-111111111111', s = new Store(0); s.m.set('dirtline:device', OLD);
  assert.equal(timesKey(s), OLD); assert.equal(s.length, 1); s.limit = Infinity; assert.equal(timesKey(s), OLD); assert.equal(s.getItem('dirtline:key:from'), OLD);
  for (let room = 60; room < 140; room += 4) { const t = new Store(room); t.m.set('dirtline:device', OLD); assert.equal(timesKey(t), OLD); t.limit = Infinity; assert.equal(timesKey(t), OLD, `cut off at ${room}`); }
  assert.match(timesKey(null), UUID);
});
