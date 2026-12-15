import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeCtx, fakePage, installGlobals } from './fakeaudio.js';
installGlobals();
const { Sound, LEASE } = await import('../src/sound.js');

const bike = (speed = 12, extra = {}) => ({ speed, grounded: true, crashed: false, onTrail: true, skid: 0, ...extra });
function riding() {
  globalThis.document.hidden = false;
  const s = new Sound(); s.wake(true);
  return { s, c: FakeCtx.last };
}
const frames = (s, c, secs, b = bike()) => { for (let i = 0; i < secs * 60; i++) { c.currentTime += 1 / 60; s.update(1 / 60, b, true); } };

test('tyre and wind noise fade by themselves when frames stop (hidden tab, hung page, closing browser)', () => {
  const { s, c } = riding();
  frames(s, c, 1, bike(16));
  assert.ok(s.tyre.g.gain.at(c.currentTime) > 0.3, 'tyre audible while riding');
  assert.ok(s.wind.g.gain.at(c.currentTime) > 0.1, 'wind audible while riding');
  for (const k of ['wind', 'tyre', 'skid']) {
    assert.ok(s[k].g.gain.at(c.currentTime + LEASE + 1) < 0.01, k + ' silent a second later');
    assert.ok(s[k].g.gain.at(c.currentTime + 3600) < 1e-6, k + ' silent an hour later');
  }
});

test('loops hold steady while frames keep coming', () => {
  const { s, c } = riding();
  frames(s, c, 5, bike(16, { skid: 1 }));
  assert.ok(s.tyre.g.gain.at(c.currentTime) > 0.3);
  assert.ok(s.skid.g.gain.at(c.currentTime) > 0.2);
});

test('hidden page suspends audio, coming back resumes it', () => {
  const { s, c } = riding(); const { win, doc, fire } = fakePage(); s.bindPage(win, doc);
  frames(s, c, 0.5);
  doc.hidden = true; fire(doc, 'visibilitychange');
  assert.equal(c.state, 'suspended'); assert.ok(s.asleep);
  const n = c.calls.length; s.thud(3); s.chime(); s.update(1 / 60, bike(), false); assert.equal(c.calls.length, n, 'nothing scheduled while asleep');
  doc.hidden = false; fire(doc, 'visibilitychange');
  assert.equal(c.state, 'running');
});

test('closing the tab or browser closes the AudioContext', () => {
  const { s, c } = riding(); const { win, doc, fire } = fakePage(); s.bindPage(win, doc);
  fire(win, 'pagehide', { persisted: false });
  assert.equal(c.state, 'closed'); assert.equal(s.ctx, null);
  s.update(1 / 60, bike(), true); s.thud(); s.chime();   // late calls are harmless
});

test('back/forward cache suspends instead of closing, and resumes on return', () => {
  const { s, c } = riding(); const { win, doc, fire } = fakePage(); s.bindPage(win, doc);
  fire(win, 'pagehide', { persisted: true }); assert.equal(c.state, 'suspended');
  fire(win, 'pageshow', { persisted: true }); assert.equal(c.state, 'running');
});

test('losing focus or being frozen suspends; focus resumes', () => {
  const { s, c } = riding(); const { win, doc, fire } = fakePage(); s.bindPage(win, doc);
  fire(win, 'blur'); assert.equal(c.state, 'suspended');
  fire(win, 'focus'); assert.equal(c.state, 'running');
  fire(doc, 'freeze'); assert.equal(c.state, 'suspended');
});

test('a key press while the page is hidden does not wake audio', () => {
  const { s, c } = riding(); const { win, doc, fire } = fakePage(); s.bindPage(win, doc);
  doc.hidden = true; globalThis.document.hidden = true; fire(doc, 'visibilitychange');
  s.wake(true); assert.equal(c.state, 'suspended');
  globalThis.document.hidden = false;
});

test('turning sound off suspends the context and silences the loops', () => {
  const { s, c } = riding(); frames(s, c, 0.5, bike(16));
  s.wake(false); assert.equal(c.state, 'suspended');
  assert.ok(s.tyre.g.gain.at(c.currentTime + 1) < 0.01);
  s.wake(true); assert.equal(c.state, 'running');
});
