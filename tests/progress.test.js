import test from 'node:test';
import assert from 'node:assert/strict';
import { Progress, ACH, GEAR, levelOf, levelXp, gearItem } from '../src/progress.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };

test('every unlock points at a real achievement, ids are unique, free gear exists', () => {
  const ids = new Set(ACH.map((a) => a.id));
  assert.equal(ids.size, ACH.length);
  for (const [kind, list] of Object.entries(GEAR)) {
    assert.ok(list.some((g) => g.free), kind);
    assert.equal(new Set(list.map((g) => g.id)).size, list.length, kind);
    for (const g of list) if (g.unlock) assert.ok(ids.has(g.unlock), `${kind}/${g.id} → ${g.unlock}`);
    for (const g of list) assert.match(g.color, /^#[0-9a-f]{6}$/);
  }
  assert.equal(gearItem('frame', 'nope').id, 'orange');
});

test('levels grow and report progress into the level', () => {
  assert.equal(levelXp(1), 0); assert.equal(levelXp(2), 300);
  assert.deepEqual(levelOf(0), { level: 1, into: 0, need: 300 });
  assert.equal(levelOf(299).level, 1); assert.equal(levelOf(300).level, 2);
  assert.equal(levelOf(levelXp(10)).level, 10);
});

test('riding adds distance and vertical; teleports and lifts do not count', () => {
  const p = new Progress(mem());
  for (let i = 0; i < 100; i++) p.ride(0.1, { speed: 10, dy: -0.5, onLift: false, air: false });
  assert.ok(Math.abs(p.stats.dist - 100) < 1e-6 && Math.abs(p.stats.vert - 50) < 1e-6);
  p.ride(0.1, { speed: 10, dy: -200, onLift: false });   // respawn / teleport
  p.ride(0.1, { speed: 5, dy: -1, onLift: true });
  assert.ok(Math.abs(p.stats.vert - 50) < 1e-6);
  p.ride(0.1, { speed: 99, dy: 0 });   // glitch speed ignored
  assert.equal(p.stats.topSpeed, 10);
});

test('achievements unlock once, grant gear, and survive a reload', () => {
  const store = mem();
  const p = new Progress(store);
  assert.equal(p.has('frame', 'mint'), false);
  const got = p.finished({ trailKey: 'p1:mtb:a-line', diff: 3, clean: true, best: true, placeKey: 'p1' });
  const ids = got.map((a) => a.id);
  assert.ok(ids.includes('runs1') && ids.includes('expert'), ids.join());
  assert.equal(p.has('frame', 'mint'), true);
  assert.equal(p.has('helmet', 'gold'), true);
  assert.deepEqual(p.gearFor(ACH.find((a) => a.id === 'runs1')).map((g) => g.id), ['mint']);
  assert.equal(p.finished({ trailKey: 'p1:mtb:a-line', diff: 1 }).filter((a) => a.id === 'runs1').length, 0);
  p.save();
  const q = new Progress(store);
  assert.equal(q.stats.runs, 2); assert.ok(q.unlocked.runs1); assert.equal(q.trails.size, 1);
  assert.match(q.how('frame', 'purple'), /Trail hunter/);
  assert.match(q.how('frame', 'chrome'), /level 15/);
});

test('tricks and air from landings', () => {
  const p = new Progress(mem());
  const got = [...p.landed({ airtime: 2.6, quality: 'perfect', flips: 2, spins: 1, whip: true })];
  const ids = got.map((a) => a.id);
  for (const id of ['bigair', 'flip1', 'flip2', 'spin1']) assert.ok(ids.includes(id), id);
  assert.equal(p.stats.perfects, 1); assert.equal(p.stats.whips, 1);
});

test('cleaning out a place needs every named trail there', () => {
  const p = new Progress(mem());
  const all = ['a', 'b', 'c', 'd', 'e'].map((x) => `P:mtb:${x}`);
  for (const k of all.slice(0, 4)) p.finished({ trailKey: k, placeKey: 'P', placeTrails: all });
  assert.equal(p.stats.cleared, 0);
  const got = p.finished({ trailKey: all[4], placeKey: 'P', placeTrails: all });
  assert.equal(p.stats.cleared, 1); assert.ok(got.some((a) => a.id === 'clear'));
  p.finished({ trailKey: all[0], placeKey: 'P', placeTrails: all });
  assert.equal(p.stats.cleared, 1);
});

test('level-ups are reported, and merging an account copy keeps the best of both', () => {
  const p = new Progress(mem());
  p.check();
  p.stats.dist = 50000; p.stats.vert = 5000;   // lots of riding
  const ups = p.check().filter((x) => x.level);
  assert.ok(ups.length >= 1, JSON.stringify(ups));
  const other = { stats: { runs: 7, dist: 10 }, trails: ['x:mtb:1', 'x:mtb:2'], places: ['cellA'], unlocked: { lifts1: 5 } };
  p.merge(other);
  assert.equal(p.stats.dist, 50000); assert.equal(p.stats.runs, 7);
  assert.equal(p.trails.size, 2); assert.ok(p.unlocked.lifts1);
  assert.equal(p.merge(null).length, 0);
  // corrupt storage starts fresh instead of throwing
  const bad = mem(); bad.setItem('dirtline:progress', '{oops');
  assert.equal(new Progress(bad).stats.runs, 0);
});

test('trail medals: best per trail, counted for achievements, merged from accounts, worth XP', async () => {
  const { Progress } = await import('../src/progress.js');
  const mem = new Map(), store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const p = new Progress(store);
  const xp0 = p.xp;
  const got = p.finished({ trailKey: 'a', diff: 1, clean: true, medal: 1 }).map((a) => a.id);
  assert.ok(got.includes('medal1'));
  p.finished({ trailKey: 'a', diff: 1, clean: true, medal: 3 });
  p.finished({ trailKey: 'a', diff: 1, clean: true, medal: 2 });   // a slower run never takes gold away
  assert.equal(p.medalOf('a'), 3);
  assert.ok(p.unlocked.gold1 && p.has('rims', 'bronze') && p.has('helmet', 'podium'));
  assert.ok(p.xp > xp0);
  p.save(true);
  const q = new Progress(store);
  assert.equal(q.medalOf('a'), 3);
  q.merge({ medals: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`t${i}`, 3])) });
  assert.equal(q.value('golds'), 11);
  assert.ok(q.unlocked.gold10 && q.has('frame', 'trophy'));
  q.merge({ medals: { a: 1, bad: 9 } });
  assert.equal(q.medalOf('a'), 3); assert.equal(q.medalOf('bad'), 0);
});
