// The bike and rider, built from primitives, posed every frame from the physics state.
import * as THREE from '../vendor/three.module.min.js';
import { V, ik, UNSEEN, buildBody, bodyParts, isBodyGeo, headParts, ARM, THIGH, SHIN, ANKLE, HEEL_DROP } from './body.js';

function tube(mat, r = 0.022, n = 8) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, n, 1, n < 6), mat);
  m.castShadow = true;
  return m;
}
// stretch a unit cylinder between a and b
function place(m, a, b) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  m.position.copy(a).addScaledVector(d, 0.5);
  m.scale.set(1, L || 0.001, 1);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
}
// Fewer draw calls: merge a group's rigid meshes that share a material into one mesh (the rider used to be
// ~80 draw calls, twice that with shadows). Meshes in `skip` (posed every frame) are left alone.
export function mergeGeometries(gs) {
  let nv = 0, ni = 0;
  for (const g of gs) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0, i = 0;
  for (const g of gs) {
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, n = P.count;
    pos.set(P.array.subarray(0, n * 3), v * 3);
    if (N) nor.set(N.array.subarray(0, n * 3), v * 3);
    if (U) uv.set(U.array.subarray(0, n * 2), v * 2);
    if (g.index) { const a = g.index.array; for (let k = 0; k < g.index.count; k++) idx[i++] = a[k] + v; }
    else for (let k = 0; k < n; k++) idx[i++] = v + k;
    v += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}
export function bake(group, skip = new Set()) {
  const byMat = new Map();
  for (const c of group.children) if (c.isMesh && !skip.has(c)) { if (!byMat.has(c.material)) byMat.set(c.material, []); byMat.get(c.material).push(c); }
  for (const [mat, ms] of byMat) {
    if (ms.length < 2) continue;
    const gs = ms.map((m) => { m.updateMatrix(); const g = m.geometry.clone(); g.applyMatrix4(m.matrix); return g; });
    for (const m of ms) group.remove(m);
    const merged = new THREE.Mesh(mergeGeometries(gs), mat);
    merged.castShadow = ms.some((m) => m.castShadow);
    for (const g of gs) g.dispose();
    group.add(merged);
  }
  return group;
}

// tyre with a row of knobs: a torus whose outer tread is pushed out on every other segment
let tyreGeo = null;
function knobbyTyre() {
  if (tyreGeo) return tyreGeo;
  const R = 0.335, r = 0.045, radial = 10, tubular = 72;
  const g = new THREE.TorusGeometry(R, r, radial, tubular), P = g.attributes.position;
  for (let j = 0; j <= radial; j++) for (let i = 0; i <= tubular; i++) {
    const k = j * (tubular + 1) + i, v = (j / radial) * Math.PI * 2, u = (i / tubular) * Math.PI * 2;
    const out = Math.cos(v);                 // 1 on the tread, -1 at the rim
    if (out < 0.2) continue;
    const knob = (i % 2 === 0 ? 0.011 : 0.003) * Math.min(1, (out - 0.2) * 2.5);
    P.setXYZ(k, P.getX(k) + Math.cos(u) * out * knob, P.getY(k) + Math.sin(u) * out * knob, P.getZ(k) + Math.sin(v) * knob * 0.6);
  }
  g.computeVertexNormals();
  return (tyreGeo = g);
}

// Every rider's helmet carries a lamp up front and a red light at the back: one small mesh, colours per vertex, one
// material shared by all riders (setRiderLights: dim reflectors by day, glowing at night)
export const RIDER_LIGHTS = new THREE.MeshBasicMaterial({ vertexColors: true });
export const LIGHT_GLOW = { OFF: 0.35, ON: 3.4 };
export function setRiderLights(k) { RIDER_LIGHTS.color.setScalar(LIGHT_GLOW.OFF + (LIGHT_GLOW.ON - LIGHT_GLOW.OFF) * Math.max(0, Math.min(1, k))); }
setRiderLights(0);
let lampGeo = null;
function lampGeometry() {
  if (lampGeo) return lampGeo;
  const front = new THREE.BoxGeometry(0.05, 0.034, 0.075); front.translate(0, 0.152, -0.05);
  const rear = new THREE.BoxGeometry(0.045, 0.022, 0.02); rear.translate(0, 0.075, 0.145);
  const g = mergeGeometries([front, rear]), n = g.attributes.position.count, nf = front.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set(i < nf ? [1, 0.96, 0.88] : [1, 0.06, 0.03], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  front.dispose(); rear.dispose();
  return (lampGeo = g);
}
export function buildRider({ frameColor = '#ff6a1a', jersey = '#1f6feb', helmet: helmetColor = '#f2f2f0', rims = '#9aa3ad', frameMetal = false, helmetMetal = false, ghost = false } = {}) {
  const g = new THREE.Group();
  const op = ghost ? { transparent: true, opacity: 0.38, depthWrite: false } : {};
  const M = (c, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.1, ...op, ...extra });
  const frameM = M(frameColor, frameMetal ? { metalness: 0.85, roughness: 0.22 } : { metalness: 0.35, roughness: 0.35 });
  const blackM = M('#16181d', { roughness: 0.7 });
  const alloyM = M('#9aa3ad', { metalness: 0.8, roughness: 0.3 });
  const tyreM = M('#1b1b1d', { roughness: 0.95 });
  const rimM = M(rims, { metalness: 0.7, roughness: 0.3 });

  const bike = new THREE.Group(); g.add(bike);
  // moving parts: the front end turns about the head tube and its lowers slide up the stanchions; the rear
  // wheel swings on the main pivot by the BB
  const HB0 = V(0, 0.8, -0.47), STEER_AXIS = V(0, 0.16, 0.04).normalize(), FORK_AXIS = V(0, 0.43, 0.12).normalize(), PIVOT = V(0, 0.36, 0.12);
  const front = new THREE.Group(); front.position.copy(HB0); bike.add(front);
  const lowers = new THREE.Group(); front.add(lowers);
  const rear = new THREE.Group(); rear.position.copy(PIVOT); bike.add(rear);
  const rel = (o, v) => v.clone().sub(o);
  // wheels
  const wheels = [];
  for (const z of [0.59, -0.59]) {
    const w = new THREE.Group(); w.position.set(0, 0.37, z);
    const tyre = new THREE.Mesh(knobbyTyre(), tyreM); tyre.rotation.y = Math.PI / 2; tyre.castShadow = true;
    const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.006, 24, 1, true), alloyM); rotor.rotation.z = Math.PI / 2; rotor.position.x = -0.055;
    const rotorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.008, 10), blackM); rotorHub.rotation.z = Math.PI / 2; rotorHub.position.x = -0.055;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.012, 6, 32), rimM); rim.rotation.y = Math.PI / 2;
    const spokes = [];
    for (let i = 0; i < 24; i++) { const q = i * Math.PI / 12, s = tube(rimM, 0.0032, 4), h = q + (i % 4 < 2 ? 0.9 : -0.9); place(s, V(i % 2 ? 0.032 : -0.032, Math.cos(h) * 0.026, Math.sin(h) * 0.026), V(0, Math.cos(q) * 0.3, Math.sin(q) * 0.3)); spokes.push(s); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 10), alloyM); hub.rotation.z = Math.PI / 2;
    w.add(tyre, rim, ...spokes, hub, rotor, rotorHub);
    if (z > 0) { const cassette = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.03, 0.04, 14), alloyM); cassette.rotation.z = Math.PI / 2; cassette.position.x = 0.06; w.add(cassette); }
    // brake caliper sits on the frame/fork, not the spinning wheel
    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.07), blackM); cal.position.set(-0.07, 0.37 + 0.07, z + (z > 0 ? 0.05 : 0.05));
    const parent = z > 0 ? rear : lowers, o = z > 0 ? PIVOT : HB0;
    cal.position.sub(o); w.position.sub(o);
    parent.add(cal, w); wheels.push(w);
  }
  // frame (forward is -z)
  const P = {
    R: V(0, 0.37, 0.59), F: V(0, 0.37, -0.59), BB: V(0, 0.33, 0.1), ST: V(0, 0.72, 0.215), TT: V(0, 0.68, 0.19),
    HT: V(0, 0.96, -0.43), HB: V(0, 0.8, -0.47), BAR: V(0, 1.03, -0.45),
  };
  const add = (a, b, m = frameM, r = 0.024, parent = bike) => { const t = tube(m, r); const o = parent === bike ? V(0, 0, 0) : parent === front ? HB0 : parent === lowers ? HB0 : PIVOT; place(t, rel(o, a), rel(o, b)); parent.add(t); return t; };
  add(P.TT, P.HT, frameM, 0.024); add(P.BB, P.HB, frameM, 0.03); add(P.BB, P.ST, frameM, 0.024);
  const seatstays = [];
  for (const x of [-0.06, 0.06]) { add(V(x, 0.33, 0.12), V(x, 0.37, 0.59), frameM, 0.014, rear); seatstays.push({ t: add(V(x, 0.62, 0.3), V(x, 0.37, 0.59), frameM, 0.013), x }); }
  add(V(0, 0.5, 0.05), V(0, 0.64, 0.27), blackM, 0.018);                         // rear shock and its coil
  { const a = V(0, 0.525, 0.076), d = V(0, 0.092, 0.144), n = V(0, 0.843, -0.539), pts = [];
    for (let i = 0; i <= 72; i++) { const q = i / 72 * Math.PI * 12, p = a.clone().addScaledVector(d, i / 72); p.x += Math.cos(q) * 0.03; p.addScaledVector(n, Math.sin(q) * 0.03); pts.push(p); }
    const coil = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 72, 0.0055, 4), rimM); coil.castShadow = true; bike.add(coil); }
  add(P.HB, P.HT, frameM, 0.034);
  for (const x of [-0.065, 0.065]) { add(V(x, 0.8, -0.47), V(x, 0.48, -0.56), alloyM, 0.02, front); }    // fork stanchions
  add(V(-0.065, 0.6, -0.52), V(-0.065, 0.37, -0.59), blackM, 0.026, lowers); add(V(0.065, 0.6, -0.52), V(0.065, 0.37, -0.59), blackM, 0.026, lowers);   // lowers
  add(P.HT, P.BAR, blackM, 0.018, front);
  add(V(-0.39, 1.03, -0.45), V(0.39, 1.03, -0.45), blackM, 0.013, front);              // bars
  for (const s of [1, -1]) {   // grips, and a brake lever in front of each
    add(V(0.27 * s, 1.03, -0.45), V(0.395 * s, 1.03, -0.45), blackM, 0.0175, front);
    add(V(0.25 * s, 1.03, -0.46), V(0.24 * s, 1.022, -0.5), alloyM, 0.011, front); add(V(0.24 * s, 1.022, -0.5), V(0.33 * s, 1.004, -0.512), alloyM, 0.0055, front);
  }
  add(V(0, 1.03, -0.4), V(0, 1.03, -0.47), alloyM, 0.024, front);                       // stem
  add(V(-0.065, 0.63, -0.545), V(0.065, 0.63, -0.545), blackM, 0.016, lowers);          // fork arch
  add(P.ST, V(0, 0.79, 0.235), alloyM, 0.016);                                     // dropper
  // saddle: a broad tail, a slim nose dipping at the tip
  const saddleG = new THREE.CapsuleGeometry(0.03, 0.2, 5, 12).rotateX(Math.PI / 2), SP = saddleG.attributes.position;
  for (let i = 0; i < SP.count; i++) { const k = Math.min(1, Math.max(0, (SP.getZ(i) + 0.02) / 0.13)); SP.setXYZ(i, SP.getX(i) * (0.8 + 1.7 * k * k * (3 - 2 * k)), Math.max(-0.02, SP.getY(i)) * 0.8 + 0.01 * k - 0.012 * Math.max(0, -SP.getZ(i) * 9 - 0.4), SP.getZ(i)); }
  saddleG.computeVertexNormals();
  const saddle = new THREE.Mesh(saddleG, blackM); saddle.position.set(0, 0.8, 0.25); saddle.castShadow = true; bike.add(saddle);
  // cranks
  const crank = new THREE.Group(); crank.position.copy(P.BB); bike.add(crank);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.01, 6, 24), alloyM); ring.rotation.y = Math.PI / 2; ring.position.x = 0.07; crank.add(ring);
  add(V(0.07, 0.42, 0.1), V(0.07, 0.425, 0.59), blackM, 0.006, rear);                 // chain, top run
  add(V(0.07, 0.24, 0.1), V(0.07, 0.32, 0.59), blackM, 0.006, rear);                   // chain, bottom run
  const arms = [];
  for (const side of [1, -1]) {
    const a = tube(blackM, 0.013); crank.add(a); arms.push({ a, side });
    const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.1), blackM); crank.add(pedal); arms[arms.length - 1].pedal = pedal;
  }

  // rider: a skinned body (body.js), and the head on its own so the helmet camera can leave it out
  const body = new THREE.Group(); g.add(body);
  const two = { vertexColors: true };
  const jerseyM = M(jersey, { roughness: 0.78, metalness: 0, ...two }), pantsM = M('#2f343d', { roughness: 0.82, metalness: 0, ...two }), gearM = M('#ffffff', { roughness: 0.7, metalness: 0, ...two });
  const skin = buildBody(BIND, { jersey: jerseyM, pants: pantsM, gear: gearM });
  const head = new THREE.Group(), H = headParts();
  const helmetM = M(helmetColor, helmetMetal ? { metalness: 0.85, roughness: 0.2, ...two } : { roughness: 0.32, ...two });
  for (const [geo, mat] of [[H.shell, helmetM], [H.dark, gearM], [H.lens, M('#ff9f1c', { metalness: 0.3, roughness: 0.14 })]]) { const m = new THREE.Mesh(geo, mat); m.castShadow = geo !== H.lens; head.add(m); }
  head.add(new THREE.Mesh(lampGeometry(), RIDER_LIGHTS));   // helmet lamp + rear light (lit at night)
  for (const m of head.children) m.userData.mat = m.material;
  body.add(...skin.meshes, ...skin.unseen, head);

  // merge everything rigid: wheels, fork lowers and crown, rear end, frame, helmet, pack
  for (const w of wheels) bake(w);
  bake(lowers); bake(front); bake(rear); bake(bike, new Set(seatstays.map((x) => x.t)));
  g.userData = { bike, wheels, crank, arms, body, skin, head, P, front, lowers, rear, seatstays, HB0, STEER_AXIS, FORK_AXIS, PIVOT };
  return g;
}

