// The bike (bikeparts.js) and rider (body.js), posed every frame from the physics state.
import { flyPose, tail } from './airpose.js';
import * as THREE from '../vendor/three.module.min.js';
import { V, ik, UNSEEN, buildBody, bodyParts, isBodyGeo, headParts, ARM, THIGH, SHIN, ANKLE, HEEL_DROP } from './body.js';
import { wearCloth, blowCloth, newCloth } from './cloth.js';
import { bikeParts, isBikeGeo, mergeGeometries, HB0, PIVOT, BB, HUB, STAY } from './bikeparts.js';

// stretch a unit-long part (along y) between a and b
function place(m, a, b) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  m.position.copy(a).addScaledVector(d, 0.5);
  m.scale.set(1, L || 0.001, 1);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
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
  const g = new THREE.Group(), swing = new THREE.Group(); g.add(swing);   // swing: how it hangs in the air (src/airpose.js)
  const op = ghost ? { transparent: true, opacity: 0.38, depthWrite: false } : {};
  const M = (c, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.1, ...op, ...extra });
  const frameM = M(frameColor, frameMetal ? { metalness: 0.85, roughness: 0.22 } : { metalness: 0.35, roughness: 0.35 });
  const partsM = M('#ffffff', { roughness: 0.55, metalness: 0.3, vertexColors: true });   // black parts, bare metal, rubber
  const rimM = M(rims, { metalness: 0.7, roughness: 0.3 });

  // moving parts: the front end turns about the head tube and its lowers slide up the stanchions; the rear
  // wheel swings on the main pivot by the BB. Shapes are shared by all riders, colours are this rider's.
  const parts = bikeParts(), mats = { frame: frameM, parts: partsM, rim: rimM };
  const STEER_AXIS = V(0, 0.16, 0.04).normalize(), FORK_AXIS = V(0, 0.43, 0.12).normalize();
  const mesh = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; return m; };
  const group = (set, parent, at) => { const o = new THREE.Group(); if (at) o.position.copy(at); for (const [k, geo] of Object.entries(set)) o.add(mesh(geo, mats[k])); parent.add(o); return o; };
  const bike = group(parts.bike, swing), front = group(parts.front, bike, HB0), lowers = group(parts.lowers, front), rear = group(parts.rear, bike, PIVOT);
  const wheels = [[rear, HUB.rear, PIVOT], [lowers, HUB.front, HB0]].map(([parent, at, o], i) => group(parts.wheels[i], parent, at.clone().sub(o)));
  const seatstays = [-STAY.x, STAY.x].map((x) => { const t = mesh(parts.stay, frameM); bike.add(t); return { t, x }; });
  const crank = group(parts.crank, bike, BB), P = { BB };
  const arms = [1, -1].map((side) => { const a = mesh(parts.arm, partsM), pedal = mesh(parts.pedal, partsM); crank.add(a, pedal); return { a, side, pedal }; });

  // rider: a skinned body (body.js), and the head on its own so the helmet camera can leave it out
  const body = new THREE.Group(); swing.add(body);
  const two = { vertexColors: true };
  const jerseyM = M(jersey, { roughness: 0.78, metalness: 0, ...two }), pantsM = M('#2f343d', { roughness: 0.82, metalness: 0, ...two }), gearM = M('#ffffff', { roughness: 0.7, metalness: 0, ...two });
  const cloth = newCloth(); wearCloth(jerseyM, cloth, true); wearCloth(pantsM, cloth);   // folds, and the wind in them
  const skin = buildBody(BIND, { jersey: jerseyM, pants: pantsM, gear: gearM });
  const head = new THREE.Group(), H = headParts();
  const helmetM = M(helmetColor, helmetMetal ? { metalness: 0.85, roughness: 0.2, ...two } : { roughness: 0.32, ...two });
  for (const [geo, mat] of [[H.shell, helmetM], [H.dark, gearM], [H.lens, M('#ff9f1c', { metalness: 0.3, roughness: 0.14 })]]) { const m = new THREE.Mesh(geo, mat); m.castShadow = geo !== H.lens; head.add(m); }
  head.add(new THREE.Mesh(lampGeometry(), RIDER_LIGHTS));   // helmet lamp + rear light (lit at night)
  for (const m of head.children) m.userData.mat = m.material;
  body.add(...skin.meshes, ...skin.unseen, head);

  g.userData = { swing, cloth, bike, wheels, crank, arms, body, skin, head, P, front, lowers, rear, seatstays, HB0, STEER_AXIS, FORK_AXIS, PIVOT };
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
const isShared = (g) => g === lampGeo || isBodyGeo(g) || isBikeGeo(g);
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
export function warmRider() { bodyParts(BIND); headParts(); bikeParts(); }

