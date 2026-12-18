// Photo mode for the garage: pose your rider and bike, pick the light, orbit the camera, save a shot.
// Pure parts here (poses, light rigs, orbit limits, output size, the stamp), tested for accuracy in
// tests/photomode.accuracy.test.js; garage.js does the drawing.
import { ROOM, PLINTH } from './room.js';

// The bike model: wheels 0.37 m in radius, rear axle at z +0.59, front at -0.59 (forward is -z).
export const WHEEL = { r: 0.37, rear: 0.59, front: -0.59 };
// Poses: crouch/fwdLean go to poseRider; air lifts the bike; pitch (nose up +) turns about the
// back axle for a manual or the front axle for a stoppie, so that tyre stays on the plinth;
// yaw/roll throw the bike sideways for whips and tabletops.
export const POSES = [
  { id: 'ride', name: 'Ride', crouch: 0.1 },
  { id: 'attack', name: 'Attack', crouch: 0.55, fwdLean: 0.5 },
  { id: 'manual', name: 'Manual', crouch: 0.25, pitch: 0.42, pivot: 'rear' },
  { id: 'stoppie', name: 'Stoppie', crouch: 0.3, fwdLean: 0.6, pitch: -0.3, pivot: 'front' },
  { id: 'hop', name: 'Bunny hop', air: 0.55, crouch: 0.35, pitch: 0.12 },
  { id: 'table', name: 'Tabletop', air: 1.0, crouch: 0.3, roll: 0.85 },
  { id: 'whip', name: 'Whip', air: 1.0, crouch: 0.3, yaw: 0.6, roll: 0.5 },
  { id: 'nac', name: 'Scrub', air: 0.7, crouch: 0.45, roll: -0.6, yaw: -0.25, pitch: -0.1 },
];
// the bike's heading on the turntable, and the opening camera angle: side-on, a touch to the front,
// so the whole bike reads in profile (a photo of a bike from behind shows a back and a tyre)
export const HEADING = -Math.PI / 2 + 0.5;
const FWD = [-Math.sin(HEADING), -Math.cos(HEADING)], SIDE = [Math.cos(HEADING), -Math.sin(HEADING)];
export const OPEN_YAW = Math.atan2(SIDE[0] + 0.35 * FWD[0], SIDE[1] + 0.35 * FWD[1]);
export const poseById = (id) => POSES.find((p) => p.id === id) || POSES[0];
// Where the bike sits for a pose, in its own frame: lift y, slide z, and its rotations.
// A pivot wheel's contact point (on the ground under its axle) stays exactly where it was.
export function poseXform(p) {
  const rx = p.pitch || 0, out = { y: p.air || 0, z: 0, rx, ry: p.yaw || 0, rz: p.roll || 0 };
  if (p.pivot) {
    // turn about that wheel's axle (0, r, zc): the axle stays put, so the tyre stays on the ground
    const zc = p.pivot === 'rear' ? WHEEL.rear : WHEEL.front, r = WHEEL.r;
    out.y += r - (r * Math.cos(rx) - zc * Math.sin(rx));
    out.z += zc - (r * Math.sin(rx) + zc * Math.cos(rx));
  }
  return out;
}

// Light rigs. 'day' is the garage's own light (afternoon sun through the open door).
export const LIGHTS = [
  { id: 'day', name: 'Afternoon', exp: 1.05, hemi: ['#cfe2ff', 0.55], sun: ['#ffe2b8', 2.2, [-3.5, 6.5, 11]], wash: 1, spot: ['#fff3e0', 26], bg: '#9cc3e0', vista: '#ffffff' },
  { id: 'golden', name: 'Golden hour', exp: 1.15, hemi: ['#ffd2a0', 0.4], sun: ['#ffa04a', 3.4, [-6, 2.6, 11]], wash: 0.45, spot: ['#ffc98a', 18], bg: '#f0a868', vista: '#ffb27a' },
  { id: 'dusk', name: 'Dusk', exp: 1.12, hemi: ['#7f8cff', 0.4], sun: ['#ff7a5c', 0.9, [-6, 1.6, 11]], wash: 0.9, spot: ['#ffd9a8', 36], bg: '#2c3768', vista: '#5a6aa8' },
  { id: 'studio', name: 'Studio', exp: 1.0, hemi: ['#ffffff', 0.9], sun: ['#ffffff', 1.6, [3, 8, 6]], wash: 1.3, spot: ['#ffffff', 32], bg: '#20232a', vista: '#3a3d44' },
];
export const lightById = (id) => LIGHTS.find((l) => l.id === id) || LIGHTS[0];

