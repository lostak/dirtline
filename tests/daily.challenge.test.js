// Daily challenge: the day's number and light, your log of times/tries/medals, pace against your previous
// dailies, the calendar month, the share text and the Daily panel's HTML. Every number checked exactly.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dayKey, dailySpot, dailyNumber, dailyOpen, dailyCondition, CONDITIONS, logDaily, cleanDailyLog, mergeDailyLog, pace,
  recentDailies, paceVsPrevious, monthGrid, shiftMonth, monthOf, fmtDay, fmtMonth, addDays, dailyShareText, DAILY_EPOCH, dailyStreak,
} from '../src/daily.js';
import { dailyPanelHtml, dailyResultHtml, dayResult, barOf, streakNote } from '../src/dailyview.js';
import { Progress } from '../src/progress.js';
import { FEATURED } from '../src/spots.js';
import { fmtTime } from '../src/runs.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

test('daily numbers count from the first daily; only days from then up to today can be ridden', () => {
  assert.equal(DAILY_EPOCH, '2026-12-11');
  assert.equal(dailyNumber('2026-12-11'), 1);
  assert.equal(dailyNumber('2026-12-18'), 8);
  assert.equal(dailyNumber('2027-01-01'), 22);
  assert.equal(dailyNumber('2028-12-11'), 732);          // 2027 (365) + 2028 leap year (366) + 1
  assert.equal(dailyNumber('2026-12-10'), 0);
  assert.equal(dailyNumber('2026-02-30'), 0);
  assert.equal(dailyNumber('junk'), 0);
  assert.equal(dailyOpen('2026-12-18', '2026-12-18'), true);
  assert.equal(dailyOpen('2026-12-11', '2026-12-18'), true);
  assert.equal(dailyOpen('2026-12-19', '2026-12-18'), false, "tomorrow's daily is never open early");
  assert.equal(dailyOpen('2026-12-10', '2026-12-18'), false);
  assert.equal(dailyOpen('2026-13-01', '2027-06-01'), false);
});

test("the day's light is the same for everyone, uses every preset, and never moves the day's park", () => {
  assert.deepEqual(dailyCondition('2026-12-18'), dailyCondition('2026-12-18'));
  assert.equal(dailyCondition('2026-12-18').id, 'golden');
  const seen = new Map();
  for (let i = 0; i < 60; i++) { const c = dailyCondition(addDays('2026-12-11', i)).id; seen.set(c, (seen.get(c) || 0) + 1); }
  assert.deepEqual([...seen.keys()].sort(), CONDITIONS.map((c) => c.id).sort());
  for (const n of seen.values()) assert.ok(n >= 8, `a light on only ${n} of 60 days`);
  for (const c of CONDITIONS) assert.ok(['day', 'golden', 'overcast', 'dusk'].includes(c.light), `${c.light} is a scene preset`);
  // the parks picked before conditions existed stay put
  assert.equal(dailySpot('2026-12-11', FEATURED).id, 'bigsky');
  assert.equal(dailySpot('2026-12-17', FEATURED).id, 'killington');
  assert.equal(dailySpot('2026-12-18', FEATURED).id, 'sunpeaks');
});

test('your log: best time, tries and medal on the day; later rides are practice and kept apart', () => {
  const log = {}, today = '2026-12-18';
  let r = logDaily(log, { day: today, today, time: 130.5, medal: 1, gold: 110, spot: 'sunpeaks', trail: 'Cedar Twist' });
  assert.deepEqual([r.best, r.prev, r.tries, r.late], [true, 0, 1, false]);
  r = logDaily(log, { day: today, today, time: 140, medal: 0, gold: 110 });
  assert.deepEqual([r.best, r.prev, r.tries], [false, 130.5, 2]);
  r = logDaily(log, { day: today, today, time: 118.25, medal: 2, gold: 110 });
  assert.deepEqual([r.best, r.prev, r.tries], [true, 130.5, 3]);
  assert.deepEqual(log[today], { spot: 'sunpeaks', trail: 'Cedar Twist', g: 110, t: 118.25, n: 3, m: 2 });
  // practice on a past day: never touches the on-day time or tries
  r = logDaily(log, { day: '2026-12-15', today, time: 99, medal: 3, gold: 100 });
  assert.equal(r.late, true);
  assert.deepEqual(log['2026-12-15'], { g: 100, lt: 99, lm: 3 });
  r = logDaily(log, { day: '2026-12-15', today, time: 105, medal: 2 });
  assert.deepEqual([r.best, r.prev, log['2026-12-15'].lt, log['2026-12-15'].lm], [false, 99, 99, 3]);
  assert.equal(logDaily(log, { day: today, today, time: 0 }), null);
  assert.equal(logDaily(log, { day: '2026-02-30', today, time: 50 }), null);
});

