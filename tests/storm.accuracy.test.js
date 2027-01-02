// A thunderstorm (src/storm.js, src/storm-look.js, src/sound.js): the same lightning for the whole crew, thunder as long after it as sound takes, and no
// flicker that could hurt anybody.
// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STORM as S, Storm, strikeIn, strikesAt, flashOf, lightAt, thunderOf, boltWay, thundery, stormy, placeKey } from '../src/storm.js';
import { LOOKS, boltGeometry, Lightning } from '../src/storm-look.js';
import { THUNDER, rollOf } from '../src/sound.js';
import { LIGHTS, FLASH } from '../src/scene.js';
import { liveLight, rainy } from '../src/live.js';
import * as THREE from '../vendor/three.module.min.js';

const KEY = placeKey(50.1163, -122.9574), T0 = 1.9e9, near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`);
const day = (key = KEY) => { const out = []; for (let n = Math.floor(T0 / S.SLOT); out.length < 2000; n++) { const s = strikeIn(key, n); if (s) out.push(s); } return out; };

test('it storms when the weather there says so, darker than rain and as wet', () => {
  for (const c of [95, 96, 99]) assert.ok(thundery(c) && rainy(c)); for (const c of [0, 3, 45, 63, 71, 82, 86]) assert.ok(!thundery(c), `${c}`);
  const at = [50.1, -122.95, Date.parse('2026-07-01T20:00:00Z')], a = liveLight(LIGHTS, ...at, { code: 95, cloud: 100 }), b = liveLight(LIGHTS, ...at, { code: 63, cloud: 100 }); assert.equal(a.storm, true); assert.equal(b.storm, false); assert.equal(a.name, 'rain'); assert.equal(a.L.rain, 1); assert.equal(a.L.wet, 1); assert.ok(a.L.si < b.L.si && a.L.hi < b.L.hi);
  const n = liveLight(LIGHTS, 50.1, -122.95, Date.parse('2026-07-01T08:00:00Z'), { code: 95, cloud: 100 }); assert.equal(n.storm, true); assert.equal(n.name, 'night'); assert.ok(!liveLight(LIGHTS, ...at, { code: 2, cloud: 40 }).storm);
  const L = stormy(LIGHTS.rain); assert.equal(L.rain, 1); assert.deepEqual(L.dir, LIGHTS.rain.dir);
});
test('the same lightning for everybody there, worked out from the clock: some each minute, near and far, all round', () => {
  const a = day(), b = day(); assert.deepEqual(a, b); assert.notDeepEqual(a.slice(0, 20), day(placeKey(46.2, 6.8)).slice(0, 20));
  const each = (a.at(-1).at - a[0].at) / a.length; assert.ok(each > 12 && each < 20, `one each ${each.toFixed(1)} s`); for (const s of a) { assert.ok(s.d >= S.NEAR && s.d <= S.FAR); near(Math.hypot(s.x, s.z), s.d, 1e-6); }
  const q = [0, 0, 0, 0]; for (const s of a) q[(s.x > 0 ? 1 : 0) + (s.z > 0 ? 2 : 0)]++; for (const n of q) assert.ok(n > 400); assert.ok(a.filter((s) => s.d < 2500).length > 200 && a.filter((s) => s.d > 6000).length > 300);
  for (const s of a.slice(0, 50)) { assert.ok(strikesAt(KEY, s.at + 1).some((o) => o.seed === s.seed)); assert.ok(!strikesAt(KEY, s.at - 0.01).some((o) => o.seed === s.seed), 'never before its time'); }
});
test('nobody is flashed at: never more than two in any second, far under the three that can harm, and no step from dark to bright', () => {
  const a = day(); for (let i = 1; i < a.length; i++) assert.ok(a[i].at - a[i - 1].at >= S.GAP - 1e-6, `${a[i].at - a[i - 1].at}`); assert.ok(a.every((s) => !s.again || s.again >= 0.35));
  for (const s of a.slice(0, 60)) { let was = 0, peaks = 0, up = false, most = 0; for (let t = 0; t <= S.LASTS + 0.1; t += 1 / 240) { const v = flashOf(s, t); assert.ok(v >= 0 && v <= 1); assert.ok(v - was <= 1 / 240 / S.RISE + 1e-9, 'it comes up over several frames'); if (v > was + 1e-6) up = true; else if (up && v < was - 1e-6) { peaks++; up = false; } most = Math.max(most, v); was = v; } assert.equal(peaks, s.again ? 2 : 1); assert.ok(most > 0.97); assert.ok(was < 1e-3); }
  assert.ok(lightAt(700) > lightAt(3000) && lightAt(3000) > lightAt(9000) && lightAt(0) <= 1); assert.ok(S.CALM <= 0.3, 'and with less motion hardly any'); assert.ok(FLASH[0] < 1 && FLASH[1] > FLASH[0]);
  assert.match(readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), /prefers-reduced-motion/);
});
test('the thunder comes as late as sound takes from there, once, louder and sharper the nearer it was', () => {
  const s = day()[5], me = [300, -200], d = Math.hypot(s.x - me[0], s.z - me[1]), M = new Storm(), heard = []; let lit = 0;
  for (let t = s.at - 2; t < s.at + 32; t += 1 / 60) { const r = M.tick(KEY, t, ...me); if (r.strike && r.strike.seed === s.seed) lit++; for (const h of r.heard) if (h.s.seed === s.seed) heard.push([t, h.d]); }
  assert.equal(heard.length, 1); near(heard[0][0] - s.at, d / 343, 0.02); near(heard[0][1], d, 1e-6); near(lit / 60, S.LASTS, 0.05);
  const [a, b] = [thunderOf(900), thunderOf(7000)]; assert.ok(a.loud > b.loud && a.crack > 0.5 && b.crack === 0 && b.long > a.long && b.after > 20); assert.ok(thunderOf(700).loud <= 1);
  // the page slept, or the place changed: nothing of before comes at once
  assert.equal(M.tick(KEY, s.at + 4000, ...me).heard.length, 0); assert.equal(M.tick('1,1', s.at + 4000.02, ...me).heard.length, 0); assert.equal(M.stop().light, 0); assert.equal(M.key, null);
  for (const t of [a, b]) { const R = rollOf(77, t.long, t.crack); assert.deepEqual(R, rollOf(77, t.long, t.crack)); assert.ok(R.length > 3); for (let i = 1; i < R.length; i++) assert.ok(R[i][0] > R[i - 1][0] && R[i][0] < t.long); for (const [, v, soft] of R) assert.ok(v >= 0 && v <= 1 && soft > 0.01); } assert.ok(rollOf(3, 4, 0)[0][2] > rollOf(3, 4, 1)[0][2], 'far off it swells');
  assert.ok(THUNDER.BANDS.some(([f]) => f > 250), 'a phone can play some of it');
});
test('the bolt: from the cloud down to where it strikes, in crooked pieces, its branches off its own channel; drawn as wide as it is meant to be seen', () => {
  for (const seed of [1, 2, 99, 123456]) {
    const W = boltWay(seed, 1500), [m, ...twigs] = W; assert.deepEqual(W, boltWay(seed, 1500)); assert.equal(twigs.length, S.TWIGS); near(m.pts[0][1], 1500, 1e-9); assert.deepEqual(m.pts.at(-1), [0, 0]); assert.ok(m.pts.length > S.STEPS); let bend = 0; for (let i = 1; i + 1 < m.pts.length; i++) { const [a, b, c] = [m.pts[i - 1], m.pts[i], m.pts[i + 1]], u = Math.atan2(b[0] - a[0], a[1] - b[1]), v = Math.atan2(c[0] - b[0], b[1] - c[1]); bend += Math.abs(u - v); } assert.ok(bend > 2, `${bend}`);
    for (const t of twigs) assert.ok(m.pts.some((p) => p[0] === t.pts[0][0] && p[1] === t.pts[0][1]) && t.pts.at(-1)[1] > 0 && t.pts.at(-1)[1] < t.pts[0][1]);
    const g = boltGeometry(seed, 3000, 1500), P = g.attributes.position; near(Math.hypot(P.getX(0) - P.getX(1), P.getY(0) - P.getY(1)), 2 * 3000 * LOOKS.CORE, 1e-3); assert.ok(g.index.count / 3 < 1200);
  }
  const scene = new THREE.Scene(), L = new Lightning(scene), s = { ...day()[0], x: 0, z: -3000 }, eye = { x: 0, y: 900, z: 0 }; L.update(s, 0.06, eye, () => 400); assert.ok(L.bolt.visible && L.uniforms.k.value > 0.5); near(L.bolt.position.y, 400, 1e-9); near(L.bolt.rotation.y, 0, 1e-9, 'facing who looks'); L.update(s, 2, eye, () => 400); assert.ok(!L.bolt.visible); L.update(null); L.dispose(); assert.equal(scene.children.length, 0);
});
