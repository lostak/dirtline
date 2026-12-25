import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeCtx, fakePage, installGlobals } from './fakeaudio.js';
installGlobals();
const { Sound, LEASE, hubRate, brakeGain, squealGain, crunchGain, windGain, slapRate, POE, WHEEL_R, BUZZ_HZ, FRIENDS, friendGain, friendTyre, friendHub, trickSounds } = await import('../src/sound.js');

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

// ---- riding sounds: accuracy of the numbers behind them ----
const clicks = (c) => c.calls.filter((x) => x === 'osc').length;
const coast = (s, c, secs, b) => { for (let i = 0; i < Math.round(secs * 120); i++) { c.currentTime += 1 / 120; s.update(1 / 120, b, false); } };

test('freewheel rate = wheel turns per second × 54 engagement points', () => {
  assert.equal(POE, 54); assert.equal(WHEEL_R, 0.37);
  assert.equal(hubRate(0), 0);
  // 2π·0.37 = 2.3248 m per turn: 1 m/s = 0.43015 turns/s = 23.228 clicks/s
  assert.ok(Math.abs(hubRate(1) - 23.2276) < 1e-3, String(hubRate(1)));
  assert.ok(Math.abs(hubRate(10) - 232.276) < 1e-2);
  assert.equal(hubRate(-3), 0);
  // the ticks blur into a buzz at 30 Hz: just under 1.3 m/s (≈ 4.6 km/h)
  assert.ok(Math.abs(BUZZ_HZ / hubRate(1) - 1.2916) < 1e-3);
});

test('coasting slowly: one click per engagement point; pedalling silences the hub', () => {
  const { s, c } = riding();
  const n0 = clicks(c);
  coast(s, c, 2, bike(1));                 // 23.23 clicks/s for 2 s
  const n = clicks(c) - n0;
  assert.ok(Math.abs(n - 46) <= 1, `clicks ${n}`);
  assert.equal(s.hub.g.gain.at(c.currentTime), 0, 'no buzz below 30 Hz');
  const n1 = clicks(c);
  for (let i = 0; i < 240; i++) { c.currentTime += 1 / 120; s.update(1 / 120, bike(1), true); }
  assert.equal(clicks(c) - n1, 0, 'no clicks while pedalling');
});

test('coasting fast: a continuous buzz at the hub rate, no per-click nodes', () => {
  const { s, c } = riding();
  const n0 = clicks(c);
  coast(s, c, 1, bike(12));
  assert.equal(clicks(c) - n0, 0, 'no one-shot clicks once it buzzes');
  assert.ok(Math.abs(s.hub.o.frequency.at(c.currentTime) - hubRate(12)) < 0.5, 'buzz pitch = hub rate');
  assert.ok(s.hub.g.gain.at(c.currentTime) > 0.03);
  for (let i = 0; i < 120; i++) { c.currentTime += 1 / 120; s.update(1 / 120, bike(12), true); }
  assert.ok(s.hub.g.gain.at(c.currentTime) < 0.001, 'pedalling silences the buzz');
});

test('brake hiss grows with brake × speed and stops in the air', () => {
  assert.equal(brakeGain(0, 15), 0);
  assert.ok(Math.abs(brakeGain(1, 5) - 0.15) < 1e-12);
  assert.ok(Math.abs(brakeGain(0.5, 5) - 0.075) < 1e-12, 'half the lever, half the hiss');
  assert.ok(Math.abs(brakeGain(0.5, 10) - 0.15) < 1e-12, 'twice the speed, twice the hiss');
  assert.equal(brakeGain(1, 40), 0.42, 'capped');
  const { s, c } = riding();
  for (let i = 0; i < 120; i++) { c.currentTime += 1 / 120; s.update(1 / 120, bike(8, { brakeOn: 0.5 }), false); }
  assert.ok(Math.abs(s.brake.g.gain.at(c.currentTime) - 0.12) < 0.005, String(s.brake.g.gain.at(c.currentTime)));
  // the lever from the game counts when the bike doesn't report it
  for (let i = 0; i < 120; i++) { c.currentTime += 1 / 120; s.update(1 / 120, bike(8), false, 1); }
  assert.ok(Math.abs(s.brake.g.gain.at(c.currentTime) - 0.24) < 0.005);
  for (let i = 0; i < 120; i++) { c.currentTime += 1 / 120; s.update(1 / 120, bike(8, { brakeOn: 1, grounded: false }), false); }
  assert.ok(s.brake.g.gain.at(c.currentTime) < 0.001, 'no rotor hiss in the air');
});

