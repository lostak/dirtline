// Phone parity (Bradley, Dec 18 2026: "The mobile versions of the projects should be lossless").
// Everything a desktop rider can reach must be reachable and usable on his phone, a Pixel 10:
// 412x923 CSS px portrait on the map and while riding, 923x412 landscape while riding, with nothing
// under the status bar, the camera cutout or the gesture bar.
// 1. Desktop (1280x800): boots the real game offline (the Whistler featured spot rides from its baked
//    data, terrain is a synthetic Terrarium mountainside) and inventories what a rider can reach: the
//    map rail's controls, the popup's Ride button, every HUD button, every panel (Trails, Rider,
//    Settings, Riders), the trail map, the result card, and what each click does.
// 2. Pixel 10 (isMobile, touch, DPR 2.625, safe-area insets simulated through --sat/--sab/--sal/--sar):
//    every one of those controls is visible, inside the viewport and the safe area and not covered
//    (elementFromPoint at its centre is itself), and a real tap does the same as the desktop click.
//    Every panel fits inside the safe area (long content scrolls) and closes by tap; the touch
//    controls show while riding and cover neither the HUD buttons nor the HUD; every desktop hotkey has
//    a touch way (or is in ALLOW below, with the reason). No page errors.
//    Nothing written anywhere in the page, shown or waiting in a closed panel, names a key or a mouse.
// Run: npm run test:browser
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import zlib from 'node:zlib';
import { offPhone, phoneLines } from '../devicewords.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(process.env.PLAYWRIGHT_PATH || '/opt/node-tools/node_modules/playwright')); }

// ---- every desktop hotkey and its touch way ----
// keys handled in src/main.js (keydown, readInput, the lift) map to the control a phone rider uses
// instead; the test reads the keys from the source, so a new hotkey without a touch way fails.
const TOUCH_FOR = {
  KeyW: '#stick', KeyA: '#stick', KeyS: '#stick', KeyD: '#stick', ArrowUp: '#stick', ArrowDown: '#stick', ArrowLeft: '#stick', ArrowRight: '#stick',
  Space: '#bHop', KeyJ: '#bTrick',
  ShiftLeft: '#stick',                                // sprint: push the pad all the way up (checked below)
  KeyM: '#mini', KeyT: '#bTrails', KeyB: '#bProf', KeyP: '#bCrew', KeyC: '#bCam', KeyG: '#chatBtn', KeyX: '#chatBtn', KeyQ: '#ballBtn',
  KeyE: '#promptGo',                                  // ride the lift; on the lift the same button skips it (checked below)
  KeyZ: '#againGo',                                   // the jump or the crash once more (checked below; tests/browser/gap.smoke.mjs rides it)
  KeyO: '#resOn',                                     // the card after a run: on to the next trail
  KeyR: '#bTrails',                                   // restart the run: tap the trail in Trails (the same teleport), or Ride it again on the result card
  KeyN: '#micBtn',                                    // mute (the microphone button, on screen while voice is on)
  KeyV: '#bReplay',                                   // replay (also "Watch replay" on the result card)
  KeyF: '#bReplay',                                   // photo, inside a replay: its Photo button (tests/browser/replay.smoke.mjs taps it on this phone)
};
// keys with no button of their own, and why that loses nothing on a phone
const ALLOW = {
  Escape: 'closes the open panel or the trail map (each has its own close button, checked below), the photo or the replay (#shotClose, #rpClose: replay.smoke.mjs) or leaves the ride (#bExit)',
  F5: 'refreshes the open list in place (src/keys.js); on a phone a list refreshes each time its panel is reopened by tap',
  'Ctrl+R': 'same as F5',
  'Ctrl+F': 'focuses the search (#q on the map, #trailQ in Trails); both fields are checked below',
  Enter: 'presses the button next to a text field; those buttons (Go, Join crew) are checked directly',
  F3: 'shows the frame-rate line in the HUD; on a phone it is Settings > Frame rate (a settings row, checked with every settings control)',
};

const PHONE = {
  isMobile: true, hasTouch: true, deviceScaleFactor: 2.625,
  userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
};
// Pixel 10 system bars: status bar + camera cutout on top (sides in landscape), gesture bar at the bottom
const VIEWS = {
  desktop: { ctx: { viewport: { width: 1280, height: 800 } }, insets: { sat: 0, sab: 0, sal: 0, sar: 0 } },
  portrait: { ctx: { ...PHONE, viewport: { width: 412, height: 923 } }, insets: { sat: 48, sab: 24, sal: 0, sar: 0 } },
  landscape: { ctx: { ...PHONE, viewport: { width: 923, height: 412 } }, insets: { sat: 0, sab: 24, sal: 48, sar: 48 } },
};
const WHISTLER = '?at=50.10050,-122.95550&n=Whistler&s=whistler';

