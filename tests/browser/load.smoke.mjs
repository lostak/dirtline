// Load-time budget on a phone (Dec 18 2026, "the builds are much faster but you can make them even faster").
// A Pixel in portrait with its CPU slowed 4x and one shared 12 Mbps / 70 ms network pipe: every file pays
// its round trip and its bytes (text gzipped like GitHub Pages; terrain tiles counted at a real Terrarium
// tile's ~100 KB, imagery at ~22 KB). Boots a featured park from a ride link and reads the game's own
// timeline (performance marks dl:*, src/main.js). Checks:
//   - riding (the first pedal) within the budget;
//   - a ride link never downloads MapLibre or the globe's indexes (only the picker draws the globe);
//   - the start's ground and trails are sent for before the ride is set up (src/headstart.js);
//   - the start ground's heights are all asked for before any imagery;
//   - the trail at the start is dressed when riding starts (nothing pops in under the rider);
//   - a second visit takes the game's files and its terrain tiles from the service worker's caches, not the
//     network, gets its start ground and trails in sooner, and is never slower to ride (after the ground gate the
//     setup is CPU-bound, so a cached visit can only tie the first there).
// Run: node tests/browser/load.smoke.mjs   (prints the timeline; LOAD_BUDGET_MS overrides the budget)
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { readFileSync } from 'node:fs';
import { serve, chromium, setup, VIEWS, terrariumTile, imageryTile, WHISTLER } from './harness.mjs';

// Local: ~3.4 s (8.0 s before this work). Hosted CI machines are slower and noisier.
const BUDGET = Number(process.env.LOAD_BUDGET_MS) || (process.env.CI ? 9000 : 5000);
const NET = { mbps: 12, rtt: 70 }, CPU = 4, TERRAIN_KB = 100, IMAGERY_KB = 22;

const TRAILS = { at: 'data/trails/whistler.json' }; TRAILS.wire = zlib.gzipSync(readFileSync(new URL(`../../${TRAILS.at}`, import.meta.url))).length;
const { srv, origin } = await serve();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];

async function visit(ctx, log) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.stack || e.message));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  log.t0 = Date.now();
  await page.goto(`${origin}/${WHISTLER}`, { waitUntil: 'commit' });
  await page.waitForFunction(() => performance.getEntriesByName('dl:riding').length, null, { timeout: 90000 }).catch(async (e) => {
    // (where it stood: on Dec 28 a cached visit on GitHub's machine never got to ride, and nothing said why)
    const at = await Promise.race([page.evaluate(() => { const W = window.__dirtline?.world, L = W?.loader; return { marks: performance.getEntriesByType('mark').map((m) => `${m.name} ${Math.round(m.startTime)}`), now: Math.round(performance.now()), stage: document.getElementById('loading')?.innerText, heights: W?.heightsProgress(), pending: L?.pending.size, spoke: L?.spoke, queue: L?.queue.length }; }), new Promise((r) => setTimeout(() => r('the page does not answer'), 8000))]).catch((x) => x.message);
    console.log('stuck', JSON.stringify(at), JSON.stringify(log.reqs.slice(-5)), log.reqs.length, errors); throw e;
  });
  const m = await page.evaluate(() => {
    const d = window.__dirtline, marks = {};
    for (const e of performance.getEntriesByType('mark')) if (e.name.startsWith('dl:')) marks[e.name.slice(3)] = Math.round(e.startTime);
    const sent = performance.getEntriesByType('resource').filter((e) => /terrarium\/14|data\/trails/.test(e.name)).map((e) => e.startTime).sort((a, b) => a - b);
    return { marks, sent, dressed: d.world.dressedNear(d.bike.p.x, d.bike.p.z, 150), planned: d.world.index.map.constructor.name === 'Cells', kept: !!d.world.planned.kept, sum: [d.world.trails.length, d.world.featureList.length, d.world.ladders.length, d.world.mapped.length, Math.round(d.bike.p.x * 100), Math.round(d.bike.p.z * 100)], maplibre: !!window.maplibregl };
  });
  return { page, cdp, ...m };
}

