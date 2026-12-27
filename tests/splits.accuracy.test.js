// Split times (src/splits.js): the same places for everybody, the clock read on the line itself, a recorded run's splits to a few hundredths,
// who is ahead said right, and the parts of the trail add up to the time
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { SPLIT, Splits, lineSplits, sayGap, sections, sectionsHtml, splitPlaces, splitWords, verdict } from '../src/splits.js';
import { Run } from '../src/runs.js';
import { pointAt, polyLen } from '../src/trails.js';
import { GATE, splitShape } from '../src/gate.js';
import { Signs } from '../src/signs.js';
import { Crew, raceLog, raceTag } from '../src/crew.js';
import { Progress } from '../src/progress.js';
import { Sound } from '../src/sound.js';
import { FakeCtx, installGlobals } from './fakeaudio.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
// a winding trail of about n m, and somebody who rides it at v(share of the way) m/s, d m to the side of its middle
const trail = (n = 1000) => { const pts = Array.from({ length: Math.round(n / 5) + 1 }, (_, i) => ({ x: 30 * Math.sin(i / 14), z: i * 4.4 })); return { id: 'way/1', name: 'Test', kind: 'mtb', width: 1.4, pts, len: polyLen(pts) }; };
function ride(r, v, dt = 1 / 60, side = () => 0) { const run = new Run(r), sp = new Splits(r), hits = []; run.start(); let s = 0; const true_ = sp.places.map(() => null); let t = 0; for (let k = 0; k < 40000 && run.state === 'running'; k++) { const s0 = s; s += v(s / r.len) * dt; t += dt; sp.places.forEach((p, i) => { if (s0 < p && s >= p) true_[i] = t - dt + dt * (p - s0) / (s - s0); }); const p = pointAt(r.pts, Math.min(s, r.len)), o = side(s); run.tick(dt, { p: { x: p.x - p.dz * o, y: 0, z: p.z + p.dx * o }, yaw: 0 }); const h = sp.tick(run.at, run.t); if (h) hits.push(h); } return { run, sp, hits, want: true_ }; }

