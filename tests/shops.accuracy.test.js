// The shops of a village: what each sells, whose window is whose, their doors, and how high they stand on a slope (src/shops.js, src/ware-paint.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { Fronts, shopLift, shopRuns, wareOf } from '../src/shops.js';
import { GOODS, WARE, paintWare } from '../src/ware-paint.js';
import { BAY, LAYERS, WARES, paintBays } from '../src/facade-paint.js';
import { BUILDING, MEZZANINE, buildingMesh, facadeMaterial, mesh, mezzanine } from '../src/buildings.js';
import { BOARD, boardSpot, firstDeck, lookOf } from '../src/shopfront.js';
import { sillsOf } from '../src/house-trim.js';
import { PLACES } from '../src/house-style.js';
import { windOf } from '../src/trades.js';

test('a shop sells what the map says it is; where it does not say, always the same', () => {
  for (const [kind, sub, w] of [['food', 'bakery', 'BAKERY'], ['food', 'bar', 'BOTTLES'], ['food', 'restaurant', 'TABLES'], ['food', 'cafe', 'TABLES'], ['bike', 'sports', 'BIKES'], ['shop', 'supermarket', 'GROCER'], ['shop', 'clothes', 'WEAR'], ['shop', 'gift', 'GIFTS'], ['shop', 'books', 'GIFTS'], ['shop', 'bank', 'OFFICE'], ['shop', 'hairdresser', 'OFFICE'], ['shop', 'alcohol', 'BOTTLES']]) assert.equal(wareOf({ kind, sub, id: 5 }), WARE[w], sub);
  const n = [0, 0, 0, 0, 0, 0, 0, 0]; for (let id = 0; id < 900; id++) { const w = wareOf({ kind: 'shop', sub: 'yes', id: id * 1009 }); assert.equal(w, wareOf({ kind: 'shop', sub: 'yes', id: id * 1009 })); n[w]++; } assert.ok(n[WARE.WEAR] > 300 && n[WARE.GIFTS] > 200 && n[WARE.OFFICE] > 100 && n[WARE.BIKES] === 0, n.join());
});

test('every window of a wall belongs to the trade it is nearest to, each has one door in a window of its own, the house\'s door is one of them', () => {
  for (let n = 1; n < 13; n++) for (let m = 1; m <= Math.min(n, 4); m++) for (let at = 0; at < n; at++) {
    const w = 3.1, L = n * w, T = Array.from({ length: m }, (_, j) => ({ i: 2, id: j * 77 + n, s: (j + 0.5) * L / m - L / 2 })), R = shopRuns([{ i: 1, s: 0, id: 1 }, ...T].reverse(), 2, n, w, at); let c = 0; for (const o of R) { assert.equal(o.c0, c); assert.ok(o.c1 > c && o.door >= o.c0 && o.door < o.c1); c = o.c1; } assert.equal(c, n); assert.equal(R.length, m); assert.ok(R.some((o) => o.door === at)); assert.deepEqual(R.map((o) => o.t), T);
  } assert.deepEqual(shopRuns([{ i: 1, s: 0, id: 1 }], 0, 5, 3), []);
});

test('a street that climbs past the house lifts its shops: their floor at the street, under the roof, never on level ground, nor an inn\'s', () => {
  const r = [[0, 0], [10, 0], [10, 10], [0, 10]], low = [100, 104, 104, 100], up = (s, o, top = 112) => shopLift({ i: 0, s, kind: 'shop', ...o }, r, low, 100, top, 2.8); assert.equal(up(0), 2); assert.ok(Math.abs(up(3) - 3.2) < 1e-9); assert.equal(up(-4.5), 0, 'a step is no storey'); assert.equal(up(0, { kind: 'inn' }), 0); assert.ok(Math.abs(up(3, {}, 105) - 2.2) < 1e-9, 'under the roof'); assert.equal(shopLift({ i: 0, s: 0, kind: 'shop' }, r, null, 100, 112, 2.8), 0); assert.equal(shopLift({ i: 3, s: 0, kind: 'shop' }, r, low, 100, 112, 2.8), 0);
});

