// "Again" (src/again.js): the jump you just rode, once more: from where, how fast, which try, and what a friend hears of it
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Again, AGAIN, rollOn, packAgain, cleanAgain } from '../src/again.js';
import { Crew } from '../src/crew.js';

const DT = 1 / 60, bike = (x = 0, z = 0) => ({ p: { x, y: 0, z }, yaw: 0, speed: 0, v: { x: 0, y: 0, z: 0 }, grounded: true, crashed: 0 });
// rides north (-z) at v for s seconds
function ride(a, b, v, s, grounded = true) { b.speed = v; b.grounded = grounded; for (let i = 0; i < Math.round(s / DT); i++) { b.p.z -= v * DT; a.note(DT, b); } }
const jump = (a, b, v, air, d) => { a.launch(b); ride(a, b, v, air, false); b.grounded = true; return a.land(air, d); };

test('you are put back a few seconds before the take-off, at the speed you had there, every time to the same place', () => {
  const a = new Again(), b = bike(); ride(a, b, 8, 6); b.yaw = 0.2; const lip = b.p.z; assert.equal(jump(a, b, 8, 1, 7), null, 'the first is no try yet');
  assert.ok(a.offer && !a.offer.fell); const from = a.take(), back = (from.z - lip) / 8; assert.ok(back >= AGAIN.BACK && back <= AGAIN.BACK + AGAIN.EVERY + 0.05, `${back} s before it`); assert.equal(from.v, 8); assert.equal(from.yaw, 0); assert.equal(a.offer, null);
  for (const [n, d, best] of [[2, 6.5, false], [3, 8.2, true], [4, 8.2, false]]) {
    b.p.x = from.x; b.p.z = from.z; ride(a, b, 8, (from.z - lip) / 8 - 0.3); assert.deepEqual(jump(a, b, 8, 0.4, d), { n, best }, 'also a small one, once you are at it'); assert.deepEqual(a.take(), from, 'it does not creep up the hill');
  }
});

test('small hops, standing about and what was before a teleport are nothing to go back to', () => {
  const a = new Again(), b = bike(); ride(a, b, 8, 5); jump(a, b, 8, AGAIN.AIR - 0.1, 0); assert.equal(a.offer, null);
  b.p.x = 500; ride(a, b, 0, 5); jump(a, b, 3, 1, 0); assert.equal(a.offer, null, 'nowhere known here yet');
  ride(a, b, 8, 1); jump(a, b, 8, 1, 0); const f = a.take(); assert.ok(f && f.x === 500, 'as far back as is known here');
});

test('a crash off a jump goes back to before the jump, one in the woods to before the tree; the button goes away again', () => {
  const a = new Again(), b = bike(); ride(a, b, 10, 6); const lip = b.p.z; a.launch(b); ride(a, b, 10, 1.5, false); a.crash(b.p); assert.ok(a.offer.fell); let f = a.take(); assert.ok((f.z - lip) / 10 >= AGAIN.BACK);
  const c = new Again(), d = bike(); ride(c, d, 10, 6); jump(c, d, 10, 1, 9); c.crash(d.p); f = c.take(); assert.ok(Math.abs(f.z - (-60 + 35)) < 3.1, 'fell just after coming down: the same jump');
  const e = new Again(), g = bike(); ride(e, g, 5, 8); e.crash(g.p); f = e.take(); assert.ok((f.z - g.p.z) / 5 >= AGAIN.BACK - 0.01 && (f.z - g.p.z) / 5 < AGAIN.BACK + 0.3);
  const h = new Again(), k = bike(); ride(h, k, 5, 8); h.crash(k.p); ride(h, k, 5, AGAIN.SHOW + 0.1); assert.equal(h.offer, null); assert.equal(h.take(), null);
});

