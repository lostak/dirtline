import { test } from 'node:test';
import assert from 'node:assert/strict';
import { route, isTextField, submitFor, allowMenu } from '../src/keys.js';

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

test('Ctrl is still the tuck key: the Ctrl key itself is a game key, held keys still steer, no one-shot actions', () => {
  assert.equal(route(ev('ControlLeft', { ctrl: true })).act, 'game');
  assert.equal(route(ev('ControlRight', { ctrl: true })).act, 'game');
  for (const code of ['KeyW', 'KeyA', 'KeyD']) assert.equal(route(ev(code, { ctrl: true })).act, 'held', `tuck + ${code}`);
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
