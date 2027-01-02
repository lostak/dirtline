// Graphics programs are built before they are needed (src/ready.js): all of the first picture's behind the loading screen, each newcomer out of sight
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { Ready, Swap, READY, TRY, kindOf, asksWhy } from '../src/ready.js';

// a renderer that builds a program for each material and kind of mesh, done after `takes` ms of the clock
function fake(takes = 50) {
  const props = new Map(), c = { t: 0, target: 'screen', made: [], takes };
  const r = { getRenderTarget: () => c.target, setRenderTarget: (t) => { c.target = t; }, properties: { get: (m) => { if (!props.has(m)) props.set(m, {}); return props.get(m); } },
    compile(what, camera, scene) { what.traverse((o) => { for (const m of [].concat(o.material)) { const at = c.t + c.takes; c.made.push([o.name, c.target, scene.name]); props.get(m) || props.set(m, {}); props.get(m).currentProgram = { isReady: () => c.t >= at }; } }); } };
  return { c, ready: new Ready(r, () => c.t) };
}
const mesh = (name, material = new THREE.MeshLambertMaterial(), geometry = new THREE.BoxGeometry()) => Object.assign(new THREE.Mesh(geometry, material), { name }), named = (o, name) => Object.assign(o, { name });

test('the first picture: every kind of mesh once, for the target it draws to, and the wait ends when all is built', async () => {
  const { c, ready } = fake(200), near = named(new THREE.Scene(), 'near'), far = named(new THREE.Scene(), 'far'), wood = new THREE.MeshLambertMaterial();
  near.add(mesh('a', wood), mesh('b', wood), named(new THREE.InstancedMesh(new THREE.BoxGeometry(), wood, 3), 'many'), mesh('c')); near.children[3].visible = false; far.add(mesh('hill'));
  const said = [], step = setInterval(() => { c.t += 60; }, 5), left = await ready.all([[near, null, 'post'], [far, null, 'post']], (k) => said.push(k)); clearInterval(step);
  assert.equal(left, 0); assert.deepEqual(c.made, [['a', 'post', 'near'], ['many', 'post', 'near'], ['hill', 'post', 'far']]); assert.equal(c.target, 'screen', 'put back'); assert.equal(said[0], 0); assert.equal(said.at(-1), 1);
  c.made.length = 0; ready.look(near, null, 'post'); assert.deepEqual(c.made, []); assert.ok(near.children.every((o) => o.layers.mask === 1), 'none of them has to wait again');
});

test('what is not in the picture at the start is built while you ride, one at a time, and the loading screen does not wait for it', async () => {
  const { c, ready } = fake(200), s = named(new THREE.Scene(), 'near'), ghost = new THREE.Group(), parts = [1, 2, 3].map((i) => mesh('ghost' + i)), stars = mesh('stars'), shade = mesh('shade'), gone = mesh('gone'); ghost.visible = stars.visible = shade.visible = gone.visible = false; shade.userData.soon = true;
  ghost.add(...parts); s.add(mesh('ground'), ghost, gone, stars, shade); const step = setInterval(() => { c.t += 60; }, 5); await ready.all([[s, 'cam', 'post']]); clearInterval(step);
  assert.deepEqual(c.made.map((m) => m[0]), ['ground', 'shade'], 'and what comes into it at once is ready'); c.made.length = 0; s.remove(gone);
  let n = 0; for (let i = 0; i < READY.STEP * 6; i++) { ready.look(s, 'cam', 'post'); c.t += 16; assert.ok(c.made.length - n <= 1, 'one in a frame'); n = c.made.length; }
  assert.deepEqual(c.made, ['ghost1', 'ghost2', 'ghost3', 'stars'].map((k) => [k, 'post', 'near']), 'all of them, for the right target, but not what was thrown away'); assert.equal(ready.later.length, 0);
  c.t += 300; ready.look(s, 'cam', 'post'); assert.ok([...parts, stars].every((o) => o.layers.mask === 1), 'as they were');
  // one that shows up while its program is being built waits for it
  const two = fake(200), q = new THREE.Scene(), late = mesh('late'); late.visible = false; q.add(late); await two.ready.all([[q, null, null]]); for (let i = 0; i < READY.STEP; i++) two.ready.look(q, null, null); late.visible = true; two.ready.look(q, null, null); assert.equal(late.layers.mask, 0); two.c.t += 201; two.ready.look(q, null, null); assert.equal(late.layers.mask, 1);
});