// Pose the model from bike state. crankAngle: radians; crouch 0..1 (hop preload / landing); lean/whip handled by the caller's group rotation.
// suspF / suspR: fork and shock compression relative to sag (m; + = compressed), when known; else both = susp.
// steerAngle: the front wheel's real steering angle (rad, right +). stance: pumping body, 0 absorbed .. 1
// extended (0.4 neutral). look: head turn into the corner (rad, right +). stand: 0..1 out of the saddle.
const Q1 = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
// wind: the speed through the air (m/s), for the clothes.
// air: how far off the ground (0..1) and airRef, airRoll the pitch and lean it would have without tricks: it turns about its middle (src/airpose.js Airborne).
// thrown: in a crash, the rider's hips {x, y, z} in the model's own frame and the tumble angle a: the rider is
// thrown clear and tumbles while the bike goes down on its side (crashed without thrown: the old slump).
const QT = new THREE.Quaternion(), ET = new THREE.Euler();
export function poseRider(model, { wheel = 0, crank = 0, crouch = 0, steer = 0, fwdLean = 0, whip = 0, susp = 0, suspF, suspR, steerAngle, stance = 0.4, look = 0, stand = 0, lean = 0, crashed = false, spin = 0, thrown = null, wind = 0, air = 0, airRef = 0, airRoll = 0 }) {
  const u = model.userData;
  flyPose(u.swing, model.rotation, lean, air, airRef, airRoll); if (air > 0 && !crashed) look += tail(lean, air, airRoll);
  if (u.cloth) blowCloth(u.cloth, wheel * HUB.rear.y, wind);
  if (crashed && thrown) return poseThrown(u, wheel, spin, thrown);
  const dF = suspF ?? susp, dR = suspR ?? susp;
  const delta = steerAngle ?? steer * 0.35;
  // front end turns about the steering axis, the lowers slide up the fork, the rear swings on its pivot
  u.front.quaternion.setFromAxisAngle(u.STEER_AXIS, -delta);
  u.lowers.position.copy(u.FORK_AXIS).multiplyScalar(dF / u.FORK_AXIS.y + 0.0);
  u.rear.rotation.x = -Math.asin(Math.max(-0.5, Math.min(0.5, dR / 0.47)));
  // seat stays follow the rear hub from the rocker
  const hub = _v.set(0, 0.37, 0.59).sub(u.PIVOT).applyAxisAngle(_w.set(1, 0, 0), u.rear.rotation.x).add(u.PIVOT);
  for (const ss of u.seatstays) place(ss.t, V(ss.x, STAY.top.y, STAY.top.z), V(ss.x, hub.y, hub.z));
  // the frame (and the rider on it) sinks by the mean travel and pitches by the difference
  const drop = -(dF + dR) / 2, fp = (dR - dF) / 1.18;
  u.bike.position.set(0, drop, 0); u.bike.rotation.set(fp, 0, 0);
  for (const w of u.wheels) w.rotation.x = -wheel;
  u.crank.rotation.x = -crank;
  const pedals = [];
  for (const { a, pedal, side } of u.arms) {
    const ang = side > 0 ? 0 : Math.PI;
    const end = V(0.1 * side, Math.cos(ang) * 0.17, Math.sin(ang) * 0.17);
    place(a, V(0.092 * side, 0, 0), end);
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
