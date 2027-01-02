// Game night (src/gamenight.js): which games, what each place is worth, three riders who play it to the end over a lossy line, and a host who leaves
import test from 'node:test';
import assert from 'node:assert/strict';
import { Crew } from '../src/crew.js';
import { NIGHT, Night, PLAY, cleanNight, nightHow, nightNews, nightWin, nightWords, programme, worth } from '../src/gamenight.js';
import { HideSeek } from '../src/hideseek.js';
import { Slalom } from '../src/slalom.js';
import { Dash } from '../src/dash.js';
import { SHOW, Show, fits, layout } from '../src/slopestyle.js';
import { STYLES, codeOf } from '../src/drawn.js';
import { makeFrame } from '../src/geo.js';

const CODE = codeOf(fits(0, 0, 0, -1, (x, z) => 900 + z * 0.16, () => true).pts, { name: SHOW.NAME, style: STYLES.findIndex((s) => s.id === 'own'), grade: 2, down: true, pieces: layout(330) }, makeFrame(50.1, -122.9));
const of = (s) => Object.fromEntries(worth(s)), name = (id) => (id === 'a' ? 'You' : id.toUpperCase());
test('which games: a race first, slopestyle last, three different ones between, the same on every screen, and only what so many riders can play', () => {
  const seen = new Set(); for (let n = 2; n <= 8; n++) for (let k = 0; k < 40; k++) { const L = programme(n, `night${k}`); assert.equal(L.length, NIGHT.GAMES); assert.equal(new Set(L).size, L.length); assert.deepEqual([L[0], L.at(-1)], ['dash', 'show']); assert.ok(L.every((g) => PLAY[g])); assert.ok(n <= 4 || !L.includes('slalom')); assert.ok(n >= 3 || !L.includes('hide')); assert.deepEqual(L, programme(n, `night${k}`)); if (n === 3) seen.add(L.join()); }
  assert.ok(seen.size > 8, `${seen.size} different evenings`);
});
test('what a game is worth: 5, 3, 2 and 1, level is level, and nothing to show is 1', () => {
  assert.deepEqual(of({ k: 'fox', p: [['a', 400], ['b', 300], ['c', 300], ['d', 20], ['e', 0]] }), { a: 5, b: 3, c: 3, d: 1, e: 1 }); assert.deepEqual(of({ k: 'jam', p: [['a', 0], ['b', 0]] }), { a: 1, b: 1 });
  assert.deepEqual(of({ k: 'dash', p: [['a', 60000], ['b', 5000], ['c', 4999], ['d', 0]] }), { a: 1, b: 3, c: 5, d: 1 }); assert.deepEqual(of({ k: 'show', p: [['a', 401, 0, 622, 0], ['b', 700, 0, 0, 0], ['c', 1, 0, 1, 0]] }), { a: 3, b: 5, c: 1 });
  // a slalom: the sum of two runs; one run is behind two, and none is nothing
  assert.deepEqual(of({ k: 'slalom', p: [['a', 1200, 0, 1300, 1], ['b', 1250, 0, 1200, 0], ['c', 900, 0, 0, 0], ['d', 6000, 0, 6000, 0]] }), { a: 3, b: 5, c: 2, d: 1 });
  // hide and seek: never found is best, then found last; whoever seeks is paid by how many they found
  assert.deepEqual(of({ k: 'hide', p: [['a', -1, 1], ['b', 0, 0], ['c', 900, 0], ['d', 500, 0]] }), { a: 2, b: 5, c: 3, d: 2 }); assert.equal(of({ k: 'hide', p: [['a', -1, 2], ['b', 800, 0], ['c', 900, 0]] }).a, 5); assert.equal(of({ k: 'hide', p: [['a', -1, 0], ['b', 0, 0], ['c', 0, 0]] }).a, 1);
  assert.deepEqual(of({ k: 'fox', p: [['a', 90]] }), { a: 1 }, 'alone nobody wins');
});
test('it reads the games as they are told: every kind, straight from its own rules', () => {
  const at = { lat: 50, lon: -122, yaw: 0, len: 100 }, games = [new HideSeek('g', 'a', 0), new Slalom('g', 'a', 0, false, at, 1), new Dash('g', 'a', 0, false, { lat: 50, lon: -122, from: [50, -122, 0], name: 'x', par: 60 }), new Show('g', 'a', 0, false, 'code')];
  for (const g of games) { g.join('b', 0); const s = g.tell(0); assert.ok(PLAY[s.k], s.k); const W = worth(s); assert.deepEqual([...W.keys()].sort(), ['a', 'b']); for (const v of W.values()) assert.ok(v >= 1 && v <= 5); }
  const d = new Dash('g', 'a', 0, false, { lat: 50, lon: -122, from: [50, -122, 0], name: 'x', par: 60 }); d.join('b', 0); d.tick(1e5); d.tick(2e5); d.done('b', 0, 30000, 0, 230000); d.over(4e5); assert.deepEqual(of(d.tell(4e5)), { b: 5, a: 1 });
});
test('the evening: lobby, games and breaks, points add up, too few ends it, a game without a place gives way to another', () => {
  const N = new Night('x', 'a', 0); assert.equal(N.tick(100), false); N.join('b'); N.join('c'); assert.equal(N.go(5000), true); assert.ok(N.tick(5000)); assert.deepEqual([N.ph, N.i, N.L[0]], ['game', 0, 'dash']); N.begun(); assert.equal(N.tick(1e9), false, 'a game takes as long as it takes');
  N.score({ k: 'dash', p: [['a', 3000], ['b', 2000], ['c', 0]] }, 1000); assert.deepEqual(N.rows(), [['b', 5, 5], ['a', 3, 3], ['c', 1, 1]]); assert.equal(N.ph, 'break'); assert.ok(N.tick(1000 + NIGHT.BREAK)); N.score({ k: 'fox', p: [['a', 50], ['b', 40]] }, 2000); assert.deepEqual(N.rows(), [['a', 8, 5], ['b', 8, 3], ['c', 1, 0]], 'who sat one out got nothing');
  // no slope for the next: one that is not on tonight, and when there is none left the evening is shorter
  N.tick(1e6); const was = [...N.L]; N.L[N.i] = 'slalom'; N.skip(1e6); assert.ok(['jam', 'fox', 'hide'].includes(N.L[N.i]) || N.L.length < was.length); N.L = ['dash', 'fox', 'jam', 'hide', 'show']; N.i = 4; N.phase('game', 0, 1); N.tick(10); assert.equal(N.L.length, 4); assert.equal(N.ph, 'over'); assert.equal(nightWin(N.tell(10)), null, 'level at the top');
  const M = new Night('y', 'a', 0); assert.ok(M.tick(NIGHT.LOBBY)); assert.equal(M.ph, 'over', 'nobody came'); const Q = new Night('z', 'a', 0); Q.join('b'); Q.tick(NIGHT.LOBBY); assert.ok(Q.quit('b', 1)); assert.equal(Q.ph, 'over');
  const big = new Night('w', 'a', 0); big.join('b'); big.L = ['dash', 'slalom', 'fox', 'jam', 'show']; big.i = 1; big.phase('break', 0, 1); for (const id of 'cdef') big.join(id); big.tick(10); assert.equal(big.L[1], 'hide', 'six riders do not fit two courses');
});
test('what comes in is looked at, and the words say where you are', () => {
  const s = { id: 'x', n: 3, ph: 'break', i: 1, L: ['dash', 'fox', 'show'], left: 5000, p: [['b', 5, 5], ['a', 3, 3]] }; assert.deepEqual(cleanNight(JSON.parse(JSON.stringify(s))), s);
  for (const bad of [{ i: 3 }, { i: -1 }, { L: ['dash', 'constructor'] }, { ph: 'x' }, { left: 1e9 }, { left: null }, { p: [] }, { p: [['a', 99, 0]] }, { p: [['a', 1, 1], ['a', 1, 1]] }, { p: [['a', 1, 9]] }, { id: '' }, { L: 'dash' }]) assert.equal(cleanNight({ ...s, ...bad }), null, JSON.stringify(bad)); for (const bad of [null, 1, 'x', []]) assert.equal(cleanNight(bad), null);
  assert.equal(nightWords(s, 'a', name), 'Next, 2 of 3: Foxtail'); assert.equal(nightHow(s), 'Keep the tail the longest'); assert.equal(nightHow({ ...s, ph: 'game' }), ''); assert.equal(nightWords({ ...s, ph: 'game' }, 'a', name), 'Game 2 of 3: Foxtail'); assert.equal(nightWords({ ...s, ph: 'lobby', i: 0, L: [] }, 'z', name), 'B calls a game night: 5 games, one table');
  const end = { ...s, ph: 'over', i: 3, n: 9 }; assert.equal(nightWords(end, 'a', name), 'B wins the game night, you are 2nd'); assert.equal(nightWords({ ...end, p: [['a', 9, 1], ['b', 2, 1]] }, 'a', name), 'You win the game night with 9 points!');
  assert.equal(nightNews(null, { ...s, ph: 'lobby', i: 0 }, 'z'), 'call'); assert.equal(nightNews({ ...s, i: 0 }, s, 'a'), 'next'); assert.equal(nightNews(s, end, 'a'), 'end'); assert.equal(nightNews(s, end, 'b'), 'win'); assert.equal(nightNews(end, end, 'b'), null);
});

