// Building a trail together (src/plans.js): whatever two or three do to it at once, and in whatever order they hear of it, all of them
// end up with the same trail, and nothing anybody did is lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAN, Plan, Plans } from '../src/plans.js';
import { decodeTrail, encodeTrail } from '../src/drawn.js';
import { cleanPlan } from '../src/crew.js';
import { rng } from '../src/geo.js';

const line = (n = 12, dx = 0) => Array.from({ length: n }, (_, i) => ({ lat: 46.5 - i * 0.0004, lon: 8.1 + Math.sin(i) * 0.0002 + dx })), P = (k, s, size = 1) => ({ k, size, s });
const trail = (o = {}) => { const t = decodeTrail(encodeTrail({ name: 'Old mill', style: 3, grade: 2, pts: line(), pieces: [], ...o })); assert.ok(t); return t; };
const seen = (t) => t && encodeTrail(t);
// a crew of them, with a clock and a wire that can lie about, mix things up and lose some
function crew(n) {
  const W = { now: 1e5, wire: [] }; W.all = Array.from({ length: n }, (_, i) => { const me = { id: `r${i}`, t: null, busy: false, told: [], got: [] };
    me.plans = new Plans({ clock: () => W.now, draft: () => me.t, busy: () => me.busy, id: () => `plan${i}`, show: (p) => { me.t = p.trail; }, send: (m) => { const w = cleanPlan(JSON.parse(JSON.stringify(m))); assert.ok(w, 'the crew takes it'); for (let k = 0; k < n; k++) if (k !== i) W.wire.push([k, i, w]); } }); me.plans.tie = (i + 1) / 100; return me; });
  W.run = (ms, luck = null) => { for (let t = 0; t < ms; t += 100) { W.now += 100; for (const m of W.all) m.plans.tick(); const Q = W.wire; W.wire = []; while (Q.length) { const [to, from, w] = Q.splice(luck ? Math.floor(luck() * Q.length) : 0, 1)[0]; if (luck && luck() < 0.15) continue; if (luck && luck() < 0.3) { W.wire.push([to, from, w]); continue; } const r = W.all[to].plans.hear(`r${from}`, `Rider ${from}`, w); if (r && r.k === 'built') W.all[to].t = null; if (r) W.all[to].got.push(r); } } };
  return W;
}
const join = (me) => { me.t = me.plans.join(me.plans.first); };

