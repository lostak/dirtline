// Voice in private crews (src/net/voice.js): who gets called and who never does, that mute and leaving really stop the
// microphone, that a call comes back by itself, and that the crew passes voice messages on only in a private crew.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Voice, micError, canTalk, TALK, HI_MS } from '../src/net/voice.js';
import { CONNECT_MS, GATHER_MS, REDIAL_MS } from '../src/net/mesh.js';
import { Sound } from '../src/sound.js';
import { rtcNet } from './fakertc.js';

const settle = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
function party(names, { blocked = [], lose = () => false } = {}) {
  const net = rtcNet(), w = { net, clock: 0, sent: [], v: {}, private: true, here: new Set(names), mics: {}, ears: {} };
  for (const [a, b] of blocked) net.block(a, b);
  for (const id of names) {
    w.ears[id] = new Map();
    w.v[id] = new Voice({
      me: () => id, peers: () => [...w.here].filter((x) => x !== id), allowed: () => w.private, onChange() {}, onEnd: (why) => { w.ended = why; },
      send: (m, to) => { w.sent.push({ ...m, from: id, to }); for (const x of w.here) if (x !== id && (!to || to === x) && !lose(m, id, x)) w.v[x].receive({ ...m }, id); },
      RTC: net.rtcFor(id), clock: () => w.clock, timers: { set: (f) => { f(); return 0; }, clear() {} },
      getMic: async () => { const t = { enabled: true, live: true, stop() { this.live = false; } }; w.mics[id] = t; return { of: id, getTracks: () => [t], getAudioTracks: () => [t] }; },
      out: (stream) => { w.ears[id].set(stream.of, true); return { stop: () => w.ears[id].delete(stream.of) }; },
      // what a phone would hear: the other side's microphone, if it is on
      level: (pc) => { const m = w.mics[pc.peer && pc.peer.owner]; return m && m.live && m.enabled ? 0.2 : 0; },
    });
  }
  w.run = async (ms) => { for (let e = w.clock + ms; w.clock < e;) { w.clock += 250; for (const id of w.here) w.v[id].pump(); await settle(); } };
  w.hears = (a) => [...w.ears[a].keys()].sort();
  return w;
}

test('everyone with voice on hears everyone else with voice on, over one call a pair; a rider with it off is never called', async () => {
  const w = party(['a', 'b', 'c', 'd']);
  for (const id of ['a', 'b', 'c']) assert.equal(await w.v[id].start(), true);
  await w.run(1500);
  assert.deepEqual(['a', 'b', 'c', 'd'].map(w.hears), [['b', 'c'], ['a', 'c'], ['a', 'b'], []]);
  assert.equal(w.net.made, 6, 'three pairs, two ends each'); assert.equal(w.sent.filter((m) => m.v === 'sdp').length, 6, 'one offer and one answer a pair');
  assert.equal(w.mics.d, undefined, 'nobody touched the microphone of the one who has it off'); assert.equal(w.v.a.of('d'), null);
  assert.deepEqual(w.v.a.talking().sort(), ['b', 'c']); assert.equal(w.v.a.of('b'), 'talking');
  // someone who turns it on later joins in
  await w.v.d.start(); await w.run(1500); assert.deepEqual(w.hears('d'), ['a', 'b', 'c']); assert.deepEqual(w.hears('a'), ['b', 'c', 'd']);
});

test('mute sends silence and keeps the call; putting the app away mutes, coming back unmutes unless you had muted', async () => {
  const w = party(['a', 'b']); await w.v.a.start(); await w.v.b.start(); await w.run(1000); const made = w.net.made;
  w.v.a.setMuted(true); assert.equal(w.mics.a.enabled, false); await w.run(1000);
  assert.equal(w.v.b.of('a'), 'muted'); assert.deepEqual(w.v.b.talking(), []); assert.equal(w.v.a.of('b'), 'talking');
  w.v.a.setMuted(false); await w.run(500); assert.equal(w.v.b.of('a'), 'talking');
  w.v.a.setAway(true); assert.equal(w.mics.a.enabled, false); w.v.a.setAway(false); assert.equal(w.mics.a.enabled, true);
  w.v.a.setMuted(true); w.v.a.setAway(true); w.v.a.setAway(false); assert.equal(w.mics.a.enabled, false, 'still muted by hand');
  assert.equal(w.net.made, made, 'the same call throughout');
  // talking lasts a moment past the last word, then stops
  w.v.b.setMuted(true); const t0 = w.clock; while (w.v.a.talking().length) await w.run(250); assert.ok(w.clock - t0 >= TALK.HOLD - 250 && w.clock - t0 <= TALK.HOLD + 500);
});