// one pipe shared by every request of a context: a request finishes at max(now + rtt, pipe free) + bytes / bandwidth
function throttle(ctx, log) {
  const BW = (NET.mbps * 1e6) / 8 / 1000;
  let free = 0;
  const book = (rt, wire) => { const now = Date.now(); log.reqs.push({ t: now - log.t0, url: rt.request().url() }); return (free = Math.max(free, now + NET.rtt) + wire / BW); };
  const send = async (rt, body, contentType, wire, due = book(rt, wire)) => {
    await new Promise((r) => setTimeout(r, due - Date.now()));
    return rt.fulfill({ status: 200, contentType, body, headers: { 'access-control-allow-origin': '*' } });
  };
  return Promise.all([
    ctx.route(/terrarium\/(\d+)\/(\d+)\/(\d+)\.png/, (rt) => {
      const [, , , y] = /terrarium\/(\d+)\/(\d+)\/(\d+)\.png/.exec(rt.request().url());
      return send(rt, terrariumTile(Number(y)), 'image/png', TERRAIN_KB * 1024);
    }),
    ctx.route(/World_Imagery\/MapServer\/tile\/(\d+)\/(\d+)\/(\d+)/, (rt) => {
      const [, z, y, x] = /tile\/(\d+)\/(\d+)\/(\d+)/.exec(rt.request().url());
      return send(rt, imageryTile(+z, +x, +y), 'image/png', IMAGERY_KB * 1024);
    }),
    ctx.route((u) => u.href.startsWith(origin), async (rt) => {
      const due = rt.request().url().endsWith(TRAILS.at) ? book(rt, TRAILS.wire) : undefined;   // (its turn in the pipe is when it was asked for, not once this test has packed its 1.5 MB)
      const r = await rt.fetch(), b = await r.body(), ct = r.headers()['content-type'] || '';
      return send(rt, b, ct, due ? 0 : /text|json|javascript/.test(ct) ? zlib.gzipSync(b).length : b.length, due);
    }),
  ]);
}