test('a friend sees your trail grow while you draw it, and when you stop it is gone', () => {
  const W = crew(2), [a, b] = W.all; W.run(2000); assert.equal(b.plans.first, null, 'nobody draws');
  a.t = trail(); W.run(300); assert.equal(seen(b.plans.first.trail), seen(a.t)); assert.deepEqual(b.plans.first.names, ['Rider 0']); assert.equal(b.got[0].k, 'new');
  a.t = trail({ pieces: [P(0, 60)] }); W.run(900); assert.equal(seen(b.plans.first.trail), seen(a.t)); a.t = null; a.plans.leave(); W.run(200); assert.equal(b.plans.first, null);
  // one that goes without a word is out of it after a while
  a.t = trail(); W.run(1000); assert.ok(b.plans.first); a.plans.tick = () => {}; W.run(PLAN.LIVE + 500); assert.equal(b.plans.first, null);
});
test('two put pieces on it in the same moment: both are there, for both; one that is taken off is gone', () => {
  const W = crew(2), [a, b] = W.all; a.t = trail({ pieces: [P(0, 60), P(3, 120)] }); W.run(1000); join(b); W.run(1500); assert.deepEqual(a.plans.own.names, ['Rider 1']); assert.deepEqual(b.plans.own.names, ['Rider 0']);
  a.t = { ...a.t, pieces: [...a.t.pieces, P(1, 200)] }; b.t = { ...b.t, pieces: [P(3, 120), P(6, 250)] }; W.run(2000);
  for (const m of W.all) assert.deepEqual(m.t.pieces.map((p) => p.s), [120, 200, 250]);
  // put back where it was, after it had been taken off
  a.t = { ...a.t, pieces: [P(0, 60), ...a.t.pieces] }; W.run(1500); assert.deepEqual(b.t.pieces.map((p) => p.s), [60, 120, 200, 250]);
  // one renames it while the other draws the line anew and a third thing happens to its style
  a.t = { ...a.t, name: 'Mill run' }; b.t = { ...b.t, pts: trail({ pts: line(16) }).pts }; W.run(2000); for (const m of W.all) { assert.equal(m.t.name, 'Mill run'); assert.equal(m.t.pts.length, 16); assert.equal(m.t.pieces.length, 4); }
  // another style holds no pieces, but they are there again when it is turned back
  b.t = { ...b.t, style: 0, pieces: [] }; W.run(1500); assert.equal(a.t.style, 0); a.t = { ...a.t, style: 3, pieces: a.plans.own.pieces }; W.run(1500); assert.equal(b.t.pieces.length, 4);
});
test('three of them, with words late, mixed up and lost: in the end all have the same trail', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const W = crew(3), luck = rng(seed), [a, b, c] = W.all; a.t = trail({ pieces: [P(0, 60)] }); W.run(1000); join(b); join(c); const put = new Set([60]);
    for (let n = 0; n < 40; n++) { const m = W.all[Math.floor(luck() * 3)], s = 20 + Math.floor(luck() * 400); if (luck() < 0.6) { m.t = { ...m.t, pieces: [...m.t.pieces.filter((p) => p.s !== s), P(Math.floor(luck() * 8), s)].sort((x, y) => x.s - y.s) }; put.add(s); } else if (luck() < 0.6) m.t = { ...m.t, pieces: m.t.pieces.slice(1) }; else if (luck() < 0.5) m.t = { ...m.t, name: `Run ${n}` }; else m.t = { ...m.t, pts: trail({ pts: line(12 + n % 9) }).pts }; W.run(100 + luck() * 900, luck); }
    W.run(PLAN.BEAT * 3); assert.equal(seen(a.t), seen(b.t), `seed ${seed}`); assert.equal(seen(b.t), seen(c.t), `seed ${seed}`); assert.ok(a.t.pieces.length > 0 && a.t.pieces.every((p) => put.has(p.s)));
    const before = W.all.map((m) => m.plans.own.v); W.run(PLAN.BEAT * 3); assert.deepEqual(W.all.map((m) => m.plans.own.v), before, 'and nothing goes back and forth');
  }
});
test('what comes while your finger is on it waits until you let go, and is not lost', () => {
  const W = crew(2), [a, b] = W.all; a.t = trail({ pieces: [P(0, 60)] }); W.run(1000); join(b); W.run(1500); a.busy = true; const held = a.t; b.t = { ...b.t, pieces: [...b.t.pieces, P(2, 180)] }; W.run(1500); assert.equal(a.t, held);
  a.t = { ...a.t, pieces: [P(0, 90)] }; a.busy = false; W.run(1500); for (const m of W.all) assert.deepEqual(m.t.pieces.map((p) => p.s), [90, 180]);
});
test('when one builds it, all who drew it get the very same trail', () => {
  const W = crew(3), [a, b, c] = W.all; a.t = trail({ pieces: [P(0, 60)] }); W.run(100); a.plans.own.was = 'drawn-abc123'; W.run(6000); join(b); W.run(1000); const t = trail({ pieces: [P(0, 60), P(1, 130)] }); a.t = null; a.plans.leave(t.code); W.run(200);
  const r = b.got.at(-1), s = c.got.at(-1); assert.equal(r.k, 'built'); assert.equal(r.mine, true); assert.equal(r.trail.id, t.id); assert.equal(r.was, 'drawn-abc123'); assert.equal(s.mine, false); assert.equal(c.plans.first, null);
});
test('it stays small, and nonsense off the wire does nothing', () => {
  const p = new Plan('abcd'); let t = trail(); for (let i = 0; i < 300; i++) { t = { ...t, pieces: [P(i % 8, 20 + i)] }; p.mine(t, 0.1); } assert.ok([...p.P.values()].filter((q) => !q.on).length <= PLAN.OFF); assert.ok(JSON.stringify(p.word).length < 3000);
  const s = new Plans({ clock: () => 5, draft: () => null, busy: () => false, show() {}, send() {}, id: () => 'aaaa' }), code = trail().code;
  for (const m of [{}, { o: 5 }, { o: 'x y' }, { o: 'abcd', w: 'zz' }, { o: 'abcd', w: code, e: 2 }, { o: 'abcd', e: 1 }]) assert.equal(s.hear('x', 'X', m), null);
  s.hear('x', 'X', { o: 'efgh', w: code, s: ['a', NaN, {}], p: 'no', x: [[99, 1, 5, 3], [1, 1, -4, 2], 'x', null] }); assert.equal(s.first, null, 'without stamps there is nothing to show'); assert.equal(s.live.get('efgh').P.size, 0);
  for (const m of [null, {}, { o: 'abcd' }, { o: '', w: code }, { o: 'abcd', w: '<b>' }]) assert.equal(cleanPlan(m), null); for (let i = 0; i < 20; i++) s.hear('x', 'X', { o: `plan${i}`, w: code, s: [1, 1, 1] }); assert.ok(s.live.size <= PLAN.MOST);
});
