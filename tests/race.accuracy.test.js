// Live group-race standings: who's ahead on the trail right now, and by how many seconds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Crew, encodeState, decodeState, raceTag, raceLog, soonAt, timeAt } from '../src/crew.js';

function hub() {
  const rooms = new Map();
  const emit = (room) => { const r = rooms.get(room); if (r) for (const t of r) t.peerFns.forEach((f) => f([...r].filter((o) => o !== t && !o.listening).map((o) => o.me))); };
  return () => {
    const t = { fns: [], peerFns: [],
      async join(room, me, o = {}) { this.room = room; this.me = me; this.listening = !!o.listen; if (!rooms.has(room)) rooms.set(room, new Set()); rooms.get(room).add(this); emit(room); },
      listen(on) { this.listening = on; emit(this.room); },
      send(m) { for (const o of rooms.get(this.room) || []) if (o !== this && (!m.to || m.to === o.me.id)) o.fns.forEach((f) => f({ ...m, from: this.me.id }, this.me.id)); },
      update() {}, onMessage(f) { this.fns.push(f); }, onPeers(f) { this.peerFns.push(f); },
      leave() { const r = rooms.get(this.room); if (r) { r.delete(this); emit(this.room); } } };
    return t;
  };
}
const KEY = 'mtb:a-line', W = 50.15, L = -122.95;

test('race fields ride along only during a timed run', () => {
  const tag = raceTag(KEY);
  assert.ok(Number.isInteger(tag) && tag >= 0 && tag < 1e6);
  assert.equal(raceTag(KEY), tag); assert.notEqual(raceTag('mtb:dirt-merchant'), tag);
  const s = { lat: W, lon: L, y: 1000, yaw: 0, speed: 12, run: true, race: { tag, at: 312.345, t: 31.234 } };
  const wire = JSON.parse(JSON.stringify(encodeState(s, 1000)));
  assert.deepEqual(decodeState(wire).race, { tag, at: 312.3, t: 31.23 });
  assert.ok(JSON.stringify(wire).length < 120, `${JSON.stringify(wire).length} bytes`);
  assert.equal(decodeState(encodeState({ ...s, run: false }, 1000)).race, null, 'free riding: no race fields');
  assert.equal(decodeState([...wire.slice(0, 11), tag, -5, 3]).race, null, 'bogus progress dropped');
});

test('timeAt reads when a rider first reached a spot', () => {
  const h = {}; for (let t = 0; t <= 20; t += 0.25) raceLog(h, { tag: 1, at: 10 * t, t });
  assert.ok(Math.abs(timeAt(h.race.hist, 155) - 15.5) < 1e-9);
  assert.ok(Math.abs(timeAt(h.race.hist, 1) - 0.1) < 1e-9);
  assert.equal(timeAt(h.race.hist, 201), null, 'not there yet');
  // a new run on the same trail starts the log over
  { const g = {}; raceLog(g, { tag: 1, at: 147, t: 0.07 }); raceLog(g, { tag: 1, at: 2, t: 0.1 }); assert.deepEqual(g.race.hist, [[2, 0.1]], 'back at the gate at once: a run of its own'); }
  raceLog(h, { tag: 1, at: 0, t: 0 });
  assert.equal(h.race.hist.length, 1);
});

async function race({ va = 10, vb = 9, secs = 30, bStops = false } = {}) {
  const mk = hub(); let clock = 0, now = 1e12;
  const o = { clock: () => clock, now: () => now, later: () => {} };
  const a = new Crew(mk, { id: 'a', name: 'Alpha' }, o), b = new Crew(mk, { id: 'b', name: 'Bravo' }, o);
  await a.place(W, L); await b.place(W, L);
  a.callGroup(KEY, 'A-Line'); b.group.joined = true; now = a.group.at;
  const tag = raceTag(KEY), ha = {}, hb = {};
  for (let t = 0; t <= secs + 1e-9; t += 1 / 60) {
    clock = t * 1000;
    const ra = { tag, at: va * t, t }, rb = { tag, at: bStops && t > 10 ? vb * 10 : vb * t, t };
    raceLog(ha, ra); raceLog(hb, rb);
    a.tick({ lat: W, lon: L, y: 1000, yaw: 0, speed: va, run: true, race: ra });
    b.tick({ lat: W, lon: L, y: 1000, yaw: 0, speed: vb, run: true, race: rb });
  }
  const T = secs;
  return { a, b, clock, ra: a.race({ at: va * T, t: T, hist: ha.race.hist }, clock), rb: b.race({ at: bStops ? vb * 10 : vb * T, t: T, hist: hb.race.hist }, clock) };
}

