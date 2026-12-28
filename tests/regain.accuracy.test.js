import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { REGAIN, BUILDING, hasGL, words, regain, lossesOf, standOf, lowerOf, shyGPU, keepPrograms } from '../src/regain.js';
import { stepDown } from '../src/gpu.js';
import { offPhone } from './devicewords.mjs';

// a clock of its own, and everything the wait does
function wait(o = {}) {
  let now = 0, id = 0; const due = new Map(), did = [], at = { gl: false, hidden: false };
  const w = regain({ show: (x) => did.push([now, x ? x.title : null, x ? x.button : null]), reload: () => did.push([now, 'RELOAD']), ask: () => at.gl, hidden: () => at.hidden, later: (f, ms) => { due.set(++id, [now + ms, f]); return id; }, stop: (k) => due.delete(k), ...o });
  const run = (to) => { for (;;) { const next = [...due].sort((a, b) => a[1][0] - b[1][0])[0]; if (!next || next[1][0] > to) break; due.delete(next[0]); now = next[1][0]; next[1][1](); } now = to; };
  return { w, did, at, run, due };
}

test('Regain: the browser gives the graphics back at once: no note, nothing opens anew', () => {
  const t = wait(); t.run(1200); t.w.back(); t.at.gl = true; t.run(400000); assert.deepEqual(t.did, [[1200, null, null]]); assert.equal(t.due.size, 0);
});

test('Regain: it refuses them: the note after 3 s, then the page opens anew within 4 s of when they can be had', () => {
  const t = wait(); t.run(2999); assert.equal(t.did.length, 0); t.run(3000); assert.deepEqual(t.did, [[3000, 'Getting the picture back', null]]);
  t.run(111500); assert.equal(t.did.length, 1, 'the note is drawn once'); t.at.gl = true; t.run(200000);
  assert.equal(t.did.length, 2); assert.equal(t.did[1][1], 'RELOAD'); assert.ok(t.did[1][0] - 111500 <= REGAIN.EVERY, `after ${t.did[1][0] - 111500} ms`); assert.ok(t.w.over); assert.equal(t.due.size, 0, 'it asks no more');
});

test('Regain: past the two minutes a browser refuses them there is a button, and it still asks', () => {
  const t = wait(); t.run(REGAIN.BLOCK); assert.equal(t.did.length, 1); t.run(REGAIN.BLOCK + 8000); assert.equal(t.did[1][1], 'Still no picture'); assert.equal(t.did[1][2], 'Try again'); t.at.gl = true; t.run(REGAIN.BLOCK + 13000); assert.equal(t.did.at(-1)[1], 'RELOAD');
});

test('Regain: nobody looks: it waits; the graphics keep stopping: only the player opens it anew', () => {
  const t = wait(); t.at.hidden = true; t.at.gl = true; t.run(60000); assert.equal(t.did.length, 0); t.at.hidden = false; t.run(60000 + REGAIN.EVERY); assert.equal(t.did.at(-1)[1], 'RELOAD');
  const a = wait({ again: true }); a.at.gl = true; a.run(300000); assert.deepEqual(a.did, [[3000, 'The graphics keep stopping', 'Try again']]); a.w.back(); assert.equal(a.did.at(-1)[1], null, 'unless the browser gives them back');
  const s = wait({ start: true }); assert.deepEqual(s.did, [[0, 'Waiting for the graphics', null]]);
});

test('Regain: three losses in three minutes are in a row, older ones and nonsense are not', () => {
  const m = 1e12; let l = lossesOf(null, m); assert.equal(l.again, false); l = lossesOf(l.list, m + 60000); assert.equal(l.again, false); l = lossesOf(l.list, m + 119000); assert.equal(l.again, true); assert.equal(l.list.length, 3);
  assert.equal(lossesOf(l.list, m + REGAIN.ROW + 60000).list.length, 2); assert.deepEqual(lossesOf([m + 5, 'x', null, m - 9e9], m).list, [m]); assert.deepEqual(lossesOf('junk', m).list, [m]);
});

