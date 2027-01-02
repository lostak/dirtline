import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { route, isTextField, submitFor, allowMenu, takenBy } from '../src/keys.js';
import { helpRows } from '../src/controls.js';

const input = (type = 'text', extra = {}) => ({ tagName: 'INPUT', type, ...extra });
const body = { tagName: 'BODY' };
const ev = (code, o = {}) => ({ code, key: o.key || (code.startsWith('Key') ? code.slice(3).toLowerCase() : code), target: o.target || body, ctrlKey: !!o.ctrl, metaKey: !!o.meta, altKey: !!o.alt, shiftKey: !!o.shift });

test('typing in the area search, trail filter, crew code or rider name never reaches the game', () => {
  for (const code of ['KeyW', 'KeyR', 'KeyM', 'KeyC', 'KeyE', 'Space', 'ArrowLeft', 'KeyT', 'KeyB', 'KeyP']) {
    assert.equal(route(ev(code, { target: input() })).act, 'text', code);
    assert.equal(route(ev(code, { target: { tagName: 'TEXTAREA' } })).act, 'text', code);
  }
});

test('game keys still work when nothing is focused', () => {
  for (const code of ['KeyW', 'Space', 'KeyR', 'KeyC', 'KeyM', 'KeyJ']) assert.equal(route(ev(code)).act, 'game', code);
});

test('no key of the game is one the browser or Windows keeps: every key it listens to, read out of its source', () => {
  const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), heard = new Map();
  for (const f of readdirSync(new URL('../src/', import.meta.url)).filter((n) => n.endsWith('.js') && n !== 'keys.js')) for (const m of src(f).matchAll(/'((?:Key[A-Z]|Digit\d|Arrow[A-Z][a-z]+|(?:Shift|Control|Alt|Meta|OS)(?:Left|Right)|F\d{1,2}|Space|Escape|Enter|Tab|CapsLock|Backquote|Backspace|Insert|Delete|Home|End|PageUp|PageDown|Slash|Quote))'/g)) heard.set(m[1], [...(heard.get(m[1]) || []), f]);
  assert.ok(heard.size >= 25, `${heard.size} keys`); for (const k of ['KeyW', 'KeyF', 'ShiftLeft', 'Space', 'F3']) assert.ok(heard.has(k), k);
  // (the garage names Tab only to leave it to the browser)
  for (const [k, files] of heard) if (!(k === 'Tab' && files.every((f) => f === 'garage.js'))) assert.equal(takenBy(k), null, `${k} in ${files}`);
  // the ones with a meaning in the browser that a page may take over are taken over
  const main = src('main.js'); assert.match(main, /'F3'\) \{ e\.preventDefault\(\)/); assert.equal(route(ev('F5', { key: 'F5' })).prevent, true); assert.match(main, /\['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'\]\.includes\(e\.code\)\) e\.preventDefault\(\)/);
  for (const k of ['ControlLeft', 'ControlRight', 'AltLeft', 'MetaLeft', 'ShiftRight', 'F1', 'F11', 'F12', 'Tab']) assert.ok(takenBy(k), k);
  // and the help tells of no other
  for (const touch of [false, true]) assert.doesNotMatch(helpRows(touch).flat().join(' '), /Ctrl|Alt\b|right Shift|F1\b|F1[0-2]|Tab\b/i);
});

test('Ctrl does nothing by itself; keys held with it still steer, and no one-shot action fires', () => {
  for (const k of ['ControlLeft', 'ControlRight']) assert.deepEqual(route(ev(k, { ctrl: true })), { act: 'held', prevent: false });
  for (const code of ['KeyW', 'KeyA', 'KeyD']) assert.equal(route(ev(code, { ctrl: true })).act, 'held', code);
  assert.equal(route(ev('ShiftLeft', { shift: true })).act, 'game'); assert.equal(route(ev('KeyW', { shift: true })).act, 'game');
  // Ctrl+C must not cycle the camera, Ctrl+X/V/A/Z/Y fire nothing in the game
  for (const code of ['KeyC', 'KeyX', 'KeyV', 'KeyA', 'KeyZ', 'KeyY']) assert.notEqual(route(ev(code, { ctrl: true })).act, 'game', code);
});

test('Ctrl/Cmd text keys inside a field go to the browser untouched', () => {
  for (const code of ['KeyC', 'KeyX', 'KeyV', 'KeyA', 'KeyZ', 'KeyY']) {
    assert.deepEqual(route(ev(code, { ctrl: true, target: input() })), { act: 'text', prevent: false }, code);
    assert.deepEqual(route(ev(code, { meta: true, target: input() })), { act: 'text', prevent: false }, code);
  }
});

test('F5 and Ctrl+R refresh in place (reload prevented); Ctrl+Shift+R stays a hard reload', () => {
  for (const e of [ev('F5', { key: 'F5' }), ev('KeyR', { ctrl: true }), ev('KeyR', { meta: true }), ev('F5', { key: 'F5', target: input() })]) {
    assert.deepEqual(route(e), { act: 'refresh', prevent: true });
  }
  assert.notEqual(route(ev('KeyR', { ctrl: true, shift: true })).act, 'refresh');
});

test('Ctrl+F goes to the search, Esc closes from a field, Enter submits single-line fields', () => {
  assert.deepEqual(route(ev('KeyF', { ctrl: true })), { act: 'search', prevent: true });
  assert.deepEqual(route(ev('Escape', { key: 'Escape' })), { act: 'close', prevent: false, field: false });
  assert.equal(route(ev('Escape', { key: 'Escape', target: input() })).field, true);
  assert.equal(route(ev('Enter', { key: 'Enter', target: input() })).act, 'submit');
  assert.equal(route(ev('Enter', { key: 'Enter', target: input('checkbox') })).act, 'text');
  assert.equal(isTextField(input('range')), false);
});

test('submitFor: form submits; else only the button right after the field (Crew code -> Join crew)', () => {
  let n = 0, joined = 0, sorted = 0;
  assert.equal(submitFor({ form: { requestSubmit: () => n++ } }), true);
  assert.equal(n, 1);
  assert.equal(submitFor({ nextElementSibling: { tagName: 'BUTTON', click: () => joined++ } }), true);
  assert.equal(joined, 1);
  // trail filter: next to it is the sort switch (a DIV), so Enter must not press "Near"
  assert.equal(submitFor({ nextElementSibling: { tagName: 'DIV', click: () => sorted++ } }), false);
  assert.equal(submitFor({ nextElementSibling: { tagName: 'BUTTON', disabled: true, click: () => joined++ } }), false);
  assert.deepEqual([joined, sorted], [1, 0]);
});

test('right-click: browser menu on fields and selected text; blocked on the 3D view while riding', () => {
  const canvas = { tagName: 'CANVAS' };
  assert.equal(allowMenu(canvas, '', true), false);
  assert.equal(allowMenu(input(), '', true), true);
  assert.equal(allowMenu({ tagName: 'P' }, 'Whistler A-Line', true), true);
  assert.equal(allowMenu({ tagName: 'P' }, '   ', true), false);
  assert.equal(allowMenu(canvas, '', false), true);
});
