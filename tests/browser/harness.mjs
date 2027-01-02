// Shared by the replay smoke test: a static server for the repo, the synthetic Terrarium mountainside
// (as in boot.smoke.mjs and phone.smoke.mjs), and a booted page on a desktop or a Pixel 10 with its
// system-bar insets. Every request that leaves the machine is refused; online play's socket is closed.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import zlib from 'node:zlib';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(import.meta.url);
export let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(process.env.PLAYWRIGHT_PATH || '/opt/node-tools/node_modules/playwright')); }
// A shader that does not compile draws nothing: whole forests were gone and every check still passed. Now any page of any check that
// reports one makes that check fail, however it ends.
const broken = new Set();
export const shaderBroken = (text) => /WebGLProgram: Shader Error/.test(text);
// a check that crashes the graphics says so just before: what three.js was compiling then is reported as broken, and made anew afterwards
export const crash = { near: false };
process.on('exit', () => { if (broken.size) { console.error(`A shader did not compile, so something was not drawn:\n${[...broken].join('\n')}`); process.exitCode = 1; } });
const listen = (page) => page.on('console', (m) => { if (/WebGLRenderer: Context Lost/.test(m.text())) crash.near = false; if (shaderBroken(m.text()) && !crash.near) broken.add(m.text().slice(0, 500)); });
{
  const launch = chromium.launch.bind(chromium);
  chromium = { launch: async (o) => { const b = await launch(o); for (const k of ['newContext', 'newPage']) { const make = b[k].bind(b); b[k] = async (...a) => { const got = await make(...a); if (k === 'newPage') listen(got); else got.on('page', listen); return got; }; } return b; } };
}

