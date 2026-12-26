// The hotels, cafés, shops and churches of the map in their real houses (src/trades.js), and what they look like: the names over the
// doors, awnings (src/shopfront.js), church towers (src/buildings.js), tables outside (src/base.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { TRADE, houseAt, kindOf, placeTrades, signName, tradesFromTile, wallFor, windOf } from '../src/trades.js';
import { BOARD, Boards, LOOKS, awningOf, balconyOver, boardMaterial, boardShape, boardSpot, firstDeck, lookOf, paintBoard, shines, lampOn, NIGHT } from '../src/shopfront.js';
import { buildingMesh, mesh, piece } from '../src/buildings.js';
import { dress } from '../src/house-dress.js';
import { BAY } from '../src/facade-paint.js';
import { WARE } from '../src/ware-paint.js';
import { PLACES, placeAt } from '../src/house-style.js';
import { TERRACE, Bases, planTerraces } from '../src/base.js';
import { ringArea } from '../src/water.js';
import { makeFrame, lonToPx, latToPx } from '../src/geo.js';

const ALPS = placeAt(46.5, 10.1), inn = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [a, b] = r[i], [d, e] = r[j]; if ((b > z) !== (e > z) && x < (d - a) * (z - b) / (e - b) + a) c = !c; } return c; };
const box = (id, x, z, w, d, h = 9, turn = false) => { const o = [[x, z], [x + w, z], [x + w, z + d], [x, z + d]]; return { id, outer: turn ? o.reverse() : o, holes: [], known: true, colour: null, h }; };
const finder = (houses) => (x, z) => houses.find((b) => inn(b.outer, x, z)) || null, south = (x, z) => z > 20 && z < 26;   // a street along z = 23
const trade = (kind, name, x, z, sub = '') => ({ kind, name, x, z, sub });
const built = (b, place = ALPS, base = 100, low = null) => { buildingMesh(b, base, mesh(), place, low); return b; };
// every sort of house with a sign: all the regions, many sizes, both ways round, on a slope
function* village() {
  for (const place of PLACES) for (let id = 1; id < 40; id++) for (const kind of ['inn', 'food', 'bike', 'shop']) {
    const w = 6 + (id * 7) % 23, d = 7 + (id * 5) % 12, b = box(id * 97, 0, 0, w, d, [2.7, 3.2, 5.4, 9, 14][id % 5], id & 1); placeTrades([trade(kind, 'Haus ' + id, w / 2, d - 1)], finder([b]), (x, z) => z > d + 5 && z < d + 11); assert.equal(b.trades.length, 1);
    yield { b: built(b, place, 100, id % 3 ? null : b.outer.map((p) => 100 + p[1] * 0.3)), w, d, t: b.trades[0], place };
  }
}

test('what a dot on the map is: beds, food, bikes, shops, a church; car parks and letter boxes are nothing', () => {
  for (const [c, s, k] of [['lodging', 'hotel', 'inn'], ['lodging', 'camp_site', null], ['restaurant', 'restaurant', 'food'], ['cafe', 'cafe', 'food'], ['bar', 'bar', 'food'], ['bakery', 'bakery', 'food'], ['shop', 'sports', 'bike'], ['shop', 'bicycle', 'bike'], ['bicycle', '', 'bike'], ['shop', 'clothes', 'shop'], ['grocery', 'supermarket', 'shop'], ['bank', 'bank', 'shop'], ['place_of_worship', 'christian', 'church'], ['place_of_worship', 'muslim', null], ['parking', 'parking', null], ['post', 'post_box', null], ['bus', 'bus_stop', null]]) assert.equal(kindOf(c, s), k, `${c}/${s}`);
  assert.equal(signName({ name: 'Bäckerei Müller GmbH' }), 'Bäckerei Müller'); assert.equal(signName({ name: 'Evo (Whistler)' }), 'Evo'); assert.equal(signName({ name: 'カフェ', 'name:latin': 'Kafe' }), 'Kafe'); assert.equal(signName({ name: 'カフェ' }), null); assert.equal(signName({}), null);
  const long = signName({ name: 'The Very Long Name of a Restaurant Nobody Reads' }); assert.ok(long.length <= TRADE.LETTERS && 'The Very Long Name of a Restaurant Nobody Reads'.startsWith(long + ' '), long);
});