test('Progress: an on-day daily counts for the streak, practice does not; the log survives save, load and sync', () => {
  const store = mem(), p = new Progress(store);
  p.dailyRun({ day: '2026-12-18', today: '2026-12-18', time: 120, medal: 2, gold: 110, spot: 'sunpeaks', trail: 'Cedar Twist' });
  p.dailyRun({ day: '2026-12-14', today: '2026-12-18', time: 90, medal: 1, gold: 80, spot: 'x' });
  assert.deepEqual([...p.dailyDays], ['2026-12-18']);
  assert.equal(p.dailyDone, '2026-12-18');
  p.save(true);
  const q = new Progress(store);
  assert.deepEqual(q.dailyLog, { '2026-12-14': { g: 80, lt: 90, lm: 1, spot: 'x' }, '2026-12-18': { t: 120, n: 1, m: 2, g: 110, spot: 'sunpeaks', trail: 'Cedar Twist' } });
  // another device: a faster time and more tries on the 18th, a day this one never saw
  q.merge({ dailyLog: { '2026-12-18': { t: 101.5, n: 4, m: 3 }, '2026-12-17': { t: 77, n: 1 } }, dailyDays: ['2026-12-17'] });
  assert.deepEqual(q.dailyLog['2026-12-18'], { t: 101.5, n: 4, m: 3, g: 110, spot: 'sunpeaks', trail: 'Cedar Twist' });
  assert.deepEqual(q.dailyLog['2026-12-17'], { t: 77, n: 1 });
  assert.deepEqual([...q.dailyDays].sort(), ['2026-12-17', '2026-12-18']);
});

test('a broken or hostile log is cleaned on load', () => {
  const clean = cleanDailyLog({ junk: { t: 5 }, '2026-02-30': { t: 5 }, '2026-12-12': { t: -3, n: 2 }, '2026-12-13': { t: 'x' }, '2026-12-14': { t: 50, n: 0, m: 9, g: Infinity, spot: 7 }, '2026-12-15': null });
  assert.deepEqual(clean, { '2026-12-14': { t: 50, n: 1 } });
  assert.deepEqual(cleanDailyLog(null), {});
  const many = {}; for (let i = 0; i < 450; i++) many[addDays('2026-01-01', i)] = { t: 60, n: 1 };
  const kept = Object.keys(cleanDailyLog(many));
  assert.equal(kept.length, 400); assert.equal(kept[0], addDays('2026-01-01', 50));
  assert.deepEqual(mergeDailyLog({ '2026-12-12': { t: 60, n: 1, lt: 50 } }, { '2026-12-12': { t: 70, n: 3, lt: 40, m: 1 } }), { '2026-12-12': { t: 60, n: 3, lt: 40, m: 1 } });
});

