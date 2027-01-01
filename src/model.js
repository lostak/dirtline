// The bike (bikeparts.js) and rider (body.js), posed every frame from the physics state.
import { flyPose, tail } from './airpose.js';
import * as THREE from '../vendor/three.module.min.js';
import { V, ik, UNSEEN, buildBody, wearHollows, wearShell, wearTights, bodyParts, isBodyGeo, headParts, ARM, THIGH, SHIN, ANKLE as ANKLE_AT, HEEL_DROP, BONES } from './body.js';
import { HIP, SHOULDER, HEAD as HEAD_AT, ELBOW, HAND, KNEE, ANKLE } from './fall.js';
import { DAB, FOOT } from './legs.js';
import { off } from './style.js';
import { newGrime, wearGrime } from './grime.js';
import { wearCloth, blowCloth, newCloth } from './cloth.js';
import { YOU, person } from './person.js';
import { bikeOf } from './bikes.js';
import { lampHalo, LAMP_HALO } from './softlight.js';
import { LESS, joinPieces, coatMaterial, oneBike } from './onebike.js';
import { bikeParts, isBikeGeo, mergeGeometries, HB0, PIVOT, BB, HUB, POST, STAY } from './bikeparts.js';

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
let lampGeo = null; const bikeGeo = {};   // (one a kind and detail: src/bikes.js)
function lampGeometry() {
  if (lampGeo) return lampGeo;
  const front = new THREE.BoxGeometry(0.05, 0.034, 0.075); front.translate(0, 0.152, -0.05);
  const rear = new THREE.BoxGeometry(0.04, 0.018, 0.014); rear.translate(0, 0.019, 0.164);   // (clipped to the strap)
  const g = mergeGeometries([front, rear]), n = g.attributes.position.count, nf = front.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set(i < nf ? [1, 0.96, 0.88] : [1, 0.06, 0.03], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  front.dispose(); rear.dispose();
  return (lampGeo = g);
}
export function buildRider({ frameColor = '#ff6a1a', jersey = '#1f6feb', helmet: helmetColor = '#f2f2f0', rims = '#9aa3ad', frameMetal = false, helmetMetal = false, ghost = false, grime = newGrime(), you = '', bike: kind = 'trail', tyres = 'all', detail = 1 } = {}) {   // detail 2: shapes for a look from close by (your own on High, the garage's)
  const one = person(you), its = (k) => YOU[k].all[one[k]].color;   // (src/person.js)
  const g = new THREE.Group(), swing = new THREE.Group(); g.add(swing);   // swing: how it hangs in the air (src/airpose.js)
  const op = ghost ? { transparent: true, opacity: GHOSTLY.THERE, depthWrite: false, emissive: GHOSTLY.GLOW, emissiveIntensity: GHOSTLY.SHINE } : {};
  const dirty = (m, back) => (ghost ? m : wearGrime(m, grime, back)), plain = (c, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.1, ...op, ...extra }), M = (c, extra) => dirty(plain(c, extra));   // (src/grime.js)
  // paint, black parts and bare metal, rims
  const bikeM = coatMaterial({ frame: { color: frameColor, ...(frameMetal ? { metalness: 0.85, roughness: 0.22 } : { metalness: 0.35, roughness: 0.35 }) }, parts: { color: '#ffffff', roughness: 0.55, metalness: 0.3 }, rim: { color: rims, metalness: 0.7, roughness: 0.3 } }, op); if (!ghost) wearGrime(bikeM, grime, false, true);

  // moving parts: the front end turns about the head tube and its lowers slide up the stanchions; the rear
  // wheel swings on the main pivot by the BB. The shape is shared by all riders, colours are this rider's.
  const parts = bikeParts(kind, detail, tyres), joints = [], pieces = [];
  const STEER_AXIS = V(0, 0.16, 0.04).normalize(), FORK_AXIS = V(0, 0.43, 0.12).normalize();
  const joint = (o, set) => { for (const [coat, geo] of Object.entries(set)) pieces.push({ geo, coat, joint: joints.length }); joints.push(o); return o; };   // (drawn as one skin over these: src/onebike.js)
  const group = (set, parent, at) => { const o = new THREE.Group(); if (at) o.position.copy(at); parent.add(o); return joint(o, set); };
  const bike = group(parts.bike, swing), front = group(parts.front, bike, HB0), lowers = group(parts.lowers, front), rear = group(parts.rear, bike, PIVOT), saddle = group(parts.saddle, bike);
  const wheels = [[rear, HUB.rear, PIVOT], [lowers, HUB.front, HB0]].map(([parent, at, o], i) => group(parts.wheels[i], parent, at.clone().sub(o)));
  const seatstays = [-STAY.x, STAY.x].map((x) => { const t = joint(new THREE.Object3D(), parts.stays ? { frame: parts.stay } : {}); bike.add(t); return { t, x }; });
  const crank = group(parts.crank, bike, BB), P = { BB };
  const arms = [1, -1].map((side) => { const a = joint(new THREE.Object3D(), { parts: parts.arm }), pedal = joint(new THREE.Object3D(), { parts: parts.pedal }); crank.add(a, pedal); return { a, side, pedal }; });
  const whole = oneBike(bikeGeo[`${kind} ${tyres} ${detail}`] ||= joinPieces(pieces, detail > 1 ? LESS.FINE : LESS.GRAIN), bikeM, joints); swing.add(whole);

  // rider: a skinned body (body.js), and the head on its own so the helmet camera can leave it out
  const body = new THREE.Group(); swing.add(body);
  const two = { vertexColors: true };
  const jerseyM = plain(jersey, { roughness: 0.78, metalness: 0, ...two }), pantsM = plain(its('shorts'), { roughness: 0.82, metalness: 0, ...two }), gearM = M('#ffffff', { roughness: 0.7, metalness: 0, ...two });
  const cloth = newCloth(); wearCloth(jerseyM, cloth, true, one.print); wearCloth(pantsM, cloth); dirty(jerseyM, true); dirty(pantsM); for (const m of [jerseyM, pantsM, gearM]) wearHollows(m); wearTights(gearM, { skin: its('skin'), sock: its('socks'), hair: its('hair') });   // folds, and the wind in them
  const skin = buildBody(BIND, { jersey: jerseyM, pants: pantsM, gear: gearM }, detail);
  const head = new THREE.Group(), H = headParts();
  const helmetM = M(helmetColor, helmetMetal ? { metalness: 0.85, roughness: 0.2, ...two } : { roughness: 0.32, ...two });
  wearHollows(helmetM); wearShell(helmetM);
  for (const [geo, mat] of [[H.shell, helmetM], [one.hair ? H.long : H.dark, gearM], [H.lens, plain(its('lens'), { metalness: 0.3, roughness: 0.14 })]]) { const m = new THREE.Mesh(geo, mat); m.castShadow = geo !== H.lens; head.add(m); }
  head.add(new THREE.Mesh(lampGeometry(), RIDER_LIGHTS));   // helmet lamp + rear light (lit at night)
  if (!ghost) head.add(lampHalo());   // (on Low)
  for (const m of head.children) m.userData.mat = m.material;
  body.add(...skin.meshes, ...skin.unseen, head);

  g.userData = { swing, cloth, grime, bike, whole, wheels, crank, arms, body, skin, head, P, front, lowers, rear, saddle, seatstays, HB0, STEER_AXIS, FORK_AXIS, PIVOT, kind, tyres, detail, stiff: !bikeOf(kind).rear };
  if (ghost) haunt(g); return g;
}
// A ghost is drawn after the trail it rides on (that lies over the ground and is see-through too: it wiped out the lower half of it), and only
// the side of it that faces you: how near it is first, by a twin of each piece, then its colours. Without that one saw its ribs through its back
export const GHOSTLY = { THERE: 0.55, ORDER: 2.4, GLOW: '#7fb8ff', SHINE: 0.12 };
function haunt(g) {
  const all = []; g.traverse((o) => { if (o.isMesh && o.material.transparent) all.push(o); });
  for (const o of all) {
    const m = o.material, z = m.clone(); z.onBeforeCompile = m.onBeforeCompile; z.customProgramCacheKey = m.customProgramCacheKey; z.colorWrite = false; z.depthWrite = true;
    const t = new o.constructor(o.geometry, z); if (o.isSkinnedMesh) t.bind(o.skeleton, o.bindMatrix); t.frustumCulled = o.frustumCulled; t.name = 'ghost depth'; t.renderOrder = GHOSTLY.ORDER; o.renderOrder = GHOSTLY.ORDER + 0.01; t.position.copy(o.position); t.quaternion.copy(o.quaternion); t.scale.copy(o.scale); o.castShadow = t.castShadow = false; o.parent.add(t);
  }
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
    const sh = j.chest.clone().add(R(0.185 * s, 0.015, 0)), { at, bar, open } = grips[i];
    const { joint, side } = ik(sh, at, ARM, ARM, R(0.75 * s, -0.45, 0.35).normalize());
    return { sh, el: joint, grip: at, side, bar, open };
  });
  return j;
}
const footQ = (s) => new THREE.Quaternion().setFromEuler(new THREE.Euler(HEEL_DROP, -0.12 * s, 0, 'YXZ'));
const FEET = SIDE.map(footQ), ankleOver = (p, i) => p.add(V(...ANKLE_AT).applyQuaternion(FEET[i]));
const HEAD = [0.1, -0.055];   // the head's centre from the top of the spine
const GRIP = [0.34, 1.036, -0.45];
const same = (x, y, z) => V(x, y, z);
// the pose the clothes are cut to: the riding position with both feet level
const BIND = limbs({ hip: V(0, 0.98, 0.2), chest: V(0, 1.3, -0.22), up: V(0, 1, 0), back: V(0, 0.4, 1) }, same,
  SIDE.map((s, i) => ankleOver(V(0.15 * s, 0.36, 0.06), i)), SIDE.map((s) => ({ at: V(GRIP[0] * s, GRIP[1], GRIP[2]), bar: V(1, 0, 0) })), FEET);

