// The aerial photo on a line that drops things (sureSquare in src/loader.js, pieceOf in src/pixels.js, betterPhoto in
// src/world.js): nobody rides over plain green squares because a download failed, and a good photo is never swapped for a worse one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sureSquare, SURE } from '../src/loader.js';
import { pieceOf } from '../src/pixels.js';
import { betterPhoto, askAgain, askIn, World, QUALITY } from '../src/world.js';

// a line on a clock of its own: `fate(url, nth)` says after how many ms a square comes, or fails (negative)
const line = (fate) => {
  let t = 0; const asked = [], nth = {};
  const get = async (url, ms) => { asked.push(url); const f = fate(url, nth[url] = (nth[url] || 0) + 1), d = Math.abs(f); t += Math.min(d, ms); if (f < 0 || d > ms) throw new Error('lost'); return url; };
  return { asked, get, now: () => t, wait: async (ms) => { t += ms; }, ask: (z, x, y, shared) => sureSquare(get, '{z}/{x}/{y}', z, x, y, shared, SURE, () => t, async (ms) => { t += ms; }) };
};

test('a square that comes is asked for once; one that failed at once is asked for again', async () => {
  const good = line(() => 100); assert.deepEqual(await good.ask(16, 11, 6), { p: '16/11/6', up: 0, at: [0, 0] }); assert.equal(good.asked.length, 1);
  const twice = line((u, n) => (n < 2 ? -50 : 100)); assert.deepEqual(await twice.ask(16, 11, 6), { p: '16/11/6', up: 0, at: [0, 0] }); assert.deepEqual(twice.asked, ['16/11/6', '16/11/6']);
});

test('one that can\'t be had is cut out of the coarser square over it, the right piece of it, and four neighbours ask for that once', async () => {
  const L = line((u) => (u.startsWith('16/') ? -20 : 60)), shared = new Map(), got = [];
  for (const [x, y] of [[10, 6], [11, 6], [10, 7], [11, 7]]) got.push(await L.ask(16, x, y, shared));
  assert.deepEqual(got.map((g) => [g.p, g.up, ...g.at]), [['15/5/3', 1, 0, 0], ['15/5/3', 1, 1, 0], ['15/5/3', 1, 0, 1], ['15/5/3', 1, 1, 1]]); assert.equal(L.asked.filter((u) => u === '15/5/3').length, 1);
  const deep = line((u) => (u.startsWith('14/') ? 60 : -20)); assert.deepEqual(await deep.ask(16, 11, 6), { p: '14/2/1', up: 2, at: [3, 2] });
  assert.equal(await line(() => -20).ask(16, 11, 6), null, 'nothing anywhere: null, not a wait');
});

test('a line that hangs is not waited for twice, and never longer than the whole time it has', async () => {
  const L = line((u) => (u.startsWith('16/') ? 1e6 : 900)), r = await L.ask(16, 11, 6);
  assert.equal(r.up, 1); assert.equal(L.asked.length, 2, 'not asked for again after a whole wait'); assert.ok(L.now() <= SURE.FIRST + 900);
  const dead = line(() => 1e6); assert.equal(await dead.ask(16, 11, 6), null); assert.ok(dead.now() <= SURE.ALL, `${dead.now()} ms`);
});

test('two lines in three fail: hardly a square is left bare', async () => {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, L = line(() => (rnd() < 0.5 ? -30 : 80)); let bare = 0, sharp = 0;
  for (let i = 0; i < 400; i++) { const r = await L.ask(16, i, 3); if (!r) bare++; else if (!r.up) sharp++; }
  assert.ok(bare < 30 && sharp > 270, `${bare} bare, ${sharp} sharp of 400`);
});

