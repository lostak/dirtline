// Roads (src/roads.js): OSM roads from the OpenFreeMap tiles, draped on the ground at the right width, facing
// the sky, bridges straight across, tunnels left out; the index finds them; riding on them is fast and smooth.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { roadsFromTile, roadEdges, roadMesh, RoadIndex, Roads, ROAD, roadMaterial, roadGeo, joinRoads, bendRoad, cutRoad, layRoads, tarTexture, growTar, yellowLines } from '../src/roads.js';
import { TAR, paintTar } from '../src/tarpaint.js';
import { onRoads } from '../src/bridges.js';
import { roadSurface } from '../src/world.js';
import { makeFrame, lonToPx, latToPx } from '../src/geo.js';

test('roadsFromTile: road classes at their widths, tracks/paths/tunnels out, surfaces, bridges, lines', () => {
  const lat = 50.1, lon = -122.95, z = 14, frame = makeFrame(lat, lon);
  const tx = Math.floor(lonToPx(lon, z) / 256), ty = Math.floor(latToPx(lat, z) / 256);
  const line = [[100, 100], [900, 100]];
  const F = (tags) => ({ type: 2, tags, geom: [line] });
  const layers = { transportation: { extent: 4096, features: [
    F({ class: 'primary' }), F({ class: 'minor', surface: 'unpaved' }), F({ class: 'service', service: 'parking_aisle' }),
    F({ class: 'track' }), F({ class: 'path', subclass: 'path' }), F({ class: 'secondary', brunnel: 'tunnel' }),
    F({ class: 'tertiary', brunnel: 'bridge' }), F({ class: 'aerialway' }),
  ] } };
  const r = roadsFromTile(layers, z, tx, ty, frame);
  assert.deepEqual(r.map((x) => x.cls), ['primary', 'minor', 'service', 'tertiary']);
  assert.deepEqual(r.map((x) => x.w), [ROAD.WIDTH.primary, ROAD.WIDTH.minor, ROAD.AISLE + 2 * ROAD.BAY, ROAD.WIDTH.tertiary]);
  assert.deepEqual(r.map((x) => x.paved), [true, false, true, true]);
  assert.deepEqual(r.map((x) => x.lined), [true, false, false, true]);
  assert.deepEqual(r.map((x) => x.bridge), [false, false, false, true]);
  const m = 40075016.7 * Math.cos(lat * Math.PI / 180) / 2 ** z / 4096;
  assert.ok(Math.abs(Math.hypot(r[0].pts[1][0] - r[0].pts[0][0], r[0].pts[1][1] - r[0].pts[0][1]) / (800 * m) - 1) < 0.01, 'length in metres');
});

