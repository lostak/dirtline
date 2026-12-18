// Garage streak + medals (#44), round 2 (Dec 18 2026): daily streaks over leap days, long runs, ties and
// junk save data; the record strip's every text branch; medals as saved, merged and counted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Progress, ACH } from '../src/progress.js';
import { dailyStreak, dayKey } from '../src/daily.js';
import { garageRecord } from '../src/profile.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };
const run = (from, n) => Array.from({ length: n }, (_, i) => new Date(Date.parse(from + 'T00:00:00Z') + i * 864e5).toISOString().slice(0, 10));

test('streak over leap days: 2028 has 29 Feb, 2027 does not', () => {
  assert.deepEqual(dailyStreak(['2028-02-28', '2028-02-29', '2028-03-01'], '2028-03-01'), { current: 3, best: 3, doneToday: true });
  assert.deepEqual(dailyStreak(['2028-02-28', '2028-03-01'], '2028-03-01'), { current: 1, best: 1, doneToday: true }, 'skipping 29 Feb breaks it');
  assert.deepEqual(dailyStreak(['2027-02-28', '2027-03-01'], '2027-03-01'), { current: 2, best: 2, doneToday: true });
  assert.deepEqual(run('2028-02-27', 4), ['2028-02-27', '2028-02-28', '2028-02-29', '2028-03-01']);
});

test('streak: best of several runs, ties, duplicates, a Set, unsorted input', () => {
  const days = [...run('2026-10-01', 5), ...run('2026-11-01', 9), ...run('2026-12-10', 4)].reverse();
  assert.deepEqual(dailyStreak(days, '2026-12-13'), { current: 4, best: 9, doneToday: true });
  assert.deepEqual(dailyStreak(new Set(days), '2026-12-14'), { current: 4, best: 9, doneToday: false });
  assert.deepEqual(dailyStreak([...run('2026-01-01', 3), ...run('2026-02-01', 3)], '2026-06-01'), { current: 0, best: 3, doneToday: false });
  assert.deepEqual(dailyStreak(['2026-12-17', '2026-12-17', '2026-12-17'], '2026-12-17'), { current: 1, best: 1, doneToday: true });
  assert.deepEqual(dailyStreak(null, '2026-12-17'), { current: 0, best: 0, doneToday: false });
  // a day "in the future" (clock skew on another device) counts toward best, not today's run
  assert.deepEqual(dailyStreak(['2026-12-20'], '2026-12-18'), { current: 0, best: 1, doneToday: false });
});

test('a year-plus streak across a leap year counts every day', () => {
  const days = run('2027-12-01', 400);
  // 31 days of Dec 2027 + 366 of 2028 = 397 → index 397 is 1 Jan 2029, index 399 is 3 Jan
  assert.equal(days[399], '2029-01-03');
  assert.deepEqual(dailyStreak(days, '2029-01-03'), { current: 400, best: 400, doneToday: true });
  assert.deepEqual(dailyStreak(days, '2029-01-04'), { current: 400, best: 400, doneToday: false });
  assert.deepEqual(dailyStreak(days, '2029-01-05'), { current: 0, best: 400, doneToday: false });
});

test('junk days in a save never crash the Garage and never count (regression)', () => {
  // '2026-13-45' used to throw "Invalid time value"; '2026-02-30' rolled over and counted as a day
  const junk = ['2026-13-45', '2026-00-10', '2026-02-30', '2027-02-29', '2026-12-32', 'junk', '', null, undefined, 20261217, '2026-12-17T00:00:00Z'];
  assert.deepEqual(dailyStreak(junk, '2026-12-18'), { current: 0, best: 0, doneToday: false });
  assert.deepEqual(dailyStreak([...junk, '2026-12-16', '2026-12-17'], '2026-12-18'), { current: 2, best: 2, doneToday: false });
  const p = new Progress(mem());
  p.merge({ dailyDays: ['2026-13-45', '2026-12-17'] });
  assert.equal(garageRecord(p, '2026-12-18').streak, '1 day');
});