// A rider that is replaced or leaves gives back what was its own; the clothes, helmet, tyres and lamp are shared by all.
const isShared = (g) => g === lampGeo || g.attributes.spot || Object.values(bikeGeo).includes(g) || isBodyGeo(g) || isBikeGeo(g);
export function disposeRider(g) {
  g.traverse((o) => { if (!o.isMesh) return; if (!isShared(o.geometry)) o.geometry.dispose(); const m = o.userData.mat || o.material; if (m !== RIDER_LIGHTS && m !== UNSEEN && m !== LAMP_HALO) m.dispose(); });
  g.userData.skin.skeleton.dispose(); g.userData.whole.skeleton.dispose();
}

// The same rider in the other cut (detail: buildRider). Only the shapes are changed: new materials would mean a dozen graphics programs anew, and a halt
export function recut(g, detail) {
  const u = g.userData, k = `${u.kind} ${u.tyres} ${detail}`; if (u.detail === detail) return; if (!bikeGeo[k]) disposeRider(buildRider({ bike: u.kind, tyres: u.tyres, detail }));
  u.whole.geometry = bikeGeo[k]; u.skin.cut(detail); u.detail = detail;
}

// Seen from the rider's own helmet: arms, gloves, legs and bike stay in the picture, head, torso and pack do not (they
// still cast a whole shadow).
export function setFirstPerson(g, on) {
  const u = g.userData; if (!!u.own === !!on) return;
  u.own = !!on; u.skin.own(u.own);
  for (const m of u.head.children) m.material = on ? UNSEEN : m.userData.mat;
}

