// The bike and rider, built from primitives, posed every frame from the physics state.
import * as THREE from '../vendor/three.module.min.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function tube(mat, r = 0.022) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 8, 1), mat);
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
function limb(mat, r) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, 1, 4, 10), mat);
  m.castShadow = true;
  m.userData.r = r;
  return m;
}
function placeLimb(m, a, b) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  m.position.copy(a).addScaledVector(d, 0.5);
  m.scale.set(1, Math.max(0.01, L / (1 + 2 * m.userData.r)), 1);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
}
// two-bone IK: joint position for a chain root -> end with segment lengths l1, l2, bending toward `pole`
function ik(root, end, l1, l2, pole) {
  const d = new THREE.Vector3().subVectors(end, root);
  let L = d.length();
  L = Math.min(L, l1 + l2 - 1e-3);
  const dir = d.clone().normalize();
  const a = (l1 * l1 - l2 * l2 + L * L) / (2 * L);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const side = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
  return root.clone().addScaledVector(dir, a).addScaledVector(side, h);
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

export function buildRider({ frameColor = '#ff6a1a', jersey = '#1f6feb', helmet: helmetColor = '#f2f2f0', rims = '#9aa3ad', frameMetal = false, helmetMetal = false, ghost = false } = {}) {
  const g = new THREE.Group();
  const op = ghost ? { transparent: true, opacity: 0.38, depthWrite: false } : {};
  const M = (c, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.1, ...op, ...extra });
  const frameM = M(frameColor, frameMetal ? { metalness: 0.85, roughness: 0.22 } : { metalness: 0.35, roughness: 0.35 });
  const blackM = M('#16181d', { roughness: 0.7 });
  const alloyM = M('#9aa3ad', { metalness: 0.8, roughness: 0.3 });
  const tyreM = M('#1b1b1d', { roughness: 0.95 });
  const rimM = M(rims, { metalness: 0.7, roughness: 0.3 });
  const jerseyM = M(jersey), pantsM = M('#2a2f38'), skinM = M('#d9a37e'), helmetM = M(helmetColor, helmetMetal ? { metalness: 0.85, roughness: 0.2 } : { roughness: 0.35 }), shoeM = M('#20242b');

  const bike = new THREE.Group(); g.add(bike);
  // wheels
  const wheels = [];
  for (const z of [0.59, -0.59]) {
    const w = new THREE.Group(); w.position.set(0, 0.37, z);
    const tyre = new THREE.Mesh(knobbyTyre(), tyreM); tyre.rotation.y = Math.PI / 2; tyre.castShadow = true;
    const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.006, 24, 1, true), alloyM); rotor.rotation.z = Math.PI / 2; rotor.position.x = -0.055;
    const rotorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.008, 10), blackM); rotorHub.rotation.z = Math.PI / 2; rotorHub.position.x = -0.055;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.012, 6, 32), rimM); rim.rotation.y = Math.PI / 2;
    const spokes = new THREE.Group();
    for (let i = 0; i < 8; i++) { const s = tube(rimM, 0.004); place(s, V(0, 0, 0), V(0, Math.cos(i * Math.PI / 4) * 0.3, Math.sin(i * Math.PI / 4) * 0.3)); spokes.add(s); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 10), alloyM); hub.rotation.z = Math.PI / 2;
    w.add(tyre, rim, spokes, hub, rotor, rotorHub);
    if (z > 0) { const cassette = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.03, 0.04, 14), alloyM); cassette.rotation.z = Math.PI / 2; cassette.position.x = 0.06; w.add(cassette); }
    // brake caliper sits on the frame/fork, not the spinning wheel
    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.07), blackM); cal.position.set(-0.07, 0.37 + 0.07, z + (z > 0 ? 0.05 : 0.05)); bike.add(cal);
    bike.add(w); wheels.push(w);
  }
  // frame (forward is -z)
  const P = {
    R: V(0, 0.37, 0.59), F: V(0, 0.37, -0.59), BB: V(0, 0.33, 0.1), ST: V(0, 0.84, 0.24), TT: V(0, 0.82, 0.18),
    HT: V(0, 0.96, -0.43), HB: V(0, 0.8, -0.47), BAR: V(0, 1.03, -0.45),
  };
  const add = (a, b, m = frameM, r = 0.024) => { const t = tube(m, r); place(t, a, b); bike.add(t); return t; };
  add(P.TT, P.HT, frameM, 0.024); add(P.BB, P.HB, frameM, 0.03); add(P.BB, P.ST, frameM, 0.024);
  for (const x of [-0.06, 0.06]) { add(V(x, 0.33, 0.12), V(x, 0.37, 0.59), frameM, 0.014); add(V(x, 0.62, 0.3), V(x, 0.37, 0.59), frameM, 0.013); }
  add(V(0, 0.5, 0.05), V(0, 0.64, 0.27), blackM, 0.03);                         // rear shock
  add(P.HB, P.HT, frameM, 0.034);
  for (const x of [-0.065, 0.065]) { add(V(x, 0.8, -0.47), V(x, 0.37, -0.59), alloyM, 0.02); }    // fork stanchions/lowers
  add(V(-0.065, 0.55, -0.535), V(-0.065, 0.37, -0.59), blackM, 0.026); add(V(0.065, 0.55, -0.535), V(0.065, 0.37, -0.59), blackM, 0.026);
  add(P.HT, P.BAR, blackM, 0.018);
  add(V(-0.39, 1.03, -0.45), V(0.39, 1.03, -0.45), blackM, 0.013);              // bars
  add(P.ST, V(0, 0.9, 0.27), blackM, 0.016);                                     // dropper
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.26), blackM); saddle.position.set(0, 0.92, 0.25); bike.add(saddle);
  // cranks
  const crank = new THREE.Group(); crank.position.copy(P.BB); bike.add(crank);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.01, 6, 24), alloyM); ring.rotation.y = Math.PI / 2; ring.position.x = 0.07; crank.add(ring);
  add(V(0.07, 0.42, 0.1), V(0.07, 0.425, 0.59), blackM, 0.006);                 // chain, top run
  add(V(0.07, 0.24, 0.1), V(0.07, 0.32, 0.59), blackM, 0.006);                   // chain, bottom run
  const arms = [];
  for (const side of [1, -1]) {
    const a = tube(blackM, 0.013); crank.add(a); arms.push({ a, side });
    const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.1), blackM); crank.add(pedal); arms[arms.length - 1].pedal = pedal;
  }

  // rider
  const body = new THREE.Group(); g.add(body);
  const torso = limb(jerseyM, 0.13), pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), pantsM);
  const head = new THREE.Group();
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), helmetM);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), skinM); face.position.set(0, -0.04, -0.02);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 0.1), helmetM); visor.position.set(0, 0.03, -0.15); visor.rotation.x = -0.3;
  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.04), M('#ff9f1c', { metalness: 0.6, roughness: 0.2 })); goggles.position.set(0, -0.02, -0.12);
  head.add(helmet, face, visor, goggles);
  for (const m of [pelvis, helmet, face]) m.castShadow = true;
  body.add(torso, pelvis, head);
  const legs = [0, 1].map(() => ({ thigh: limb(pantsM, 0.075), shin: limb(pantsM, 0.06), foot: new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.24), shoeM) }));
  const armsR = [0, 1].map(() => ({ up: limb(jerseyM, 0.055), lo: limb(jerseyM, 0.048), hand: new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), M('#30343c')) }));
  const padM = M('#1c1f25', { roughness: 0.8 });
  for (const l of legs) { l.pad = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.12, 3, 8), padM); l.pad.castShadow = true; body.add(l.thigh, l.shin, l.foot, l.pad); }
  // hip/hydration pack on the back: the bit everyone behind you sees
  const pack = new THREE.Group();
  const packBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.16, 4, 10), M('#262a31', { roughness: 0.75 })); packBody.scale.set(1.35, 1, 0.62); packBody.castShadow = true;
  const packFlap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.09), M(jersey, { roughness: 0.6 })); packFlap.position.set(0, 0.12, 0.02);
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.025, 0.12), M('#16181d')); strap.position.set(0, -0.14, -0.02);
  pack.add(packBody, packFlap, strap); body.add(pack);
  for (const a of armsR) body.add(a.up, a.lo, a.hand);

  g.userData = { bike, wheels, crank, arms, body, torso, pelvis, head, legs, armsR, pack, P };
  return g;
}

