// The crew's fastest on each trail (src/crewbest.js): the right rider, the right gaps, the right news, and a line only to who asked for it
import test from 'node:test';
import assert from 'node:assert/strict';
import { BEST, CrewBests, packBests, cleanBests, newsWords, runWords } from '../src/crewbest.js';
import { Crew } from '../src/crew.js';

const A = 'c1|mtb:a-line', B = 'c1|mtb:blue velvet', C = 'c1|mtb:crank', D = 'c2|mtb:a-line', fmt = (t) => t.toFixed(2);
test('times go over the wire to the hundredth, and nothing else comes in', () => {
  assert.deepEqual(cleanBests(packBests([[A, 61.234], [B, 99.999]])), [[A, 61.23], [B, 100]]); assert.equal(packBests(Array.from({ length: 99 }, (_, i) => [`c|t${i}`, 60])).length, BEST.MOST);
  for (const bad of [null, 'x', [[A]], [[A, '6000']], [[A, 61.5]], [[A, 200]], [[A, 1e9]], [['', 6000]], [['x'.repeat(101), 6000]], [['a\nbcd', 6000]], [[{}, 6000]]]) assert.deepEqual(cleanBests(bad), [], JSON.stringify(bad));
});
test('who is fastest, by how much, and when that is news', () => {
  const X = new CrewBests(); X.mineAre([[A, 60], [B, 90]]); assert.deepEqual(X.top(A), { id: null, name: 'You', secs: 60, next: null });
  assert.deepEqual(X.hear('j', 'Juno', [[A, 61], [B, 88.5], [C, 40]]), [{ key: B, secs: 88.5, beat: 1.5 }, { key: C, secs: 40, beat: 0 }]);
  assert.deepEqual(X.hear('m', 'Moss', [[A, 60], [B, 89], [C, 39]]), [{ key: C, secs: 39, beat: 0 }], 'a dead heat takes nothing from you'); assert.deepEqual(X.hear('m', 'Moss', [[C, 38], [B, 95]]), [], 'faster than oneself is no news, slower neither'); assert.equal(X.top(B).next, 89);
  assert.deepEqual(X.top(A), { id: null, name: 'You', secs: 60, next: 60 }); X.mineAre([[A, 60], [B, 88]]); assert.deepEqual(X.top(B), { id: null, name: 'You', secs: 88, next: 88.5 });
  assert.equal(newsWords('Juno', 'Blue Velvet', { secs: 88.5, beat: 1.5 }, fmt), 'Juno beat your time on Blue Velvet by 1.5 s'); assert.equal(newsWords('Moss', 'Crank', { secs: 39, beat: 0 }, fmt), "Moss is the crew's fastest on Crank: 39.00");
  assert.equal(runWords(X.top(B), 88), 'Fastest among your friends by 0.50 s'); assert.equal(runWords(X.top(B), 95), 'Your best is still the fastest among your friends'); assert.equal(runWords(X.top(C), 50), 'Moss is 12.0 s faster'); assert.equal(runWords({ id: null, secs: 5, next: null }, 5), '', 'nobody to compare with');
});
test('the board: a friend just ahead of you first, then what you have not ridden, then your own; only trails here', () => {
  const X = new CrewBests(); X.mineAre([[A, 60], [B, 90]]); X.hear('j', 'Juno', [[A, 50], [B, 89], [C, 40], [D, 30]]); const names = new Map([[A, 'A-Line'], [B, 'Blue Velvet'], [C, 'Crank'], ['c1|mtb:x', 'Only yours']]);
  assert.deepEqual(X.rows(names).map((r) => [r.trail, r.name, r.gap]), [['Blue Velvet', 'Juno', 1], ['A-Line', 'Juno', 10], ['Crank', 'Juno', null]]); X.mineAre([[A, 45], [B, 90]]); assert.deepEqual(X.rows(names).map((r) => [r.trail, r.name, r.gap]).at(-1), ['A-Line', 'You', 5]);
  for (let i = 0; i < 40; i++) X.hear(`r${i}`, 'R', [[A, 70]]); assert.equal(X.who.size, BEST.RIDERS);
});
test('over the wire: times to the crew, a line to the one who asks, silence when it does not come', async () => {
  const GH = '50.000000,-123.000000|AAAA', heard = {}, sent = {}, jobs = []; let now = 1e6; const make = (id, crew = 'ABCDEF') => { heard[id] = []; sent[id] = []; const c = new Crew(() => ({ send() {}, close() {}, on() {} }), { id, name: id, frame: 'orange', jersey: 'red' }, { clock: () => now, onChange: (k, d) => { if (['best', 'ask', 'line'].includes(k)) heard[id].push([k, d]); } }); c.crew = crew; c.later = (f, ms) => jobs.push([f, ms]); c.send = (m, to) => sent[id].push([JSON.parse(JSON.stringify({ ...m, n: 7 })), to]); return c; };
  const a = make('ann'), b = make('ben'), p = make('pub', null), peer = (id) => ({ id, name: id === 'ann' ? 'Ann' : 'Ben', interp: { latest: null }, main: true }); a.peers.set('ben', peer('ben')); b.peers.set('ann', peer('ann')); p.peers.set('ann', peer('ann'));
  assert.equal(p.tellBests([[A, 60]]), false); assert.equal(a.tellBests([]), false); assert.equal(a.tellBests([[A, 60]], 'ben'), true); const [m, to] = sent.ann[0]; assert.equal(to, 'ben'); b.receive(m, 'ann'); p.receive(m, 'ann'); assert.equal(heard.pub.length, 0);
  assert.equal(b.best.top(A).name, 'Ann'); assert.equal(heard.ben[0][1].fresh, false, 'what they rode before is no news'); a.tellBests([[A, 59]], undefined, true); b.receive(sent.ann[1][0], 'ann'); assert.equal(heard.ben[1][1].fresh, true); assert.equal(b.best.top(A).secs, 59);
  assert.equal(b.askLine(B), false); assert.equal(b.askLine(A), true); assert.deepEqual([sent.ben[0][0].type, sent.ben[0][1]], ['ask', 'ann']); a.receive(sent.ben[0][0], 'ben'); a.receive(sent.ben[0][0], 'ben'); assert.equal(heard.ann.length, 1, 'not twice in a moment');
  // (but the second is not lost: messages come bunched up, and who asked would wait for nothing)
  assert.equal(jobs.at(-1)[1], BEST.ASK_MS); now += BEST.ASK_MS; jobs.pop()[0](); assert.equal(heard.ann.length, 2); assert.deepEqual(heard.ann[1], heard.ann[0]);
  a.sendLine('ben', A, 59, GH); const line = sent.ann[2][0]; b.receive({ ...line, k: B }, 'ann'); assert.equal(heard.ben.length, 2, 'not the one asked for'); b.receive(line, 'ann'); b.receive(line, 'ann'); assert.equal(heard.ben.length, 3); assert.deepEqual(heard.ben[2], ['line', { id: 'ann', name: 'Ann', key: A, secs: 59, ghost: GH, quiet: false }]);
  jobs.at(-1)[0](); assert.equal(heard.ben.length, 3, 'it came in time'); now += 5000; b.askLine(A); assert.equal(jobs.at(-1)[1], BEST.WAIT_MS); jobs.at(-1)[0](); assert.equal(heard.ben[3][1].ghost, null);
  b.switchTo = async () => {}; await b.setCrew(null, 1, 1); assert.equal(b.best.who.size, 0, 'gone with the crew');
});
