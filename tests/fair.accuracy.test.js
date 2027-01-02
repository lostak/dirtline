// A fair start: the slower one drops first, by as much as they are slower; whoever is first over the line wins, on every screen alike
import test from 'node:test'; import assert from 'node:assert/strict';
import { FAIR, cleanLate, cleanPace, expected, fairWords, lates, learn } from '../src/fair.js';
import { Crew, GROUP_LEAD, raceLog, raceTag } from '../src/crew.js';

test('how long you will take: your own best there, else how you ride elsewhere, else as most do', () => {
  assert.equal(expected({ best: 83.44, ref: 60, pace: 2 }), 83.4); assert.equal(expected({ best: 0, ref: 60, pace: 1.5 }), 90); assert.equal(expected({ best: 0, ref: 60 }), 81); assert.equal(expected({ best: 0, ref: 60, pace: 99 }), 240);
  let p = null; for (let i = 0; i < 12; i++) p = learn(p, 90, 60); assert.equal(p, 1.5); p = learn(p, 120, 60); assert.ok(p > 1.6 && p < 1.7); assert.equal(learn(1.2, 0, 60), 1.2); assert.equal(learn(1.2, 90, 0), 1.2); assert.equal(learn(null, 9000, 60), null); assert.ok(learn(0, 3000, 60) <= FAIR.RANGE[1]);
});
test('who takes longest drops first, the others by as much later as they are quicker, and nobody waits for ever', () => {
  assert.deepEqual([...lates(new Map([['a', 60], ['b', 75.5], ['c', 70]]))], [['a', 15.5], ['b', 0], ['c', 5.5]]); assert.equal(lates(new Map([['a', 60], ['b', 400]])).get('a'), FAIR.MOST); assert.deepEqual([...lates(new Map([['a', 60]]))], [['a', 0]]); assert.equal(lates(new Map()).size, 0);
  for (const v of [NaN, '60', null, 1, 1e9, {}]) assert.equal(cleanPace(v), null); for (const v of [NaN, '6', null, -1, 1e9]) assert.equal(cleanLate(v), 0);
});
test('what you are told as the first one drops', () => {
  const L = new Map([['a', 15.5], ['b', 0]]), n = (id) => ({ a: 'Ann', b: 'Bob' })[id]; assert.equal(fairWords(L, 'a', n), 'Fair start: Bob is off. You drop 16 s later. Catch them!'); assert.equal(fairWords(L, 'b', n), 'Fair start: you drop first. Ann comes 16 s after you.'); assert.match(fairWords(new Map([['a', 0], ['b', 0.3]]), 'a', n), /equally fast/); assert.equal(fairWords(new Map([['a', 0]]), 'a', n), '');
});

