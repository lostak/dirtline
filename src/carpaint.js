// What light does on a car: lacquer that mirrors the sky, the tree line and the ground, the sun on it, dust from the way up along the
// sills, lamps with something in them, wheels that go round and steer, and windows you look through: at the seats, and out on the other side. No textures and nothing drawn
// twice: a ray through each dot of glass meets a few boxes. Pure but for the shader text; `throughGlass` is the shader's JS twin (tested).
import { CARS } from './cars.js';
import { SKY_THERE_GLSL } from './skyline.js';

export const PAINT = {
  WIDE: 0.8,                       // m from the middle to a cabin's side
  SEAT: { X: 0.37, W: 0.23, OVER: 0.13, THICK: 0.07 }, REST: { W: 0.12, OVER: 0.31, THICK: 0.045 },   // m: a seat's back and its head rest, over the belt line
  POST: 0.06,                      // m: half the post between the doors, seen from inside
  DUST: [0.28, 0.215, 0.14], CAKED: [0.12, 0.62],   // its colour; how much of it the cleanest and the dirtiest car carry at their sills
};
// the cabin of a kind of car: [belt line, roof, its back, its front, where the front seats' backs stand, where the back ones do (or -9: none)]
export function cabOf(kind) {
  const { at, H, pillars, bed } = CARS[kind], tall = at.filter((q) => q[4] - q[3] > 0.25), belt = Math.max(...tall.map((q) => q[3])) - 0.02, z1 = tall[tall.length - 1][0] + 0.3;
  const z0 = kind === 'van' ? at[pillars[0]][0] - 0.75 : tall[0][0] - 0.05, front = z1 - (kind === 'van' ? 0.95 : 0.98);
  return [belt, H - 0.04, z0, z1, front, kind === 'van' || bed ? -9 : Math.max(z0 + 0.28, front - 0.95)];
}
// its wheels: [radius, the back axle, the front one, how far out they begin]
export const wheelsOf = (kind) => { const { wheel, axles, W } = CARS[kind]; return [wheel, axles[0], axles[1], W / 2 - 0.25]; };
// a corner p of a car as it stands or drives: turn = [how far its wheels have gone round, how far the front ones are steered] (the shader's twin)
export function wheelTurn(p, [r, back, front, out], [roll, steer]) {
  if (Math.abs(p[0]) < out) return p; const z = Math.hypot(p[1] - r, p[2] - front) < r * 1.02 ? front : Math.hypot(p[1] - r, p[2] - back) < r * 1.02 ? back : null; if (z == null) return p;
  const y = p[1] - r, q = p[2] - z, c = Math.cos(roll), s = Math.sin(roll), Y = y * c - q * s, Q = q * c + y * s, pin = Math.sign(p[0]) * (out + 0.13), x = p[0] - pin, a = z === front ? steer : 0;
  return [pin + x * Math.cos(a) + Q * Math.sin(a), r + Y, z + Q * Math.cos(a) - x * Math.sin(a)];
}
// how far the front wheels are turned to follow a road that turns by dyaw (rad) over d m
export const steerFor = (kind, dyaw, d) => { const { axles } = CARS[kind], a = Math.atan2(Math.sin(dyaw), Math.cos(dyaw)); return Math.max(-0.6, Math.min(0.6, Math.atan(a / Math.max(d, 0.1) * (axles[1] - axles[0])))); };
// the boxes in it: [x, half width, top, z, half as thick]
const boxes = ([belt, , , , front, back]) => [front, back].filter((z) => z > -8).flatMap((z) => [-1, 1].flatMap((s) => [[s * PAINT.SEAT.X, PAINT.SEAT.W, belt + PAINT.SEAT.OVER, z, PAINT.SEAT.THICK], [s * PAINT.SEAT.X, PAINT.REST.W, belt + PAINT.REST.OVER, z - 0.03, PAINT.REST.THICK]]));
// from a point p on the glass on along d (both in the car's own x, y, z): 'seat', 'dark' (its inside) or 'out' (the world on the other side)
export function throughGlass(cab, p, d) {
  d = d.map((v) => (Math.abs(v) < 1e-4 ? v + 1e-4 : v)); const [belt, roof, z0, z1, front] = cab, far = (lo, hi, o, v) => ((v > 0 ? hi : lo) - o) / v;
  const tx = far(-PAINT.WIDE, PAINT.WIDE, p[0], d[0]), ty = far(belt - 0.03, roof, p[1], d[1]), tz = far(z0, z1, p[2], d[2]), t = Math.min(tx, ty, tz);
  for (const [x, w, top, z, h] of boxes(cab)) {
    let a = 0, b = t; for (const [k, lo, hi] of [[0, x - w, x + w], [1, belt - 1, top], [2, z - h, z + h]]) { const u = (lo - p[k]) / d[k], q = (hi - p[k]) / d[k]; a = Math.max(a, Math.min(u, q)); b = Math.min(b, Math.max(u, q)); }
    if (a < b) return 'seat';
  }
  if (t <= 0 || ty <= Math.min(tx, tz)) return 'dark';
  return tx < tz && Math.abs(p[2] + d[2] * t - front - 0.05) < PAINT.POST ? 'dark' : 'out';
}
const f = (v) => v.toFixed(3);
export const PAINT_VERT_PARS = '\nattribute vec4 cabA; attribute vec2 cabB; attribute vec4 cabW; attribute vec3 turn; varying vec3 vCarP, vCarE; varying vec4 vCabA; varying vec2 vCabB; varying float vPart, vCake, vBrake;';
// (first, before the normals; the corner itself after begin_vertex)
export const WHEEL_NORMAL = `
float wheelZ = 0.0; vec2 wheelR = vec2(1.0, 0.0), wheelS = wheelR;
if (cabW.x > 0.0 && tinted < 0.5 && abs(position.x) > cabW.w) {
  float r = cabW.x * 1.02; wheelZ = length(position.yz - cabW.xz) < r ? cabW.z : length(position.yz - cabW.xy) < r ? cabW.y : 0.0;
  if (wheelZ != 0.0) { wheelR = vec2(cos(turn.x), sin(turn.x)); if (wheelZ == cabW.z) wheelS = vec2(cos(turn.y), sin(turn.y)); objectNormal.yz = vec2(objectNormal.y * wheelR.x - objectNormal.z * wheelR.y, objectNormal.z * wheelR.x + objectNormal.y * wheelR.y); objectNormal.xz = vec2(objectNormal.x * wheelS.x + objectNormal.z * wheelS.y, objectNormal.z * wheelS.x - objectNormal.x * wheelS.y); }
}`;
// (part: 1 lacquer, 2 glass, 3 a headlight, 4 a tail light, 0 the rest. The lamps' colours are their own in src/cars.js)
export const PAINT_VERT = `
if (wheelZ != 0.0) { vec2 q = position.yz - vec2(cabW.x, wheelZ); q = vec2(q.x * wheelR.x - q.y * wheelR.y, q.y * wheelR.x + q.x * wheelR.y); float pin = sign(position.x) * (cabW.w + 0.13), x = position.x - pin; transformed = vec3(pin + x * wheelS.x + q.y * wheelS.y, cabW.x + q.x, wheelZ + q.y * wheelS.x - x * wheelS.y); }
{ vCarP = position; vBrake = turn.z; vCabA = cabA; vCabB = cabB; mat4 iM = instanceMatrix; vec3 at = cameraPosition - (modelMatrix * iM * vec4(position, 1.0)).xyz; vCarE = vec3(dot(iM[0].xyz, at), dot(iM[1].xyz, at), dot(iM[2].xyz, at));
  vPart = tinted > 0.5 ? 1.0 : color.r + color.g + color.b < 0.07 && color.r * 1.8 < color.b ? 2.0 : color.b > 0.72 ? 3.0 : color.r > 0.2 && color.g < 0.03 ? 4.0 : 0.0;
  float own = fract(dot(instanceColor.rgb, vec3(37.7, 91.3, 53.9))); vCake = ${f(PAINT.CAKED[0])} + ${f(PAINT.CAKED[1] - PAINT.CAKED[0])} * own * own; }`;