// Build the shared shapes ahead of the first rider, in a quiet moment while the map data is still on its way.
export const warmRider = [() => bodyParts(BIND), headParts, bikeParts, () => disposeRider(buildRider())];

// Pose the model from bike state. crankAngle: radians; crouch 0..1 (hop preload / landing); lean/whip handled by the caller's group rotation.
// suspF / suspR: fork and shock compression relative to sag (m; + = compressed), when known; else both = susp.
// steerAngle: the front wheel's real steering angle (rad, right +). stance: pumping body, 0 absorbed .. 1
// extended (0.4 neutral). look: head turn into the corner (rad, right +). stand: 0..1 out of the saddle.
// m. On the way down: the hips go so much lower and back, the chest lower and less far back. On the saddle: the hip joints over its top; further up its nose on a climb; the chest higher and nearer than standing, and down and forward again on a climb. CLEAR: standing, over a saddle that is up
const SEAT = { LOW: -0.02, BACK: 0.21, BOW: 0.06, REACH: -0.07, ON: 0.112, NOSE: 0.05, TALL: 0.05, SET: 0.05, CROUCH: 0.13, OVER: 0.06, CLEAR: 0.18, EYES: [0.38, 0.16] };   // (EYES: rad the head comes up going down, and down going up, to look along the trail)
const MANUAL_POSE = { BACK: 0.31, LOW: 0.14, FOLD: 0, HEAD: 0.75 };   // m the hips go back and down; of the angle: what the back bends forward again, and the head
const FWD = new THREE.Vector3(0, 0, 1), Q1 = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
// wind: the speed through the air (m/s), for the clothes.
// air: how far off the ground (0..1) and airRef, airRoll the pitch and lean it would have without tricks: it turns about its middle (src/airpose.js Airborne).
// crashed: a slump, for a friend too far off to be given a fall of their own (poseFallen, below)
export function poseRider(model, { wheel = 0, crank = 0, crouch = 0, steer = 0, fwdLean = 0, whip = 0, susp = 0, suspF, suspR, steerAngle, stance = 0.4, look = 0, stand = 0, lean = 0, crashed = false, spin = 0, wind = 0, air = 0, airRef = 0, airRoll = 0, foot = null, dab = null, up = 0, post = 0, sit = 0, back = 0, sign = null, style = null }) {
  const u = model.userData; u.grime.value[2] = model.position.y;
  flyPose(u.swing, model.rotation, lean, air, airRef, airRoll); if (air > 0 && !crashed) look += tail(lean, air, airRoll);
  const F = foot && foot.k > 0 && !crashed && !(air > 0) ? foot : null, fk = F ? F.k : 0; if (F) { u.swing.position.set(0, 0, 0); u.swing.quaternion.setFromAxisAngle(FWD, -F.side * FOOT.TILT * fk); }   // (a foot down: src/legs.js)
  // a manual (src/manual.js): the bike turns up about its rear wheel, the rider hangs back off it with straight arms and looks ahead
  const man = crashed ? 0 : Math.min(1, up / 0.6); if (up && !crashed && !(air > 0.5)) { const H = up > 0 ? HUB.rear : HUB.front; u.swing.quaternion.setFromAxisAngle(_w.set(1, 0, 0), up); u.swing.position.copy(H).setY(0).sub(_v.copy(H).setY(0).applyQuaternion(u.swing.quaternion)); }   // (below zero: on its front wheel, the back one up: src/nose.js)
  if (u.cloth) blowCloth(u.cloth, wheel * HUB.rear.y, wind);
  const dF = suspF ?? susp, dR = u.stiff ? 0 : suspR ?? susp;
  const delta = steerAngle ?? steer * 0.35, Y = style && !crashed && (style.bars || style.tail || style.sup > 0.002 || style.noh > 0.002) ? style : null;   // (a trick with the hands or feet: src/style.js)
  // front end turns about the steering axis, the lowers slide up the fork, the rear swings on its pivot
  u.front.quaternion.setFromAxisAngle(u.STEER_AXIS, -delta - (Y ? Y.bars - Y.tail : 0));
  u.lowers.position.copy(u.FORK_AXIS).multiplyScalar(dF / u.FORK_AXIS.y + 0.0);
  u.rear.rotation.x = -Math.asin(Math.max(-0.5, Math.min(0.5, dR / 0.47)));
  // seat stays follow the rear hub from the rocker
  const hub = _v.set(0, 0.37, 0.59).sub(u.PIVOT).applyAxisAngle(_w.set(1, 0, 0), u.rear.rotation.x).add(u.PIVOT);
  for (const ss of u.seatstays) place(ss.t, V(ss.x, STAY.top.y, STAY.top.z), V(ss.x, hub.y, hub.z));
  // the frame (and the rider on it) sinks by the mean travel and pitches by the difference
  const drop = -(dF + dR) / 2, fp = (dR - dF) / 1.18;
  u.bike.position.set(0, drop, 0); u.bike.rotation.set(fp, 0, 0); if (Y && Y.tail) swingRound(u, Y.tail); u.whole.boundingSphere.center.copy(u.bike.position);
  u.saddle.position.copy(POST.WAY).multiplyScalar(POST.LONG * post);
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
  // (src/posture.js) back and low on the way down, or on the saddle, chest over the bars the steeper it climbs; standing, clear of a saddle that is up
  const aft = Math.max(0, back), fore = Math.max(0, -back), top = POST.TOP + POST.LONG * post * POST.WAY.y; hip.y += SEAT.LOW * aft; hip.z += SEAT.BACK * aft;
  hip.y = Math.max(hip.y, top + SEAT.CLEAR * post); const on = sit * (1 - Math.min(1, c * 1.5)); hip.lerp(_v.set(hip.x * 0.5, top + SEAT.ON, 0.295 + POST.LONG * post * POST.WAY.z - SEAT.NOSE * fore), on);
  const chest = V(-lean * 0.4, hip.y + 0.32 - c * 0.08 - SEAT.BOW * aft + on * (SEAT.TALL - SEAT.CROUCH * fore), hip.z - 0.42 + fwdLean * -0.08 + SEAT.REACH * aft + on * (SEAT.SET - SEAT.OVER * fore));
  if (up < 0 && !crashed && !(air > 0.5)) { const k = Math.min(1, -up / 0.5); hip.y += 0.05 * k; hip.z -= 0.05 * k; chest.y += 0.06 * k; }   // (light on the saddle, over the front)
  if (man > 0) { hip.y -= MANUAL_POSE.LOW * man; hip.z += MANUAL_POSE.BACK * man; chest.set(chest.x, 0.32 - c * 0.08, -0.42).applyAxisAngle(_w.set(1, 0, 0), -up * MANUAL_POSE.FOLD).add(_v.set(0, hip.y, hip.z)); }
  if (sign && sign.lean && !crashed) { chest.x += sign.lean * sign.hand * sign.k; hip.x += sign.lean * sign.hand * sign.k * 0.4; }   // over to whoever holds a hand out
  const feet = pedals.map(ankleOver);
  if (dab && dab.k > 0 && !crashed && !(air > 0)) {   // (the inside foot out in a slide: src/legs.js; before it goes down for good where the slide ends in a stop)
    const i = SIDE.indexOf(dab.side), k = dab.k, to = ankleOver(V(dab.side * DAB.OUT, dab.y - drop, DAB.AT), i); hip.x -= dab.side * DAB.HIP * k; feet[i].lerp(to, k); feet[i].x += dab.side * Math.sin(Math.PI * k) * 0.06;
  }
  if (F) {
    hip.lerp(_v.set(F.side * 0.05, 0.945, 0), fk); chest.lerp(_v.set(F.side * 0.01, 1.375, -0.2), fk);
    const i = SIDE.indexOf(F.side), to = ankleOver(V(F.side * FOOT.OUT, F.y, FOOT.AT), i).sub(_v.set(0, drop, 0)).applyQuaternion(Q1.copy(u.swing.quaternion).invert()), up = Math.sin(Math.PI * fk) * 0.07; feet[i].lerp(to, fk).add(_v.set(F.side * up * 0.8, up, 0));
  }
  const neck = chest.clone().add(V(0, 0.14, -0.06));
  u.head.position.copy(neck).add(V(0, HEAD[0], HEAD[1]));
  u.head.rotation.set(-0.35 - SEAT.EYES[0] * aft + SEAT.EYES[1] * fore + c * 0.2 - up * MANUAL_POSE.HEAD * (man > 0 ? 1 : 0), -look, 0);
  Q1.setFromAxisAngle(u.STEER_AXIS, -delta);    // the grips turn with the bars
  const grips = SIDE.map((s) => ({ at: V(GRIP[0] * s, GRIP[1], GRIP[2]).sub(u.HB0).applyQuaternion(Q1).add(u.HB0), bar: V(1, 0, 0).applyQuaternion(Q1) }));
  if (sign && !crashed) {   // a hand off the bar (src/gesture.js), and a look at whoever it is for
    const g = grips[SIDE.indexOf(sign.hand)], [x, y, z] = sign.at; g.at.lerp(_v.set(chest.x + 0.185 * sign.hand + x, chest.y + 0.015 + y, chest.z + z), sign.k); g.bar.applyAxisAngle(_w.set(0, 1, 0), -sign.turn * sign.hand * sign.k); g.open = sign.open * sign.k;
    if (sign.look) u.head.rotation.y -= sign.look * sign.k * 0.7;
  }
  const trunk = V(0, 1, 0), soles = Y ? stylePose(u, Y, hip, chest, trunk, feet, grips) : FEET;
  u.skin.pose(limbs({ hip, chest, up: trunk, back: V(0, 0.4, 1) }, same, feet, grips, soles));
  u.body.visible = true;
  // the body rides the frame
  u.body.rotation.set(fp, 0, 0);
  if (crashed) { u.body.rotation.set(spin * 0.7, 0, spin * 0.4); u.body.position.set(0, 0.2, -0.4); } else u.body.position.set(0, drop, 0);
}