test('roadEdges / roadMesh: full width at bends, faces the sky, follows the ground, bridges run straight', () => {
  const r = { cls: 'minor', w: 6, paved: true, lined: false, bridge: false, pts: [[0, 0], [30, 0], [30, 30]] };
  const E = roadEdges(r);
  for (const e of E) assert.ok(Math.hypot(e.lx - e.x, e.lz - e.z) >= 3 - 1e-9 && Math.hypot(e.rx - e.x, e.rz - e.z) >= 3 - 1e-9);
  // the 90° bend: the mitre corner is √2 x half width out (the edges meet, no gap)
  assert.ok(Math.abs(Math.hypot(E[1].lx - 30, E[1].lz) - 3 * Math.SQRT2) < 1e-9);
  assert.equal(E[2].s, 60);
  const ground = (x, z) => 100 + x * 0.1 + z * 0.05;
  const g = roadGeo(), full = 3 + ROAD.VERGE;
  assert.equal(roadMesh({ ...r, pre: [-10, 0], post: [30, 40] }, ground, g), true);   // (the middle of a longer road: no round ends)
  const nv = g.pos.length / 3; for (const [k, n] of [['nor', 3], ['rd', 4], ['look', 4]]) assert.equal(g[k].length, nv * n, k);
  let area = 0; const at = (i) => new THREE.Vector3(...g.pos.slice(i * 3, i * 3 + 3));
  for (let k = 0; k < g.idx.length; k += 3) {
    const [a, b, c] = [at(g.idx[k]), at(g.idx[k + 1]), at(g.idx[k + 2])], n = b.clone().sub(a).cross(c.clone().sub(a));
    assert.ok(n.y > 0, 'faces up'); area += n.y / 2;
  }
  for (let i = 0; i < nv; i++) {
    const v = at(i); assert.ok(Math.abs(v.y - ground(v.x, v.z) - ROAD.LIFT) < 1e-6, 'draped LIFT above the ground');
    // lit as the slope it lies on: (-0.1, 1, -0.05) normalised
    const n = new THREE.Vector3(...g.nor.slice(i * 3, i * 3 + 3)); assert.ok(n.dot(new THREE.Vector3(-0.1, 1, -0.05).normalize()) > 0.9999);
    assert.equal(Math.abs(g.rd[i * 4]), full); assert.equal(g.rd[i * 4 + 2], 3); assert.equal(g.rd[i * 4 + 3], 0);
  }
  // two 30 m legs 6 m wide with a verge on both sides, round a mitred corner
  assert.ok(Math.abs(area - 60 * full * 2) < 1e-6, `area ${area}`);
  // its real ends are round: half a disc more at each
  const e = roadGeo(); roadMesh(r, ground, e); let more = 0; const pt = (i) => [e.pos[i * 3], e.pos[i * 3 + 2]];
  for (let k = 0; k < e.idx.length; k += 3) { const [a, b, c] = [pt(e.idx[k]), pt(e.idx[k + 1]), pt(e.idx[k + 2])], v = ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1])) / 2; assert.ok(v > 0, 'faces up'); more += v; }
  assert.ok(Math.abs(more - area - Math.PI * full * full) < 0.06 * Math.PI * full * full, `${more - area}`);
  assert.ok(Math.min(...e.pos.filter((_, i) => i % 3 === 0)) < -full + 0.01);
  const none = roadGeo(); assert.equal(roadMesh(r, (x) => (x > 20 ? null : 1), none), false, 'waits for the ground'); assert.equal(none.pos.length + none.idx.length, 0, 'and leaves nothing half built');
  // a bridge over a 20 m deep gully: straight from end to end, not down into it
  const br = { ...r, bridge: true, lined: true, pts: [[0, 0], [40, 0]] }, gully = (x) => (x > 5 && x < 35 ? 80 : 100), bg = roadGeo();
  roadMesh(br, gully, bg);
  for (let k = 1; k < bg.pos.length; k += 3) assert.ok(Math.abs(bg.pos[k] - (100 + ROAD.LIFT + 0.3)) < 1e-9);
  for (let i = 3; i < bg.rd.length; i += 4) assert.equal(bg.rd[i], 1, 'lined flag');
});

const line = (pts, o = {}) => ({ cls: 'minor', w: 5.5, paved: true, bridge: false, lined: false, pts, ...o });
const len = (P) => P.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) : 0), 0);
const turns = (P) => P.slice(1, -1).map((b, i) => { const a = P[i], c = P[i + 2], u = Math.atan2(b[1] - a[1], b[0] - a[0]), v = Math.atan2(c[1] - b[1], c[0] - b[0]); return Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u))); });

test('joinRoads: pieces cut at a tile edge are one road again; at a junction the straight way goes on and the side road stays', () => {
  const cut = joinRoads([line([[0, 0], [50, 0]]), line([[100, 5], [50.4, 0]]), line([[100.3, 5], [150, 5]])]);
  assert.equal(cut.length, 1); assert.deepEqual(cut[0].pts[0], [0, 0]); assert.deepEqual(cut[0].pts.at(-1), [150, 5]);
  const T = joinRoads([line([[0, 0], [50, 0]]), line([[50, 0], [50, 40]]), line([[50, 0], [100, 2]])]);
  assert.equal(T.length, 2); assert.deepEqual(T.map((r) => r.pts.length).sort(), [2, 3]); assert.ok(T.some((r) => r.pts.at(-1)[1] === 40 && r.pts.length === 2));
  // another kind of road, or a hairpin back on itself, is not the same road going on
  assert.equal(joinRoads([line([[0, 0], [50, 0]]), line([[50, 0], [90, 0]], { cls: 'service', w: 3.5 })]).length, 2);
  assert.equal(joinRoads([line([[0, 0], [50, 0]]), line([[50, 0], [2, 9]])]).length, 2);
  // a ring joins without running for ever
  assert.ok(joinRoads([line([[0, 0], [30, 0], [30, 30]]), line([[30, 30], [0, 30], [0, 0]])]).length <= 2);
});