test('pace against gold, and against your previous dailies', () => {
  assert.equal(pace(100, 90), 90);
  assert.equal(pace(80, 100), 125);
  assert.equal(pace(120, 110), 91.7);
  assert.equal(pace(1, 100), 200, 'capped at twice gold pace');
  assert.equal(pace(0, 100), 0); assert.equal(pace(100, 0), 0);
  const log = { '2026-12-12': { t: 100, g: 90 }, '2026-12-14': { t: 100, g: 80 }, '2026-12-15': { lt: 50, g: 80 }, '2026-12-17': { t: 50, g: 50 }, '2026-12-18': { t: 100, g: 95 } };
  // previous 7 dailies (Dec 11-17) finished on the day: 90, 80, 100 -> avg 90; today 95
  assert.deepEqual(paceVsPrevious(log, '2026-12-18'), { now: 95, avg: 90, days: 3, better: 2, diff: 5 });
  assert.deepEqual(paceVsPrevious({}, '2026-12-18'), { now: 0, avg: 0, days: 0, better: 0, diff: 0 });
  const r = recentDailies(log, '2026-12-18', 9);
  assert.deepEqual(r.map((x) => x.day), ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']);
  assert.deepEqual(r.map((x) => x.open), [false, true, true, true, true, true, true, true, true]);
  assert.deepEqual(r.map((x) => x.done), [false, false, true, false, true, false, false, true, true]);
  assert.deepEqual(r.map((x) => x.late), [false, false, false, false, false, true, false, false, false]);
  assert.deepEqual(r.map((x) => x.pace), [0, 0, 90, 0, 80, 0, 0, 100, 95]);
  assert.equal(barOf(0), 0); assert.equal(barOf(60), 0.08); assert.equal(barOf(85), 0.5); assert.equal(barOf(110), 1); assert.equal(barOf(160), 1);
});

test('the calendar month: Monday first, whole weeks, today, future and before-the-first-daily marked', () => {
  const dec = monthGrid('2026-12', '2026-12-18');
  assert.equal(dec.length, 5);
  for (const w of dec) assert.equal(w.length, 7);
  const cells = dec.flat();
  assert.equal(cells[0].day, '2026-11-30'); assert.equal(new Date(cells[0].day + 'T00:00:00Z').getUTCDay(), 1, 'starts on a Monday');
  assert.equal(cells[34].day, '2027-01-03');
  for (let i = 1; i < cells.length; i++) assert.equal(cells[i].day, addDays(cells[i - 1].day, 1));
  assert.equal(cells.filter((c) => c.inMonth).length, 31);
  assert.deepEqual(cells.filter((c) => c.today).map((c) => c.day), ['2026-12-18']);
  assert.equal(cells.filter((c) => c.inMonth && c.future).length, 13);
  assert.equal(cells.filter((c) => c.inMonth && c.before).length, 10);
  assert.equal(cells.find((c) => c.day === '2026-12-11').num, 1);
  const feb = monthGrid('2027-02', '2027-03-01');   // Feb 1 2027 is a Monday, 28 days: exactly four weeks
  assert.equal(feb.length, 4); assert.equal(feb[0][0].day, '2027-02-01'); assert.equal(feb[3][6].day, '2027-02-28');
  assert.equal(shiftMonth('2026-12', 1), '2027-01'); assert.equal(shiftMonth('2026-01', -1), '2025-12'); assert.equal(shiftMonth('2026-12', -12), '2025-12');
  assert.equal(monthOf('2026-12-18'), '2026-12');
  assert.equal(fmtDay('2026-12-18'), 'Fri Dec 18'); assert.equal(fmtMonth('2027-02'), 'February 2027');
});

test('the share text: number, place, light, time, medal, tries, streak and a week of squares', () => {
  const log = { '2026-12-12': { t: 1, m: 3 }, '2026-12-13': { t: 1, m: 2 }, '2026-12-14': { lt: 1 }, '2026-12-16': { t: 1, m: 1 }, '2026-12-17': { t: 1 }, '2026-12-18': { t: 118.25, m: 2, n: 3 } };
  const text = dailyShareText({ day: '2026-12-18', place: 'Sun Peaks Bike Park', trail: 'Cedar Twist', cond: dailyCondition('2026-12-18'), time: 118.25, medal: 2, tries: 3, streak: 3, log, url: 'https://x.test/?d=2026-12-18', fmt: fmtTime });
  assert.equal(text, [
    'Dirtline Daily #8 · Fri Dec 18',
    'Sun Peaks Bike Park · Cedar Twist · 🌅 Golden hour',
    '⏱ 1:58.25 🥈 Silver · 3 tries',
    '🔥 3-day streak',
    '🟨⬜⬛⬛🟫🟩⬜',
    'https://x.test/?d=2026-12-18',
  ].join('\n'));
  // the second daily: only the days that had a daily get a square; a practice run says so, with no streak or squares
  assert.equal(dailyShareText({ day: '2026-12-12', place: 'P', time: 61, log, fmt: fmtTime }), 'Dirtline Daily #2 · Sat Dec 12\nP\n⏱ 1:01.00\n⬛🟨');
  assert.equal(dailyShareText({ day: '2026-12-13', place: 'P', time: 61, streak: 2, log, fmt: fmtTime }).split('\n').slice(3).join('|'), '🔥 2-day streak|⬛🟨⬜');
  assert.equal(dailyShareText({ day: '2026-12-14', today: '2026-12-18', place: 'P', time: 61, streak: 5, log, fmt: fmtTime }), 'Dirtline Daily #4 · Mon Dec 14 (practice)\nP\n⏱ 1:01.00');
});

test('the Daily panel shows today, your streak and pace, 14 bars, the month and the chosen day', () => {
  const log = { '2026-12-12': { t: 95, n: 1, m: 3, g: 100, trail: 'Gold Line' }, '2026-12-13': { t: 121.5, n: 2, m: 2, g: 105 }, '2026-12-14': { lt: 80 }, '2026-12-17': { t: 200, n: 1, g: 120 } };
  const html = dailyPanelHtml({ today: '2026-12-18', log, dailyDays: ['2026-12-12', '2026-12-13', '2026-12-16', '2026-12-17'], spots: FEATURED, hoursLeft: 12, fmt: fmtTime, sel: '2026-12-13' });
  assert.match(html, /Daily #8 · Fri Dec 18 · new in 12 h/);
  assert.match(html, /Sun Peaks Bike Park/);
  assert.match(html, /🌅 Golden hour/);
  assert.match(html, /Not ridden yet today/);
  assert.match(html, /🔥 2 days/);
  // pace of the last dailies before today: 12th 105.3, 13th 86.4, 17th 60 -> 83.9
  assert.match(html, /Your last 3 dailies: 83\.9%/);
  assert.equal((html.match(/class="dbar[ "]/g) || []).length, 14);
  assert.match(html, /class="dbar m3" data-day="2026-12-12"[^>]*><span class="bt"><i style="height:91%">/);   // 105.3% of gold -> (105.3-60)/50
  assert.match(html, /class="dbar m2" data-day="2026-12-13"[^>]*><span class="bt"><i style="height:53%">/);   // 86.4% of gold -> (86.4-60)/50
  assert.match(html, /class="dbar m0" data-day="2026-12-17"[^>]*><span class="bt"><i style="height:8%">/);
  assert.equal((html.match(/class="dcell/g) || []).length, 35);
  assert.equal((html.match(/class="dcell[^"]*" data-day="[^"]*" disabled/g) || []).length, 10 + 1 + 13 + 3, 'before the first daily, Nov 30 and the future are closed');
  assert.match(html, /class="dcell sel done m2" data-day="2026-12-13"/);
  assert.match(html, /class="dcell late" data-day="2026-12-14"/);
  assert.match(html, /class="dcell today" data-day="2026-12-18"/);
  assert.match(html, /data-mon="2026-11"[^>]*disabled/, 'no month before the first daily');
  assert.match(html, /data-mon="2027-01"[^>]*disabled/, 'no month after this one');
  assert.match(html, new RegExp(`Daily #3 · Sun Dec 13</small><b>${dailySpot('2026-12-13', FEATURED).name}`));
  assert.match(html, /2:01\.50 · Silver · 2 tries/);
  assert.match(html, /data-ride="2026-12-13">Ride it as practice/);
  assert.equal(dayResult({ t: 60, n: 1, lt: 55 }, fmtTime), '1:00.00 · practice 0:55.00');
  // a day you can't ride yet falls back to today
  assert.match(dailyPanelHtml({ today: '2026-12-18', log: {}, spots: FEATURED, hoursLeft: 0, fmt: fmtTime, sel: '2026-12-25' }), /Daily #8 · Fri Dec 18 · today/);
});

test('the result card strip: first run, a new best, practice, and a week of squares', () => {
  const log = { '2026-12-16': { t: 100, m: 1, g: 90 }, '2026-12-18': { t: 95, n: 2, m: 2, g: 95 } };
  const html = dailyResultHtml({ day: '2026-12-18', today: '2026-12-18', log, dailyDays: ['2026-12-16', '2026-12-17', '2026-12-18'], time: 95, best: true, tries: 2, fmt: fmtTime });
  assert.match(html, /Try 2 · new best today · 🔥 3-day streak/);
  assert.match(html, /100% of gold pace · \+10\.0 vs your last daily/);
  assert.deepEqual([...html.matchAll(/<i class="([^"]*)"/g)].map((m) => m[1]), ['miss', 'miss', 'miss', 'miss', 'm1', 'miss', 'm2 now']);
  assert.match(dailyResultHtml({ day: '2026-12-18', today: '2026-12-18', log, time: 99, best: false, tries: 3, fmt: fmtTime }), /Try 3 · today&#39;s best 1:35\.00/);
  assert.match(dailyResultHtml({ day: '2026-12-18', today: '2026-12-18', log, time: 95, best: true, tries: 1, fmt: fmtTime }), /First run today/);
  const late = dailyResultHtml({ day: '2026-12-12', today: '2026-12-18', log: { '2026-12-12': { lt: 70 } }, time: 70, fmt: fmtTime });
  assert.match(late, /Practice on Daily #2 · Sat Dec 12 · best 1:10\.00/);
  assert.doesNotMatch(late, /gold pace/);
  assert.equal(dayKey(new Date('2026-12-18T23:59:59Z')), '2026-12-18');
});

test('the daily card: a streak today hasn\'t kept yet says so, and how long is left near the end', () => {
  const at = (log, h) => streakNote(dailyStreak(log, '2026-12-25'), h);
  const kept = ['2026-12-23', '2026-12-24', '2026-12-25'], open = kept.slice(0, 2);
  assert.equal(at(kept, 2), '🔥 3 days');
  assert.equal(at(open, 14), '🔥 2 days, ride today to keep it');
  assert.equal(at(open, 6), '🔥 2 days, ride today to keep it');
  assert.equal(at(open, 5), '🔥 2 days, 5 h left to keep it');
  assert.equal(at(open, 0), '🔥 2 days, under an hour left to keep it');
  assert.equal(at(['2026-12-24'], 14), '🔥 1 day, ride today to keep it');
  assert.equal(at(['2026-12-22', '2026-12-23'], 14), '', 'a streak that is already gone');
  assert.equal(at([], 14), '');
});