test('squeal only hard on the lever at low speed', () => {
  assert.equal(squealGain(0.5, 5), 0);
  assert.equal(squealGain(1, 12), 0);
  assert.equal(squealGain(1, 1), 0);
  assert.ok(Math.abs(squealGain(1, 5) - 0.063) < 1e-12);
});

test('rough off-trail ground crunches, a smooth trail does not', () => {
  assert.equal(crunchGain(0, 10, true), 0);
  assert.ok(Math.abs(crunchGain(0, 9, false) - 0.1125) < 1e-12);
  assert.ok(Math.abs(crunchGain(1, 9, false) - 0.4) < 1e-12, 'capped');
  assert.ok(Math.abs(crunchGain(0.5, 4.5, true) - 0.09) < 1e-12);
  assert.ok(Math.abs(slapRate(1, 6, 0) - 5) < 1e-12);
  assert.ok(Math.abs(slapRate(0, 6, 1) - 3) < 1e-12);
  const { s, c } = riding();
  frames(s, c, 1, bike(10, { onTrail: false, rough: 0.6 }));
  assert.ok(Math.abs(s.crunch.g.gain.at(c.currentTime) - crunchGain(0.6, 10, false)) < 0.005);
});

test('wind is louder and airier in the air', () => {
  assert.ok(Math.abs(windGain(10, false) - 0.09) < 1e-12);
  assert.ok(Math.abs(windGain(10, true) - 0.13) < 1e-12);
  assert.equal(windGain(100, false), 0.5); assert.equal(windGain(100, true), 0.6);
  const { s, c } = riding();
  frames(s, c, 1, bike(14, { grounded: false }));
  assert.ok(s.wind.fl.frequency.at(c.currentTime) > 1200);
  assert.ok(s.tyre.g.gain.at(c.currentTime) < 0.001, 'no tyre roar in the air');
});

test('every loop, the new ones too, fades within the lease after frames stop', () => {
  const { s, c } = riding();
  const b = bike(14, { onTrail: false, rough: 1, skid: 1, brakeOn: 0.9, suspVF: 2 });
  for (let i = 0; i < 120; i++) { c.currentTime += 1 / 120; s.update(1 / 120, b, false); }
  for (let i = 0; i < 60; i++) { c.currentTime += 1 / 120; s.update(1 / 120, bike(1.2 * 5, { brakeOn: 1 }), false); }
  for (const k of ['wind', 'tyre', 'crunch', 'skid', 'brake', 'squeal', 'hub']) {
    assert.ok(s[k], k + ' exists');
    assert.ok(s[k].g.gain.at(c.currentTime + LEASE + 1) < 0.01, k + ' silent a second after the last frame');
    assert.ok(s[k].g.gain.at(c.currentTime + 3600) < 1e-6, k + ' silent an hour later');
  }
});

test('one-shots are rate limited (12 per quarter second) and land/bottom/crash layers play', () => {
  const { s, c } = riding();
  const n0 = c.calls.length;
  for (let i = 0; i < 100; i++) s.thunk(1);
  assert.equal(c.calls.length - n0, 12);
  c.currentTime += 0.3; s.update(0.3, bike(0), true);
  const n1 = c.calls.length;
  s.event({ type: 'land', impact: 6 }); s.event({ type: 'bottom', speed: 3 }); s.event({ type: 'crash' });
  assert.ok(c.calls.length - n1 >= 4, 'slap, clunk (knock + clack), crash layers');
});

test('rough ground + suspension working: thunks and chain slaps, none on a smooth trail', () => {
  const { s, c } = riding();
  const n0 = c.calls.length;
  frames(s, c, 1, bike(8));
  const smooth = c.calls.length - n0;
  const n1 = c.calls.length;
  frames(s, c, 1, bike(8, { rough: 1, suspVF: 1.5 }));
  const rough = c.calls.length - n1;
  assert.equal(smooth, 0);
  assert.ok(rough >= 8, `rough one-shots ${rough}`);
});

