// Take turns (src/turns.js): names, whose turn it is, the order of the next round, the lead, ties, riders without a time, and the words on the card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TURNS, Turns, namesOf, tableHtml, wonBy, wordsOf } from '../src/turns.js';
import { GEAR } from '../src/progress.js';
import { fmtTime } from '../src/runs.js';

const game = (names, rounds) => new Turns({ key: 'k', trail: 'A-Line', names, rounds });

test('names: trimmed, never empty, never two alike, never too long', () => {
  assert.deepEqual(namesOf(['  Ann  Lee ', '', 'ann lee', 'Ann Lee']), ['Ann Lee', 'Rider 2', 'ann lee 2', 'Ann Lee 3']);
  const l = namesOf(['Maximiliane von Hohenfels', 'Maximiliane von Hohenfels', 'c', 'd', 'e', 'f', 'g']); assert.equal(l.length, 6); assert.ok(l.every((n) => n.length <= TURNS.NAME && n === n.trim())); assert.equal(new Set(l).size, 6);
});

test('one round: everybody rides once in the order they were put down, and the best time wins', () => {
  const T = game(['A', 'B', 'C'], 1); assert.equal(T.name, 'A');
  const a = T.put(60.5, [1]); assert.ok(a.took && !a.chased); assert.equal(wordsOf(a, fmtTime), 'A: 1:00.50. That is the time to beat.');
  const b = T.put(61.25, [2]); assert.ok(!b.took); assert.equal(wordsOf(b, fmtTime), 'B: 1:01.25. 0.75 s behind A.'); assert.deepEqual(T.lead.line, [1]);
  assert.equal(T.name, 'C'); const c = T.put(59, [3]); assert.equal(wordsOf(c, fmtTime), 'C: 0:59.00. 1.50 s faster than A, and into the lead!'); assert.deepEqual(T.lead, { i: 2, name: 'C', time: 59, line: [3] });
  assert.ok(T.over); assert.equal(T.who, -1); assert.equal(T.put(1), null); assert.equal(wonBy(T), 'C wins'); assert.deepEqual(T.table().map((r) => [r.name, r.place, r.gap]), [['C', 1, 0], ['A', 2, 1.5], ['B', 3, 2.25]]);
});

test('later rounds: the slowest first and the leader last; the best of your runs counts', () => {
  const T = game(['A', 'B', 'C', 'D'], 2); for (const t of [50, 0, 48, 52]) T.put(t); assert.equal(T.round, 1); assert.deepEqual(T.order.map((i) => T.names[i]), ['B', 'D', 'A', 'C']);
  assert.equal(wordsOf(T.put(55), fmtTime), 'B: 0:55.00. 7.00 s behind C.'); assert.equal(wordsOf(T.put(51), fmtTime), 'D: 0:51.00. 3.00 s behind C. Better than last time.'); assert.equal(wordsOf(T.put(0), fmtTime), 'No time for A this round.');
  assert.equal(wordsOf(T.put(47.5), fmtTime), 'C: 0:47.50. 0.50 s faster than before, and still in the lead.'); assert.ok(T.over); assert.deepEqual(T.table().map((r) => [r.name, r.best]), [['C', 47.5], ['A', 50], ['D', 51], ['B', 55]]); assert.deepEqual(T.runs, [[50, 0], [0, 55], [48, 47.5], [52, 51]]);
});

test('ties share the win, and a game nobody finished has no winner', () => {
  const T = game(['A', 'B', 'C'], 1); T.put(40); const b = T.put(40); assert.ok(!b.took); assert.equal(wordsOf(b, fmtTime), 'B: 0:40.00. Level with A!'); T.put(41); assert.deepEqual(T.table().map((r) => r.place), [1, 1, 3]); assert.equal(wonBy(T), 'A and B share the win');
  const N = game(['A', 'B'], 1); N.put(0); N.put(0); assert.equal(wonBy(N), 'Nobody got down in time'); assert.equal(N.lead, null);
});

test('one fresh start a turn, and everybody has it', () => {
  const T = game(['A', 'B'], 1); assert.ok(T.again()); assert.ok(!T.again()); T.put(30); assert.ok(T.again()); assert.ok(!T.again()); T.put(31); assert.ok(!T.again());
});

test('the table on the card: names are only text; six jerseys that exist and look different', () => {
  const T = game(['<b>x', 'B'], 1); const h = tableHtml(T, fmtTime); assert.ok(h.includes('&lt;b&gt;x') && !h.includes('<b>x')); assert.equal((h.match(/to come/g) || []).length, 2); T.put(0); assert.ok(tableHtml(T, fmtTime).includes('no time')); T.put(30); assert.ok(!tableHtml(T, fmtTime).includes('class="me"'));
  assert.equal(TURNS.KITS.length, TURNS.MAX); for (const [id, color] of TURNS.KITS) assert.equal(GEAR.jersey.find((j) => j.id === id).color, color);
  const rgb = TURNS.KITS.map(([, c]) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))); for (let i = 0; i < 6; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(...rgb[i].map((v, k) => v - rgb[j][k])) > 90, `${i} and ${j}`);
});

test('a turn is never yours: no best, no medal, no leaderboard, no ghost of your own line', () => {
  const src = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), fin = src.slice(src.indexOf('function finishRun(res)'), src.indexOf('function finishRun(res)') + 900); const at = fin.indexOf('if (run.turn)'); assert.ok(at > 0 && at < fin.indexOf('records.') && /turns\.done\([^;]*; [^;]*;? ?return; \}/.test(fin));
  assert.ok(src.includes('run.best = run.turn ? 0') && src.includes('run.ghostData = run.turn ? null'));
});
