// A trick jam (src/jam.js): what counts, who wins, what every rider reads, and how a crew keeps it in step (src/crew.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { JAM, Jam, cleanJam, jamWords, jamNews, canJoinJam } from '../src/jam.js';
import { trickPoints } from '../src/tricks.js';
import { Crew } from '../src/crew.js';
import { Progress } from '../src/progress.js';

const land = (o) => ({ spins: 0, flips: 0, flipDir: 0, whip: false, scrub: false, airtime: 1.2, quality: 'clean', ...o });
const flip = land({ flips: 1, flipDir: -1 }), whip = land({ whip: true }), bar = land({ bars: 1 }), double = land({ flips: 2, flipDir: -1, bars: 1 });
const P = Object.fromEntries(Object.entries({ flip, whip, bar, double }).map(([k, ev]) => [k, trickPoints(ev)]));
const name = (id) => ({ a: 'Ann', b: 'Bo', c: 'Cy' }[id]);

test('your best three tricks count, and nothing else', () => {
  const g = new Jam('j', 'a', 0); assert.equal(g.land('a', flip, 1), false, 'not before it starts'); assert.ok(g.tick(JAM.LOBBY)); const t = JAM.LOBBY;
  for (const [ev, sum] of [[whip, P.whip], [whip, 2 * P.whip], [bar, 2 * P.whip + P.bar], [flip, P.whip + P.bar + P.flip], [bar, 2 * P.bar + P.flip], [double, P.double + P.flip + P.bar]]) { assert.ok(g.land('a', ev, t)); assert.equal(g.score('a'), sum); }
  for (let i = 0; i < 50; i++) assert.equal(g.land('a', whip, t), false, 'a small one over and over gets you nowhere'); assert.equal(g.score('a'), P.double + P.flip + P.bar); assert.equal(g.land('zz', flip, t), false);
  // a line of tricks is worth what it is worth outside a jam too
  const h = new Jam('j', 'a', 0); h.tick(JAM.LOBBY); h.land('a', { ...flip, link: 2 }, t); assert.equal(h.score('a'), trickPoints({ ...flip, link: 2 })); assert.ok(h.score('a') > P.flip);
});

test('a trick in the air when time runs out counts, one later does not; most points win, level the first there', () => {
  const g = new Jam('j', 'a', 0); g.join('b', 1); g.tick(JAM.LOBBY); const end = JAM.LOBBY + JAM.TIME;
  g.land('b', whip, end - 5000); assert.equal(g.tick(end), false, 'someone may still be in the air'); assert.ok(g.land('a', whip, end + JAM.AIR)); assert.equal(g.land('a', flip, end + JAM.AIR + 1), false);
  assert.deepEqual(g.rows(), [['b', P.whip, 1], ['a', P.whip, 1]]); assert.ok(g.tick(end + JAM.AIR)); assert.equal(g.ph, 'over'); assert.equal(g.win, 'b'); assert.equal(g.land('a', flip, end + JAM.AIR), false); assert.equal(g.tick(end + 1e6), false);
  // nobody lands anything, or nobody else is there: nobody wins
  const none = new Jam('j', 'a', 0); none.join('b', 0); none.tick(JAM.LOBBY); none.tick(end + JAM.AIR); assert.equal(none.win, null);
  const solo = new Jam('j', 'a', 0, true); assert.equal(solo.ends, JAM.ALONE); solo.tick(JAM.ALONE); solo.land('a', flip, JAM.ALONE); solo.tick(JAM.ALONE + JAM.TIME + JAM.AIR); assert.equal(solo.ph, 'over'); assert.equal(solo.win, null); assert.equal(solo.score('a'), P.flip);
});

test('you can come in late, but not at the end, nor when it is full', () => {
  const g = new Jam('j', 'a', 0); g.tick(JAM.LOBBY); const last = JAM.LOBBY + JAM.TIME - JAM.LATE; assert.ok(g.join('b', last)); assert.equal(g.join('b', last), false); assert.equal(g.join('c', last + 1), false);
  assert.equal(canJoinJam({ ph: 'jam' }, JAM.LATE), true); assert.equal(canJoinJam({ ph: 'jam' }, JAM.LATE - 1), false); assert.equal(canJoinJam({ ph: 'over' }, 9e9), false);
  const f = new Jam('j', 'r0', 0); for (let i = 1; i < 12; i++) f.join('r' + i, 1); assert.equal(f.p.size, JAM.MAX);
});

