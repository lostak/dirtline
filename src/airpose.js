// In the air a bike and its rider turn about their own middle. The game's position is where the tyres touch the ground, and
// turning about that swung the rider round in a metre-wide circle in every flip and whip. So in the air the model is
// moved to keep its middle where it was, whatever way up it is; on landing it eases back onto its wheels. In a whip or
// a scrub the tail kicks out too: the nose goes the way the bike lies over, and the rider looks where they are flying.
import * as THREE from '../vendor/three.module.min.js';

export const AIR = { MID: 0.95, IN: 0.05, OUT: 0.06, FOLLOW: 1.2, OVER: 1.1, TAIL: 0.5 };   // MID: m, wheels to the middle; IN, OUT: s to ease in and out; TAIL: rad of tail for each of lean
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// k: how much of it (0 on the ground .. 1). ref, roll: the pitch and lean (rad) it would have without tricks. Both start as
// the bike left the ground, so nothing moves at the lip; roll then comes upright by itself, and ref goes after the
// bike's own pitch, but no faster than FOLLOW (rad/s): over an ordinary jump the two are one and nothing moves, a flip
// leaves it behind (beyond OVER the bike is on its back or its nose, and it makes for level)
export class Airborne {
  constructor() { this.k = 0; this.ref = 0; this.roll = 0; }
  step(dt, air, pitch, lean = 0) {
    const e = (T) => 1 - Math.exp(-dt / T), p = wrap(pitch), most = AIR.FOLLOW * dt;
    if (!air) { this.k *= 1 - e(AIR.OUT); if (this.k < 0.002) this.k = 0; } else this.k += (1 - this.k) * e(AIR.IN);
    if (this.k < 0.002) { this.ref = clamp(p, -AIR.OVER, AIR.OVER); this.roll = lean; }
    this.ref += clamp((Math.abs(p) < AIR.OVER ? p : 0) - this.ref, -most, most); this.roll += clamp((air ? 0 : lean) - this.roll, -most, most); return this;
  }
}
const Y = new THREE.Vector3(0, 1, 0), C = new THREE.Vector3(0, AIR.MID, 0), R = new THREE.Quaternion(), F = new THREE.Quaternion(), I = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), Q = new THREE.Vector3();
export const tail = (lean, k, roll = 0) => -clamp(lean - roll, -1.3, 1.3) * AIR.TAIL * k;
// moves `swing` (the model without its outer place and rotation) so that its middle stays put; rotation: the model's
export function flyPose(swing, rotation, lean, k, ref, roll = 0) {
  if (!(k > 0)) { swing.position.set(0, 0, 0); swing.quaternion.identity(); return; }
  R.setFromEuler(rotation); I.copy(R).invert(); F.setFromEuler(E.set(ref, rotation.y, -roll));
  P.copy(C).applyQuaternion(R).lerp(Q.copy(C).applyQuaternion(F), k).applyQuaternion(I);              // where the middle goes, in the model's frame
  swing.quaternion.setFromAxisAngle(Y, tail(lean, k, roll)).premultiply(I).multiply(R);                       // the tail: a turn about the world's up
  swing.position.copy(P).sub(Q.copy(C).applyQuaternion(swing.quaternion));
}