test('off means off: leaving, going public or closing the crew lets the microphone go and ends every call', async () => {
  const w = party(['a', 'b', 'c']); for (const id of ['a', 'b', 'c']) await w.v[id].start(); await w.run(1000);
  w.v.a.stop(); assert.equal(w.mics.a.live, false); assert.deepEqual(w.hears('a'), []); await w.run(500); assert.deepEqual(w.hears('b'), ['c']); assert.equal(w.v.b.of('a'), null);
  w.here.delete('c'); await w.run(500); assert.deepEqual(w.hears('b'), [], 'c left the crew');
  w.private = false; await w.run(250); assert.equal(w.v.b.state, 'off'); assert.equal(w.mics.b.live, false);
  assert.equal(await w.v.b.start(), false, 'never in a public room'); assert.equal(w.v.b.state, 'off');
  // and nothing anyone sends turns a microphone on
  const v = party(['a', 'b']); await v.v.a.start(); await v.run(20000); v.v.b.receive({ v: 'sdp', kind: 'offer', k: 1, sdp: 'fake 1 a' }, 'a'); await settle(); assert.equal(v.mics.b, undefined); assert.equal(v.v.b.calls.size, 0);
});

test('leaving while the browser is still asking for the microphone never leaves it on', async () => {
  const w = party(['a']); const p = w.v.a.start(); assert.equal(w.v.a.state, 'asking'); w.v.a.stop(); assert.equal(await p, false); assert.equal(w.mics.a.live, false); assert.equal(w.v.a.state, 'off');
  const x = party(['a']), q = x.v.a.start(); x.private = false; assert.equal(await q, false); assert.equal(x.mics.a.live, false); assert.equal(x.v.a.state, 'off');
  const y = party(['a']); y.v.a.getMic = async () => { throw Object.assign(new Error('no'), { name: 'NotAllowedError' }); }; await assert.rejects(y.v.a.start()); assert.equal(y.v.a.state, 'off');
  const z = party(['a']); await z.v.a.start(); z.mics.a.onended(); assert.equal(z.v.a.state, 'off'); assert.match(z.ended, /went away/);
});

test('a dropped call comes back in seconds; one that can never connect is tried less and less; a lost hello is asked again', async () => {
  const w = party(['a', 'b']); await w.v.a.start(); await w.v.b.start(); await w.run(1000);
  for (const pc of w.net.pcs) if (pc.state !== 'closed') { pc.drop(); break; } for (const pc of [...w.net.pcs]) if (pc.state !== 'closed') pc.drop();
  await w.run(250); assert.equal(w.v.a.of('b'), 'failed'); await w.run(REDIAL_MS + 1000); assert.deepEqual([w.hears('a'), w.hears('b')], [['b'], ['a']]);
  const x = party(['a', 'b'], { blocked: [['a', 'b']] }); await x.v.a.start(); await x.v.b.start(); await x.run(60000); assert.ok(x.net.made <= 8, `${x.net.made} ends made in a minute`); assert.deepEqual(x.hears('a'), []);
  await x.run(CONNECT_MS + GATHER_MS); assert.ok(['failed', 'calling'].includes(x.v.a.of('b')));
  let n = 0; const y = party(['a', 'b'], { lose: (m) => m.v === 'hi' && n++ < 2 }); await y.v.a.start(); await y.v.b.start(); await y.run(HI_MS[0] + HI_MS[1]); assert.deepEqual(y.hears('a'), ['b']);
});

test('the relay is spared: a crew of six with voice on sends a few dozen messages, then nothing', async () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'], w = party(ids); for (const id of ids) await w.v[id].start(); await w.run(5000);
  assert.ok(w.sent.length < 80, `${w.sent.length} messages`); const n = w.sent.length; await w.run(60000); assert.equal(w.sent.length, n);
});

test('the game gets quieter under a voice and comes back; clear words for each microphone problem', () => {
  const s = new Sound(), at = []; s.master = { gain: { value: 0.9, setTargetAtTime: (v) => at.push(v) } }; s.ctx = { currentTime: 0 };
  s.duck(true); s.duck(true); s.duck(false); assert.deepEqual(at, [0.4, 0.9]); s.on = false; s.duck(true); assert.deepEqual(at, [0.4, 0.9], 'sound off stays off');
  assert.match(micError({ name: 'NotAllowedError' }), /blocked/); assert.match(micError({ name: 'NotFoundError' }), /No microphone/); assert.match(micError({ name: 'NotReadableError' }), /Another app/); assert.match(micError(null), /Could not/);
  assert.equal(canTalk({}), false); assert.equal(canTalk({ RTCPeerConnection: 1, navigator: { mediaDevices: { getUserMedia() {} } } }), true);
});
