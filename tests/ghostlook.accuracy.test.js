// Whose ghost it is (src/ghostlook.js): how a rider looks goes along with their line on the leaderboard, in a link and in a group run, comes
// back the same, does no harm where it is not known, and lets nothing in that isn't gear.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GHOST, lookCode, readLook, ghostKit, ghostName, paled } from '../src/ghostlook.js';
import { packGhost, unpackGhost } from '../src/online.js';
import { decodeGhost, encodeGhost, Records } from '../src/runs.js';
import { makeFrame } from '../src/geo.js';
import { GEAR, gearItem } from '../src/progress.js';
import { BIKES } from '../src/bikes.js';
import { draw } from '../src/person.js';
import { cleanGhost, GHOST_MAX } from '../src/crew.js';

const line = Array.from({ length: 200 }, (_, i) => [i * 0.8, 900 - i * 0.2, i * 0.5, 0.3]).flat(), A = makeFrame(50.1, -122.9), B = makeFrame(50.102, -122.905);
const any = (a) => a[Math.floor(Math.random() * a.length)], random = () => ({ ...Object.fromEntries(['frame', 'jersey', 'helmet', 'rims'].map((k) => [k, any(GEAR[k]).id])), bike: any(Object.keys(BIKES)), you: draw() });

test('every look comes back as it was sent: by itself, in front of a line, and in a link', () => {
  for (let i = 0; i < 300; i++) {
    const o = random(), c = lookCode(o); assert.deepEqual(readLook(c), o); assert.ok(c.length < 60, `${c.length} letters`); assert.equal(new URLSearchParams(new URLSearchParams({ gl: c }).toString()).get('gl'), c);
    const s = packGhost(A, line, c), g = unpackGhost(B, s); assert.deepEqual(g.look, o); const p = unpackGhost(B, packGhost(A, line)); assert.equal(p.look, null); assert.deepEqual([...g], [...p], 'the line is the same with it and without');
  }
});
test('a game from before this reads the line all the same', () => {
  // (as src/online.js did it: the first two numbers in front, the line after the bar)
  const s = packGhost(A, line, lookCode(random())), bar = s.indexOf('|'), [lat, lon] = s.slice(0, bar).split(',').map(Number), old = decodeGhost(s.slice(bar + 1)); assert.ok(Math.abs(lat - 50.1) < 1e-5 && Math.abs(lon + 122.9) < 1e-5); assert.deepEqual(old, decodeGhost(encodeGhost(line)));
  // a group run's message is checked more strictly there: that line goes without, the look is known from the rider's own card
  assert.equal(cleanGhost(packGhost(A, line)), packGhost(A, line)); assert.ok(packGhost(A, line).length < GHOST_MAX);
});
test('nothing but gear gets in', () => {
  for (const bad of ['', 'a', null, 7, {}, '<b>.x.y.z.trail.000000', 'orange.blue.white.alloy.trail', 'a.b.c.d.e.f.g', 'x'.repeat(200), '1.2.3.4.5.6"', 'orange.blue.white.alloy.trail.00 0']) assert.equal(readLook(bad), null, String(bad));
  const o = readLook('nosuch.nosuch.nosuch.nosuch.nosuch.zz9'); for (const k of ['frame', 'jersey', 'helmet', 'rims']) assert.equal(o[k], GEAR[k][0].id); assert.ok(Object.hasOwn(BIKES, o.bike)); assert.match(o.you, /^\d{6}$/);
  assert.equal(lookCode(null), ''); assert.equal(unpackGhost(A, `50.1,-122.9,<img>|${encodeGhost(line)}`).look, null);
});
test('it wears their colours, paled, and is a ghost; without a look it is the pale blue one', () => {
  const lookOf = (o) => ({ frameColor: gearItem('frame', o.frame).color, jersey: gearItem('jersey', o.jersey).color, helmet: gearItem('helmet', o.helmet).color, rims: gearItem('rims', o.rims).color, frameMetal: true, helmetMetal: true, you: o.you, bike: o.bike });
  const o = { ...random(), jersey: 'red', bike: 'dh' in BIKES ? 'dh' : 'trail' }, k = ghostKit(o, lookOf), rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); assert.ok(k.ghost && k.bike === o.bike && k.you === o.you && !k.frameMetal);
  const [r, g, b] = rgb(k.jersey); assert.ok(r > g * 1.4 && r > b * 1.15, `still red: ${k.jersey}`); for (const kind of ['frame', 'jersey', 'helmet', 'rims']) for (const q of GEAR[kind]) assert.match(paled(q.color), /^#[0-9a-f]{6}$/, q.color);
  assert.equal(paled('#000000', '#ffffff', 0.5), '#808080'); assert.deepEqual(ghostKit(null, lookOf), { ghost: true, frameColor: GHOST.TINT, jersey: GHOST.TINT });
});
test('your best keeps how you looked when you rode it, and the tag says whose it is', () => {
  const m = new Map(), R = new Records({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }), a = lookCode(random()), b = lookCode(random());
  R.submit('p', 'r', 60, line, a); assert.equal(R.get('p', 'r').look, a); R.submit('p', 'r', 70, line, b); assert.equal(R.get('p', 'r').look, a, 'a slower one changes nothing'); R.submit('p', 'r', 50, line, b); assert.equal(R.get('p', 'r').look, b); R.submit('p', 'q', 50, line); assert.ok(!('look' in R.get('p', 'q')));
  assert.equal(ghostName({ rival: { name: 'Alpha' }, ghostData: line }), 'Alpha'); assert.equal(ghostName({ rival: { name: '' } }), 'Rival'); assert.equal(ghostName({ ghostData: line }), GHOST.OWN); assert.equal(ghostName({}), '');
});
test('a ghost is drawn whole: after the trail under it, first how near it is, then its colours', async () => {
  const { buildRider, disposeRider, poseRider, GHOSTLY } = await import('../src/model.js'), g = buildRider({ ghost: true, frameColor: '#ff0000', jersey: '#00ff00', you: '204115' }), seen = [], twins = [];
  g.traverse((o) => { if (o.isMesh && o.material.visible) (o.name === 'ghost depth' ? twins : seen).push(o); }); const own = seen.filter((o) => o.material.transparent); assert.ok(own.length >= 6 && twins.length === own.length, `${own.length} ${twins.length}`);
  for (const t of twins) { const o = own.find((q) => q.geometry === t.geometry && q.parent === t.parent && q.material.onBeforeCompile === t.material.onBeforeCompile); assert.ok(o, 'the same shape, bent by the same shader'); assert.ok(!t.material.colorWrite && t.material.depthWrite && o.material.colorWrite && !o.material.depthWrite && t.material.transparent, 'in one queue, one after the other'); assert.ok(t.renderOrder < o.renderOrder && t.renderOrder > 2.1 && o.renderOrder < 2.5, 'over trails, roads, tracks and lines, under dust and rain'); assert.equal(t.material.customProgramCacheKey(), o.material.customProgramCacheKey(), 'no program more'); if (o.isSkinnedMesh) assert.ok(t.skeleton === o.skeleton && t.bindMatrix.equals(o.bindMatrix)); assert.ok(o.material.opacity === GHOSTLY.THERE); }
  poseRider(g, { wheel: 1, crank: 2, lean: 0.2, wind: 8 }); disposeRider(g); const r = buildRider({}); let n = 0; r.traverse((o) => { if (o.name === 'ghost depth') n++; }); assert.equal(n, 0, 'none on a rider of flesh and blood'); disposeRider(r);
});
