// How houses look, by the numbers: the paint they wear (src/facade-paint.js), the way each part of the world builds (src/house-style.js)
// and what they have on up close (src/house-dress.js).
import { WARE } from '../src/ware-paint.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { COAT, BAY, paintCoats, paintBays, coatSteps, baySteps } from '../src/facade-paint.js';
import { PLACES, placeAt, houseStyle, lot, HUT, HALL } from '../src/house-style.js';
import { buildingMesh, mesh, piece, facadeGeometry } from '../src/buildings.js';
import { dress, HouseDress, DRESS } from '../src/house-dress.js';
import { onRoof } from '../src/rooftop.js';
import * as THREE from '../vendor/three.module.min.js';

const N = 128, coats = paintCoats(N), bays = paintBays(N);
test('every coat keeps the wall its colour (it averages a half), and tiles without a seam', () => {
  for (let l = 0; l < COAT.COUNT; l++) {
    const at = (i, j) => coats[(l * N * N + ((j + N) % N) * N + ((i + N) % N)) * 2]; let s = 0, edge = 0, inside = 0; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) s += at(i, j);
    assert.ok(Math.abs(s / N / N - 127.5) < 4, `coat ${l} averages ${(s / N / N).toFixed(1)}`);
    // the step from the last column (row) to the first is no bigger than the biggest between any two neighbours inside
    const step = (f) => { let t = 0; for (let k = 0; k < N; k++) t += f(k); return t / N; }, col = (i) => step((k) => Math.abs(at(i, k) - at(i - 1, k))), row = (j) => step((k) => Math.abs(at(k, j) - at(k, j - 1)));
    for (const g of [col, row]) { edge = g(0); inside = 0; for (let k = 1; k < N; k++) inside = Math.max(inside, g(k)); assert.ok(edge <= inside * 1.25 + 2, `coat ${l}: ${edge.toFixed(1)} over the edge, ${inside.toFixed(1)} inside`); }
  }
});

test('every bay is plain wall at its edges, and holds the glass and the doors it should', () => {
  const share = (l, ch, from = 0, to = 1) => { let s = 0, n = 0; for (let j = Math.floor(from * N); j < to * N; j++) for (let i = 0; i < N; i++) { s += bays[(l * N * N + j * N + i) * 4 + ch] / 255; n++; } return s / n * BAY.W * BAY.H * (to - from); };   // m2
  for (let l = 0; l < BAY.COUNT; l++) for (let k = 0; k < N; k++) for (const [i, j] of [[0, k], [N - 1, k], [k, N - 1]]) { const o = (l * N * N + j * N + i) * 4; assert.equal(bays[o + 3], 0, `bay ${l} runs over its edge`); assert.ok(Math.abs(bays[o] - 127.5) < (l === BAY.SHOP || l === BAY.ENTRY ? 30 : 2), 'nor its shade'); }
  const glass = (l) => share(l, 1); for (const l of [BAY.SHUTTERS, BAY.CASEMENT, BAY.FRENCH, BAY.PAIR, BAY.PICTURE, BAY.SASH]) assert.ok(glass(l) > 0.6 && glass(l) < 3.4, `window ${l}: ${glass(l).toFixed(2)} m2`);
  assert.ok(glass(BAY.PICTURE) > 1.7 * glass(BAY.SASH) && glass(BAY.SMALL) < 0.5 && glass(BAY.BARN) < 0.1 && glass(BAY.SHOP) > 3 && glass(BAY.ENTRY) > 2.5 && glass(BAY.ENTRY) < glass(BAY.SHOP));
  assert.ok(share(BAY.SHUTTERS, 2) > 1 && share(BAY.DOOR, 2) > 1.4 && share(BAY.BARN, 2) > 4 && share(BAY.CASEMENT, 2) < 0.05, 'shutters and doors in the second colour');
  assert.ok(share(BAY.DOOR, 3, 0, 0.1) > 0.2 && share(BAY.CASEMENT, 3, 0, 0.2) < 0.01, 'a door starts at the floor, a window does not');
});

