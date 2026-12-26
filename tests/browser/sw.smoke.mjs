// Service worker smoke (load speed, Dec 18 2026; ported from Kickline): the real sw.js in headless
// Chromium. After one visit the game boots with the server DOWN (every game file from Cache Storage), and
// a changed file on the server is picked up by the update check and announced to the page.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(process.env.PLAYWRIGHT_PATH || '/opt/node-tools/node_modules/playwright')); }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const state = { down: false, hits: [], patch: null };
const srv = createServer(async (q, r) => {
  const path = decodeURIComponent(q.url.split('?')[0]);
  state.hits.push(path);
  if (state.down) { r.writeHead(503); return r.end(); }
  let p = normalize(join(ROOT, path));
  if (!p.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
  if (p.endsWith('/')) p += 'index.html';
  try {
    let b = await readFile(p);
    if (state.patch && p.endsWith(state.patch.file)) b = Buffer.concat([b, Buffer.from(state.patch.add)]);
    r.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream', 'cache-control': 'max-age=600' });
    r.end(b);
  } catch { r.writeHead(404); r.end(); }
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const origin = `http://127.0.0.1:${srv.address().port}`;

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
  await ctx.route('**/*', (rt) => (rt.request().url().startsWith(origin) ? rt.continue() : rt.abort()));
  await ctx.addInitScript(() => { localStorage.setItem('dirtline:settings', JSON.stringify({ quality: 'low', qv: 2, tutDone: '1', sound: '0', online: '0' })); localStorage.setItem('dirtline.sw', '1'); });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.stack || e.message));
  // the picker: the globe (MapLibre from the site) with every map host refused
  await page.goto(`${origin}/`);
  await page.waitForFunction(() => window.__dirtline && window.maplibregl && document.querySelector('#map canvas'), null, { timeout: 30000 });
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
  // the first check learns every file the page used and keeps them
  const ask = (force) => page.evaluate((force) => new Promise((ok) => {
    navigator.serviceWorker.addEventListener('message', function f(e) { if (e.data.type === 'checked') { navigator.serviceWorker.removeEventListener('message', f); ok(e.data); } });
    const urls = [location.href.split('#')[0], ...performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(location.origin))];
    navigator.serviceWorker.controller.postMessage({ type: 'check', urls, force });
  }), force);
  const first = await ask(true);
  assert.ok(first.added.length > 40, `snapshot holds the game (${first.added.length} files)`);
  const cached = await page.evaluate(async () => (await (await caches.open('dirtline-app-v1')).keys()).length);
  // repeat visit with the server down: the game and its globe still boot
  state.down = true; state.hits.length = 0;
  await page.reload();
  await page.waitForFunction(() => window.__dirtline && window.maplibregl && document.querySelector('#map canvas'), null, { timeout: 30000 });
  const asked = state.hits.filter((p) => !/\/sw\.js$|\/src\/swcore\.js$/.test(p));
  assert.deepEqual(asked, [], `no game file needed the server: ${asked.join(' ')}`);
  // a deploy changes a module: the check finds it and swaps it in, and the page, idle on the globe, reloads
  // into the update at once (while riding it would wait for the globe)
  state.down = false;
  state.patch = { file: 'src/tutorial.js', add: '\n// deploy 2\n' };
  await page.evaluate(() => { window.__before = 1; });
  const reloaded = page.waitForEvent('load', { timeout: 30000 });
  const second = await ask(true).catch(() => null);   // the reload can beat the 'checked' reply
  if (second) assert.deepEqual(second.changed.map((u) => u.replace(origin, '')), ['/src/tutorial.js']);
  await reloaded;
  await page.waitForFunction(() => window.__dirtline, null, { timeout: 30000 });
  assert.equal(await page.evaluate(() => window.__before), undefined, 'the idle globe reloaded into the update');
  const body = await page.evaluate(async () => (await (await caches.open('dirtline-app-v1')).match(location.origin + '/src/tutorial.js')).text());
  assert.ok(body.endsWith('// deploy 2\n'), 'the new version is what the next visit gets');
  assert.deepEqual(errors, [], 'no page errors');
  // a saved version that breaks while starting (Dec 26 2026): its page never asks for anything, so the worker
  // renews it by itself, and the open after that is the repaired game
  const ctx2 = await browser.newContext({ viewport: { width: 640, height: 360 } });
  await ctx2.route('**/*', (rt) => (rt.request().url().startsWith(origin) ? rt.continue() : rt.abort()));
  await ctx2.addInitScript(() => { localStorage.setItem('dirtline:settings', JSON.stringify({ quality: 'low', qv: 2, tutDone: '1', sound: '0', online: '0' })); localStorage.setItem('dirtline.sw', '1'); });
  const p2 = await ctx2.newPage();
  state.patch = { file: 'src/main.js', add: '\nthis is not javascript\n' };
  await p2.goto(`${origin}/`);
  await p2.evaluate(() => navigator.serviceWorker.register('sw.js', { type: 'module', updateViaCache: 'none' }).then(() => navigator.serviceWorker.ready));
  await p2.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
  await p2.reload();                                  // now the broken version is the saved one
  assert.equal(await p2.evaluate(() => !!window.__dirtline), false, 'the saved version does not start');
  state.patch = null;                                 // the repair goes live
  const savedMain = () => p2.evaluate(async () => (await (await caches.open('dirtline-app-v1')).match(location.origin + '/src/main.js')).text());
  assert.match(await savedMain(), /this is not javascript/, 'the broken version is the saved one');
  const until = Date.now() + 90e3;
  while (/this is not javascript/.test(await savedMain())) { assert.ok(Date.now() < until, 'the worker renewed the saved version by itself'); await p2.waitForTimeout(1000); }
  await p2.reload();
  await p2.waitForFunction(() => window.__dirtline && window.maplibregl && document.querySelector('#map canvas'), null, { timeout: 30000 });
  console.log('sw smoke ok', JSON.stringify({ files: first.added.length, cached, offlineBoot: true, healed: true, update: 1 }));
} finally {
  await browser.close();
  srv.close();
}
