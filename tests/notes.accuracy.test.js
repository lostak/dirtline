// Trail notes: they stand where they were left, beside the trail; friends' stay when the friends are gone; and nobody can fill a mountain or
// put words of their own on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOTE, Notes, cleanNote, cleanNotes, cleanThanks, noteKey, notePlace, packNote } from '../src/notes.js';
import { Crew } from '../src/crew.js';
import { makeFrame } from '../src/geo.js';

const DAY = 86400000, T0 = 20000 * DAY + 5000, C = { lat: 50.1, lon: -122.95 }, fr = makeFrame(C.lat, C.lon), at = (x, z, y = 0) => ({ ...fr.toGeo(x, z), y }), wire = (o) => JSON.parse(JSON.stringify(o));
const box = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m }; };

test('the sign stands beside the trail, ahead of you, and not where there is no room', () => {
  // a trail 2 m wide, straight ahead and round a bend
  const edge = (x) => (Math.abs(x) > 8 ? null : Math.abs(x) - 1), p = notePlace({ x: 0.3, z: 0, yaw: 0 }, edge, () => true); assert.ok(p.z === -NOTE.AHEAD[0] && Math.abs(p.x) - 1 >= NOTE.SIDE[0] && Math.abs(p.x) < 2.6, JSON.stringify(p)); assert.equal(p.y, 0);
  const l = notePlace({ x: 0.3, z: 0, yaw: 0 }, edge, (x) => x < 0); assert.ok(l.x < -1.8, 'else on the other side'); assert.equal(notePlace({ x: 0, z: 0, yaw: 0 }, edge, () => false), null);
  const q = notePlace({ x: 5, z: 5, yaw: 1.1 }, () => null, () => true), dx = q.x - 5, dz = q.z - 5; assert.ok(dx * -Math.sin(1.1) + dz * -Math.cos(1.1) > 5.9, 'ahead, whichever way you look'); assert.ok(dx * Math.cos(1.1) - dz * Math.sin(1.1) > 0.5, 'on your right');
});
test('left, kept and read again; one too near takes the other\'s place; never more than a dozen', () => {
  const store = box(), N = new Notes({ store, now: () => T0 }); N.leave(0, at(10, 20, 1.234)); N.leave(9, at(100, 20)); N.leave(3, at(14, 20, 1)); const M = new Notes({ store, now: () => T0 }), l = M.round(10, 20, (q) => fr.toLocal(q.lat, q.lon));
  assert.equal(l.length, 2); assert.deepEqual([l[0].k, l[0].own, l[0].y], [3, true, 1]); assert.ok(Math.hypot(l[0].x - 14, l[0].z - 20) < 0.12); assert.equal(l[1].k, 9);
  for (let i = 0; i < 30; i++) M.leave(1, at(i * 20, 300)); assert.equal(M.tell(C).length, NOTE.EACH); M.leave(2, { lat: 46, lon: 7, y: 0 }); assert.equal(M.tell(C).length, NOTE.EACH, 'another mountain has its own'); assert.equal(M.tell({ lat: 46, lon: 7 }).length, 1);
  const own = M.round(29 * 20, 300, (q) => fr.toLocal(q.lat, q.lon))[0]; assert.ok(M.take(own.q)); assert.equal(M.tell(C).length, NOTE.EACH - 1); assert.ok(!M.take(own.q));
});
test('a friend\'s are the same for you, stay when they are gone, and go when they take them down', () => {
  const store = box(), a = new Notes({ now: () => T0 }), b = new Notes({ store, now: () => T0 }); a.leave(6, at(-40, 15, -2.5)); a.leave(5, at(60, 80)); const go = () => b.hear('ann', 'Ann', cleanNotes(wire(a.tell(C)), 20000), C);
  assert.deepEqual(go().map((q) => q.k), [6, 5]); assert.equal(go().length, 0, 'no news the second time'); const later = new Notes({ store, now: () => T0 + 5 * DAY }), n = later.round(-40, 15, (q) => fr.toLocal(q.lat, q.lon))[0];
  assert.deepEqual([n.name, n.k, n.own], ['Ann', 6, false]); assert.ok(Math.hypot(n.x + 40, n.z - 15) < 0.15 && Math.abs(n.y + 2.5) < 0.006); assert.equal(new Notes({ store, now: () => T0 + (NOTE.DAYS + 2) * DAY }).all(C).length, 0, 'gone with the season');
  a.take(a.mine().l[0]); assert.equal(go().length, 0); assert.equal(b.all(C).length, 1); assert.equal(b.hear('ann', 'Ann', [], C).length, 0); assert.equal(b.all(C).length, 0); assert.equal(b.hear('me', 'x', cleanNotes(a.tell(C), 20000), C).length, 0, 'nobody speaks for you');
});
test('thanks find their way, are counted once a friend, and are kept', () => {
  const sa = box(), a = new Notes({ store: sa, now: () => T0 }), b = new Notes({ store: box(), now: () => T0 }); a.leave(9, at(5, 5)); a.leave(0, at(50, 5)); b.hear('ann', 'Ann', cleanNotes(wire(a.tell(C)), 20000), C); const n = b.round(5, 5, (q) => fr.toLocal(q.lat, q.lon))[0];
  assert.ok(b.like(n.id, n.q)); assert.ok(!b.like(n.id, n.q)); assert.equal(n.key, noteKey('ann', n.q)); const t = cleanThanks(wire(b.thanksFor('ann'))); assert.equal(t.length, 1); assert.deepEqual(b.thanksFor('kim'), []);
  assert.equal(a.thanked('ben', t), 1); assert.equal(a.thanked('ben', t), 0); assert.equal(a.thanked('kim', t), 1); assert.equal(a.thanked('kim', ['1.00000|2.00000']), 0, 'for one that is not there'); const own = new Notes({ store: sa, now: () => T0 }); assert.deepEqual(own.mine().l.map((q) => own.count(q)), [2, 0]);
});
test('nonsense off the wire is dropped, and no mountain fills up', () => {
  for (const x of [null, {}, [], [91, 0, 0, 0, 20000], [1, 2, 99, 0, 20000], [1, 2, 0.5, 0, 20000], [1, 2, 'Hi', 0, 20000], [1, 2, 0, NaN, 20000], [1, 2, 0, 0, 20009], [1, 2, 0, 0, 1000]]) assert.equal(cleanNote(x, 20000), null, JSON.stringify(x));
  assert.deepEqual(cleanNote(packNote({ lat: 1.23456789, lon: 2, k: 4, y: 7, d: 20000 }), 20000), { lat: 1.234568, lon: 2, k: 4, y: 0.72, d: 20000 }); assert.equal(cleanNotes(new Array(99).fill([1, 2, 0, 0, 20000]), 20000).length, NOTE.EACH);
  const N = new Notes({ now: () => T0 }); N.leave(0, at(0, 0)); for (let i = 0; i < 40; i++) N.hear(`r${i}`, 'x'.repeat(99), cleanNotes(Array.from({ length: 12 }, (_, k) => packNote({ ...at(k * 9, i * 5), k: 1, d: 20000 })), 20000), C); assert.ok(N.who.size <= NOTE.FRIENDS + 1 && N.who.has('me') && N.who.has('r39')); assert.ok(N.all(C).length <= NOTE.ALL); assert.ok(N.round(0, 0, (q) => fr.toLocal(q.lat, q.lon)).length <= NOTE.N); assert.equal(N.who.get('r39').name.length, 24);
  assert.deepEqual(new Notes({ store: { getItem: () => '{"w":[{"id":5},null],"y":3,"t":[1]}' } }).all(C), []);
});
test('only a private crew tells and hears of them, and not from one who floods it', () => {
  const got = [], sent = [], now = 1e6, make = (id, crew) => { const c = new Crew(() => ({ send() {}, close() {}, on() {} }), { id, name: id, frame: 'orange', jersey: 'red' }, { clock: () => now, onChange: (k, d) => { if (k === 'note') got.push(d); } }); c.crew = crew; c.send = (m, to) => sent.push([wire(m), to]); c.peers.set('ann', { id: 'ann', name: 'Ann', interp: { latest: null }, main: true }); return c; };
  const l = [packNote({ ...at(1, 2), k: 3, d: Math.floor(Date.now() / DAY) })], a = make('ben', 'ABCDEF'), p = make('pub', null); assert.ok(a.tellNotes(l, 'ann', ['x|y'])); assert.ok(!('n' in sent[0][0]) && sent[0][1] === 'ann'); assert.equal(p.tellNotes(l), false); assert.equal(a.tellNotes([], 'ann'), false, 'nothing to tell'); assert.ok(a.tellNotes([]), 'the last one is taken down: all hear');
  const m = sent[0][0]; p.receive({ ...m, n: 1 }, 'ann'); assert.equal(got.length, 0); a.receive({ ...m, n: 1 }, 'ann'); assert.deepEqual([got[0].id, got[0].list.length, got[0].list[0].k, got[0].thanks], ['ann', 1, 3, ['x|y']]); for (let i = 0; i < 30; i++) a.receive({ ...m, n: 2 + i }, 'ann'); assert.equal(got.length, 5);
});
