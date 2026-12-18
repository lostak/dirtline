// Rocks and roots on trails (src/detail.js): how technical a trail is from its OSM tags, where items go,
// how tall they are to the bike, and the index physics reads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trailTech, planTrail, planDetail, itemHeight, DetailIndex } from '../src/detail.js';
import { TestTerrain } from '../src/terrain.js';

const line = (tags = {}, extra = {}) => ({ id: 'way/' + JSON.stringify(tags).length + (extra.name || ''), kind: 'mtb', width: 1.3, diff: -1, name: '', tags, pts: [{ x: 0, z: 0 }, { x: 400, z: 0 }, { x: 800, z: 300 }], len: 900, ...extra });
const per100 = (t) => planTrail(t).length / (t.len / 100);

test('trailTech reads mtb:scale first, then difficulty, then the kind; surface and flow lines adjust it', () => {
  assert.equal(trailTech(line({ 'mtb:scale': '0' })), 0.05);
  assert.equal(trailTech(line({ 'mtb:scale': '2' })), 0.5);
  assert.equal(trailTech(line({ 'mtb:scale:dh': '4', 'mtb:scale': '1' })), 0.9, 'the DH scale wins');
  assert.equal(trailTech(line({}, { diff: 3 })), 0.7);
  assert.equal(trailTech(line({}, { kind: 'path' })), 0.3);
  assert.equal(trailTech(line({ 'mtb:scale': '2', surface: 'rock' })), 0.8);
  assert.equal(trailTech(line({ 'mtb:scale': '2', surface: 'roots' })), 0.7);
  assert.ok(Math.abs(trailTech(line({ 'mtb:scale': '2', surface: 'gravel' })) - 0.175) < 1e-9);
  assert.equal(trailTech(line({ 'mtb:scale': '2' }, { name: 'Lower Flow' })), 0.25, 'flow lines are groomed');
  assert.equal(trailTech(line({ 'mtb:scale': '5' }, { kind: 'track' })), 0.2, 'fire roads stay smooth');
  assert.equal(trailTech(line({ 'mtb:scale': '6', surface: 'rock' })), 1);
});

test('smooth trails stay smooth; harder trails carry more rock and root, at believable rates', () => {
  assert.equal(planTrail(line({ 'mtb:scale': '0', surface: 'gravel' })).length, 0, 'a gravel green trail: nothing');
  const easy = per100(line({ 'mtb:scale': '1' })), mid = per100(line({ 'mtb:scale': '2' })), hard = per100(line({ 'mtb:scale': '4' }));
  assert.ok(easy < mid && mid < hard, `per 100 m: ${easy}, ${mid}, ${hard}`);
  assert.ok(hard > 25 && hard < 120, `an expert trail: ${hard} items per 100 m`);
  assert.ok(easy < 15, `an easy trail: ${easy} items per 100 m`);
  // the same trail always gets the same rocks
  assert.deepEqual(planTrail(line({ 'mtb:scale': '3' })), planTrail(line({ 'mtb:scale': '3' })));
});

test('items sit on the tread; roots cross it at an angle; rocks are sized for a bike to ride over', () => {
  const t = line({ 'mtb:scale': '4' }), items = planTrail(t);
  const half = t.width / 2;
  for (const it of items) {
    // distance from the centre line (first leg runs along x, second along (400, 300))
    const d = it.x <= 400 ? Math.abs(it.z) : Math.abs(-0.6 * (it.x - 400) + 0.8 * it.z);
    if (it.kind === 'rock') {
      assert.ok(d <= half + 0.15 + 1e-6, `rock ${d} m off the centre line`);
      assert.ok(it.r >= 0.09 && it.r <= 0.5 && it.h > 0 && it.h <= it.r * 0.65, `rock r ${it.r} h ${it.h}`);
    } else {
      assert.ok(d <= half * 0.3 + 1e-6, `root centre ${d} m off`);
      const dir = it.x <= 400 ? [1, 0] : [0.8, 0.6];
      const along = Math.abs(it.dx * dir[0] + it.dz * dir[1]);
      assert.ok(along <= Math.sin(0.6) + 1e-6, `root within 35° of square to the trail: ${along}`);
      assert.ok(it.len >= t.width + 0.8 && it.th >= 0.045 && it.th <= 0.12);
    }
  }
  assert.ok(items.some((i) => i.kind === 'rock') && items.some((i) => i.kind === 'root'));
  // surface=roots: mostly roots; surface=rock: mostly rocks
  const kinds = (tags) => { const a = planTrail(line(tags)); return a.filter((i) => i.kind === 'root').length / a.length; };
  assert.ok(kinds({ 'mtb:scale': '3', surface: 'roots' }) > 0.6);
  assert.ok(kinds({ 'mtb:scale': '3', surface: 'rock' }) < 0.3);
});