test('what is not a jam is thrown away', () => {
  const g = new Jam('j', 'a', 0); g.join('b', 1); g.tick(JAM.LOBBY); g.land('b', flip, JAM.LOBBY + 10); const s = JSON.parse(JSON.stringify(g.tell(JAM.LOBBY + 1000)));
  assert.deepEqual(cleanJam(s), { id: 'j', n: g.n, k: 'jam', ph: 'jam', left: JAM.TIME - 1000, win: null, p: [['b', P.flip, 1], ['a', 0, 0]] });
  for (const bad of [null, 'x', {}, { ...s, k: 'x' }, { ...s, ph: 'match' }, { ...s, left: -1 }, { ...s, left: 1e9 }, { ...s, n: 1.5 }, { ...s, p: [] }, { ...s, p: [['a', -1, 0]] }, { ...s, p: [['a', 1e9, 1]] }, { ...s, p: [['a', 5, 4]] }, { ...s, p: [['a', 5, 1], ['a', 4, 1]] }, { ...s, p: [['a', 1, 1], ['b', 5, 1]] }]) assert.equal(cleanJam(bad), null, JSON.stringify(bad));
  assert.equal(JSON.stringify(cleanJam({ ...s, extra: '<b>', win: '<b>' })).includes('<b>'), false);
});

test('words and news for each rider', () => {
  const g = new Jam('j', 'a', 0), at = (now) => cleanJam(g.tell(now)); let was = at(0); const L = JAM.LOBBY;
  assert.equal(jamWords(was, 'a', name), 'Trick jam: get ready'); assert.equal(jamWords(was, 'b', name), 'Ann calls a trick jam'); g.join('b', 0); assert.equal(jamWords(at(0), 'b', name), 'Trick jam: 2 riders are in');
  was = at(0); g.tick(L); let s = at(L); assert.equal(jamNews(was, s, 'a'), 'go'); assert.equal(jamWords(s, 'a', name), 'Go! Your best 3 tricks count'); assert.equal(jamNews(was, s, 'c'), null);
  was = s; g.land('b', flip, L + 1); s = at(L + 1); assert.equal(jamNews(was, s, 'b'), 'lead'); assert.equal(jamNews(was, s, 'a'), null); assert.equal(jamWords(s, 'b', name), 'You lead!');
  was = s; g.land('a', bar, L + 2); s = at(L + 2); assert.equal(jamNews(was, s, 'a'), 'better'); assert.equal(jamWords(s, 'a', name), `${P.flip - P.bar} behind Bo`); assert.equal(jamWords(s, 'a', name, 0), 'Time! In the air still counts');
  was = s; g.land('a', double, L + 3); s = at(L + 3); assert.equal(jamNews(was, s, 'a'), 'lead'); assert.equal(jamWords(s, 'c', name), 'Ann leads the trick jam');
  was = s; g.tick(L + JAM.TIME + JAM.AIR); s = at(L + JAM.TIME + JAM.AIR); assert.equal(jamNews(was, s, 'a'), 'win'); assert.equal(jamNews(was, s, 'b'), 'end'); assert.equal(jamNews(s, s, 'a'), null); const sum = (P.double + P.bar).toLocaleString('en-US');
  assert.equal(jamWords(s, 'a', name), `You win with ${sum} points!`); assert.equal(jamWords(s, 'b', name), `Ann wins with ${sum} points`);
  // on your own: against your best
  const one = { ph: 'jam', left: 5, p: [['a', 900, 2]] }; assert.equal(jamWords(one, 'a', name, 5, 2000), '1,100 to beat your best'); assert.equal(jamWords(one, 'a', name, 5, 800), 'Ahead of your best!'); assert.equal(jamWords(one, 'a', name, 5, 0), 'Your best 3 tricks count');
  one.ph = 'over'; assert.equal(jamWords(one, 'a', name, 0, 0), 'Jam over: 900 points'); assert.equal(jamWords(one, 'a', name, 0, 800), 'New best: 900 points'); assert.equal(jamWords(one, 'a', name, 0, 2000), '900 points. Your best: 2,000');
});