test('read from the tile at its true place; a dot in the rim belongs to the next tile', () => {
  const lat = 46.53, lon = 10.13, z = 14, frame = makeFrame(lat, lon), tx = Math.floor(lonToPx(lon, z) / 256), ty = Math.floor(latToPx(lat, z) / 256), dot = (x, y, tags) => ({ type: 1, geom: [[[x, y]]], tags });
  const u = (lonToPx(lon, z) / 256 - tx) * 4096, v = (latToPx(lat, z) / 256 - ty) * 4096, l = tradesFromTile({ poi: { extent: 4096, features: [dot(u, v, { class: 'cafe', subclass: 'cafe', name: 'Hier' }), dot(-5, 40, { class: 'cafe', name: 'Dort' }), dot(9, 9, { class: 'cafe' }), dot(50, 50, { class: 'place_of_worship', subclass: 'christian' })] } }, z, tx, ty, frame);
  assert.deepEqual(l.map((t) => [t.kind, t.name]), [['food', 'Hier'], ['church', null]]); assert.ok(Math.hypot(l[0].x, l[0].z) < 0.01, 'the middle of the park'); assert.deepEqual(tradesFromTile({}, z, tx, ty, frame), []);
});

test('each finds the house it is in or next to, and the wall to the street; none looks into a neighbour', () => {
  const a = box(1, 0, 0, 20, 18), b = box(2, 21, 0, 20, 18, 9, true), at = finder([a, b]); assert.equal(houseAt(at, 5, 5), a); assert.equal(houseAt(at, 5, 24), a); assert.equal(houseAt(at, 5, 60), null);
  for (const h of [a, b]) { const r = windOf(h), i = wallFor(h, h.outer[0][0] < 10 ? 12 : 30, 14, at, south), p = r[i], q = r[(i + 1) % 4]; assert.ok(p[1] === 18 && q[1] === 18, 'the wall to the street'); assert.ok(ringArea(r) <= 0); }
  const only = wallFor(a, 19.5, 9, at, () => false), r = windOf(a); assert.ok(!(r[only][0] === 20 && r[(only + 1) % 4][0] === 20), 'not the wall a metre from the neighbour');
});

test('shops of one house hang side by side in the order they lie in, never over one another, one of each name; a church has no board', () => {
  const b = box(5, 0, 0, 20, 18), l = [trade('shop', 'C', 17, 16), trade('food', 'A', 2, 16), trade('bike', 'B', 9, 16), trade('food', 'a', 3, 16)], n = placeTrades(l, finder([b]), south); assert.equal(n, 3); assert.equal(b.trades.length, 3);
  const r = windOf(b), at = (t) => { const p = r[t.i], q = r[(t.i + 1) % 4], L = Math.hypot(q[0] - p[0], q[1] - p[1]); return p[0] + (q[0] - p[0]) / L * (L / 2 + t.s); }, s = [...b.trades].sort((p, q) => at(p) - at(q)); assert.deepEqual(s.map((t) => t.name), ['A', 'B', 'C']);
  for (let i = 0; i < 3; i++) { assert.ok(at(s[i]) - s[i].w / 2 > 0 && at(s[i]) + s[i].w / 2 < 20); if (i) assert.ok(at(s[i]) - s[i].w / 2 > at(s[i - 1]) + s[i - 1].w / 2 + 0.3); assert.equal(s[i].i, b.wall); }
  const many = box(6, 0, 0, 12, 18); placeTrades(Array.from({ length: 9 }, (_, i) => trade('shop', 'S' + i, 1 + i, 17)), finder([many]), south); assert.equal(many.trades.length, Math.floor(12 / TRADE.ROOM));
  const again = box(5, 0, 0, 20, 18); placeTrades([...l].reverse(), finder([again]), south); assert.deepEqual(again.trades.map((t) => [t.name, t.s]).sort(), b.trades.map((t) => [t.name, t.s]).sort(), 'whatever order the tiles come in');
  const c = box(7, 0, 0, 12, 18); placeTrades([trade('church', 'St. X', 6, 6), trade('shop', 'Kiosk', 6, 7)], finder([c]), south); assert.ok(c.church && !c.trades);
});

