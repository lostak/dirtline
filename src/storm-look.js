// Draws the lightning of a storm (src/storm.js): the bolt where it strikes, behind the mountains that stand before it, thinner than a pixel never, and
// the cloud lit up round its top. Fetched only when a storm comes. The light it throws on the land is the picture's own exposure (src/main.js).
import * as THREE from '../vendor/three.module.min.js';
import { STORM, boltWay, flashOf } from './storm.js';

export const LOOKS = { CORE: 0.0016, GLOW: 11, HALO: 1700, AIR: 5200, TINT: '#cfdcff' };   // rad: half as wide as it is seen; its glow, so many times wider; m: the lit cloud; how far off half of it is lost in the rain
// its ribbons: across to the side it is seen from, each point twice; aside: -1 .. 1
export function boltGeometry(seed, d, h) {
  const pos = [], side = [], idx = []; for (const { pts, w } of boltWay(seed, h)) for (const [wide, glow] of [[1, 0], [LOOKS.GLOW, 1]]) {
    const o = pos.length / 3, half = d * LOOKS.CORE * w * wide; pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
      for (const s of [-1, 1]) { pos.push(p[0] + nx * half * s, p[1] + ny * half * s, glow ? -2 : 0); side.push(s, glow, w); } if (i) idx.push(o + 2 * i - 2, o + 2 * i - 1, o + 2 * i, o + 2 * i, o + 2 * i - 1, o + 2 * i + 1);
    });
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('side', new THREE.Float32BufferAttribute(side, 3)); g.setIndex(idx); return g;
}
export class Lightning {
  constructor(scene) {
    this.scene = scene; this.on = null; const U = this.uniforms = { k: { value: 0 }, tint: { value: new THREE.Color(LOOKS.TINT) } };
    const look = (vertex, body) => new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, vertexShader: vertex,
      fragmentShader: `uniform float k; uniform vec3 tint; varying vec3 vS;\nvoid main() { ${body} gl_FragColor = vec4(mix(tint, vec3(1.0), v) * v, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
    this.bolt = new THREE.Mesh(new THREE.BufferGeometry(), look('attribute vec3 side; varying vec3 vS; void main() { vS = side; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      'float e = 1.0 - abs(vS.x), v = k * vS.z * (vS.y > 0.5 ? 0.3 * e * e * e : 2.4 * smoothstep(0.0, 0.5, e));'));
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 1.1), look('varying vec3 vS; void main() { vS = vec3(uv * 2.0 - 1.0, 0.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      'float e = max(0.0, 1.0 - length(vS.xy)), v = 0.55 * k * e * e;'));
    for (const m of [this.bolt, this.halo]) { m.visible = false; m.frustumCulled = false; m.renderOrder = 3; scene.add(m); }
  }
  // s: the strike that is seen (or null), age: s since; eye: the camera; ground(x, z): how high the land is there; calm: how much of it is shown
  update(s, age, eye, ground, calm = 1) {
    if (!s || !(age < STORM.LASTS)) { this.bolt.visible = this.halo.visible = false; return; }
    const X = s.x - eye.x, Z = s.z - eye.z, d = Math.hypot(X, Z);
    if (this.on !== s.seed) {
      this.on = s.seed; const y = ground(s.x, s.z), foot = Number.isFinite(y) ? y : eye.y - 300, h = Math.max(900, eye.y + STORM.TOP * 0.8 - foot), g = boltGeometry(s.seed, d, h); this.bolt.geometry.dispose(); this.bolt.geometry = g;
      this.bolt.position.set(s.x, foot, s.z); this.halo.position.set(s.x, foot + h * 0.95, s.z); this.halo.scale.setScalar(LOOKS.HALO); this.bolt.rotation.y = this.halo.rotation.y = Math.atan2(-X, -Z);
    }
    this.uniforms.k.value = flashOf(s, age) * calm * 0.5 ** (d / LOOKS.AIR); this.bolt.visible = this.halo.visible = this.uniforms.k.value > 0.004;
  }
  dispose() { for (const m of [this.bolt, this.halo]) { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); } }
}
