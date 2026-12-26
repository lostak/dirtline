// Who rode with you, in your replays (src/company.js): each where they were drawn, on the clock of your own recording.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Company, COMPANY, withWords } from '../src/company.js';
import { Recorder, FIELDS, marksOf, markAt, camAt, photoCaption, liftOf } from '../src/replay.js';

const close = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b}`);
// a rider on a winding way down, exactly known at every moment
const way = (t, k) => ({ x: 40 * Math.sin(t / 9 + k), y: 100 - t * 1.3, z: -t * 8 + k * 6, yaw: Math.PI - 0.1 + 0.4 * Math.sin(t / 3 + k), speed: 8 + Math.sin(t + k), crank: t * 5, crash: 0 });
const frame = (o) => ({ ...Object.fromEntries(FIELDS.map((f) => [f, 0])), ...o });
const rider = (id, t, k, d = 10) => ({ id, d, who: { id, name: id.toUpperCase(), jersey: 'blue' }, f: frame(way(t, k)) });
// riding from t0 to t1 at uneven frames; who(t) gives the riders near you
function ride(c, R, t0, t1, who) {
  let t = t0, i = 0; while (t < t1) { const dt = [0.016, 0.021, 0.034, 0.017][i++ % 4]; t += dt; R.tick(dt, frame(way(R.t + dt, 0))); c.tick(R.t, who(R.t)); } return R.t;
}

test('A replay has everyone where they were at that moment, to within a hand', () => {
  const c = new Company(), R = new Recorder(); ride(c, R, 0, 20, (t) => [rider('sam', t, 1), rider('kim', t, 2)]);
  const clip = R.recent(8), from = R.t - clip.duration, all = c.clip(from, R.t); assert.deepEqual(all.map((p) => p.id).sort(), ['kim', 'sam']);
  for (const p of all) for (let t = 0; t < clip.duration - 0.05; t += 0.137) {
    const f = p.at(t), w = way(from + t, p.id === 'sam' ? 1 : 2); assert.ok(f, `${p.id} at ${t}`);
    for (const q of ['x', 'y', 'z']) close(f[q], w[q], 0.05, `${p.id} ${q} at ${t.toFixed(2)}`); close(Math.sin(f.yaw - w.yaw), 0, 0.01, 'yaw'); close(f.crank, w.crank, 0.05, 'crank'); close(f.speed, w.speed, 0.02, 'speed');
  }
  // your own frame at the same moment: the distance between you is the one there was
  const t = 3.3, me = clip.sample(t), s = all.find((p) => p.id === 'sam').at(t), a = way(from + t, 0), b = way(from + t, 1); close(Math.hypot(me.x - s.x, me.z - s.z), Math.hypot(a.x - b.x, a.z - b.z), 0.08, 'apart');
});

test('Whoever came late, left early or dropped out in between is only there while they were', () => {
  const c = new Company(), R = new Recorder();
  const end = ride(c, R, 0, 30, (t) => [...(t > 5 && t < 12 ? [rider('kim', t, 2)] : []), ...(t < 8 || t > 20 ? [rider('sam', t, 1)] : []), ...(t > 14 && t < 14.3 ? [rider('ray', t, 3)] : [])]);
  const all = c.clip(0, end), by = Object.fromEntries(all.map((p) => [p.id, p])); assert.deepEqual(all.map((p) => p.id), ['sam', 'kim'], 'the longest there first, and nobody for a mere moment');
  for (const [id, t, there] of [['kim', 4, 0], ['kim', 5.2, 1], ['kim', 11.8, 1], ['kim', 12.4, 0], ['sam', 1, 1], ['sam', 7.9, 1], ['sam', 8.4, 0], ['sam', 15, 0], ['sam', 19.6, 0], ['sam', 20.2, 1], ['sam', 29.9, 1]]) assert.equal(!!by[id].at(t), !!there, `${id} at ${t} s`);
  // never slid from where they were lost to where they came back
  for (let t = 0; t < 30; t += 0.03) { const f = by.sam.at(t); if (f) { const w = way(t, 1); assert.ok(Math.hypot(f.x - w.x, f.z - w.z) < 1, `sam at ${t}: ${Math.hypot(f.x - w.x, f.z - w.z)} m off`); } }
  close(by.kim.secs(0, end), 7, 0.15); close(by.sam.secs(0, end), 18, 0.25);
  assert.equal(by.kim.nearest(8, end), 8); close(by.kim.nearest(2, end), 5, 0.1); close(by.kim.nearest(25, end), 12, 0.1); close(by.sam.nearest(9, end), 8, 0.1);
  // a replay of a part of it has only those of that part
  assert.deepEqual(c.clip(13, 18).map((p) => p.id), []); assert.deepEqual(c.clip(9, 11).map((p) => p.id), ['kim']);
});

test('Far off is not with you; at most the nearest are kept, each in as little room as it takes', () => {
  const c = new Company(), R = new Recorder(); ride(c, R, 0, 4, (t) => [...Array(9)].map((_, i) => rider(`r${i}`, t, i, 5 + i * 5)).concat(rider('far', t, 1, COMPANY.NEAR + 1)));
  assert.equal(c.all.size, COMPANY.MOST); assert.ok(!c.all.has('far') && c.all.has('r0') && !c.all.has('r8'));
  const o = c.all.get('r0').rec; assert.ok(o.cap <= 256, `${o.cap} frames of room for 4 s`); close(o.n, 4 * COMPANY.HZ, 10);
  c.reset(); assert.equal(c.clip(0, 4).length, 0);
});

test('A recording that grows holds the same as one with all its room from the start', () => {
  const a = new Recorder({ hz: 20, keep: 60 }), b = new Recorder({ hz: 20, keep: 60, start: 16 }); for (let i = 0; i < 3000; i++) { const f = frame({ x: i, z: -i * 0.1, speed: i % 7 }); for (const r of [a, b]) { r.t = i / 20; r.push(f); } if (i % 97 === 0 || i === 2999) { assert.equal(b.n, a.n); assert.equal(b.start, a.start); assert.deepEqual([...b.clip().d], [...a.clip().d]); assert.deepEqual([...b.clip().ts], [...a.clip().ts]); } }
  assert.equal(b.cap, a.cap);
});

test('Their tricks are on the list with yours, at the moment they landed them, and named while they do them', () => {
  const c = new Company(), R = new Recorder(); ride(c, R, 0, 6, (t) => [rider('sam', t, 1)]); assert.ok(c.note('sam', R.t, 1.2, 'Backflip', 500)); const t1 = R.t; assert.equal(c.note('nobody', R.t, 1, 'x', 1), false); R.note(0.8, 'Whip', 120);
  ride(c, R, R.t, 12, (t) => [rider('sam', t, 1)]); const clip = R.recent(9), from = R.t - clip.duration, [sam] = c.clip(from, R.t);
  assert.equal(sam.marks.length, 1); const m = sam.marks[0]; close(m.t, t1 - from, 0.02); assert.deepEqual([m.id, m.name, m.words], ['sam', 'SAM', 'Backflip']);
  const list = marksOf({ marks: [...clip.marks, ...sam.marks] }); assert.equal(list.length, 2); assert.equal(list.find((x) => x.best).words, 'Backflip'); assert.equal(markAt({ marks: sam.marks }, m.t - 0.6).words, 'Backflip'); assert.equal(markAt({ marks: sam.marks }, m.t - 3), null);
});

test('A camera that follows them keeps them in its middle, as it does you', () => {
  const c = new Company(), R = new Recorder(); ride(c, R, 0, 12, (t) => [rider('sam', t, 1)]); const [p] = c.clip(2, 12);
  for (const cam of ['auto', 'chase', 'side', 'trailside', 'drone', 'free']) for (let t = 0.3; t < 10; t += 0.9) { const f = p.at(t), k = camAt(cam, p.clip, t - p.off, () => f.y - 0.1), d = Math.hypot(k.eye.x - f.x, k.eye.y - f.y, k.eye.z - f.z); assert.ok(d > 1.4 && d < 40, `${cam}: ${d} m off`); assert.ok(Math.hypot(k.look.x - f.x, k.look.z - f.z) < 5, `${cam} looks ${Math.hypot(k.look.x - f.x, k.look.z - f.z)} m beside them`); }
});

test('The caption says who it is of and who else is in it', () => {
  assert.equal(withWords([]), ''); assert.equal(withWords(['Sam']), 'with Sam'); assert.equal(withWords(['Sam', 'Kim']), 'with Sam and Kim'); assert.equal(withWords(['Sam', 'Kim', 'Ray']), 'with Sam, Kim and Ray'); assert.equal(withWords(['a', 'b', 'c', 'd']), 'with 4 riders');
  assert.equal(photoCaption({ trail: 'A-Line', place: 'Whistler', speed: 10, rider: 'Sam', trick: 'Whip', company: 'with Kim' }).line, 'Sam · Whip · Whistler · 36 km/h · with Kim');
});

test('The picture goes up to the middle of what the bars leave free, never down, never by more than a fifth', () => {
  assert.equal(liftOf(412, 60, 230), 61); assert.equal((60 + 230) / 2, 412 / 2 - liftOf(412, 60, 230)); assert.equal(liftOf(900, 100, 800), 0, 'even'); assert.equal(liftOf(900, 100, 790), 0, 'a hair is not worth it'); assert.equal(liftOf(400, 0, 100), 80); assert.equal(liftOf(400, 300, 400), 0);
});
