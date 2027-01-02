// The weekly cup (src/cup.js): the same mountain and stages for everybody, your times and their sum, the table of all riders, what is kept
// and merged, and what is written about it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CUP, weekOf, cupNumber, cupOpen, cupLeft, cupSpot, cupCondition, cupStages, stageBoard, logCup, sumTimes, cleanCups, mergeCups, cupsRidden, nextStage, cupTable, cupShown, leftText, stagesHtml, tableHtml, cupText } from '../src/cup.js';
import { addDays, dailySpot, CONDITIONS } from '../src/daily.js';
import { FEATURED } from '../src/spots.js';
import { Progress } from '../src/progress.js';
import { parseArea } from '../src/trails.js';
import { makeFrame, unpackPark } from '../src/geo.js';
import { mergeRoutes, listRoutes, fmtTime } from '../src/runs.js';

const W = CUP.FROM, WEEKS = Array.from({ length: 60 }, (_, i) => addDays(W, i * 7)), parks = FEATURED.filter((s) => s.kind === 'park');
const read = (id) => { const j = unpackPark(JSON.parse(readFileSync(new URL(`../data/trails/${id}.json`, import.meta.url), 'utf8'))); return listRoutes(mergeRoutes(parseArea(j.elements, makeFrame(j.lat, j.lon)).trails), null, null, j.drops); };