test('front doors: four kinds, each a door for a person in the house\'s second colour, with something to see on it; each country has its own mix', () => {
  const at = (l, x, y) => { const o = (l * N * N + Math.floor(y / BAY.H * N) * N + Math.floor((x / BAY.W + 0.5) * N)) * 4; return [0, 1, 2, 3].map((k) => bays[o + k] / 255); }, looks = [];
  for (const l of [BAY.DOOR, BAY.PLANK, BAY.PANEL, BAY.GLAZED]) {
    let own = 0, glass = 0, n = 0, s = 0, q = 0, seen = ''; for (let x = -0.49; x < 0.5; x += 0.02) for (let y = 0.1; y < 2.05; y += 0.02) { const [r, g, b, a] = at(l, x, y); n++; assert.ok(a > 0.99, 'no hole in it'); if (g > 0.5) glass++; else if (b > 0.5) { own++; s += r; q += r * r; } seen += g > 0.5 ? 'g' : r > 0.45 ? '1' : '0'; }
    assert.ok(own / n > 0.7 && own / n < 0.995, `door ${l}: ${(own / n).toFixed(2)} its own colour`); assert.ok(glass / n < 0.27); assert.ok(Math.sqrt(q / own - (s / own) ** 2) > 0.04, `door ${l} is flat`); looks.push(seen);
    for (const x of [-0.9, 0.7]) assert.ok(at(l, x, 1.2)[3] < 0.05, 'and the wall beside it is wall'); assert.ok(at(l, 0.92, 1.93)[0] > 0.6, 'a lamp');
  }
  for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) { let d = 0; for (let k = 0; k < looks[i].length; k++) if (looks[i][k] !== looks[j][k]) d++; assert.ok(d / looks[i].length > 0.1, `${i} looks like ${j}`); }
  // how many of which
  const mix = (name) => { const p = PLACES.find((q) => q.name === name), c = {}; for (let i = 0; i < 3000; i++) { const S = houseStyle(p, i * 4099 + 5, 120, 5.7); assert.ok(S.door >= BAY.DOOR && S.door <= BAY.GLAZED, 'below the garage, or its windows go'); c[S.door] = (c[S.door] || 0) + 1 / 3000; } return (k) => c[k] || 0; };
  const alps = mix('alps'), east = mix('east'), west = mix('west'); assert.ok(alps(BAY.PLANK) > 0.6 && alps(BAY.PANEL) === 0); assert.ok(east(BAY.PANEL) > 0.6 && east(BAY.GLAZED) === 0); assert.ok(west(BAY.GLAZED) > 0.25 && west(BAY.PLANK) > 0.2);
  assert.ok(BAY.COUNT <= 16, 'the wall says which in four bits'); for (const p of PLACES) assert.ok((p.doors || []).reduce((t, d) => t + d[1], 0) <= 10, p.name);
});

test('painted in pieces in the worker: the same picture, and a pause at every layer', () => {
  let n = 0, r; for (const it = coatSteps(32); !(r = it.next()).done;) n++; assert.equal(n, COAT.COUNT); assert.deepEqual(r.value, paintCoats(32)); n = 0; for (const it = baySteps(32); !(r = it.next()).done;) n++; assert.equal(n, BAY.COUNT + WARE.COUNT);
});

test('each park builds the way its country does', () => {
  const want = { stellenbosch: 'cape', smithfield: 'south', christchurch: 'south', dyfi: 'highlands', durango: 'desert', golden: 'west', copperharbor: 'east', tignes: 'alps', hafjell: 'nordic', fujimi: 'japan', pal: 'alps', kranjska: 'alps', glentress: 'highlands', maydena: 'south', bromont: 'east', finale: 'riviera', livigno: 'alps', morzine: 'alps', leogang: 'alps', winterberg: 'sauerland', fortwilliam: 'highlands', moab: 'desert', sedona: 'desert', derby: 'south', queenstown: 'south', rotorua: 'south', killington: 'east', whistler: 'west', parkcity: 'west', squamish: 'west' }; let seen = 0;
  for (const f of fs.readdirSync(new URL('../data/trails/', import.meta.url))) { if (!f.endsWith('.json')) continue; const s = JSON.parse(fs.readFileSync(new URL('../data/trails/' + f, import.meta.url))), p = placeAt(s.lat, s.lon); assert.ok(p, f); const w = want[f.slice(0, -5)]; if (w) { seen++; assert.equal(p.name, w, f); } }
  assert.ok(seen >= 12, `${seen} parks checked`); assert.equal(placeAt(0, 0).name, 'west', 'and anywhere else is somewhere');
});

