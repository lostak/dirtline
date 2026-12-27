// Friends of other days (src/friends.js): their times and lines are kept, the right ones are dropped, and what they beat meanwhile is said once
import test from 'node:test';
import assert from 'node:assert/strict';
import { KEPT, Friends, apartWords } from '../src/friends.js';
import { BEST, CrewBests, secsWords } from '../src/crewbest.js';
import { Crew } from '../src/crew.js';

const A = 'c1|mtb:a-line', B = 'c1|mtb:blue velvet', C = 'c1|mtb:crank', GH = '50.000000,-123.000000|AAAA', DAY = 86400000;
const shelf = (most = Infinity) => { const m = new Map(); return { m, getItem: (k) => m.get(k) ?? null, setItem(k, v) { if (v.length > most) throw new Error('full'); m.set(k, v); } }; };
test('what a friend rode is there again on another day, and for whoever is asked but themselves', () => {
  const store = shelf(); let now = 1e12; const F = new Friends({ store, now: () => now }); F.hear('j', 'Juno', [[A, 61.2], [B, 90]]); F.hear('j', 'Juno', [[A, 62]]); assert.equal(F.keep('j', A, 61.2, GH), true); assert.equal(F.keep('j', C, 50, GH), false, 'no time of theirs there'); assert.equal(F.keep('x', A, 50, GH), false, 'nobody known');
  now += 30 * DAY; const G = new Friends({ store, now: () => now }), [[id, w]] = G.who(); assert.equal(id, 'j'); assert.equal(w.name, 'Juno'); assert.deepEqual([...w.t], [[A, 61.2], [B, 90]]); assert.equal(w.kept, true); assert.deepEqual(G.line('j', A), { name: 'Juno', secs: 61.2, ghost: GH }); assert.equal(G.line('j', B), null); assert.deepEqual(G.who('j'), []);
  now += 91 * DAY; assert.deepEqual(new Friends({ store, now: () => now }).who(), [], 'not ridden with for so long');
  for (const bad of ['', '{', 'null', '{"f":5}', '{"f":[null,{"id":5},{"id":"a"},{"id":"b","at":1e15,"t":[5,["k","x"],["k",-1]],"l":[[1],["k",3,4]]}]}']) { const s = shelf(); s.m.set(KEPT.KEY, bad); assert.doesNotThrow(() => new Friends({ store: s, now: () => now }), bad); }
});
test('the shelf stays small: the friends of longest ago go, the oldest lines go, and without room the times stay', () => {
  let now = 1e12; const F = new Friends({ now: () => (now += 1000) }); for (let i = 0; i < KEPT.FRIENDS + 3; i++) F.hear(`r${i}`, `R${i}`, [[A, 60 + i]]); assert.equal(F.all.size, KEPT.FRIENDS); assert.ok(!F.all.has('r0') && !F.all.has('r2') && F.all.has('r3'));
  const keys = Array.from({ length: KEPT.TIMES + 5 }, (_, i) => `c1|mtb:${i}`); F.hear('r9', 'R9', keys.map((k) => [k, 50])); assert.equal(F.all.get('r9').t.size, KEPT.TIMES); for (const k of keys.slice(-KEPT.EACH - 2)) F.keep('r9', k, 50, GH); assert.equal(F.all.get('r9').lines.size, KEPT.EACH); assert.equal(F.line('r9', keys.at(-KEPT.EACH - 1)), null); assert.ok(F.line('r9', keys.at(-1)));
  for (const i of [3, 4, 5, 6]) { F.hear(`r${i}`, 'R', keys.slice(0, 6).map((k) => [k, 40])); for (const k of keys.slice(0, 6)) F.keep(`r${i}`, k, 40, GH); } assert.equal([...F.all.values()].reduce((n, f) => n + f.lines.size, 0), KEPT.LINES); assert.ok(F.line('r6', keys[5]));
  const small = shelf(200), S = new Friends({ store: small, now: () => now }); S.hear('j', 'Juno', [[A, 60]]); S.keep('j', A, 60, `1.0,2.0|${'A'.repeat(500)}`); const T = new Friends({ store: small, now: () => now }); assert.equal(T.who()[0][1].t.get(A), 60); assert.equal(T.line('j', A), null);
});
test('which line to ask for next: in the order given, only what is missing or slower than their best, never one they do not have', () => {
  const F = new Friends(); F.hear('j', 'Juno', [[A, 60], [B, 70], [C, 80]]); assert.equal(F.wants('j', ['none', B, A]), B); F.keep('j', B, 70, GH); assert.equal(F.wants('j', [B, A]), A); F.hear('j', 'Juno', [[B, 69]]); assert.equal(F.wants('j', [B, A]), B); assert.equal(F.wants('j', [B, A], new Set([`j|${B}|69`])), A); assert.equal(F.wants('nobody', [A]), null);
  const many = Array.from({ length: KEPT.EACH + 4 }, (_, i) => `c1|mtb:${i}`); F.hear('m', 'Moss', many.map((k) => [k, 50])); for (let i = 0; i < 99; i++) { const k = F.wants('m', many); if (!k) break; F.keep('m', k, 50, GH); } assert.deepEqual([...F.all.get('m').lines.keys()], many.slice(0, KEPT.EACH), 'and then it is enough');
});
test('a friend is back: what they beat meanwhile is said once, with the most first', () => {
  const store = shelf(), F = new Friends({ store }); F.hear('j', 'Juno', [[A, 61], [B, 90]]); const names = new Map([[A, 'A-Line'], [B, 'Blue Velvet'], [C, 'Crank']]);
  const X = new CrewBests(new Friends({ store }), 'me'); X.mineAre([[A, 60], [B, 80], [C, 50]]); assert.deepEqual(X.top(A), { id: null, name: 'You', secs: 60, next: 61 }); assert.deepEqual(X.rows(names).map((r) => [r.trail, r.name]), [['A-Line', 'You'], ['Blue Velvet', 'You']]);
  const news = X.hear('j', 'Juno', [[A, 59.5], [B, 78], [C, 55]]), say = apartWords('Juno', news, names, secsWords); assert.equal(say, 'Since you last rode together, Juno beat your time on Blue Velvet by 2.0 s, and on 1 more trail'); assert.equal(apartWords('Juno', X.hear('j', 'Juno', [[A, 59.5], [B, 78], [C, 55]]), names, secsWords), '');
  assert.equal(apartWords('Juno', news.slice(0, 1), names, secsWords), 'Since you last rode together, Juno beat your time on A-Line by 0.50 s'); assert.equal(new Friends({ store }).who()[0][1].t.get(B), 78, 'and it is kept');
  assert.equal(X.clear(), true); assert.equal(X.top(A).name, 'Juno', 'a friend still, after the crew'); assert.equal(X.clear(), false); const Y = new CrewBests(new Friends({ store }), 'j'); assert.equal(Y.who.size, 0, 'never against yourself');
  for (let i = 0; i < 40; i++) X.hear(`r${i}`, 'R', [[A, 70]]); assert.equal([...X.who.values()].filter((w) => !w.kept).length, BEST.RIDERS);
});
test('over the wire: a quiet ask gives way to one that is waited for, and one asks no faster than they answer', () => {
  let now = 1e6; const sent = [], heard = [], jobs = []; const c = new Crew(() => ({ send() {}, close() {}, on() {} }), { id: 'me', name: 'Me' }, { clock: () => now, onChange: (k, d) => { if (k === 'line' || k === 'best') heard.push([k, d]); }, friends: new Friends() }); c.crew = 'ABCDEF'; c.send = (m, to) => sent.push([m, to]); c.later = (f, ms) => jobs.push([now + ms, f]);
  const run = (to) => { for (;;) { jobs.sort((a, b) => a[0] - b[0]); if (!jobs.length || jobs[0][0] > to) break; const [t, f] = jobs.shift(); now = t; f(); } now = to; };
  c.peers.set('j', { id: 'j', name: 'Juno', interp: { latest: null }, main: true }); c.receive({ type: 'best', b: [[A, 6000], [B, 7000]] }, 'j'); assert.equal(heard[0][1].back, false);
  assert.equal(c.askLine(B, 'j', true), true); assert.equal(c.askLine(A, 'j', true), false, 'one at a time'); assert.equal(c.askLine(A), true); assert.equal(sent.length, 1); run(now + BEST.ASK_MS + 300); assert.deepEqual(sent.map(([m]) => m.k), [B, A]);
  c.receive({ type: 'line', k: B, t: 70, g: GH }, 'j'); assert.equal(heard.length, 1, 'not waited for any more'); c.receive({ type: 'line', k: A, t: 60, g: GH }, 'j'); assert.equal(heard[1][1].quiet, false); assert.equal(heard[1][1].ghost, GH);
  now += 5000; c.askLine(B, 'j', true); c.askLine(B); assert.equal(sent.length, 3, 'the same one: not twice'); run(now + BEST.WAIT_MS + 10); assert.deepEqual([heard[2][1].quiet, heard[2][1].ghost], [false, null]); assert.equal(c.askLine(B, 'nobody', true), false);
});
