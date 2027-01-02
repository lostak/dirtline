// Hide and seek (src/hideseek.js): who seeks, who is found and by whom, what gives you away, what every rider reads and may see, and how a
// crew keeps it in step (src/crew.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { HIDE, HideSeek, cleanHide, secretOf, shutEyes, rung, bellWords, hideRows, hideWords, hideNews } from '../src/hideseek.js';
import { Crew } from '../src/crew.js';
import { Progress } from '../src/progress.js';

const L = HIDE.LOBBY, A = L + HIDE.AWAY, name = (id) => ({ a: 'Ann', b: 'Ben', c: 'Cat' })[id];
const R = (x, o = {}) => ({ x, y: 0, z: 0, lat: 50, lon: -122, hops: 0, down: false, here: true, ...o }), at = (o) => new Map(Object.entries(o));
// a game in its search, `a` seeks from x = 0
function on(ids) { const g = new HideSeek('g', ids[0], 0); for (const id of ids.slice(1)) assert.ok(g.join(id, 1)); assert.ok(g.tick(L)); for (const id of ids) g.p.set(id, id === 'a' ? -1 : 0); g.see(L + 100, at(Object.fromEntries(ids.map((id) => [id, R(0)])))); assert.ok(g.tick(A)); assert.equal(g.ph, 'seek'); return g; }