// orbit camera around the bike; it never leaves the room (the open door side included: the
// roller-door wall is still the limit, so you can't back out into the painted vista)
export const ORBIT = { minDist: 1.2, maxDist: 6, minPitch: -0.12, maxPitch: 1.2, wall: 0.25 };
export const targetFor = (pose) => [PLINTH.x, PLINTH.h + 0.75 + ((pose && pose.air) || 0) * 0.9, PLINTH.z];
export function orbitPos(o, t) {
  const c = Math.cos(o.pitch);
  return [t[0] + Math.sin(o.yaw) * c * o.dist, t[1] + Math.sin(o.pitch) * o.dist, t[2] + Math.cos(o.yaw) * c * o.dist];
}
export function roomReach(yaw, pitch, t) {
  const c = Math.cos(pitch), d = [Math.sin(yaw) * c, Math.sin(pitch), Math.cos(yaw) * c], w = ORBIT.wall;
  const lim = [[-ROOM.x + w, ROOM.x - w], [0.15, ROOM.h - w], [-ROOM.z + w, ROOM.z - w]];
  let best = Infinity;
  for (let i = 0; i < 3; i++) { if (Math.abs(d[i]) < 1e-6) continue; best = Math.min(best, ((d[i] > 0 ? lim[i][1] : lim[i][0]) - t[i]) / d[i]); }
  return Math.max(0, best);
}
export function clampOrbit(o, t) {
  const pitch = Math.max(ORBIT.minPitch, Math.min(ORBIT.maxPitch, o.pitch)), yaw = Math.atan2(Math.sin(o.yaw), Math.cos(o.yaw));
  return { yaw, pitch, dist: Math.max(ORBIT.minDist, Math.min(ORBIT.maxDist, roomReach(yaw, pitch, t), o.dist)) };
}
// distance that fits rider + bike (about 2.4 m tall with air room, 2 m long) in the view
export function fitDist(vfov, aspect, h = 2.4, w = 2.0, margin = 1.15) {
  const t = Math.tan((vfov * Math.PI) / 360);
  return Math.max(h / 2 / t, w / 2 / (t * aspect)) * margin;
}
// The part of the screen the photo frames: above the photo bar (portrait / desktop), or beside it when
// a short landscape screen puts the bar down the right side.
export function photoFree(W, H, bar) {
  if (!bar || !bar.width || !bar.height) return { x: 0, y: 0, w: W, h: H, W, H };
  if (bar.height > H * 0.6) return { x: 0, y: 0, w: Math.max(160, bar.left - 4), h: H, W, H };
  return { x: 0, y: 0, w: W, h: Math.max(120, bar.top - 4), W, H };
}
export function snapSize(w, h, max = 2560) {
  w = Math.max(1, w); h = Math.max(1, h);
  const k = Math.max(1, max / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k), k };
}
export function shotFov(fov, freeH, H) { return (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * (freeH / H)) * 180) / Math.PI; }
export function stampLayout(w, h) {
  const u = Math.round(Math.min(w, h) * 0.034);
  return { pad: Math.round(u * 1.1), big: Math.round(u * 1.25), small: Math.round(u * 0.72), x: Math.round(u * 1.1), y: h - Math.round(u * 1.1) };
}
export function stampLines(who) {
  const name = who && who.name ? String(who.name).slice(0, 24) : '';
  const lv = who && who.level ? `Lv ${who.level}${who.title ? ` · ${who.title}` : ''}` : '';
  return { mark: 'DIRTLINE', line: [name, lv].filter(Boolean).join('  ·  ') };
}
export const photoName = (now = new Date()) => `dirtline-${now.toISOString().slice(0, 19).replace(/[-:T]/g, '').replace(/^(\d{8})/, '$1-')}.jpg`;
