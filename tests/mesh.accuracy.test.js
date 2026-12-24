// Direct peer links in Dirtline (src/net/mesh.js, fed by the Crew): nearby riders link peer to peer and
// the rooms stay as relay + signalling. Checks the numbers: relay messages while riding together, the
// direct send rate, that everything arrives exactly once whichever way it went, that far riders aren't
// dialled, and that riding on survives the relay dropping and a link dropping.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Crew, SEND_HZ, DIRECT_HZ, DRAW_M } from '../src/crew.js';
import { MeshTransport, QUIET_MS as LINK_QUIET, CONNECT_MS, RETRY_MS, REDIAL_MS, SLOW_TRIES } from '../src/net/mesh.js';
import { rtcNet, relayHub } from './fakertc.js';

const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const W = 50.1, L = -122.9;

// rooms with presence + broadcast + addressed messages (like the other crew tests), counting relay sends
function hub() {
  const rooms = new Map(), all = []; let sends = 0, states = 0, rtc = 0;
  const emit = (room) => { const r = rooms.get(room); if (r) for (const t of r) t.peerFns.forEach((f) => f([...r].filter((o) => o !== t && !o.listening && !o.gone).map((o) => o.me))); };
  const mk = () => {
    const t = { fns: [], peerFns: [], statusFns: [], gone: false,
      async join(room, me, o = {}) { this.room = room; this.me = me; this.listening = !!o.listen; if (!rooms.has(room)) rooms.set(room, new Set()); rooms.get(room).add(this); emit(room); },
      listen(on) { this.listening = on; emit(this.room); },
      send(m) { if (this.gone) return; sends++; if (m.type === 's') states++; if (m.type === 'rtc') rtc++;
        for (const o of rooms.get(this.room) || []) if (o !== this && !o.gone && (!m.to || m.to === o.me.id)) o.fns.forEach((f) => f({ ...m, from: this.me.id }, this.me.id)); },
      update(me) { this.me = me; emit(this.room); },
      onMessage(f) { this.fns.push(f); }, onPeers(f) { this.peerFns.push(f); }, onStatus(f) { this.statusFns.push(f); },
      leave() { const r = rooms.get(this.room); if (r) { r.delete(this); emit(this.room); } } };
    all.push(t); return t;
  };
  return { mk, all, emit, get sends() { return sends; }, get states() { return states; }, get rtc() { return rtc; } };
}

async function world(n, { blocked = [], spread = 0 } = {}) {
  const net = rtcNet(), h = hub(), w = { net, h, clock: 1000, cs: [] };
  for (const [a, b] of blocked) net.block(a, b);
  for (let i = 0; i < n; i++) {
    const id = 'r' + i;
    const c = new Crew(h.mk, { id, name: 'R' + i }, { clock: () => w.clock, now: () => 1e12 + w.clock, later: () => {}, RTC: net.rtcFor(id), meshAuto: false, rng: () => 0, timers: { set: (f) => { f(); return 0; }, clear() {} } });
    await c.place(W, L); w.cs.push(c);
  }
  await settle();
  w.pos = (i) => ({ lat: W + i * spread + w.clock * 1e-7, lon: L, y: 1000, yaw: 0, speed: 8 });
  w.run = async (ms, ride = true) => {
    const end = w.clock + ms;
    while (w.clock < end) {
      w.clock += 1000 / 60;
      net.flush(w.clock);
      for (const [i, c] of w.cs.entries()) { if (ride) c.tick(w.pos(i)); if (c.mesh) c.mesh.pump(); }
      await settle();
    }
  };
  await w.run(1500);       // positions known, links dialled
  return w;
}

test('two riders: the link is set up with two relay messages, then riding together costs the relay nothing', async () => {
  const w = await world(2);
  const [a, b] = w.cs;
  assert.equal(w.h.rtc, 2, 'one offer, one answer (ICE inside, no trickle)');
  assert.equal(a.link('r1').route, 'direct'); assert.equal(b.link('r0').route, 'direct');
  assert.match(a.link('r1').label, /^Direct/);
  const states = w.h.states, sends = w.h.sends;
  const n0 = b.peers.get('r0').interp.buf.length;
  await w.run(3000);
  assert.equal(w.h.states, states, 'no rider states over the relay');
  assert.ok(w.h.sends - sends <= 4, `relay messages in 3 s: ${w.h.sends - sends}`);
  // the full direct rate reaches the other rider
  const got = b.peers.get('r0').interp.buf.length - n0;
  assert.ok(got > 0);
  const rec = a.mesh.links.get('r1');
  assert.ok(rec.open);
  // count what r0 sent directly in 3 s by sampling the other side's newest state time
  const t0 = b.peers.get('r0').interp.latest.t;
  const before = w.clock; let recv = 0; const seen = new Set();
  const orig = b.receive.bind(b); b.receive = (m, f) => { if (m.type === 's' && f === 'r0' && !seen.has(m.d[0])) { seen.add(m.d[0]); recv++; } orig(m, f); };
  await w.run(3000);
  const hz = recv / ((w.clock - before) / 1000);
  assert.ok(Math.abs(hz - DIRECT_HZ) < 1.5, `direct rate ${hz.toFixed(1)}/s (relay rate was ${SEND_HZ})`);
  assert.ok(b.peers.get('r0').interp.latest.t > t0);
});

