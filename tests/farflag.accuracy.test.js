// Distance flags (src/farflag.js): how far a flight off a jump was, whose flag stands where, what the others hear, and where it is drawn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FAR, FarBook, Flags, measure, flagAt, cleanFar, telling } from '../src/farflag.js';
import { FeatureIndex, featureHeight } from '../src/trails.js';
import { TestTerrain } from '../src/terrain.js';
import { newBike, step, placeBike } from '../src/bike.js';
import { makeFrame } from '../src/geo.js';
import { Crew } from '../src/crew.js';
import { Scene } from '../vendor/three.module.min.js';

const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`);
const table = (o = {}) => ({ kind: 'table', h: 1.6, ramp: 4, len: 12, halfW: 1.4, x: 0, z: -40, dx: 0, dz: -1, trail: 't', ...o });
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m }; };

test('measured from the lip to where the wheels came down, along the jump, either way over it', () => {
  const f = table(), I = new FeatureIndex([f]), p = (a, b = 0) => ({ x: b, z: -40 - a });   // (a: along it, the lips at -2 and 2)
  let m = measure(I, p(-2), p(5.5)); assert.equal(m.f, f); assert.equal(m.s, 1); near(m.d, 7.5, 1e-9); m = measure(I, p(1.7), p(-6)); assert.equal(m.s, -1); near(m.d, 8, 1e-9, 'from the lip, not from where the wheels left');
  for (const [a, b] of [[p(-2), p(0.5)], [p(-4), p(6)], [p(0), p(6)], [p(-2, 2.5), p(6)], [p(-2), p(6, 3)], [p(-2), p(39)]]) assert.equal(measure(I, a, b), null);
  assert.equal(measure(new FeatureIndex([{ ...f, kind: 'roller' }]), p(-2), p(5)), null);
});

test('off a real jump, on the bike: faster is further, and the flag stands beside the wheels', () => {
  const f = table(), I = new FeatureIndex([f]), NONE = { pedal: 0, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: false, sprint: false }; let was = 0;
  for (const v of [9, 10.5, 12]) {
    const w = new TestTerrain((x, z) => z * 0.08); w.features = I; w.surface = () => ({ grip: 1, roll: 0.012, onTrail: false, dir: null, dist: 99 }); const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, -33, 0); b.v = { x: 0, y: 0, z: -v }; let from = null, m = null, at = null;
    for (let t = 0; t < 4 && !m; t += 1 / 120) for (const e of step(w, b, { ...NONE, pedal: 1 }, 1 / 120)) { if (e.type === 'launch') from = { ...b.p }; if (e.type === 'land' && from) { m ||= measure(I, from, b.p); at ||= { ...b.p }; } }
    assert.ok(m, `${v} m/s`); assert.ok(m.d > was + 0.4, `${m.d} m at ${v} m/s, ${was} before`); was = m.d; for (const mine of [true, false]) { const q = flagAt(f, m.s, m.d, mine); near(q.z, at.z, 0.02); near(Math.abs(q.x), f.halfW + FAR.OUT, 1e-9); assert.equal(q.x < 0, mine, 'yours to the left'); }
  }
  // the other way over it the sides swap too
  assert.ok(flagAt(f, -1, 5, true).x > 0);
});

test('the book: yours only ever moves further, a friend\'s takes the lead and loses it, and yours is there next time', () => {
  const S = mem(), B = new FarBook(S), at = [50.1, -122.95, 1]; let r = B.land(...at, 6); assert.deepEqual([r.first, r.best, r.by, r.past], [true, true, 0, null]);
  r = B.land(...at, 5.5); assert.deepEqual([r.first, r.best, r.row.me], [false, false, 6]); r = B.land(...at, 7.2); near(r.by, 1.2, 1e-9); assert.equal(r.row.me, 7.2);
  const ana = { id: 'a', name: 'Ana', jersey: 'red' }, ben = { id: 'b', name: 'Ben', jersey: 'blue' }; r = B.hear(ana, { lat: 50.1 + 1e-5, lon: -122.95, s: 1, d: 7 }); assert.deepEqual([r.lead, r.past], [false, 0]); assert.equal(B.rows.length, 1, 'the same jump, a metre off');
  r = B.hear(ben, { lat: 50.1, lon: -122.95, s: 1, d: 8 }); assert.deepEqual([r.lead, r.past], [true, 7.2]); r = B.hear(ana, { lat: 50.1, lon: -122.95, s: 1, d: 8.4 }); assert.deepEqual([r.lead, r.past, r.row.top.name], [true, 0, 'Ana'], 'it was not yours any more');
  r = B.land(...at, 8.2); assert.equal(r.past, null, 'further than you ever did, not than Ana'); r = B.land(...at, 9); assert.equal(r.past.name, 'Ana'); assert.equal(B.land(...at, 9.5).past, null, 'told once');
  assert.equal(B.land(50.1, -122.95, -1, 4).first, true, 'the other way over it is another'); assert.equal(B.land(50.1001, -122.95, 1, 4).first, true, '11 m on is another');
  const C = new FarBook(S); assert.deepEqual(C.rows.map((q) => [q.s, q.me, q.top]), [[1, 9.5, null], [-1, 4, null], [1, 4, null]]); assert.deepEqual(new FarBook({ getItem: () => '{broken' }).rows, []); assert.deepEqual(new FarBook({ getItem: () => '[[1,2,3,4],["x",2,1,50]]' }).rows, []); assert.doesNotThrow(() => new FarBook({ getItem: () => null, setItem() { throw new Error('full'); } }).land(...at, 5));
  for (let i = 0; i < FAR.KEEP + 30; i++) B.land(10 + i * 0.01, 5, 1, 5); assert.equal(new FarBook(S).rows.length, FAR.KEEP);
});

test('only what a rider can have done comes off the wire', () => {
  assert.deepEqual(cleanFar({ lat: 50, lon: 8, s: -1, d: 74, name: '<b>' }), { lat: 50, lon: 8, s: -1, d: 7.4 });
  for (const m of [null, {}, { lat: 50, lon: 8, s: 0, d: 74 }, { lat: 50, lon: 8, s: 1, d: 7.4 }, { lat: 50, lon: 8, s: 1, d: 999 }, { lat: 50, lon: 8, s: 1, d: 5 }, { lat: 91, lon: 8, s: 1, d: 74 }, { lat: 'x', lon: 8, s: 1, d: 74 }]) assert.equal(cleanFar(m), null, JSON.stringify(m));
});

// two riders in one room, as in tests/spot.accuracy.test.js
function pair() {
  const all = [], clock = { t: 0 }, heard = [[], []];
  const make = () => { const t = { fns: [], pf: [], async join(room, me) { t.me = me; t.room = room; all.push(t); for (const o of all) o.pf.forEach((f) => f(all.filter((q) => q !== o).map((q) => q.me))); }, listen() {}, send(m) { for (const o of all) if (o !== t && o.room === t.room) o.fns.forEach((f) => f({ ...m, from: t.me.id }, t.me.id)); }, update() {}, onMessage(f) { t.fns.push(f); }, onPeers(f) { t.pf.push(f); }, leave() {} }; return t; };
  const C = ['a', 'b'].map((id, i) => new Crew(make, { id, name: id === 'a' ? 'Ana' : 'Ben', frame: 'orange', jersey: 'red' }, { clock: () => clock.t, onChange: (k, d) => { if (k === 'far') heard[i].push(d); } })); return { C, heard, clock };
}
test('a friend hears of yours once, again when it is further; nobody there, nothing sent', async () => {
  const { C: [a, b], heard, clock } = pair(), here = { lat: 50.1, lon: -122.95, y: 700, yaw: 0, speed: 5, pitch: 0, lean: 0, crashed: false, air: false, crouch: 0 }, c = { lat: 50.1, lon: -122.95, s: 1, d: 7.4 }; await a.place(50.1, -122.95); a.tick(here); assert.equal(a.far('j', c), false, 'alone');
  await b.place(50.1, -122.95); a.tick(here); b.tick(here); assert.equal(a.far('j', c), true); assert.deepEqual(heard[1], [{ id: 'a', name: 'Ana', jersey: 'red', ...c }]); clock.t += 5000; assert.equal(a.far('j', c), false, 'they know'); assert.equal(a.far('j', { ...c, d: 8 }), true); assert.equal(heard[1][1].d, 8);
  assert.equal(a.far('k', c), false, 'at once again'); clock.t += 5000; assert.equal(a.far('k', c), true); assert.equal(heard[1].length, 3); assert.equal(heard[0].length, 0);
});

test('drawn: a pole and a pennant by the landing, in the colour of whose it is, both flags of one jump, only those near', () => {
  const frame = makeFrame(50.1, -122.95), f = table({ x: 200, z: 300, dx: 0.6, dz: 0.8 }), g = frame.toGeo(200, 300), I = new FeatureIndex([f]), base = (x, z) => 100 + x * 0.1, B = new FarBook(), scene = new Scene(), F = new Flags({ scene, book: B, colour: (j) => ({ red: '#ff0000', blue: '#0000ff' }[j]), mine: () => 'blue' });
  const world = { features: I, height: (x, z) => base(x, z) + featureHeight(f, x, z) }, eye = { x: 195, z: 290 }, dir = { x: 0.45, y: 0, z: 0.89 };
  assert.equal(F.update(0.02, world, frame, eye, dir), null); assert.equal(F.cloths.visible, false, 'none to draw, nothing drawn'); B.land(g.lat, g.lon, 1, 6); const q = F.update(0.02, world, frame, eye, dir); assert.equal(q.mine, true); assert.equal(F.cloths.count, 1);
  B.hear({ id: 'a', name: 'Ana', jersey: 'red' }, { lat: g.lat, lon: g.lon, s: 1, d: 7.4 }); const t = F.update(0.02, world, frame, eye, dir); assert.equal(t.name, 'Ana', 'the further one is named'); assert.equal(F.cloths.count, 2);
  for (const [i, d, mine] of [[0, 6, true], [1, 7.4, false]]) { const w = flagAt(f, 1, d, mine), k = [0, 1].find((n) => Math.hypot(F.poles.instanceMatrix.array[n * 16 + 12] - w.x, F.poles.instanceMatrix.array[n * 16 + 14] - w.z) < 0.02); assert.ok(k != null, `flag ${i}`); near(F.poles.instanceMatrix.array[k * 16 + 13], world.height(w.x, w.z), 1e-3, 'on the ground'); F.cloths.getColorAt(k, F.C); assert.equal(F.C.getHexString(), mine ? '0000ff' : 'ff0000'); }
  assert.equal(F.update(1, world, frame, { x: 195, z: 290 + FAR.SEE + 40 }, dir), null); assert.equal(F.cloths.count, 0, 'far off'); F.update(1, null, null, eye, dir); assert.equal(F.poles.visible, false);
  assert.equal(telling([{ x: 0, z: 10, d: 5 }], { x: 0, z: 0 }, { x: 0, z: -1 }), null, 'behind you'); const tri = (F.poles.geometry.index.count + F.cloths.geometry.index.count) / 3; assert.ok(tri <= 40, `${tri} triangles`);
});

test('your flags on two devices: of each jump the further one', () => {
  const book = (...rows) => { const b = new FarBook(); for (const r of rows) b.land(...r); return b; }, A = [50.1, -122.95, 1], B = [50.2, -122.95, 1], C = [50.1, -122.95, -1];
  const a = book([...A, 7.4], [...B, 5]), b = book([...A, 9.1], [...C, 4]); assert.equal(a.take(JSON.parse(JSON.stringify(b.out()))), 2); assert.equal(a.row(...A).me, 9.1); assert.equal(a.row(...B).me, 5); assert.equal(a.row(...C).me, 4); assert.equal(b.take(a.out()), 1); assert.equal(b.row(...B).me, 5); assert.equal(a.take(b.out()), 0);
  for (const bad of [null, 'x', [null, 7, [1, 2], ['a', 'b', 1, 90], [50, 7, 1, 9999]]]) assert.equal(a.take(bad), 0);
});