function hub() {
  const rooms = new Map(), emit = (r) => { for (const t of rooms.get(r) || []) t.peerFns.forEach((f) => f([...rooms.get(r)].filter((o) => o !== t).map((o) => o.me))); }, net = { drop: () => false };
  net.make = () => ({ fns: [], peerFns: [],
    async join(room, me) { this.room = room; this.me = me; if (!rooms.has(room)) rooms.set(room, new Set()); rooms.get(room).add(this); emit(room); },
    listen() {}, update(me) { this.me = me; emit(this.room); }, onMessage(f) { this.fns.push(f); }, onPeers(f) { this.peerFns.push(f); },
    send(m) { if (net.drop(m)) return; for (const o of rooms.get(this.room) || []) if (o !== this && (!m.to || m.to === o.me.id)) o.fns.forEach((f) => f({ ...JSON.parse(JSON.stringify(m)), from: this.me.id }, this.me.id)); },
    leave() { const r = rooms.get(this.room); if (r) { r.delete(this); emit(this.room); } } }); return net;
}
test('three riders in a crew: one joins late, messages get lost, every screen ends the same', async () => {
  const net = hub(), clock = { t: 1000 }, all = ['a', 'b', 'c'].map((id) => new Crew(net.make, { id, name: id }, { mesh: false, clock: () => clock.t })), [A, B, C] = all; for (const r of all) await r.setCrew('ABCDEF', 50.1, -122.9);
  const pass = (ms) => { for (let k = 0; k < ms; k += 250) { clock.t += 250; for (const r of all) r.tickBike(); } }, same = () => { for (const r of all) assert.deepEqual(r.bike.s.p, A.bike.s.p); };
  A.callBike('jam'); assert.equal(A.bike.s.left, JAM.LOBBY); assert.equal(B.gameKind(), 'jam'); assert.equal(B.callBike(), null, 'one game at a time'); B.joinBike(); assert.ok(B.inBike()); pass(JAM.LOBBY); assert.equal(B.bike.s.ph, 'jam');
  B.trick(flip); same(); assert.deepEqual(C.bike.s.p[0], ['b', P.flip, 1]); C.trick(double); assert.equal(C.bike.s.p.length, 2, 'not in it');
  assert.ok(C.canJoin()); C.joinBike(); clock.t += 1000; C.trick(double); same(); assert.deepEqual(A.bike.s.p[0], ['c', P.double, 1]);
  net.drop = (m) => m.type === 'jam'; clock.t += 2000; A.trick(flip); net.drop = () => false; pass(3000); same(); assert.equal(B.bike.s.p.find((r) => r[0] === 'a')[1], P.flip);
  B.send({ type: 'jam', s: { ...B.bike.s, n: 9999, p: [['b', 99999, 3]] } }); assert.equal(C.bike.s.p[0][0], 'c', 'only the caller keeps the score');
  pass(JAM.TIME + JAM.AIR - 5000); for (const r of all) { assert.equal(r.bike.s.ph, 'over'); assert.equal(r.bike.s.win, 'c'); } pass(JAM.SHOW + 500); for (const r of all) assert.equal(r.bike, null);
  assert.ok(B.callBike(), 'and B-I-K-E after it'); assert.equal(A.gameKind(), 'bike');
});
test('on your own it starts at once, counts without anyone listening, and goes into your numbers', async () => {
  const net = hub(), clock = { t: 0 }, A = new Crew(net.make, { id: 'a', name: 'A' }, { mesh: false, clock: () => clock.t }); await A.setCrew('ABCDEF', 50.1, -122.9);
  A.callBike('jam'); assert.equal(A.bike.s.left, JAM.ALONE); clock.t += JAM.ALONE; A.tickBike(); assert.ok(A.trick(double)); assert.equal(A.bike.s.p[0][1], P.double); A.quitBike(); assert.equal(A.bike, null); assert.equal(A.trick(double), null);
  const p = new Progress(); assert.deepEqual(p.jam(1600, false).map((a) => a.id), ['jam1']); p.jam(900, true); assert.equal(p.stats.jamBest, 1600); assert.equal(p.stats.jams, 2); assert.equal(p.stats.jamWins, 1);
});
