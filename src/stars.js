// The night sky's real stars: the 8404 brightest (Yale Bright Star Catalogue, data/stars.bin, scripts/bake-stars.mjs), turned to
// where they stand over the park, so the constellations are the ones you would see there. Live shows this very moment; the
// Night setting shows tonight at half past ten. Drawn as points, one small round dot each, whatever the screen's resolution.
import * as THREE from '../vendor/three.module.min.js';
import { MOON } from './night.js';
import { CLOUD_U, HEAP_GLSL, SKYC } from './clouds.js';

const rad = Math.PI / 180, f = (v) => v.toFixed(4);
export const FAINT = 6.5;   // magnitude: about the faintest you see from a really dark place
export const STARP = {
  FADE: [0, 0.16],       // height (sine) over which stars come out of the haze above the horizon
  EYE: 0.36,                // the eye makes less of a difference in brightness: 100 times the light looks about 5 times as bright
  GLOW: 2,
  SIZE: [1.6, 0.8, 4],     // a dot's width in css pixels: the least, more for each step of brightness, the most
  MILKY: { POLE: [192.859, 27.128], CORE: [266.417, -28.936], W: 0.2, I: 0.05 },   // the Milky Way: where its pole and its bright middle are (right ascension, declination)
};
// stars: [{ ra, dec (degrees), mag, kelvin }] -> bytes, and back to { dir: unit vectors, mag, tint } arrays
export function packStars(stars) {
  const v = new DataView(new ArrayBuffer(stars.length * 6));
  stars.forEach((s, i) => { v.setUint16(i * 6, Math.round(s.ra / 360 * 65536) % 65536); v.setInt16(i * 6 + 2, Math.round(s.dec / 90 * 32767)); v.setUint8(i * 6 + 4, Math.round((s.mag + 2) * 30)); v.setUint8(i * 6 + 5, Math.round(Math.min(255, s.kelvin / 100))); });
  return new Uint8Array(v.buffer);
}
export const equatorial = (ra, dec) => [Math.cos(dec * rad) * Math.cos(ra * rad), Math.cos(dec * rad) * Math.sin(ra * rad), Math.sin(dec * rad)];
export function unpackStars(buf) {
  const v = new DataView(buf), n = v.byteLength / 6 | 0, dir = new Float32Array(n * 3), look = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { dir.set(equatorial(v.getUint16(i * 6) / 65536 * 360, v.getInt16(i * 6 + 2) / 32767 * 90), i * 3); look[i * 2] = v.getUint8(i * 6 + 4) / 30 - 2; look[i * 2 + 1] = v.getUint8(i * 6 + 5) * 100; }
  return { n, dir, look };
}
// how bright a star of a magnitude looks (1: magnitude 2, the Plough's)
export const seen = (mag) => 10 ** (-0.4 * (mag - 2) * STARP.EYE);
// The turn from the stars' own directions to the world's (x east, y up, z south) at (lat, lon), time t (ms UTC): rows of a 3 x 3
export function skyTurn(lat, lon, t) {
  const n = t / 86400000 + 2440587.5 - 2451545.0, s = ((18.697374558 + 24.06570982441908 * n) % 24 + lon / 15) * 15 * rad, p = lat * rad, S = Math.sin(s), C = Math.cos(s), P = Math.sin(p), Q = Math.cos(p);
  return [[-S, C, 0], [Q * C, Q * S, P], [P * C, P * S, -Q]];
}
export const turned = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
// tonight at half past ten by the sun, at a longitude
export function tonight(lon, now = Date.now()) { const day = 86400000, off = lon / 360 * day; return Math.floor((now + off) / day) * day + 22.5 * 3600000 - off; }

// the Milky Way, for the sky's shader; JS twin: milky()
export const MILKY_U = { milkyPole: { value: new THREE.Vector3(0.21, 0.81, -0.55).normalize() }, milkyCore: { value: new THREE.Vector3(0, 0, 1) } };
export const MILKY_GLSL = `
uniform vec3 milkyPole; uniform vec3 milkyCore;
float milkyWay( vec3 d ) {
  float k = dot( d, milkyPole );
  return exp( - k * k / ${f(STARP.MILKY.W ** 2)} ) * smoothstep( 0.0, 0.35, d.y ) * ${f(STARP.MILKY.I)} * ( 1.0 + 0.6 * dot( d, milkyCore ) );
}
`;

