// A game of B-I-K-E (src/bikegame.js) and how the riders keep it in step (src/crew.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { BIKE, Game, matches, cleanGame, gameWords, gameNews, letters } from '../src/bikegame.js';
import { packTrick } from '../src/tricks.js';
import { Crew } from '../src/crew.js';

const land = (o) => ({ spins: 0, flips: 0, flipDir: 0, whip: false, scrub: false, airtime: 1.2, quality: 'clean', ...o });
const back = land({ flips: 1, flipDir: -1 }), front = land({ flips: 1, flipDir: 1 }), whip = land({ whip: true, airtime: 0.6 }), backWhip = land({ flips: 1, flipDir: -1, whip: true });
const started = (...ids) => { const g = new Game('g1', ids[0], 0); for (const id of ids.slice(1)) g.join(id, 1); g.tick(BIKE.LOBBY); return g; };
const l = (g) => Object.fromEntries([...g.p].map(([id, r]) => [id, r.l]));

test('a trick is matched by the same things in it, or more of them, however it is landed', () => {
  const call = packTrick(back); assert.ok(matches(call, back) && matches(call, backWhip) && matches(call, { ...back, quality: 'sketchy' }) && matches(call, land({ flips: 2, flipDir: -1 })));
  assert.ok(!matches(call, front) && !matches(call, whip) && !matches(call, land({ airtime: 5 })));
  assert.ok(!matches(packTrick(backWhip), back)); assert.ok(matches(packTrick(land({ spins: 1 })), land({ spins: 2 })) && !matches(packTrick(land({ spins: 2 })), land({ spins: 1 })));
  const air = packTrick(land({ airtime: 2 })); assert.ok(matches(air, land({ airtime: 1.8 })) && matches(air, land({ airtime: 1.9, whip: true })) && !matches(air, land({ airtime: 1.7 }))); assert.equal(matches(null, back), false);
});

test('a whole game: set, match, letters for those who miss, turns go round, the last one in wins', () => {
  const g = started('a', 'b', 'c'); let t = BIKE.LOBBY; assert.equal(g.ph, 'set'); assert.equal(g.turn, 'a');
  assert.equal(g.land('b', back, t), false, 'not their turn'); assert.equal(g.land('a', { ...back, quality: 'sketchy' }, t), false, 'a set trick is landed clean'); assert.ok(g.land('a', back, t)); assert.equal(g.ph, 'match');
  assert.equal(g.land('b', front, t), false); assert.ok(g.land('b', backWhip, t)); assert.equal(g.land('b', back, t), false, 'once is enough');
  t += BIKE.MATCH - 1; assert.equal(g.tick(t), false); assert.ok(g.tick(t + 1)); assert.deepEqual(l(g), { a: 0, b: 0, c: 1 }); assert.equal(g.turn, 'b'); t++;
  // everyone matches: straight on to the next, no letters
  g.land('b', whip, t); g.land('a', whip, t); g.land('c', whip, t); assert.equal(g.ph, 'set'); assert.equal(g.turn, 'c'); assert.deepEqual(l(g), { a: 0, b: 0, c: 1 });
  // c sets nothing: the turn goes on, no letter
  t += BIKE.SET; g.tick(t); assert.equal(g.turn, 'a'); assert.equal(l(g).c, 1);
  // from here only a lands anything
  let rounds = 0; while (g.ph !== 'over' && rounds++ < 40) { if (g.ph === 'set' && g.turn === 'a') g.land('a', back, t); t = g.ends; g.tick(t); }
  assert.equal(g.win, 'a'); assert.deepEqual(l(g), { a: 0, b: 4, c: 4 }); assert.equal(g.tick(t + 1e6), false);
});

test('riders who leave, a game nobody plays, a lobby nobody joins', () => {
  let g = started('a', 'b', 'c'); g.quit('a', 20000); assert.equal(g.ph, 'set'); assert.equal(g.turn, 'b', 'the turn goes to the next rider'); g.quit('c', 20000); assert.equal(g.ph, 'over'); assert.equal(g.win, 'b');
  g = started('a', 'b', 'c'); g.land('a', back, 20000); g.land('b', back, 20000); g.quit('c', 20000); assert.equal(g.ph, 'set', 'nobody left to wait for'); assert.equal(g.turn, 'b');
  g = started('a', 'b'); let k = 0; while (g.ph !== 'over' && k++ < 20) g.tick(g.ends); assert.equal(k, BIKE.IDLE * 2); assert.equal(g.win, null); assert.deepEqual(l(g), { a: 0, b: 0 });
  g = started('a'); assert.equal(g.ph, 'over'); assert.equal(g.win, null);
  g = new Game('g', 'r0', 0); for (let i = 1; i < 12; i++) g.join('r' + i, 1); assert.equal(g.p.size, BIKE.MAX); assert.ok(g.tick(2), 'full: it starts'); assert.equal(g.join('x', 3), false);
  // someone who is out is never waited for and never sets
  g = started('a', 'b', 'c'); g.p.get('b').l = 4; g.land('a', back, 20000); g.land('c', back, 20000); assert.equal(g.turn, 'c');
});