test('bendRoad: corners become bends close to the mapped line; straight roads stay as they are', () => {
  assert.deepEqual(bendRoad([[0, 0], [300, 0]]), [[0, 0], [300, 0]]);
  const flat = bendRoad([[0, 0], [100, 0], [200, 0]]); assert.ok(flat.every((p) => Math.abs(p[1]) < 1e-9) && flat.length <= 4);
  for (const P of [[[0, 0], [40, 0], [40, 40]], [[0, 0], [30, 0], [55, 12], [70, 35]], [[0, 0], [20, 0], [24, 6], [60, 60]]]) {
    const Q = bendRoad(P); assert.deepEqual([Q[0], Q.at(-1)], [P[0], P.at(-1)]);
    assert.ok(Math.max(...turns(Q)) < Math.max(...turns(P)) * 0.5, `turn ${Math.max(...turns(Q))}`);
    for (const q of Q) { let d = 1e9; for (let i = 1; i < P.length; i++) { const [a, b] = [P[i - 1], P[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = Math.max(0, Math.min(1, ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / L / L)); d = Math.min(d, Math.hypot(q[0] - a[0] - (b[0] - a[0]) * t, q[1] - a[1] - (b[1] - a[1]) * t)); } assert.ok(d < 1.8, `${d} m off the map`); }
  }
});

test('cutRoad: long roads come in pieces that meet exactly, edges and lines running on', () => {
  const P = bendRoad([[0, 0], [400, 0], [600, 300], [900, 320]]), c = cutRoad(line(P), 7);
  assert.ok(c.length >= 3); assert.ok(Math.abs(c.reduce((s, r) => s + len(r.pts), 0) - len(P)) < 1e-6);
  for (const r of c) { assert.equal(r.id, 7); assert.ok(len(r.pts) < ROAD.PIECE * 1.6); }
  assert.equal(c[0].pre, undefined); assert.equal(c.at(-1).post, undefined);
  for (let i = 1; i < c.length; i++) {
    const a = roadEdges(c[i - 1]).at(-1), b = roadEdges(c[i])[0];
    for (const k of ['x', 'z', 'lx', 'lz', 'rx', 'rz', 's']) assert.ok(Math.abs(a[k] - b[k]) < 0.02, `${k}: ${a[k]} ${b[k]}`);
  }
  // ends mapped on the same spot (a stub of a few cm) are no road
  assert.equal(layRoads([line([[5, 5], [5.1, 5]])]).length, 0);
  const l = layRoads([line([[0, 0], [100, 0]]), line([[0, 50], [100, 50]])]); assert.ok(l.every((r) => r.age >= 0 && r.age <= 1) && l[0].age !== l[1].age); assert.deepEqual(layRoads([line([[0, 0], [100, 0]])])[0].age, l[0].age);
});

test('junctions and crossings: no edge across a side road\'s mouth, the wide road on top, dirt where the trail comes over', () => {
  const root = new THREE.Group(), R = new Roads(root); R.dirtAt = (x) => (Math.abs(x + 60) < 5 ? 1 : 0);
  R.set([line([[-100, 0], [100, 0]], { cls: 'secondary', w: 8, lined: true }), line([[0, 0], [0, 80]])]); R.build(() => 0);
  const G = root.children[0].geometry, p = G.attributes.position, rd = G.attributes.rd, look = G.attributes.look, seen = { open: 0, shut: 0, mud: 0 }; let main = 0, side = 0;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]; if (rd.getZ(i) === 4) main = Math.max(main, y); else side = Math.max(side, y);
    if (rd.getZ(i) !== 4 || Math.abs(x) > 99) continue;
    if (z > 4 && Math.abs(x) < 2.5) { assert.equal(look.getX(i), 1, `open at ${x}`); seen.open++; } else if (Math.abs(x) > 3 || z < 0) { assert.equal(look.getX(i), 0, `${x} ${z}`); seen.shut++; }
    if (Math.abs(x + 60) < 4.9) { assert.equal(look.getY(i), 1); seen.mud++; }
  }
  assert.ok(seen.open && seen.shut > 50 && seen.mud >= 4); assert.ok(main > side + 0.005);
  assert.ok(root.children[0].renderOrder > 1, 'over the trails');
  R.redo(); assert.ok(R.dirty); R.dispose();
});

