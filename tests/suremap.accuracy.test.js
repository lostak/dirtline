// The map's own data on a line that drops things (again, bytesOf in src/loader.js): one lost tile was a quarter of the village's
// houses, roads and lakes gone for the whole ride, and one lost list of tiles all of them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { again, bytesOf } from '../src/loader.js';

const clock = (cost = 0) => { const c = { t: 0, waits: [], n: 0 }; c.o = { now: () => c.t, wait: async (ms) => { c.waits.push(ms); c.t += ms; } }; c.fn = (fails, what = 'x') => async () => { c.t += cost; if (c.n++ < fails) throw new Error(`lost ${c.n}`); return what; }; return c; };

test('what comes is not asked for twice; what fails is, with longer and longer pauses, and then it is given up', async () => {
  const a = clock(); assert.equal(await again(a.fn(0), undefined, a.o), 'x'); assert.deepEqual([a.n, a.waits], [1, []]);
  const b = clock(); assert.equal(await again(b.fn(3), undefined, b.o), 'x'); assert.deepEqual([b.n, b.waits], [4, [400, 1200, 3000]]);
  const c = clock(); await assert.rejects(again(c.fn(99), undefined, c.o), /lost 5/); assert.deepEqual([c.n, c.t], [5, 10600]);
});

test('a line that hangs is not hung on to for ever, and one who left is not waited for', async () => {
  const a = clock(15000); await assert.rejects(again(a.fn(99), undefined, a.o)); assert.equal(a.n, 2, 'two whole waits, no more'); assert.ok(a.t <= 31000);
  const s = { aborted: false }, b = clock(); await assert.rejects(again(async () => { b.n++; s.aborted = true; throw new Error('gone'); }, undefined, { ...b.o, signal: s }), /gone/); assert.equal(b.n, 1);
});

test('nothing there is an answer, a server in trouble is not', async () => {
  const get = (status, ok = false) => async () => ({ status, ok, arrayBuffer: async () => new ArrayBuffer(3) });
  assert.equal((await bytesOf('u', {}, 1, get(200, true))).byteLength, 3); for (const s of [204, 404]) assert.equal(await bytesOf('u', {}, 1, get(s, s === 204)), null);
  for (const s of [429, 500, 503]) await assert.rejects(bytesOf('u', {}, 1, get(s)), new RegExp(`${s}`));
  // (and a tile that breaks off half way is asked for again too)
  let n = 0; const half = async () => ({ status: 200, ok: true, arrayBuffer: async () => { if (n++ < 1) throw new Error('cut'); return new ArrayBuffer(9); } }), c = clock(); assert.equal((await again(() => bytesOf('u', {}, 1, half), undefined, c.o)).byteLength, 9); assert.equal(n, 2);
});

test('half of all downloads lost: of a thousand map tiles about thirty are gone, not five hundred', async () => {
  let s = 11, gone = 0; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 1000; i++) { const c = clock(); await again(async () => { if (rnd() < 0.5) throw new Error('lost'); }, undefined, c.o).catch(() => gone++); } assert.ok(gone < 50, `${gone} of 1000`);
});