try {
  const ctx = await browser.newContext({ ...VIEWS.portrait.ctx, serviceWorkers: 'allow' });
  await setup(ctx, origin, { quality: 'low', imagery: true });
  await ctx.addInitScript(() => localStorage.setItem('dirtline.sw', '1'));   // test browsers run without it unless asked
  const log = { reqs: [], t0: 0 };
  await throttle(ctx, log);

  // ---- first visit: nothing cached ----
  const first = await visit(ctx, log);
  const M = first.marks, reqs = log.reqs.slice();
  console.log('first visit', JSON.stringify(M), `${reqs.length} requests`);
  for (const k of ['main', 'ride', 'osm', 'heights', 'gate', 'trails', 'near', 'riding']) assert.ok(Number.isFinite(M[k]), `mark ${k}`);
  assert.ok(M.main <= M.ride && M.ride <= M.heights && M.heights <= M.gate && M.gate <= M.near && M.near <= M.riding, 'timeline in order');
  // (these requests go out while the page is busy, which the pipe above does not see: a request it holds back waits for the page)
  assert.ok(first.sent.length >= 10 && first.sent[9] <= M.ride, `the start's ground and trails sent for (${Math.round(first.sent[9])} ms) before the ride is set up (${M.ride} ms)`);
  assert.ok(M.riding < BUDGET, `riding after ${M.riding} ms (budget ${BUDGET} ms)`);
  assert.ok(!reqs.some((r) => /maplibre-gl\.js|resorts\.json|networks\.json/.test(r.url)), 'a ride link loads no globe');
  assert.equal(first.maplibre, false);
  // imagery can still be queued when riding starts (it goes after the start ground): give it time to be asked for
  for (let i = 0; i < 100 && !log.reqs.some((r) => r.url.includes('World_Imagery')); i++) await first.page.waitForTimeout(200);
  const terr = log.reqs.filter((r) => r.url.includes('/terrarium/14/')), img = log.reqs.filter((r) => r.url.includes('World_Imagery'));
  assert.ok(terr.length >= 9 && img.length > 0, `${terr.length} terrain, ${img.length} imagery`);
  assert.ok(terr[8].t <= img[0].t, `the start's 9 height tiles asked for (by ${terr[8].t} ms) before the first imagery (${img[0].t} ms)`);
  assert.ok(first.dressed, 'the trail at the start is dressed when riding starts');
  assert.ok(first.planned, 'the park was worked out by the worker (src/area.worker.js), not by the page');
  // the dressing keeps filling in while riding: every chunk near the rider gets its full version
  // (waits on progress, not the clock: hosted CI draws ~1 frame a second and far versions trickle in one a frame, so
  // a fixed 60 s ran out there; it fails only when no new version gets built for 30 s. Tiles still streaming in add
  // chunks to do, so the number left can hover while work goes on: progress = more versions built, or fewer left)
  for (let left = Infinity, most = -1, at = Date.now(); ;) {
    const { n, built } = await first.page.evaluate(async () => {
      const { rectDist } = await import('./src/lod.js'), { dressNear } = await import('./src/world.js');
      const d = window.__dirtline, w = d.world, x = d.bike.p.x, z = d.bike.p.z;
      let n = 0, built = 0;
      for (const t of w.tiles.values()) for (const ch of t.dress || []) { built += ch.built[0] + ch.built[1]; if ((rectDist(ch.b, x, z) < dressNear(w.q) ? 0 : 1) !== ch.lod) n++; }
      return { n: w.dressWant ? Math.max(1, n) : 0, built };
    });
    if (!n) break;
    if (n < left || built > most) { left = Math.min(left, n); most = Math.max(most, built); at = Date.now(); }
    assert.ok(Date.now() - at < 30000, `dressing stalled: ${n} chunks without their version, none built for 30 s`);
    await first.page.waitForTimeout(1000);
  }

  // ---- second visit: the service worker has the game and the terrain ----
  // the game asks for its update check a few seconds into the ride; ask now and wait for the answer
  await first.page.evaluate(() => new Promise((ok) => {
    navigator.serviceWorker.addEventListener('message', (e) => { if (e.data.type === 'checked') ok(); });
    const urls = [location.href.split('#')[0], ...performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(location.origin))];
    navigator.serviceWorker.ready.then((r) => r.active.postMessage({ type: 'check', urls, force: true }));
  }));
  const cached = await first.page.evaluate(async () => (await (await caches.open('dirtline-tiles-v1')).keys()).map((r) => r.url).filter((u) => u.includes('/terrarium/')));
  assert.ok(cached.length >= 9, `${cached.length} terrain tiles kept`);
  // (and what the park was worked out to is put away a few seconds into the ride: src/plankeep.js)
  assert.equal(first.kept, false); await first.page.waitForFunction(async () => (await (await (await import('./src/plankeep.js')).shelf()).list()).length === 1, null, { timeout: 60000 });
  await first.page.close();
  log.reqs = [];
  const second = await visit(ctx, log);
  const terr2 = log.reqs.filter((r) => r.url.includes('/terrarium/14/'));
  const again = terr2.filter((r) => cached.includes(r.url));
  const own = log.reqs.filter((r) => r.url.startsWith(origin) && !/\/sw\.js$|\/src\/swcore\.js$/.test(r.url));
  assert.deepEqual(own.map((r) => r.url.replace(origin, '')), [], 'every game file from the snapshot');
  console.log('second visit', JSON.stringify(second.marks), `${log.reqs.length} requests, ${terr2.length} terrain from the network (${cached.length} cached)`);
  assert.ok(second.planned && second.kept, 'its trails were not worked out a second time'); assert.deepEqual(second.sum, first.sum, 'and they are the same ones, with the start in the same spot');
  assert.equal(again.length, 0, 'no cached terrain tile is downloaded again');
  // Riding is network-bound only on the first visit. The area setup after the ground gate (trail prep, tile meshes,
  // dressing: ~1-2 s of CPU under the throttle) overlaps the terrain download the first time; with the terrain
  // cached it runs after a gate that opens at once, so a cached visit can hardly beat that CPU floor and lands within
  // noise of the first (CI: 89 ms either way). What the cache controls is checked strictly:
  // the start's ground and trails (the gate, which waits for both; either may be last) are in sooner. Riding: the cached visit is never meaningfully slower to ride. A shared CI machine can lose half its speed
  // between two visits (Dec 23: even reading the main file took longer, from the cache), so a slow one is tried again:
  // a game that is slower from the cache is slower every time.
  let best = second.marks.riding, gate = second.marks.gate, last = second.page;
  for (let i = 0; i < 3 && (gate >= M.gate || best >= M.riding * 1.1); i++) { await last.close(); /* its graphics are still being cleared away for a moment, and the next page would wait for that */ await new Promise((r) => setTimeout(r, 2500)); const v = await visit(ctx, log); last = v.page; console.log('cached visit again', JSON.stringify(v.marks)); best = Math.min(best, v.marks.riding); gate = Math.min(gate, v.marks.gate); }
  assert.ok(gate < M.gate, `start ground and trails in sooner (${gate} vs ${M.gate} ms)`);
  assert.ok(best < M.riding * 1.1, `riding no later (${best} vs ${M.riding} ms)`);
  await ctx.close();
  // a tile worker whose script never comes: a second one takes over, and you ride (it was a loading screen for ever)
  const mute = await browser.newContext({ ...VIEWS.portrait.ctx }), log3 = { reqs: [] }; await setup(mute, origin, { quality: 'low', imagery: true }); await throttle(mute, log3);
  await mute.addInitScript(() => { const Real = window.Worker; let n = 0; window.Worker = class { constructor(url, o) { if (/tiles\.worker/.test(url) && !n++) { window.__mute = this; this.postMessage = () => { this.asked = (this.asked || 0) + 1; }; this.terminate = () => { this.ended = true; }; return; } return new Real(url, o); } }; });
  const v = await visit(mute, log3), was = await v.page.evaluate(() => [window.__mute?.asked, window.__mute?.ended, window.__dirtline.world.loader.spoke]);
  console.log('a silent worker', JSON.stringify(v.marks), JSON.stringify(was)); assert.ok(was[0] >= 9 && was[1] && was[2], `${was}`); await mute.close();
  assert.deepEqual(errors, [], 'no page errors');
  console.log('load ok');
} finally {
  await browser.close();
  srv.close();
}