test('no jump is built on a road; one beside it or under its bridge stays', () => {
  const I = new RoadIndex([line([[-50, 0], [50, 0]]), line([[-50, 100], [50, 100]], { bridge: true })]);
  const f = (x, z) => ({ x, z, len: 6, halfW: 1.5 }), built = (o, x, z) => (Math.hypot(x - o.x, z - o.z) < 3 ? 1 : 0);
  const on = f(0, 1), brim = f(10, 5), clear = f(0, 12), under = f(0, 100);
  assert.deepEqual(onRoads([on, brim, clear, under], I, built), [on, brim]);
});

test('the painted tarmac: chips and wear average a half, thin cracks, a few patches, no seam where it repeats; painted once', async () => {
  { const mm = 1000 * TAR.M / TAR.SIZE; assert.ok(mm * TAR.SIZE / 256 * 0.9 > 3 && mm * TAR.SIZE / 256 * 2.4 < 14, 'chips the size of road stone, 4 to 12 mm'); assert.ok(TAR.GRAVEL > TAR.M * 2); assert.ok(Math.abs(TAR.M * TAR.FAR - 19.6) < 0.1, 'cracks and patches as long as they were'); }
  const N = TAR.SIZE, px = paintTar(), mean = [0, 0, 0, 0]; assert.equal(px.length, N * N * 4); for (let i = 0; i < px.length; i++) mean[i % 4] += px[i] / 255 / N / N;
  assert.ok(Math.abs(mean[0] - 0.5) < 0.01 && Math.abs(mean[2] - 0.5) < 0.01, `${mean}`); let line = 0; for (let i = 1; i < px.length; i += 4) line += px[i] / 255 > TAR.CRACK[1]; line /= N * N; assert.ok(line > 0.004 && line < 0.035, `${line} of it is a crack`); assert.ok(mean[1] > line && mean[1] < 0.08 && mean[3] > 0.02 && mean[3] < 0.15, `${mean}`);
  // cracks are lines, not rows of dots: joined up as the shader shows them, many run on for more than a metre
  { const g = (x, y) => px[((y + N) % N * N + (x + N) % N) * 4 + 1] / 255, M = N * 2, on = new Uint8Array(M * M), cut = (TAR.CRACK[0] + TAR.CRACK[1]) / 2, dot = TAR.M * TAR.FAR / M; let long = 0, all = 0, bits = 0; const st = [];
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const i = x >> 1, j = y >> 1, a = (x & 1) / 2, b = (y & 1) / 2; if ((g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b > cut) on[y * M + x] = 1; }
    for (let i = 0; i < M * M; i++) if (on[i]) { on[i] = 0; st.push(i); let n = 0, x0 = M, x1 = 0, y0 = M, y1 = 0; while (st.length) { const q = st.pop(), x = q % M, y = Math.floor(q / M); n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b, r = Y * M + X; if (X >= 0 && Y >= 0 && X < M && Y < M && on[r]) { on[r] = 0; st.push(r); } } } all += n; if (Math.hypot(x1 - x0, y1 - y0) * dot > 1) long++; if (n < 60) bits += n; }
    assert.ok(long >= 12 && bits < all * 0.06, `${long} long ones, ${(100 * bits / all).toFixed(1)} % in bits`); }
  for (const c of [0, 2]) { let seam = 0, inside = 0; for (let y = 0; y < N; y++) { seam += Math.abs(px[(y * N + N - 1) * 4 + c] - px[y * N * 4 + c]); inside += Math.abs(px[(y * N + 200) * 4 + c] - px[(y * N + 201) * 4 + c]); } assert.ok(seam < inside * 1.6 + N * 2, `${seam} ${inside}`); }
  const t = tarTexture(); assert.ok(t.image.data[0] === 128 && t.image.data[1] === 0, 'plain until then');
  const jobs = [], answers = [{ ok: false }, { ok: true, px }], loader = { request: (j) => { jobs.push(j.kind); assert.ok(j.urgent, 'it does not queue behind the photos'); return Promise.resolve(answers[jobs.length - 1]); } };
  for (let i = 0; i < 3; i++) { growTar(loader); await new Promise((r) => setTimeout(r)); }
  assert.deepEqual(jobs, ['tar', 'tar'], 'asked again only after a failure'); assert.equal(tarTexture().image.data, px);
});