test('every board: flat to its wall and off it, above your head, clear of the balcony and the eaves, no higher than the roof; an awning under it', () => {
  let rail = 0, cloth = 0, wall = 0; for (const { b, d, w, t, place } of village()) {
    const s = boardSpot(b, t), why = `${place.name} ${b.id} ${t.kind} ${b.roof} ${JSON.stringify(s)}`; assert.ok(s.nx === 0 && s.nz === 1 && s.z > d && s.z < d + 3.1, why); assert.ok(s.x - s.w / 2 > -1e-6 && s.x + s.w / 2 < w + 1e-6, why); assert.equal(s.h, BOARD.HIGH[t.kind]);
    const D = balconyOver(b, t.i); assert.equal(D > 0, firstDeck(b) === 1); assert.equal(s.rail, s.z - d > 0.2, why); if (s.rail) rail++; else wall++;
    if (D) { assert.ok(Math.abs(s.z - d - D) < 0.2 && s.y - s.h / 2 > b.base + b.style.floor - 0.35, why); }
    const deep = b.style.eave * b.style.pitch; if (!s.rail && b.roof !== 'flat' && b.roof !== 'gable') assert.ok(s.y + s.h / 2 < b.top - deep + 1e-6, 'under the eaves: ' + why); assert.ok(s.y - s.h / 2 < b.roofY, why);
    if (b.h > 3.3 && !(b.low && Math.max(...b.low) > b.base + 1)) assert.ok(s.y - s.h / 2 >= b.base + 1.95, 'over your head: ' + why);
    const a = awningOf(b, t, s); if (a) { cloth++; assert.ok(!s.rail && t.kind !== 'inn' && a.y < s.y - s.h / 2 && a.y - BOARD.AWNING.DROP - BOARD.AWNING.HEM > s.low + 1.7 && a.half < w / 2 + 0.5, why); }
  }
  assert.ok(rail > 50 && wall > 200 && cloth > 80, `${rail} on rails, ${wall} on walls, ${cloth} awnings`);
});

test('shops have shop windows, cafés theirs, hotels neither; the balconies start where the board ends', () => {
  for (const [kind, ware] of [['food', WARE.TABLES], ['bike', WARE.BIKES], ['inn', null]]) { const b = box(33, 0, 0, 16, 18), M = mesh(); placeTrades([trade(kind, 'Haus', 8, 17)], finder([b]), south); buildingMesh(b, 100, M, ALPS); const shop = new Set(); for (let o = 0; o < M.sty.length; o += 4) if (M.sty[o + 3] >= BAY.SHOP) { shop.add(M.sty[o + 3] - BAY.SHOP); assert.equal(M.win[o + 1] % 16, BAY.ENTRY); assert.ok(Math.abs(M.pos[o / 4 * 3 + 2] - 18) < 1e-9, 'on that wall alone'); } assert.deepEqual([...shop], ware === null ? [] : [ware]); }
  let two = 0; for (const { b } of village()) if (firstDeck(b) === 2) { two++; const M = mesh(); dress(b, M, piece); for (let i = 0; i < M.pos.length; i += 3) assert.ok(!(M.pos[i + 2] > Math.max(...b.outer.map((p) => p[1])) + 0.5 && M.pos[i + 1] > b.base + b.style.floor + BOARD.HIGH.inn && M.pos[i + 1] < b.base + 2 * b.style.floor - 0.3 && b.roof !== 'gable' && b.top > b.base + 3 * b.style.floor), 'nothing hangs before the first floor'); } assert.ok(two > 20, String(two));
});

test('a church has a tower inside its walls that ends in a cross, higher than its roof; all its faces look out', () => {
  for (const [w, d] of [[12, 30], [30, 12], [9, 11], [16, 40]]) for (const turn of [false, true]) {
    const b = box(71, 0, 0, w, d, 9, turn); b.church = true; const M = mesh(); buildingMesh(b, 100, M, ALPS); assert.ok(b.tip, `${w}x${d}`); assert.ok(inn(b.outer, b.tip[0], b.tip[2]) && b.tip[1] > b.wings[0].ridge + 1.5, 'over the ridge'); const M0 = M.pos.length; dress(b, M, piece); let top = -Infinity; for (let i = M0 + 1; i < M.pos.length; i += 3) top = Math.max(top, M.pos[i]); assert.ok(top > b.tip[1] + 1.2, 'the cross');
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(M.pos.slice(0, M0), 3)); const mm = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), ray = new THREE.Raycaster();
    for (let k = 0; k < 24; k++) for (const y of [b.tip[1] - 0.5, b.tip[1] - 3, b.wings[0].ridge + 0.7]) { const a = k * Math.PI / 12, o = new THREE.Vector3(b.tip[0] + Math.cos(a) * 60, y, b.tip[2] + Math.sin(a) * 60), dir = new THREE.Vector3(b.tip[0], y, b.tip[2]).sub(o).normalize(); ray.set(o, dir); const h = ray.intersectObject(mm)[0]; assert.ok(h && h.face.normal.dot(dir) < 0, 'a face that looks at you'); }
  }
  const plain = box(71, 0, 0, 12, 30); buildingMesh(plain, 100, mesh(), ALPS); assert.ok(!plain.tip);
});

