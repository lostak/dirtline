// Who is under the helmet (src/person.js): the same person on every phone, all of them different, and what you pick is what shows
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { YOU, PARTS, person, codeOf, cleanYou, withPart, draw, numbered } from '../src/person.js';
import { buildRider } from '../src/model.js';
import { headParts } from '../src/body.js';
import { Crew } from '../src/crew.js';
import { printCss } from '../src/garage.js';
import { CROWD } from '../src/crowd.js';

const lin = (hex) => new THREE.Color(hex).toArray(), near = (a, b, e = 0.004) => a.every((v, i) => Math.abs(v - b[i]) < e);

test('six digits say it all: each part alone, anything unreadable is the first of each', () => {
  assert.equal(PARTS.length, 6); for (const k of PARTS) { assert.ok(YOU[k].all.length <= 10); assert.equal(new Set(YOU[k].all.map((o) => o.name)).size, YOU[k].all.length); }
  for (const bad of ['', null, undefined, 7, {}, 'zzzzzz', '99999999', '<b>', '-1-1-1']) assert.match(cleanYou(bad), /^[0-5]{6}$/); assert.equal(cleanYou(''), '000000'); assert.equal(cleanYou('9a3'), '003000');
  for (const k of PARTS) YOU[k].all.forEach((_, i) => { const c = withPart('123450', k, i), p = person(c); assert.equal(p[k], i); for (const o of PARTS) if (o !== k) assert.equal(p[o], person('123450')[o]); assert.equal(codeOf(p), c); });
  assert.equal(withPart('123450', 'skin', 42), '123450'); assert.equal(withPart('123450', 'nose', 1), '123450');
});

test('a drawn rider can be anybody, and the riders of a race are the same people on two phones but not alike', () => {
  const n = {}; let a = 5; const rnd = () => (a = (a * 48271) % 2147483647) / 2147483647, N = 6000;
  for (let i = 0; i < N; i++) { const p = person(draw(rnd)); for (const k of PARTS) (n[k] ||= {})[p[k]] = (n[k][p[k]] || 0) + 1; }
  for (const k of PARTS) for (let i = 0; i < YOU[k].all.length; i++) { const s = n[k][i] / N, want = k === 'hair' ? (i ? 0.5 * 1 / 6 : 0.5 + 0.5 / 6) : 1 / 6; assert.ok(Math.abs(s - want) < 0.03, `${k} ${i}: ${s}`); }
  for (const edge of [0, 1]) assert.equal(cleanYou(draw(() => edge)), draw(() => edge));
  const all = Array.from({ length: CROWD.KITS.length ** 3 }, (_, i) => numbered(i)); assert.deepEqual(all, all.map((_, i) => numbered(i))); assert.ok(new Set(all).size > 960, `${new Set(all).size} of ${all.length}`);
  let same = 0; for (let i = 1; i < all.length; i++) same += [...all[i]].filter((c, j) => c === all[i - 1][j]).length; assert.ok(same / all.length < 1.6, `neighbours share ${same / all.length} of 6`);
});

