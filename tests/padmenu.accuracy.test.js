// Everything but the riding with a controller (src/padmenu.js): the way from button to button, when a press is the menu's and when the bike's, looking
// round (src/lifts.js LookRound), and words that name the buttons of the controller you hold (src/controls.js). The game itself: tests/browser/couch.smoke.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextWay, PadMenu, MENU, MAKES, makeOf } from '../src/padmenu.js';
import { BTN } from '../src/pad.js';
import { LookRound } from '../src/lifts.js';
import { mine, ACTIONS } from '../src/ownkeys.js';
import { say, SAID_IDS, TIPS, tip, TOUCH_ROWS, PAD_ROWS, helpHTML, titled, worded } from '../src/controls.js';
import { BOOK } from '../src/tricks.js';
import { Tutorial } from '../src/tutorial.js';
const box = (x, y, w = 80, h = 30, g = 'a') => ({ x0: x, y0: y, x1: x + w, y1: y + h, g }), UP = [0, -1], DOWN = [0, 1], LEFT = [-1, 0], RIGHT = [1, 0];

test('to the button that lies that way: straight on before aslant, its own panel before another, and none when there is none', () => {
  const grid = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) grid.push(box(c * 100, r * 50));
  const at = (c, r) => grid[r * 4 + c], i = (c, r) => r * 4 + c, go = (c, r, w) => { const from = at(c, r), L = grid.filter((g) => g !== from), n = nextWay(from, L, w); return n < 0 ? -1 : grid.indexOf(L[n]); };
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { assert.equal(go(c, r, RIGHT), c < 3 ? i(c + 1, r) : -1); assert.equal(go(c, r, LEFT), c ? i(c - 1, r) : -1); assert.equal(go(c, r, DOWN), r < 3 ? i(c, r + 1) : -1); assert.equal(go(c, r, UP), r ? i(c, r - 1) : -1); }
  // a list of wide rows under a line of small tabs: from any tab down into the first row, and back up to a tab
  const tabs = [0, 1, 2].map((k) => box(k * 90, 0, 80, 30)), rows = [0, 1, 2].map((k) => box(0, 40 + k * 62, 380, 60)); for (const t of tabs) assert.equal(nextWay(t, rows, DOWN), 0); assert.ok(nextWay(rows[0], tabs, UP) >= 0); assert.equal(nextWay(rows[2], [...rows.slice(0, 2)], UP), 1);
  // a button of another panel that is nearer does not draw you out of yours; past its end it does
  const other = box(200, 0, 80, 30, 'b'), mineFar = box(300, 0); assert.equal(nextWay(box(100, 0), [other, mineFar], RIGHT), 1); assert.equal(nextWay(box(100, 0), [other], RIGHT), 0);
  // whatever lies anywhere on a screen, nothing lit ever leads to itself or the wrong way
  let s = 5; const rnd = (n) => (s = (s * 1103515245 + 12345) % 2147483648) % n; for (let k = 0; k < 400; k++) { const L = Array.from({ length: 12 }, () => box(rnd(1200), rnd(700), 30 + rnd(200), 20 + rnd(50))), from = box(rnd(1200), rnd(700)); for (const w of [UP, DOWN, LEFT, RIGHT]) { const n = nextWay(from, L, w); if (n < 0) continue; const q = L[n], d = [(q.x0 + q.x1 - from.x0 - from.x1) / 2, (q.y0 + q.y1 - from.y0 - from.y1) / 2]; assert.ok(d[0] * w[0] + d[1] * w[1] > 0); } }
});