test('the piece is the same ground at the same place: a slope in the coarse photo goes on across the four squares', () => {
  const W = 64, px = new Uint8Array(W * W * 4); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) px.set([x * 3, y * 3, 80, 255], (y * W + x) * 4);
  for (const at of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const c = pieceOf({ w: W, px }, 2, at, 64); assert.equal(c.w, 64);
    for (let y = 2; y < 62; y += 7) for (let x = 2; x < 62; x += 5) { const o = (y * 64 + x) * 4, X = at[0] * 32 + (x + 0.5) / 2 - 0.5, Y = at[1] * 32 + (y + 0.5) / 2 - 0.5; assert.ok(Math.abs(c.px[o] - X * 3) <= 0.51 && Math.abs(c.px[o + 1] - Y * 3) <= 0.51, `${at} ${x} ${y}`); assert.deepEqual([c.px[o + 2], c.px[o + 3]], [80, 255]); }
  }
  const same = pieceOf({ w: W, px }, 1, [0, 0], W); assert.deepEqual(same.px, px, 'a whole one at its own size is itself');
});

test('a photo goes up when it is better than what is there, and never bare squares over a whole one', () => {
  const none = { k: -1 }, whole = { k: 0, canopy: 1 }, patchy = { k: 2, canopy: 1, imgSharp: 9, imgBare: 0 }, holes = { k: 2, canopy: 1, imgSharp: 9, imgBare: 3 };
  assert.ok(betterPhoto(none, 0, { bare: 3, sharp: 1 }), 'anything is better than nothing'); assert.ok(!betterPhoto(whole, 2, { bare: 1, sharp: 15 }), 'no green square over a good photo'); assert.ok(betterPhoto(whole, 2, { bare: 0, sharp: 9 }));
  assert.ok(!betterPhoto(patchy, 2, { bare: 0, sharp: 9 }), 'the same again: not a second time'); assert.ok(betterPhoto(patchy, 2, { bare: 0, sharp: 10 })); assert.ok(betterPhoto(holes, 2, { bare: 2, sharp: 9 })); assert.ok(!betterPhoto(holes, 2, { bare: 3, sharp: 9 }));
  assert.ok(betterPhoto({ k: 1 }, 1, { bare: 0, sharp: 2, canopy: 1 }), 'the woods come with it');
  assert.ok(askAgain({ ok: true, bare: 1, partial: true }, 50, 4) && askAgain({ ok: false }, 50, 4), 'bare ground is asked for as long as it is bare'); assert.ok(!askAgain({ ok: true, bare: 0, partial: true }, 4, 4) && !askAgain({ ok: true }, 0, 4)); assert.equal(askIn(50, 2000), 30000);
});

test('in the world: a tile with bare squares keeps asking, is given its trees anew, and then rests', async () => {
  const w = Object.create(World.prototype), jobs = [], up = []; let now = 0; const real = performance.now; performance.now = () => now;
  try {
    Object.assign(w, { q: QUALITY.low, frame: { lat0: 44, lon0: -121 }, tiles: new Map(), baked: null, imagery: { url: '{z}/{x}/{y}', max: 19 }, woods: null, disposed: false, loader: { request: (job) => new Promise((done) => jobs.push({ job, done })) }, upload: (p, fn) => up.push(fn) });
    const t = { key: 'k', z: 14, tx: 1, ty: 1, ring: 0, state: 'ready', k: -1, wantK: 1, mesh: { material: {} } }; w.tiles.set('k', t);
    const show = () => { while (up.length) { up.shift(); t.imgPending = false; t.k = 1; t.canopy = new Uint8Array(4); t.trees = {}; } }, give = async (r) => { jobs.at(-1).done({ ok: true, canopy: new Uint8Array(4), bitmap: {}, ...r }); await null; await null; };
    w.requestImagery(t, true); assert.deepEqual(jobs[0].job.from, ['{z}/{x}/{y}', 15, 2, 2]); await give({ partial: true, sharp: 2, bare: 1 }); show();
    for (let i = 0; i < 9; i++) { now += 31000; w.checkImagery(now); assert.equal(jobs.length, i + 2, 'still asking'); assert.ok(jobs.at(-1).job.trees, 'with its trees'); await give({ partial: true, sharp: 2, bare: 1 }); assert.equal(up.length, 0, 'the same again is not put up'); }
    now += 31000; w.checkImagery(now); await give({ partial: false, sharp: 4, bare: 0 }); assert.equal(up.length, 1); show();
    now += 1e6; w.checkImagery(now); assert.equal(jobs.length, 11, 'whole: done');
  } finally { performance.now = real; }
});
