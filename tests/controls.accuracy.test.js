// Every tip, toast, title and help line the way the device works (src/controls.js): a phone never reads a key or a mouse,
// a keyboard never reads a pad, and no tip is dropped on a phone (Bradley, Dec 25 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { offPhone, literals } from './devicewords.mjs';
import { say, SAID_IDS, TIPS, tip, KEY_ROWS, TOUCH_ROWS, PAD_ROWS, helpRows, helpHTML, titled } from '../src/controls.js';
import { BOOK } from '../src/tricks.js';
import { Tutorial } from '../src/tutorial.js';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const html = read('index.html');
const ONPHONE = ['HOP', 'PUMP', 'TRICK', 'BRAKE', 'TUCK'];

test('the word check itself: keys, mouse and "this computer" are caught, button names and prose are not', () => {
  for (const [t, w] of [['Press R to start it again.', 'Press R'], ['use w to move forwards', 'use w'], ['Use W to move forwards', 'Use W'], ['Camera (C)', '(C)'], ['Hold <kbd>Space</kbd> to load', 'Hold Space'], ['scroll to zoom', 'scroll to zoom'],
    ['WASD walk', 'WASD'], ['Click a wall', 'Click'], ['Saved on this computer', 'this computer'], ['Ctrl+R refreshes', 'Ctrl+R'], ['the arrow keys', 'arrow keys'], ['Esc closes it', 'Esc closes']]) assert.equal(offPhone(t), w, t);
  for (const t of ['Hold HOP to load, let go to pop.', 'Tap Ride lift.', 'A long trail', 'Hold a manual for 2 s', 'Push the left pad up to pedal.', 'Play B-I-K-E', 'with A. Smith', 'A clicker of keys']) assert.equal(offPhone(t), null, t);
  assert.deepEqual(literals("a('x'); // 'no'\nb(`p ${q ? 'in' : \"y\"} r`); c = /'/g; d('z')").map((l) => [l.line, l.text]), [[1, 'x'], [2, 'in'], [2, 'y'], [2, 'p … r'], [2, 'z']]);
});

test('every line there is, in both ways: none missing on a phone, none naming a key there', () => {
  assert.ok(SAID_IDS.length >= 14);
  const both = [...SAID_IDS.map((id) => [id, say(id, false), say(id, true)]), ...TIPS.map((t, i) => [`tip ${i}`, tip(i, false), tip(i, true)])];
  for (const [id, key, touch] of both) {
    assert.ok(key.length > 10 && touch.length > 10, id); assert.equal(offPhone(touch), null, `${id}: "${touch}"`);
    assert.ok(!/\b(pinch|tap a|flick)\b/i.test(key), `${id} at a keyboard: "${key}"`);
    if (key === touch) assert.equal(offPhone(key), null, id);
  }
  assert.throws(() => say('nothing', true));
});

test('what a phone tip says to press is on the screen', () => {
  for (const n of ONPHONE) assert.match(html, new RegExp(`class="tbtn"[^>]*>(?:${n}|[^<]*<br><small>${n})<`), n);
  const caps = (t) => (t.match(/\b[A-Z]{3,}\b/g) || []).filter((w) => w !== 'FPS' && w !== 'CPU');
  for (const t of [...SAID_IDS.map((i) => say(i, true)), ...TIPS.map((_, i) => tip(i, true)), ...TOUCH_ROWS.flat(), ...BOOK.map((b) => b.touch)]) for (const w of caps(t)) assert.ok(ONPHONE.includes(w), `"${w}" in "${t}" is no button`);
});

test('the controls list: keys at a keyboard, pad and buttons on a phone, a controller where there is one', () => {
  assert.deepEqual(helpRows(false), [...KEY_ROWS, ...PAD_ROWS]); assert.deepEqual(helpRows(true), TOUCH_ROWS); assert.deepEqual(helpRows(true, true), [...TOUCH_ROWS, ...PAD_ROWS]);
  for (const r of TOUCH_ROWS) for (const t of r) assert.equal(offPhone(t), null, t);
  assert.match(helpHTML(false), /<kbd>Left Shift<\/kbd><span>Sprint · <kbd>F<\/kbd> tuck<\/span>/); assert.doesNotMatch(helpHTML(true), /WASD|<kbd>[A-Z]<\/kbd>/);
  for (const w of ['sprint', 'tuck', 'manual', 'high five', 'trail map', 'Mute', 'replay', 'zoom', 'lift', 'start a run again']) assert.ok(TOUCH_ROWS.flat().join(' ').includes(w), `the phone's list leaves out: ${w}`);
});

test('tricks and tutorial on a phone', () => {
  for (const b of BOOK) assert.equal(offPhone(b.touch), null, b.name);
  const t = new Tutorial(true); for (let i = 0; i < 6; i++) { t.i = i; assert.ok(t.text); assert.equal(offPhone(t.text), null, t.text); }
});

test('titles lose their key on a phone and keep it at a keyboard', () => {
  const all = [...html.matchAll(/title="([^"]*)"/g)].map((m) => m[1]); assert.ok(all.filter((t) => titled(t, true) !== t).length >= 9);
  for (const t of all) { assert.equal(offPhone(titled(t, true)), null, t); assert.equal(titled(t, false), t); }
  assert.equal(titled('Riders here (P): reconnecting…', true), 'Riders here: reconnecting…');
});

test('nothing in the page or the sources names a key outside controls.js', () => {
  const page = html.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<kbd>[^<]*<\/kbd>(?=<\/button>)/g, '').replace(/title="[^"]*"/g, '');   // (keys on buttons are hidden on a phone, titles are said by dress())
  for (const l of page.split('\n')) assert.equal(offPhone(l), null, l.slice(0, 200));
  for (const m of page.matchAll(/data-say="(\w+)"/g)) assert.ok(SAID_IDS.includes(m[1]), m[1]);
  assert.match(html, /body\.touch \.btn kbd\{display:none\}/);
  const bad = []; for (const dir of ['src/', 'src/net/']) for (const f of readdirSync(new URL('../' + dir, import.meta.url))) {
    if (!f.endsWith('.js') || ['controls.js', 'tricks.js', 'tutorial.js'].includes(f)) continue;   // (the last two hold both wordings side by side: checked above)
    for (const l of literals(read(dir + f))) if (!/^(click|mouse|F5)$/.test(l.text) && !/titled\(/.test(read(dir + f).split('\n')[l.line - 1]) && offPhone(l.text)) bad.push(`${dir}${f}:${l.line} [${offPhone(l.text)}] ${l.text.slice(0, 90)}`);
  }
  assert.deepEqual(bad, []);
});