test('none on a short trail, up to three on a long one, evenly between the gate and the line; by its length alone', () => {
  assert.deepEqual([120, 259, 260, 799, 800, 1899, 1900, 6000].map((l) => splitPlaces(l).length), [0, 0, 1, 1, 2, 2, 3, 3]);
  for (const len of [300, 900, 2500]) { const P = splitPlaces(len), n = P.length; P.forEach((s, i) => near(s, (len - SPLIT.END) * (i + 1) / (n + 1))); assert.ok(P.at(-1) < len - 80); }
});
test('the clock is read on the line, not at the next picture, on slow phones as on fast ones; each split once', () => {
  const r = trail(1300); for (const dt of [1 / 120, 1 / 60, 1 / 18]) { const { hits, want, sp } = ride(r, (f) => 7 + 5 * Math.sin(f * 9), dt); assert.deepEqual(hits.map((h) => h.i), [0, 1]); hits.forEach((h, i) => near(h.t, want[i], 0.02)); assert.deepEqual(sp.times, hits.map((h) => h.t)); }
  const s = new Splits({ len: 1000 }); assert.equal(s.tick(10, 1), null); const P = s.places; near(s.tick(P[0] + 5, 11).t, 1 + 10 * (P[0] - 10) / (P[0] - 5)); assert.equal(s.tick(P[0] + 5, 12), null);
});
test('a recorded run gives the splits it had, also one sent to you with every other entry only; places it never came by are left out', () => {
  const r = trail(2300), { run, hits } = ride(r, (f) => 9 + 4 * Math.sin(f * 12), 1 / 60, (s) => Math.sin(s / 20) * 0.6), P = splitPlaces(r.len), L = lineSplits(r, P, run.ghost); assert.equal(L.length, 3); L.forEach((t, i) => near(t, hits[i].t, 0.06));
  const half = []; for (let i = 0; i < run.ghost.length; i += 8) half.push(...run.ghost.slice(i, i + 4)); lineSplits(r, P, half, 0.2).forEach((t, i) => near(t, hits[i].t, 0.08));
  assert.deepEqual(lineSplits(r, P, null), [null, null, null]); assert.deepEqual(lineSplits(r, P, []), [null, null, null]); const cut = lineSplits(r, P, run.ghost.slice(0, Math.floor(hits[1].t * 10) * 4 - 40)); assert.ok(cut[0] > 0 && cut[1] === null && cut[2] === null);
  const away = run.ghost.map((v, i) => (i % 4 === 0 ? v + 60 : v)); assert.deepEqual(lineSplits(r, P, away), [null, null, null]);
});
test('what is said: ahead in green with a minus, behind with a plus; in a race your place and the gap to the first, or to the next if you are it', () => {
  assert.deepEqual([-0.421, 0.42, 0, 12.34, -9.994].map(sayGap), ['−0.42', '+0.42', '+0.00', '+12.3', '−9.99']); const ref = { name: 'your best', times: [14.74, null, 50] };
  assert.deepEqual(splitWords(0, 14.32, ref), { label: 'Split 1', gap: '−0.42', good: true, of: 'on your best', place: 0 }); assert.equal(splitWords(0, 15, ref).good, false); assert.equal(splitWords(1, 15, ref).gap, ''); assert.equal(splitWords(0, 15, null).gap, ''); assert.equal(splitWords(0, 14.74 + SPLIT.MOST + 1, ref).gap, '');
  assert.deepEqual(splitWords(1, 20, ref, [21, 19.5, 18, null]), { label: 'Split 2', gap: '+2.00', good: false, of: 'on the first', place: 3 }); assert.deepEqual(splitWords(0, 17.2, null, [21, 18, null]), { label: 'Split 1', gap: '−0.80', good: true, of: 'on the next', place: 1 }); assert.deepEqual(splitWords(0, 17, null, [null]), { label: 'Split 1', gap: '', good: true, of: 'first here', place: 1 });
});
test('the parts add up to the time, and their gaps to the gap; the sentence names the right one', () => {
  const mine = [12, 25.5, 40], other = [11, 25, 41], S = sections(mine, other); near(S.reduce((a, s) => a + s.t, 0), 40); near(S.reduce((a, s) => a + s.d, 0), -1); assert.deepEqual(S.map((s) => +s.d.toFixed(2)), [1, -0.5, -1.5]); assert.equal(verdict(S, 'x'), 'You won it in the last part.');
  assert.equal(verdict(sections([12, 26, 43], [11.9, 24, 41]), 'x'), 'Most of it went in part 2.'); assert.equal(verdict(sections([10, 20, 30], other), 'gold'), 'Faster than gold in every part.'); assert.equal(verdict(sections(mine), 'x'), ''); assert.deepEqual(sections([12]), []); assert.deepEqual(sections([12, undefined, 40]), []); assert.ok(sections(mine, [11, null, 41]).every((s) => s.d === null)); assert.ok(sections(mine, [11, 41]).every((s) => s.d === null));
  const h = sectionsHtml(S, '<b>', (s) => s.replace(/</g, '&lt;')); assert.equal((h.match(/class="up"/g) || []).length, 2); assert.equal((h.match(/class="down"/g) || []).length, 1); assert.ok(h.includes('−1.50') && h.includes('--n:3') && h.includes('&lt;b>') && !h.includes('<b>.')); assert.equal(sectionsHtml([], 'x'), '');
});
test('friends in a group run: when each came by, on their own clock; those who are not there yet, or ride something else, have none', () => {
  const sent = [], c = Object.create(Crew.prototype); c.group = { key: 'k', joined: true, results: new Map([['b', { time: 40 }]]) }; const peer = (id, tag, hist) => { const p = { id, name: id.toUpperCase() }; for (const [at, t] of hist) raceLog(p, { tag, at, t }); return [id, p]; };
  c.peers = new Map([peer('a', raceTag('k'), [[0, 0], [100, 10], [200, 18]]), peer('b', raceTag('k'), [[0, 0], [400, 38]]), peer('c', raceTag('z'), [[0, 0], [400, 38]])]); assert.deepEqual(c.passed(150).map((p) => [p.name, p.t, p.time]), [['A', 14, null], ['B', 14.25, 40]]); assert.deepEqual(c.passed(300).map((p) => p.t), [null, 28.5]); c.group.joined = false; assert.deepEqual(c.passed(150), []); void sent;
});
test('the flags: a pole on each side clear of the trail, the flag away from it, high enough to be seen over the grass; one side only where there is room for one', () => {
  for (const sides of [[-1, 1], [1]]) { const s = splitShape(1.3, sides, [0, -0.4]), X = [], Y = []; for (let i = 0; i < s.p.length; i += 3) { X.push(s.p[i]); Y.push(s.p[i + 1]); assert.ok(Math.abs(s.p[i]) > 1.2, 'nothing over the trail'); } assert.ok(Math.max(...X) < 1.3 + GATE.FLAG.WIDE + 0.1); assert.equal(Math.min(...X) < 0, sides.length === 2); near(Math.max(...Y), GATE.FLAG.TOP + 0.08, 0.05); assert.ok(Math.min(...Y) < -0.4); assert.equal(s.i.length % 3, 0); assert.ok(s.i.every((i) => i < s.p.length / 3));
    // seen from the front, the face you see is the one whose words run to your right: the picture's row goes the way of a letter
    const P = new THREE.Vector3(), Q = new THREE.Vector3(), R = new THREE.Vector3(); let faces = 0; for (let i = 0; i < s.i.length; i += 3) { const [a, b, c] = s.i.slice(i, i + 3), uv = (k) => [s.t[k * 2], s.t[k * 2 + 1]]; if (![a, b, c].every((k) => uv(k)[1] > 1 - GATE.CLOTH / GATE.PX[1])) continue; P.fromArray(s.p, a * 3); Q.fromArray(s.p, b * 3).sub(P); R.fromArray(s.p, c * 3).sub(P); const n = Q.clone().cross(R); if (Math.abs(n.z) < 1e-5) continue; faces++;
      const [ua, va] = uv(a), [ub, vb] = uv(b), [uc, vc] = uv(c), turn = (ub - ua) * (vc - va) - (uc - ua) * (vb - va); assert.ok(turn > 0, 'not in mirror writing'); } assert.equal(faces, sides.length * 2 * 14 * 5 * 2); }
});
test('they stand where the clock is read, with the gates of the run; none where a tree or the road leaves no room', () => {
  installGlobals(); const r = trail(1300), free = { on: true }, root = new THREE.Group(), S = new Signs(root, { has: () => true, ground: () => 5, trail: () => 5, clear: (x) => free.on && Number.isFinite(x) }); const doc = globalThis.document.createElement; globalThis.document.createElement = () => ({ width: 1, height: 1, getContext: () => new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : k in t ? t[k] : () => ({})), set: (t, k, v) => ((t[k] = v), true) }) });
  try { S.run(r); for (let i = 0; i < 6; i++) S.update(0, 0); const g = S.gates.filter((o) => typeof o.word === 'number'); assert.deepEqual(g.map((o) => o.word), [1, 2]); splitPlaces(r.len).forEach((s, i) => { const p = pointAt(r.pts, s); near(g[i].mesh.position.x, p.x); near(g[i].mesh.position.z, p.z); }); free.on = false; S.run(null); assert.equal(root.children.filter((m) => m.name === 'split').length, 0); S.run(r); for (let i = 0; i < 6; i++) S.update(0, 0); assert.ok(S.gates.filter((o) => typeof o.word === 'number').every((o) => o.none && !o.mesh)); } finally { globalThis.document.createElement = doc; }
});
test('a clean sweep counts, and the pip at a split sounds higher when you are up', () => {
  const p = new Progress(); assert.ok(p.swept().some((a) => a.id === 'parts1')); assert.equal(p.stats.sweeps, 1); installGlobals(); globalThis.document.hidden = false; const s = new Sound(); s.split(true); s.wake(true); const c = FakeCtx.last, tone = (g) => { const n = c.oscs.length; s.split(g); return c.oscs.slice(n).map((o) => o.frequency.value); }; const up = tone(true), down = tone(false); assert.equal(up.length, 2); assert.ok(up[1] > up[0] && down[1] < down[0]);
});