test('streaks run on UTC days whatever the machine time zone', () => {
  const tz = process.env.TZ;
  const days = run('2026-12-01', 18);
  try {
    for (const zone of ['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati', 'Asia/Kolkata', 'America/St_Johns']) {
      process.env.TZ = zone;
      assert.deepEqual(dailyStreak(days, '2026-12-18'), { current: 18, best: 18, doneToday: true }, zone);
      assert.equal(dayKey(new Date('2026-12-18T23:30:00Z')), '2026-12-18', zone);
      assert.equal(dayKey(new Date('2026-12-19T00:30:00Z')), '2026-12-19', zone);
    }
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});

test('Garage record strip: every streak line', () => {
  const p = new Progress(mem());
  for (const d of [...run('2026-11-01', 9), ...run('2026-12-15', 3)]) p.dailyFinished(d);
  const r = (today) => { const x = garageRecord(p, today); return [x.streak, x.sub, x.current, x.best]; };
  assert.deepEqual(r('2026-12-18'), ['3 days', 'Ride today to keep it · best 9 days', 3, 9]);
  p.dailyFinished('2026-12-18');
  assert.deepEqual(r('2026-12-18'), ['4 days', 'Best 9 days', 4, 9]);
  assert.deepEqual(r('2026-12-21'), ['None yet', "Finish today's daily trail to start one · best 9 days", 0, 9]);
  const one = new Progress(mem()); one.dailyFinished('2026-12-17');
  assert.deepEqual([garageRecord(one, '2026-12-18').streak, garageRecord(one, '2026-12-18').sub], ['1 day', 'Ride today to keep it · best 1 day']);
});

test('Garage record strip: medal line and counts', () => {
  const p = new Progress(mem());
  p.medals = { a: 3, b: 3, c: 3, d: 2, e: 1 };
  const x = garageRecord(p, '2026-12-18');
  assert.deepEqual([x.medalText, x.medalSub, x.medals], ['3 gold · 1 silver · 1 bronze', 'On 5 trails', { gold: 3, silver: 1, bronze: 1 }]);
  assert.deepEqual(['medals', 'silvers', 'golds'].map((k) => p.value(k)), [5, 4, 3], 'silvers counts silver or better');
});

test('saved medals are cleaned on load: only 1..3 kept, fractions floored', () => {
  const store = mem();
  store.setItem('dirtline:progress', JSON.stringify({ v: 1, medals: { a: 0, b: 4, c: 'x', d: 2.7, e: '3', f: -1, g: null, h: 1 } }));
  const p = new Progress(store);
  assert.deepEqual(p.medals, { d: 2, e: 3, h: 1 });
  assert.deepEqual(p.medalCounts(), { gold: 1, silver: 1, bronze: 1 });
  assert.equal(p.xp, 20 + 40 + 80, 'medal XP: bronze 20, silver 40, gold 80');
});

test('finished runs: medal 0 or no trail key leaves no medal; a better medal upgrades', () => {
  const p = new Progress(mem());
  p.finished({ trailKey: 'a', medal: 0 });
  p.finished({ medal: 3 });
  assert.deepEqual(p.medals, {});
  p.finished({ trailKey: 'a', medal: 1 }); p.finished({ trailKey: 'a', medal: 2 }); p.finished({ trailKey: 'a', medal: 1 });
  assert.deepEqual(p.medals, { a: 2 });
  assert.equal(p.stats.runs, 5);
});

test('medal achievements unlock exactly at 1 / 25 medals and 1 / 10 golds', () => {
  const ids = (p) => Object.keys(p.unlocked).filter((id) => ['medal1', 'gold1', 'medals25', 'gold10'].includes(id)).sort();
  const p = new Progress(mem());
  p.merge({ medals: Object.fromEntries(Array.from({ length: 24 }, (_, i) => ['t' + i, i < 9 ? 3 : 1])) });
  assert.deepEqual(ids(p), ['gold1', 'medal1']);
  p.merge({ medals: { t9: 3 } });
  assert.deepEqual(ids(p), ['gold1', 'gold10', 'medal1']);
  p.merge({ medals: { t24: 1 } });
  assert.deepEqual(ids(p), ['gold1', 'gold10', 'medal1', 'medals25']);
  assert.ok(p.has('jersey', 'medal') && p.has('frame', 'trophy'));
  for (const id of ['medal1', 'gold1', 'medals25', 'gold10']) assert.ok(ACH.some((a) => a.id === id && a.group === 'Medals'), id);
});

test('daily days: saved sorted, last 400 kept, older dailyDone never replaces a newer one', () => {
  const store = mem();
  const p = new Progress(store);
  p.dailyFinished(''); p.dailyFinished(null);
  assert.equal(p.dailyDays.size, 0);
  const days = run('2025-10-01', 450);
  for (const d of [...days].reverse()) p.dailyFinished(d);
  const j = p.toJSON();
  assert.equal(j.dailyDays.length, 400);
  assert.deepEqual([j.dailyDays[0], j.dailyDays[399]], [days[50], days[449]]);
  assert.equal(j.dailyDone, days[0], 'dailyDone is the last call, as main.js makes it');
  p.dailyFinished(days[449]);
  p.save(true);
  const q = new Progress(store);
  assert.deepEqual(dailyStreak(q.dailyDays, days[449]), { current: 400, best: 400, doneToday: true });
  q.merge({ dailyDone: '2020-01-01' });
  assert.equal(q.dailyDone, days[449]);
  assert.ok(q.dailyDays.has('2020-01-01'));
});

test('three finished daily trails earn Daily rider, ten earn Habit forming', () => {
  const p = new Progress(mem());
  const got = [];
  for (let i = 0; i < 10; i++) got.push(...p.finished({ trailKey: 'd' + i, daily: true }).map((a) => a.id));
  assert.ok(got.indexOf('daily1') >= 0 && got.indexOf('daily2') > got.indexOf('daily1'));
  assert.equal(p.stats.daily, 10);
  assert.ok(p.has('helmet', 'sunrise') && p.has('frame', 'dawn'));
});
