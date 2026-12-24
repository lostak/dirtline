// A map tile's photo as the rider moves about (src/world.js requestImagery, checkImagery): what was fetched for a hill far off
// is a coarse photo without the woods, and once you are there the tile must get the rest, whatever was under way at the time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, QUALITY } from '../src/world.js';

const q = QUALITY.low, wantK = (ring) => q.img[ring];
function setup() {
  const w = Object.create(World.prototype), jobs = [], up = [];
  Object.assign(w, { q, frame: { lat0: 44, lon0: -121 }, tiles: new Map(), baked: null, imagery: { url: 'x{z}/{x}/{y}', max: 19 }, woods: null, disposed: false, loader: { request: (job) => new Promise((done) => jobs.push({ job, done })) },
    upload: (pri, fn) => up.push(fn), imageryJob: (z, tx, ty, zi, size) => ({ urls: [], size }) });
  const t = { key: 'k', z: 14, tx: 1, ty: 1, ring: 2, state: 'ready', k: -1, wantK: wantK(2), mesh: { material: {} } }; w.tiles.set('k', t);
  // what the page does with a photo, without a graphics card
  const land = async (i, more = {}) => { const { job, done } = jobs[i]; done({ ok: true, canopy: job.trees ? new Uint8Array(4) : null, ...more }); await null; await null; };
  const show = () => { while (up.length) { up.shift(); t.imgPending = false; const j = jobs.at(-1).job; t.k = Math.log2(j.size / 256); if (j.trees) t.canopy = new Uint8Array(4); } };
  const come = (ring) => { t.ring = ring; t.wantK = wantK(ring); };
  return { w, t, jobs, up, land, show, come };
}

test('you arrive while the tile\'s far photo is still on its way: it gets its sharp photo and its woods all the same', async () => {
  const { w, t, jobs, land, show, come } = setup(); w.requestImagery(t); assert.equal(jobs.length, 1); assert.equal(jobs[0].job.trees, null, 'far off: no trees looked for'); assert.ok(t.imgPending);
  come(0); w.checkImagery(1000); assert.equal(jobs.length, 1, 'one at a time');
  await land(0); w.checkImagery(2000); assert.equal(jobs.length, 1, 'it has come, but is not up yet: the tile does not know what it has'); show();
  assert.ok(w.wantsImage(t)); w.checkImagery(3000); assert.equal(jobs.length, 2); assert.ok(jobs[1].job.trees); assert.equal(jobs[1].job.size, 256 * 2 ** wantK(0));
  await land(1); show(); assert.ok(t.canopy); assert.ok(!w.wantsImage(t)); for (let s = 4; s < 60; s++) w.checkImagery(s * 1000); assert.equal(jobs.length, 2, 'and then it is left alone');
});

test('a tile sharp enough already, but without its woods, still asks for them', async () => {
  const { w, t, jobs, come } = setup(); t.k = 1; come(1); assert.equal(t.wantK, 1); w.checkImagery(1000); assert.equal(jobs.length, 1); assert.ok(jobs[0].job.trees);
});

test('a photo that fails is asked for again, later each time; a tile with none is left in peace', async () => {
  const { w, t, jobs, come } = setup(); come(0); w.requestImagery(t); await jobs[0].done({ ok: false }); await null; await null; assert.ok(!t.imgPending); const at = t.imgRetryAt; assert.ok(at > performance.now());
  w.checkImagery(at - 1); assert.equal(jobs.length, 1); w.checkImagery(at + 1); assert.equal(jobs.length, 2);
  await jobs[1].done({ ok: false }); await null; await null; assert.ok(t.imgRetryAt - performance.now() > 1.6 * 3000, 'twice as long'); t.imgNone = true; w.checkImagery(1e9); assert.equal(jobs.length, 2);
});
