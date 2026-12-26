// Headless smoke test of the critical path, without a browser: a synthetic mountain with one named bike
// trail → OSM-style merge, route measurement, medal targets, seeded jumps → a scripted rider does a timed
// run on the real bike physics (fixed 1/120 s steps, the same surface rules as world.js) → the run
// finishes, gets a medal, and progress/XP update. Asserts a pinned run time and end state.
// (tests/browser/boot.smoke.mjs boots the real page in Chromium; CI runs it too.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { newBike, step, placeBike, forwardOf } from '../src/bike.js';
import { TestTerrain } from '../src/terrain.js';
import { TrailIndex, FeatureIndex, planFeatures, polyLen } from '../src/trails.js';
import { mergeRoutes, listRoutes, medalTimes, medalFor, Run, fmtTime, MEDALS } from '../src/runs.js';
import { dailyRoute } from '../src/daily.js';
import { Progress } from '../src/progress.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

function ride() {
  // a 12% mountainside falling to the north (−z), with two pieces of one named trail, mapped in opposite directions
  const ground = (x, z) => 1500 + z * 0.12 + Math.sin(x / 40) * 2;
  const ways = [
    { id: 'way/20', name: 'Smoke Line', kind: 'mtb', diff: 1, gravity: true, width: 2, pts: [{ x: 60, z: -700 }, { x: 0, z: -400 }] },
    { id: 'way/10', name: 'Smoke Line', kind: 'mtb', diff: 1, gravity: true, width: 2, pts: [{ x: 0, z: 0 }, { x: 0, z: -400 }] },
  ];
  const routes = mergeRoutes(ways);
  const listed = listRoutes(routes, ground);
  const route = listed[0];
  const terrain = new TestTerrain(ground);
  terrain.features = new FeatureIndex(planFeatures([{ ...route, id: route.id, len: polyLen(route.pts) }]));
  const index = new TrailIndex([route]);
  terrain.surface = (x, z) => {
    const n = index.nearest(x, z, 6);
    if (n) { const on = n.dist < 2 / 2 + 0.5; return { onTrail: on, grip: on ? 1.05 : 0.88, roll: on ? 0.014 : 0.04, dir: n.dir, dist: n.dist, cx: n.x, cz: n.z }; }
    return { onTrail: false, grip: 0.86, roll: 0.045, dir: null, dist: 99 };
  };
  const medals = medalTimes(route, ground);
  const bike = newBike(0, 0, 0);
  const s = route.pts[0], s1 = route.pts[1];
  placeBike(terrain, bike, s.x, s.z, Math.atan2(-(s1.x - s.x), -(s1.z - s.z)));
  const run = new Run(route); run.start();
  const prog = new Progress(mem());
  const evs = [];
  const DT = 1 / 120;
  let res = null, n = 0;
  while (!res && n < 120 * 300) {
    // the scripted rider: pedals hard, tucks when fast, lets trail assist hold the line
    const inp = { pedal: bike.speed < 9 ? 1 : 0.3, brake: 0, steer: 0, lean: 0, hop: false, trick: false, tuck: bike.speed > 9, sprint: false };
    const out = step(terrain, bike, inp, DT);
    for (const e of out) { evs.push(e); if (e.type === 'land') prog.landed(e); }
    prog.ride(DT, { speed: bike.speed, dy: 0, onLift: false, air: !bike.grounded });
    res = run.tick(DT, bike);
    n++;
  }
  const medal = medalFor(run.t, medals);
  prog.finished({ trailKey: 'smoke:' + route.name, diff: route.diff, clean: !evs.some((e) => e.type === 'crash'), best: true, medal });
  return { route, listed, medals, run, res, medal, prog, evs, bike, n, daily: dailyRoute('2026-12-18', listed) };
}

test('smoke: a timed run down a merged, measured trail finishes with a pinned time and medal', () => {
  const r = ride();
  assert.equal(r.route.name, 'Smoke Line');
  assert.equal(r.route.parts, 2);
  assert.equal(r.listed.length, 1);
  assert.deepEqual(r.route.pts[0], { x: 0, z: 0 }, 'oriented downhill from the top');
  assert.equal(r.daily, r.route, 'it is also the daily trail on this mountain');
  assert.equal(r.res, 'finished');
  assert.ok(!r.evs.some((e) => e.type === 'crash'), JSON.stringify(r.evs.filter((e) => e.type === 'crash')));
  assert.ok([r.bike.p.x, r.bike.p.y, r.bike.p.z].every(Number.isFinite));
  assert.equal(r.n, PINNED.steps);
  assert.equal(fmtTime(r.run.t), PINNED.time);
  assert.deepEqual({ gold: r.medals.gold, silver: r.medals.silver, bronze: r.medals.bronze }, PINNED.medals);
  assert.equal(MEDALS[r.medal], PINNED.medal);
  assert.equal(r.evs.filter((e) => e.type === 'land').length, PINNED.landings);
  assert.equal(r.prog.stats.runs, 1);
  assert.equal(r.prog.medalOf('smoke:Smoke Line'), r.medal);
  assert.equal(r.prog.xp, PINNED.xp);
});

test('smoke: the run is deterministic', () => {
  const a = ride(), b = ride();
  assert.equal(a.n, b.n);
  assert.equal(JSON.stringify(a.bike), JSON.stringify(b.bike));
  assert.deepEqual(a.run.ghost, b.run.ghost);
});

// Pinned from the current physics and medal tuning: change them only with a deliberate retune.
// (Dec 25: trail assist eases in and out and follows a smooth line, src/bike.js ASSIST: 0:56.89 before)
// (Dec 26: one of its tabletops is a gap jump since, src/trails.js GAP: 0:56.07 before)
const PINNED = { steps: 6683, time: '0:55.69', medals: { gold: 58.6, silver: 69.2, bronze: 87.8 }, medal: 'gold', landings: 6, xp: 738 };
