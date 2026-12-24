// Tricks told to the riders with you (src/tricks.js, src/crew.js) and their tyre tracks (src/fx.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { TRICKS, TrickSession, describeLanding, packTrick, unpackTrick, trickPoints, trickWords, worthTelling } from '../src/tricks.js';
import { Crew } from '../src/crew.js';
import { Tracks } from '../src/fx.js';

const land = (o) => ({ spins: 0, flips: 0, flipDir: 0, whip: false, scrub: false, airtime: 1.2, quality: 'clean', ...o });
function hub() {
  const rooms = new Map(), emit = (r) => { for (const t of rooms.get(r) || []) t.peerFns.forEach((f) => f([...rooms.get(r)].filter((o) => o !== t && !o.listening).map((o) => o.me))); };
  return Object.assign(() => ({ fns: [], peerFns: [],
    async join(room, me, o = {}) { this.room = room; this.me = me; this.listening = !!o.listen; if (!rooms.has(room)) rooms.set(room, new Set()); rooms.get(room).add(this); emit(room); },
    listen(on) { this.listening = on; emit(this.room); }, update(me) { this.me = me; emit(this.room); }, onMessage(f) { this.fns.push(f); }, onPeers(f) { this.peerFns.push(f); },
    send(m) { sent.push(m); for (const o of rooms.get(this.room) || []) if (o !== this) o.fns.forEach((f) => f({ ...m, from: this.me.id }, this.me.id)); },
    leave() { const r = rooms.get(this.room); if (r) { r.delete(this); emit(this.room); } } }), { });
}
const sent = [];

test('tricks: words, and points that add up', () => {
  assert.deepEqual(describeLanding(land({ flips: 2, flipDir: -1, spins: 1, whip: true })), ['2x Backflip', '360', 'Whip']);
  assert.equal(trickWords(land({ airtime: 1.84 })), '1.8 s air');
  assert.equal(trickPoints(land({ flips: 1, flipDir: 1 })), 400 + 120);
  assert.equal(trickPoints(land({ flips: 1, flipDir: 1, quality: 'perfect' })), 780);
  // a backflip with a whip, landed clean: (400 + 150 + 120) x 1.25
  assert.equal(trickPoints(land({ flips: 1, flipDir: -1, whip: true })), 840);
  assert.equal(trickPoints(land({ flips: 1, flipDir: -1, whip: true, quality: 'sketchy' })), 420);
  assert.ok(worthTelling(land({ whip: true, airtime: 0.4 })) && worthTelling(land({ airtime: 1.1 })) && !worthTelling(land({ airtime: 0.8 })) && !worthTelling(land({ airtime: 2, quality: 'sketchy' })));
});

test('tricks: every landing survives the wire as five small numbers; what no rider can do is thrown away', () => {
  for (const flips of [0, 1, 3]) for (const flipDir of flips ? [-1, 1] : [0]) for (const spins of [0, 2]) for (const whip of [false, true]) for (const scrub of [false, true]) for (const quality of TRICKS.QUALITY) {
    const ev = land({ flips, flipDir, spins, whip, scrub, quality, airtime: 1.3 }), k = JSON.parse(JSON.stringify(packTrick(ev))); if (!worthTelling(ev)) { assert.equal(unpackTrick(k), null); continue; }
    const back = unpackTrick(k); assert.equal(trickWords(back), trickWords(ev)); assert.equal(trickPoints(back), trickPoints(ev)); assert.ok(JSON.stringify(k).length < 20);
  }
  for (const bad of [null, 'x', [1, 1, 1, 10], [10, 0, 0, 10, 1], [0, 99, 0, 10, 1], [0, 1, 4, 10, 1], [0, 1, 0, 1e6, 1], [0, 1, 0, 10, 3], [0.5, 1, 0, 10, 1], ['1', 1, 0, 10, 1], [0, 0, 0, 2, 1]]) assert.equal(unpackTrick(bad), null, JSON.stringify(bad));
});