// ---------- in the crew ----------
function hub() {
  const rooms = new Map(), emit = (r) => { for (const t of rooms.get(r) || []) t.peerFns.forEach((f) => f([...rooms.get(r)].filter((o) => o !== t).map((o) => o.me))); }, net = { drop: () => false };
  net.make = () => ({ fns: [], peerFns: [],
    async join(room, me) { this.room = room; this.me = me; if (!rooms.has(room)) rooms.set(room, new Set()); rooms.get(room).add(this); emit(room); },
    listen() {}, update(me) { this.me = me; emit(this.room); }, onMessage(f) { this.fns.push(f); }, onPeers(f) { this.peerFns.push(f); },
    send(m) { for (const o of [...(rooms.get(this.room) || [])]) if (o !== this && (!m.to || m.to === o.me.id) && !net.drop(m, this.me.id, o.me.id)) o.fns.forEach((f) => f({ ...JSON.parse(JSON.stringify(m)), from: this.me.id }, this.me.id)); },
    leave() { const r = rooms.get(this.room); if (r) { r.delete(this); emit(this.room); } } }); return net;
}
// riders whose game finds a place for a race, a slalom and a slopestyle course, or not (no: kinds without one)
async function crewOf(ids, no = []) {
  const net = hub(), clock = { t: 1000 }, asked = [], R = {}; for (const id of ids) {
    const c = R[id] = new Crew(net.make, { id, name: id.toUpperCase(), frame: 'orange', jersey: 'blue' }, { mesh: false, clock: () => clock.t, onChange: (k, d) => {
      if (k !== 'nightgame') return; asked.push(`${id}:${d}`); const at = { dash: { lat: 50.1, lon: -122.9, from: [50.1, -122.9, 0], name: 'there', par: 60 }, slalom: { lat: 50.1, lon: -122.9, yaw: 0, len: 100 }, show: CODE }[d]; const b = no.includes(d) ? null : c.callBike(d, at || null, 1); if (b) c.evening.begun(b.s.id); else c.evening.none();
    } }); await c.setCrew('ABCDEF', 50.1, -122.9);
  }
  const pass = (ms, until = null) => { for (let k = 0; k < ms; k += 250) { clock.t += 250; for (const c of Object.values(R)) { if (c.bike) c.tickBike(); c.evening.tick(); } if (until && until()) return true; } return !until; };
  return { net, clock, R, asked, pass };
}
test('three riders play a night of short games to the end with messages lost on the way: everyone is in every game and every table is the same', async () => {
  const { net, R, pass, asked } = await crewOf(['a', 'b', 'c']), [A, B, C] = [R.a, R.b, R.c]; let k = 0; net.drop = (m) => ['night', 'fox', 'jam', 'hide', 'dash', 'slalom', 'show'].includes(m.type) && ++k % 5 === 0;
  assert.ok(A.evening.call()); assert.equal(A.evening.call(), null, 'one at a time'); pass(NIGHT.TELL + 500); assert.ok(B.evening.on && !B.evening.mine); for (const c of [B, C]) for (let t = 0; t < 4 && !c.evening.mine; t++) { c.evening.join(); pass(NIGHT.TELL + 500); } assert.ok(B.evening.mine && C.evening.mine); A.evening.go();
  assert.ok(pass(3000, () => A.bike)); const L = [...A.evening.night.game.L]; assert.equal(L[0], 'dash'); const played = [];
  for (let i = 0; i < L.length; i++) {
    assert.ok(pass(NIGHT.BREAK + 4000, () => A.bike && A.bike.s.ph !== 'over' && A.bike.s.k === L[i]), `game ${i + 1} begins`); assert.ok(pass(11000, () => A.bike.s.p.length === 3), `all three are in the ${L[i]}`); played.push(A.bike.s.k); assert.equal(A.callBike(), null);
    const g = A.bike.game; pass(1000); g.over(A.clock()); A.tellBike(A.clock()); assert.ok(pass(1500, () => A.evening.night.s.i === i + 1), 'it counted');
  }
  assert.deepEqual(played, L); pass(NIGHT.TELL + 1000); for (const c of [A, B, C]) { assert.equal(c.evening.night.s.ph, 'over'); assert.deepEqual(c.evening.night.s.p, A.evening.night.s.p); } assert.equal(asked.length, L.length); assert.ok(asked.every((q) => q.startsWith('a:')));
  for (const [, pts] of A.evening.night.s.p) assert.ok(pts >= L.length, 'at least a point a game'); pass(NIGHT.SHOW + NIGHT.LOST + 2000); for (const c of [A, B, C]) assert.equal(c.evening.night, null);
});
test('the host leaves in the middle of a game: the next in the table goes on, with the same points, and the game is played again', async () => {
  const { R, pass, asked } = await crewOf(['a', 'b', 'c']), [A, B, C] = [R.a, R.b, R.c]; A.evening.call(); B.evening.join(); C.evening.join(); A.evening.go(); pass(1000); A.bike.game.p.set('b', 2000); A.bike.game.p.set('c', 3000); A.bike.game.over(A.clock()); A.tellBike(A.clock()); pass(1000); assert.deepEqual(C.evening.night.s.p, [['b', 5, 5], ['c', 3, 3], ['a', 1, 1]]);
  assert.ok(pass(NIGHT.BREAK + 2000, () => A.bike && A.bike.s.ph === 'lobby')); const kind = A.bike.s.k; A.leave(); pass(3000); assert.equal(B.evening.night.host, 'b'); assert.equal(C.evening.night.host, 'b'); assert.deepEqual(C.evening.night.s.p.map((r) => r.slice(0, 2)), [['b', 5], ['c', 3]]); assert.equal(C.evening.night.game, null);
  assert.ok(pass(NIGHT.BREAK + 20000, () => B.bike && B.bike.s.k === kind && B.bike.s.ph === 'lobby')); pass(1500); assert.ok(C.inBike()); assert.ok(asked.at(-1).startsWith('b:'));
  // the other one leaves as well: it is over, and who is left sees the table
  C.evening.quit(); pass(1000); assert.equal(B.evening.night.s.ph, 'over'); assert.equal(C.evening.night, null); pass(NIGHT.TELL * 2); assert.equal(C.evening.night, null, 'one you left stays closed');
});
test('no slope for a slalom or a course: other games instead; a guest who closes a game stays in the night; nobody else can say how it stands', async () => {
  const { R, pass } = await crewOf(['a', 'b'], ['slalom', 'show']), [A, B] = [R.a, R.b]; A.evening.call(); B.evening.join(); A.evening.go(); pass(1000); let n = 0; for (; n < 8 && A.evening.on; n++) { assert.ok(pass(NIGHT.BREAK + 5000, () => A.bike && A.bike.s.ph !== 'over' || !A.evening.on)); if (!A.evening.on) break; assert.ok(!['slalom', 'show'].includes(A.bike.s.k)); if (!n) { B.quitBike(); pass(500); assert.ok(B.evening.mine); } A.bike.game.over(A.clock()); A.tellBike(A.clock()); pass(500); }
  assert.ok(n >= 3 && n <= 4, `${n} games`); assert.equal(A.evening.night.s.ph, 'over');
  const Q = await crewOf(['a', 'b', 'c']); Q.R.a.evening.call(); Q.R.c.send({ type: 'night', s: { ...Q.R.a.evening.night.s, n: 999, p: [['c', 25, 5], ['a', 0, 0]] } }); assert.equal(Q.R.b.evening.night.host, 'a', 'somebody who is not in it'); assert.ok(Q.R.a.evening.night.game);
});
