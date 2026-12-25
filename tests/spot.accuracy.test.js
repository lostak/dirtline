// "Look at that jump" (src/spot.js): what a rider points at, what may come over the wire, how long a mark stands, and who hears of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SPOT, Spots, pointAt, cleanSpot, spotWords, shaftGeometry, shaftWide } from '../src/spot.js';
import { Crew } from '../src/crew.js';

const F = (kind, x, z) => ({ kind, x, z });
test('the nearest jump in front is what is meant; behind, beside or too far off it is where you stand', () => {
  const me = { x: 10, z: 20, yaw: 0 };   // facing -z
  assert.deepEqual(pointAt(me, [F('table', 12, -20), F('table', 9, -5), F('table', 10, 30)]), { x: 9, z: -5, k: 1 });
  assert.deepEqual(pointAt(me, [F('roller', 10, 0)]).k, 2); assert.deepEqual(pointAt(me, [F('berm', 10, 0)]).k, 3);
  for (const f of [F('table', 10, 40), F('table', 40, 15), F('table', 10, 20 - SPOT.AHEAD - 1), F('sand', 10, 5)]) assert.deepEqual(pointAt(me, [f]), { x: 10, z: 20, k: 0 }, JSON.stringify(f));
  assert.equal(pointAt({ ...me, yaw: Math.PI / 2 }, [F('table', -10, 20)]).k, 1, 'turned left: -x is ahead'); assert.equal(pointAt(me, [F('table', 10.5, 21)]).k, 1, 'the one you stand on');
});

test('nothing but a place on Earth and one of the words gets in', () => {
  assert.deepEqual(cleanSpot({ lat: 50.1, lon: -122.9, k: 1, name: '<b>' }), { lat: 50.1, lon: -122.9, k: 1 });
  for (const m of [null, {}, { lat: 'x', lon: 1, k: 0 }, { lat: 91, lon: 0, k: 0 }, { lat: 1, lon: 181, k: 0 }, { lat: 1, lon: 1, k: 9 }, { lat: 1, lon: 1, k: '1' }, { lat: 1, lon: 1, k: 0.5 }, { lat: NaN, lon: 1, k: 0 }]) assert.equal(cleanSpot(m), null, JSON.stringify(m));
  assert.equal(spotWords('Ana', 1), 'Ana marked this jump');
});

test('one mark a rider, gone when its time is up or you are there; your own stays while you stand on it', () => {
  const S = new Spots(), at = (m) => ({ x: m.lat, z: m.lon });
  assert.ok(S.put('a', 'Ana', { lat: 0, lon: 100, k: 1 }, 0)); assert.equal(S.put('a', 'Ana', { lat: 0, lon: 50, k: 1 }, 500), null, 'too soon'); assert.ok(S.put('a', 'Ana', { lat: 0, lon: 50, k: 1 }, 3000)); assert.ok(S.put('me', 'You', { lat: 0, lon: 0, k: 0, own: true }, 3000));
  let l = S.tick(4000, 0, 0, at); assert.deepEqual(l.map((m) => [m.id, m.d]), [['me', 0], ['a', 50]]); assert.equal(l[1].left, SPOT.LAST - 1000);
  l = S.tick(5000, 0, 50 - SPOT.THERE + 0.5, at); assert.deepEqual(l.map((m) => m.id), ['me'], 'ridden up to: it has done its work'); assert.equal(S.map.size, 1);
  assert.equal(S.tick(3000 + SPOT.LAST, 0, 0, at).length, 0);
});

// two riders in one room, as in tests/crew.test.js
function pair({ crew = null } = {}) {
  const all = [], clock = { t: 0 };
  const make = () => { const t = { fns: [], pf: [], async join(room, me) { t.me = me; t.room = room; all.push(t); for (const o of all) o.pf.forEach((f) => f(all.filter((q) => q !== o).map((q) => q.me))); }, listen() {}, send(m) { for (const o of all) if (o !== t && o.room === t.room) o.fns.forEach((f) => f({ ...m, from: t.me.id }, t.me.id)); }, update() {}, onMessage(f) { t.fns.push(f); }, onPeers(f) { t.pf.push(f); }, leave() {} }; return t; };
  const heard = [[], []], C = ['a', 'b'].map((id, i) => new Crew(make, { id, name: id === 'a' ? 'Ana' : 'Ben', frame: 'orange', jersey: 'blue' }, { clock: () => clock.t, onChange: (k, d) => { if (k === 'spot') heard[i].push(d); } }));
  return { C, heard, clock };
}
const here = { lat: 50.1, lon: -122.95, y: 700, yaw: 0, speed: 5, pitch: 0, lean: 0, crashed: false, air: false, crouch: 0 };
test('the others hear it once, to the metre, not too often, and strangers only from close by', async () => {
  const { C: [a, b], heard, clock } = pair(); await a.place(50.1, -122.95); await b.place(50.1, -122.95); a.tick(here); b.tick(here);
  assert.equal(a.spot({ lat: 50.1005, lon: -122.95, k: 1 }), true); assert.deepEqual(heard[1], [{ id: 'a', name: 'Ana', lat: 50.1005, lon: -122.95, k: 1 }]); assert.equal(heard[0].length, 0);
  assert.equal(a.spot({ lat: 50.1005, lon: -122.95, k: 1 }), false, 'at once again'); clock.t += SPOT.EVERY + 1;
  assert.equal(a.spot({ lat: 50.12, lon: -122.95, k: 1 }), true); assert.equal(heard[1].length, 1, '2 km off, among strangers'); clock.t += SPOT.EVERY + 1;
  assert.equal(a.spot({ lat: 95, lon: 0, k: 1 }), false); assert.equal(a.spot({ lat: 50.1, lon: -122.95, k: 77 }), false);
});

test('the shaft is cheap, fades out upward, and is never too thin to find', () => {
  const g = shaftGeometry(); assert.ok(g.attributes.position.count / 3 <= 24); const c = g.attributes.color, p = g.attributes.position; for (let i = 0; i < c.count; i++) assert.equal(c.getW(i) > 0, p.getY(i) < 1);
  assert.equal(shaftWide(10), 1); assert.ok(shaftWide(1200) >= 15);
});

test('it is there for a phone and on the map too', () => {
  const T = readFileSync(new URL('../src/together.js', import.meta.url), 'utf8'), M = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(T, /data-spot="1"/); assert.match(T, /b\.dataset\.spot\) this\.pointOut\(\)/); assert.match(M, /onHold: \(at\) => markOnMap/); assert.match(M, /KeyX' && together\.on\) together\.pointOut\(\)/);
});

test('a shaft fades in its last seconds, is fainter through the trees, and leaves nothing behind', async () => {
  const { makeShaft, tintShaft, dropShaft, SHOW } = await import('../src/spot.js'), { Scene } = await import('../vendor/three.module.min.js');
  const scene = new Scene(), m = makeShaft('#ff0000'); scene.add(m); const [b] = m.children; assert.equal(b.material.depthTest, false); assert.equal(m.material.depthTest, true);
  tintShaft(m, '#00ff00', 60000); assert.equal(m.material.opacity, SHOW.FULL); assert.equal(b.material.opacity, SHOW.THROUGH); assert.equal(m.material.color.getHexString(), '00ff00'); tintShaft(m, '#00ff00', 1000); assert.ok(m.material.opacity < SHOW.FULL / 3);
  let gone = 0; for (const q of [m, b]) q.material.addEventListener('dispose', () => gone++); dropShaft(m); assert.equal(gone, 2); assert.equal(scene.children.length, 0);
});
