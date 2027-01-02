// Keys of your own (src/ownkeys.js) and how sharply you steer (src/bike.js HANDS): every choice does what it says, no key does two things or none, and
// whatever the game tells you to press is the key you have for it
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OwnKeys, ACTIONS, whyNot, mine } from '../src/ownkeys.js';
import { KEY_ROWS, TIPS, tip, say, titled, helpHTML, keyedHTML } from '../src/controls.js';
import { BOOK } from '../src/tricks.js';
import { HANDS, handed, TUNING, newBike, step, placeBike } from '../src/bike.js';
import { TestTerrain } from '../src/terrain.js';
const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const AZERTY = { KeyQ: 'a', KeyW: 'z', KeyA: 'q', KeyZ: 'w', KeyM: ',', Semicolon: 'm' };

test('the list holds every key the ride listens to, and each once', () => {
  const main = src('main.js'), at = main.slice(main.indexOf("addEventListener('keydown', (e) => {\n  const r = route(e);"), main.indexOf('const pp = pad.poll()')) + main.slice(main.indexOf('const kb = { steer'), main.indexOf('const kb = { steer') + 500);
  const heard = new Set([...at.matchAll(/'(Key[A-Z]|Space|ShiftLeft)'/g)].map((m) => m[1])), listed = ACTIONS.map((a) => a[1]);
  assert.deepEqual([...heard].sort(), [...listed].sort()); assert.equal(new Set(listed).size, listed.length); assert.equal(new Set(ACTIONS.map((a) => a[0])).size, ACTIONS.length);
  for (const [, code] of ACTIONS) assert.equal(whyNot(code), null, code);
  // and nothing in the ride's own handler goes by the key itself but the page's scrolling
  assert.equal((at.match(/e\.code/g) || []).length, 3, 'e.code is asked only at the door, for scrolling and when let go');
});

test('a key given to something else: it does that, the old one does nothing, and who had it gets yours', () => {
  const k = new OwnKeys(); assert.equal(k.changed, false); for (const [, c] of ACTIONS) assert.equal(k.game(c), c); assert.equal(k.game('ArrowLeft'), 'ArrowLeft'); assert.equal(k.game('Digit3'), 'Digit3');
  assert.deepEqual(k.bind('trick', 'KeyK'), { swapped: null }); assert.equal(k.game('KeyK'), 'KeyJ'); assert.equal(k.game('KeyJ'), '');
  assert.deepEqual(k.bind('cam', 'KeyV'), { swapped: 'replay' }); assert.equal(k.game('KeyV'), 'KeyC'); assert.equal(k.game('KeyC'), 'KeyV');
  assert.deepEqual(k.save(), { trick: 'KeyK', cam: 'KeyV', replay: 'KeyC' });
  const again = new OwnKeys(JSON.parse(JSON.stringify(k.save()))); for (const c of ['KeyK', 'KeyJ', 'KeyV', 'KeyC', 'KeyW']) assert.equal(again.game(c), k.game(c), c);
  assert.deepEqual(k.bind('replay', 'KeyV'), { swapped: 'cam' }); assert.deepEqual(k.save(), { trick: 'KeyK' }, 'back on the usual key it is no choice any more'); k.reset(); assert.deepEqual(k.save(), {}); assert.equal(k.game('KeyJ'), 'KeyJ');
});

test('whatever is chosen, in whatever order, every action keeps one key of its own', () => {
  const codes = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => 'Key' + c).concat('Space', 'ShiftLeft', 'Comma', 'Numpad4', 'Digit9'); let s = 7; const rnd = (n) => (s = (s * 1103515245 + 12345) % 2147483648) % n, k = new OwnKeys();
  for (let i = 0; i < 3000; i++) { k.bind(ACTIONS[rnd(ACTIONS.length)][0], codes[rnd(codes.length)]); const have = ACTIONS.map(([id]) => k.of(id)); assert.equal(new Set(have).size, ACTIONS.length); for (const [id, usual] of ACTIONS) assert.equal(k.game(k.of(id)), usual); }
  for (const bad of [{ cam: 'KeyV' }, { cam: 'KeyK', map: 'KeyK' }, { cam: 'ControlLeft' }, { cam: 7 }, { nothing: 'KeyK' }, null, 'x', { hop: 'KeyW', pedal: 'KeyS' }]) { const o = new OwnKeys(bad); assert.equal(new Set(ACTIONS.map(([id]) => o.of(id))).size, ACTIONS.length, JSON.stringify(bad)); }
});

test('keys that would not work are refused, each with its reason', () => {
  for (const c of ['ControlLeft', 'AltLeft', 'MetaLeft', 'ShiftRight', 'Tab', 'F5', 'F3', 'Escape', 'ArrowUp', 'Digit1', 'Enter', 'Slash', 'Quote', 'Backspace', 'Backquote', 'PageDown', 'AudioVolumeUp', 'Fn', '']) { assert.ok(whyNot(c), c); const k = new OwnKeys(); assert.ok(k.bind('hop', c).why); assert.equal(k.changed, false); }
});