test('Regain: you stand where you were, on the very same link and for ten minutes only', () => {
  const now = 1e12, kept = { t: now - 60000, search: '?at=1,2&s=x', at: { x: 3.5, z: -4, yaw: 1 }, lower: 'medium' };
  assert.deepEqual(standOf(kept, '?at=1,2&s=x', now), { at: { x: 3.5, z: -4, yaw: 1 }, lower: 'medium' }); assert.equal(standOf(kept, '?at=1,2&s=y', now), null); assert.equal(standOf({ ...kept, t: now - REGAIN.KEPT }, kept.search, now), null);
  assert.equal(standOf({ ...kept, at: { x: NaN, z: 0, yaw: 0 } }, kept.search, now), null); assert.equal(standOf(null, '', now), null);
});

test('Regain: a phone goes on one step lower, a computer and a mix of your own stay as they are', () => {
  assert.deepEqual(lowerOf({ quality: 'high' }, 'high', true, stepDown), { quality: 'medium' }); assert.deepEqual(lowerOf({ quality: 'auto' }, 'medium', true, stepDown), { autoCap: 'low' });
  assert.equal(lowerOf({ quality: 'low' }, 'low', true, stepDown), null); assert.equal(lowerOf({ quality: 'high' }, 'high', false, stepDown), null); assert.equal(lowerOf({ quality: 'custom' }, 'high', true, stepDown), null);
});

test('Regain: the words fit a phone, name the right device, and never blame the connection', () => {
  const all = (phone) => [words({ phone }), words({ phone, again: true }), words({ phone, start: true }), words({ phone, waited: 140000 }), BUILDING];
  for (const w of all(true)) { assert.equal(offPhone(`${w.title}. ${w.text} ${w.button || ''}`), null); assert.doesNotMatch(w.text, /computer/); } assert.match(words({ phone: true }).text, /Your phone's.*not your connection/); assert.match(words().text, /Your computer's/);
});

test('Regain: hasGL asks the browser, and gives the trial back', () => {
  let gave = 0; const doc = (gl) => ({ createElement: () => ({ getContext: () => gl }) }); assert.equal(hasGL(doc(null)), false); assert.equal(hasGL(doc({ isContextLost: () => true })), false); assert.equal(hasGL({ createElement() { throw new Error('no'); } }), false);
  assert.equal(hasGL(doc({ isContextLost: () => false, getExtension: () => ({ loseContext: () => gave++ }) })), true); assert.equal(gave, 1);
});

test('Regain: on a PowerVR chip a program outlives its last material, and the next one gets the same', () => {
  for (const n of ['ANGLE (Imagination Technologies, PowerVR D-Series DXT-48-1536 MC1, OpenGL ES 3.2)', 'PowerVR Rogue GE8320']) assert.ok(shyGPU(n), n); for (const n of ['Mali-G715', 'Adreno (TM) 750', 'Apple GPU', '', null]) assert.ok(!shyGPU(n), String(n));
  const list = [{ usedTimes: 1 }, { usedTimes: 3 }]; assert.equal(keepPrograms(list), 2); assert.equal(keepPrograms(list), 0, 'once each'); assert.deepEqual(list.map((p) => p.usedTimes), [2, 4]); list.push({ usedTimes: 1 }); assert.equal(keepPrograms(list), 1); assert.equal(list[2].usedTimes, 2); assert.equal(keepPrograms(null), 0);
});

test('Painted pictures: no texture is a canvas itself, which a graphics crash empties', () => {
  const dir = new URL('../src/', import.meta.url), of = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.js')); let n = 0;
  for (const f of of) { const s = readFileSync(new URL(f, dir), 'utf8'); assert.doesNotMatch(s, /new THREE\.CanvasTexture/, `${f}: use painted() of src/pen.js`); if (/\bpainted\(/.test(s) && f !== 'pen.js') n++; } assert.ok(n >= 7, `${n} files paint`);
});