test('the one who seeks has to ride up to you; who is found helps to look; all found and the first one wins', () => {
  const g = on(['a', 'b', 'c']); assert.equal(g.see(A + 1000, at({ a: R(0), b: R(7), c: R(90) })), false, '7 m is not near enough');
  assert.equal(g.see(A + 2000, at({ a: R(1.5), b: R(7), c: R(90) })), true); assert.equal(g.p.get('b'), 2000); assert.equal(g.by.get('b'), 'a'); assert.equal(g.ph, 'seek');
  g.see(A + 3000, at({ a: R(0), b: R(87), c: R(90) })); assert.equal(g.by.get('c'), 'b', 'Ben finds her'); assert.equal(g.ph, 'over'); assert.equal(g.win, 'seek');
  assert.deepEqual(g.tell(A + 3000).p, [['a', -1, 1], ['b', 20, 1], ['c', 30, 0]]);
});
test('ten metres up a bank is not near, two are: and a seeker on the ground finds nobody', () => {
  const g = on(['a', 'b']); assert.equal(g.see(A + 1, at({ a: R(0), b: R(2, { y: 10 }) })), false); assert.equal(g.see(A + 2, at({ a: R(0, { down: true }), b: R(2) })), false); assert.equal(g.see(A + 3, at({ a: R(0), b: R(2, { y: 2 }) })), true); assert.equal(g.win, 'seek');
});
test('"Ride to" finds nobody for five seconds, and ends your hiding; a reset beside the trail does not', () => {
  let g = on(['a', 'b']); g.see(A, at({ a: R(0), b: R(150) })); g.see(A + 100, at({ a: R(149, { hops: 1 }), b: R(150) })); assert.equal(g.p.get('b'), 0); g.see(A + 4900, at({ a: R(149, { hops: 1 }), b: R(150) })); assert.equal(g.p.get('b'), 0); g.see(A + 5200, at({ a: R(149, { hops: 1 }), b: R(150) })); assert.ok(g.p.get('b') > 0);
  g = on(['a', 'b', 'c']); g.see(A, at({ a: R(0), b: R(50), c: R(250) })); g.see(A + 700, at({ a: R(0), b: R(50), c: R(60, { hops: -1 }) })); assert.equal(g.p.get('c'), 0, 'word of a hop from before the search began, late on its way'); g.see(A + 2900, at({ a: R(0), b: R(50), c: R(60) })); g.see(A + 3000, at({ a: R(0), b: R(70, { hops: 1 }), c: R(150, { hops: 1 }) })); assert.equal(g.p.get('b'), 0, '20 m'); assert.ok(g.p.get('c') > 0, '90 m'); assert.equal(g.by.get('c'), undefined, 'nobody found her');
});
test('too far off, on a lift or gone: a quarter of a minute, then it is over for you', () => {
  for (const r of [R(HIDE.R + 5), R(50, { here: false }), null]) { const g = on(['a', 'b', 'c']), w = (o) => at({ a: R(0), c: R(99), ...(o ? { b: o } : {}) }); g.see(A, w(r)); g.see(A + HIDE.OUT - 100, w(r)); assert.equal(g.p.get('b'), 0); g.see(A + HIDE.OUT, w(r)); assert.ok(g.p.get('b') > 0); }
  const g = on(['a', 'b', 'c']), w = (x) => at({ a: R(0), b: R(x), c: R(99) }); g.see(A, w(HIDE.R + 5)); g.see(A + 9000, w(HIDE.R - 5)); g.see(A + 10000, w(HIDE.R + 5)); g.see(A + 24000, w(HIDE.R + 5)); assert.equal(g.p.get('b'), 0, 'back in time');
});
test('time runs out: whoever is hidden wins; riders who leave do not break it', () => {
  let g = on(['a', 'b', 'c']); g.see(A + 500, at({ a: R(0), b: R(3), c: R(90) })); assert.ok(g.tick(A + HIDE.SEEK)); assert.equal(g.win, 'hide'); const s = cleanHide(g.tell(A + HIDE.SEEK)); assert.equal(hideWords(s, 'c', name), 'They never found you: you win!'); assert.equal(hideWords(s, 'a', name), 'Cat was never found'); assert.deepEqual(hideRows(s).map((r) => r.slice(0, 2)), [['a', 'found 1'], ['c', 'not found'], ['b', '0:00']]);
  g = new HideSeek('g', 'a', 0); assert.ok(g.tick(L)); assert.equal(hideWords(cleanHide(g.tell(L)), 'a', name), 'Hide and seek: nobody to ride with');
  g = on(['a', 'b', 'c']); g.quit('b', A + 1); assert.equal(g.ph, 'seek'); g.quit('c', A + 2); assert.equal(g.ph, 'over'); assert.equal(g.win, null);
  g = on(['a', 'b', 'c']); g.quit('a', A + 1); assert.equal(g.ph, 'over', 'nobody left to look'); g = on(['a', 'b', 'c']); g.see(A + 5, at({ a: R(0), b: R(1), c: R(90) })); g.quit('a', A + 9); assert.equal(g.ph, 'seek', 'Ben looks on'); g.quit('c', A + 10); assert.equal(g.ph, 'over');
  g = new HideSeek('g', 'a', 0); for (let i = 1; i < HIDE.MAX; i++) assert.ok(g.join(`r${i}`, 1)); assert.equal(g.join('x', 1), false); g.tick(L); assert.equal([...g.p.values()].filter((t) => t === -1).length, 1); assert.equal(g.join('y', L), false);
});
test('nobody who looks is told where you are; who hides with you is', () => {
  const s = (ph, p) => ({ k: 'hide', ph, p }), p = [['a', -1, 0], ['b', 0, 0], ['c', 0, 0], ['d', 30, 0]];
  assert.equal(secretOf(s('hide', p), 'a', 'b'), 'gone'); assert.equal(secretOf(s('seek', p), 'a', 'b'), 'secret'); assert.equal(secretOf(s('seek', p), 'd', 'b'), 'secret', 'the found as well'); assert.equal(secretOf(s('seek', p), 'x', 'b'), 'secret', 'and who only watches'); assert.equal(secretOf(s('seek', p), 'c', 'b'), null);
  assert.equal(secretOf(s('seek', p), 'a', 'd'), null); assert.equal(secretOf(s('over', p), 'a', 'b'), null); assert.equal(secretOf(s('lobby', p), 'a', 'b'), null); assert.equal(secretOf({ k: 'fox', ph: 'fox', p }, 'a', 'b'), null); assert.equal(secretOf(null, 'a', 'b'), null);
  assert.equal(shutEyes(s('hide', p), 'a'), true); assert.equal(shutEyes(s('hide', p), 'b'), false); assert.equal(shutEyes(s('seek', p), 'a'), false); assert.equal(shutEyes(null, 'a'), false);
});
test('the bells: every fifteen seconds, and the words say the side they came from', () => {
  assert.equal(rung(HIDE.SEEK), 0); assert.equal(rung(HIDE.SEEK - HIDE.BELL + 1), 0); assert.equal(rung(HIDE.SEEK - HIDE.BELL), 1); assert.equal(rung(0), HIDE.SEEK / HIDE.BELL); assert.equal(rung(HIDE.SEEK + 500), 0);
  for (const [way, d, w] of [[0, 20, 'A bell ahead, very near'], [1.5, 60, 'A bell to your right, quite near'], [-1.5, 150, 'A bell to your left, farther off'], [Math.PI, 60, 'A bell behind you, quite near'], [-6.2, 60, 'A bell ahead, quite near']]) assert.equal(bellWords(way, d), w);
});
test('every rider reads what is theirs, and hears of it once', () => {
  const s = (o) => cleanHide({ id: 'g', n: 1, k: 'hide', ph: 'hide', left: 9000, win: null, h: null, p: [['a', -1, 0], ['b', 0, 0], ['c', 0, 0]], ...o }), lobby = s({ ph: 'lobby', p: [['a', 0, 0], ['b', 0, 0]] }), hide = s(), seek = s({ ph: 'seek' }), found = s({ ph: 'seek', p: [['a', -1, 1], ['b', 90, 0], ['c', 0, 0]] }), won = s({ ph: 'over', win: 'seek', p: [['a', -1, 2], ['b', 90, 0], ['c', 2210, 0]] });
  assert.deepEqual([hideWords(lobby, 'c', name), hideWords(lobby, 'b', name), hideWords(hide, 'a', name), hideWords(hide, 'b', name), hideWords(hide, 'b', name, '40 m'), hideWords(seek, 'a', name), hideWords(seek, 'a', name, '', 'A bell ahead, very near'), hideWords(seek, 'b', name), hideWords(found, 'b', name), hideWords(found, 'x', name), hideWords(won, 'a', name), hideWords(won, 'b', name)],
    ['Ann calls hide and seek', 'Hide and seek: 2 riders are in', 'Eyes shut: you seek', 'Hide! Ann seeks', 'Too far off: 40 m back', '2 are still hidden', 'A bell ahead, very near', 'Stay hidden. A bell gives you away', 'One is still hidden', '1 still hidden', 'You found them all: you win!', 'Ann wins: all found']);
  assert.deepEqual([hideNews(null, lobby, 'c'), hideNews(lobby, hide, 'a'), hideNews(lobby, hide, 'b'), hideNews(hide, hide, 'b'), hideNews(hide, seek, 'a'), hideNews(hide, seek, 'b'), hideNews(seek, found, 'a'), hideNews(seek, found, 'b'), hideNews(seek, found, 'c'), hideNews(found, won, 'a'), hideNews(found, won, 'c'), hideNews(won, won, 'a')], ['call', 'shut', 'go', null, 'look', 'hunt', 'got', 'found', 'other', 'win', 'end', null]);
  assert.deepEqual(hideRows(won).map((r) => r.slice(0, 2)), [['a', 'found 2'], ['c', '3:41'], ['b', '0:09']]);
  for (const o of [{ k: 'fox' }, { ph: 'x' }, { left: 1e9 }, { h: [1e9, 0] }, { p: [] }, { p: [['a', -2, 0]] }, { p: [['a', -1, 0], ['b', -1, 0]] }, { p: [['a', 0, 0], ['a', 0, 0]] }, { id: '' }]) assert.equal(s(o), null, JSON.stringify(o));
});

