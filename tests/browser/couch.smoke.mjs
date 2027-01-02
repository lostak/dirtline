// The whole game with a controller and nothing else (src/padmenu.js): from the map to a mountain, a trail from the list, every panel in turn, the trail map,
// a result, a lift, and back out. Every button that is pressed is found with the pad. Run: node tests/browser/couch.smoke.mjs [folder for pictures]
import assert from 'node:assert/strict';
import { chromium, serve, boot, bootPicker, WHISTLER } from './harness.mjs';
const { srv, origin } = await serve(), browser = await chromium.launch(), errors = [], shots = process.argv[2], B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
const plug = (p, id = 'Xbox 360 Controller (STANDARD GAMEPAD)') => p.evaluate((id) => { const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })); window.__pad = { axes: [0, 0, 0, 0], buttons, mapping: 'standard', index: 0, connected: true, id }; navigator.getGamepads = () => [window.__pad]; const e = new Event('gamepadconnected'); e.gamepad = window.__pad; window.dispatchEvent(e); }, id);
const frames = (p, n = 2) => p.evaluate((n) => new Promise((ok) => { let k = 0; const f = () => (++k >= n ? ok() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
// (held until the game has looked at it, and let go as long)
const set = (p, i, v) => p.evaluate(([i, v]) => { window.__pad.buttons[i] = { pressed: v > 0, value: v }; }, [i, v]), press = async (p, i) => { await set(p, i, 1); await frames(p, 3); await set(p, i, 0); await frames(p, 3); };
const litNow = (p) => p.evaluate(() => { const e = document.querySelector('.padlit'); return e && { id: e.id, set: (e.closest('[data-set]') || { dataset: {} }).dataset.set, text: e.textContent.trim().slice(0, 60), in: (e.closest('.panel,#rail,#result,#tmPick,#tmap,#hud') || {}).id, seen: (() => { const r = e.getBoundingClientRect(), h = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return !!h && (e.contains(h) || h.contains(e)); })() }; });
// (a list that is drawn afresh has its light back with the next picture)
const lit = async (p) => { for (let i = 0; i < 5; i++) { const l = await litNow(p); if (l) return l; await frames(p, 2); } return null; };
const open = (p) => p.evaluate(() => [...document.querySelectorAll('.panel:not(.hide)')].map((e) => e.id).concat(document.getElementById('tmap').classList.contains('hide') ? [] : ['map']));
const until = (p, f, a) => p.waitForFunction(f, a, { timeout: 20000 }), rides = (p) => p.waitForFunction(() => { const d = window.__dirtline; return d && d.ride && !d.ride.hold && d.bike; }, null, { timeout: 60000 });
// walk down a list until the one that is wanted is lit
const walk = async (p, i, ok, most = 30) => { for (let n = 0; n < most; n++) { const l = await lit(p); if (l && ok(l)) return l; await press(p, i); } assert.fail(`never came to it: ${JSON.stringify(await lit(p))}`); };
const parts = [async () => { // riding
    const { page: p, ctx } = await boot(browser, origin, 'desktop', WHISTLER, errors, { renderEvery: 8 }); await rides(p); await p.evaluate(() => document.getElementById('tutSkip')?.click()); await plug(p);
    await press(p, B.MENU); assert.deepEqual(await open(p), ['trails']); let l = await lit(p); assert.equal(l.in, 'trails'); assert.ok(l.seen, 'what is lit is on the screen'); assert.equal(await p.getAttribute('#bCam', 'title'), 'Camera (Y)'); assert.equal(await p.getAttribute('#bProf', 'title').then((t) => /\(/.test(t)), false, 'no key that a controller has not');
    if (shots) await p.screenshot({ path: `${shots}/couch-trails.jpg`, type: 'jpeg', quality: 85 });
    // down the list: every press lights another, and each is scrolled into sight
    const seen = new Set(); for (let i = 0; i < 12; i++) { await press(p, B.DOWN); l = await lit(p); if (process.env.SAY) console.log(JSON.stringify(l)); assert.ok(l && l.seen, JSON.stringify(l)); seen.add(l.text); } assert.ok(seen.size >= 11, `${seen.size} of 12`);
    const order = []; for (let i = 0; i < 5; i++) { await press(p, B.RB); order.push((await open(p)).join()); const q = await lit(p); assert.ok(q && q.seen, `${order.at(-1)}: ${JSON.stringify(q)}`); } assert.deepEqual(order.filter((o) => o !== 'crew'), ['map', 'prof', 'settings', 'trails'].concat(order.includes('crew') ? [] : ['map']));
    while ((await open(p))[0] !== 'settings') await press(p, B.LB); await walk(p, B.DOWN, (q) => q.set === 'season'); await walk(p, B.LEFT, (q) => q.text === 'Summer', 6); await walk(p, B.RIGHT, (q) => q.text === 'Winter', 6); await press(p, B.A); assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('dirtline:settings')).season), 'winter');
    // a hop is not what the A was for, nor a brake the B
    await press(p, B.B); assert.deepEqual(await open(p), []); await frames(p, 3); await set(p, B.RT, 1); await until(p, () => window.__dirtline.inp.pedal > 0.9); await set(p, B.RT, 0);
    // the trail map: the right stick moves it, X takes the middle
    await press(p, B.MENU); await press(p, B.RB); assert.deepEqual(await open(p), ['map']); const c0 = await p.evaluate(() => [window.__dirtline.tmap.cx, window.__dirtline.tmap.scale]); await p.evaluate(() => { window.__pad.axes[2] = 1; }); await set(p, B.RT, 1); await frames(p, 8); await p.evaluate(() => { window.__pad.axes[2] = 0; }); await set(p, B.RT, 0); await frames(p, 2);
    const c1 = await p.evaluate(() => [window.__dirtline.tmap.cx, window.__dirtline.tmap.scale]); assert.ok(c1[0] > c0[0] && c1[1] > c0[1], `${c0} ${c1}`); await p.evaluate(() => { const d = window.__dirtline, r = d.ride.listed.find((o) => o.kind === 'mtb' && o.len > 600), q = r.pts[r.pts.length >> 1]; d.tmap.cx = q.x; d.tmap.cz = q.z; d.tmap.draw(); });   // (on a trail: where there is none, X takes you there at once)
    await press(p, B.X); await until(p, () => !document.getElementById('tmPick').classList.contains('hide')); if (shots) await p.screenshot({ path: `${shots}/couch-map.jpg`, type: 'jpeg', quality: 85 });
    await walk(p, B.RIGHT, (q) => q.id === 'tmHop', 6).catch(() => walk(p, B.LEFT, (q) => q.id === 'tmHop', 6)); const was = await p.evaluate(() => ({ ...window.__dirtline.bike.p })); await press(p, B.A); await until(p, (w) => Math.hypot(window.__dirtline.bike.p.x - w.x, window.__dirtline.bike.p.z - w.z) > 3, was); assert.deepEqual(await open(p), []);
    // a trail from the list, started again by holding the pad right, not by touching it
    await rides(p); await press(p, B.MENU); await walk(p, B.DOWN, (q) => q.in === 'trails' && /mi|ft/.test(q.text)); await press(p, B.A); await until(p, () => !!window.__dirtline.ride.run || !document.getElementById('trails').classList.contains('hide')); if ((await open(p)).length) { await p.evaluate(() => 0); await press(p, B.A); } await until(p, () => !!window.__dirtline.ride.run); await rides(p);
    const run = () => p.evaluate(() => { const d = window.__dirtline; d.__r ??= 0; return d.ride.run && d.ride.run.t; }); await p.evaluate(() => { window.__n = 0; const r = window.__dirtline.ride; let v = r.run; Object.defineProperty(r, 'run', { configurable: true, get: () => v, set: (x) => { v = x; if (x) window.__n++; } }); });
    await press(p, B.RIGHT); assert.equal(await p.evaluate(() => window.__n), 0, 'a touch does not give up the run'); await set(p, B.RIGHT, 1); await until(p, () => window.__n === 1); await frames(p, 6); await set(p, B.RIGHT, 0); assert.equal(await p.evaluate(() => window.__n), 1, 'once'); assert.ok((await run()) != null);
    // looking behind you, and ahead again when it is let go
    await rides(p); await until(p, () => !document.getElementById('hud').classList.contains('hide')); const gaze = () => p.evaluate(() => { const d = window.__dirtline, e = d.camera.matrixWorld.elements, y = d.bike.yaw; return e[8] * Math.sin(y) + e[10] * Math.cos(y); }); assert.ok((await gaze()) > 0.6, `ahead: ${await gaze()}`);
    await p.evaluate(() => { window.__pad.axes[3] = 1; }); await until(p, () => { const d = window.__dirtline, e = d.camera.matrixWorld.elements, y = d.bike.yaw; return e[8] * Math.sin(y) + e[10] * Math.cos(y) < -0.6; }); if (shots) await p.screenshot({ path: `${shots}/couch-back.jpg`, type: 'jpeg', quality: 85 });
    await p.evaluate(() => { window.__pad.axes[3] = 0; }); await until(p, () => { const d = window.__dirtline, e = d.camera.matrixWorld.elements, y = d.bike.yaw; return e[8] * Math.sin(y) + e[10] * Math.cos(y) > 0.6; });
    // the keyboard again: its names are back
    await p.keyboard.press('KeyG'); await until(p, () => document.getElementById('bCam').title === 'Camera (C)'); assert.equal(await p.evaluate(() => !!document.querySelector('.padlit')), false); await ctx.close();
  }, async () => { // the map of the world: a mountain chosen and ridden, with a PlayStation's names
    const { page: p, ctx } = await bootPicker(browser, origin, 'desktop', '', errors, { renderEvery: 8 }); await p.waitForSelector('#list .card', { timeout: 30000 }); await plug(p, 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)');
    await press(p, B.DOWN); let l = await lit(p); assert.ok(l && l.in === 'rail' && l.seen, JSON.stringify(l)); if (shots) await p.screenshot({ path: `${shots}/couch-pick.jpg`, type: 'jpeg', quality: 85 }); assert.match(await p.evaluate(() => document.getElementById('pickHint').textContent), /□/);
    await walk(p, B.DOWN, (q) => q.in === 'rail' && /Whistler/.test(q.text), 40); await press(p, B.A); await until(p, () => !!document.querySelector('.maplibregl-popup button') || !!(window.__dirtline && window.__dirtline.ride)); if (!await p.evaluate(() => !!window.__dirtline.ride)) { await walk(p, B.RIGHT, (q) => /Ride/.test(q.text), 8); await press(p, B.A); }
    await until(p, () => !!(window.__dirtline && window.__dirtline.ride)); await ctx.close();
  }];
try {
  await Promise.all(parts.map((f) => f())); assert.deepEqual(errors, []); console.log('couch: ok');
} finally { await browser.close(); srv.close(); }