test('a house always looks the same, its street does not, and the shares come out as written', () => {
  const p = placeAt(46.5, 10.1), of = new Map(), all = 6000; assert.deepEqual(houseStyle(p, 1234, 100, 6), houseStyle(p, 1234, 100, 6));
  for (let id = 0; id < all; id++) { const s = houseStyle(p, id * 4099 + 17, 120, 5.7); assert.equal(s.storeys, 2); assert.ok(s.pitch >= p.pitch[0] && s.pitch <= p.pitch[1]); const k = `${s.coat}/${s.base ? s.base[0] : '-'}`; of.set(k, (of.get(k) || 0) + 1 / all); }
  assert.ok(Math.abs(of.get(`${COAT.BOARDS}/${COAT.PLASTER}`) - 0.5) < 0.03 && Math.abs(of.get(`${COAT.PLASTER}/-`) - 0.3) < 0.03 && Math.abs(of.get(`${COAT.BOARDS}/${COAT.STONE}`) - 0.2) < 0.03, JSON.stringify([...of]));
  let m = 0; for (let k = 0; k < 4000; k++) m += lot(k * 64, 3) / 4000; assert.ok(Math.abs(m - 0.5) < 0.02);
  const hut = houseStyle(p, 5, HUT - 1, 2.5), hall = houseStyle(p, 5, HALL + 1, 9); assert.ok(hut.hut && !hut.chimney && !hut.balcony && hut.coat === COAT.BOARDS && hut.door === BAY.BARN); assert.ok(hall.hall && hall.storeys === 3);
  assert.equal(houseStyle(p, 5, 100, 6, '#ff0000').colour, '~#ff0000', 'a colour from the map is kept (and calmed when painted)');
  const M = mesh(), S = houseStyle(p, 5, 100, 6), sat = (c) => { piece(M, S, [[0, 0, 0]], [[0, 0]], { colour: c, coat: 0 }); const v = M.col.slice(-4, -1).map((q) => (q / 255) ** 2); return 1 - Math.min(...v) / Math.max(...v); }; assert.ok(sat('~#ff0000') < 0.75 && sat('#ff0000') > 0.95);
});

const box = (id, w = 12, d = 8, h = 5.7) => ({ outer: [[0, 0], [w, 0], [w, d], [0, d]], holes: [], h, known: false, colour: null, id });
test('up close: seen from anywhere above the ground, the first thing you meet is always a face that looks at you', () => {
  let hits = 0, back = 0; for (const [la, lo] of [[46, 10], [50, -120], [51, 8], [57, -5]]) for (let i = 1; i < 14; i++) {
    const b = box(i * 7919), M = mesh(); buildingMesh(b, 0, M, placeAt(la, lo)); dress(b, M, piece); const P = M.pos;
    for (let k = 0; k < 150; k++) {
      const a = k * 2.399, e = 0.03 + 0.75 * (k % 15) / 15, o = [6 + Math.cos(a) * 60, 2 + 60 * Math.sin(e), 4 + Math.sin(a) * 60], t = [lot(k, 1) * 16 - 2, lot(k, 2) * 8.5, lot(k, 3) * 12 - 2], d = t.map((v, q) => v - o[q]); let best = Infinity, f = 0;
      for (let q = 0; q < P.length; q += 9) {
        const ax = P[q], ay = P[q + 1], az = P[q + 2], e1 = [P[q + 3] - ax, P[q + 4] - ay, P[q + 5] - az], e2 = [P[q + 6] - ax, P[q + 7] - ay, P[q + 8] - az], h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], A = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2]; if (Math.abs(A) < 1e-9) continue;
        const s = [o[0] - ax, o[1] - ay, o[2] - az], u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / A; if (u < 0 || u > 1) continue; const c = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], v = (d[0] * c[0] + d[1] * c[1] + d[2] * c[2]) / A; if (v < 0 || u + v > 1) continue;
        const l = (e2[0] * c[0] + e2[1] * c[1] + e2[2] * c[2]) / A; if (l > 1e-6 && l < best) { best = l; f = A > 0 ? 1 : -1; }
      }
      if (f) { hits++; if (f < 0) back++; }
    }
  }
  assert.ok(hits > 5000); assert.ok(back <= hits * 0.002, `${back} of ${hits} looks met the back of something`);
});

