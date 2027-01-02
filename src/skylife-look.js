// Draws what src/skylife.js works out: paragliders (one draw call for all of them), shooting stars in the far sky behind the mountains, and the rainbow.
// Fetched once you ride. Nothing of it is drawn, or costs anything, while there is nothing of it in the sky.
import * as THREE from '../vendor/three.module.min.js';
import { GLIDE, GLIDE_LIGHT, flown, flight, gliderAt, slotAt, METEOR, showersAt, meteorIn, streakOf, BOW, bowNow } from './skylife.js';

// a wing: 10 m from tip to tip as it hangs in its arc, 2.5 m front to back in the middle, and the pilot sitting 6.9 m under it. part: 0 the cloth, 1 its second colour, 2 the harness, 3 the pilot
const WING = { HALF: 62 * Math.PI / 180, R: 5.66, CHORD: 2.5, CELLS: 14, HANG: 6.9 };
const CLOTH = [['#d8322a', '#f4efe2'], ['#f2c21c', '#22409a'], ['#1f8fd6', '#f5f2ea'], ['#f07a1c', '#2b2d33'], ['#38a84a', '#f0e04a'], ['#e8e6df', '#c4243c'], ['#7a3fa8', '#f2b632'], ['#14a3a0', '#f3f1ea']];
export function wingGeometry() {
  const pos = [], part = [], idx = [], { HALF, R, CHORD, CELLS, HANG } = WING, cut = [[0.5, 0], [0.2, 0.15], [-0.5, 0.02], [0.05, -0.05]];   // (its section: nose, top, tail, belly, in shares of the chord; forward is -z)
  for (let i = 0; i < CELLS; i++) {
    const o = pos.length / 3, band = Math.abs(i - (CELLS - 1) / 2), two = band > 5 || (band > 1 && band < 3) ? 1 : 0;
    for (const e of [i, i + 1]) { const s = e / CELLS * 2 - 1, a = s * HALF, c = CHORD * Math.sqrt(1 - (0.94 * s) ** 2), x = Math.sin(a) * R, y = HANG - R + Math.cos(a) * R; for (const [f, u] of cut) { pos.push(x + Math.sin(a) * u * c, y + Math.cos(a) * u * c, -f * c - 0.2 * (1 - s * s)); part.push(two); } }
    for (let q = 0; q < 4; q++) { const a = o + q, b = o + (q + 1) % 4; idx.push(a, a + 4, b, b, a + 4, b + 4); }
  }
  const blob = (x, y, z, w, h, l, p) => { const g = new THREE.IcosahedronGeometry(1, 0), P = g.attributes.position, o = pos.length / 3; for (let i = 0; i < P.count; i++) { pos.push(x + P.getX(i) * w, y + P.getY(i) * h, z + P.getZ(i) * l); part.push(p); idx.push(o + i); } };
  blob(0, 0, 0.1, 0.27, 0.3, 0.42, 2); blob(0, 0.42, 0.12, 0.2, 0.34, 0.17, 3); blob(0, 0.84, 0.08, 0.13, 0.15, 0.15, 2); blob(0, -0.05, -0.62, 0.17, 0.1, 0.5, 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function wings() {
  const g = wingGeometry(), N = GLIDE.SLOTS; for (const n of ['clothA', 'clothB']) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3));
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, color: '#ffffff' });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float part; attribute vec3 clothA; attribute vec3 clothB; varying vec4 vCloth;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth = part < 0.5 ? vec4(clothA, 1.0) : part < 1.5 ? vec4(clothB, 1.0) : part < 2.5 ? vec4(0.02, 0.022, 0.03, 0.0) : vec4(0.1, 0.12, 0.16, 0.0);');
    // (the sun shines through the cloth: seen from under it, it glows in its own colour)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vCloth;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vCloth.rgb;')
      .replace('#include <opaque_fragment>', '#if NUM_DIR_LIGHTS > 0\n  outgoingLight += vCloth.rgb * directionalLights[0].color * (0.13 * vCloth.a);\n#endif\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'paraglider'; const o = new THREE.InstancedMesh(g, m, N); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; o.visible = false; o.count = 0; o.name = 'paragliders'; return o;
}

