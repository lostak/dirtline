// Creeks (src/creek.js): where they run, how fast, what is built of them and when.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { CREEK, flowSpeed, foamShare, stations, strip, strayAt, wideAt, stonesAt, creekMaterial, Creeks } from '../src/creek.js';

test('faster and whiter the steeper it is', () => {
  assert.equal(flowSpeed(0), CREEK.FLOW_MIN); assert.ok(flowSpeed(0.05) < flowSpeed(0.1) && flowSpeed(0.2) < 3, 'as fast as creeks run'); assert.ok(Math.abs(flowSpeed(0.04) - CREEK.FLOW_V * 0.2) < 1e-9);
  assert.equal(foamShare(0.01), 0); assert.equal(foamShare(0.2), 1); assert.ok(foamShare(0.08) > 0.2 && foamShare(0.08) < 0.8);
});

test('stations: even steps from end to end, facing along the line, corners rounded', () => {
  const P = stations([[0, 0], [30, 0], [30, 41]]); assert.deepEqual(P[0].slice(0, 2), [0, 0]); assert.ok(Math.hypot(P.at(-1)[0] - 30, P.at(-1)[1] - 41) < 1e-9); assert.ok(Math.abs(P.at(-1)[4] - 71) < 1e-9);
  for (let k = 1; k < P.length; k++) { assert.ok(Math.abs(P[k][4] - P[k - 1][4] - 71 / (P.length - 1)) < 1e-9); assert.ok(Math.abs(Math.hypot(P[k][2], P[k][3]) - 1) < 1e-9); }
  assert.ok(P.some((p) => p[2] > 0.2 && p[3] > 0.2), 'round the corner'); assert.deepEqual(stations([[1, 1], [1, 1]]), []);
});

const ground = (x, z) => 600 - z * 0.1 - Math.max(0, z - 30) * 0.15 + x * 0.02;   // falls 10% toward +z, 25% past z 30
const build = (pts, w = 2.2, g = ground) => { const P = stations(pts), out = { pos: [], creek: [], idx: [] }; return { P, out, ok: strip(P, 0, P.length - 1, w, g, out) }; };
test('the strip: on the ground, water as wide as mapped, stones beside it, facing the sky, running downhill whichever way it was drawn', () => {
  for (const back of [false, true]) {
    const pts = [[300, 0], [300, 60]], { P, out, ok } = build(back ? pts.reverse() : pts); assert.ok(ok); assert.equal(out.pos.length / 3, P.length * 4); assert.equal(out.idx.length, (P.length - 1) * 18); let wide = 0;
    for (let i = 0; i < out.pos.length / 3; i++) {
      const [x, y, z] = out.pos.slice(i * 3), [s, c, hw, g] = out.creek.slice(i * 4), up = y - ground(x, z); assert.ok(up > 0 && up < 0.2, `${up.toFixed(3)} m over the ground`);
      assert.ok(Math.abs(s - (back ? 60 - z : z)) < 1e-6); assert.ok(Math.abs(Math.abs(x - 300) - Math.abs(c)) <= CREEK.WANDER + 1e-6); assert.ok(hw >= 1.1 * CREEK.WIDE[0] - 1e-9 && hw <= 1.1 * CREEK.WIDE[1] + 1e-9); assert.ok(Math.abs(c) === hw || Math.abs(Math.abs(c) - hw - CREEK.BANK) < 1e-9); wide += hw / (out.pos.length / 3);
      assert.ok(back ? g < 0 : g > 0, 'downhill'); if (z < 25) assert.ok(Math.abs(Math.abs(g) - 0.1) < 0.012, `${g}`); if (z > 38) assert.ok(Math.abs(Math.abs(g) - 0.25) < 0.012);
    }
    assert.ok(wide > 0.9 && wide < 1.35); const V = (i) => new THREE.Vector3(...out.pos.slice(i * 3, i * 3 + 3));
    for (let k = 0; k < out.idx.length; k += 3) { const a = V(out.idx[k]), n = V(out.idx[k + 1]).sub(a).cross(V(out.idx[k + 2]).sub(a)); assert.ok(n.y > 0, `triangle ${k / 3}`); }
  }
  // cut in two at a map tile's edge, or in pieces: the ends meet
  const a = build([[0, 0], [40, 9]]).out, b = build([[40, 9], [80, 18]]).out, end = a.pos.slice(-12), start = b.pos.slice(0, 12); end.forEach((v, i) => assert.ok(Math.abs(v - start[i]) < 1e-6));
  assert.equal(build([[0, 0], [40, 9]], 2.2, () => null).out.pos.length, 0); for (let i = 0; i < 500; i++) { const x = i * 7.3, z = i * 3.1; assert.ok(Math.abs(strayAt(x, z)) <= CREEK.WANDER && wideAt(x, z) >= CREEK.WIDE[0] - 1e-9 && wideAt(x, z) <= CREEK.WIDE[1] + 1e-9); }
});