// The rider's joints. Hands hold the bar, the balls of the feet stay on the pedals, knees and elbows follow.
const SIDE = [1, -1];
function limbs(j, R, pedals, grips, feet) {
  j.legs = SIDE.map((s, i) => {
    const h = j.hip.clone().add(R(0.095 * s, -0.045, 0)), ankle = pedals[i];
    const { joint, side } = ik(h, ankle, THIGH, SHIN, R(0.25 * s, 0.2, -1).normalize());
    return { h, knee: joint, ankle, side, foot: feet[i] };
  });
  j.arms = SIDE.map((s, i) => {
    const sh = j.chest.clone().add(R(0.185 * s, 0.015, 0)), { at, bar } = grips[i];
    const { joint, side } = ik(sh, at, ARM, ARM, R(0.75 * s, -0.45, 0.35).normalize());
    return { sh, el: joint, grip: at, side, bar };
  });
  return j;
}
const footQ = (s) => new THREE.Quaternion().setFromEuler(new THREE.Euler(HEEL_DROP, -0.12 * s, 0, 'YXZ'));
const FEET = SIDE.map(footQ), ankleOver = (p, i) => p.add(V(...ANKLE).applyQuaternion(FEET[i]));
const HEAD = [0.1, -0.055];   // the head's centre from the top of the spine
const GRIP = [0.34, 1.036, -0.45];
const same = (x, y, z) => V(x, y, z);
// the pose the clothes are cut to: the riding position with both feet level
const BIND = limbs({ hip: V(0, 0.98, 0.2), chest: V(0, 1.3, -0.22), up: V(0, 1, 0), back: V(0, 0.4, 1) }, same,
  SIDE.map((s, i) => ankleOver(V(0.15 * s, 0.36, 0.06), i)), SIDE.map((s) => ({ at: V(GRIP[0] * s, GRIP[1], GRIP[2]), bar: V(1, 0, 0) })), FEET);