// a tailwhip: the bike goes round the steering axis under the rider, whose hands keep the bars and the front wheel where they are
function swingRound(u, a) {
  Q1.setFromAxisAngle(u.STEER_AXIS, -a); u.bike.position.add(_v.copy(u.HB0).sub(_w.copy(u.HB0).applyQuaternion(Q1))); u.bike.quaternion.premultiply(Q1);
}
// tricks with the hands and the feet: moves what is given (the joints, before the limbs are fitted), and returns how the feet are turned
const LAID = new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.25, 0, 0)), SOLES = FEET.map((q) => q.clone());
function stylePose(u, Y, hip, chest, trunk, feet, grips) {
  const hands = Math.max(off(Y.bars), 0), tuck = off(Y.tail), sup = Math.min(1, Y.sup), noh = Math.min(1, Y.noh); u.head.position.sub(chest);
  if (tuck > 0) {   // up and over it, the legs folded clear of the frame that comes round
    hip.lerp(_v.set(0, 1.2, 0.2), tuck); chest.lerp(_v.set(0, 1.5, -0.2), tuck);
    feet.forEach((f, i) => f.lerp(_v.set(0.13 * SIDE[i], 1.0, 0.4), tuck));
  }
  if (sup > 0) {    // laid out behind the bars, arms and legs straight
    chest.lerp(_v.set(0, 1.25, 0.07), sup); hip.lerp(_v.set(0, 1.32, 0.59), sup); trunk.lerp(_v.set(0, 0.05, -1), sup).normalize();
    feet.forEach((f, i) => f.lerp(_v.set(0.17 * SIDE[i], 1.42, 1.42), sup));
  }
  if (noh > 0) { chest.y -= 0.06 * noh; chest.z -= 0.05 * noh; }
  u.head.position.add(chest); u.head.position.y -= 0.07 * sup; u.head.position.z -= 0.07 * sup;
  grips.forEach((g, i) => {
    const s = SIDE[i];
    if (hands > 0) { g.at.lerp(_v.set(0.3 * s, 1.27, -0.4), hands); g.bar.lerp(_w.set(1, 0, 0), hands).normalize(); g.open = hands * 0.9; }
    if (noh > 0) { g.at.lerp(_v.set(chest.x + 0.76 * s, chest.y + 0.12, chest.z + 0.1), noh); g.bar.applyAxisAngle(_w.set(0, 1, 0), -1.5 * s * noh); g.open = noh; }
  });
  SOLES.forEach((q, i) => q.copy(FEET[i]).slerp(QT.copy(LAID).multiply(FEET[i]), sup)); return SOLES;
}

