// A tile worker that never answers doesn't keep anybody from riding (src/loader.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Loader, SILENT } from '../src/loader.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// answers: (job) -> reply after `ms`, or nothing ever
const worker = (made, answers, ms = 1) => { const w = { got: [], ended: false, terminate() { this.ended = true; }, postMessage(m) { this.got.push(m); if (answers) setTimeout(() => !this.ended && this.onmessage({ data: { id: m.id, ok: true, by: made.indexOf(w) } }), ms); } }; made.push(w); return w; };
const loader = (kinds, silent = 40) => { const made = [], byHand = [], l = new Loader({ usable: () => true, silent, make: () => worker(made, kinds[made.length]), here: async (j) => { byHand.push(j); return { ok: true, by: 'page' }; } }); return { l, made, byHand }; };

test('a worker that speaks is the only one, however long it is busy after', async () => {
  const { l, made } = loader([true]); assert.equal((await l.request({ kind: 'height', urgent: true })).by, 0); await wait(100); await l.request({ kind: 'mesh' }); assert.equal(made.length, 1); assert.ok(!made[0].ended);
});
test('a silent one gets a second beside it, which is asked the same and stays', async () => {
  const { l, made, byHand } = loader([false, true]), png = new ArrayBuffer(8), t0 = Date.now();
  const [a, b] = await Promise.all([l.request({ kind: 'height', urgent: true, url: 'a', png }), l.request({ kind: 'height', urgent: true, url: 'b' })]);
  assert.equal(a.by, 1); assert.equal(b.by, 1); assert.ok(Date.now() - t0 < 1000); assert.ok(made[0].ended && !made[1].ended); assert.equal(l.worker, made[1]); assert.equal(byHand.length, 0);
  assert.deepEqual(made[1].got.map((m) => [m.url, 'png' in m]), [['a', false], ['b', false]], 'given away once, the picture is fetched again'); assert.equal(l.pending.size, 0);
  await l.request({ kind: 'mesh' }); assert.equal(made.length, 2);
});
test('the first may still wake up before the second: then that one stays, and nothing is answered twice', async () => {
  const made = [], l = new Loader({ usable: () => true, silent: 30, make: () => worker(made, true, made.length ? 200 : 50) }); let n = 0; const r = await l.request({ kind: 'height', urgent: true }).then((v) => { n++; return v; });
  assert.equal(r.by, 0); assert.ok(made[1].ended); await wait(250); assert.equal(n, 1); assert.equal(l.worker, made[0]);
});
test('two silent ones, or one that breaks: the page does the work itself, what was asked before too', async () => {
  const { l, byHand } = loader([false, false]); assert.equal((await l.request({ kind: 'height', urgent: true, url: 'x' })).by, 'page'); assert.equal(l.worker, null); assert.equal((await l.request({ kind: 'height', url: 'y' })).by, 'page'); assert.deepEqual(byHand.map((j) => j.url), ['x', 'y']);
  const two = loader([false]), p = two.l.request({ kind: 'height', urgent: true, url: 'z' }); two.made[0].onerror(); assert.equal((await p).by, 'page');
});
test('soon enough for somebody at a loading screen, late enough for a slow phone to start one', () => { assert.ok(SILENT >= 6000 && SILENT <= 12000); });