const rig = (o = {}) => {
  const said = [], st = { open: false, replay: false, card: false, ...o }, h = { open: () => st.open, riding: () => !st.open && !st.replay, replay: () => st.replay, key: (k) => said.push(k), back: () => { said.push('back'); st.open = false; }, has: () => true, now: () => (st.open ? 'trails' : null), panel: (k) => { said.push('open ' + k); st.open = true; }, home: () => null, map: () => null, card: () => (st.card ? {} : null), seek: (d) => said.push('seek ' + d), look: (x, y) => said.push('look'), used: () => {}, aim: () => {} };
  const m = new PadMenu(h, null); m.light = () => true; m.go = (w) => said.push(w.join()); m.lit = () => ({ tagName: 'BUTTON', type: 'button', getBoundingClientRect: () => ({}), closest: () => 1, click: () => said.push('press') }); let t = 1000; const gp = { id: 'pad', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  return { said, st, m, gp, run: (ms) => { let r; for (let k = 0; k < ms; k += 16) r = m.tick(gp, t += 16); return r; }, slow: (ms) => m.tick(gp, t += ms), set: (i, v = 1) => { gp.buttons[i] = { pressed: !!v, value: v }; }, take: () => said.splice(0) };
};
test('riding: the lift, once more and a hand up at a press; the run is started again only when it is held, and once', () => {
  const r = rig(); for (const [b, k] of [[BTN.UP, 'lift'], [BTN.DOWN, 'again'], [BTN.LEFT, 'hand'], [BTN.LS, 'mark'], [BTN.RS, 'ball']]) { r.set(b); r.run(300); r.set(b, 0); r.run(50); assert.deepEqual(r.take(), [k]); }
  r.set(BTN.RIGHT); r.run(MENU.HOLD - 100); r.set(BTN.RIGHT, 0); r.run(50); assert.deepEqual(r.take(), []); r.set(BTN.RIGHT); r.run(MENU.HOLD * 4); assert.deepEqual(r.take(), ['restart']); r.set(BTN.RIGHT, 0); r.run(50); r.set(BTN.RIGHT); r.run(MENU.HOLD + 50); assert.deepEqual(r.take(), ['restart']);
});
test('a menu has the sticks and buttons to itself, and what closed it is not a hop or a brake afterwards; the pedal may be down already', () => {
  const r = rig(); assert.equal(r.run(16), false); r.set(BTN.MENU); r.run(16); assert.deepEqual(r.take(), ['open trails']); assert.equal(r.run(16), true); r.set(BTN.MENU, 0); r.run(50);
  r.set(BTN.DOWN); r.run(MENU.FIRST - 20); assert.deepEqual(r.take(), ['0,1']); r.run(20 + MENU.AGAIN * 4); const n = r.take().length; assert.ok(n >= 4 && n <= 5, `${n} a held pad goes on by itself`); r.set(BTN.DOWN, 0); r.run(32);
  for (const ms of [200, 450, 1200]) { r.set(BTN.DOWN); for (let i = 0; i < 3; i++) r.slow(ms); r.set(BTN.DOWN, 0); r.slow(ms); assert.deepEqual(r.take(), ['0,1'], `one press is one step, also when a picture takes ${ms} ms`); }
  r.gp.axes[0] = -0.9; r.run(32); assert.deepEqual(r.take(), ['-1,0']); r.gp.axes[0] = 0; r.run(32); r.set(BTN.A); r.run(100); assert.deepEqual(r.take(), ['press'], 'once'); r.set(BTN.A, 0); r.run(32);
  r.set(BTN.RT); r.set(BTN.B); assert.equal(r.run(64), true); assert.deepEqual(r.take(), ['back']); r.set(BTN.B, 0); assert.equal(r.run(32), false, 'riding, with the pedal down');
  r.set(BTN.RT, 0); r.st.card = true; r.set(BTN.MENU); r.run(32); assert.deepEqual(r.take(), []); assert.equal(r.m.active, true, 'the result has the buttons'); r.set(BTN.MENU, 0); r.run(32); r.set(BTN.MENU); r.run(32); r.set(BTN.MENU, 0); r.run(32); assert.equal(r.m.active, false); r.set(BTN.MENU); r.run(32); r.st.card = false; r.run(32); assert.equal(r.m.active, false, 'the card is gone');
});
test('a list that is drawn afresh has its light back with the next picture, without a press', () => {
  const r = rig({ open: true }); r.run(32); const lit = []; r.m.to = (e) => { lit.push(e); r.m.mark = e; }; const row = { isConnected: true }; r.m.lit = () => row; r.m.mark = { isConnected: false, classList: { remove() {} } }; r.run(16); assert.deepEqual(lit, [row]); r.run(64); assert.equal(lit.length, 1); assert.deepEqual(r.take(), []);
});
test('in a replay: pause, photo, film, skip, and back', () => { const r = rig({ replay: true }); for (const [b, k] of [[BTN.A, 'hop'], [BTN.X, 'tuck'], [BTN.MENU, 'restart'], [BTN.B, 'back'], [BTN.RIGHT, 'seek 1'], [BTN.LEFT, 'seek -1']]) { r.set(b); r.run(48); r.set(b, 0); r.run(48); assert.deepEqual(r.take(), [k]); } });

test('looking round: where the stick points, either way round and right behind you; let go, and the trail is ahead again within a second', () => {
  for (const side of [1, -1]) for (const [x, y, to] of [[1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2], [0, 1, Math.PI], [0.7, 0.7, Math.PI * 0.75]]) { const L = new LookRound(); for (let t = 0; t < 1; t += 1 / 60) { L.aim(x, y, 1 / 60, side); L.tick(1 / 60, true); } assert.ok(Math.abs(Math.cos(L.yaw - side * to) - 1) < 2e-3, `${x},${y}: ${L.yaw}`); for (let t = 0; t < 1; t += 1 / 60) L.tick(1 / 60, true); assert.ok(Math.abs(L.yaw) < 0.02, `${L.yaw}`); }
  const L = new LookRound(); L.aim(0, -1, 1, 1); assert.equal(L.yaw, 0); L.aim(0.2, 0, 1, 1); assert.equal(L.yaw, 0, 'a stick that rests a little off');
});

test('every line names the buttons of the controller you hold, and no key, pad or button of anything else', () => {
  assert.deepEqual([makeOf('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), makeOf('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)'), makeOf('Xbox 360 Controller'), makeOf()], ['sony', 'nintendo', 'xbox', 'xbox']);
  for (const M of Object.values(MAKES)) { assert.deepEqual(Object.keys(M), Object.keys(MAKES.xbox)); assert.equal(new Set(Object.values(M)).size, 10); }
  try { for (const make of Object.keys(MAKES)) { mine.pad = make; const names = new Set(Object.values(MAKES[make]));
    const t = new Tutorial(false), steps = []; for (let i = 0; i < 6; i++) { t.i = i; steps.push(worded(t.step, false)); }
    const lines = [...TIPS.map((_, i) => tip(i, false)), ...BOOK.map((b) => worded(b, false)), ...steps, ...['runOff', 'offCourse', 'liftTop', 'trailMap', 'garage', 'fitIt', 'pick'].map((i) => say(i, false)), helpHTML(false).split('Stick presses')[0].split(PAD_ROWS[0][1].slice(0, 9))[1]];
    for (const l of lines) { assert.doesNotMatch(l, /[{}]|HOP|PUMP|TRICK|TUCK|BRAKE|\b(tap Ride|finger|pinch|click|Space|Shift)\b|undefined/, l); for (const m of l.matchAll(/<b>([^<]+)<\/b>/g)) assert.ok(names.has(m[1]) || /^(up|left and right)$/.test(m[1]), `${make}: ${m[1]} in "${l}"`); }
    assert.equal(titled('Camera (C)', false), `Camera (${MAKES[make].Y})`); assert.equal(titled('Riders here (P)', false), 'Riders here'); assert.equal(titled('Camera (C)', true), `Camera (${MAKES[make].Y})`, 'a phone with one clipped on'); }
  mine.pad = 'sony'; assert.match(tip(0, true), /hold ✕ as you roll/); assert.match(worded(BOOK[0], true), /^Hold <b>□<\/b>/); } finally { mine.pad = ''; }
  for (const id of SAID_IDS) assert.doesNotMatch(say(id, false) + say(id, true), /[{}]/); assert.ok(ACTIONS.length && TOUCH_ROWS.length);
});