test('chimneys stand out of the ridge, balconies at each floor in front of the door\'s wall, nothing below a hut\'s eaves', () => {
  const alps = placeAt(46, 10); let chimneys = 0, balconies = 0;
  for (let i = 1; i < 60; i++) {
    const b = box(i * 7919), W = mesh(); buildingMesh(b, 100, W, alps); const M = mesh(); dress(b, M, piece); let top = -Infinity, out = 0; const [A] = b.front, inside = (x, z) => x >= -0.01 && x <= 12.01 && z >= -0.01 && z <= 8.01;
    for (let k = 0; k < M.pos.length; k += 3) { top = Math.max(top, M.pos[k + 1]); if (M.pos[k + 1] < b.base + b.style.floor * 1.5 && M.pos[k + 1] > b.base + b.style.floor - 0.2 && !inside(M.pos[k], M.pos[k + 2])) out++; }
    if (b.style.chimney) { chimneys++; assert.ok(top > b.roofY + 0.5 && top < b.roofY + 1.7, `${(top - b.roofY).toFixed(2)} m over the ridge`); } else assert.ok(top <= b.roofY + (b.style.roof === COAT.TILES ? DRESS.CAP.UP : 0) + 1e-6);
    if (b.style.balcony) { balconies++; assert.ok(out > 20); } assert.ok(A);
  }
  assert.ok(chimneys > 40 && balconies > 40, `${chimneys} chimneys, ${balconies} balconies`);
});

test('only near you: built a few houses a frame, let go again when you leave, built anew after its house is', () => {
  const root = new THREE.Group(), D = new HouseDress(root, new THREE.MeshBasicMaterial(), { make: facadeGeometry, piece, mesh }), list = []; for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) { const b = box(i * 41 + j); b.outer = b.outer.map(([x, z]) => [x + i * 25, z + j * 25]); buildingMesh(b, 0, mesh(), placeAt(46, 10)); list.push(b); }
  D.set(list); let n = 0; while (D.update(500, 500, 0)) n++; const near = root.children.length; assert.ok(n > 100, `${n} small steps`); let far = 0; for (const c of D.cells.values()) { const d = Math.hypot(c.x - 500, c.z - 500); assert.equal(!!c.mesh, d < DRESS.R.low); if (!c.mesh) far++; } assert.ok(near > 5 && far > near);
  D.renew(list); assert.ok(D.update(500, 500, 0)); while (D.update(500, 500, 9)); assert.equal(root.children.length, near); D.update(5000, 500, 9); assert.equal(root.children.length, 0, 'all let go'); assert.equal(D.update(5000, 500, 9), false);
  D.clear(); assert.equal(D.cells.size, 0);
});

test('a flat roof: a cornice round its edge that shows its face from below and above, and things on it that stand clear of the edge and of each other', () => {
  const flatHouse = (id, w, d, h, extra = {}) => { const b = { ...box(id, w, d, h), known: true, ...extra }, W = mesh(); buildingMesh(b, 0, W, placeAt(50, -120)); return b; }, n = { stairs: 0, cooler: 0, light: 0, vent: 0 }; let bare = 0;
  for (let i = 1; i < 60; i++) for (const [w, d, h, ell] of [[34, 48, 15, 0], [18, 14, 12, 0], [30, 30, 12, 1]]) {
    const b = flatHouse(i * 7919, w, d, h, ell ? { outer: [[0, 0], [w, 0], [w, 12], [12, 12], [12, d], [0, d]] } : {}); if (b.roof !== 'flat') continue; const L = onRoof(b); assert.deepEqual(onRoof(b), L, 'the same for everybody'); if (!L.length) bare++;
    L.forEach((o, k) => { n[o.kind]++; const v = [-o.u[1], o.u[0]]; for (const [p, q] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const x = o.x + o.u[0] * o.a * p + v[0] * o.w * q, z = o.z + o.u[1] * o.a * p + v[1] * o.w * q; assert.ok(x > 0.5 && z > 0.5 && x < w - 0.5 && z < d - 0.5 && !(ell && x > 11.5 && z > 11.5), `${o.kind} at ${x.toFixed(1)}, ${z.toFixed(1)}`); } for (const e of L.slice(k + 1)) assert.ok(Math.hypot(o.x - e.x, o.z - e.z) > Math.max(o.a, o.w) + Math.min(e.a, e.w)); });
    if (b.hotel && b.hotel.skirt) continue; const M = mesh(); dress(b, M, piece); let far = 0, up = -Infinity; for (let k = 0; k < M.pos.length; k += 3) { if (M.pos[k + 1] > b.top - 0.6 && M.pos[k + 1] < b.rim + 0.1) far = Math.max(far, -M.pos[k], -M.pos[k + 2]); up = Math.max(up, M.pos[k + 1]); }
    assert.ok(far > 0.05 && far < 0.4, `the edge stands out ${far.toFixed(2)} m`); assert.ok(up < b.top + 2.6);
    // every piece of the edge looks away from the wall it is on, up, down, or in over the roof
    if (ell) continue; for (let k = 0; k < M.pos.length; k += 9) { const p = M.pos.slice(k, k + 9), a = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], c = [p[6] - p[0], p[7] - p[1], p[8] - p[2]], nx = a[1] * c[2] - a[2] * c[1], nz = a[0] * c[1] - a[1] * c[0]; const xs = [p[0], p[3], p[6]]; if (Math.max(...xs) < -0.05 && Math.min(p[1], p[4], p[7]) > b.top && Math.max(...xs) - Math.min(...xs) < 1e-6) assert.ok(nx < 0, 'the west side looks west'); void nz; }
  }
  assert.ok(n.stairs > 40 && n.cooler > 200 && n.light > 120 && n.vent > 200, JSON.stringify(n)); assert.ok(bare < 6, `${bare} bare`);
  const low = flatHouse(5, 34, 48, 15); low.deck = true; assert.equal(onRoof(low).length, 0, 'nothing on a roof another house stands over');
});