test('its edge is always cut away inside the strip, never along it', () => {
  // the shader: in = half - |across| + (drift - 0.5) * 0.9 + (grit - 0.5) * 0.4; gone below -0.3 - 0.5 grit - 0.3 (drift - 0.3)
  const src = creekShader(); assert.ok(src.includes('(drift - 0.5) * 0.9 + (s2.g - 0.5) * 0.4') && src.includes('lip = inW + 0.3 + 0.5 * s1.g + 0.3 * (drift - 0.3); if (lip < 0.0) discard;'));
  let worst = 0; for (let d = 0.1; d <= 0.9; d += 0.1) for (let g = 0.1; g <= 0.9; g += 0.1) for (let h = 0.1; h <= 0.9; h += 0.1) worst = Math.max(worst, (d - 0.5) * 0.9 + (g - 0.5) * 0.4 + 0.3 + 0.5 * h + 0.3 * (d - 0.3)); assert.ok(worst <= CREEK.BANK, `${worst.toFixed(2)} of ${CREEK.BANK} m`);
});
function creekShader() { const m = creekMaterial({ time: { value: 0 }, horizon: { value: null }, zenith: { value: null }, detail: null, sward: null }), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader }; m.onBeforeCompile(sh); assert.ok(sh.vertexShader.includes('vCreek = creek;')); return sh.fragmentShader; }
test('the shader runs on the same numbers, and never winds its pattern up', () => {
  const f = creekShader(); assert.ok(f.includes(`smoothstep(${CREEK.FOAM[0].toFixed(3)}, ${CREEK.FOAM[1].toFixed(3)}, grade)`) && f.includes(`max(${CREEK.FLOW_MIN.toFixed(3)}, ${CREEK.FLOW_V.toFixed(3)} * sqrt(grade))`));
  // the pattern is carried for one period at most, and each copy is unseen when it starts over
  assert.ok(!/time \* (fspd|run)/.test(f) && f.includes('turn = abs(1.0 - 2.0 * p1)') && f.includes('mix(k1.r, k2.r, turn)')); assert.ok(f.includes('treeSS.y') && f.includes('discard'));
});

test('stones: always the same, in and beside the water, small, none where it is not free', () => {
  const P = stations([[0, 0], [400, 100]]), S = P.flatMap((p) => stonesAt(p, 2.2)); assert.deepEqual(S, P.flatMap((p) => stonesAt(p, 2.2))); assert.ok(S.length > P.length * 0.6 && S.length < P.length * 2.5, `${S.length} at ${P.length}`);
  const off = (q) => Math.abs((q.z - q.x / 4) / Math.hypot(1, 0.25)); assert.ok(S.every((q) => q.kind === 'rock' && q.r >= 0.16 && q.r < 0.6 && q.h < q.r && off(q) < 1.1 * CREEK.WIDE[1] + CREEK.BANK)); assert.ok(S.some((q) => off(q) < 0.8) && S.some((q) => off(q) > 1.2));
  const c = new Creeks(new THREE.Group(), new THREE.MeshLambertMaterial()); c.set([{ w: 2.2, pts: [[0, 0], [400, 100]] }]); const all = c.stones(200, 50, 40, () => true), some = c.stones(200, 50, 40, (x) => x > 200); assert.ok(all.length > 8 && some.length < all.length && some.every((q) => q.x > 200) && all.every((q) => Math.hypot(q.x - 200, q.z - 50) < 40));
  assert.ok(c.near(200, 50) && c.near(200, 50.9) && !c.near(200, 56)); for (let x = 5; x < 395; x += 0.7) assert.ok(c.near(x, x / 4), `gap at ${x}`);
});