test('patches in the tarmac: darker, sealed with a band of tar that is nowhere as even as a ruler\'s line and has gone here and there', () => {
  const N = TAR.SIZE, px = paintTar(), [x0, y0, x1, y1] = [0.52, 0.12, 0.78, 0.27].map((v) => Math.round(v * N)), wide = [];
  for (let x = x0 + 24; x < x1 - 24; x++) { let n = 0; for (let y = y0 - 1; y < y0 + 14; y++) if (px[(y * N + x) * 4 + 1] / 255 > TAR.CRACK[1]) n++; wide.push(n); }
  const mean = wide.reduce((a, b) => a + b, 0) / wide.length, gone = wide.filter((n) => !n).length / wide.length, cm = 100 * TAR.M * TAR.FAR / N;
  assert.ok(mean * cm > 1.5 && mean * cm < 9, `${(mean * cm).toFixed(1)} cm`); assert.ok(Math.max(...wide) >= 2 * Math.min(...wide.filter((n) => n)) , 'now wide, now thin'); assert.ok(gone < 0.6);
  const mid = (((y0 + y1) >> 1) * N + ((x0 + x1) >> 1)) * 4; assert.equal(px[mid + 3], 255); assert.equal(px[(y0 * N + x0) * 4 + 3], 0, 'round at its corner'); assert.equal(px[((y0 - 3) * N + x0 + 40) * 4 + 3], 0);
});

test('centre lines: yellow in the Americas, white elsewhere', () => {
  for (const lon of [-122.95, -94.2, -105, -70.6, -72.9]) assert.equal(yellowLines(lon), true); for (const lon of [6.7, 12.7, 8.3, 176.2, -3.4, 147, 178, -8]) assert.equal(yellowLines(lon), false);
});

test('RoadIndex and Roads: on/at within the width, chunks built a slice at a time, far chunks hidden', () => {
  const a = { cls: 'primary', w: 9, paved: true, lined: true, bridge: false, pts: [[0, 0], [100, 0]] };
  const b = { cls: 'service', w: 3.5, paved: false, lined: false, bridge: false, pts: [[3000, 0], [3000, 50]] };
  const I = new RoadIndex([a, b]);
  assert.equal(I.at(50, 4.4), a); assert.equal(I.at(50, 4.6), null); assert.equal(I.at(50, 4.6, 0.5), a);
  assert.equal(I.at(3001.5, 20), b); assert.equal(I.at(-6, 0), null);
  const root = new THREE.Group(), R = new Roads(root);
  R.set([a, b]);
  assert.equal(R.chunks.size, 2); assert.equal(R.pending, 2);
  R.build(() => 0, 0); assert.equal(root.children.length, 0, 'no more than one road a call'); R.build(() => 0, 0); assert.equal(root.children.length, 1); assert.ok(R.dirty);
  R.build((x) => (x < 1000 ? 0 : null)); assert.equal(R.count, 1); assert.equal(R.pending, 1);
  R.touch(); R.build(() => 0); assert.equal(R.count, 2); assert.equal(R.pending, 0);
  R.update(0, 0);
  const vis = root.children.map((m) => m.visible);
  assert.deepEqual(vis, [true, false], 'the chunk 3 km away is hidden');
  R.update(3000, 0); assert.deepEqual(root.children.map((m) => m.visible), [false, true]);
  R.dispose(); assert.equal(root.children.length, 0);
});

