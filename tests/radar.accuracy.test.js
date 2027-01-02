// Speed traps (src/radar.js): where they stand, what they read, what is kept and what friends hear of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRAP, BOOK, trapPlace, Gun, words, Traps, signShape } from '../src/radar.js';
import { FarBook, cleanFar } from '../src/farflag.js';
import { pointAt } from '../src/trails.js';
import { Crew } from '../src/crew.js';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`);
const line = (pts) => { let s = 0; const P = pts.map(([x, z], i) => { if (i) s += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]); return { x, z, s }; }); return { pts: P, len: s, name: 'T', kind: 'mtb', width: 1.4, statsOk: true }; };
// flat for 200 m, steep for 150 m, flat again
const hill = (x, z) => (z < 200 ? 500 - z * 0.02 : z < 350 ? 496 - (z - 200) * 0.2 : 466 - (z - 350) * 0.02), straight = line(Array.from({ length: 61 }, (_, i) => [0, i * 10]));

test('a trap stands where a good rider is fastest: at the foot of the steep part, and never by the start or the end', () => {
  const t = trapPlace(straight, hill); assert.ok(t.s > 250 && t.s < 375, `${t.s}`); assert.ok(t.v > 12); near(t.x, 0, 1e-6); near(t.z, t.s, 1e-6); near(t.dz, 1, 1e-6);
  assert.deepEqual(trapPlace(straight, hill), t, 'the same again');
  const jitter = trapPlace(straight, (x, z) => hill(x, z) + 0.01 * Math.sin(z)); near(jitter.s, t.s, 10.1, 'a hair of difference in the land moves it little');
});
test('none on a short trail, a slow one or up a hill; none in a bend', () => {
  assert.equal(trapPlace(line([[0, 0], [0, 200]]), hill), null); assert.equal(trapPlace(straight, () => 100), null); assert.equal(trapPlace(straight, (x, z) => z * 0.1), null);
  const zig = line(Array.from({ length: 61 }, (_, i) => [i % 2 ? 9 : 0, i * 10])); assert.equal(trapPlace(zig, hill), null);
  const bent = line(Array.from({ length: 121 }, (_, i) => { const z = i * 5; return z < 300 ? [0, z] : z < 340 ? [(z - 300) * 1.2, z] : [48, z]; })), t = trapPlace(bent, hill); if (t) for (const d of [-TRAP.BEFORE, TRAP.AFTER]) { const q = pointAt(bent.pts, t.s + d); assert.ok(q.dx * t.dx + q.dz * t.dz > Math.cos(TRAP.TURN) - 1e-9); }
});
test('the gun reads the speed at the line itself, going down only, and not when you are put somewhere else or ride by', () => {
  const g = new Gun({ x: 0, z: 100, dx: 0, dz: 1 }); let v = 10, z = 90, got = 0; for (let i = 0; i < 300 && !got; i++) { z += v / 60; v += 0.05; got = g.step(0.4, z, v); } assert.ok(z >= 100 && z < 100.4); near(got, 10 + 0.05 * ((z - 90) / ((10 + v) / 2) * 60), 0.1);
  const run = (path, speed = 10) => { const h = new Gun({ x: 0, z: 100, dx: 0, dz: 1 }); return path.map(([x, q]) => h.step(x, q, speed)); };
  assert.deepEqual(run([[0, 100.2], [0, 99.9], [0, 99.7]]), [0, 0, 0], 'uphill'); assert.deepEqual(run([[0, 60], [0, 120]]), [0, 0], 'a leap'); assert.deepEqual(run([[5, 99.9], [5, 100.1]]), [0, 0], 'beside'); assert.deepEqual(run([[0, 99.9], [0, 100.1]]), [0, 10]);
  near(run([[0, 99.9], [0, 100.1]], 90)[1], TRAP.MOST, 1e-9);
});
test('the book keeps your best, by place, apart from the flags, and your account brings it along', () => {
  const kept = {}, store = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }, b = new FarBook(store, BOOK);
  let r = b.land(46.1, 7.2, 1, 12.34); assert.ok(r.first && r.best); r = b.land(46.1, 7.2, 1, 12); assert.ok(!r.best); r = b.land(46.10001, 7.2, 1, 14); assert.ok(r.best && !r.first); near(r.by, 1.66, 1e-9); assert.deepEqual(Object.keys(kept), [BOOK.KEY]);
  near(new FarBook(store, BOOK).row(46.1, 7.2, 1).me, 14, 1e-9); assert.equal(new FarBook(store).rows.length, 0, 'the flags know nothing of it');
  const c = new FarBook(null, BOOK); assert.equal(c.take(b.out()), 1); near(c.row(46.1, 7.2, 1).me, 14, 1e-9); assert.equal(c.take([[46.1, 7.2, 1, 9999]]), 0, 'nobody is that fast');
  assert.ok(cleanFar({ lat: 1, lon: 2, s: 1, d: 440 }, BOOK) && !cleanFar({ lat: 1, lon: 2, s: 1, d: 440 })); assert.equal(cleanFar({ lat: 1, lon: 2, s: 1, d: 460 }, BOOK), null);
});
test('what it says', () => {
  const mph = (v) => `${Math.round(v * 2.23694)} mph`, b = new FarBook(null, BOOK), go = (v) => words(b.land(1, 2, 1, v), mph);
  assert.equal(go(13), 'Speed trap. Your first time here'); assert.equal(go(12), 'Speed trap. Your best is 29 mph'); assert.equal(go(14), 'Speed trap. Your best was 29 mph'); assert.equal(go(14.06), 'Speed trap. As fast as your best');
  b.hear({ id: 'b', name: 'Bo' }, { lat: 1, lon: 2, s: 1, d: 15 }); assert.equal(go(14.5), 'Speed trap. Your best was 31 mph'); assert.equal(go(16), "Speed trap. Past Bo's 34 mph"); assert.equal(go(17), 'Speed trap. Your best was 36 mph');
});
test('friends hear of it once, in the same room, and of a flag just as before', async () => {
  const all = [], clock = { t: 0 }, heard = [[], []];
  const make = () => { const t = { fns: [], pf: [], async join(room, me) { t.me = me; t.room = room; all.push(t); for (const o of all) o.pf.forEach((f) => f(all.filter((q) => q !== o).map((q) => q.me))); }, listen() {}, send(m) { for (const o of all) if (o !== t && o.room === t.room) o.fns.forEach((f) => f({ ...m, from: t.me.id }, t.me.id)); }, update() {}, onMessage(f) { t.fns.push(f); }, onPeers(f) { t.pf.push(f); }, leave() {} }; return t; };
  const [a, b] = ['a', 'b'].map((id, i) => new Crew(make, { id, name: id, frame: 'orange', jersey: 'red' }, { clock: () => clock.t, onChange: (k, d) => { if (k === 'far' || k === 'trap') heard[i].push([k, d.d]); } })), here = { lat: 50.1, lon: -122.95, y: 700, yaw: 0, speed: 5, pitch: 0, lean: 0, crashed: false, air: false, crouch: 0 }, c = { lat: 50.1, lon: -122.95, s: 1, d: 16.2 };
  await a.place(50.1, -122.95); await b.place(50.1, -122.95); a.tick(here); b.tick(here); assert.equal(a.far('trap|1', c, 'trap'), true); assert.equal(a.far('j', { ...c, d: 7.5 }), true, 'a flag right after it is not held back'); assert.deepEqual(heard[1], [['trap', 16.2], ['far', 7.5]]);
  clock.t += 5000; assert.equal(a.far('trap|1', c, 'trap'), false, 'they know'); assert.equal(heard[0].length, 0);
});
test('the sign: its foot in the ground, its head over a rider, everything of it behind the figures', () => {
  const g = signShape(-0.3); g.computeBoundingBox(); const { min, max } = g.boundingBox; assert.ok(min.y < -0.6 && max.y > 2.3 && max.y < 3); assert.ok(max.x - min.x <= TRAP.W + 1e-6); assert.ok(max.z < 0.2);
});
test('only one place is worked out a turn, two traps never side by side, far ones are never looked at', () => {
  const T = new Traps({ add() {}, remove() {} }, { has: () => false, ground: hill, clear: () => true }), far = line([[9000, 0], [9000, 600]]), twin = line(Array.from({ length: 61 }, (_, i) => [8, i * 10])); T.set([straight, twin, far, { ...straight, name: '' }, { ...straight, kind: 'run' }]);
  assert.equal(T.list.length, 3); T.update(0, 300); assert.deepEqual(T.list.map((t) => t.p === undefined), [false, true, true]); T.update(0, 300); T.update(0, 300); assert.ok(T.list[0].p); assert.equal(T.list[1].p, null); assert.equal(T.list[2].p, undefined);
});