test('how it stands goes over the wire whole; what is not a game is thrown away', () => {
  const g = started('a', 'b'); g.land('a', backWhip, 16000); const s = JSON.parse(JSON.stringify(g.tell(20000))); assert.deepEqual(cleanGame(s), { id: 'g1', n: g.n, ph: 'match', left: BIKE.MATCH - 4000, turn: 'a', call: packTrick(backWhip), win: null, p: [['a', 0, 1], ['b', 0, 0]] });
  for (const bad of [null, 'x', {}, { ...s, ph: 'x' }, { ...s, left: -1 }, { ...s, left: 1e9 }, { ...s, n: 0.5 }, { ...s, p: [] }, { ...s, p: [['a', 5, 0]] }, { ...s, p: [['a', 0, 0], ['a', 0, 0]] }, { ...s, turn: 'zz' }, { ...s, call: [0, 0, 0, 0, 0] }, { ...s, call: null }, { ...s, id: 'x'.repeat(99) }, { ...s, p: Array.from({ length: 9 }, (_, i) => ['r' + i, 0, 0]) }]) assert.equal(cleanGame(bad), null, JSON.stringify(bad));
  assert.equal(JSON.stringify(cleanGame({ ...s, call: packTrick(back), extra: '<b>' })).includes('<b>'), false);
});

test('words and news for each rider', () => {
  const name = (id) => ({ a: 'Ann', b: 'Bo', c: 'Cy' }[id]), g = new Game('g', 'a', 0), at = () => cleanGame(g.tell(g.ends - 1000)); let was = at();
  assert.equal(gameWords(was, 'b', name), 'Ann calls a game of B-I-K-E'); g.join('b', 0); g.join('c', 0); assert.equal(gameWords(at(), 'b', name), '3 riders are in');
  const step = (f) => { was = at(); f(); return at(); }; let s = step(() => g.tick(g.ends)); assert.equal(gameWords(s, 'a', name), 'Your turn: land any trick'); assert.equal(gameNews(was, s, 'a'), 'turn'); assert.equal(gameNews(was, s, 'b'), null); assert.equal(gameWords(s, 'b', name), 'Ann sets the next trick');
  s = step(() => g.land('a', backWhip, 1)); assert.equal(gameWords(s, 'b', name), 'Match it: Backflip + Whip'); assert.equal(gameWords(s, 'a', name), 'They have to match your Backflip + Whip'); assert.equal(gameNews(was, s, 'b'), 'call'); assert.equal(gameNews(was, s, 'a'), null);
  s = step(() => g.land('b', backWhip, 1)); assert.equal(gameNews(was, s, 'b'), 'matched'); assert.equal(gameNews(was, s, 'c'), null); assert.match(gameWords(s, 'b', name), /^Matched/);
  s = step(() => g.tick(g.ends)); assert.equal(gameNews(was, s, 'c'), 'letter'); assert.equal(gameNews(was, s, 'b'), 'turn'); assert.equal(letters(2), 'BI');
  s = step(() => { g.quit('c', 1); g.quit('a', 1); }); assert.equal(gameNews(was, s, 'b'), 'win'); assert.equal(gameWords(s, 'b', name), 'You win!'); assert.equal(gameWords(s, 'a', name), 'Bo wins');
});