// ---- a Terrarium PNG: height falls 0.25 m per global pixel southward (as in boot.smoke.mjs) ----
function crc32(buf) { let c, crc = 0xffffffff; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; }
function chunk(type, data) { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'ascii'); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; }
function terrariumTile(ty) {
  const raw = Buffer.alloc(256 * (256 * 3 + 1));
  for (let y = 0; y < 256; y++) {
    const m = 2000 - ((ty * 256 + y) % 4096) * 0.25, v = m + 32768;
    for (let x = 0; x < 256; x++) {
      const o = y * (256 * 3 + 1) + 1 + x * 3;
      raw[o] = Math.floor(v / 256); raw[o + 1] = Math.floor(v) % 256; raw[o + 2] = Math.floor((v % 1) * 256);
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(256, 0); ihdr.writeUInt32BE(256, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const srv = createServer(async (q, r) => {
  let p = normalize(join(ROOT, decodeURIComponent(q.url.split('?')[0])));
  if (!p.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
  if (p.endsWith('/')) p += 'index.html';
  try { const b = await readFile(p); r.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(b); }
  catch { r.writeHead(404); r.end(); }
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const origin = `http://127.0.0.1:${srv.address().port}`;

// in-page helpers: probe a control, snapshot what the screen shows, reset between taps
function helpers(ins) {
  for (const k of Object.keys(ins)) document.documentElement.style.setProperty('--' + k, ins[k] + 'px');
  dispatchEvent(new Event('resize'));   // the map re-reads the insets for its padding, as on a real phone at load
  const shown = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
    }
    return true;
  };
  const name = (el) => el.id ? '#' + el.id : `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''} "${(el.textContent || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 30)}"`;
  window.__shown = shown;
  window.__name = name;
  // reachability of one control: shown, inside the viewport and the safe area, and the top element at its centre
  window.__probe = (el) => {
    if (typeof el === 'string') el = document.querySelector(el);
    if (!el) return ['missing'];
    if (!shown(el)) return ['not shown'];
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (scrollX || scrollY) { const s = [scrollX, scrollY]; scrollTo(0, 0); return [`scrolled the page ${s}`]; }
    const r = el.getBoundingClientRect(), W = innerWidth, H = innerHeight, bad = [];
    const box = `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} in ${W}x${H}`;
    if (r.left < -0.5 || r.top < -0.5 || r.right > W + 0.5 || r.bottom > H + 0.5) bad.push(`off screen (${box})`);
    else if (r.left < ins.sal - 0.5 || r.top < ins.sat - 0.5 || r.right > W - ins.sar + 0.5 || r.bottom > H - ins.sab + 0.5) bad.push(`under a system bar (${box})`);
    const cx = Math.min(W - 1, Math.max(0, r.left + r.width / 2)), cy = Math.min(H - 1, Math.max(0, r.top + r.height / 2));
    const top = document.elementFromPoint(cx, cy);
    if (top && !el.contains(top)) bad.push(`covered by ${name(top)}`);
    return bad;
  };
  window.__overlap = (a, b) => {
    const r = a.getBoundingClientRect(), s = b.getBoundingClientRect();
    return r.left < s.right - 0.5 && s.left < r.right - 0.5 && r.top < s.bottom - 0.5 && s.top < r.bottom - 0.5;
  };
  const vis = (id) => { const e = document.getElementById(id); return !!e && !e.classList.contains('hide'); };
  window.__sig = () => {
    const d = window.__dirtline;
    return {
      mode: d.mode, panel: d.openPanel, cam: d.camMode, map: vis('tmap'), result: vis('result'), replay: !!d.replay,
      tab: (document.querySelector('#rail .tabs button.on') || {}).dataset?.tab || null,
      popup: !!document.getElementById('rideBtn'),
      toast: vis('toast') ? document.getElementById('toast').textContent : '',
      pick: document.getElementById('pickHint').textContent,
    };
  };
  window.__reset = () => {
    const d = window.__dirtline;
    if (d.replay) document.getElementById('rpClose').click();
    if (d.openPanel) document.querySelector(`#${d.openPanel} [data-close]`).click();
    if (vis('tmap')) document.getElementById('tmClose').click();
    document.getElementById('result').classList.add('hide');
    document.getElementById('toast').textContent = ''; document.getElementById('toast').classList.add('hide');
  };
}

async function boot(browser, view, url, errors) {
  const V = VIEWS[view];
  const ctx = await browser.newContext({ ...V.ctx, serviceWorkers: 'block' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write', 'accelerometer', 'gyroscope', 'magnetometer'], { origin });
  await ctx.routeWebSocket(/./, (ws) => ws.close());   // offline: online play's live socket never leaves the machine
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${view}: ${e.stack || e.message}`));
  await ctx.route('**/*', (rt) => {
    const u = rt.request().url();
    if (u.startsWith(origin)) return rt.continue();
    const m = /\/terrarium\/(\d+)\/(\d+)\/(\d+)\.png/.exec(u);
    if (m) return rt.fulfill({ status: 200, contentType: 'image/png', body: terrariumTile(Number(m[3])), headers: { 'access-control-allow-origin': '*' } });
    return rt.abort();
  });
  await page.addInitScript(() => {
    localStorage.setItem('dirtline:settings', JSON.stringify({ quality: 'low', qv: 2, tutDone: '1', sound: '0', online: '1' }));
    // this test checks the page, not the picture: draw one frame in 12, or hosted CI's software GL (a frame
    // takes seconds there) holds every click and tap past its timeout
    localStorage.setItem('dirtline:renderEvery', '12');
    const T = Date.UTC(2026, 11, 18, 12), RealDate = Date;
    globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [T])); } static now() { return T; } };
    let a = 12345;
    Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  });
  await page.goto(`${origin}/${url}`);
  await page.waitForFunction(() => window.__dirtline, null, { timeout: 30000 });
  await page.evaluate(helpers, V.insets);
  return { page, ctx, ins: V.insets };
}
const riding = (page) => page.waitForFunction(() => window.__dirtline.bike && !document.getElementById('hud').classList.contains('hide'), null, { timeout: 60000 });

const sig = (page) => page.evaluate(() => window.__sig());
const effect = (a, b) => ({ mode: b.mode, replay: b.replay, panel: b.panel, cam: b.cam !== a.cam, map: b.map, result: b.result, tab: b.tab, popup: b.popup, toast: b.toast, pick: b.pick === a.pick ? '' : /^Pick a featured park/.test(b.pick) ? 'its own line' : b.pick });

// visible controls under a root, each with a selector that finds it again
const controlsOf = (page, root) => page.evaluate((root) => {
  const out = [];
  document.querySelectorAll(`${root} button, ${root} input, ${root} select, ${root} textarea, ${root} a[href]`).forEach((e) => {
    if (!window.__shown(e)) return;
    const sel = e.id ? '#' + e.id
      : e.dataset.tab ? `${root} [data-tab="${e.dataset.tab}"]`
      : e.dataset.k ? `${root} [data-k="${e.dataset.k}"]`
      : e.dataset.v && e.parentElement.dataset.set ? `${root} [data-set="${e.parentElement.dataset.set}"] [data-v="${e.dataset.v}"]`
      : e.dataset.v && e.parentElement.id ? `#${e.parentElement.id} [data-v="${e.dataset.v}"]`
      : e.dataset.i ? `${root} .card[data-i="${e.dataset.i}"]`
      : e.dataset.e ? `${root} [data-e="${e.dataset.e}"]`
      : e.hasAttribute('data-close') ? `${root} [data-close]`
      : e.tagName === 'A' ? `${root} a[href="${e.getAttribute('href')}"]` : null;
    out.push({ sel, name: window.__name(e) });
  });
  return out;
}, root);

async function press(page, sel, how) {
  const loc = page.locator(sel).first();
  if (how === 'tap') await loc.tap({ timeout: 10000 }); else await loc.click({ timeout: 10000 });
}
// a tap that must work: a failure is a gap (then the click goes in by script so the rest still runs)
async function tapIt(page, view, sel) {
  try { await page.locator(sel).first().tap({ timeout: 10000 }); } catch (e) {
    gap(view, sel, `tap failed: ${(/intercepts pointer events|outside of the viewport|not visible/.exec(e.message) || [e.message.split('\n')[0]])[0]}`);
    await page.evaluate((s) => document.querySelector(s).click(), sel);
  }
}
async function act(page, sel, how, wait = 350) {
  await page.evaluate(() => window.__reset());
  const a = await sig(page);
  await press(page, sel, how);
  await page.waitForTimeout(wait); if (how === 'tap') await words(page, 'phone', sel);
  return effect(a, await sig(page));
}

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const gaps = [];
let checks = 0;
const gap = (view, what, why) => gaps.push(`${view}: ${what}: ${why}`);
const ok = (cond, view, what, why) => { checks++; if (!cond) gap(view, what, why); return cond; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// no line in the page names a key or a mouse (tests/devicewords.mjs). Keys on buttons are there for a keyboard, and not drawn here.
const read = new Set();
async function words(page, view, at) {
  if (view === 'desktop') return;
  const l = await page.evaluate(phoneLines, '.btn kbd,#ballBtn kbd,#pickHint a');
  for (const x of l) if (!read.has(x.text)) { read.add(x.text); checks++; const b = offPhone(x.text); if (b) gap(view, `${x.at} (${at})`, `says "${b}" on a phone: ${x.text.slice(0, 140)}`); }
  const keys = await page.evaluate(() => [...document.querySelectorAll('.btn kbd,#ballBtn kbd')].filter((e) => window.__shown(e)).map((e) => window.__name(e.parentElement))); ok(!keys.length, view, at, `a key is drawn on ${keys}`);
}

// every control under `root` reachable
async function reach(page, view, root, what = root) {
  const list = await controlsOf(page, root);
  const bad = await page.evaluate((root) => [...document.querySelectorAll(`${root} button, ${root} input, ${root} select, ${root} textarea, ${root} a[href]`)]
    .filter((e) => window.__shown(e)).map((e) => [window.__name(e), window.__probe(e)]).filter(([, b]) => b.length), root);
  checks += list.length; await words(page, view, what);
  for (const [n, b] of bad) gap(view, `${what} ${n}`, b.join('; '));
  return list;
}
// an open panel: fits the safe area, scrolls when long, has the desktop's controls, closes by tap
async function checkPanel(page, view, ins, id, desk, how) {
  const fit = await page.evaluate((id) => {
    const p = document.getElementById(id), r = p.getBoundingClientRect(), b = p.querySelector('.body');
    return { r: [r.left, r.top, r.right, r.bottom].map(Math.round), W: innerWidth, H: innerHeight, over: b ? b.scrollHeight > b.clientHeight + 1 : false, scrolls: b ? /auto|scroll/.test(getComputedStyle(b).overflowY) : true };
  }, id);
  ok(fit.r[0] >= ins.sal && fit.r[1] >= ins.sat && fit.r[2] <= fit.W - ins.sar && fit.r[3] <= fit.H - ins.sab, view, `#${id} panel`, `box ${fit.r} not inside the safe area of ${fit.W}x${fit.H}`);
  ok(!fit.over || fit.scrolls, view, `#${id} panel`, 'content is taller than the panel and does not scroll');
  const here = await reach(page, view, '#' + id);
  // list rows (trails, achievements, riders) depend on where you stand: compared by count of the rest
  // (steering by tilt: a desktop has nothing to turn, so that one row is a phone's own; and so is which thumb the pad is under, as which key does what is a keyboard's: tests/browser/keys.smoke.mjs tries both)
  const fixed = (l) => l.filter((c) => !/^button\.(trow|sw|rx)\b/.test(c.name) && !/data-set="(tilt|hand)"/.test(c.sel || '') && c.name !== '#keysOwn').map((c) => c.name);
  if (desk) ok(same(fixed(here), fixed(desk)), view, `#${id} controls`, `desktop ${JSON.stringify(fixed(desk))} vs ${JSON.stringify(fixed(here))}`);
  await page.evaluate((id) => { const b = document.querySelector(`#${id} .body`); if (b) b.scrollTop = 0; }, id);
  await press(page, `#${id} [data-close]`, how);
  await page.waitForTimeout(150);
  ok(await page.evaluate((id) => document.getElementById(id).classList.contains('hide'), id), view, `#${id} panel`, `a ${how} on its close button leaves it open`);
  return here;
}

try {
  // ---------------- desktop: the inventory ----------------
  const D = { panels: {} };
  {
    const { page, ctx, ins } = await boot(browser, 'desktop', '', errors);
    await page.waitForTimeout(800);
    D.rail = await reach(page, 'desktop', '#rail');
    D.railFx = {};
    for (const c of D.rail) if (/data-tab|#nearMe/.test(c.sel)) D.railFx[c.sel] = await act(page, c.sel, 'click', 600);
    await press(page, '#rail [data-tab="featured"]', 'click');
    // a featured park: its card opens the map popup, whose Ride button starts the ride
    D.card = await page.evaluate(() => { const b = [...document.querySelectorAll('#list .card')].find((e) => /Whistler/.test(e.textContent)); return b && `#list .card[data-i="${b.dataset.i}"]`; });
    D.railFx.card = await act(page, D.card, 'click', 2800);
    D.railFx.ride = await act(page, '#rideBtn', 'click', 100);
    await riding(page);
    await page.waitForFunction(() => document.getElementById('bCrew').classList.contains('hide') !== window.__dirtline.together.on, null, { timeout: 10000 });
    await page.waitForTimeout(500);
    D.hud = await reach(page, 'desktop', '#hudTR');
    D.hudFx = {};
    for (const c of [...D.hud, { sel: '#mini' }]) {
      if (c.sel === '#bExit') continue;
      D.hudFx[c.sel] = await act(page, c.sel, 'click');
      const p = D.hudFx[c.sel].panel;
      if (p && !D.panels[p]) D.panels[p] = await checkPanel(page, 'desktop', ins, p, null, 'click');
      await page.evaluate(() => window.__reset());
    }
    D.share = await page.evaluate(() => !!navigator.share);
    D.hudFx['#bExit'] = await act(page, '#bExit', 'click');
    await ctx.close();
    ok(D.hud.length >= 6, 'desktop', '#hudTR', `only ${D.hud.length} HUD buttons`);
    console.log(`desktop inventory: ${D.rail.length} map rail controls, ${D.hud.length} HUD buttons (${D.hud.map((c) => c.sel).join(' ')}) + #mini, panels ${Object.keys(D.panels).join(' ')}`);
  }

  // ---------------- hotkeys: each one has a touch way ----------------
  const src = await readFile(ROOT + 'src/main.js', 'utf8');
  const KEY = /^(Key[A-Z]|Digit\d|Arrow\w+|Space|Shift\w*|Control\w*|Alt\w*|Escape|Enter|Tab|Backspace|F\d+)$/;
  const hot = new Set();
  for (const m of src.matchAll(/(?:\bcode === |keys\.has\(|\bk\()'(\w+)'/g)) if (KEY.test(m[1])) hot.add(m[1]);
  for (const k of hot) ok(TOUCH_FOR[k] || ALLOW[k], 'hotkeys', k, 'desktop hotkey with no touch control and no ALLOW reason');
  ok(hot.size >= 20, 'hotkeys', 'parse', `found only ${hot.size} hotkeys in src/main.js: ${[...hot]}`);

  // ---------------- phone ----------------
  for (const view of ['portrait', 'landscape']) {
    const { page, ctx, ins } = await boot(browser, view, view === 'portrait' ? '' : WHISTLER, errors);
    ok(await page.evaluate(() => document.body.classList.contains('touch')), view, 'body.touch', 'touch layout is off');
    if (view === 'portrait') {
      await page.waitForTimeout(800);
      // the map rail (a bottom sheet that scrolls): every control the desktop has
      const rail = await reach(page, view, '#rail');
      ok(same(rail.map((c) => c.name), D.rail.map((c) => c.name)), view, '#rail controls', `desktop ${D.rail.length} vs ${rail.length}: missing ${D.rail.filter((c) => !rail.some((x) => x.name === c.name)).map((c) => c.name).join(', ')}`);
      // the map's own controls (zoom, compass, attribution) clear of the system bars and the rail
      const mapCtl = await page.evaluate(() => [...document.querySelectorAll('.maplibregl-ctrl button, .maplibregl-ctrl-attrib-button')].filter((e) => window.__shown(e)).map((e) => [window.__name(e), window.__probe(e)]).filter(([, b]) => b.length));
      checks++; for (const [n, b] of mapCtl) gap(view, `map control ${n}`, b.join('; '));
      // the map is the first thing you see: its credits folded (the sheet has them), its dots explained, its buttons big enough and apart
      const first = await page.evaluate(() => {
        const q = (s) => document.querySelector(s), r = (e) => e.getBoundingClientRect(), l = r(q('.mlegend')), a = r(q('.maplibregl-ctrl-attrib')), g = r(q('.maplibregl-ctrl-group'));
        const hit = (x, y) => x.left < y.right && x.right > y.left && x.top < y.bottom && x.bottom > y.top, sum = q('#q'), c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(sum).font; const cs = getComputedStyle(sum);
        return { legend: q('.mlegend').innerText.replace(/\s+/g, ' ').trim(), wide: a.width, apart: !hit(l, g) && !hit(l, a) && !hit(a, g), in: l.left >= 0 && l.right <= innerWidth && l.top >= parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')), small: [...document.querySelectorAll('.maplibregl-ctrl-group button')].filter((b) => r(b).width < 44 || r(b).height < 44).length, credit: q('#credit').innerText, hint: c.measureText(sum.placeholder).width <= sum.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) };
      });
      ok(first.legend === 'Bike park MTB trails Ski area' && first.in, view, 'map legend', JSON.stringify(first)); ok(first.wide < 48, view, 'map credits', `open across ${Math.round(first.wide)} px of the map`);
      ok(first.apart && !first.small, view, 'map buttons', JSON.stringify(first)); ok(first.hint, view, 'search hint', 'cut off'); ok(/OpenStreetMap/.test(first.credit) && /Esri/.test(first.credit), view, 'credits under the map', first.credit);
      for (const [sel, fx] of Object.entries(D.railFx)) {
        if (sel === 'card' || sel === 'ride') continue;
        const got = await act(page, sel, 'tap', 600);
        ok(same(got, fx), view, sel, `tap does ${JSON.stringify(got)}, desktop click ${JSON.stringify(fx)}`);
        if (got.pick) { const b = await page.evaluate(() => window.__probe('#pickHint')); ok(!b.length, view, '#pickHint (its message)', b.join('; ')); }
      }
      await tapIt(page, view, '#rail [data-tab="featured"]');
      const card = await act(page, D.card, 'tap', 2800);
      ok(same(card, D.railFx.card), view, 'Whistler card', `tap does ${JSON.stringify(card)}, desktop click ${JSON.stringify(D.railFx.card)}`);
      const rb = await page.evaluate(() => window.__probe('#rideBtn')); ok(!rb.length, view, '#rideBtn (map popup)', rb.join('; '));
      await page.waitForTimeout(250); ok(await page.evaluate(() => getComputedStyle(document.querySelector('.mlegend')).opacity === '0'), view, 'map legend', 'covers the name on a place\'s card');
      const pc = await page.evaluate(() => window.__probe('.maplibregl-popup-close-button')); ok(!pc.length, view, 'map popup close', pc.join('; '));
      await page.evaluate(() => window.__reset());
      await tapIt(page, view, '#rideBtn');
    }
    await riding(page);
    await page.waitForFunction(() => document.getElementById('bCrew').classList.contains('hide') !== window.__dirtline.together.on, null, { timeout: 10000 });
    await page.waitForTimeout(500);

    // touch controls: shown, reachable, clear of the HUD buttons and the HUD
    ok(await page.evaluate(() => !document.getElementById('touch').classList.contains('hide')), view, '#touch', 'touch controls hidden while riding');
    // each button's words stay inside its circle
    const spill = await page.evaluate(() => document.fonts.ready.then(() => [...document.querySelectorAll('#touch .tbtn')].flatMap((b) => {
      const c = b.getBoundingClientRect(), R = c.width / 2, out = [], w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) { const r = document.createRange(); r.selectNodeContents(w.currentNode); const t = r.getBoundingClientRect(); if (t.width && (t.left < c.left + 2 || t.right > c.right - 2)) out.push(`${b.id} "${w.currentNode.data}" ${Math.round(t.width)} px in ${Math.round(2 * R)}`); }
      return out; })));
    ok(!spill.length, view, 'button words spill out', spill.join('; '));
    for (const sel of ['#stick', '#bHop', '#bTrick', '#bBrake', '#bTuck']) { const b = await page.evaluate((s) => window.__probe(s), sel); ok(!b.length, view, sel, b.join('; ')); }
    const mic = (on) => page.evaluate((v) => document.getElementById('micBtn').classList.toggle('hide', !v), on);
    await mic(true);   // on screen only while voice is on (voice.smoke.mjs taps it in a real call): shown here to measure it
    const clash = await page.evaluate(() => {
      const out = [], S = (q) => [...document.querySelectorAll(q)].filter((e) => window.__shown(e));
      for (const o of S('#mini, #hudTL, #speedo, #runBox')) if (window.__overlap(document.getElementById('micBtn'), o)) out.push(`the microphone button overlaps ${window.__name(o)}`);
      const pads = S('#stick, #touch .tbtn'), hud = S('#hudTR button, #mini, #hudTL, #speedo, #runBox, #micBtn');
      for (const p of pads) for (const o of hud) if (window.__overlap(p, o)) out.push(`${window.__name(p)} overlaps ${window.__name(o)}`);
      const btns = S('#hudTR button');
      for (const b of btns) for (const o of S('#mini, #hudTL, #speedo, #runBox, #micBtn')) if (window.__overlap(b, o)) out.push(`${window.__name(b)} overlaps ${window.__name(o)}`);
      return out;
    });
    checks++; for (const c of clash) gap(view, 'layout', c);
    // what you just earned says so beside the clock, the map and the banners, not over them
    const earned = await page.evaluate(() => {
      const $ = (i) => document.getElementById(i), A = $('achToast'), R = $('runBox'), G = $('groupBanner'), was = [A.innerHTML, A.className, A.style.transition, R.className, G.className, G.innerHTML];
      A.style.transition = 'none'; A.innerHTML = '<div class="medal">★</div><div><small>Achievement</small><b>Every one of them</b><em>Land every trick in the book in one ride · Unlocked helmet: Ember</em></div><i></i>'; A.classList.add('on'); R.classList.remove('hide'); G.classList.remove('hide'); if (!G.textContent.trim()) G.innerHTML = '<b>Group run</b> in 5 s';
      const out = ['runBox', 'mini', 'hudTL', 'hudTR', 'speedo', 'groupBanner', 'stick', 'bHop', 'bBrake', 'bTuck', 'bTrick'].filter((i) => window.__shown($(i)) && window.__overlap(A, $(i))).map((i) => `lies over #${i}`), r = A.getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth) out.push(`off screen ${Math.round(r.left)} to ${Math.round(r.right)}`);
      [A.innerHTML, A.className, A.style.transition, R.className, G.className, G.innerHTML] = was; return out;
    });
    ok(!earned.length, view, '#achToast', earned.join('; '));
    for (const sel of new Set(Object.values(TOUCH_FOR))) {
      if (sel === '#promptGo' || sel === '#againGo' || sel === '#resOn') continue;   // shows at a lift, after a jump, after a run: checked below
      // the chat button is there while somebody is near. Shown in the same breath as it is looked at: the game hides it again when the connection's state changes
      const b = await page.evaluate((s) => { if (s === '#chatBtn' || s === '#ballBtn') document.querySelector(s).classList.remove('hide'); return window.__probe(s); }, sel); ok(!b.length, view, `${sel} (touch way for a hotkey)`, b.join('; '));
    }
    await mic(false); await page.evaluate(() => { for (const i of ['chatBtn', 'ballBtn']) document.getElementById(i).classList.add('hide'); });

    // every HUD button and the minimap: reachable, and a tap does what the desktop click does
    const hud = await controlsOf(page, '#hudTR');
    ok(same(hud.map((c) => c.sel), D.hud.map((c) => c.sel)), view, '#hudTR', `desktop ${D.hud.map((c) => c.sel)} vs ${hud.map((c) => c.sel)}`);
    for (const sel of [...D.hud.map((c) => c.sel), '#mini']) {
      const b = await page.evaluate((s) => window.__probe(s), sel);
      if (!ok(!b.length, view, sel, b.join('; ')) || sel === '#bExit') continue;
      const got = await act(page, sel, 'tap');
      const want = { ...D.hudFx[sel] };
      if (sel === '#bShare' && !D.share && await page.evaluate(() => !!navigator.share)) { want.toast = got.toast; }   // the phone's share sheet stands in for "Link copied"
      ok(same(got, want), view, sel, `tap does ${JSON.stringify(got)}, desktop click ${JSON.stringify(want)}`);
      if (got.panel) await checkPanel(page, view, ins, got.panel, D.panels[got.panel], 'tap');
      if (got.map) {
        const b2 = await reach(page, view, '#tmap .tmhead', 'trail map');
        ok(b2.length > 0, view, 'trail map', 'no close button');
        await press(page, '#tmClose', 'tap');
        ok(!(await sig(page)).map, view, '#tmClose', 'tap leaves the trail map open');
      }
      await page.evaluate(() => window.__reset());
    }

    // riding: the buttons fold behind one; a tap on it brings them all back, and doesn't press what appears under the finger
    const fold = await page.evaluate(async (all) => {
      const d = window.__dirtline, out = [], tr = document.getElementById('hudTR'), more = document.getElementById('hudMore'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const ride = async (until) => { for (let i = 0; i < 400 && !until(); i++) { const y = d.bike.yaw; d.bike.crashed = 0; d.bike.v.x = -Math.sin(y) * 7; d.bike.v.z = -Math.cos(y) * 7; await wait(50); } return until(); };
      if (!more.classList.contains('hide')) out.push('the fold button shows while standing');
      if (!await ride(() => tr.classList.contains('fold'))) return ['riding never folds the buttons'];
      await ride(() => all.every((s) => getComputedStyle(document.querySelector(s)).visibility === 'hidden'));
      for (const s of all) if (getComputedStyle(document.querySelector(s)).visibility !== 'hidden') out.push(`${s} still shows`);
      out.push(...window.__probe('#hudMore')); const r = more.getBoundingClientRect(), x = r.x + r.width / 2, z = r.y + r.height / 2;
      document.elementFromPoint(x, z).closest('button').click();
      if (tr.classList.contains('fold') || !more.classList.contains('hide')) out.push('a tap does not bring the buttons back');
      const under = document.elementFromPoint(x, z); if (under && tr.contains(under) && under !== tr) out.push(`a double tap presses ${under.id || under.tagName}`);
      if (!await ride(() => !tr.classList.contains('deaf'))) out.push('the buttons stay deaf');
      const p = d.bike; p.v.x = p.v.y = p.v.z = 0; return out;
    }, D.hud.map((c) => c.sel));
    ok(!fold.length, view, 'buttons fold while riding', fold.join('; '));
    await page.evaluate(() => { const b = window.__dirtline.bike; b.v.x = b.v.y = b.v.z = 0; });
    await page.waitForFunction(() => !document.getElementById('hudTR').classList.contains('fold'), null, { timeout: 60000 });

    // the Trails panel: tabs, sort and a trail row by tap (a row is also the touch way for R)
    await tapIt(page, view, '#bTrails');
    for (const k of ['run', 'path', 'lift', 'mtb']) {
      await tapIt(page, view, `#trailTabs [data-k="${k}"]`);
      ok(await page.evaluate((k) => document.querySelector(`#trailTabs [data-k="${k}"]`).classList.contains('on'), k), view, `#trailTabs ${k}`, 'tap does not switch the tab');
    }
    const row = await page.evaluate(() => { const r = document.querySelector('#trailList .trow[data-r]'); return r ? window.__probe(r) : ['no trail rows']; });
    ok(!row.length, view, '#trailList first trail', row.join('; '));
    await tapIt(page, view, '#trailList .trow[data-r]');
    ok(await page.evaluate(() => window.__dirtline.openPanel === null), view, '#trailList row', 'tap does not start the trail');
    // the Rider panel's tabs
    await tapIt(page, view, '#bProf');
    for (const k of ['gear', 'stats', 'ach']) {
      await tapIt(page, view, `#profTabs [data-k="${k}"]`);
      ok(await page.evaluate((k) => document.querySelector(`#profTabs [data-k="${k}"]`).classList.contains('on'), k), view, `#profTabs ${k}`, 'tap does not switch the tab');
      const r = await reach(page, view, '#profBody', `#prof ${k}`);
      checks += r.length;
    }
    await page.evaluate(() => window.__reset());
    // Settings: a setting flips by tap and back
    await tapIt(page, view, '#bSettings');
    for (const v of ['imperial', 'metric']) {
      await tapIt(page, view, `[data-set="units"] [data-v="${v}"]`);
      ok(await page.evaluate((v) => window.__dirtline.settings.units === v, v), view, `units ${v}`, 'tap does not set it');
    }
    // steering by turning the phone (src/tilt.js): switched on by a tap, right side down steers right, off again it does nothing
    const bars = (gamma) => page.evaluate(async (gamma) => { const d = window.__dirtline; const inp = d.together.h.input(), MARK = 1e-9; let read = 0; inp.steer = MARK;   /* (counted by what the game reads: it can let a picture go by without reading, while a program is made) */ for (let i = 0; i < 600 && read < 12; i++) { window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 50, gamma })); await new Promise(requestAnimationFrame); if (inp.steer !== MARK) { if (++read < 12) inp.steer = MARK; } } return read < 12 ? NaN : inp.steer; }, gamma);
    await tapIt(page, view, '[data-set="tilt"] [data-v="2"]'); await page.evaluate(() => window.__reset());
    const land = view.includes('landscape'), [r, l] = [await bars(land ? 0 : 60), await bars(land ? 0 : -60)]; ok(land || (r > 0.4 && l < -0.4), view, 'tilt', `steers ${r} and ${l}: ${await page.evaluate(() => JSON.stringify([window.__dirtline.settings.tilt, window.__dirtline.tilt.kind, window.__dirtline.tilt.to, window.__dirtline.tilt.at, window.__dirtline.tilt.allowed, screen.orientation.angle, screen.orientation.type]))}`);
    await tapIt(page, view, '#bSettings'); await tapIt(page, view, '[data-set="tilt"] [data-v="0"]'); const off = await bars(60); ok(off === 0, view, 'tilt off', `still steers ${off}: ${await page.evaluate(() => JSON.stringify([window.__dirtline.settings.tilt, window.__dirtline.tilt.kind, window.__dirtline.tilt.at, window.__dirtline.bike.speed]))}`);
    await page.evaluate(() => window.__reset());

    // sprint: the pad pushed all the way up; tuck: hold TUCK
    const pad = await page.evaluate(() => { const r = document.getElementById('stick').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height }; });
    const cdp = await ctx.newCDPSession(page);
    const touchAt = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    await touchAt('touchStart', [{ x: pad.x, y: pad.y - pad.h / 2 + 4, id: 1 }]);
    await page.waitForTimeout(120);
    const sp = await page.evaluate(() => window.__dirtline.input && { sprint: window.__dirtline.input.sprint, pedal: window.__dirtline.input.pedal });
    ok(sp && sp.sprint, view, 'sprint', `pad pushed all the way up does not sprint: ${JSON.stringify(sp)}`);
    const tuck = await page.evaluate(() => { const e = document.getElementById('bTuck'); if (!e) return { x: -1, y: -1 }; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await touchAt('touchStart', [{ x: pad.x, y: pad.y - pad.h / 2 + 4, id: 1 }, { x: tuck.x, y: tuck.y, id: 2 }]);
    await page.waitForTimeout(120);
    const tk = await page.evaluate(() => window.__dirtline.input && window.__dirtline.input.tuck);
    ok(tk, view, 'tuck', 'holding TUCK does not tuck');
    await touchAt('touchEnd', []);
    await page.waitForTimeout(120);
    ok(await page.evaluate(() => !window.__dirtline.input?.tuck && !window.__dirtline.input?.sprint), view, 'sprint/tuck', 'still on after letting go');

    // one thumb on the stick, a tap with the other: each presses its button once (Chrome makes no click of a second finger's tap)
    {
      const s = await page.evaluate(() => {
        window.__clicks = 0; const at = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
        const b = document.createElement('button'); b.id = 'zzTap'; b.style.cssText = `position:fixed;left:${innerWidth / 2 - 30}px;top:${innerHeight / 2 - 30}px;width:60px;height:60px;z-index:9999`; b.onclick = () => { window.__clicks++; }; document.body.append(b);
        return { stick: at('stick'), b: at('zzTap') };
      });
      const cdp = await page.context().newCDPSession(page), touch = (type, id, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ id, ...p }] : [] }), up = { x: s.stick.x, y: s.stick.y - 40 };
      const clicks = async (n, what) => { await page.waitForFunction((k) => window.__clicks >= k, n, { timeout: 4000 }).catch(() => {}); await page.waitForTimeout(400); const got = await page.evaluate(() => window.__clicks); ok(got === n, view, 'tap', `${what}: ${got} presses, wanted ${n}`); };
      await touch('touchStart', 0, s.stick); await touch('touchMove', 0, up);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 0, ...up }, { id: 1, ...s.b }] }); await touch('touchEnd', 1, s.b); await clicks(1, 'a tap while steering');
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.tap('#zzTap'); await clicks(2, 'a tap right after letting go of the stick');
      await page.waitForTimeout(700); await page.tap('#zzTap'); await clicks(3, 'a plain tap');
      await page.evaluate(() => document.getElementById('zzTap').remove());
    }
    // the lift: the prompt's button, and on the way up the same button skips to the top
    const pg = await page.evaluate(() => {
      // shown and probed in one go: the frame loop hides the prompt again away from a lift
      document.getElementById('promptText').textContent = 'Creekside Gondola'; document.getElementById('prompt').classList.remove('hide');
      const b = window.__probe('#promptGo'); document.getElementById('prompt').classList.add('hide'); return b;
    });
    ok(!pg.length, view, '#promptGo (touch way for E)', pg.join('; '));
    const ag = await page.evaluate(() => { const box = document.getElementById('again'); document.getElementById('againText').textContent = 'Wolfgang K. is working on a jump'; document.getElementById('againDo').textContent = 'Join in'; box.classList.remove('hide'); const b = window.__probe('#againGo'), r = box.getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth) b.push('runs off the screen'); for (const i of ['stick', 'bHop', 'bBrake', 'bTuck', 'bTrick', 'speedo']) if (window.__shown(document.getElementById(i)) && window.__overlap(box, document.getElementById(i))) b.push(`lies over #${i}`); box.classList.add('hide'); return b; });
    ok(!ag.length, view, '#againGo (touch way for Z)', ag.join('; '));
    // for real: roll up to a lift that stands here, tap Ride, and you sit on its carrier with the bike hung beside it
    const lifted = await page.evaluate(async () => {
      const d = window.__dirtline, w = d.world, l = (d.ride.lifts || []).find((x) => x.rideable && w.liftLines.has(x.id));
      if (!l) return null;
      const P = w.liftLines.line(l.id), t = P.towers[0]; d.bike.p.x = t.x; d.bike.p.z = t.z; d.bike.p.y = w.ground(t.x, t.z) + 0.4; d.bike.v = { x: 0, y: 0, z: 0 }; d.bike.crashed = 0;
      const until = async (f) => { for (let i = 0; i < 80 && !f(); i++) await new Promise((r) => setTimeout(r, 100)); return f(); };
      const asked = await until(() => !document.getElementById('prompt').classList.contains('hide')); document.getElementById('promptGo').click();
      await until(() => d.ride.lift && d.ride.lift.kind && d.ride.lift.d > 12);
      const L = d.ride.lift, u = d.rider.userData, near = (q) => { let m = Infinity; for (const [k, s] of w.liftLines.sets) if (!k.startsWith('rider')) for (let i = 0; i < s.n; i++) { const e = s.im.instanceMatrix.array; m = Math.min(m, Math.hypot(e[i * 16 + 12] - q.x, e[i * 16 + 14] - q.z)); } return m; };
      const r = { asked, on: !!L && L.kind === P.kind, up: d.bike.p.y - w.ground(d.bike.p.x, d.bike.p.z), off: near(d.bike.p), body: u.body.visible, bike: u.bike.rotation.x };
      if (L) L.speed = P.v = 0.001; return r;
    });
    if (ok(lifted, view, 'lift', 'no lift stands at Whistler')) {
      ok(lifted.asked, view, 'lift', 'no prompt at the bottom of a lift');
      ok(lifted.on && lifted.up > 0.2 && lifted.off < 0.6, view, 'lift', `not on a carrier: ${JSON.stringify(lifted)}`);
      ok(!lifted.body && Math.abs(lifted.bike - Math.PI / 2) < 0.01, view, 'lift', 'the bike is not hung up by its front wheel');
      // nothing to steer up there: the pad and the buttons are away, the view is free to drag, and one button skips the rest
      const spot = await page.evaluate(() => {
        // an open patch of the 3D view, clear of every control
        const W = innerWidth, H = innerHeight;
        for (let y = H * 0.35; y < H * 0.7; y += 20) for (let x = W * 0.3; x < W * 0.7; x += 20) if (document.elementFromPoint(x, y)?.id === 'c') return { x, y };
        return null;
      });
      ok(spot, view, 'lift look', 'no open patch of the view to drag');
      await page.waitForFunction(() => ['stick', 'bHop', 'bTrick', 'bBrake', 'bTuck'].every((i) => getComputedStyle(document.getElementById(i)).visibility === 'hidden'), null, { timeout: 5000 }).catch(() => ok(false, view, 'lift', 'the pad and buttons are still there'));
      const look = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => { const d = window.__dirtline, c = d.camera.position, b = d.bike.p; r({ way: Math.atan2(c.x - b.x, c.z - b.z), y: c.y - b.y }); }))));
      for (let i = 0; i < 3; i++) if (await page.evaluate(() => { document.getElementById('bCam').click(); return /Chase/.test(document.getElementById('toast').textContent); })) break;
      if (spot) {
        const was = await look(), cdp = await page.context().newCDPSession(page), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
        await touch('touchStart', spot.x, spot.y); for (let i = 1; i <= 8; i++) await touch('touchMove', spot.x + i * 15, spot.y + i * 5);
        const now = await look(), turn = Math.abs(Math.atan2(Math.sin(now.way - was.way), Math.cos(now.way - was.way))); await touch('touchEnd');
        ok(turn > 0.4 && turn < 1, view, 'lift look', `a drag of 120 px turned the view by ${turn.toFixed(2)}`); ok(now.y > was.y + 0.5, view, 'lift look', 'a drag down does not raise the view');
        ok(await page.evaluate(() => !!window.__dirtline.ride.lift), view, 'lift look', 'a touch on the view ended the ride');
      }
      const skip = await page.evaluate(() => { const p = window.__probe('#promptGo'); return { p, text: document.getElementById('promptGo').innerText, tall: document.getElementById('promptGo').offsetHeight }; });
      ok(!skip.p.length && /^\s*Skip to top\s*$/i.test(skip.text) && skip.tall < 50, view, 'lift skip', `${skip.p.join('; ')} ${skip.text}`);
      await page.tap('#promptGo');   // right after the drag: Chrome itself makes no click of this one (src/taps.js)
      await page.waitForFunction(() => !window.__dirtline.ride.lift, null, { timeout: 5000 }).catch(() => ok(false, view, 'lift skip', 'the button does not skip the lift'));
      await page.waitForFunction(() => getComputedStyle(document.getElementById('stick')).visibility === 'visible', null, { timeout: 5000 }).catch(() => ok(false, view, 'lift', 'the pad did not come back'));
      await page.waitForTimeout(200); ok(await page.evaluate(() => { const d = window.__dirtline, u = d.rider.userData; return u.body.visible && Math.abs(u.bike.rotation.x) < 1 && !d.world.liftLines.me; }), view, 'lift', 'not back on the bike at the top');
    }

    // the result card (filled the way finishRun fills it)
    await page.evaluate(() => {
      document.getElementById('resKind').textContent = 'New best';
      document.getElementById('resTime').textContent = '2:41.37';
      document.getElementById('resSub').innerHTML = 'A-Line · best 2:41.37<br>3 of 40 trails ridden here';
      document.getElementById('resMedal').innerHTML = '<span class="medal">Gold</span>';
      document.getElementById('resBoard').innerHTML = '<ol class="lb">' + Array.from({ length: 5 }, (_, i) => `<li><span class="n">${i + 1}</span><span class="who">Rider ${i}</span><span class="t">2:4${i}.00</span><button class="btn sm">Race</button></li>`).join('') + '</ol>';
      const on = document.getElementById('resOn'); on.innerHTML = 'Next: <span class="dif d3"></span> Entre les Deux Lacs de la Grande Rochette <kbd>O</kbd>'; on.classList.remove('hide');   // (as long as names get)
      document.getElementById('result').classList.remove('hide');
    });
    const way = await page.evaluate(() => { const e = document.getElementById('resOn'); e.scrollIntoView({ block: 'center' }); const p = window.__probe('#resOn'); if (e.scrollWidth > e.clientWidth + 1) p.push('its name is cut off'); document.getElementById('result').scrollTop = 0; return p; }); ok(!way.length, view, '#resOn (touch way for O)', way.join('; '));
    const rr = await page.evaluate(() => { const r = document.getElementById('result').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); });
    ok(rr[0] >= ins.sal && rr[1] >= ins.sat && rr[2] <= (await page.evaluate(() => innerWidth)) - ins.sar && rr[3] <= (await page.evaluate(() => innerHeight)) - ins.sab, view, '#result card', `box ${rr} not inside the safe area`);
    await reach(page, view, '#result', '#result');
    await press(page, '#resClose', 'tap');
    ok(await page.evaluate(() => document.getElementById('result').classList.contains('hide')), view, '#resClose', 'tap leaves the result card up');

    // the group-run banner
    await page.evaluate(() => { document.getElementById('gbText').innerHTML = '<b>Al</b> called a group run on <b>A-Line</b>'; document.getElementById('groupBanner').classList.remove('hide'); });
    await reach(page, view, '#groupBanner', '#groupBanner');
    await page.evaluate(() => document.getElementById('groupBanner').classList.add('hide'));

    // the tutorial (Settings > Replay the tutorial): its card and Skip clear of everything
    await tapIt(page, view, '#bSettings');
    await page.locator('#replayTut').scrollIntoViewIfNeeded();
    await tapIt(page, view, '#replayTut');
    await page.waitForTimeout(300);
    for (const sel of ['#tut', '#tutSkip']) { const b = await page.evaluate((s) => window.__probe(s), sel); ok(!b.length, view, `${sel} (tutorial)`, b.join('; ')); }
    await page.evaluate(() => document.getElementById('runBox').classList.remove('hide'));   // a run can be on while the tutorial shows
    const tclash = await page.evaluate(() => [...document.querySelectorAll('#hudTR button, #mini, #stick, #touch .tbtn, #speedo, #hudTL, #runBox')].filter((e) => window.__shown(e) && window.__overlap(e, document.getElementById('tut'))).map((e) => window.__name(e)));
    ok(!tclash.length, view, '#tut', `overlaps ${tclash}`);
    await tapIt(page, view, '#tutSkip');
    ok(await page.evaluate(() => document.getElementById('tut').classList.contains('hide')), view, '#tutSkip', 'tap leaves the tutorial up');

    // frames on the screen's beat: the picture gets sharper than the quality asks for, and the canvas really has those pixels;
    // a run of late ones, and it is back a step
    const sharp = await page.evaluate(() => {
      const D = __dirtline, s = D.scaler, out = [], beat = (ms, n) => { for (let k = 0; k < n; k++) if (s.sample(ms)) { dispatchEvent(new Event('resize')); out.push([s.scale, D.renderer.domElement.width / innerWidth]); } };
      s.reset(); beat(1000 / 60, 1500); const most = s.max; beat(1000 / 30, 10); return { out, most, dpr: devicePixelRatio };
    });
    ok(sharp.out.length === 4 && sharp.most > 1.4 && sharp.out[2][0] > 1.3 && sharp.out[3][0] < sharp.out[2][0] && sharp.out[2][1] <= sharp.dpr + 0.01 && Math.abs(sharp.out[2][1] / sharp.out[0][1] - sharp.out[2][0] / sharp.out[0][0]) < 0.02, view, 'resolution', JSON.stringify(sharp));

    // back to the map; then the loading screen's buttons
    const ex = await act(page, '#bExit', 'tap');
    ok(same(ex, D.hudFx['#bExit']), view, '#bExit', `tap does ${JSON.stringify(ex)}, desktop click ${JSON.stringify(D.hudFx['#bExit'])}`);
    await page.evaluate(() => { document.getElementById('rideNow').classList.remove('hide'); document.getElementById('loading').classList.remove('hide'); });
    await reach(page, view, '#loading', '#loading');
    await page.evaluate(() => document.getElementById('loading').classList.add('hide'));
    await ctx.close();
  }
  ok(read.size > 200, 'phone', 'words', `read only ${read.size} lines`);
  for (const e of errors) gap('page', 'error', e);
} finally {
  await browser.close();
  srv.close();
}
if (gaps.length) {
  console.error(`phone parity: ${gaps.length} gap(s)\n  ` + gaps.join('\n  '));
  process.exit(1);
}
console.log(`phone parity ok: ${checks} checks at 1280x800, 412x923 and 923x412, ${read.size} lines read`);