test('a week is Monday to Sunday, and only this one can be ridden', () => {
  assert.equal(new Date(W).getUTCDay(), 1); for (const [d, w] of [['2026-12-28', W], ['2027-01-03', W], ['2027-01-04', '2027-01-04'], ['2027-03-01', '2027-03-01'], ['2027-02-28', '2027-02-22']]) assert.equal(weekOf(d), w);
  assert.deepEqual([cupNumber(W), cupNumber('2027-01-04'), cupNumber('2027-12-27'), cupNumber('2027-01-05'), cupNumber('2026-12-21'), cupNumber('x')], [1, 2, 53, 0, 0, 0]);
  assert.equal(cupOpen(W, '2027-01-03'), true); assert.equal(cupOpen(W, '2027-01-04'), false); assert.equal(cupOpen('2027-01-04', '2027-01-03'), false); assert.equal(cupOpen('2027-01-05', '2027-01-05'), false);
  assert.equal(cupLeft(Date.parse('2027-01-03T23:00:00Z')), 36e5); assert.equal(cupLeft(Date.parse('2026-12-28T00:00:00Z')), 7 * 864e5); assert.deepEqual([7 * 864e5, 50 * 36e5, 47 * 36e5, 36e5, 100].map(leftText), ['7 days left', '2 days left', '47 h left', '1 h left', 'under an hour left']);
});
test('the mountain: none again within ten weeks, never that week\'s daily, and a new park changes no week before it came', () => {
  const picks = WEEKS.map((w) => cupSpot(w, FEATURED).id); picks.forEach((p, i) => { assert.ok(!picks.slice(Math.max(0, i - CUP.AGAIN), i).includes(p), `${p} again in week ${i + 1}`); assert.ok(!Array.from({ length: 7 }, (_, d) => dailySpot(addDays(WEEKS[i], d), FEATURED).id).includes(p)); assert.ok(!CUP.NOT.includes(p)); });
  assert.ok(new Set(picks).size > 25, `${new Set(picks).size} mountains in 60 weeks`); assert.deepEqual(WEEKS.map((w) => cupSpot(w, [...FEATURED].reverse()).id), picks, 'however they are listed');
  const more = [...FEATURED, { id: 'aaa-new', kind: 'park', added: WEEKS[20] }]; assert.deepEqual(WEEKS.slice(0, 20).map((w) => cupSpot(w, more).id), picks.slice(0, 20));
  assert.equal(cupSpot('2027-01-05', FEATURED), null); assert.deepEqual([...new Set(WEEKS.map((w) => cupCondition(w).id))].sort(), CONDITIONS.map((c) => c.id).sort());
});
test('the stages: three different proper trails at every park but the ones left out, whatever order they come in', () => {
  const none = []; for (const p of parks) {
    const L = read(p.id), on = p.added > W ? weekOf(p.added) : W, s = cupStages(on, L); if (!s) { none.push(p.id); continue; } if (CUP.NOT.includes(p.id)) assert.fail(`${p.id} has three now`);
    assert.equal(new Set(s.map((r) => r.name)).size, 3); for (const r of s) { assert.ok(r.kind === 'mtb' && r.len >= 250 && r.len <= CUP.LONG && (r.fall ?? r.drop) >= 12, `${p.id} ${r.name}`); assert.ok(!/\b(climb|uphill|walkway)\b/i.test(r.name), r.name); }
    const d = (r) => (r.diff >= 0 ? r.diff : 1); assert.ok(d(s[0]) <= d(s[1]) && d(s[1]) <= d(s[2])); assert.deepEqual(cupStages(on, [...L].reverse()).map((r) => r.name), s.map((r) => r.name));
  }
  assert.deepEqual(none.sort(), [...CUP.NOT].sort());
  assert.deepEqual(['2026-12-28', '2027-01-04'].map((w) => cupSpot(w, FEATURED).id), ['snowshoe', 'livigno'], 'the weeks before Châtel came in are as they were'); assert.ok(Array.from({ length: 200 }, (_, i) => cupSpot(new Date(Date.UTC(2027, 0, 11) + i * 6048e5).toISOString().slice(0, 10), FEATURED).id).includes('chatel'));
  const R = (name, len, fall, o) => ({ kind: 'mtb', name, len, fall, diff: 1, id: name, ...o }); assert.equal(cupStages(W, [R('A', 900, 90), R('B', 900, 90), R('Old Climb', 900, 90)]), null, 'no way up');
  assert.deepEqual(cupStages(W, [R('A', 900, 90), R('B', 900, 90), R('B', 1200, 90), R('C', 500, 35), R('D', 300, 13)]).map((r) => [r.name, r.len]), [['C', 500], ['A', 900], ['B', 1200]], 'the best descents there are, the longer of one name');
  const many = Array.from({ length: 12 }, (_, i) => R(`T${i}`, 900 + i, 90)); assert.ok(new Set(WEEKS.slice(0, 10).map((w) => cupStages(w, many).map((r) => r.name).join())).size > 7, 'other ones another week');
});
test('your times: the best of every stage, and their sum once you have all three', () => {
  const log = {}; let g = logCup(log, { week: W, i: 1, time: 80, spot: 'snowshoe', names: ['a', 'b', 'c'] }); assert.deepEqual([g.best, g.prev, g.total, g.done, g.first], [true, 0, 0, 1, false]); assert.equal(nextStage(g.entry.t, 1), 2); assert.equal(nextStage(g.entry.t), 0);
  logCup(log, { week: W, i: 0, time: 60.5 }); g = logCup(log, { week: W, i: 2, time: 100.25 }); assert.deepEqual([g.total, g.done, g.first], [240.75, 3, true]); assert.equal(nextStage(g.entry.t, 2), null);
  g = logCup(log, { week: W, i: 1, time: 90 }); assert.deepEqual([g.best, g.prev, g.total, g.first], [false, 80, 240.75, false]); g = logCup(log, { week: W, i: 1, time: 70 }); assert.deepEqual([g.best, g.total], [true, 230.75]); assert.equal(log[W].r, 5); assert.deepEqual(log[W].n, ['a', 'b', 'c']);
  for (const bad of [{ week: '2027-01-05', i: 0, time: 9 }, { week: W, i: 3, time: 9 }, { week: W, i: 0, time: 0 }, { week: W, i: 0, time: NaN }]) assert.equal(logCup(log, bad), null); assert.equal(nextStage(null), 0); assert.equal(cupsRidden(log), 1);
  const other = { [W]: { t: [70, 60, 0], n: [], r: 9 }, '2027-01-04': { t: [50, 0, 0], n: ['x', 'y', 'z'], r: 1 } }, m = mergeCups(log, other); assert.deepEqual(m[W].t, [60.5, 60, 100.25]); assert.equal(m[W].r, 9); assert.deepEqual(m['2027-01-04'].t, [50, 0, 0]); assert.deepEqual(mergeCups(other, log)[W].t, m[W].t);
  assert.deepEqual(cleanCups({ x: 1, '2027-01-05': { t: [1, 1, 1] }, [W]: { t: ['a', -4, 1e9] }, '2027-01-04': { t: [5], r: 'x' } }), { '2027-01-04': { t: [5, 0, 0], n: [], r: 1, spot: '' } }); assert.deepEqual(cleanCups(null), {});
  assert.equal(Object.keys(cleanCups(Object.fromEntries(Array.from({ length: 90 }, (_, i) => [addDays(W, i * 7), { t: [9, 9, 9], r: 3 }])))).length, CUP.KEEP);
});
test('three times as the card shows them make the total under them, in the log and in the table, whatever is behind the hundredths', () => {
  const cs = (t) => t.split(':').reduce((m, s) => m * 60 + Number(s), 0); for (const t of [[250.026, 260.026, 270.026], [59.996, 61.114, 72.226], [80.005, 90.0149, 100.0049]]) { const shown = Math.round(t.reduce((a, v) => a + cs(fmtTime(v)), 0) * 100) / 100; assert.equal(cs(fmtTime(sumTimes(t))), shown); assert.equal(cupTable([[], [], []], 'Me', t)[0].total, sumTimes(t)); const log = {}; let g; t.forEach((time, i) => { g = logCup(log, { week: W, i, time }); }); assert.equal(g.total, sumTimes(t)); }
  assert.notEqual(fmtTime(250.026 + 260.026 + 270.026), fmtTime(sumTimes([250.026, 260.026, 270.026])), 'as it was: a hundredth too much');
});
test('the table: who has three stages first, by their sum; you stand in it with what the boards have not heard yet', () => {
  const b = (...r) => r.map(([rider, secs]) => ({ rider, secs })), boards = [b(['Ann', 60], ['Ben', 62], ['Cat', 50]), b(['Ben', 70], ['Ann', 75]), b(['Ann', 90], ['Ben', 89], ['Cat', 80])];
  const T = cupTable(boards, 'Me', [61, 71, 88]); assert.deepEqual(T.map((r) => [r.place, r.rider, r.n, r.total, r.you]), [[1, 'Me', 3, 220, true], [2, 'Ben', 3, 221, false], [3, 'Ann', 3, 225, false], [4, 'Cat', 2, 130, false]]);
  assert.deepEqual(cupTable(boards, 'Cat', [49, 0, 0]).map((r) => [r.rider, r.total]), [['Ben', 221], ['Ann', 225], ['Cat', 129]]); assert.deepEqual(cupTable([[], [], []]), []); assert.deepEqual(cupTable([null, [], []], 'Me', [5, 0, 0]).map((r) => r.n), [1]);
  const many = cupTable([Array.from({ length: 20 }, (_, i) => ({ rider: `R${i}`, secs: 10 + i })), [], []], 'R15', null); assert.deepEqual(cupShown(many).map((r) => r.place), [1, 2, 3, 4, 5, 16]);
  assert.match(tableHtml(T, fmtTime), /class="me"><span class="n">1<\/span><span class="who">Me<\/span><span class="t">3:40\.00</); assert.match(tableHtml(T, fmtTime), /2 of 3/); assert.match(tableHtml([], fmtTime), /Be the first/); assert.match(tableHtml(cupTable([b(['<b>', 9]), [], []]), fmtTime), /&lt;b&gt;/);
});
test('what is written: the stages, the sum, and what a friend gets; the board names fit the server\'s rules', () => {
  const e = { t: [60.5, 0, 100], n: ['One', 'Two & a half', 'Three'], r: 2 }, h = stagesHtml(e, fmtTime, 2); assert.match(h, /One.*1:00\.50/); assert.match(h, /Two &amp; a half<\/span><b>–/); assert.match(h, /class="now in"><small>3/); assert.match(h, /2 of 3 ridden/); assert.match(stagesHtml({ ...e, t: [60, 70, 80] }, fmtTime), /Your total<\/span><b>3:30\.00/); assert.match(stagesHtml(null, fmtTime), /Stage 1.*0 of 3 ridden/);
  assert.equal(cupText({ week: W, place: 'Snowshoe', e: { t: [60, 70, 80] }, fmt: fmtTime, url: 'U', pos: 4, of: 20 }), 'Dirtline weekly cup #1 · Snowshoe\nThree stages in 3:30.00 · #4 of 20\nBeat me: U'); assert.match(cupText({ week: W, place: 'S', e, fmt: fmtTime, url: 'U' }), /2 of 3 stages ridden/);
  for (let i = 0; i < 3; i++) { const [p, r] = stageBoard(W, i); assert.ok(p.length >= 3 && p.length <= 40 && r.length <= 120); } assert.equal(new Set([0, 1, 2].map((i) => stageBoard(W, i).join())).size, 3);
});
test('it goes into your numbers, and survives being saved', () => {
  const m = new Map(), store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }, p = new Progress(store); for (const i of [0, 1]) assert.deepEqual(p.cupRun({ week: W, i, time: 50 }).won, [], 'not yet'); assert.deepEqual(p.cupRun({ week: W, i: 2, time: 50, spot: 'snowshoe' }).won.map((a) => a.id).filter(Boolean), ['cup1']); p.cupRun({ week: W, i: 2, time: 40 }); assert.equal(p.stats.cups, 1); p.save(true);
  const q = new Progress(store); assert.deepEqual(q.cups[W].t, [50, 50, 40]); q.merge({ cups: { [W]: { t: [45, 60, 60], r: 1 } } }); assert.deepEqual(q.cups[W].t, [45, 50, 40]);
});