// how far the front wheel has fallen to one side, 0 -> 1 over the first third of a second of a crash
const flop = (t) => { const q = Math.min(1, Math.max(0, t * 3)); return q * q * (3 - 2 * q); };

// ---- a crash (src/fall.js) ----
// Five points of the bike, in its own frame: the axles, the bar ends, the saddle
const FRAME = [HUB.front, HUB.rear, V(GRIP[0], GRIP[1], GRIP[2]), V(-GRIP[0], GRIP[1], GRIP[2]), V(0, 0.93, 0.27)];
const WHERE = ['thigh0', 'thigh1', 'up0', 'up1', null, 'lo0', 'lo1', 'hand0', 'hand1', 'shin0', 'shin1', 'foot0', 'foot1'].map((n) => n && BONES.indexOf(n));
// where a rider's joints and bike are now, in the world, x y z each: what a fall starts from
export function jointsOf(model) {
  const u = model.userData, out = []; model.updateMatrixWorld(true);
  for (const b of WHERE) (b == null ? _v.copy(u.head.position) : _v.setFromMatrixPosition(u.skin.skeleton.bones[b].matrixWorld)).applyMatrix4(u.body.matrixWorld).toArray(out, out.length);
  for (const q of FRAME) _v.copy(q).applyMatrix4(u.bike.matrixWorld).toArray(out, out.length);
  u.steered = u.front.quaternion.clone(); return out;
}
// where the belt is at the back, and which way backwards is, in the world (src/foxbrush.js)
export function hipsOf(model, at, back) {
  const u = model.userData, w = u.body; model.updateMatrixWorld(true); at.set(0, 0, 0);
  for (const b of WHERE.slice(0, 2)) at.add(_v.setFromMatrixPosition(u.skin.skeleton.bones[b].matrixWorld).multiplyScalar(0.5));
  at.y += 0.05; at.z += 0.13; at.applyMatrix4(w.matrixWorld); back.setFromMatrixColumn(w.matrixWorld, 2).normalize();
}
// ... and their back, for what sticks out of the pack: hips and shoulders in the world, and the way the back faces
export function backOf(model, hips, neck, out) {
  hipsOf(model, hips, out); const u = model.userData, w = u.body; neck.set(0, 0, 0); for (const b of WHERE.slice(2, 4)) neck.add(_v.setFromMatrixPosition(u.skin.skeleton.bones[b].matrixWorld).multiplyScalar(0.5)); neck.applyMatrix4(w.matrixWorld);
  _v.setFromMatrixColumn(w.matrixWorld, 0); out.subVectors(neck, hips).cross(_v).negate().normalize();
}
const _x = V(), _y = V(), _z = V(), _m = new THREE.Matrix4(), QT = new THREE.Quaternion(), QH = new THREE.Quaternion();
const axes = (x, along) => { _x.copy(x).normalize(); _z.copy(along).addScaledVector(_x, -along.dot(_x)).normalize(); _y.crossVectors(_z, _x); return _m.makeBasis(_x, _y, _z); };
const MID = FRAME.reduce((a, q) => a.add(q), V()).multiplyScalar(0.2), BACKQ = new THREE.Quaternion().setFromRotationMatrix(axes(FRAME[2].clone().sub(FRAME[3]), FRAME[1].clone().sub(FRAME[0]))).invert(), HEAD_UP = V(0, 0.24, -0.115).normalize();
// Draw the rider and bike from the points p of a fall (x y z each, from the fall's own origin o), t seconds in. The model stands
// midway between the two, on no slope and turned no way: every joint is given.
export function poseFallen(model, p, o, t, wheel = 0) {
  const u = model.userData, at = (i) => V(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]), mid = at(0).add(at(1)).multiplyScalar(0.25).add(at(13).add(at(14)).multiplyScalar(0.25)), J = (i) => at(i).sub(mid);
  model.position.set(o[0] + mid.x, o[1] + mid.y, o[2] + mid.z); model.rotation.set(0, 0, 0); u.swing.position.set(0, 0, 0); u.swing.quaternion.identity();
  // the bike: turned as its bar and its axles are
  const B = [13, 14, 15, 16, 17].map(J), c = B.reduce((a, q) => a.add(q), V()).multiplyScalar(0.2);
  u.bike.quaternion.setFromRotationMatrix(axes(B[2].clone().sub(B[3]), B[1].clone().sub(B[0]))).multiply(BACKQ); u.bike.position.copy(c).sub(_v.copy(MID).applyQuaternion(u.bike.quaternion)); u.whole.boundingSphere.center.copy(u.bike.position);
  u.front.quaternion.copy(u.steered || QT.identity()).slerp(QH.setFromAxisAngle(u.STEER_AXIS, 0.5), flop(t)); u.lowers.position.set(0, 0, 0); u.rear.rotation.x = 0; for (const w of u.wheels) w.rotation.x = -wheel;
  for (const ss of u.seatstays) place(ss.t, V(ss.x, STAY.top.y, STAY.top.z), V(ss.x, HUB.rear.y, HUB.rear.z));
  // the rider: hips and shoulders give the trunk, the rest hangs from them
  const hip = J(HIP).add(J(HIP + 1)).multiplyScalar(0.5), sh = J(SHOULDER).add(J(SHOULDER + 1)).multiplyScalar(0.5), up = sh.clone().sub(hip).normalize(), across = J(SHOULDER).sub(J(SHOULDER + 1)).add(J(HIP)).sub(J(HIP + 1)).normalize(), back = V().crossVectors(across, up).normalize();
  const R = (x, y, z) => V().addScaledVector(across, x).addScaledVector(up, y).addScaledVector(back, z), chest = sh.sub(R(0, 0.015, 0)), bow = (a, j, b, s) => { const m = a.clone().add(b).multiplyScalar(0.5), d = j.clone().sub(m), l = b.clone().sub(a).normalize(); d.addScaledVector(l, -d.dot(l)); return d.lengthSq() > 4e-4 ? d.normalize() : R(0, 0.1, s); };
  const legs = SIDE.map((s, i) => { const h = J(HIP + i), knee = J(KNEE + i), ankle = J(ANKLE + i), side = bow(h, knee, ankle, -1); _y.copy(knee).sub(ankle).normalize(); _z.copy(side).multiplyScalar(-1).addScaledVector(_y, side.dot(_y)).normalize(); _x.crossVectors(_y, _z); return { h, knee, ankle, side, foot: new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(_x, _y, _z)) }; });
  const arms = SIDE.map((s, i) => { const a = J(SHOULDER + i), el = J(ELBOW + i), grip = J(HAND + i); return { sh: a, el, grip, side: bow(a, el, grip, 1), bar: across.clone().addScaledVector(up, 0.25 * s) }; });
  u.skin.pose({ hip, chest, up, back: R(0, 0.4, 1), legs, arms });
  const head = J(HEAD_AT); u.head.position.copy(head); u.head.quaternion.setFromRotationMatrix(_m.makeBasis(across, up, back)).premultiply(QT.setFromUnitVectors(R(HEAD_UP.x, HEAD_UP.y, HEAD_UP.z).normalize(), head.sub(chest).normalize()));
  u.body.visible = true; u.body.position.set(0, 0, 0); u.body.rotation.set(0, 0, 0);
}