test('a pair that cannot link stays on the relay at the relay rate; messages arrive exactly once in a mixed room', async () => {
  const w = await world(3, { blocked: [['r0', 'r2'], ['r1', 'r2']] });
  await w.run(CONNECT_MS + 500);
  const [a, b, c] = w.cs;
  assert.equal(a.link('r1').route, 'direct');
  assert.equal(a.link('r2').route, 'relay'); assert.match(a.link('r2').label, /^Relay/);
  // r0's quick chat goes direct to r1 and over the relay for r2 (r1 hears that copy too): once each
  a.say(2);
  await w.run(100);
  for (const x of [b, c]) assert.equal(x.feed.filter((f) => f.kind === 'say' && f.name === 'R0').length, 1);
  // states for r2 still flow over the relay at the relay rate (not the direct one)
  const s0 = w.h.states; await w.run(3000);
  const relayHz = (w.h.states - s0) / 3 / 3;   // three riders, each with someone only the relay reaches
  assert.ok(relayHz <= SEND_HZ + 0.5 && relayHz >= SEND_HZ - 1.5, `relay states ${relayHz.toFixed(1)}/s per rider`);
});

test('riders too far away to be drawn are not dialled', async () => {
  const w = await world(2, { spread: 0.03 });     // 3.3 km apart: listed, not drawn
  assert.ok(0.03 * 111000 > DRAW_M + 200);
  assert.equal(w.h.rtc, 0);
  assert.equal(w.cs[0].link('r1').route, 'relay');
});

test('the relay drops: riding together carries on over the link; a dropped link falls back to the relay at once', async () => {
  const w = await world(2);
  const [a, b] = w.cs;
  // the relay goes away for both (socket down): presence lists empty, status reconnecting
  for (const t of w.h.all) { t.gone = true; t.statusFns.forEach((f) => f('reconnecting')); }
  for (const t of w.h.all) t.peerFns.forEach((f) => f([]));
  const t0 = b.peers.get('r0') && b.peers.get('r0').interp.latest.t;
  await w.run(2000);
  assert.ok(b.peers.has('r0'), 'still listed: the direct link is alive');
  assert.ok(b.peers.get('r0').interp.latest.t > t0, 'and still moving');
  assert.equal(b.riders().length, 1);
  // relay back, then the link drops: states go over the relay straight away
  for (const t of w.h.all) { t.gone = false; t.statusFns.forEach((f) => f('live')); }
  w.h.emit(w.h.all[0].room);
  w.net.cut('r0', 'r1');
  assert.equal(a.link('r1').route, 'relay');
  const s0 = w.h.states; await w.run(1000);
  assert.ok(w.h.states - s0 >= 8, `relay states after the link dropped: ${w.h.states - s0}`);
  // and the link comes back after the quick redial
  await w.run(5000);
  assert.equal(a.link('r1').route, 'direct');
  assert.ok(LINK_QUIET < 12000);
});

test('a rider kept only for their direct link is dropped as soon as that link goes (not 12 s later)', async () => {
  const w = await world(2);
  const [a, b] = w.cs;
  // r0 leaves the room (presence says gone) but the link is still up for a moment: kept
  w.h.all.find((t) => t.me.id === 'r0' && t === a.t).leave();
  assert.ok(b.peers.has('r0'), 'kept while the link is alive');
  // then the link closes (the tab went): gone at once
  w.net.cut('r0', 'r1');
  assert.equal(b.peers.has('r0'), false);
});

test('a friend whose map is still loading: a dial the busy page missed is tried again soon, with longer to answer', async () => {
  // two riders' links alone, each page getting one turn every `step` ms
  const pair = async (step, { relayLat = 0, blocked = false } = {}) => {
    const net = rtcNet(), hub = relayHub(); let clock = 1000; hub.lat = relayLat; hub.now = clock;
    if (blocked) net.block('r0', 'r1');
    const ts = ['r0', 'r1'].map((id) => new MeshTransport(hub.make(), { RTC: net.rtcFor(id), clock: () => clock, auto: false, rng: () => 0, timers: { set: (f) => { f(); return 0; }, clear() {} } }));
    for (const [i, t] of ts.entries()) await t.join('p', { id: 'r' + i });
    await settle();
    const run = async (ms) => { for (const end = clock + ms; clock < end;) { clock += step; net.flush(clock); hub.flush(clock); for (const t of ts) t.pump(); await settle(); } };
    return { hub, run, link: () => ts[0].links.get('r1') };
  };
  // held 1.5 s at a time, and the answer takes about 13 s to come round: the first dial misses it, the next waits for it
  const slow = await pair(1500, { relayLat: 7000 });
  await slow.run(CONNECT_MS + 2000); assert.equal(slow.link().state, 'failed');
  await slow.run(REDIAL_MS + 1500); assert.equal(slow.link().state, 'connecting', 'redialled after REDIAL_MS, not 15 s');
  await slow.run(16500); assert.equal(slow.link().state, 'open');
  assert.ok(slow.hub.rtc <= 4, `two dials at most: ${slow.hub.rtc} messages`);
  // a page that runs freely keeps the usual schedule: 10 s, then a 15 s wait
  const free = await pair(50, { blocked: true });
  await free.run(CONNECT_MS + 200); assert.equal(free.link().state, 'failed');
  await free.run(RETRY_MS[0] - 600); assert.equal(free.link().state, 'failed');
  await free.run(1000); assert.equal(free.link().state, 'connecting');
  // slow for good and out of reach: SLOW_TRIES quick redials, then the same schedule, so the relay isn't flooded
  const never = await pair(1500, { blocked: true });
  await never.run(240000);
  assert.equal(never.link().slow, SLOW_TRIES);
  assert.ok(never.hub.rtc >= 2 * (1 + SLOW_TRIES) && never.hub.rtc <= 2 * (1 + SLOW_TRIES + 3), `offers and answers in 4 min: ${never.hub.rtc}`);
});