test('bird calls: louder near, duller far, panned, and they end by themselves', async () => {
  const { CALL, callGain, callCut } = await import('../src/sound.js');
  assert.equal(callGain('hawk', 10), CALL.hawk.vol, 'full volume inside REF');
  assert.ok(Math.abs(callGain('hawk', 100) - CALL.hawk.vol / 4) < 1e-12, 'inverse distance');
  assert.equal(callGain('nope', 10), 0);
  assert.ok(callCut(20) > 12000 && callCut(400) < 6000 && callCut(5000) === 1800, 'the air takes the highs');
  const { s, c } = riding();
  const o0 = c.oscs.length, s0 = c.sources.length;
  const len = s.call('hawk', 80, 2);
  assert.ok(Math.abs(len - CALL.hawk.len) < 1e-9);
  assert.equal(c.panners.at(-1).pan.value, 1, 'pan clamped');
  const hawk = c.oscs[o0], t0 = c.currentTime;
  assert.equal(hawk.type, 'sawtooth');
  assert.equal(hawk.frequency.at(t0), 3300); assert.equal(hawk.frequency.at(t0 + len), 2000, 'the scream falls 3.3 -> 2 kHz');
  for (const n of [...c.oscs.slice(o0), ...c.sources.slice(s0)]) assert.ok(n.stopped <= c.currentTime + len + 0.05, 'stops by itself');
  const o1 = c.oscs.length; s.call('finch', 30, -0.5, 4); assert.equal(c.oscs.length - o1, 4, 'four chirps');
  assert.ok(c.oscs.slice(o1).every((o, i) => o.frequency.at(c.currentTime + i * 0.11) === 5200 && Math.abs(o.frequency.at(c.currentTime + i * 0.11 + 0.05) - 3800) < 1e-9), 'finch chirps sweep 5.2 -> 3.8 kHz, 110 ms apart');
  const o2 = c.oscs.length; s.call('raven', 30, 0, 2); assert.equal(c.oscs.length - o2, 2, 'two croaks');
  s.asleep = true; const o3 = c.oscs.length;
  assert.equal(s.call('hawk', 50), false); assert.equal(c.oscs.length, o3, 'nothing while asleep');
});

const pal = (d, extra = {}) => ({ id: 'a', d, pan: 0, speed: 12, air: false, crashed: false, skid: 0, ...extra });
const hear = (s, c, secs, list) => { for (let i = 0; i < secs * 60; i++) { c.currentTime += 1 / 60; s.friends(list); } };

test('a friend\'s bike: louder the nearer, nothing from 60 m, tyres off in the air, the hub only once they coast', () => {
  let was = Infinity; for (let d = 1; d <= 70; d++) { const g = friendGain(d); assert.ok(g <= was && g >= 0); was = g; } assert.equal(friendGain(4), 1); assert.equal(friendGain(FRIENDS.FAR), 0); assert.ok(friendGain(20) < 0.3 && friendGain(20) > 0.1);
  assert.equal(friendTyre(pal(3, { air: true })), 0); assert.equal(friendTyre(pal(3, { crashed: true })), 0); assert.equal(friendTyre(pal(3, { speed: 0 })), 0); assert.ok(friendTyre(pal(3, { skid: 1, speed: 4 })) > friendTyre(pal(3, { speed: 4 })));
  assert.equal(friendHub(pal(3, { speed: 3 })), 0); assert.ok(friendHub(pal(3)) > 0); assert.ok(friendTyre(pal(1)) < 0.55, 'never over your own tyres at full roar');
});

test('friends are heard on their own side, two at most, each keeping their voice, and riding alone builds none', () => {
  const { s, c } = riding(); hear(s, c, 1, []); assert.equal(s.mates.length, 0); hear(s, c, 1, [pal(500)]); assert.equal(s.mates.length, 0);
  hear(s, c, 1, [pal(5, { pan: -1 }), pal(9, { id: 'b', pan: 1 }), pal(12, { id: 'c' })]); assert.equal(s.mates.length, 2);
  const a = s.mates.find((m) => m.id === 'a'), b = s.mates.find((m) => m.id === 'b'); assert.ok(a.pan.pan.at(c.currentTime) < -0.8 && b.pan.pan.at(c.currentTime) > 0.8);
  assert.ok(a.tyre.gain.at(c.currentTime) > b.tyre.gain.at(c.currentTime)); assert.ok(Math.abs(a.buzz.frequency.at(c.currentTime) - hubRate(12)) < 2);
  hear(s, c, 1, [pal(4, { id: 'b', pan: 1 }), pal(6, { pan: -1 })]); assert.equal(s.mates.find((m) => m.id === 'b'), b, 'passing each other swaps nobody\'s sound'); assert.equal(s.mates.length, 2);
});