test('only the creeks round the rider are built, once, and again when they have moved or ground came in', () => {
  const root = new THREE.Group(), c = new Creeks(root, new THREE.MeshLambertMaterial()); assert.equal(c.update(0, 0, ground), false);
  // through a lake its line goes on, but no creek is drawn there
  c.set([{ w: 7, pts: [[0, 0], [100, 0]] }], (x) => x > 40 && x < 70); assert.equal(c.lines.length, 2); assert.ok(c.lines[0].P.at(-1)[0] > 40 && c.lines[0].P.at(-1)[0] < 44 && c.lines[1].P[0][0] >= 70); assert.ok(!c.near(55, 0) && c.near(20, 0));
  c.set(Array.from({ length: 60 }, (_, i) => ({ w: 2.2, pts: [[-3000, i * 100 - 3000], [3000, i * 100 - 2990]] })));
  assert.equal(c.update(0, 0, ground), true); const m = c.mesh, tris = m.geometry.index.count / 3; assert.ok(tris > 500 && tris < 12000, `${tris} of ${60 * 6000 / 3.5 * 6 | 0}`); const P = m.geometry.attributes.position;
  let far = 0; for (let i = 0; i < P.count; i++) far = Math.max(far, Math.hypot(P.getX(i), P.getZ(i))); assert.ok(far < CREEK.FAR + CREEK.MOVE + 5 && far > CREEK.FAR - 20);
  assert.equal(c.update(CREEK.MOVE - 1, 0, ground, true), false); assert.equal(c.mesh, m); assert.equal(c.update(CREEK.MOVE + 1, 0, ground), true); assert.notEqual(c.mesh, m); assert.equal(root.children.length, 1);
  // half of the ground is still on its way: that half waits, and comes when it is in
  const half = (x, z) => (x > 40 ? null : ground(x, z)); c.update(300, 0, half); assert.ok(c.at.waits > 0 && c.mesh); assert.equal(c.update(300, 0, ground, false), false); assert.equal(c.update(300, 0, ground, true), true); assert.equal(c.at.waits, 0); c.dispose(); assert.equal(root.children.length, 0);
});
test('a wash ends in sand that thins out, not in a cut edge; a stream\'s stones still end where they end', () => {
  const src = creekShader(), m = creekMaterial({ time: { value: 0 }, horizon: { value: null }, zenith: { value: null }, detail: null, sward: null }); assert.ok(m.transparent && m.depthWrite); const line = src.match(/if \(vCreek\.z < 0\.0\) diffuseColor\.a = smoothstep\(0\.0, ([\d.]+), lip - ([\d.]+) \* s1\.g \+ ([\d.]+) \* \(drift - 0\.5\) \+ ([\d.]+)\);/); assert.ok(line, 'only where there is a wash'); const [thin, g, d, more] = line.slice(1).map(Number); assert.equal(thin, CREEK.DRY.THIN);
  // at the cut (lip 0) hardly any sand lies, whatever the texture says there; a good metre in it lies thick
  const a = (lip, s, dr) => { const t = Math.min(1, Math.max(0, (lip - g * s + d * (dr - 0.5) + more) / thin)); return t * t * (3 - 2 * t); }; let edge = 0, n = 0; for (let s = 0.1; s < 0.9; s += 0.1) for (let dr = 0.3; dr < 0.7; dr += 0.1) { edge += a(0, s, dr); n++; assert.ok(a(0, s, dr) < 0.3, `${a(0, s, dr)}`); assert.ok(a(1.6, s, dr) > 0.95); } assert.ok(edge / n < 0.06, `${edge / n}`);
});