// Pose the model from bike state. crankAngle: radians; crouch 0..1 (hop preload / landing); lean/whip handled by the caller's group rotation.
export function poseRider(model, { wheel = 0, crank = 0, crouch = 0, steer = 0, fwdLean = 0, whip = 0, susp = 0, crashed = false, spin = 0 }) {
  const u = model.userData;
  for (const w of u.wheels) w.rotation.x = -wheel;
  u.crank.rotation.x = -crank;
  const pedals = [];
  for (const { a, pedal, side } of u.arms) {
    const ang = side > 0 ? 0 : Math.PI;
    const end = V(0.1 * side, Math.cos(ang) * 0.17, Math.sin(ang) * 0.17);
    place(a, V(0.08 * side, 0, 0), end);
    pedal.position.copy(end).add(V(0.05 * side, 0, 0));
    pedal.rotation.x = crank;   // keep pedals level
    const world = end.clone().add(V(0.05 * side, 0.02, 0));
    world.applyAxisAngle(V(1, 0, 0), -crank).add(u.P.BB);
    pedals.push(world);
  }
  u.bike.position.y = -susp * 0.6;
  // rider in attack position: hips back over the BB, chest low
  const c = crouch;
  const hip = V(0, 0.98 - c * 0.22 - susp * 0.8, 0.2 + fwdLean * -0.1 + c * 0.04);
  const chest = V(0, hip.y + 0.32 - c * 0.08, hip.z - 0.42 + fwdLean * -0.08);
  const neck = chest.clone().add(V(0, 0.14, -0.06));
  u.pelvis.position.copy(hip);
  placeLimb(u.torso, hip.clone().add(V(0, 0.06, -0.02)), chest);
  if (u.pack) {
    const tb = hip.clone().add(V(0, 0.06, -0.02)), ax = chest.clone().sub(tb).normalize();
    const back = V(0, -ax.z, ax.y).normalize();
    u.pack.position.copy(tb).lerp(chest, 0.5).addScaledVector(back, 0.15);
    u.pack.quaternion.copy(u.torso.quaternion);
  }
  u.head.position.copy(neck).add(V(0, 0.12, -0.05));
  u.head.rotation.set(-0.35 + c * 0.2, 0, 0);
  // legs: hip -> pedal, knees forward and out
  u.legs.forEach((l, i) => {
    const s = i ? -1 : 1;
    const h = hip.clone().add(V(0.1 * s, -0.04, 0));
    const foot = pedals[i] ? pedals[i].clone().add(V(0, 0.04, 0)).add(V(0, -susp * 0.6, 0)) : V(0.1 * s, 0.35, 0.1);
    const knee = ik(h, foot, 0.44, 0.44, V(0.25 * s, 0.2, -1).normalize());
    placeLimb(l.thigh, h, knee); placeLimb(l.shin, knee, foot);
    if (l.pad) { const sd = foot.clone().sub(knee).normalize(); l.pad.position.copy(knee).addScaledVector(sd, 0.09).add(V(0, 0, -0.035)); l.pad.quaternion.setFromUnitVectors(V(0, 1, 0), sd); }
    l.foot.position.copy(foot).add(V(0, 0.02, -0.04));
  });
  // arms: shoulder -> grip, elbows out
  const steerRot = steer * 0.35;
  u.armsR.forEach((a, i) => {
    const s = i ? -1 : 1;
    const sh = chest.clone().add(V(0.19 * s, 0.02, 0));
    const gx = 0.34 * s, grip = V(gx * Math.cos(steerRot), 1.05 - susp * 0.6, -0.45 + gx * Math.sin(steerRot));
    const elbow = ik(sh, grip, 0.31, 0.31, V(0.75 * s, -0.45, 0.35).normalize());
    placeLimb(a.up, sh, elbow); placeLimb(a.lo, elbow, grip);
    a.hand.position.copy(grip);
  });
  u.body.visible = true;
  u.body.rotation.set(0, 0, 0);
  if (crashed) { u.body.rotation.set(spin * 0.7, 0, spin * 0.4); u.body.position.set(0, 0.2, -0.4); } else u.body.position.set(0, 0, 0);
}