// every game in one room hears every other one. lose: messages that don't get through
function room(opts) {
  const rooms = new Map(), emit = (n) => { const r = rooms.get(n); if (r) for (const t of r) t.peers.forEach((f) => f([...r].filter((o) => o !== t).map((o) => o.me))); };
  return () => ({ fns: [], peers: [], async join(n, me) { this.room = n; this.me = me; if (!rooms.has(n)) rooms.set(n, new Set()); rooms.get(n).add(this); emit(n); }, listen() {}, update() {}, onMessage(f) { this.fns.push(f); }, onPeers(f) { this.peers.push(f); }, leave() { const r = rooms.get(this.room); if (r) { r.delete(this); emit(this.room); } },
    send(m) { for (const o of rooms.get(this.room) || []) if (o !== this && (!m.to || m.to === o.me.id) && !(opts.lose && opts.lose(m))) o.fns.forEach((f) => f({ ...JSON.parse(JSON.stringify(m)), from: this.me.id }, this.me.id)); } });
}
const KEY = 'mtb:a-line', W = 50.1, LON = -122.9;
async function start(o = {}) {
  const T = { now: 1e12, clock: 0, lose: o.lose }, mk = room(T), later = [], opt = { now: () => T.now, clock: () => T.clock, later: (f, ms) => later.push([T.now + ms, f]) }, a = new Crew(mk, { id: 'a', name: 'Alpha' }, opt), b = new Crew(mk, { id: 'b', name: 'Bravo' }, opt); await a.place(W, LON); await b.place(W, LON);
  const go = (ms) => { T.now += ms; T.clock += ms; for (const l of later.splice(0)) if (l[0] <= T.now) l[1](); else later.push(l); };
  a.callGroup(KEY, 'A-Line', GROUP_LEAD, null, null, null, '', o.fair ?? true); a.tellPace(40); go(3000); b.group.joined = true; b.tellPace(50); return { T, a, b, go };
}
test('both games know who drops when, also if a word gets lost on the way', async () => {
  for (const lose of [null, ((n) => (m) => m.type === 'pace' && ++n % 2 === 1)(0)]) { const { a, b, go } = await start({ lose }); go(2000); go(2000); assert.equal(b.group.fair, true); assert.equal(a.late(), 10); assert.equal(b.late(), 0); assert.equal(a.late('b'), 0); assert.equal(b.late('a'), 10); }
});
test('once the first one is off nothing moves the gates any more', async () => {
  const { T, a, b, go } = await start(); go(a.group.at - T.now); assert.equal(a.late(), 10); assert.equal(b.late(), 0); b.tellPace(70); assert.equal(a.late(), 10); assert.equal(b.late('a'), 10); assert.equal(b.late(), 0);
});
test('a run without a fair start is as it always was', async () => { const { T, a, b, go } = await start({ fair: false }); assert.equal(b.group.fair, false); go(a.group.at - T.now); assert.equal(a.late(), 0); assert.equal(a.group.paces.size, 0); a.finish(KEY, 41); b.finish(KEY, 40); assert.deepEqual(a.standings().map((r) => r.id), ['b', 'a']); });
test('on the way down both see the true order and the true gaps, and the first over the line wins on both', async () => {
  const { T, a, b, go } = await start(); go(a.group.at - T.now); a.late(); b.late(); const tag = raceTag(KEY), ha = {}, hb = {}, t0 = T.clock; let ra = null, rb = null;
  for (let t = 0; t <= 30 + 1e-9; t += 1 / 30) { T.clock = t0 + t * 1000; const A = Math.max(0, t - 10), me = (h, at, run) => { const r = { tag, at, t: run }; raceLog(h, r); return r; }; rb = me(hb, 8 * t, t); b.tick({ lat: W, lon: LON, y: 1000, yaw: 0, speed: 8, run: true, race: rb }); if (t >= 10) { ra = me(ha, 10 * A, A); a.tick({ lat: W, lon: LON, y: 1000, yaw: 0, speed: 10, run: true, race: ra }); } }
  // 30 s after the first drop: Bravo at 240 m, Alpha at 200 m, where Bravo was 5 s ago
  const sa = a.race({ at: 200, t: 20, hist: ha.race.hist }, T.clock), sb = b.race({ at: 240, t: 30, hist: hb.race.hist }, T.clock); assert.deepEqual(sa.map((r) => r.name), ['Bravo', 'Alpha']); assert.deepEqual(sb.map((r) => r.name), ['Bravo', 'Alpha']); assert.ok(Math.abs(sa[0].gap + 5) < 0.3, `${sa[0].gap}`); assert.ok(Math.abs(sb[1].gap - 5) < 0.9, `${sb[1].gap}`);   // (Alpha has not been where Bravo is: read from where Alpha is now)
  const [p] = a.passed(160), [q] = a.passed(160, true); assert.ok(Math.abs(p.t - 10) < 0.3, `Bravo was at 160 m ten seconds after Alpha dropped: ${p.t}`); assert.ok(Math.abs(q.t - 20) < 0.3);
  a.finish(KEY, 41); b.finish(KEY, 50.5); for (const c of [a, b]) { const s = c.standings(); assert.deepEqual(s.map((r) => [r.id, r.time, r.late || 0]), [['b', 50.5, 0], ['a', 41, 10]]); } const end = b.race({ at: 400, t: 50.5, hist: hb.race.hist }, T.clock); assert.deepEqual(end.map((r) => r.id), ['b', 'a']);
});
test('a stranger cannot bend it', async () => { const { a } = await start(); for (const m of [{ s: 'x' }, { s: 1e9 }, { s: 50, key: 'mtb:other' }, {}]) a.receive({ type: 'pace', key: KEY, ...m }, 'b'); assert.equal(a.group.paces.get('b'), 50); a.receive({ type: 'pace', key: KEY, s: 50, o: 1e9 }, 'b'); assert.equal(a.late('b'), 0); });