const U = { turn: { value: new THREE.Matrix3() }, level: { value: 0 }, ratio: { value: 1 }, moon: { value: new THREE.Vector3() }, dome: { value: new THREE.Vector3() }, cloud: { value: 0 }, time: { value: 0 }, post: { value: 0 } };
const material = new THREE.ShaderMaterial({
  uniforms: { ...U, tPuff: CLOUD_U.tPuff, skyIn: CLOUD_U.skyIn }, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
  vertexShader: `uniform mat3 turn; uniform vec3 dome; uniform float level; uniform float ratio; uniform vec3 moon; uniform float cloud; uniform float time; uniform sampler2D tPuff; uniform float skyIn; attribute vec2 look; varying vec3 vTint;${HEAP_GLSL}
    void main() {
      vec3 d = turn * position;
      float b = pow(10.0, ${f(-0.4 * STARP.EYE)} * (look.x - 2.0)), show = level * smoothstep(${STARP.FADE.map(f).join(', ')}, d.y);
      // none before the moon, or the clouds' heaps
      vec2 uv = heapAt(d, cloud, time);
      if (show > 0.0 && uv.y < 1.0) show *= 1.0 - textureLod(tPuff, uv, 0.0).a * (1.0 - smoothstep(${SKYC.DECK.map(f).join(', ')}, cloud)) * skyIn;
      show *= step(dot(d, moon), ${Math.cos(MOON.R * 1.05).toFixed(7)});
      // it twinkles, the lower the more
      float w = position.x * 91.7 + position.y * 57.3; show *= 1.0 - 0.3 * (1.0 - d.y * 0.6) * (0.5 + 0.5 * sin(time * (3.0 + 5.0 * fract(w)) + w * 40.0));
      // red and orange below 5,000 K, white at 6,500, blue above
      float k = look.y; vec3 tint = k < 6500.0 ? mix(vec3(1.0, 0.72, 0.5), vec3(1.0, 0.98, 0.95), clamp((k - 3000.0) / 3500.0, 0.0, 1.0)) : mix(vec3(1.0, 0.98, 0.95), vec3(0.72, 0.83, 1.0), clamp((k - 6500.0) / 8000.0, 0.0, 1.0));
      vTint = tint * min(${f(STARP.GLOW)} * b, 1.7) * show;
      // (never under two of the screen's pixels: a smaller one flickers as you ride)
      gl_PointSize = max(2.0, ratio * min(${f(STARP.SIZE[2])}, ${f(STARP.SIZE[0])} + ${f(STARP.SIZE[1])} * b));
      gl_Position = projectionMatrix * viewMatrix * vec4(dome + d * 50000.0, 1.0); gl_Position.z = gl_Position.w;
      if (show < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }`,
  fragmentShader: `uniform float post; varying vec3 vTint;
    void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; vec3 c = vTint * exp(-dot(q, q) * 1.8) * step(dot(q, q), 1.0); gl_FragColor = vec4(post > 0.5 ? pow(c, vec3(2.2)) : c, 1.0); }`,
});
const none = new THREE.BufferGeometry(), all = []; let asked = null;
// the stars, for a scene that the sky is drawn in (all share one set)
export function starsFor(scene) { const p = new THREE.Points(none, material); p.name = 'stars'; p.frustumCulled = false; p.renderOrder = -1; p.visible = false; p.matrixAutoUpdate = false; all.push(p); scene.add(p); return p; }
// Sent for the first night there is
export function loadStars(url = 'data/stars.bin') {
  return asked ||= fetch(url).then((r) => { if (!r.ok) throw new Error(`stars ${r.status}`); return r.arrayBuffer(); }).then((b) => {
    const s = unpackStars(b), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(s.dir, 3)); g.setAttribute('look', new THREE.BufferAttribute(s.look, 2)); for (const p of all) p.geometry = g; return s;
  }).catch(() => { asked = null; });
}
// the sky's uniforms, and where its dome stands -> the stars' (level 0: day, no stars drawn at all)
export function showStars(sky, dome, moon, ratio) {
  U.level.value = sky.stars.value; const on = U.level.value > 0; for (const p of all) p.visible = on && p.geometry !== none; if (!on) return;
  if (!asked) loadStars(); U.moon.value.copy(moon); U.dome.value.copy(dome); U.cloud.value = sky.cloud.value; U.time.value = sky.time.value; U.post.value = sky.post.value; U.ratio.value = ratio;
}
export function turnStars(lat, lon, t) {
  const m = skyTurn(lat, lon, t); U.turn.value.set(...m.flat()); const { POLE, CORE } = STARP.MILKY;
  MILKY_U.milkyPole.value.set(...turned(m, equatorial(...POLE))); MILKY_U.milkyCore.value.set(...turned(m, equatorial(...CORE)));
}
export { U as STAR_U };