const calls = [], ctx = () => new Proxy({ getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(200) }), measureText: (s) => ({ width: s.length * 14 }) }, { get: (t, k) => (k in t ? t[k] : (...a) => calls.push([k, ...a])), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document ||= {}; globalThis.document.createElement = () => { const c = ctx(); return { getContext: () => c }; };
test('painted: the whole name inside the board, letters that stand out from it', () => {
  const lum = (c) => { const n = parseInt(c.slice(1), 16); return (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255; }; for (const k in LOOKS) for (const [board, ink] of LOOKS[k]) assert.ok(Math.abs(lum(board) - lum(ink)) > 0.3, `${k} ${board} ${ink}`);
  for (const [kind, w] of [['inn', 9.5], ['food', 3], ['bike', 2.2], ['shop', 7]]) { calls.length = 0; const g = document.createElement().getContext(), t = { kind, name: 'Zum goldenen Ochsen', id: 12345 }; paintBoard(g, t, w, BOARD.HIGH[kind]); const said = calls.filter((c) => c[0] === 'fillText'); assert.equal(said.length, 1); assert.equal(said[0][1].toLowerCase(), 'zum goldenen ochsen'); const X = BOARD.PX[1] * w / BOARD.HIGH[kind]; assert.ok(said[0][4] <= X - 30 && said[0][2] + said[0][4] / 2 <= X - 10); }
  assert.deepEqual(lookOf({ kind: 'inn', id: 9 }), lookOf({ kind: 'inn', id: 9 }));
});

test('put up near you, the nearest first, one painted a frame, let go of when you leave; the board stands where its spot is', () => {
  const root = new THREE.Group(), B = new Boards(root), list = []; for (let i = 0; i < 60; i++) { const b = box(i + 1, i * 14, 0, 10, 8); placeTrades([trade('shop', 'Shop ' + i, i * 14 + 5, 7)], finder([b]), (x, z) => z > 12); list.push(built(b)); }
  B.set(list); assert.equal(B.at.length, 60); B.update(0, 20); assert.ok(B.want.length > 5 && B.want.length <= BOARD.N.low); assert.equal(B.want[0].t.name, 'Shop 0'); const n = B.want.length; let frames = 0; while (B.want.length) { const up = B.up.size; B.tick(); assert.ok(B.up.size <= up + 1); frames++; } assert.ok(frames >= n && frames <= n + 1); assert.equal(B.im.count, n); assert.equal(new Set(B.up.values()).size, n, 'a layer each'); assert.deepEqual(root.children.map((o) => [o.name, o.count, o.material.visible]), [['boards', n, true], ['board halos', n, false]], 'one draw call, and one more on Low after dark');
  const m = new THREE.Matrix4(), p = new THREE.Vector3(); let i = 0; for (const [o, layer] of B.up) { B.im.getMatrixAt(i, m); assert.equal(B.layer.array[i++], layer + (shines(o.t) ? 0.5 : 0)); p.set(0, 0, 0).applyMatrix4(m); assert.ok(Math.hypot(p.x - o.spot.x, p.y - o.spot.y, p.z - o.spot.z) < 0.05); p.set(0.5, 0, 0).applyMatrix4(m); assert.ok(Math.abs(p.x - o.spot.x - o.spot.ux * o.spot.w / 2) < 1e-4); assert.ok(m.determinant() > 0, 'its front is its front'); }
  B.update(59 * 14, 20); assert.ok([...B.up.keys()].every((o) => o.x > 59 * 14 - 160)); while (B.want.length) B.tick(); assert.ok(B.up.size <= BOARD.N.low && B.up.size > 5); B.update(1e5, 0); assert.equal(B.up.size, 0); assert.equal(B.im.count, 0); assert.equal(B.free.length, BOARD.N.low); B.setQuality('high'); B.update(0, 20); assert.ok(B.want.length > n); B.clear(); B.update(0, 20); assert.equal(root.children.length, 0);
});

test('the board\'s faces look out, and its shader\'s hooks land in three.js Lambert', () => {
  const g = boardShape(), p = g.attributes.position, n = g.attributes.normal, ix = g.index.array, v = (i) => new THREE.Vector3().fromBufferAttribute(p, i); for (let i = 0; i < ix.length; i += 3) { const [a, b, c] = [v(ix[i]), v(ix[i + 1]), v(ix[i + 2])], q = b.sub(a).cross(c.sub(a)); assert.ok(q.dot(new THREE.Vector3().fromBufferAttribute(n, ix[i])) > 0, `face ${i / 3}`); }
  const m = boardMaterial(new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1)), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; m.onBeforeCompile(sh); assert.ok(sh.uniforms.boards && sh.uniforms.uLit); for (const s of ['vLayer = layer', 'attribute float layer']) assert.ok(sh.vertexShader.includes(s)); for (const s of ['texture(boards', 'totalEmissiveRadiance += painted']) assert.ok(sh.fragmentShader.includes(s), s);
});

test('tables outside: before cafés only, clear of the wall and of one another, none where there is no room; the same for everybody; solid', () => {
  const houses = []; for (let i = 0; i < 12; i++) { const b = box(i + 1, i * 22, 0, 18, 10); placeTrades([trade(i % 3 ? 'food' : 'shop', 'Nr ' + i, i * 22 + 9, 9)], finder([b]), (x, z) => z > 16); houses.push(built(b)); }
  const spot = (b, t) => { const s = boardSpot(b, t); return { ...s, z: 10 }; }, l = planTerraces(houses, spot, () => true), all = l.flatMap((c) => c.spots); assert.equal(all.length, 8 * TERRACE.MOST); for (const o of all) { assert.ok(Math.abs(o.z - 10 - TERRACE.OUT) < 1e-9 && Math.floor(o.x / 22) % 3 && o.x > 0); for (const q of all) assert.ok(q === o || Math.hypot(q.x - o.x, q.z - o.z) > 2 * TERRACE.R); } assert.deepEqual(planTerraces(houses, spot, () => true), l); assert.equal(planTerraces(houses, spot, () => false).length, 0);
  for (const c of l) for (const o of c.spots) assert.ok(Math.abs(o.x - c.x) <= TERRACE.CELL / 2 && Math.abs(o.z - c.z) <= TERRACE.CELL / 2);
  const root = new THREE.Group(); let there = false; const B = new Bases(root, { ground: () => (there ? 50 : null), free: () => true, yard: () => assert.fail('no gravel here') }); B.terraces(l); B.update(30, 13); assert.equal(B.list.length, 0, 'waits for the ground'); there = true; B.update(30, 13); assert.ok(B.list.length >= 2); for (let i = 0; i < 60; i++) { B.update(30, 13); B.tick(); } assert.ok(root.children.length >= 2);
  const o = l[0].spots[0]; assert.equal(B.hit(o.x, 50.5, o.z), 'a café table'); assert.equal(B.hit(o.x, 52, o.z), null); assert.equal(B.hit(o.x, 50.5, o.z + 2), null); B.update(5000, 0); assert.equal(root.children.length, 0); B.terraces([]); assert.equal(B.list.length, 0); assert.equal(B.hit(o.x, 50.5, o.z), null);
});

test('at night pale letters shine on a dark board, and a pale board has lamps over it: light enough to read, never a white slab', () => {
  const lin = (hex) => { const n = parseInt(hex.slice(1), 16), c = (v) => (v / 255) ** 2.2; return Math.max(c(n >> 16), c((n >> 8) & 255)); }, step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, light = (c) => c * (NIGHT.BACK + (NIGHT.LETTER - NIGHT.BACK) * step(...NIGHT.PALE, c));
  let glow = 0, pale = 0;
  for (const kind in LOOKS) for (let id = 1; id < 90; id++) {
    const t = { kind, id }, [board, ink] = lookOf(t), a = lin(board), b = lin(ink);
    if (shines(t)) { glow++; assert.ok(light(b) > 0.25 && light(b) > light(a) * 2.5, `${board} ${ink}: ${light(b).toFixed(2)} on ${light(a).toFixed(2)}`); } else { pale++; assert.ok(a > b, `${board} ${ink}`); }
  }
  assert.ok(glow > 100 && pale > 20);
  for (const w of [2.2, 4, 7.5, 9.5]) { let hi = 0, lo = 9, bright = 0, was = 0, up = false, top = 0, foot = 0; const n = Math.max(1, Math.round(w / NIGHT.EVERY));
    for (let i = 0; i < 400; i++) { const v = lampOn(i / 400, 0.9, w); hi = Math.max(hi, v); lo = Math.min(lo, v); if (v > was) up = true; else if (up) { bright++; up = false; } was = v; top += v; foot += lampOn(i / 400, 0.1, w); }
    assert.ok(top > foot * 1.3, 'brightest under the lamps');
    assert.equal(bright, n, `${w} m: ${bright} pools`); assert.ok(hi <= NIGHT.REST + NIGHT.POOL && hi < 0.6 && lo > 0.08, `${w} m: ${lo.toFixed(2)} to ${hi.toFixed(2)}`); }
});