test('trick session: the sender\'s own count wins over ours, the best is kept, and taking the lead is said once', () => {
  const s = new TrickSession(), flip = land({ flips: 1, flipDir: -1 }), whip = land({ whip: true, airtime: 0.5 });
  let r = s.add('a', 'Ann', flip); assert.equal(r.points, 520); assert.equal(r.lead, false, 'alone on the board: no lead to take');
  r = s.add('b', 'Bo', whip); assert.equal(r.lead, false); r = s.add('b', 'Bo', flip); assert.ok(r.lead && r.from.id === 'a' && r.row.total === 200 + 520); assert.equal(s.add('b', 'Bo', flip).lead, false);
  // Ann's 2,000 from before we came; a count that can't be right is not taken
  assert.equal(s.add('a', 'Ann', whip, 2000).row.total, 2000); assert.equal(s.add('a', 'Ann', whip, 100).row.total, 2200); assert.equal(s.add('a', 'Ann', whip, Infinity).row.total, 2400); assert.equal(s.add('a', 'Ann', whip, 1e12).row.total, 2600);
  assert.deepEqual(s.standings().map((x) => [x.name, x.best.words]), [['Ann', 'Backflip'], ['Bo', 'Backflip']]);
});

test('tricks reach the riders with you, not the rest of the mountain; your count goes along so none is lost', async () => {
  const mk = hub(), seen = { b: [], c: [] }, who = (id, name) => ({ id, name, frame: 'orange', jersey: 'blue' }), clock = { t: 1000 };
  const A = new Crew(mk, who('a', 'Ann')), B = new Crew(mk, who('b', 'Bo'), { onChange: (k, d) => k === 'trick' && seen.b.push(d) }), C = new Crew(mk, who('c', 'Cy'), { onChange: (k, d) => k === 'trick' && seen.c.push(d) });
  for (const x of [A, B, C]) { x.mesh = null; x.clock = () => clock.t; }
  const at = (lat) => ({ lat, lon: -122.95, y: 1000, yaw: 0, speed: 5, pitch: 0, lean: 0 }), flip = land({ flips: 1, flipDir: -1 });
  assert.equal(A.trick(flip), null, 'nobody there: nothing to tell');
  // Bo is 100 m away, Cy 4 km, all in one public room
  await A.place(50.05, -122.95); await B.place(50.0509, -122.95); await C.place(50.086, -122.95);
  for (let k = 0; k < 3; k++) { clock.t += 1100; A.tick(at(50.05)); B.tick(at(50.0509)); C.tick(at(50.086)); }
  assert.equal(A.trick(flip).points, 520);
  assert.equal(seen.b.length, 1); assert.deepEqual([seen.b[0].name, seen.b[0].text, seen.b[0].points], ['Ann', 'Backflip', 520]); assert.equal(seen.c.length, 0);
  // two more at once: only the first of them is sent, and the next one makes up for it
  clock.t += 200; A.trick(flip); assert.equal(seen.b.length, 1); clock.t += 2000; A.trick(flip); assert.equal(seen.b.length, 2);
  assert.equal(B.trickBoard().find((r) => r.id === 'a').total, 1560); assert.ok(A.trickBoard()[0].you);
  // junk and floods do nothing
  B.receive({ type: 'trick', k: ['<b>', 1, 0, 10, 1] }, 'a'); clock.t += 5000; for (let k = 0; k < 9; k++) B.receive({ type: 'trick', k: packTrick(flip) }, 'a'); assert.equal(seen.b.length, 3); B.receive({ type: 'trick', k: packTrick(flip) }, 'nobody'); assert.equal(seen.b.length, 3);
  // another crew, another session
  await B.setCrew('ABC234', 50.05, -122.95); assert.equal(B.trickBoard().length, 0);
  for (const x of [A, B, C]) x.leave();
});

test('tyre tracks: each rider draws their own line; none joins two riders', () => {
  const t = new Tracks(new THREE.Scene(), 200, 10), flat = () => 0, P = t.mesh.geometry.attributes.position.array, M = t.mesh.geometry.attributes.mark.array;
  for (let k = 0; k <= 20; k++) { t.lay(0, k * 0.5, flat, 0); t.lay(2, k * 0.5, flat, 0, undefined, 'bo'); }
  const n = [...t.born].filter((b) => b > -1e8).length; assert.equal(n, 40);
  for (let k = 0; k < n; k++) { const x = [0, 1, 2, 3].map((j) => P[(k * 4 + j) * 3]); assert.ok(Math.max(...x) - Math.min(...x) < 0.12, `piece ${k} spans ${x}`); if (k > 1) assert.ok(Math.abs(M[k * 12 + 1] - M[(k - 2) * 12 + 7]) < 1e-5, 'the knobs run on along each line'); }
  t.lift('bo'); t.lay(2, 10.5, flat, 0, undefined, 'bo'); t.lay(0, 10.5, flat, 0); assert.equal([...t.born].filter((b) => b > -1e8).length, 41, 'one lifted, the other goes on');
});
