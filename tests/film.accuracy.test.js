// A replay as a video (src/film.js, src/mp4.js, src/ears.js, src/clock.js, src/filming.js): what can be filmed and how long it is, time running slowly through the
// tricks by exactly so much, cameras without a gap, a file any player can take apart again, and the sound a recording makes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeCtx, installGlobals } from './fakeaudio.js';
installGlobals();
const { FILM, SHAPES, bitsOf, filmCam, filmName, fmtSize, rateAt, shotNow, shotsOf, sizeOf, slowed, takes, timeline, wordsAt } = await import('../src/film.js');
const { MARKS, Recorder, camAt, photoName, shotAt } = await import('../src/replay.js');
const { mp4, runs } = await import('../src/mp4.js');
const { EARS, Ears, Tape, paperFor, playTape } = await import('../src/ears.js');
const { Sound, hubRate } = await import('../src/sound.js');
const { loudness } = await import('../src/filming.js');
const { clock } = await import('../src/clock.js');
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} is not ${b} (within ${e})`);

// ---- what is filmed ----
const M = (t, secs, points, words = 'Whip') => ({ t, secs, points, words });
test('the shapes have the pixels the places that show them ask for, and always even ones', () => {
  assert.deepEqual([sizeOf('tall'), sizeOf('wide'), sizeOf('square')], [[1080, 1920], [1920, 1080], [1080, 1080]]); assert.deepEqual(sizeOf('tall', 720), [720, 1280]); assert.deepEqual(sizeOf('nothing'), [1080, 1920]);
  for (const s of Object.keys(SHAPES)) for (const px of [180, 360, 541, 719, 1080]) for (const v of sizeOf(s, px)) assert.equal(v % 2, 0, `${s} ${px}`);
  for (const s of ['tall', 'wide']) { const [w, h] = sizeOf(s); assert.ok(Math.ceil(w / 16) * Math.ceil(h / 16) <= 8192, 'fits H.264 level 4.0'); } near(bitsOf([1080, 1920]) / 1e6, 10.6, 0.1);
});
test('the best trick, ten seconds from here, all of it: each inside the replay', () => {
  const marks = [M(8, 1, 300), M(20, 1.4, 900, 'Tailwhip'), M(26, 0.8, 200)];
  const a = takes(marks, 2, 30); assert.deepEqual(a.map((t) => t.what), ['trick', 'here', 'all']); assert.equal(a[0].mark.words, 'Tailwhip'); near(a[0].from, 20 - 1.4 - FILM.BEFORE, 1e-9); near(a[0].to, 22, 1e-9); assert.deepEqual([a[1].from, a[1].to, a[2].from, a[2].to], [2, 12, 0, 30]);
  assert.equal(takes(marks, 7.9, 30)[0].mark.t, 8, 'the trick you are looking at comes before the best one');
  assert.deepEqual(takes(marks, 28, 30)[1].from, 20, 'near the end: the last ten seconds'); assert.deepEqual(takes([], 1, 30).map((t) => t.what), ['here', 'all']); assert.deepEqual(takes([], 0, 6).map((t) => [t.what, t.from, t.to]), [['all', 0, 6]]);
  const run = takes(marks, 100, 300)[2]; near(run.to - run.from, FILM.MOST, 1e-9); assert.ok(run.from <= 100 && run.to >= 100); for (const t of [0, 5, 150, 299, 300]) for (const k of takes(marks, t, 300)) assert.ok(k.from >= 0 && k.to <= 300 && k.to > k.from, `${k.what} at ${t}`);
});
test('which tricks are slow: the one it is about, all of ten seconds, the best of a run, and none that is over at once', () => {
  const marks = [M(3, 1, 300), M(6, 0.3, 999), M(8, 1.4, 500)], [trick, here, all] = takes(marks, 0, 30); assert.equal(trick.mark.points, 999); assert.deepEqual(slowed(trick, marks), []); assert.deepEqual(slowed(here, marks).map((m) => m.t), [3, 8]); assert.deepEqual(slowed(all, marks).map((m) => m.t), [8]);
});

// ---- time ----
test('without slow tricks every picture is a thirtieth of a second after the one before', () => { const { at, rate } = timeline(2, 7); assert.equal(at.length, 151); at.forEach((t, i) => near(t, 2 + i / 30, 1e-9)); assert.ok(rate.every((r) => r === 1)); });
test('a trick takes two and a half times as long, and time never jumps or goes back', () => {
  const m = M(5, 1.2, 100), { at, rate } = timeline(2, 7, [m]), inside = [...at].filter((t) => t >= 3.8 && t <= 5.1).length; near(inside / 30, 1.3 / FILM.SLOW, 0.07); near(Math.min(...rate), FILM.SLOW, 1e-6); assert.equal(rate[0], 1); near(rate[rate.length - 1], 1, 1e-6);
  for (let i = 1; i < at.length; i++) { near(at[i] - at[i - 1], rate[i - 1] / 30, 1e-6, 'step'); assert.ok(Math.abs(rate[i] - rate[i - 1]) < 0.16, 'eased'); }
  const plain = 5, eased = 2 * FILM.EASE, want = (plain - 1.3 - eased) + 1.3 / FILM.SLOW, got = at.length / 30; assert.ok(got > want + eased && got < want + eased / FILM.SLOW, `${got} s`); assert.ok(at[at.length - 1] <= 7 + 1e-9 && at[at.length - 1] > 7 - 1 / 29);
  assert.equal(rateAt(4, [m]), FILM.SLOW); assert.equal(rateAt(1, [m]), 1); assert.equal(rateAt(4, []), 1);
});

// ---- cameras ----
function ride(secs, cutAt = null) {
  const r = new Recorder({ hz: 30, keep: 300 }); let x = 0; for (let i = 0; i <= secs * 30; i++) { if (cutAt != null && i === Math.round(cutAt * 30)) { r.cut(); x -= 40; } x += 0.3; r.tick(1 / 30, { x, y: 0, z: 0, yaw: -Math.PI / 2, speed: 9 }); } return r.clip();
}
test("the film's shots cover it from end to end, none too short, and a trick is seen from the side", () => {
  for (const [secs, cut, from, to, tricks] of [[30, null, 0, 30, [M(9, 1, 1), M(20, 2, 2)]], [30, 12.2, 3, 27, [M(9, 1, 1), M(13.5, 0.8, 1)]], [12, null, 4, 10.2, [M(8.2, 1, 9)]], [30, 12.2, 0, 30, []], [40, 21, 0.5, 39, [M(5, 1, 1), M(6.4, 0.8, 1), M(21.3, 2, 1), M(38.8, 1, 1)]]]) {
    const clip = ride(secs, cut), shots = shotsOf(clip, from, to, tricks), ends = clip.cuts.map((i) => clip.ts[i]); assert.equal(shots[0].from, from); near(shots[shots.length - 1].to, to, 1e-6);
    shots.forEach((s, i) => { if (i) near(s.from, shots[i - 1].to, 1e-9, 'no gap'); const edge = s.from === from || s.to >= to - 1e-6 || ends.some((e) => Math.abs(e - s.from) < 1e-6 || Math.abs(e - s.to) < 1e-6); assert.ok(edge || s.to - s.from >= FILM.SHOT - 1e-9, `a shot of ${s.to - s.from} s`); for (const e of ends) assert.ok(!(s.from < e - 1e-6 && s.to > e + 1e-6), 'no shot goes on after the riding breaks off'); });
    for (const m of tricks) for (const t of [m.t - m.secs / 2, m.t]) assert.equal(shotNow(shots, t).kind, 'side', `the trick at ${t}`);
    for (let t = from; t < to; t += 0.1) { const s = shotNow(shots, t); assert.ok(s.from <= t + 1e-6 && s.to >= t - 1e-6); const c = filmCam('auto', shots, clip, t, () => 0); assert.equal(c.kind, s.kind); assert.ok(c.eye.y >= 0.6 && Math.hypot(c.eye.x - c.look.x, c.eye.z - c.look.z) < 60, `${s.kind} at ${t}: near the rider`); }
  }
});
test('a camera that somebody chose stays, and the replay itself cuts as it always did', () => {
  const clip = ride(20), shots = shotsOf(clip, 0, 20, [M(9, 1, 1)]); for (const mode of ['chase', 'side', 'trailside', 'drone']) for (const t of [1, 7, 15]) assert.deepEqual(filmCam(mode, shots, clip, t, () => 0), camAt(mode, clip, t, () => 0)); for (const t of [1, 7, 15]) { assert.deepEqual(filmCam('auto', [], clip, t, () => 0), camAt('auto', clip, t, () => 0)); assert.equal(camAt('auto', clip, t, () => 0).kind, shotAt(clip, t).kind); }
});

// ---- words ----
test('the name comes up and goes, the trick is named while it is done and a moment after', () => {
  const m = M(5, 1.2, 740, 'Superman'), line = timeline(1.8, 7, [m]), n = line.at.length, all = Array.from({ length: n }, (_, i) => wordsAt(i, n, line, [m])); assert.equal(all[0].title, 0); assert.equal(all[45].title, 1); assert.equal(all[Math.ceil(FILM.TITLE[1] * 30)].title, 0);
  all.forEach((w, i) => { const t = line.at[i], on = t >= m.t - m.secs * MARKS.FROM && t <= m.t + MARKS.AFTER; assert.equal(!!w.trick, on, `at ${t}`); if (w.trick) { assert.equal(w.trick.words, 'Superman'); assert.ok(w.trick.k >= 0 && w.trick.k <= 1); } if (i) assert.ok(Math.abs((w.trick?.k || 0) - (all[i - 1].trick?.k || 0)) < 0.2 && Math.abs(w.title - all[i - 1].title) < 0.2, 'nothing flicks'); });
  assert.equal(wordsAt(all.findIndex((w) => w.trick) + 30, n, line, [m]).trick.k, 1); assert.equal(filmName(photoName('Whistler', 'A-Line', new Date(2027, 0, 2, 3, 4, 5))), 'dirtline-whistler-a-line-20270102-030405.mp4'); assert.deepEqual([fmtSize(4321), fmtSize(1.64e6), fmtSize(18.3e6)], ['4 KB', '1.6 MB', '18 MB']);
});

// ---- the file, taken apart again ----
function boxes(b, from = 0, to = b.length) { const v = new DataView(b.buffer, b.byteOffset), out = []; for (let o = from; o < to;) { const n = v.getUint32(o); assert.ok(n >= 8 && o + n <= to, 'a box ends inside the one it is in'); out.push({ type: String.fromCharCode(...b.subarray(o + 4, o + 8)), at: o, body: o + 8, end: o + n }); o += n; } return out; }
const IN = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'dinf']);
const find = (b, path, from = 0, to = b.length) => { const [k, ...rest] = path, hit = boxes(b, from, to).filter((x) => x.type === k); return rest.length ? hit.flatMap((h) => { assert.ok(IN.has(k)); return find(b, rest, h.body, h.end); }) : hit; };
const u32 = (b, o) => new DataView(b.buffer, b.byteOffset).getUint32(o), rows = (b, x, w) => Array.from({ length: u32(b, x.body + 4) }, (_, i) => Array.from({ length: w }, (_, k) => u32(b, x.body + 8 + (i * w + k) * 4)));
function read(b) {
  return find(b, ['moov', 'trak']).map((t) => {
    const one = (...p) => find(b, p, t.body, t.end)[0], stbl = (k) => one('mdia', 'minf', 'stbl', k), scale = u32(b, one('mdia', 'mdhd').body + 12), kind = String.fromCharCode(...b.subarray(one('mdia', 'hdlr').body + 8, one('mdia', 'hdlr').body + 12)), sz = stbl('stsz'), n = u32(b, sz.body + 8), sizes = Array.from({ length: n }, (_, i) => u32(b, sz.body + 12 + i * 4));
    const gaps = rows(b, stbl('stts'), 2).flatMap(([c, d]) => Array(c).fill(d)), late = stbl('ctts') ? rows(b, stbl('ctts'), 2).flatMap(([c, d]) => Array(c).fill(d)) : Array(n).fill(0), stco = rows(b, stbl('stco'), 1).map((r) => r[0]), stsc = rows(b, stbl('stsc'), 3), skip = one('edts', 'elst') ? u32(b, one('edts', 'elst').body + 12) : 0;
    const at = []; let i = 0; stco.forEach((o, c) => { const per = stsc.filter((r) => r[0] <= c + 1).pop()[1]; for (let k = 0; k < per; k++) { at.push(o); o += sizes[i++]; } }); assert.equal(i, n); assert.equal(gaps.length, n); let d = 0; const shown = gaps.map((g, i) => { const t = (d + late[i] - skip) / scale; d += g; return t; });
    return { kind, scale, sizes, at, shown, secs: u32(b, one('tkhd').body + 20) / 1000, keys: stbl('stss') ? rows(b, stbl('stss'), 1).map((r) => r[0] - 1) : null, entry: String.fromCharCode(...b.subarray(stbl('stsd').body + 12, stbl('stsd').body + 16)), size: [u32(b, one('tkhd').body + 76) / 65536, u32(b, one('tkhd').body + 80) / 65536], stsd: b.subarray(stbl('stsd').body, stbl('stsd').end) };
  });
}
const joined = (parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const sample = (i, us, dur, key, n) => ({ data: new Uint8Array(n).fill(i % 251), ts: Math.round(us), dur, key });
const film = (n, codec = 'avc1.640028') => ({ codec, w: 1080, h: 1920, desc: Uint8Array.of(1, 100, 0, 40), color: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false }, samples: Array.from({ length: n }, (_, i) => sample(i, i * 1e6 / 30, 33333, i % 60 === 0, 500 + (i * 37) % 300)) });
const noise = (secs, codec) => ({ codec, rate: 48000, channels: 2, desc: null, samples: Array.from({ length: Math.round(secs * 50) }, (_, i) => sample(i + 7, i * 20000, 20000, true, 90 + i % 9)) });
test('every picture and every bit of sound is where the file says, at the time it is for', () => {
  for (const [codec, snd] of [['avc1.640028', 'mp4a.40.2'], ['vp09.00.40.08', 'opus'], ['avc1.4d0028', null]]) {
    const video = film(205, codec), audio = snd ? noise(205 / 30, snd) : null, b = joined(mp4({ video, audio })); assert.deepEqual(boxes(b).map((x) => x.type), ['ftyp', 'moov', 'mdat'], 'what a player needs comes first');
    const T = read(b); assert.equal(T.length, snd ? 2 : 1); const [V, A] = T; assert.equal(V.kind, 'vide'); assert.deepEqual(V.size, [1080, 1920]); assert.equal(V.entry, codec.slice(0, 4)); near(V.secs, 205 / 30, 0.002); assert.deepEqual(V.keys, [0, 60, 120, 180]);
    for (const [t, src] of [[V, video], ...(A ? [[A, audio]] : [])]) src.samples.forEach((s, i) => { assert.equal(t.sizes[i], s.data.length); const got = b.subarray(t.at[i], t.at[i] + t.sizes[i]); assert.ok(got[0] === s.data[0] && got[got.length - 1] === s.data[0], `sample ${i}`); if (t === V) near(t.shown[i], i / 30, 2e-5, 'shown'); });
    if (A) { assert.equal(A.kind, 'soun'); assert.equal(A.entry, snd === 'opus' ? 'Opus' : 'mp4a'); near(A.secs, V.secs, 0.03); near(A.shown[50] - A.shown[0], 1, 1e-9); if (snd === 'opus') near(A.shown[0], -312 / 48000, 1e-9, 'what the encoder needs to get going is left out'); assert.ok(Math.abs(A.at[Math.round(3 * 50)] - V.at[90]) < 60000, 'sound lies beside its pictures'); }
  }
});
test('pictures that lean on a later one are shown in their own order', () => {
  const v = film(12), L = v.samples, order = [0, 3, 1, 2, 6, 4, 5, 9, 7, 8, 11, 10]; v.samples = order.map((i) => L[i]); const [V] = read(joined(mp4({ video: v }))); V.shown.forEach((t, k) => near(t, order[k] / 30, 2e-5, `picture ${order[k]}`)); near(V.secs, 0.4, 0.002);
});
test('runs are counted, and what cannot go into an MP4 is refused', () => { assert.deepEqual(runs([3, 3, 3, 4, 3]), [[3, 3], [1, 4], [1, 3]]); assert.deepEqual(runs([]), []); assert.throws(() => mp4({ video: { ...film(2), codec: 'vp8' } }), /no way to put vp8/); });

// ---- what a recording sounds like ----
const F = (o = {}) => ({ y: 0, speed: 10, crash: 0, crank: 0, sf: 0.2, sr: 0.2, skid: 0, brk: 0, bars: 0, tail: 0, sup: 0, noh: 0, cut: 0, ...o }), G = { y: 0, onTrail: true, rough: 0.1 };
test('a jump is quiet under the tyres and ends in a landing as hard as it was', () => {
  const e = new Ears(), v0 = 5, out = []; for (let i = 0; i < 90; i++) { const t = i / 30, a = t - 1, y = a > 0 ? Math.max(0, v0 * a - 4.905 * a * a) : 0; const r = e.step(t, F({ y }), G); if (r) out.push([t, y, r]); }
  assert.equal(out.length, 89); const lands = out.filter(([, , r]) => r.events.length); assert.equal(lands.length, 1); assert.equal(lands[0][2].events[0].type, 'land'); near(lands[0][0], 1 + 2 * v0 / 9.81, 0.07, 'when'); near(lands[0][2].events[0].impact, v0, 0.9, 'how hard'); for (const [, y, r] of out) if (y > 0.4) assert.equal(r.bike.grounded, false); else if (y === 0) assert.equal(r.bike.grounded, true);
});
test('a fall, legs, brakes, suspension and a spin are heard; a jump in time and the same moment twice are not', () => {
  const e = new Ears(); assert.equal(e.step(0, F(), G), null); let r = e.step(0.1, F({ crank: 0.8, brk: 0.7, sf: 0.3, skid: 0.4 }), G); assert.equal(r.pedal, true); assert.equal(r.bike.brakeOn, 0.7); near(r.bike.suspVF, 1, 1e-9); assert.equal(r.bike.skid, 0.4); near(r.bike.rough, 0.25, 1e-9); assert.equal(e.step(0.1, F(), G), null);
  r = e.step(0.2, F({ crank: 0.8, bars: 1 }), { ...G, onTrail: false }); assert.equal(r.pedal, false); near(r.bike.rough, 0.7, 1e-9); const spin = r.bike.sty.spin; assert.equal(spin.kind, 'bars'); assert.equal(e.step(0.25, F({ bars: 2 }), G).bike.sty.spin, spin, 'one spin is one spin'); assert.equal(e.step(0.3, F(), G).bike.sty.spin, null);
  assert.deepEqual(e.step(0.4, F({ crash: 1 }), G).events, [{ type: 'crash' }]); assert.deepEqual(e.step(0.5, F({ crash: 1 }), G).events, []); assert.equal(e.step(0.5 + EARS.JUMP + 0.01, F(), G), null); assert.equal(e.step(0.3, F(), G), null, 'back'); assert.equal(e.step(0.4, F({ cut: 1, y: 9 }), G), null, 'put back somewhere else');
  const s = new Ears(); s.step(0, F(), G, 0.25); near(hubRate(s.step(0.02, F(), G, 0.25).bike.speed), hubRate(10) / 4, 1e-9, 'slow motion sounds slow');
});
test('a tape keeps what would have been played, silently, and plays it each at its own picture', () => {
  const live = new Sound(); live.wake(true); const c = FakeCtx.last, before = c.calls.length, tape = new Tape(live); live.planks = false; live.loam = 0;
  for (let i = 0; i < 60; i++) { tape.at = i; c.currentTime += 0.5; live.rainLevel = 0.5; const b = { speed: 12, grounded: true, onTrail: true, skid: 0, rough: 0.2 }; live.update(0.5, b, false, 0); b.speed = 99; if (i === 30) { live.event({ type: 'land', impact: 5 }); live.thud(5); } } tape.on = false; live.thud(9);
  assert.equal(c.calls.length, before, 'nothing is heard meanwhile'); assert.equal(tape.list.length, 62); tape.stop(); live.thud(3); assert.ok(c.calls.length > before, 'it plays again');
  const off = new FakeCtx(), paper = paperFor(off), s = new Sound(); s.build(paper); playTape(tape, s, paper, 30); assert.equal(s.rainLevel, 0.5); assert.ok(s.tyre.g.gain.at(1) > 0.3, 'tyres'); assert.ok(s.rain.g.gain.at(1.9) > 0.05, 'rain'); assert.ok(s.tyre.g.gain.at(6) < 0.01, 'and it ends'); const starts = off.sources.filter((n) => n.stopped).map((n) => n.started); assert.ok(starts.some((t) => Math.abs(t - 1) < 1e-9), 'the landing is at picture 30');
  near(s.hubHz, hubRate(12), 1e-9, 'the bike as it was then, not as it is now'); for (const t of starts) assert.ok(t >= 0 && t <= 2); assert.equal(off.currentTime, 0);
});
test('a film is as loud as films are, and a quiet ride stays quiet', () => { near(loudness(1.7) * 1.7, 0.85, 1e-9); near(loudness(0.5) * 0.5, 0.85, 1e-9); assert.equal(loudness(0.01), 2.2); assert.equal(loudness(0), 1); });
test("the clock stands still between a film's pictures, and is the real one otherwise", () => { const a = clock.now(); near(a, performance.now(), 5); clock.hold(); const t = clock.now(), d = clock.date(); for (let i = 0; i < 2e6; i++); assert.equal(clock.now(), t); clock.step(0.1); near(clock.now() - t, 100, 1e-6); near(clock.date() - d, 100, 1e-3); clock.free(); near(clock.now(), performance.now(), 5); near(clock.date(), Date.now(), 5); });