test('a phone that is slow to build does not keep you out for good', async () => {
  const { c, ready } = fake(1e9), s = new THREE.Scene(); s.add(mesh('a')); const step = setInterval(() => { c.t += 900; }, 5), left = await ready.all([[s, null, null]]); clearInterval(step); assert.equal(left, 1); assert.ok(c.t >= READY.LOAD && c.t < READY.LOAD * 2);
});

test('a newcomer is out of sight until its program is there, then as it was; a few kinds a frame; the ground never waits', () => {
  const { c, ready } = fake(50), s = new THREE.Scene(), all = Array.from({ length: 8 }, (_, i) => mesh(`m${i}`)), ground = mesh('ground', Object.assign(new THREE.MeshLambertMaterial(), { userData: { vital: true } })); all[2].layers.set(3); const was = all.map((o) => o.layers.mask);
  s.add(ground, ...all); const frame = () => { ready.look(s, null, 'post', (o) => !!o.material.userData.vital); c.t += 16; };
  let made = 0, frames = 0; while (ready.held.length || !frames) { frame(); frames++; assert.ok(c.made.length - made <= READY.FRESH, `${c.made.length - made} in one frame`); made = c.made.length; assert.equal(ground.layers.mask, 1);
    for (const [i, o] of all.entries()) if (o.layers.mask) { assert.equal(o.layers.mask, was[i]); assert.ok(ready.built(o) && c.made.some(([n]) => n === o.name), `${o.name} is shown with its program built`); } assert.ok(frames < 40); }
  assert.ok(all.every((o, i) => o.layers.mask === was[i])); assert.equal(c.made.length, 8); assert.ok(frames < 10, `${frames} frames`);
  s.add(mesh('again', all[0].material)); frame(); assert.equal(s.children.at(-1).layers.mask, 1, 'the same kind needs no wait'); s.add(named(new THREE.InstancedMesh(new THREE.BoxGeometry(), all[0].material, 2), 'other')); frame(); assert.equal(s.children.at(-1).layers.mask, 0, 'another kind of mesh is another program');
});

test('nothing stays hidden: not what is slow, not what was thrown away meanwhile, not what is a child of something hidden', () => {
  const { c, ready } = fake(1e9), s = new THREE.Scene(), a = mesh('a'), child = mesh('child'); a.add(child); s.add(a); ready.look(s, null, null); assert.deepEqual([a.layers.mask, child.layers.mask], [0, 0]); s.remove(a);
  c.t += READY.HOLD + 1; ready.look(s, null, null); assert.deepEqual([a.layers.mask, child.layers.mask, ready.held.length], [1, 1, 0]);
  const hidden = mesh('off'); hidden.visible = false; s.add(hidden); const n = c.made.length; ready.look(s, null, null); assert.equal(c.made.length, n, 'what is not in the picture costs nothing'); hidden.visible = true; ready.look(s, null, null); assert.equal(c.made.length, n + 1);
});

test('held twice is not hidden for good: one that waits already and gets another shape meanwhile comes back as it was', async () => {
  const { c, ready } = fake(200), s = new THREE.Scene(), o = mesh('house'); o.visible = false; s.add(o); const step = setInterval(() => { c.t += 60; }, 5); await ready.all([[s, null, null]]); clearInterval(step);
  o.visible = true; ready.look(s, null, null); assert.equal(o.layers.mask, 0, 'it waits'); o.visible = false;
  o.geometry = new THREE.BoxGeometry(); o.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(72), 3));
  for (let i = 0; i < READY.STEP * 2; i++) ready.look(s, null, null);   // its turn among those out of the picture, another kind of mesh by now
  c.t += READY.HOLD + 1; for (let i = 0; i < 3; i++) { ready.look(s, null, null); c.t += READY.HOLD + 1; } assert.equal(o.layers.mask, 1); assert.equal(ready.held.length, 0);
});