function streak() {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
  const m = new THREE.ShaderMaterial({ uniforms: { head: { value: new THREE.Vector3() }, tail: { value: new THREE.Vector3() }, k: { value: 0 }, wide: { value: new THREE.Vector2() } }, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec3 head; uniform vec3 tail; uniform vec2 wide; varying vec2 vAt;
      void main() {
        vec4 a = projectionMatrix * viewMatrix * vec4(tail, 0.0), b = projectionMatrix * viewMatrix * vec4(head, 0.0); vAt = position.xy;
        if (a.w < 0.05 || b.w < 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec2 p = a.xy / a.w, q = b.xy / b.w, d = (q - p) / wide; d = length(d) > 0.0 ? normalize(d) : vec2(1.0, 0.0);
        vec2 at = mix(p, q, position.x) + (vec2(-d.y, d.x) * position.y + d * (position.x * 2.0 - 1.0)) * wide; gl_Position = vec4(at, 1.0, 1.0); }`,
    fragmentShader: `uniform float k; varying vec2 vAt;
      void main() { float e = 1.0 - vAt.y * vAt.y, a = vAt.x * vAt.x * e * k; gl_FragColor = vec4(mix(vec3(0.55, 0.8, 1.0), vec3(1.0, 0.97, 0.9), vAt.x) * (a * 1.7), 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
      }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.visible = false; o.renderOrder = 2; o.name = 'meteor'; return o;
}

const BOW_IN = 36, BOW_OUT = 56, BOW_AT = 2600;   // degrees round the point opposite the sun that are drawn; m: the rain it stands in
function bow() {
  const g = new THREE.RingGeometry(Math.tan(BOW_IN * Math.PI / 180), Math.tan(BOW_OUT * Math.PI / 180), 96, 1), f = (v) => v.toFixed(3);
  const m = new THREE.ShaderMaterial({ uniforms: { k: { value: 0 }, tint: { value: new THREE.Color() } }, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
    vertexShader: 'varying vec2 vAt; varying float vUp; void main() { vAt = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vUp = normalize(w.xyz - cameraPosition).y; gl_Position = projectionMatrix * viewMatrix * w; }',
    // f: 0 violet .. 1 red, blurred by the sun's own half degree and the drops' sizes
    fragmentShader: `uniform float k; uniform vec3 tint; varying vec2 vAt; varying float vUp;
      vec3 band(float f) { vec3 c = exp(-pow((vec3(f) - vec3(0.82, 0.52, 0.17)) / vec3(0.27, 0.26, 0.22), vec3(2.0))); c.r += 0.3 * exp(-pow((f - 0.02) / 0.16, 2.0)); return c; }
      void main() {
        float r = degrees(atan(length(vAt))), one = (r - ${f(BOW.MAIN[0])}) / ${f(BOW.MAIN[1] - BOW.MAIN[0])}, two = (r - ${f(BOW.TWO[0])}) / ${f(BOW.TWO[1] - BOW.TWO[0])};
        float foot = smoothstep(-0.06, 0.02, vUp) * k, fade = 0.72 + 0.28 * sin(atan(vAt.y, vAt.x) * 2.0 + 0.7);
        vec3 c = band(one) * 0.16 + band(two) * ${f(0.16 * BOW.FAINT)} + 0.03 * smoothstep(${f(BOW.MAIN[0] + 0.4)}, ${f(BOW.MAIN[0] - 1.2)}, r) * smoothstep(${f(BOW_IN)}, ${f(BOW_IN + 3.2)}, r);
        float dark = 0.05 * smoothstep(${f(BOW.MAIN[1])}, ${f(BOW.MAIN[1] + 1)}, r) * smoothstep(${f(BOW.TWO[1])}, ${f(BOW.TWO[1] - 1)}, r);
        gl_FragColor = vec4(c * tint * (foot * fade), 1.0 - dark * foot); }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.visible = false; o.renderOrder = 2; o.name = 'rainbow'; return o;
}

export class SkyLife {
  constructor(scene, farScene) {
    this.scene = scene; this.farScene = farScene; this.wings = wings(); this.streak = streak(); this.nearStreak = new THREE.Mesh(this.streak.geometry, this.streak.material); this.nearStreak.frustumCulled = this.nearStreak.visible = false; this.nearStreak.renderOrder = 2; this.bow = bow(); scene.add(this.wings, this.bow, this.nearStreak); farScene.add(this.streak);   // (the near one: for when the far view isn't drawn)
    this.plans = new Map(); this.show = []; this.rain = Infinity; this.sky = null; this.met = null; this.O = new THREE.Object3D(); this.O.rotation.order = 'YXZ'; this.C = new THREE.Color(); this.V = new THREE.Vector3();
  }
  // e: { dt, secs (the clock everybody shares), key, lat, lon, light (its name), sun (toward it), sunColor, eye, ground(x, z), raining, much: 0 .. 1 how lively the setting has it, ms: the time the night sky shows, size: [w, h] px it is drawn at, far: is the far view drawn? }
  update(e) { this.glide(e); this.meteors(e); this.rainbow(e); }
  glide(e) {
    const share = e.much > 0 ? flown(e.lat, e.lon) * (GLIDE_LIGHT[e.light] || 0) * e.much : 0; let n = 0, asked = false; this.show.length = 0;
    if (share > 0) for (let k = 0; k < GLIDE.SLOTS; k++) {
      const s = slotAt(e.key, k, e.secs, share); if (!s) { this.plans.delete(k); continue; } let F = this.plans.get(k);
      if (!F || F.n !== s[0] || F.key !== e.key) { if (asked || this.wait > e.secs) continue; asked = true; F = flight(e.key, k, s[0], e.ground); if (!F) { this.plans.delete(k); this.wait = e.secs + 3; continue; } this.plans.set(k, F); }   // (one a frame is worked out; the land isn't there yet: again in a while)
      const g = gliderAt(F, s[1]); if (!g || g.k < 0.01) continue; this.show.push(g);
      const O = this.O; O.position.set(g.x, g.y, g.z); O.rotation.set(0, g.yaw, -g.bank); O.scale.setScalar(g.k); O.updateMatrix(); this.wings.setMatrixAt(n, O.matrix);
      const c = CLOTH[(k * 3 + s[0]) % CLOTH.length], A = this.wings.geometry.attributes; A.clothA.setXYZ(n, ...this.C.set(c[0]).toArray()); A.clothB.setXYZ(n, ...this.C.set(c[1]).toArray()); A.clothA.needsUpdate = A.clothB.needsUpdate = true; n++;
    }
    this.wings.count = n; this.wings.visible = n > 0; if (n) this.wings.instanceMatrix.needsUpdate = true;
  }
  meteors(e) {
    this.streak.visible = this.nearStreak.visible = false; if (e.light !== 'night') { this.met = null; return; }
    if (!this.sky || this.sky.key !== e.key || Math.abs(e.ms - this.sky.ms) > 6e5) this.sky = { key: e.key, ms: e.ms, showers: showersAt(e.lat, e.lon, e.ms) };
    const n = Math.floor(e.secs / METEOR.SLOT); if (!this.met || this.met.n !== n || this.met.key !== e.key) this.met = { n, key: e.key, m: meteorIn(e.key, n, this.sky.showers) };
    const s = this.met.m && streakOf(this.met.m, e.secs - this.met.m.at); if (!s || s.k < 0.01) return; const U = this.streak.material.uniforms, w = Math.max(1.3, e.size[1] / 700); U.head.value.set(...s.head); U.tail.value.set(...s.tail); U.k.value = s.k; U.wide.value.set(2 * w / e.size[0], 2 * w / e.size[1]); (e.far ? this.streak : this.nearStreak).visible = true;
  }
  rainbow(e) {
    this.rain = e.raining ? 0 : this.rain + e.dt; const k = e.raining ? 0 : bowNow({ light: e.light, since: this.rain, sunUp: e.sun.y, key: e.key, secs: e.secs }), o = this.bow; o.visible = k > 0.005; if (!o.visible) return;
    o.position.copy(e.eye).addScaledVector(e.sun, -BOW_AT); o.scale.setScalar(BOW_AT); o.lookAt(e.eye); o.material.uniforms.k.value = k; o.material.uniforms.tint.value.copy(e.sunColor);
  }
  // another mountain: it hasn't rained here
  leave() { this.rain = Infinity; this.plans.clear(); this.met = null; this.wings.visible = this.streak.visible = this.nearStreak.visible = this.bow.visible = false; }
}