// A rider that is replaced or leaves gives back what was its own; the clothes, helmet, tyres and lamp are shared by all.
const isShared = (g) => g === tyreGeo || g === lampGeo || isBodyGeo(g);
export function disposeRider(g) {
  g.traverse((o) => { if (!o.isMesh) return; if (!isShared(o.geometry)) o.geometry.dispose(); const m = o.userData.mat || o.material; if (m !== RIDER_LIGHTS && m !== UNSEEN) m.dispose(); });
  g.userData.skin.skeleton.dispose();
}

// Seen from the rider's own helmet: arms, gloves, legs and bike stay in the picture, head, torso and pack do not (they
// still cast a whole shadow).
export function setFirstPerson(g, on) {
  const u = g.userData; if (!!u.own === !!on) return;
  u.own = !!on; u.skin.own(u.own);
  for (const m of u.head.children) m.material = on ? UNSEEN : m.userData.mat;
}

// Build the shared shapes ahead of the first rider, in a quiet moment while the map data is still on its way.
export function warmRider() { bodyParts(BIND); headParts(); knobbyTyre(); }

// Pose the model from bike state. crankAngle: radians; crouch 0..1 (hop preload / landing); lean/whip handled by the caller's group rotation.
// suspF / suspR: fork and shock compression relative to sag (m; + = compressed), when known; else both = susp.
// steerAngle: the front wheel's real steering angle (rad, right +). stance: pumping body, 0 absorbed .. 1
// extended (0.4 neutral). look: head turn into the corner (rad, right +). stand: 0..1 out of the saddle.
const Q1 = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
// thrown: in a crash, the rider's hips {x, y, z} in the model's own frame and the tumble angle a: the rider is
// thrown clear and tumbles while the bike goes down on its side (crashed without thrown: the old slump).
const QT = new THREE.Quaternion(), ET = new THREE.Euler();
export function poseRider(model, { wheel = 0, crank = 0, crouch = 0, steer = 0, fwdLean = 0, whip = 0, susp = 0, suspF, suspR, steerAngle, stance = 0.4, look = 0, stand = 0, lean = 0, crashed = false, spin = 0, thrown = null }) {
  const u = model.userData;
  if (crashed && thrown) return poseThrown(u, wheel, spin, thrown);
  const dF = suspF ?? susp, dR = suspR ?? susp;
  const delta = steerAngle ?? steer * 0.35;
  // front end turns about the steering axis, the lowers slide up the fork, the rear swings on its pivot
  u.front.quaternion.setFromAxisAngle(u.STEER_AXIS, -delta);
  u.lowers.position.copy(u.FORK_AXIS).multiplyScalar(dF / u.FORK_AXIS.y + 0.0);
  u.rear.rotation.x = -Math.asin(Math.max(-0.5, Math.min(0.5, dR / 0.47)));
  // seat stays follow the rear hub from the rocker
  const hub = _v.set(0, 0.37, 0.59).sub(u.PIVOT).applyAxisAngle(_w.set(1, 0, 0), u.rear.rotation.x).add(u.PIVOT);
  for (const ss of u.seatstays) place(ss.t, V(ss.x, 0.62, 0.3), V(ss.x, hub.y, hub.z));
  // the frame (and the rider on it) sinks by the mean travel and pitches by the difference
  const drop = -(dF + dR) / 2, fp = (dR - dF) / 1.18;
  u.bike.position.set(0, drop, 0); u.bike.rotation.set(fp, 0, 0);
  for (const w of u.wheels) w.rotation.x = -wheel;
  u.crank.rotation.x = -crank;
  const pedals = [];
  for (const { a, pedal, side } of u.arms) {
    const ang = side > 0 ? 0 : Math.PI;
    const end = V(0.1 * side, Math.cos(ang) * 0.17, Math.sin(ang) * 0.17);
    place(a, V(0.08 * side, 0, 0), end);
    pedal.position.copy(end).add(V(0.05 * side, 0, 0));
    pedal.rotation.x = crank;   // keep pedals level
    const world = end.clone().add(V(0.05 * side, 0, 0));
    world.applyAxisAngle(V(1, 0, 0), -crank).add(u.P.BB); world.y += 0.01;
    pedals.push(world);
  }
  // rider in attack position: hips back over the BB, chest low; pumping moves the hips through the stroke,
  // standing to sprint lifts them off the saddle and bobs with the cranks
  const ext = Math.max(-0.4, Math.min(0.6, stance - 0.4));
  const c = Math.max(crouch, -ext * 1.2);
  const bob = stand * Math.abs(Math.sin(crank)) * 0.04;
  const hip = V(0, 0.98 - c * 0.17 + Math.max(0, ext) * 0.12 + stand * 0.08 - bob, 0.2 + fwdLean * -0.1 + c * 0.13 - stand * 0.08);
  // in a turn the bike leans more than the rider: the upper body stays a third more upright than the bike
  hip.x = -lean * 0.12;
  const chest = V(-lean * 0.4, hip.y + 0.32 - c * 0.08, hip.z - 0.42 + fwdLean * -0.08);
  const neck = chest.clone().add(V(0, 0.14, -0.06));
  u.head.position.copy(neck).add(V(0, HEAD[0], HEAD[1]));
  u.head.rotation.set(-0.35 + c * 0.2, -look, 0);
  Q1.setFromAxisAngle(u.STEER_AXIS, -delta);    // the grips turn with the bars
  u.skin.pose(limbs({ hip, chest, up: V(0, 1, 0), back: V(0, 0.4, 1) }, same, pedals.map(ankleOver),
    SIDE.map((s) => ({ at: V(GRIP[0] * s, GRIP[1], GRIP[2]).sub(u.HB0).applyQuaternion(Q1).add(u.HB0), bar: V(1, 0, 0).applyQuaternion(Q1) })), FEET));
  u.body.visible = true;
  // the body rides the frame
  u.body.rotation.set(fp, 0, 0);
  if (crashed) { u.body.rotation.set(spin * 0.7, 0, spin * 0.4); u.body.position.set(0, 0.2, -0.4); } else u.body.position.set(0, drop, 0);
}