test('kinds: what three.js makes another program for', () => {
  const g = new THREE.BoxGeometry(), m = new THREE.MeshLambertMaterial(), base = new THREE.Mesh(g, m), inst = new THREE.InstancedMesh(g, m, 2), tint = new THREE.InstancedMesh(g, m, 2), shade = new THREE.Mesh(g, m), skin = new THREE.SkinnedMesh(g, m); tint.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(6), 3); shade.receiveShadow = true;
  assert.equal(new Set([base, inst, tint, shade, skin, new THREE.Points(g, m), new THREE.LineSegments(g, m)].map(kindOf)).size, 7); assert.equal(kindOf(base), kindOf(new THREE.Mesh(new THREE.SphereGeometry(), m)));
});

test('the game waits for it behind the loading screen, for the target it draws to, and nothing builds for the wrong one', () => {
  const m = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), at = (s) => { const i = m.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at('await ready.all([...S.passes(pic.post ? post.rt : null') < at("$('loading').classList.add('hide'); $('map')")); assert.ok(at('const to = pic.post ? post.rt : null; ready.look(S.scene, S.camera, to, vital); ready.ahead(S.farScene, S.farCam, to);') < at('post.render(S.scene')); assert.ok(!/renderer\.compile\(/.test(m));
  assert.match(readFileSync(new URL('../src/world.js', import.meta.url), 'utf8'), /export function groundMaterial[\s\S]{0,300}userData\.vital = true/);
});

// a change of the graphics that wants every program anew (Swap): the picture you ride in stays, the other is made beside it
function beside(takes = 50, shades = false) {
  const { c, ready } = fake(takes), r = ready.r, drawnIn = [], state = { shadows: false }; r.shadowMap = { autoUpdate: true }; r.setScissor = () => {}; r.setScissorTest = (on) => { c.cut = on; };
  r.render = (s, cam) => { const seen = []; s.traverse((o) => { if (o.isMesh && o.layers.test(cam.layers)) seen.push(o.name); }); drawnIn.push([seen.join(), c.target, state.shadows, r.shadowMap.autoUpdate, c.cut || !!(c.target && c.target.scissorTest)]); };
  const s = named(new THREE.Scene(), 'near'), cam = new THREE.PerspectiveCamera(), target = new THREE.WebGLRenderTarget(4, 4), swap = new Swap(ready, (f) => { state.shadows = true; f(); state.shadows = false; }, () => [[s, cam, target]], shades); c.target = 'screen';
  return { c, ready, s, cam, target, swap, drawnIn, state };
}
test('another picture is made beside the one you ride in: a few programs a frame, each tried out alone, everything put back', () => {
  const { c, ready, s, cam, target, swap, drawnIn, state } = beside(50, true), wood = new THREE.MeshLambertMaterial(), all = [mesh('a', wood), mesh('b', wood), ...Array.from({ length: 7 }, (_, i) => mesh('m' + i))], ghost = mesh('ghost'), sun = new THREE.DirectionalLight(), gate = mesh('gate'); all[2].castShadow = true; all[3].layers.mask = 0; ghost.visible = false; gate.userData.untried = true; s.add(sun, ...all, ghost, gate);
  const masks = all.map((o) => o.layers.mask); let frames = 0, made = 0; while (!swap.step()) { assert.ok(c.made.length - made <= READY.BESIDE); made = c.made.length; assert.equal(c.target, 'screen'); assert.equal(state.shadows, false); assert.deepEqual(all.map((o) => o.layers.mask), masks); assert.equal(cam.layers.mask, 1); assert.ok(all.every((o) => o.frustumCulled)); assert.equal(ready.r.shadowMap.autoUpdate, true); assert.equal(target.scissorTest, false); c.t += 16; if (++frames === 6) s.add(mesh('late')); assert.ok(frames < 60); }
  assert.deepEqual(c.made.map((m) => m[0]), ['a', 'm0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'gate', 'late'], 'one of each kind, what came in meanwhile too'); assert.deepEqual(drawnIn.map((d) => d[0]), ['a', 'm0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'late'], 'each by itself');
  assert.ok(drawnIn.every((d) => d[1] === target && d[2] && d[4]), 'into the new target, with the new shadows, a pixel of it'); assert.deepEqual(drawnIn.filter((d) => d[3]).map((d) => d[0]), ['m0'], 'only what throws a shadow draws the shadow map'); assert.ok(sun.layers.test(Object.assign(new THREE.Layers(), { mask: 1 << TRY })), 'the light falls on it');
  // it takes over: nothing in it waits, and what is out of sight follows
  swap.done(); c.made.length = 0; ready.look(s, cam, target); assert.deepEqual(c.made, []); assert.ok(all.every((o, i) => o.layers.mask === masks[i])); for (let i = 0; i < READY.STEP * 3; i++) ready.look(s, cam, target); assert.deepEqual(c.made.map((m) => m[0]), ['ghost']);
});
test('nothing is tried out before its program is built, and a device that never gets there is not kept waiting for ever', () => {
  const { c, s, swap, drawnIn } = beside(1e9); s.add(mesh('a')); let n = 0; while (!swap.step()) { c.t += 1000; assert.equal(drawnIn.length, 0); assert.ok(++n < 200); } assert.ok(c.t > READY.GIVEUP);
  const slow = beside(0); slow.s.add(...Array.from({ length: 4 }, (_, i) => mesh('m' + i))); const was = slow.ready.r.render; slow.ready.r.render = (...a) => { slow.c.t += 300; was(...a); };   // a browser that builds them on the spot: one a frame
  let had = 0; while (!slow.swap.step()) { assert.ok(slow.drawnIn.length - had <= 1); had = slow.drawnIn.length; } assert.equal(had, 4);
});
test('another picture from now on: what was known of the old one is not taken for it', () => {
  const { c, ready } = fake(50), s = new THREE.Scene(), a = mesh('a'); s.add(a); ready.look(s, null, null); c.t += 100; ready.look(s, null, null); assert.equal(c.made.length, 1); ready.renew(); ready.look(s, null, 'post'); assert.equal(c.made.length, 2); assert.equal(a.layers.mask, 0);
});

