// Replays and photos (src/replay.js): the recording keeps the right frames at the right times, playback
// lands the rider exactly where they were, slow motion runs at the right rate, cameras stay above the
// ground and the director repeats the same shot for the same moment, photo names and captions read right.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Recorder, Clip, MARKS, marksOf, markAt, Player, FIELDS, SPEEDS, CAMS, camAt, shotAt, SHOT_LEN, photoScale, photoName, photoCaption, fmtClock } from '../src/replay.js';

const close = (a, b, eps = 1e-4, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} vs ${b}`);
// a bike rolling north (-z) at v m/s, starting at z0
const state = (t, v = 10, z0 = 0, extra = {}) => ({ p: null, x: 0, y: 100 - t, z: z0 - v * t, yaw: 0, pitch: 0, lean: 0, steer: 0, susp: 0, crouch: 0, wheel: t * 20, crank: t * 5, crash: 0, spin: 0, speed: v, fwd: 0, ...extra });
function ride(rec, secs, dt = 1 / 60, from = 0, fn = state) {
  let t = from;
  const n = Math.round(secs / dt);
  for (let i = 0; i < n; i++) { t += dt; rec.tick(dt, fn(t)); }
  return t;
}

test('the recorder keeps one frame every 1/30 s of riding, on the riding clock', () => {
  const r = new Recorder({ hz: 30, keep: 60 });
  ride(r, 10);
  close(r.t, 10, 1e-9, 'clock');
  assert.ok(Math.abs(r.n - 300) <= 1, `frames ${r.n}`);
  // frames are 1/30 s apart (riding at 60 fps: every second frame)
  const c = r.clip();
  for (let i = 1; i < c.length; i++) close(c.ts[i] - c.ts[i - 1], 1 / 30, 1e-6, `gap ${i}`);
  // and each frame holds the state at its own time
  for (const i of [0, 50, c.length - 1]) { const f = c.frame(i), t = r.start + c.ts[i]; close(f.z, -10 * t, 1e-3, `z at frame ${i}`); close(f.y, 100 - t, 1e-3, `y at frame ${i}`); }
});

test('the ring buffer forgets the oldest riding first and keeps exactly `keep` seconds', () => {
  const r = new Recorder({ hz: 30, keep: 20 });
  ride(r, 50);
  assert.equal(r.n, r.cap);
  close(r.end, 50, 1e-6, 'newest frame');
  close(r.end - r.start, (r.cap - 1) / 30, 1e-6, 'span');
  const c = r.clip(-Infinity, Infinity);
  close(c.frame(0).z, -10 * r.start, 1e-2, 'oldest frame is the one from 20 s ago');
  close(c.frame(c.length - 1).z, -500, 1e-2, 'newest is now');
});

test('a clip starts at 0 and spans exactly its riding; recent() stops at the last teleport', () => {
  const r = new Recorder({ hz: 30, keep: 600 });
  let t = ride(r, 40);
  const c = r.recent(30);
  close(c.duration, 30, 1 / 30 + 1e-6, 'last 30 s');
  close(c.ts[0], 0, 0, 'starts at 0');
  close(c.sample(c.duration).z, -10 * t, 1e-2, 'ends where the bike is');
  // a teleport 5 s ago: the instant replay is only those 5 s
  r.cut(true);
  t = ride(r, 5, 1 / 60, t, (x) => state(x, 10, 5000));
  const c2 = r.recent(30);
  close(c2.duration, 5, 1 / 30 + 1e-6, 'since the teleport');
  assert.ok(c2.frame(0).z > 4000, 'no frames from before the teleport');
});

test('a timed run: mark() at the start and the finish makes the clip exactly as long as the run time', () => {
  const r = new Recorder({ hz: 30, keep: 600 });
  let t = ride(r, 3.33);
  r.mark(state(t)); const from = r.t;
  let runT = 0;
  for (let i = 0; i < 1234; i++) { const dt = 1 / 60 + (i % 7) * 0.0013; t += dt; runT += dt; r.tick(dt, state(t)); }
  r.mark(state(t));
  const c = r.clip(from, r.t, 'Run');
  close(c.duration, runT, 1e-9, 'clip duration = run time');
  close(c.sample(0).z, -10 * (t - runT), 1e-2, 'first frame = the start gate');
  close(c.sample(c.duration).z, -10 * t, 1e-2, 'last frame = the finish');
});

test('playback blends between frames: halfway in time is halfway in space, angles turn the short way', () => {
  const ts = new Float64Array([0, 0.1, 0.2]), d = new Float32Array(3 * FIELDS.length);
  const set = (i, o) => { for (const [k, v] of Object.entries(o)) d[i * FIELDS.length + FIELDS.indexOf(k)] = v; };
  set(0, { x: 0, y: 10, z: 0, yaw: 3.1, speed: 10 });
  set(1, { x: 1, y: 12, z: -2, yaw: -3.1, speed: 14 });
  set(2, { x: 2, y: 12, z: -4, yaw: -3.0, speed: 14, crash: 1 });
  const c = new Clip(ts, d);
  const m = c.sample(0.05);
  close(m.x, 0.5); close(m.y, 11); close(m.z, -1); close(m.speed, 12);
  // 3.1 -> -3.1 is 0.083 rad through pi, not 6.2 rad back through 0
  close(Math.abs(Math.atan2(Math.sin(m.yaw), Math.cos(m.yaw))), Math.PI, 1e-3, 'yaw through pi');
  // flags don't blend
  assert.equal(c.sample(0.15).crash, 0);
  assert.equal(c.sample(0.2).crash, 1);
  // clamped to the ends
  assert.equal(c.sample(-5).x, 0);
  close(c.sample(99).x, 2);
});

test('playback never slides the rider across a respawn or teleport (a cut)', () => {
  const r = new Recorder({ hz: 30, keep: 60 });
  let t = ride(r, 2);
  r.cut();   // a respawn back up the trail
  t = ride(r, 2, 1 / 60, t, (x) => state(x, 10, 300));
  const c = r.clip();
  const k = c.cuts[1];
  assert.ok(k > 0, 'the respawn is a cut');
  const tc = (c.ts[k - 1] + c.ts[k]) / 2, p = c.sample(tc);
  close(p.z, c.frame(k - 1).z, 1e-4, 'holds the frame before the cut, no slide');
  assert.equal(c.segStart(c.ts[k] + 0.5), c.ts[k]);
  close(c.segEnd(0.5), c.ts[k - 1], 1e-9, 'first stretch ends before the cut');
  // even without cut(), a 15 m jump in 1/30 s is a cut
  const r2 = new Recorder();
  ride(r2, 1); ride(r2, 1, 1 / 60, 1, (x) => state(x, 10, 900));
  assert.equal(r2.clip().cuts.length, 2);
});

test('player: 1x, slow motion and 2x run at their rate; it stops at the end; play again starts over', () => {
  const r = new Recorder(); ride(r, 12);
  const p = new Player(r.clip());
  const D = p.duration;
  for (let i = 0; i < 60; i++) p.tick(1 / 60);
  close(p.t, 1, 1e-9, '1x for a second');
  p.setSpeed(0.25); for (let i = 0; i < 60; i++) p.tick(1 / 60);
  close(p.t, 1.25, 1e-9, 'quarter speed');
  p.setSpeed(2); for (let i = 0; i < 60; i++) p.tick(1 / 60);
  close(p.t, 3.25, 1e-9, 'double speed');
  assert.equal(p.setSpeed(3), 2, 'only the listed speeds');
  assert.deepEqual(SPEEDS, [0.25, 0.5, 1, 2]);
  p.toggle(); p.tick(1); close(p.t, 3.25, 1e-9, 'paused');
  p.seek(-4); assert.equal(p.t, 0); p.seek(1e9); assert.equal(p.t, D);
  p.seek(D - 0.1); p.toggle(); p.tick(1);
  assert.equal(p.t, D); assert.equal(p.playing, false, 'stops at the end');
  // frame steps that sum to a hair under the end (float error, within 1e-9) still stop exactly at the end
  p.setSpeed(1); p.seek(D - 2e-9); if (!p.playing) p.toggle(); p.tick(1.5e-9);
  assert.equal(p.playing, false); assert.equal(p.t, D, 'stopped exactly at the end, not 5e-10 s short');
  p.toggle(); assert.equal(p.t, 0, 'play from the end starts over'); assert.ok(p.playing);
  p.nudge(2); close(p.t, 2); p.nudge(-5); assert.equal(p.t, 0);
});

test('cameras: every mode stays above the ground and looks at the rider; the chase cam sits behind', () => {
  const r = new Recorder(); ride(r, 20);
  const c = r.clip();
  const ground = (x, z) => 100 + z * 0.05 + Math.sin(x) * 3;   // a lumpy hill the clip doesn't follow
  for (const mode of CAMS) {
    for (let t = 0; t <= c.duration; t += 0.37) {
      const k = camAt(mode, c, t, ground, { yaw: 1, pitch: -1, dist: 6 });
      assert.ok(k.eye.y >= ground(k.eye.x, k.eye.z) + 0.6 - 1e-9, `${mode} at ${t} is underground`);
      const f = c.sample(t);
      close(k.look.y, f.y + 1.0 - (k.kind === 'chase' ? 0.4 : 0), 1e-6, `${mode} looks at the rider`);
    }
  }
  // riding north (-z): the chase cam is south of (behind) the rider
  const k = camAt('chase', c, 10, () => -1e9), f = c.sample(10);
  close(k.eye.z - f.z, 5.2, 0.05, 'behind'); close(k.eye.x, f.x, 0.05);
  // free cam: orbit at the asked distance
  const fr = camAt('free', c, 10, () => -1e9, { yaw: Math.PI / 2, pitch: 0, dist: 8 });
  close(Math.hypot(fr.eye.x - fr.look.x, fr.eye.y - fr.look.y, fr.eye.z - fr.look.z), 8, 1e-6, 'free distance');
  close(fr.eye.x - fr.look.x, 8, 1e-6, 'free yaw');
});

test('the director: the same shot for the same moment, cuts every few seconds, holds still on trailside shots', () => {
  const r = new Recorder(); ride(r, 30);
  const c = r.clip(), ground = () => 0;
  const kinds = new Set();
  for (let t = 0; t < c.duration; t += 0.5) {
    const a = camAt('auto', c, t, ground), b = camAt('auto', c, t, ground);
    assert.deepEqual(a, b, 'deterministic');
    const s = shotAt(c, t);
    assert.ok(s.from <= t && t <= s.to + 1e-9);
    assert.ok(s.to - s.from <= SHOT_LEN + 1e-9);
    kinds.add(a.kind);
  }
  assert.deepEqual([...kinds].sort(), ['chase', 'drone', 'side', 'trailside']);
  // a trailside shot is a fixed camera: same eye through the shot
  let t = 0; while (shotAt(c, t).kind !== 'trailside') t += 0.25;
  const s = shotAt(c, t), e1 = camAt('auto', c, s.from + 0.1, ground).eye, e2 = camAt('auto', c, s.to - 0.1, ground).eye;
  assert.deepEqual(e1, e2);
});

test('photos: size, file name and caption', () => {
  close(photoScale(1280, 800, 1), 2); close(photoScale(412, 923, 2.625), 2.625);
  close(photoScale(2560, 1440, 2), 1.5, 1e-9, 'capped at 3840 px');
  assert.equal(photoName('Whistler Mountain Bike Park', 'A-Line', new Date(2026, 11, 18, 9, 5, 7)), 'dirtline-whistler-mountain-bike-park-a-line-20261218-090507.png');
  assert.equal(photoName('Châtel', '', new Date(2026, 0, 2, 13, 0, 0)), 'dirtline-chatel-20260102-130000.png');
  assert.deepEqual(photoCaption({ trail: 'A-Line', place: 'Whistler', speed: 12.5, clock: '1:02.3' }), { title: 'A-Line', line: 'Whistler · 45 km/h · 1:02.3' });
  assert.deepEqual(photoCaption({ place: 'Whistler', speed: 12.5, imperial: true }), { title: 'Whistler', line: '28 mph' });
  assert.equal(fmtClock(0), '0:00.0'); assert.equal(fmtClock(7.46), '0:07.4'); assert.equal(fmtClock(61.99), '1:01.9'); assert.equal(fmtClock(600), '10:00.0');
});

test('tricks are marked where they were landed, in the last 30 seconds as in a whole run, the best one starred', () => {
  const r = new Recorder({ hz: 30, keep: 20 }), at = {}; let x = 0;
  for (let i = 1; i <= 30 * 60; i++) { r.tick(1 / 30, { x: (x += 0.2) }); const t = i / 30; if (t % 5 === 0) { at[t] = x; r.note(1, `trick ${t}`, t === 45 ? 900 : t); } }
  assert.ok(r.marks.length <= 6, `it forgets with the recording: ${r.marks.length}`);
  const c = r.clip(r.t - 17, r.t); assert.deepEqual(c.marks.map((m) => m.words), ['trick 45', 'trick 50', 'trick 55', 'trick 60']);
  for (const m of c.marks) close(c.sample(m.t).x, at[+m.words.slice(6)], 0.02);
  const list = marksOf(c); assert.deepEqual(list.map((m) => m.best), [true, false, false, false]); close(list[1].at, list[1].t - 1 - MARKS.BEFORE, 1e-9);
  assert.equal(markAt(c, list[1].t - 0.2).words, 'trick 50'); assert.equal(markAt(c, list[1].t + 1).words, 'trick 50'); assert.equal(markAt(c, list[1].t + 3), null);
  { const m = { t: 10, secs: 1.6, words: 'Tailwhip' }, C = { marks: [m] }; assert.equal(markAt(C, 10 - 1.6 + 0.62), m, 'a tailwhip done first thing in the air (0.62 s) is named while it goes round'); assert.equal(markAt(C, 10 - 1.6), null, 'not before it has begun'); }
  assert.equal(r.clip(r.t - 15.5, r.t).marks.length, 3, 'one that began before the clip does is left out');
  for (let k = 0; k < 40; k++) r.note(0.01, 'x', 1000 + k); assert.equal(marksOf(r.clip()).length, MARKS.MOST); r.reset(); assert.equal(r.marks.length, 0);
  assert.equal(photoCaption({ trail: 'A-Line', place: 'Whistler', speed: 10, trick: 'Tailwhip' }).line, 'Tailwhip · Whistler · 36 km/h');
});