function hub() {
  const rooms = new Map(), emit = (r) => { for (const t of rooms.get(r) || []) t.peerFns.forEach((f) => f([...rooms.get(r)].filter((o) => o !== t).map((o) => o.me))); }, net = { drop: () => false };
  net.make = () => ({ fns: [], peerFns: [],
    async join(room, me) { this.room = room; this.me = me; if (!rooms.has(room)) rooms.set(room, new Set()); rooms.get(room).add(this); emit(room); },
    listen() {}, update(me) { this.me = me; emit(this.room); }, onMessage(f) { this.fns.push(f); }, onPeers(f) { this.peerFns.push(f); },
    send(m) { if (net.drop(m)) return; for (const o of rooms.get(this.room) || []) if (o !== this && (!m.to || m.to === o.me.id)) o.fns.forEach((f) => f({ ...JSON.parse(JSON.stringify(m)), from: this.me.id }, this.me.id)); },
    leave() { const r = rooms.get(this.room); if (r) { r.delete(this); emit(this.room); } } }); return net;
}
test('a crew plays a whole game: the same on every screen though messages get lost', async () => {
  const net = hub(), clock = { t: 1000 }, all = ['a', 'b', 'c'].map((id) => new Crew(net.make, { id, name: id }, { mesh: false, clock: () => clock.t })), [A1, B, C] = all, LAT = 50.1, M = 1 / 111320; for (const r of all) await r.setCrew('ABCDEF', LAT, -122.9);
  const pos = { a: 0, b: 2, c: 4 }, pose = (id) => ({ lat: LAT + pos[id] * M, lon: -122.9, y: 700, yaw: 0, speed: 8, pitch: 0, lean: 0, crashed: false, air: false, lift: false, crouch: 0 });
  const pass = (ms) => { for (let k = 0; k < ms; k += 50) { clock.t += 50; for (const r of all) r.tick(pose(r.me.id)); if (k % 250 === 0) for (const r of all) r.tickBike(); } }, same = () => { for (const r of all) { assert.equal(r.bike.s.ph, A1.bike.s.ph); assert.deepEqual(r.bike.s.p, A1.bike.s.p); } };
  // rides there at 20 m/s
  const go = (id, to) => { while (pos[id] !== to) { pos[id] += Math.max(-1, Math.min(1, to - pos[id])); pass(50); } };
  pass(2000); A1.callBike('hide'); assert.equal(B.gameKind(), 'hide'); B.joinBike(); C.joinBike(); assert.ok(C.inBike()); pass(L + 250); same(); assert.equal(B.bike.s.ph, 'hide'); pass(500); assert.ok(B.bike.s.h, 'where it began is told');
  const g = A1.bike.game; for (const id of ['a', 'b', 'c']) g.p.set(id, id === 'a' ? -1 : 0); g.n++; assert.equal(C.canJoin(), false); go('b', 60); go('c', 150); pass(HIDE.AWAY); same(); assert.equal(C.bike.s.ph, 'seek');
  net.drop = (m) => m.type === 'hide'; go('a', 57); net.drop = () => false; pass(3000); same(); assert.ok(C.bike.s.p[1][1] > 0, 'Ben is found'); assert.equal(C.bike.s.p[0][2], 1); assert.equal(C.bike.s.p[2][1], 0);
  C.send({ type: 'hide', s: { ...C.bike.s, n: 9999, win: 'hide', ph: 'over' } }); assert.equal(B.bike.s.ph, 'seek', 'only the caller keeps the score');
  go('b', 147); pass(500); same(); assert.equal(C.bike.s.ph, 'over'); assert.equal(C.bike.s.win, 'seek'); pass(HIDE.SHOW + 500); for (const r of all) assert.equal(r.bike, null);
});
test('it goes into your numbers', () => {
  const p = new Progress(); assert.deepEqual(p.hid(true, 0, false).map((a) => a.id), ['hide1']); assert.deepEqual(p.hid(false, 2, true).map((a) => a.id), ['hide2']); p.hid(false, 1, false); assert.deepEqual([p.stats.hides, p.stats.hideWins, p.stats.finds, p.stats.seekWins], [3, 1, 3, 1]);
});