test('the far view: what comes into it is started before it is turned on, one at a time, and nothing of it is ever taken out', () => {
  const { c, ready } = fake(50), far = named(new THREE.Scene(), 'far'), ring = new THREE.Group(), hills = [1, 2, 3].map((i) => mesh('hill' + i)); ring.visible = false; ring.add(...hills); far.add(ring);
  let n = 0; for (let i = 0; i < READY.STEP * 5; i++) { ready.ahead(far, 'cam', 'post'); c.t += 16; assert.ok(c.made.length - n <= 1, 'one in a frame'); n = c.made.length; assert.ok(hills.every((o) => o.layers.mask === 1)); }
  assert.deepEqual(c.made, ['hill1', 'hill2', 'hill3'].map((k) => [k, 'post', 'far']), 'all of them, for where they are drawn'); assert.ok(hills.every((o) => ready.built(o)), 'built by the time the far view comes on');
  ring.visible = true; for (let i = 0; i < READY.STEP * 2; i++) ready.ahead(far, 'cam', 'post'); assert.equal(c.made.length, 3, 'and once is enough');
  ring.add(mesh('moon'), mesh('bird')); ready.ahead(far, 'cam', 'post'); assert.equal(c.made.length, 5, 'what is seen at once is started at once');
});

test('the driver is only asked what went wrong where somebody reads it: here and in the checks, not while people ride', () => {
  assert.equal(asksWhy({ webdriver: false }, { hostname: 'lostak.github.io' }), false); assert.equal(asksWhy({}, { hostname: 'localhost.example.com' }), false); assert.equal(asksWhy(undefined, undefined), false);
  assert.equal(asksWhy({ webdriver: true }, { hostname: 'lostak.github.io' }), true); for (const hostname of ['localhost', '127.0.0.1', '[::1]']) assert.equal(asksWhy({}, { hostname }), true);
  for (const f of ['scene', 'garage']) assert.match(readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8'), /checkShaderErrors = asksWhy\(/);
});