test('nothing on jumps or berms', () => {
  const avoid = (x) => x > 100 && x < 200;
  for (const it of planTrail(line({ 'mtb:scale': '4' }), avoid)) assert.ok(!avoid(it.x));
});

test('itemHeight: a rock is h tall at its centre and nothing at its edge; a root th tall on its axis', () => {
  const rock = { kind: 'rock', x: 5, z: 5, r: 0.3, h: 0.15 };
  assert.equal(itemHeight(rock, 5, 5), 0.15);
  assert.ok(itemHeight(rock, 5.3, 5) < 1e-12);
  assert.ok(itemHeight(rock, 5.15, 5) > 0.04 && itemHeight(rock, 5.15, 5) < 0.15);
  const root = { kind: 'root', x: 0, z: 0, dx: 0, dz: 1, len: 2.4, th: 0.08 };
  assert.equal(itemHeight(root, 0, 0), 0.08);
  assert.equal(itemHeight(root, 0.08 * 1.3, 0), 0, 'nothing past its width');
  assert.equal(itemHeight(root, 0, 1.25), 0, 'nothing past its end');
  assert.ok(Math.abs(itemHeight(root, 0, 1.0) - 0.08 * 0.5) < 1e-9, 'tapers into the soil over its last 0.4 m');
});

test('DetailIndex: height is the tallest item there; near() finds exactly the items within R', () => {
  const items = planDetail([line({ 'mtb:scale': '4' }), line({ 'mtb:scale': '3' }, { name: 'b', pts: [{ x: 50, z: -100 }, { x: 60, z: 200 }], len: 300 })], () => false);
  const idx = new DetailIndex(items);
  for (let x = 40; x < 80; x += 0.07) for (let z = -2; z < 2; z += 0.09) {
    let h = 0; for (const it of items) h = Math.max(h, itemHeight(it, x, z));
    assert.equal(idx.height(x, z), h);
  }
  const near = idx.near(120, 0, 20), want = items.filter((it) => Math.hypot(it.x - 120, it.z) < 20);
  assert.equal(near.length, want.length); assert.ok(want.length > 3);
});

test('the bike rides over them: Terrain.height = tread + rock', () => {
  const T = new TestTerrain(() => 100);
  const rock = { kind: 'rock', x: 0, z: 0, r: 0.3, h: 0.12 };
  T.detail = new DetailIndex([rock]);
  assert.ok(Math.abs(T.height(0, 0) - 100.12) < 1e-12);
  assert.equal(T.base(0, 0), 100, 'base() is the ground without rocks (what the ribbon and rocks are drawn on)');
});

test('DetailIndex.drop: dropped rocks and roots no longer raise the ground; the rest stay, cells tidy', async () => {
  const { DetailIndex } = await import('../src/detail.js');
  const a = { kind: 'rock', x: 0, z: 0, r: 0.4, h: 0.2 }, b = { kind: 'rock', x: 3, z: 0, r: 0.4, h: 0.2 }, c = { kind: 'root', x: 10, z: 0, dx: 1, dz: 0, len: 2, th: 0.06 };
  const D = new DetailIndex([a, b, c]);
  assert.ok(D.height(0, 0) > 0.19 && D.height(10, 0) > 0.05);
  D.drop([a, c]);
  assert.equal(D.height(0, 0), 0); assert.equal(D.height(10, 0), 0);
  assert.ok(Math.abs(D.height(3, 0) - 0.2) < 1e-9, 'others untouched');
  assert.deepEqual(D.items, [b]); assert.deepEqual(D.near(0, 0, 20), [b]);
  for (const arr of D.map.values()) assert.ok(arr.length > 0, 'no empty cells left behind');
});