// the wall of a house as it was built: what of it is there at (s along from its middle, y over the floor)
const house = (id, w, h, slope, kinds) => { const b = { id, outer: [[0, 0], [w, 0], [w, 11], [0, 11]], holes: [], known: true, colour: null, h }, r = windOf(b), i = r.findIndex((p, k) => p[1] === 11 && r[(k + 1) % 4][1] === 11); b.trades = kinds.map((kind, j) => ({ kind, sub: '', name: 'Haus ' + j, i, s: (j + 0.5) * w / kinds.length - w / 2, w: 3, room: w / kinds.length, id: id * 13 + j })); b.wall = i; b.lowAt = b.outer.map((p) => 100 + p[1] * slope); return b; };
test('a wall with shops has no hole, nothing lies on it twice, and each shop shows its windows at the street in its sign\'s colour', () => {
  let lifted = 0, seen = 0, rows = 0; for (const place of PLACES) for (let id = 1; id < 16; id++) for (const slope of [0, 0.12, 0.3]) for (const kinds of [['shop'], ['food', 'shop'], ['inn', 'bike', 'shop']]) {
    const w = 11 + id % 5 * 3, b = house(id * 31, w, 6 + id % 4 * 2.5, slope, kinds), M = mesh(); buildingMesh(b, 100, M, place, b.lowAt); const S = b.style, T = [], why = `${place.name} ${id} ${slope} ${kinds}`;
    for (let o = 0; o < M.pos.length / 3; o += 3) { const P = [0, 1, 2].map((k) => M.pos.slice((o + k) * 3, (o + k) * 3 + 3)); if (P.every((p) => Math.abs(p[2] - 11) < 1e-6)) T.push({ P, ware: M.sty[o * 4 + 3], acc: M.acc.slice(o * 4, o * 4 + 3).join(), y0: P[0][1] - M.fac[o * 4 + 1], n: M.win[o * 4 + 3], up: M.col[o * 4 + 3] }); }
    const on = (x, y) => T.filter(({ P }) => { let p = 0, n = 0; for (let k = 0; k < 3; k++) { const A = P[k], B = P[(k + 1) % 3], c = (B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0]); if (c > 1e-7) p++; if (c < -1e-7) n++; } return !p || !n; });
    for (let x = 0.137; x < w; x += 0.61) for (let y = 99.613; y < Math.min(...b.ends[b.wall]) - 0.05; y += 0.377) assert.equal(on(x, y).length, 1, `${why}: ${x} ${y}`);
    const r = b.ring, dir = Math.sign(r[(b.wall + 1) % 4][0] - r[b.wall][0]), G = 100 + 11 * slope; for (const t of b.trades) { if (t.kind === 'inn') continue; seen++; const x = w / 2 + dir * t.s, l = shopLift(t, r, b.low, b.base, b.top, S.floor), q = on(x + 0.01, b.base + l + 1.3)[0]; assert.equal(q.ware, BAY.SHOP + wareOf(t), why); assert.ok(Math.abs(q.y0 - b.base - l) < 1e-6);
      if (l) { lifted++; assert.ok(l <= G - 100 + 1e-6); assert.ok(on(x + 0.01, b.base + l - 0.1)[0].n === 0, 'bare wall under it'); const over = on(x + 0.01, b.base + l + S.floor + 0.05)[0]; if (over) assert.ok(over.ware !== q.ware && (over.up === S.storeys || over.n && over.up >= 1), 'and wall as old as the rest over it');
        const y1 = l + S.floor, gap = Math.ceil(y1 / S.floor - 0.02) * S.floor - y1; if (over && b.base + y1 + gap < Math.min(...b.ends[b.wall]) - 0.1 && gap > 0.06) { const n = over.n; if (gap >= MEZZANINE.LEAST) { rows++; assert.ok(n > 0, `no blank wall between shop and storey: ${gap} ${why}`); } else assert.equal(n, 0, 'too low for a window'); } } if (S.storeys < 9 && b.top > G + S.floor + 0.05 && slope) assert.ok(b.base + l + S.floor > G + 2, 'not in the ground: ' + why);
      const s = boardSpot(b, t); assert.ok(s.y + 0.5 >= Math.min(b.base + l + S.floor, b.top - 0.6), `the name is over the window: ${why}`); }
    for (const s of sillsOf(b)) if (s.i === b.wall) assert.ok(s.y > b.base + b.shopRows[b.wall] * S.floor - 1e-6, 'no flower box before a shop'); const D = firstDeck(b); if (D) assert.ok(b.trades.every((t) => t.kind === 'inn' || b.base + D * S.floor >= b.base + shopLift(t, r, b.low, b.base, b.top, S.floor) + S.floor - 1e-6), 'nor a balcony');
  } assert.ok(lifted > 300 && seen > 1000 && rows > 100, `${lifted} of ${seen}, ${rows}`);
});

test('an inn\'s name hangs on the rail of a balcony that clears the ground, not across the windows between two', () => {
  let high = 0; for (const place of PLACES) for (let id = 1; id < 60; id++) { const b = house(id * 17, 16, 15, 0.17, ['inn']); buildingMesh(b, 100, mesh(), place, b.lowAt); if (firstDeck(b) !== 1) continue; const s = boardSpot(b, b.trades[0]), k = (s.y - 0.5 - b.base) / b.style.floor; assert.ok(s.rail && s.y - BOARD.HIGH.inn / 2 > 100 + 11 * 0.17 + 2, 'over your head'); if (Math.abs(k - Math.round(k)) < 1e-6) { if (k > 1.5) high++; } else assert.ok(k < 1.5 || b.style.storeys <= 2, String(k)); } assert.ok(high > 5, String(high));
});