test('a French, a German and a Russian keyboard: the keys stay where they are and are called what is printed on them', async () => {
  const k = new OwnKeys(); assert.equal(await k.ask({ keyboard: { getLayoutMap: async () => new Map(Object.entries(AZERTY)) } }), true);
  assert.deepEqual(['W', 'A', 'S', 'D', 'Z', 'Q', 'M', 'Space', 'Left Shift'].map((l) => k.label(l)), ['Z', 'Q', 'S', 'D', 'W', 'A', ',', 'Space', 'Left Shift']); assert.equal(k.game('KeyW'), 'KeyW');
  const d = new OwnKeys(); assert.equal(d.learn('KeyZ', 'y'), true); assert.equal(d.learn('KeyZ', 'y'), false); assert.equal(d.label('Z'), 'Y'); assert.equal(d.learn('Semicolon', 'ö'), true); d.bind('ball', 'Semicolon'); assert.equal(d.label('Q'), 'Ö');
  const r = new OwnKeys(); assert.equal(r.learn('KeyW', 'ц'), false); assert.equal(r.learn('KeyA', 'Dead'), false); assert.equal(r.learn('Space', ' '), false); assert.equal(r.label('W'), 'W');
  assert.equal(await r.ask({}), false); assert.equal(await r.ask({ keyboard: { getLayoutMap: async () => { throw new Error('not in a frame'); } } }), false);
});

test('whatever tells you to press a key tells you yours: tips, the list, titles, the trick book', () => {
  const plain = [...TIPS.map((_, i) => tip(i, false)), say('runOff', false), say('garage', false), helpHTML(false), titled('Camera (C)', false), ...BOOK.map((b) => keyedHTML(b.key))]; for (const t of plain) assert.doesNotMatch(t, /[{}]/);
  assert.equal(say('runOff', false), 'Run off. Press R to start it again.'); assert.match(say('garage', false), /^WASD walk/); assert.equal(titled('Close (Esc)', false), 'Close (Esc)');
  // every usual key named anywhere is one of the list, so that none goes on being called by its old name
  for (const t of [...TIPS.map((x) => x[0]), ...KEY_ROWS.flat()]) { for (const m of t.matchAll(/\{([^}]+)\}/g)) assert.ok(ACTIONS.some((a) => a[1] === (m[1] === 'Space' ? 'Space' : m[1] === 'Left Shift' ? 'ShiftLeft' : 'Key' + m[1])), m[1]); assert.doesNotMatch(t.replace(/\{[^}]+\}/g, ''), /\b(Space|Shift|hold [A-Z]|[B-HJ-Z])\b/, t); }
  try {
    mine.set({ trick: 'KeyK', restart: 'BracketRight', cam: 'IntlBackslash', pedal: 'KeyI' });
    assert.equal(say('runOff', false), 'Run off. Press ] to start it again.'); assert.match(tip(4, false), /^Whip with K in the air/); assert.equal(titled('Camera (C)', false), 'Camera (<)'); assert.equal(titled('Camera (C)', true), 'Camera');
    const h = helpHTML(false); assert.match(h, /<kbd>I \/ ↑<\/kbd>/); assert.match(h, /<kbd>\]<\/kbd> restart run/); assert.match(h, /<kbd>&lt;<\/kbd><span>Camera · <kbd>Esc<\/kbd> map/); assert.match(h, /balanced with <kbd>S<\/kbd> and <kbd>I<\/kbd>/);
    assert.equal(keyedHTML('Tap <kbd>J</kbd>.'), 'Tap <kbd data-key="J">K</kbd>.'); assert.equal(helpHTML(true).includes('<kbd>K'), false);
  } finally { mine.set({}); }
});

test('steering calm, normal, quick: how soon the bars are round, never how far; normal is what it was', () => {
  assert.deepEqual(HANDS.mid, [1, 1]); assert.equal(TUNING.hand, 1); for (const v of [-1, -0.4, 0, 0.3, 1]) assert.equal(handed(v, 'mid'), v); assert.equal(handed(0.3, 'nonsense'), 0.3);
  for (const k of Object.keys(HANDS)) { assert.equal(handed(1, k), 1); assert.equal(handed(-1, k), -1); assert.equal(handed(0, k), 0); }
  assert.ok(handed(-0.3, 'calm') > -0.2 && handed(-0.3, 'quick') < -0.4);
  const w = new TestTerrain((x, z) => z * 0.2); w.surface = () => ({ grip: 1, roll: 0.012, onTrail: false, dir: null, dist: 99 });
  const turned = (k, T) => { TUNING.hand = HANDS[k][0]; try { const b = newBike(0, 0, 0, 0); placeBike(w, b, 0, 0, 0); for (let t = 0; t < T; t += 1 / 120) step(w, b, { pedal: 0, brake: 0, steer: 1, lean: 0, hop: false, trick: false }, 1 / 120); return Math.abs(b.steer); } finally { TUNING.hand = 1; } };
  const [c, m, q] = ['calm', 'mid', 'quick'].map((k) => turned(k, 0.15)); assert.ok(c < m * 0.8 && q > m * 1.15, `${c} ${m} ${q}`); for (const k of Object.keys(HANDS)) assert.ok(turned(k, 1.5) > 0.95, `${k} gets all the way round`);
});