test('your crew hears once for a jump, and one who joins in gets your run-up and counts for himself', () => {
  const a = new Again(), b = bike(); ride(a, b, 8, 6); jump(a, b, 8, 1, 7); assert.equal(a.news(), null, 'one ride is no news'); const from = a.take(); assert.deepEqual(a.news(), from); a.told(); assert.equal(a.news(), null);
  const f = new Again(), c = bike(900); f.ask('Ana', from); ride(f, c, 5, 2); assert.equal(f.asked.name, 'Ana'); assert.deepEqual(f.join(), from); assert.equal(f.news(), null, 'it is not told back');
  c.p.x = from.x; c.p.z = from.z; ride(f, c, 8, 3.5); assert.deepEqual(jump(f, c, 8, 0.8, 5), { n: 1, best: false }); assert.deepEqual(f.take(), from); assert.equal(f.at.n, 2);
  f.ask('Ana', from); ride(f, c, 5, AGAIN.ASK + 0.1); assert.equal(f.join(), null, 'too late');
});

test('the bike rolls on the way it faces', () => { const b = bike(); b.yaw = Math.PI / 2; rollOn(b, 6); assert.ok(Math.abs(b.v.x + 6) < 1e-9 && Math.abs(b.v.z) < 1e-9); assert.equal(b.speed, 6); });

test('over the wire: whole again on the other side, junk is not', () => {
  const s = { lat: 50.1234567, lon: -122.9, yaw: 7, v: 11.26 }, r = cleanAgain(JSON.parse(JSON.stringify(packAgain(s)))); assert.ok(Math.abs(r.lat - s.lat) < 1e-6 && r.lon === s.lon && Math.abs(r.yaw - (7 - 2 * Math.PI)) < 0.006 && r.v === 11.3);
  for (const m of [null, {}, { lat: 1, lon: 2, y: 400, v: 5 }, { lat: 1, lon: 2, y: 0, v: 9999 }, { lat: 1, lon: 2, y: 0.5, v: 5 }, { lat: 91, lon: 2, y: 0, v: 5 }, { lat: 'x', lon: 2, y: 0, v: 5 }]) assert.equal(cleanAgain(m), null, JSON.stringify(m));
});

test('a private crew hears it, the public mountain does not, and nobody can fill the air with it', () => {
  const clock = { t: 1e6 }, heard = [], make = (id, crew) => { const c = new Crew(() => ({ send() {}, close() {}, on() {} }), { id, name: id, frame: 'orange', jersey: 'red' }, { clock: () => clock.t, onChange: (k, d) => { if (k === 'again') heard.push(d); } }); c.crew = crew; c.peers = new Map([['ana', { id: 'ana', name: 'Ana', named: true }]]); c.sent = []; c.send = (m) => c.sent.push(m); return c; };
  const s = { lat: 50.1, lon: -122.9, yaw: 1, v: 9 }, a = make('ben', 'ABCDEF'); assert.equal(a.again(s), true); assert.equal(a.again(s), false); clock.t += AGAIN.MS; assert.equal(a.again(s), true); assert.equal(a.sent.length, 2); assert.equal(make('cat', null).again(s), false);
  const m = { ...a.sent[0], from: 'ana', name: 'Ana' }; a.receive(m, 'ana'); a.receive(m, 'ana'); assert.equal(heard.length, 1); assert.deepEqual([heard[0].name, heard[0].lat, heard[0].v], ['Ana', 50.1, 9]); make('cat', null).receive(m, 'ana'); assert.equal(heard.length, 1);
});

test('in the game: a button on the phone and a key, never in a race, and a run is only given up for it after a crash', () => {
  const m = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), h = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(m, /againOffer = \(\) => \{[^\n]*!racing\(\) && \(o\.fell \|\| idle\(r\)\)/); assert.match(m, /const idle = \(r\) => !r \|\| r\.state === 'done' \|\| r\.state === 'gate';/); assert.match(m, /\$\('againGo'\)\.onclick = \(\) => goAgain\(\)/); assert.match(m, /e\.code === 'KeyZ'\) goAgain\(\)/); assert.match(h, /body\.touch #again\{bottom/);
});