function crc32(buf) { let c, crc = 0xffffffff; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'ascii'); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; }
// height falls 0.25 m per global pixel southward (4 in 100), so tiles join seamlessly; a check that needs a steeper hill says so before it boots
export const HILL = { top: 2000, fall: 0.25 };
export function terrariumTile(ty) {
  const raw = Buffer.alloc(256 * (256 * 3 + 1));
  for (let y = 0; y < 256; y++) {
    const m = HILL.top - ((ty * 256 + y) % 4096) * HILL.fall, v = m + 32768;
    for (let x = 0; x < 256; x++) {
      const o = y * (256 * 3 + 1) + 1 + x * 3;
      raw[o] = Math.floor(v / 256); raw[o + 1] = Math.floor(v) % 256; raw[o + 2] = Math.floor((v % 1) * 256);
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(256, 0); ihdr.writeUInt32BE(256, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
export async function serve() {
  const srv = createServer(async (q, r) => {
    let p = normalize(join(ROOT, decodeURIComponent(q.url.split('?')[0])));
    if (!p.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
    if (p.endsWith('/')) p += 'index.html';
    try { const b = await readFile(p); r.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); }
    catch { r.writeHead(404); r.end(); }
  });
  // Node hangs up on a connection that was quiet for 5 s. A test that fetches through one just then gets ECONNRESET
  // (load.smoke, Dec 23: files asked for again 10 s after the first visit), so they stay open.
  srv.keepAliveTimeout = 0;
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  return { srv, origin: `http://127.0.0.1:${srv.address().port}` };
}

const PHONE = {
  isMobile: true, hasTouch: true, deviceScaleFactor: 2.625,
  userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};
// Pixel 10 system bars: status bar + camera cutout on top (sides in landscape), gesture bar at the bottom
export const VIEWS = {
  desktop: { ctx: { viewport: { width: 1280, height: 800 } }, insets: { sat: 0, sab: 0, sal: 0, sar: 0 } },
  portrait: { ctx: { ...PHONE, viewport: { width: 412, height: 923 } }, insets: { sat: 48, sab: 24, sal: 0, sar: 0 } },
  landscape: { ctx: { ...PHONE, viewport: { width: 923, height: 412 } }, insets: { sat: 0, sab: 24, sal: 48, sar: 48 } },
};
export const WHISTLER = '?at=50.10050,-122.95550&n=Whistler&s=whistler';

// in-page: insets, and __probe(el) -> [] when el is shown, inside the viewport and the safe area, and on top
function helpers(ins) {
  for (const k of Object.keys(ins)) document.documentElement.style.setProperty('--' + k, ins[k] + 'px');
  dispatchEvent(new Event('resize'));
  const shown = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false; }
    return true;
  };
  const name = (el) => el.id ? '#' + el.id : `${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)}"`;
  window.__shown = shown; window.__name = name;
  // as soon as the start gate is open, the bike is put just past it: that is what starts the clock (src/runs.js)
  window.__through = () => new Promise((ok) => {
    const f = () => {
      const d = window.__dirtline, run = d && d.ride && d.ride.run, b = d && d.bike; if (run && run.state === 'running') { ok(true); return; }
      if (run && run.state === 'gate' && !d.ride.hold) { const [p, q] = run.route.pts, l = Math.hypot(q.x - p.x, q.z - p.z) || 1; b.p.x = p.x + (q.x - p.x) / l * 2.6; b.p.z = p.z + (q.z - p.z) / l * 2.6; b.p.y = d.world.height(b.p.x, b.p.z); }
      requestAnimationFrame(f);
    }; f();
  });
  window.__probe = (el) => {
    if (typeof el === 'string') el = document.querySelector(el);
    if (!el) return ['missing'];
    if (!shown(el)) return ['not shown'];
    const r = el.getBoundingClientRect(), W = innerWidth, H = innerHeight, bad = [];
    const box = `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} in ${W}x${H}`;
    if (r.left < -0.5 || r.top < -0.5 || r.right > W + 0.5 || r.bottom > H + 0.5) bad.push(`off screen (${box})`);
    else if (r.left < ins.sal - 0.5 || r.top < ins.sat - 0.5 || r.right > W - ins.sar + 0.5 || r.bottom > H - ins.sab + 0.5) bad.push(`under a system bar (${box})`);
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (top && !el.contains(top)) bad.push(`covered by ${name(top)}`);
    return bad;
  };
  window.__overlap = (a, b) => { const r = a.getBoundingClientRect(), s = b.getBoundingClientRect(); return r.left < s.right - 0.5 && s.left < r.right - 0.5 && r.top < s.bottom - 0.5 && s.top < r.bottom - 0.5; };
}

// Synthetic satellite imagery for the Esri route: dark forest patches in meadow, laid out in global
// zoom-14 tile units so neighbouring tiles join. Trees grow from forest-coloured imagery pixels, so a
// page booted with { imagery: true } plants real forests (perf.smoke.mjs measures the world with trees).
export function imageryTile(z, tx, ty) {
  const raw = Buffer.alloc(256 * (256 * 3 + 1)), k = 2 ** (14 - z);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const gx = (tx + x / 256) * k, gy = (ty + y / 256) * k;
      const f = Math.sin(gx * 9.1) * Math.cos(gy * 7.3) + 0.5 * Math.sin((gx + gy) * 23.7) > 0.2;
      const o = y * (256 * 3 + 1) + 1 + x * 3;
      // lit crowns and shadows, 6 to 9 m apart: an even dark green would be a field (src/fields.js)
      const h = Math.sin(Math.floor(gx * 256) * 12.9898 + Math.floor(gy * 256) * 78.233) * 43758.5453, c = 0.75 + 0.5 * (h - Math.floor(h));
      raw[o] = f ? 28 * c : 118; raw[o + 1] = f ? 58 * c : 132; raw[o + 2] = f ? 26 * c : 74;
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(256, 0); ihdr.writeUInt32BE(256, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
// shared: pass the ctx of an earlier boot to open a second page in the same browser profile (riders in
// two tabs see each other over BroadcastChannel when localStorage dirtline:rt = local)
export async function boot(browser, origin, view, url, errors, settings = {}, shared = null) {
  const V = VIEWS[view];
  const ctx = shared || await browser.newContext({ ...V.ctx, serviceWorkers: 'block', acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${view}: ${e.stack || e.message}`));
  if (!shared) await setup(ctx, origin, settings);
  await page.goto(`${origin}/${url}`);
  await page.waitForFunction(() => window.__dirtline && window.__dirtline.bike && !document.getElementById('hud').classList.contains('hide'), null, { timeout: 60000 });
  await page.evaluate(helpers, V.insets);
  return { page, ctx, ins: V.insets };
}
// once: a page that opens anew finds the settings as it left them; today: the day it is there, at noon UTC
export async function setup(ctx, origin, { imagery = false, once = false, today = '2026-12-18', ...settings }) {
  await ctx.routeWebSocket(/./, (ws) => ws.close());
  await ctx.route('**/*', (rt) => {
    const u = rt.request().url();
    if (u.startsWith(origin) || u.startsWith('blob:') || u.startsWith('data:')) return rt.continue();
    const m = /\/terrarium\/(\d+)\/(\d+)\/(\d+)\.png/.exec(u);
    if (m) return rt.fulfill({ status: 200, contentType: 'image/png', body: terrariumTile(Number(m[3])), headers: { 'access-control-allow-origin': '*' } });
    const im = imagery && /World_Imagery\/MapServer\/tile\/(\d+)\/(\d+)\/(\d+)/.exec(u);
    if (im) return rt.fulfill({ status: 200, contentType: 'image/png', body: imageryTile(Number(im[1]), Number(im[3]), Number(im[2])), headers: { 'access-control-allow-origin': '*' } });
    return rt.abort();
  });
  await ctx.addInitScript(({ rt, renderEvery, once, today, ...s }) => {
    if (!once || !localStorage.getItem('dirtline:settings')) localStorage.setItem('dirtline:settings', JSON.stringify({ quality: 'low', qv: 2, tutDone: '1', sound: '0', online: '0', season: 'summer', ...s }));
    if (rt) localStorage.setItem('dirtline:rt', rt);   // rt: 'local' = ride together between tabs, no network
    // renderEvery: draw one frame in N (src/main.js) where only the page is checked, not the picture:
    // hosted CI's software GL takes seconds a frame, which holds clicks and taps past their timeouts
    if (renderEvery) localStorage.setItem('dirtline:renderEvery', String(renderEvery));
    const T = Date.parse(`${today}T12:00:00Z`), RealDate = Date;
    globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [T])); } static now() { return T; } };
    let a = 12345;
    Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }, { ...settings, once, today });
}

// Wait until the bike has rolled `metres` from p0. The limit is ride time, not wall time: the game steps at most
// 0.05 s a frame, so a slow software-GL machine may take minutes over the few ridden seconds this needs. A bike that
// never moves still fails, after `secs` ridden.
export async function rolled(page, p0, metres = 3, secs = 12) {
  const r = await page.evaluate(([p, metres, secs]) => new Promise((done) => {
    let last = performance.now(), t = 0;
    const f = (now) => {
      t += Math.min(0.05, Math.max(0, now - last) / 1000); last = now;
      const b = window.__dirtline.bike, d = Math.hypot(b.p.x - p.x, b.p.z - p.z);
      if (d > metres || t > secs) done({ d, t }); else requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  }), [p0, metres, secs]);
  assert.ok(r.d > metres, `rolled ${r.d.toFixed(2)} m in ${r.t.toFixed(1)} s of riding, wanted ${metres}`);
}

// The map (picker) instead of a ride: same offline setup, waits for the game script only. seed: extra
// localStorage keys (e.g. dirtline:progress) written before the game reads them.
export async function bootPicker(browser, origin, view, url, errors, settings = {}, seed = {}) {
  const V = VIEWS[view];
  const ctx = await browser.newContext({ ...V.ctx, serviceWorkers: 'block', acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${view}: ${e.stack || e.message}`));
  await setup(ctx, origin, settings);
  await ctx.addInitScript((seed) => { for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v); }, seed);
  await page.goto(`${origin}/${url}`);
  await page.waitForFunction(() => window.__dirtline, null, { timeout: 60000 });
  await page.evaluate(helpers, V.insets);
  return { page, ctx, ins: V.insets };
}