export const PAINT_FRAG_PARS = '\nvarying vec3 vCarP, vCarE; varying vec4 vCabA; varying vec2 vCabB; varying float vPart, vCake, vBrake;';
// the dust: thick along the sills and behind the wheels, thin above the belt line; a speck here and there
export const PAINT_COLOUR = `
float carDust = 0.0; int carIs = int(vPart + 0.5);
if (carIs > 0) {
  float n = sin(vCarP.z * 2.9 + 1.1 * sin(vCarP.y * 4.1 + vCarP.x * 3.0)) * 0.5 + 0.5, m = sin(vCarP.z * 9.7 + vCarP.y * 6.3) * sin(vCarP.z * 5.9 - vCarP.y * 13.1 + 1.0) * 0.5 + 0.5;
  carDust = vCake * (1.0 - smoothstep(0.25, 1.05 + 0.25 * n, vCarP.y)) * (0.7 + 0.3 * m) * (carIs == 1 ? 1.0 : 0.3);
  if (carIs == 3) diffuseColor.rgb *= diffuseColor.b > 0.93 ? 1.0 : 0.06 + 0.12 * smoothstep(0.42, 0.5, abs(fract(vCarP.y * 14.0) - 0.5));   // (a dark hollow behind clear plastic, ribbed; the lenses in it are white)
  if (carIs == 4) diffuseColor.rgb *= 0.55 + 0.75 * smoothstep(0.32, 0.2, abs(fract(vCarP.y * 19.0) - 0.5));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${PAINT.DUST.join(', ')}), carDust);
}`;
const SEAT = (x, w, over, z, h) => `carBox(vCarP, d, vec3(${x} - ${f(w)}, vCabA.x - 1.0, ${z} - ${f(h)}), vec3(${x} + ${f(w)}, vCabA.x + ${f(over)}, ${z} + ${f(h)}), t)`;
const ROW = (z) => [-1, 1].map((s) => `${SEAT(f(s * PAINT.SEAT.X), PAINT.SEAT.W, PAINT.SEAT.OVER, z, PAINT.SEAT.THICK)} || ${SEAT(f(s * PAINT.SEAT.X), PAINT.REST.W, PAINT.REST.OVER, `(${z} - 0.03)`, PAINT.REST.THICK)}`).join(' || ');
export const PAINT_FUNCS = SKY_THERE_GLSL + `
#ifdef USE_FOG
// what stands round a car, in its lacquer: the ground, a dark line of trees and houses, the sky as it is
vec3 carRound(vec3 d) {
  float h = 0.07 + 0.05 * sin(d.x * 9.0 + 1.0) + 0.035 * sin(d.z * 17.0 + d.x * 5.0);
  float s = vCabA.y < 0.1 ? 0.3 : 0.03;   // (from further off all of it is soft)
  if (d.y > h + s) return skyThere(d, fogColor, fogColor * vec3(0.7, 0.85, 1.05));
  vec3 under = fogColor * mix(vec3(0.15, 0.15, 0.14), vec3(0.075, 0.09, 0.055), smoothstep(-0.16, -0.03, d.y)); if (d.y < h - s) return under;
  return mix(under, skyThere(d, fogColor, fogColor * vec3(0.7, 0.85, 1.05)), smoothstep(h - s, h + s, d.y));
}
bool carBox(vec3 o, vec3 d, vec3 lo, vec3 hi, float far) { vec3 a = (lo - o) / d, b = (hi - o) / d, m = min(a, b), n = max(a, b); return max(max(m.x, 0.0), max(m.y, m.z)) < min(min(n.x, far), min(n.y, n.z)); }
// what a dot of glass lets through: away, the way you look, in the world
vec3 carInside(vec3 away) {
  if (vCabA.y < 0.1) return fogColor * 0.02;
  vec3 d = -normalize(vCarE); d += (1.0 - step(vec3(1e-4), abs(d))) * 1e-4;
  vec3 e = (mix(vec3(-${f(PAINT.WIDE)}, vCabA.x - 0.03, vCabA.z), vec3(${f(PAINT.WIDE)}, vCabA.y, vCabA.w), step(vec3(0.0), d)) - vCarP) / d; float t = min(e.x, min(e.y, e.z));
  if (${ROW('vCabB.x')} || vCabB.y > -8.0 && (${ROW('vCabB.y')})) return fogColor * vec3(0.045, 0.045, 0.048);
  if (t <= 0.0 || e.y <= min(e.x, e.z) || e.x < e.z && abs(vCarP.z + d.z * t - vCabB.x - 0.05) < ${f(PAINT.POST)}) return fogColor * vec3(0.05, 0.05, 0.048) * (0.45 + 0.55 * smoothstep(vCabA.x - 0.1, vCabA.y, vCarP.y));   // (cloth and plastic, lit a little from above)
  return carRound(away) * vec3(0.4, 0.45, 0.43);
}
#endif
`;
export const PAINT_LIGHT = `
#ifdef USE_FOG
if (carIs > 0) {
  vec3 toEye = normalize(vViewPosition), rv = normalize((vec4(reflect(-toEye, normal), 0.0) * viewMatrix).xyz); float f1 = 1.0 - clamp(dot(normal, toEye), 0.0, 1.0), f2 = f1 * f1, fr = (carIs == 1 ? 0.045 + 0.75 * f2 * f2 * f1 : (carIs == 2 ? 0.07 : 0.1) + 0.7 * f2 * f2) * (1.0 - 0.85 * carDust);
  vec3 shown = carRound(rv); if (carIs == 2) outgoingLight = mix(carInside((vec4(-toEye, 0.0) * viewMatrix).xyz), outgoingLight, 0.12 + 0.6 * carDust);
  if (carIs == 4) outgoingLight += vBrake * diffuseColor.rgb * vec3(6.0, 1.5, 1.5);
  // (the sun itself, where it reaches: a spark that the bloom makes shine)
  float lit = smoothstep(0.05, 0.4, dot(reflectedLight.directDiffuse, vec3(1.0)) / (dot(diffuseColor.rgb, vec3(1.0)) + 0.02)), g = max(dot(rv, hazeSun.xyz), 0.0); g *= g; g *= g; g *= g; float g2 = g * g; g2 *= g2; g2 *= g2;
  outgoingLight = mix(outgoingLight, shown, fr) + lit * (1.0 - carDust) * vec3(1.0, 0.92, 0.78) * (0.05 * g * g + 7.0 * g2 * g2);
}
#endif`;