test('gables: in the Alps most plastered houses have a boarded one, the hills theirs of slate, the shares as written; never on a hut, a church or a house of boards', () => {
  for (const p of PLACES) { let n = 0; const got = new Map(); for (let i = 0; i < 6000; i++) { const s = houseStyle(p, i * 4099 + 17, 120, 5.7); if (s.coat === COAT.BOARDS || s.coat === COAT.LOGS) { assert.equal(s.peak, null); continue; } n++; if (s.peak) got.set(s.peak[0], (got.get(s.peak[0]) || 0) + 1); }
    for (const [share, coat, colours] of p.peak || []) { const own = p.walls.filter((w) => w.coat !== COAT.BOARDS && w.coat !== COAT.LOGS), same = own.filter((w) => w.coat === coat && coat !== COAT.SIDING).reduce((s, w) => s + w.share, 0) / own.reduce((s, w) => s + w.share, 0), want = share * (1 - same); assert.ok(Math.abs((got.get(coat) || 0) / n - want) < 0.03, `${p.name}: ${((got.get(coat) || 0) / n).toFixed(2)}, not ${want.toFixed(2)}`); assert.ok(colours.length > 2); }
    if (!p.peak) assert.equal(got.size, 0); assert.equal(houseStyle(p, 5, HUT - 1, 2.5).peak, null); }
  // built: the triangle wears it, the walls under it do not
  const p = placeAt(46.5, 10.1); let id = 1; while (!((s) => s.peak && s.gable && !s.flat)(houseStyle(p, id, 96, 5.7))) id++; const b = box(id), M = mesh(), S = houseStyle(p, id, 96, 5.7); buildingMesh(b, 100, M, p); let over = 0;
  for (let i = 0; i < M.pos.length; i += 3) { const wall = [0, 1, 2].every((k) => M.sty[(i + k) * 4] === M.sty[i * 4]) && M.fac[i * 4 + 3] < 0, low = M.pos[i][1] < b.top - 0.2 && M.fac[i * 4 + 3] > 0; if (wall) { over++; assert.equal(M.sty[i * 4], S.peak[0]); } else if (low && M.win[i * 4 + 3] > 0) assert.notEqual(M.sty[i * 4], S.peak[0]); }
  assert.ok(over >= 2, `${over} pieces of gable`);
});

test('a church with a flat roof, under a taller block, has its cross too, and is dressed without a hitch', () => {
  let crosses = 0; for (let i = 1; i < 60; i++) for (const deck of [true, false]) { const b = { ...box(i * 7919), church: true, deck }, W = mesh(); buildingMesh(b, 100, W, placeAt(46, 10)); if (!b.tip) continue; const M = mesh(); dress(b, M, piece); assert.equal(b.wings === null, b.roof === 'flat'); let up = -Infinity; for (let k = 1; k < M.pos.length; k += 3) up = Math.max(up, M.pos[k]); assert.ok(Math.abs(up - b.tip[1] - 1.5) < 0.01, `${deck}`); if (deck) crosses++; }
  assert.ok(crosses > 20, `${crosses}`);
});