// ---------- in the crew ----------
function hub() {
  const rooms = new Map(), emit = (r) => { for (const t of rooms.get(r) || []) t.peerFns.forEach((f) => f([...rooms.get(r)].filter((o) => o !== t).map((o) => o.me))); }, net = { drop: () => false };
  net.make = () => ({ fns: [], peerFns: [],
    async join(room, me) { this.room = room; this.me = me; if (!rooms.has(room)) rooms.set(room, new Set()); rooms.get(room).add(this); emit(room); },
    listen() {}, update(me) { this.me = me; emit(this.room); }, onMessage(f) { this.fns.push(f); }, onPeers(f) { this.peerFns.push(f); },
    send(m) { if (net.drop(m)) return; for (const o of rooms.get(this.room) || []) if (o !== this && (!m.to || m.to === o.me.id)) o.fns.forEach((f) => f({ ...JSON.parse(JSON.stringify(m)), from: this.me.id }, this.me.id)); },
    leave() { const r = rooms.get(this.room); if (r) { r.delete(this); emit(this.room); } } }); return net;
}
test('three riders in a crew play it to the end, with messages lost on the way; every screen agrees', async () => {
  const net = hub(), clock = { t: 1000 }, riders = ['a', 'b', 'c'].map((id) => new Crew(net.make, { id, name: id.toUpperCase(), frame: 'orange', jersey: 'blue' }, { mesh: false, clock: () => clock.t })), [A, B, C] = riders;
  for (const r of riders) await r.setCrew('ABCDEF', 50.1, -122.9);
  const pass = (ms) => { for (let k = 0; k < ms; k += 250) { clock.t += 250; for (const r of riders) r.tickBike(); } };
  assert.ok(A.callBike()); assert.equal(A.callBike(), null, 'one at a time'); assert.equal(B.bike.s.ph, 'lobby'); assert.equal(B.inBike(), false); B.joinBike(); C.joinBike(); assert.ok(B.inBike() && C.inBike()); assert.equal(B.callBike(), null);
  pass(BIKE.LOBBY + 250); for (const r of riders) assert.equal(r.bike.s.turn, 'a');
  // the message with the set trick is lost: the next telling makes up for it
  net.drop = (m) => m.type === 'bike'; A.trick(back); net.drop = () => false; assert.equal(B.bike.s.ph, 'set'); pass(BIKE.TELL + 500); assert.equal(B.bike.s.ph, 'match'); assert.deepEqual(B.bike.s.call, packTrick(back));
  clock.t += 2000; B.trick(back); assert.deepEqual(C.bike.s.p, [['a', 0, 1], ['b', 0, 1], ['c', 0, 0]]);
  pass(BIKE.MATCH); for (const r of riders) { assert.deepEqual(r.bike.s.p.map((x) => x[1]), [0, 0, 1]); assert.equal(r.bike.s.turn, 'b'); }
  // nobody but the caller can say how it stands
  C.send({ type: 'bike', s: { ...C.bike.s, n: 999, p: [['a', 4, 0], ['b', 4, 0], ['c', 0, 0]] } }); assert.equal(B.bike.s.p[0][1], 0); assert.equal(A.bike.s.p[0][1], 0);
  C.quitBike(); assert.equal(C.bike, null); pass(BIKE.TELL * 2); assert.equal(C.bike, null, 'a game you left stays closed'); assert.equal(A.bike.s.p.length, 2);
  B.leave(); pass(500); assert.equal(A.bike.s.ph, 'over'); assert.equal(A.bike.s.win, 'a'); pass(BIKE.SHOW + 500); assert.equal(A.bike, null); assert.ok(A.callBike(), 'and another');
});
test('the caller drops out: the others are told, or find out by themselves', async () => {
  const net = hub(), clock = { t: 1000 }, seen = [], A = new Crew(net.make, { id: 'a', name: 'A' }, { mesh: false, clock: () => clock.t }), B = new Crew(net.make, { id: 'b', name: 'B' }, { mesh: false, clock: () => clock.t, onChange: (k, d) => k === 'bike' && seen.push(d) });
  await A.setCrew('ABCDEF', 50.1, -122.9); await B.setCrew('ABCDEF', 50.1, -122.9);
  A.callBike(); B.joinBike(); A.quitBike(); assert.equal(B.bike.s.ph, 'over'); clock.t += BIKE.SHOW + 100; B.tickBike(); assert.equal(B.bike, null); assert.equal(seen.at(-1).lost, false);
  A.callBike(); B.joinBike(); net.drop = () => true; clock.t += BIKE.LOST + 100; B.tickBike(); assert.equal(B.bike, null); assert.equal(seen.at(-1).lost, true);
});
test('one who was busy when the word came: it counts from when it was told, so his start gate drops with the others\'', async () => {
  const net = hub(), clock = { t: 1000 }, busy = { on: false, q: [] }, hour = 3.6e6;   // (b's ride clock runs an hour ahead of a's)
  const A = new Crew(net.make, { id: 'a', name: 'A' }, { mesh: false, clock: () => clock.t }), B = new Crew(net.make, { id: 'b', name: 'B' }, { mesh: false, clock: () => clock.t + hour });
  await A.setCrew('ABCDEF', 50.1, -122.9); await B.setCrew('ABCDEF', 50.1, -122.9);
  const T = [...B.t.fns]; B.t.fns.length = 0; B.t.fns.push((m, from) => (busy.on ? busy.q.push([m, from]) : T.forEach((f) => f(m, from))));
  const me = (v) => ({ lat: 50.1, lon: -122.9 + v * 1e-5, y: 900, yaw: 0, speed: 1 }); for (let i = 0; i < 12; i++) { clock.t += 200; A.tick(me(i)); B.tick(me(i + 5)); }
  const p = B.peers.get('a'); assert.ok(p.interp.ahead != null && Math.abs(p.interp.ahead - hour) < 5, `${p.interp.ahead}`);
  busy.on = true; A.callBike(); const ends = A.bike.ends; clock.t += 758; busy.on = false; for (const [m, from] of busy.q.splice(0)) T.forEach((f) => f(m, from));
  assert.ok(B.bike, 'heard'); assert.ok(Math.abs(B.bike.ends - hour - ends) < 5, `${B.bike.ends - hour - ends} ms late`);
  // from a rider with an older game, who doesn't say when: as it was
  busy.on = true; clock.t += BIKE.TELL; A.tickBike(); busy.on = false; clock.t += 300; for (const [m, from] of busy.q.splice(0)) { delete m.at; T.forEach((f) => f(m, from)); } assert.ok(Math.abs(B.bike.ends - hour - ends - 300) < 5, `${B.bike.ends - hour - ends}`);
});