// a crash: the bike lies down on its side, the rider tumbles clear of it, arms out, knees in
// 0 → 1 over the first ~0.35 s of a crash (crashSpin 0 → 2): the bike goes down on the side it leaned to and the
// pitch and lean it had ease out over the same time, so nothing in a crash snaps
export const crashEase = (spin) => { const q = Math.min(1, Math.max(0, spin / 2)); return q * q * (3 - 2 * q); };
function poseThrown(u, wheel, spin, t) {
  u.front.quaternion.setFromAxisAngle(u.STEER_AXIS, 0.5);
  u.lowers.position.set(0, 0, 0); u.rear.rotation.x = 0;
  for (const w of u.wheels) w.rotation.x = -wheel;
  u.bike.position.set(0, 0, 0); u.bike.rotation.set(0, 0, -1.45 * (t.side || 1) * crashEase(spin));
  u.body.visible = true; u.body.position.set(0, 0, 0); u.body.rotation.set(0, 0, 0);
  QT.setFromEuler(ET.set(t.a, 0, t.a * 0.35));
  const R = (x, y, z) => V(x, y, z).applyQuaternion(QT);
  const hip = V(t.x, t.y, t.z), chest = hip.clone().add(R(0, 0.34, -0.22)), neck = chest.clone().add(R(0, 0.14, -0.06));
  u.head.position.copy(neck).add(R(0, HEAD[0], HEAD[1]));
  u.head.quaternion.copy(QT).multiply(new THREE.Quaternion().setFromEuler(ET.set(-0.2, 0, 0)));
  u.skin.pose(limbs({ hip, chest, up: R(0, 1, 0), back: R(0, 0.4, 1) }, R, SIDE.map((s) => hip.clone().add(R(0.2 * s, -0.55, -0.4))),
    SIDE.map((s) => ({ at: chest.clone().add(R(0.42 * s, -0.1, -0.36)), bar: R(1, 0, 0) })), FEET.map((q) => QT.clone().multiply(q))));
}
