// Which out-of-view friends get an arrow, and where it stands (src/finder.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIND, bearing, outOfView, lost, edgeSpot, layOut } from '../src/finder.js';
import * as THREE from '../vendor/three.module.min.js';

const zone = { l: 10, r: 402, t: 458, b: 671 }, near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('the way to a friend, through a real camera: ahead, right, left, behind, whichever way it looks', () => {
  for (const yaw of [0, 1, 2.5, -2]) {
    const c = new THREE.PerspectiveCamera(60, 0.45, 0.1, 5000); c.position.set(100, 20, -50); c.rotation.set(-0.2, yaw, 0, 'YXZ'); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    const at = (a, d) => { const v = new THREE.Vector3(100 - Math.sin(yaw - a) * d, 20, -50 - Math.cos(yaw - a) * d).applyMatrix4(c.matrixWorldInverse); return bearing(v.x, v.z); };
    near(at(0, 50), 0); for (const a of [Math.PI / 2, -Math.PI / 2]) near(at(a, 80), a, 0.03); near(Math.abs(at(Math.PI, 40)), Math.PI);
    assert.ok(at(0.8, 50) > 0.7 && at(-0.8, 50) < -0.7);
  }
});

test('an arrow comes at the edge of the view and goes only well inside it', () => {
  assert.equal(outOfView(0.5, 30, false), false); assert.equal(outOfView(1.1, 30, false), true); assert.equal(outOfView(0, -5, false), true, 'behind, though it projects to the middle');
  assert.equal(outOfView(0.98, 30, false), false); assert.equal(outOfView(0.98, 30, true), true, 'no flicker'); assert.equal(outOfView(-0.9, 30, true), false);
});

test('a crew: the three nearest as far as they are drawn; strangers: two, and only close by', () => {
  const rs = [10, 90, 150, 190, 900, 2500].map((d, i) => ({ id: i, d, out: i !== 1 }));
  assert.deepEqual(lost(rs, true, 1800).map((r) => r.id), [0, 2, 3]); assert.deepEqual(lost(rs, false, 1800).map((r) => r.id), [0, 2]);
  assert.deepEqual(lost(rs.slice(4), true, 1800).map((r) => r.id), [4]); assert.deepEqual(lost(rs.slice(4), false, 1800), []);
});

test('it stands on the edge of the box, on the friend\'s side, and slides without a jump as you turn', () => {
  let was = null;
  for (let k = 0; k <= 720; k++) {
    const a = (k / 360) * Math.PI, p = edgeSpot(a, zone), cx = (zone.l + zone.r) / 2; assert.ok(p.x >= zone.l - 1e-6 && p.x <= zone.r + 1e-6 && p.y >= zone.t - 1e-6 && p.y <= zone.b + 1e-6);
    assert.ok(Math.min(p.x - zone.l, zone.r - p.x, p.y - zone.t, zone.b - p.y) < 1e-6, 'on the edge'); if (Math.abs(Math.sin(a)) > 1e-6) assert.equal(Math.sign(p.x - cx), Math.sign(Math.sin(a)));
    if (was) assert.ok(Math.hypot(p.x - was.x, p.y - was.y) < 6, `jump at ${a}`); was = p;
  }
  near(edgeSpot(Math.PI, zone).y, zone.b); near(edgeSpot(Math.PI / 2, zone).x, zone.r); near(edgeSpot(-Math.PI / 2, zone).x, zone.l);
});

test('no arrow covers another, and the nearest rider keeps the true spot', () => {
  for (const A of [[Math.PI, Math.PI, Math.PI], [1.5, 1.6, 1.7], [3, -3, 3.1], [-1.5, 1.5, 3]]) {
    const P = layOut(A, zone); near(P[0].x, edgeSpot(A[0], zone).x); near(P[0].y, edgeSpot(A[0], zone).y);
    for (let i = 0; i < P.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.abs(P[i].x - P[j].x) >= FIND.GAP[0] || Math.abs(P[i].y - P[j].y) >= FIND.GAP[1] - 1e-6);
  }
});

test('a friend out of view in the page\'s first second gets their arrow: its place is measured before it is used', async () => {
  const { Together } = await import('../src/together.js'), was = globalThis.document; let measured = 0;
  const el = () => { const kids = [0, 1, 2].map(() => ({ style: {}, textContent: '' })); return { style: {}, children: kids, classList: { toggle() {} }, remove() {}, appendChild() {} }; };
  globalThis.document = { createElement: el, getElementById: () => ({ appendChild() {}, getBoundingClientRect: () => (measured++, { left: 10, right: 380, top: 100, bottom: 500 }) }) };
  try {
    const T = Object.assign(Object.create(Together.prototype), { arrows: new Map(), said: new Map(), zoneT: 0, voice: { of: () => '' }, h: { fmtNear: (d) => `${d} m`, colors: { jersey: {} } } }), r = [{ id: 'x', name: 'Loamy', jersey: 'blue', d: 140, way: 2 }];
    T.showArrows(r, 400); assert.equal(T.arrows.size, 1); assert.deepEqual(T.zone, { l: 10, t: 100, r: 380, b: 500 }); assert.match(T.arrows.get('x').style.transform, /translate\([\d.]+px, [\d.]+px\)/);
    T.showArrows(r, 900); assert.equal(measured, 1, 'and not measured again every frame'); T.showArrows(r, 1500); assert.equal(measured, 2, 'but once a second'); T.showArrows([], 1600); assert.equal(T.arrows.size, 0);
  } finally { globalThis.document = was; }
});
