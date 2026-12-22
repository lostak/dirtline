// Dust: a small pool of particles kicked up by skids, landings and crashes.
import { SOIL_U } from './soil.js';
import * as THREE from '../vendor/three.module.min.js';

export class Dust {
  constructor(scene, n = 160) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.life = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.grav = 0.6; this.decay = 0.9; this.up = 1; this.kind = null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { color: { value: new THREE.Color('#b59873') }, scale: { value: 300 }, level: { value: 1 }, soil: SOIL_U },
      vertexShader: 'attribute float alpha; varying float vA; uniform float scale; void main(){ vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = scale * (0.4 + (1.0 - alpha) * 1.4) / -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 color, soil; uniform float level; varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard; gl_FragColor = vec4(min(color * soil, vec3(1.0)) * level, vA * (1.0 - d * 2.0) * 0.55); }',
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  // k: { color, grav, life } (src/rain.js DUST or MUD): dry trails puff dust; wet ones flick mud that drops fast
  setKind(k) {
    if (this.kind === k) return;
    this.kind = k; this.grav = k.grav; this.decay = k.life; this.up = k.up; this.points.material.uniforms.color.value.set(k.color);
  }
  // how much light there is to see it by (1 by day; the scene's light level at night: no glowing dust in the dark)
  setLevel(l) { this.points.material.uniforms.level.value = l; }
  emit(x, y, z, count, spread = 1, up = 1) {
    for (let k = 0; k < count; k++) {
      const i = this.i; this.i = (this.i + 1) % this.n;
      this.pos[i * 3] = x + (Math.random() - 0.5) * 0.4; this.pos[i * 3 + 1] = y + 0.1; this.pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.4;
      this.vel[i * 3] = (Math.random() - 0.5) * 2 * spread; this.vel[i * 3 + 1] = Math.random() * 1.5 * up * this.up; this.vel[i * 3 + 2] = (Math.random() - 0.5) * 2 * spread;
      this.life[i] = 1;
    }
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt * this.decay;
      this.vel[i * 3 + 1] -= dt * this.grav;
      const k = Math.exp(-dt * 1.5);
      this.vel[i * 3] *= k; this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.alpha[i] = Math.max(0, this.life[i]);
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.alpha.needsUpdate = true;
  }
}

// Tyre tracks: a faint line behind the rear wheel wherever you ride, dark streaks where you skid.
// One ring buffer of flat quads in a single draw call; marks fade out over `fade` seconds.
// pressed, damp soil: darker than any trail (the ribbon's darkest is #5c4633, a jump JUMP.COLOR in src/world.js)
export const TRACK = [0.06, 0.038, 0.022];
export class Tracks {
  constructor(scene, n = 600, fade = 30) {
    this.n = n; this.i = 0; this.fade = fade; this.last = null; this.t = 0; this.base = 0.16;
    this.pos = new Float32Array(n * 4 * 3); this.col = new Float32Array(n * 4 * 4);
    this.born = new Float32Array(n).fill(-1e9); this.strength = new Float32Array(n);
    const idx = new Uint32Array(n * 6);
    for (let k = 0; k < n; k++) idx.set([k * 4, k * 4 + 2, k * 4 + 1, k * 4 + 1, k * 4 + 2, k * 4 + 3], k * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
    // lit like the ground it's pressed into (an unlit mark glows at dusk and in the rain)
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(n * 4 * 3).map((_, i) => (i % 3 === 1 ? 127 : 0)), 3, true));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
    scene.add(this.mesh);
  }
  reset() { this.born.fill(-1e9); this.col.fill(0); this.last = null; this.mesh.geometry.attributes.color.needsUpdate = true; }
  // x,z: rear contact patch; h(x,z): ground height there; s: 0..1 mark strength (skid = 1)
  lay(x, z, h, s, width = 0.09) {
    const L = this.last;
    if (!L || Math.hypot(x - L.x, z - L.z) > 3) { this.last = { x, z }; return; }   // first point or a teleport/jump
    const d = Math.hypot(x - L.x, z - L.z);
    if (d < 0.35) return;
    const nx = -(z - L.z) / d, nz = (x - L.x) / d, w = width * (1 + s * 0.6);
    const k = this.i; this.i = (this.i + 1) % this.n;
    const P = [[L.x + nx * w, L.z + nz * w], [L.x - nx * w, L.z - nz * w], [x + nx * w, z + nz * w], [x - nx * w, z - nz * w]];
    P.forEach(([px, pz], j) => this.pos.set([px, h(px, pz) + 0.13, pz], (k * 4 + j) * 3));
    this.born[k] = this.t; this.strength[k] = s;
    this.last = { x, z };
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
  lift() { this.last = null; }
  // wet ground: tyres cut deeper, darker ruts that last longer
  setWet(w) { this.base = 0.16 + 0.22 * w; this.fade = 30 + 60 * w; }
  update(dt) {
    this.t += dt;
    if ((this.tick = (this.tick || 0) + dt) < 0.25 && this.lastI === this.i) return;   // fades are slow: refresh 4x a second
    this.tick = 0; this.lastI = this.i;
    for (let k = 0; k < this.n; k++) {
      const age = this.t - this.born[k];
      const a = age > this.fade ? 0 : (this.base + this.strength[k] * 0.42) * (1 - age / this.fade);
      for (let j = 0; j < 4; j++) this.col.set([...TRACK, a], (k * 4 + j) * 4);
    }
    this.mesh.geometry.attributes.color.needsUpdate = true;
  }
}