test('a friend\'s bike goes quiet when they ride off, when frames stop, and when the page sleeps', () => {
  const { s, c } = riding(); hear(s, c, 1, [pal(5)]); const m = s.mates[0]; assert.ok(m.tyre.gain.at(c.currentTime) > 0.3);
  assert.ok(m.tyre.gain.at(c.currentTime + LEASE + 1) < 0.01, 'the lease'); hear(s, c, 1.5, []); assert.ok(m.tyre.gain.at(c.currentTime) < 0.01); assert.equal(m.id, null);
  hear(s, c, 1, [pal(5, { id: 'z' })]); assert.equal(s.mates.length, 1, 'the voice is used again'); s.sleep(); assert.ok(m.hub.gain.at(c.currentTime + 1) < 0.001 && m.tyre.gain.at(c.currentTime + 1) < 0.01);
  const n = c.calls.length; s.friends([pal(5)]); s.ping(); assert.equal(c.calls.length, n); s.shut(); assert.equal(s.mates.length, 0);
});

test('cowbells and bleats (src/wildlife.js): each cow its own bell, short, and they end by themselves', async () => {
  const { CALL, callGain } = await import('../src/sound.js'); const { s, c } = riding(), notes = new Set();
  for (let n = 0; n < 5; n++) { const o = c.oscs.length, len = s.call('bell', 30, 0.2, n), L = c.oscs.slice(o); assert.ok(Math.abs(len - CALL.bell.len) < 1e-9); assert.equal(L.length, 3); notes.add(L[0].frequency.at(c.currentTime)); assert.ok(L.every((q) => q.stopped <= c.currentTime + len + 0.05)); assert.ok(Math.abs(L[1].frequency.at(c.currentTime) / L[0].frequency.at(c.currentTime) - 2) > 0.3, 'beaten iron, no octaves'); }
  assert.equal(notes.size, 5);
  const o = c.oscs.length, len = s.call('bleat', 20, 0, 1); assert.ok(Math.abs(len - CALL.bleat.len) < 1e-9 && c.oscs.length - o === 6, 'it shakes'); assert.ok(callGain('bell', 130) < CALL.bell.vol * 0.2);
  const b = c.oscs.length, bl = s.call('bark', 12, 0, 3); assert.equal(c.oscs.length - b, 3, 'three barks'); assert.ok(bl > CALL.bark.len * 3 && bl < 1.5); const b2 = c.oscs.length; s.call('bark', 12, 0, 1); assert.equal(c.oscs.length - b2, 2, 'or two'); assert.ok(callGain('bark', 60) < CALL.bark.vol * 0.5);
});

test('a trick sounds when it starts and when it is caught, once each; nothing is caught in a crash', () => {
  const y = (o) => ({ spin: null, sup: 0, noh: 0, ...o }), bars = { kind: 'bars', t: 0 }, tail = { kind: 'tail', t: 0 }; let now = null; const step = (v) => { const r = trickSounds(now, v); now = r.now; return r.play; };
  assert.deepEqual(step(y()), []); assert.deepEqual(step(y({ spin: bars })), ['bars']); assert.deepEqual(step(y({ spin: bars })), []); assert.deepEqual(step(y({ spin: tail })), ['caught bars', 'tail']); assert.deepEqual(step(y()), ['caught tail']); assert.deepEqual(step(y()), []);
  assert.deepEqual(step(y({ sup: 0.2 })), []); assert.deepEqual(step(y({ sup: 0.9 })), ['out']); assert.deepEqual(step(y({ sup: 0.5 })), []); assert.deepEqual(step(y({ sup: 0.1 })), ['back']);
  step(y({ spin: bars })); assert.deepEqual(step(null), []); assert.deepEqual(step(y()), []);
  // and it is really played
  const { s, c } = riding(); const air = bike(12, { grounded: false, sty: y() }); frames(s, c, 0.2, air); const n = c.sources.length; air.sty = y({ spin: bars }); frames(s, c, 0.3, air); assert.equal(c.sources.length, n + 2); air.sty = y(); frames(s, c, 0.1, air); assert.equal(c.sources.length, n + 3);
  for (const x of c.sources.slice(n)) assert.ok(x.stopped > x.started && x.stopped - x.started < 0.6);
});