// what the drawing makes of a colour baked into the gear, with this rider's own tones (body.js wearTights)
const worn = (mat, c) => {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; mat.onBeforeCompile(sh); const U = sh.uniforms, ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const [, a, b, s0, s1, h] = sh.fragmentShader.match(/bare = smoothstep\(([\d.]+), ([\d.]+), leg\.r[^;]*?sock = smoothstep\(([\d.]+), ([\d.]+), leg\.g\), hair = step\(leg\.g \* ([\d.]+)/s).map(Number);
  const bare = ss(a, b, c[0] / Math.max(c[2], 0.001)), sock = ss(s0, s1, c[1]), hair = c[2] >= c[1] * h; const one = (u) => u.value.toArray();
  return { bare, sock, hair, c: hair ? one(U.whoHair) : c.map((v, i) => v * (1 + (one(U.whoSkin)[i] - 1) * bare) * (1 + (one(U.whoSock)[i] - 1) * sock)) };
};
test('the tones you pick are the tones on the rider, and nothing else changes colour with them', () => {
  for (const n of [0, 1, 2, 3, 4, 5]) {
    const you = `${n}${n}0${n}${n}${n}`, r = buildRider({ you }), [, pants, gear] = r.userData.skin.meshes, C = gear.geometry.attributes.color, seen = { bare: 0, sock: 0, plain: 0 };
    assert.ok(near(pants.material.color.toArray(), lin(YOU.shorts.all[n].color)));
    for (let i = 0; i < C.count; i++) { const c = [C.getX(i), C.getY(i), C.getZ(i)], w = worn(gear.material, c); assert.ok(!w.hair, 'no hair on the legs'); if (w.bare > 0.99) { seen.bare++; assert.ok(near(w.c, lin(YOU.skin.all[n].color))); } else if (w.sock > 0.99) { seen.sock++; assert.ok(near(w.c, lin(YOU.socks.all[n].color))); } else { seen.plain++; assert.ok(near(w.c, c, 1e-6), `${c}`); } }
    assert.ok(seen.bare > 40 && seen.sock > 40 && seen.plain > 500, JSON.stringify(seen));
    const H = headParts(), lens = r.userData.head.children.find((m) => m.geometry === H.lens); assert.ok(near(lens.material.color.toArray(), lin(YOU.lens.all[n].color)));
  }
});

test('long hair hangs from under the shell down the back, only on who has it, and costs little', () => {
  const H = headParts(), has = (you, g) => buildRider({ you }).userData.head.children.some((m) => m.geometry === g); assert.ok(has('000000', H.dark) && !has('000000', H.long)); assert.ok(has('030000', H.long) && !has('030000', H.dark));
  const C = H.long.attributes.color, P = H.long.attributes.position, mat = buildRider({ you: '030000' }).userData.skin.meshes[2].material; let n = 0, box = new THREE.Box3();
  for (let i = 0; i < C.count; i++) { const w = worn(mat, [C.getX(i), C.getY(i), C.getZ(i)]); if (w.hair) { n++; assert.ok(near(w.c, lin(YOU.hair.all[3].color))); box.expandByPoint(new THREE.Vector3().fromBufferAttribute(P, i)); } }
  assert.ok(n > 300, `${n}`); assert.ok(box.min.z > 0.07 && box.max.y < 0 && box.min.y < -0.2 && Math.abs(box.min.x) < 0.09 && box.max.x < 0.09, JSON.stringify(box));
  assert.ok((H.long.index.count - H.dark.index.count) / 3 < 1200);
  assert.equal(buildRider({ you: '030000' }).userData.head.children.length, buildRider().userData.head.children.length, 'no more to draw');
});

test('each jersey print is its own, in the drawing and in the garage', () => {
  const kits = YOU.print.all.map((_, i) => { const m = buildRider({ you: `00${i}000` }).userData.skin.meshes[0].material, sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; m.onBeforeCompile(sh); return [sh.uniforms.uKit.value, m.customProgramCacheKey(), sh.fragmentShader]; });
  assert.deepEqual(kits.map((k) => k[0]), [0, 1, 2, 3, 4, 5]); assert.equal(new Set(kits.map((k) => k[1])).size, 1, 'one program for all'); assert.equal(new Set(kits.map((k) => k[2])).size, 1);
  assert.equal(new Set(YOU.print.all.map((_, i) => printCss(i, '#112233', '#eeeeee'))).size, 6);
});

test('friends see who you are: in the list, when you change, and rubbish from the net does no harm', () => {
  const c = new Crew(() => ({}), { id: 'me', name: 'Me', frame: 'red', jersey: 'red', helmet: 'red', rims: 'red', you: '123450' }, { RTC: null }); assert.equal(c.card().you, '123450');
  const from = {}, list = (you) => c.syncPeers([{ id: 'f', name: 'F', you }], from);
  list('543210'); assert.equal(c.peers.get('f').you, '543210'); list('003000'); assert.equal(c.peers.get('f').you, '003000'); list({ x: 1 }); assert.equal(c.peers.get('f').you, '000000'); list(undefined); assert.equal(c.peers.get('f').you, '000000');
});
