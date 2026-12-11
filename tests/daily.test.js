import test from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, dailySpot, dailyRoute, dailyBoard, msToNextDay } from '../src/daily.js';
import { FEATURED } from '../src/spots.js';

test('one spot and one trail per UTC day, the same for everyone', () => {
  assert.equal(dayKey(new Date('2026-12-11T23:59:00Z')), '2026-12-11');
  assert.equal(dayKey(new Date('2026-12-12T00:00:01Z')), '2026-12-12');
  const a = dailySpot('2026-12-11', FEATURED), b = dailySpot('2026-12-11', [...FEATURED].reverse());
  assert.equal(a.id, b.id); assert.equal(a.kind, 'park');
  const days = new Set(); for (let i = 1; i <= 28; i++) days.add(dailySpot(`2027-02-${String(i).padStart(2, '0')}`, FEATURED).id);
  assert.ok(days.size >= 6, `only ${days.size} parks in a month`);
  const R = (name, len, drop, kind = 'mtb') => ({ name, len, drop, kind });
  const routes = [R('A-Line', 1400, 300), R('A-Line', 900, 200), R('Flat Path', 2000, 10), R(null, 900, 200), R('Lift', 900, 300, 'lift'), R('Crank It Up', 1200, 280)];
  const r1 = dailyRoute('2026-12-11', routes), r2 = dailyRoute('2026-12-11', [...routes].reverse());
  assert.equal(r1, r2); assert.ok(['A-Line', 'Crank It Up'].includes(r1.name));
  if (r1.name === 'A-Line') assert.equal(r1.len, 1400);   // the full trail, not a piece
  assert.equal(dailyRoute('x', [R('Flat', 900, 5)]), null);
  assert.equal(dailyBoard('2026-12-11'), 'day:2026-12-11');
  assert.equal(msToNextDay(Date.parse('2026-12-11T23:00:00Z')), 3600000);
});

test('a newly added spot never changes the daily trail for days before it existed', async () => {
  const { dailySpot } = await import('../src/daily.js');
  const { FEATURED } = await import('../src/spots.js');
  const before = FEATURED.filter((s) => !s.added);
  for (const day of ['2026-12-11', '2026-12-12', '2026-06-01']) assert.equal(dailySpot(day, FEATURED).id, dailySpot(day, before).id);
  assert.ok(FEATURED.some((s) => s.added && dailySpot(s.added, FEATURED)), 'new parks join the rotation from their day on');
});