test('the pictures: goods in every one, room to see past them, seen as they are on the glass, bright and dark, none on the ceiling', () => {
  const N = 128; for (const [name, k] of Object.entries(WARE)) { if (name === 'COUNT') continue; const px = paintWare(k, new Uint8Array(N * N * 4), 0, N); let on = 0, glass = 0, hues = new Set(); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const y = (j + 0.5) / N * GOODS.H, o = (j * N + i) * 4; if (y > 0.5 && y < 2.15) { glass++; if (px[o + 3] > 128) { on++; hues.add((px[o] >> 6) * 16 + (px[o + 1] >> 6) * 4 + (px[o + 2] >> 6)); } } if (y > 2.75) assert.ok(px[o + 3] < 9, `${name} at the ceiling`); } assert.ok(on / glass > 0.12 && on / glass < 0.8, `${name}: ${(on / glass).toFixed(2)}`); assert.ok(hues.size > 7, `${name}: ${hues.size} colours`); }
  const M = 64, all = paintBays(M); assert.equal(all.length, M * M * 4 * LAYERS); assert.deepEqual([...all.subarray((WARES + WARE.BAKERY) * M * M * 4, (WARES + WARE.BAKERY + 1) * M * M * 4)], [...paintWare(WARE.BAKERY, new Uint8Array(M * M * 4), 0, M)], 'each on its layer'); assert.ok(BAY.ENTRY < 16, 'a door\'s kind has four bits'); assert.ok(WARES > BAY.COUNT);
});

test('the shader finds them there, and stands them behind the glass', () => {
  const L = THREE.ShaderLib.lambert, sh = { uniforms: {}, vertexShader: L.vertexShader, fragmentShader: L.fragmentShader }; facadeMaterial().onBeforeCompile(sh); const f = sh.fragmentShader;
  for (const t of [`ware + ${WARES}.0`, `d.xy / d.z * ${GOODS.IN}`, `floor(vSty.w - ${BAY.SHOP - 0.5})`, `min(kind, ${BAY.SHOP}.0)`]) assert.ok(f.includes(t), t); assert.ok(BUILDING.SINK > 0 && lookOf({ kind: 'shop', id: 3 })[0][0] === '#');
});

test('no tree before a shop: the pavement as wide as the shop is kept free, and nothing else; found as fast as one asks', () => {
  const at = (b, t) => ({ x: b.x, z: b.z, ux: Math.cos(b.a), uz: Math.sin(b.a), nx: -Math.sin(b.a), nz: Math.cos(b.a) }), H = Array.from({ length: 40 }, (_, i) => ({ x: (i % 8) * 31 - 90, z: Math.floor(i / 8) * 37 - 70, a: i * 0.7, trades: [{ kind: i % 5 ? 'shop' : 'inn', room: 5 + i % 4 * 3 }] })), F = new Fronts(); assert.equal(F.near(0, 0), false); F.set(H, at);
  let on = 0; for (let x = -110; x < 160; x += 1.7) for (let z = -90; z < 100; z += 1.9) { const want = H.some((b) => { const s = at(b), dx = x - b.x, dz = z - b.z, o = dx * s.nx + dz * s.nz, a = Math.abs(dx * s.ux + dz * s.uz); return b.trades[0].kind !== 'inn' && o > 0 && o < GOODS.ROOM && a < b.trades[0].room / 2; }); if (want) { on++; assert.ok(F.near(x, z)); } else if (F.near(x, z)) assert.ok(H.some((b) => { const s = at(b), o = (x - b.x) * s.nx + (z - b.z) * s.nz; return o > -0.5 && o <= 0; }), `${x} ${z}`); } assert.ok(on > 300); F.set([], at); assert.equal(F.near(H[1].x, H[1].z), false);
});

test('the row between a shop and the next storey: small windows where it is low, the storey\'s own where it is not, no window where none fits', () => {
  const S = { floor: 2.8, upper: BAY.FRENCH }, skin = { n: 4, k: 1 / 4, colour: '#fff' }; assert.equal(mezzanine(S, skin, 0.5), null); assert.equal(mezzanine(S, skin, MEZZANINE.LEAST - 0.01), null);
  const low = mezzanine(S, skin, 1.4), high = mezzanine(S, skin, 2.4); assert.equal(low.ground, BAY.SMALL); assert.equal(high.ground, BAY.CASEMENT, 'no French door without a balcony'); assert.equal(mezzanine({ ...S, upper: BAY.TALL ?? 3 }, skin, 2.4).ground, BAY.TALL ?? 3);
  for (const q of [low, high]) { assert.equal(q.n, 4); assert.equal(q.colour, '#fff'); assert.equal(q.storeys, 1); assert.equal(q.door, 255, 'and no door up there'); } assert.equal(low.floor, 1.4); assert.equal(mezzanine(S, skin, 1.4, 5.6).storeys, 5, 'the wall goes on over it');
});