test('riding on a road: asphalt grips and rolls best, gravel between it and the trail', () => {
  const p = roadSurface({ cls: 'minor', paved: true }, null), g = roadSurface({ cls: 'service', paved: false }, null);
  const trailRoll = 0.014, offRoll = 0.045;
  assert.ok(p.roll < g.roll && g.roll <= trailRoll + 0.005 && p.roll < trailRoll);
  assert.ok(p.grip > g.grip && p.rough < g.rough && g.rough < 0.6);
  assert.equal(p.onTrail, false); assert.equal(p.road, 'minor');
  assert.ok(g.roll < offRoll);
});

test('roadMaterial: shader hooks land in three.js Lambert', () => {
  const m = roadMaterial(), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  m.onBeforeCompile(sh);
  assert.match(sh.vertexShader, /attribute vec4 rd;[\s\S]*vRd = rd;/);
  assert.match(sh.fragmentShader, /varying vec4 vRd;[\s\S]*diffuseColor\.rgb = mix\(c,/); assert.ok(sh.uniforms.tarMap.value.isTexture && m.transparent);
  assert.ok(m.polygonOffset);
});

test('a road that comes back round to itself: a roundabout and the street into it, mapped as one line, have no kerb of stones and no paint across each other', () => {
  // in from the west, once round, and out again to the east
  const pts = []; for (let x = -60; x < -10; x += 5) pts.push([x, 0]); for (let a = 180; a <= 540; a += 15) pts.push([Math.cos(a / 57.29578) * 10, Math.sin(a / 57.29578) * 10]);
  const list = layRoads([{ cls: 'secondary', w: 8, paved: true, bridge: false, lined: true, pts }]), ix = new RoadIndex(list), id = list[0].id, last = list[list.length - 1], len = last.s0 + last.pts.reduce((a, p, i) => a + (i ? Math.hypot(p[0] - last.pts[i - 1][0], p[1] - last.pts[i - 1][1]) : 0), 0);
  assert.equal(ix.at(-10, 0, 0.1, id), null, 'without saying where it asks from, a road is no other road to itself');
  assert.ok(ix.at(-10, 0, 0.1, id, false, len), 'its end lies on its own beginning'); assert.equal(ix.at(-40, 1, 0.1, id, false, 20), null, 'the bit it is on is not another road'); assert.equal(ix.at(-40, 0, 0.1, id, false, 26), null);
  // the round end of its last piece lies on tarmac all along its rim: open there, so no verge is drawn
  const g = roadGeo(); assert.ok(roadMesh(last, () => 0, g, { open: (x, z, r, s) => (ix.at(x, z, 0.1, r.id, false, s) ? 1 : 0), dirt: () => 0 })); let on = 0, all = 0;
  for (let i = 0; i < g.pos.length / 3; i++) { const x = g.pos[i * 3], z = g.pos[i * 3 + 2]; if (Math.hypot(x + 10, z) > 4.9 || Math.abs(z) > 3.5 || Math.hypot(x, z) < 6) continue;   // (not on the island)
    all++; on += g.look[i * 4] > 0 ? 1 : 0; } assert.ok(all >= 3 && on === all, `${on} of ${all}`);
  // a street going straight is as it was
  const st = layRoads([{ cls: 'minor', w: 5, paved: true, bridge: false, lined: false, pts: [[0, 0], [200, 0]] }]), j = new RoadIndex(st); for (let x = 1; x < 200; x += 7) for (const z of [-2, 0, 2]) assert.equal(j.at(x, z, 0.1, st[0].id, false, x), null);
});
