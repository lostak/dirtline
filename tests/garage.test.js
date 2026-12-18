import test from 'node:test';
import assert from 'node:assert/strict';
import { Progress } from '../src/progress.js';
import { dailyStreak } from '../src/daily.js';
import { garageRecord } from '../src/profile.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };

test('daily streak: consecutive UTC days ending today, alive until today is missed', () => {
  const days = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-15', '2026-12-16', '2026-12-17'];
  assert.deepEqual(dailyStreak(days, '2026-12-17'), { current: 3, best: 3, doneToday: true });
  // today not ridden yet: yesterday's run still counts
  assert.deepEqual(dailyStreak(days, '2026-12-18'), { current: 3, best: 3, doneToday: false });
  // missed a whole day: streak over, best stays
  assert.deepEqual(dailyStreak(days, '2026-12-19'), { current: 0, best: 3, doneToday: false });
  assert.deepEqual(dailyStreak(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-18'], '2026-12-18'), { current: 1, best: 5, doneToday: true });
});

test('daily streak crosses month and year ends, ignores junk and order', () => {
  assert.equal(dailyStreak(['2027-01-01', '2026-12-31', '2026-12-30', 'junk', null], '2027-01-01').current, 3);
  assert.equal(dailyStreak(['2026-03-01', '2026-02-28'], '2026-03-01').current, 2);
  assert.deepEqual(dailyStreak([], '2026-12-18'), { current: 0, best: 0, doneToday: false });
});

test('progress keeps every daily day: saved, reloaded, seeded from older saves, merged from an account', () => {
  const store = mem();
  const p = new Progress(store);
  p.dailyFinished('2026-12-16'); p.dailyFinished('2026-12-17');
  p.save(true);
  const q = new Progress(store);
  assert.deepEqual([...q.dailyDays].sort(), ['2026-12-16', '2026-12-17']);
  assert.equal(q.dailyDone, '2026-12-17');
  // an older save had only dailyDone
  const old = mem(); old.setItem(new Progress(mem()).key, JSON.stringify({ v: 1, dailyDone: '2026-12-15' }));
  assert.deepEqual([...new Progress(old).dailyDays], ['2026-12-15']);
  // the account copy rode on another device
  q.merge({ dailyDays: ['2026-12-15'], dailyDone: '2026-12-18' });
  assert.deepEqual([...q.dailyDays].sort(), ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']);
  assert.equal(q.dailyDone, '2026-12-18');
  assert.equal(dailyStreak(q.dailyDays, '2026-12-18').current, 4);
});

test('medal counts: one per trail, your best medal', () => {
  const p = new Progress(mem());
  p.medals = { a: 3, b: 3, c: 2, d: 1, e: 1, f: 1 };
  assert.deepEqual(p.medalCounts(), { gold: 2, silver: 1, bronze: 3 });
  p.finished({ trailKey: 'd', medal: 3 });
  assert.deepEqual(p.medalCounts(), { gold: 3, silver: 1, bronze: 2 });
});

test('Garage record text', () => {
  const p = new Progress(mem());
  const t = (r) => [r.streak, r.sub, r.medalText, r.medalSub];
  assert.deepEqual(t(garageRecord(p, '2026-12-18')), ['None yet', "Finish today's daily trail to start one", '0 gold · 0 silver · 0 bronze', 'Beat a trail time to earn one']);
  p.dailyFinished('2026-12-16'); p.dailyFinished('2026-12-17');
  p.medals = { a: 3, b: 2 };
  assert.deepEqual(t(garageRecord(p, '2026-12-18')), ['2 days', 'Ride today to keep it · best 2 days', '1 gold · 1 silver · 0 bronze', 'On 2 trails']);
  p.dailyFinished('2026-12-18');
  assert.deepEqual(t(garageRecord(p, '2026-12-18')).slice(0, 2), ['3 days', 'Best 3 days']);
  assert.deepEqual(t(garageRecord(p, '2026-12-20')).slice(0, 2), ['None yet', "Finish today's daily trail to start one · best 3 days"]);
  const one = new Progress(mem()); one.dailyFinished('2026-12-18'); one.medals = { x: 1 };
  assert.deepEqual(t(garageRecord(one, '2026-12-18')), ['1 day', 'Best 1 day', '0 gold · 0 silver · 1 bronze', 'On 1 trail']);
});