test('two riders 10 and 9 m/s: order and gaps are right from both sides', async () => {
  const { ra, rb } = await race();
  // at 30 s Alpha is at 300 m, Bravo at 270 m; Alpha passed 270 m at 27.0 s: 3.0 s apart
  assert.deepEqual(ra.map((r) => [r.place, r.name]), [[1, 'Alpha'], [2, 'Bravo']]);
  assert.deepEqual(rb.map((r) => [r.place, r.name]), [[1, 'Alpha'], [2, 'Bravo']]);
  const bravoSeenByA = ra.find((r) => r.name === 'Bravo'), alphaSeenByB = rb.find((r) => r.name === 'Alpha');
  // Bravo's latest snapshot is up to one send (1/6 s) old, so allow 0.2 s
  assert.ok(Math.abs(bravoSeenByA.gap - 3.0) <= 0.2, `Bravo behind by ${bravoSeenByA.gap}`);
  assert.ok(Math.abs(alphaSeenByB.gap + 3.0) <= 0.2, `Alpha ahead by ${alphaSeenByB.gap}`);
  assert.equal(ra[0].you, true); assert.equal(rb[1].you, true);
});

test('finishers rank first by time; riders on another trail or gone quiet are left out', async () => {
  const { a, b, clock } = await race({ secs: 20, bStops: true });
  // Bravo stopped at 90 m at 10 s; Alpha passed 90 m at 9 s and it's now 20 s: Bravo is 11 s behind
  const ha = {}; for (let t = 0; t <= 20; t += 0.1) raceLog(ha, { tag: raceTag(KEY), at: 10 * t, t });
  const rows = a.race({ at: 200, t: 20, hist: ha.race.hist }, clock);
  assert.ok(Math.abs(rows[1].gap - 11) <= 0.2, `gap ${rows[1].gap}`);
  // a third rider on a different trail never shows
  a.receive({ type: 's', d: encodeState({ lat: W, lon: L, y: 1, yaw: 0, run: true, race: { tag: raceTag('mtb:other'), at: 500, t: 20 } }, clock) }, 'c');
  assert.equal(a.race({ at: 200, t: 20, hist: ha.race.hist }, clock).length, 2);
  // Bravo finishes in 64.2 s: now first, with a time, ahead of riders still on course
  b.finish(KEY, 64.2);
  const after = a.race({ at: 200, t: 20, hist: ha.race.hist }, clock);
  assert.deepEqual(after.map((r) => [r.place, r.name, r.done ? r.time : null]), [[1, 'Bravo', 64.2], [2, 'Alpha', null]]);
  // a rider still on course who stops sending for over 5 s drops out of the order (finishers stay)
  a.receive({ type: 's', d: encodeState({ lat: W, lon: L, y: 1, yaw: 0, run: true, race: { tag: raceTag(KEY), at: 50, t: 5 } }, clock) }, 'd');
  assert.equal(a.race({ at: 200, t: 20, hist: ha.race.hist }, clock).length, 3);
  assert.equal(a.race({ at: 200, t: 20, hist: ha.race.hist }, clock + 6000).length, 2, 'quiet for over 5 s: dropped from the order');
});

test('a friend\'s last word is a moment old: they are placed where they have got to since', () => {
  const p = {}; for (let t = 0; t <= 10 + 1e-9; t += 0.1) raceLog(p, { tag: 1, at: 7 * t, t }); const r = p.race;
  assert.ok(Math.abs(soonAt(r, 10) - 70) < 1e-6); assert.ok(Math.abs(soonAt(r, 10.8) - 75.6) < 0.05, `${soonAt(r, 10.8)}`); assert.ok(Math.abs(soonAt(r, 60) - 80.5) < 0.1, 'not for ever: they may have crashed'); assert.ok(Math.abs(soonAt(r, 9) - 70) < 1e-6, 'never back');
  const s = {}; raceLog(s, { tag: 1, at: 0, t: 0 }); assert.equal(soonAt(s.race, 1), 0, 'nothing known of how they go');
  for (let t = 10; t <= 13; t += 0.1) raceLog(p, { tag: 1, at: 70, t }); const v = soonAt(p.race, 13.5); assert.ok(v < 71.6, `stopped: ${v}`);
});
