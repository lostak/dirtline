// Fair-weather clouds with a body, ray marched while you ride. For every bit of sky a ray goes up through a deck of cloud and adds up what is in its
// way, and from each step another goes toward the sun to see how much of its light gets that far: lit tops, grey undersides, edges that shine against the
// sun, gaps with deeper cloud behind. Doing that for every pixel of every frame takes a big graphics card, but clouds change slowly: here the whole sky
// is marched into one round picture, a small tile a frame, and the sky's shader only reads it (one look a pixel). When the clouds have changed, or the
// sun has, the next picture is marched the same way and the old one fades into it. In between the picture goes along with the wind and with your ride, as a
// deck BASE m up does. (The way of doing it is Kickline's; the clouds are this game's own.)
// Where there is cloud is the same noise that lays the clouds' shade on the ground (src/cloudshade.js): the shade on the hill over there is that cloud's.
import * as THREE from '../vendor/three.module.min.js';
import { CLOUDS, CLOUD_NOISE_GLSL } from './cloudshade.js';

export const DECK = { BASE: CLOUDS.BASE, THICK: 780, THIN: 0.022, LIFT: 0.08, FROM: 0.0, FULL: 0.24, SHAPE: 1500, FINE: 400, RISE: 1.6, WIDTH: 420, ROUND: 8, LOW: 0.2 };   // m: how high the undersides are over you, how deep the deck; how much light a metre of cloud stops; LIFT: how the far ones crowd toward the horizon; noise over the edge of the shade where a cloud begins, and where it is at its thickest; m a repeat of the noises; m/s the billows; WIDTH, ROUND: how far round about, m, and at how many spots, there has to be cloud for one to grow high; LOW: how high the smallest gets, of the deck rise in it
export const MARCH = { SIZE: { low: 1024, medium: 1024, high: 1280 }, STEPS: { low: 48, medium: 56, high: 72 }, TILE: 64, EVERY: { low: 2, medium: 2, high: 2 }, FIRST: 5, HURRY: 3, AGE: 24, FAR: 220, TURN: 0.03, COVER: 0.02, SUDDEN: 0.25, FADE: 5, QUICK: 1.2, COVERS: 256, WIDE: 19000, LEAP: 120 };
// tiles: one every EVERY frames, FIRST a frame until there is a picture, HURRY after a sudden change; s and m (as the clouds see you go) and radians of sun before the next; s of fading; the picture of where there is cloud: its size and half its width in m; LEAP: farther than that in a frame nobody rides, m
export const RIM = 0.94;                   // how far out the picture is marched, of half its width: about 1.6 degrees over the horizon

/** From the deck (q: m to the side for each m up) to the picture, -1..1: round, as many dots a degree at the horizon as overhead */
export function toMap(x, y) { const k = 1 / (1 + Math.sqrt(1 + x * x + y * y)); return [x * k, y * k]; }
export function fromMap(x, y) { const k = 2 / (1 - x * x - y * y); return [x * k, y * k]; }
/** Where on the deck you look at in direction d, and how high (sine) you look for a spot on it */
export const deckOf = ([x, y, z]) => [x / (y + DECK.LIFT), z / (y + DECK.LIFT)];
export function upOf(x, y) { const k = x * x + y * y, L = DECK.LIFT; return (-L * k + Math.sqrt(1 + k * (1 - L * L))) / (1 + k); }
/** The tiles that have any sky in them, those in front of you first (yaw: the way you look; null: from the horizon up) */
export function tilesOf(size, yaw = null, tile = MARCH.TILE) {
  const n = Math.ceil(size / tile), out = [], fx = yaw == null ? 0 : -Math.sin(yaw), fz = yaw == null ? 0 : -Math.cos(yaw);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const near = (k) => { const a = k * tile / size * 2 - 1, b = Math.min(1, (k + 1) * tile / size * 2 - 1); return a > 0 ? a : b < 0 ? -b : 0; }; if (Math.hypot(near(i), near(j)) >= RIM) continue;
    const x = (i + 0.5) * tile / size * 2 - 1, y = (j + 0.5) * tile / size * 2 - 1, r = Math.hypot(x, y); out.push([i * tile, j * tile, yaw == null ? -r : (1 - (x * fx + y * fz) / (r || 1)) * 2 + Math.abs(r - 0.8)]);
  } return out.sort((a, b) => a[2] - b[2]);
}

/** How high a cloud grows at x, z (share of the deck), by how much cloud (cover(x, z), 0..1) there is there and round about: the shader's own sum (COVER, and body) */
export function growsTo(cover, x, z) { let m = cover(x, z); for (let i = 0; i < DECK.ROUND; i++) { const a = i * 2 * Math.PI / DECK.ROUND; m += cover(x + Math.cos(a) * DECK.WIDTH, z + Math.sin(a) * DECK.WIDTH); } m /= DECK.ROUND + 1; return DECK.LOW + (1 - DECK.LOW) * m * (2 - m); }

const F = (v) => v.toFixed(5), v2 = () => ({ value: new THREE.Vector2() }), blank = (d, Class = THREE.DataTexture, ...a) => { const t = new Class(d, ...a); t.needsUpdate = true; return t; };
/** What the sky's shader reads (src/clouds.js), and the stars'. volK: how much of a picture there is yet, how much of it is the second, and how much of it shows (none under a closed lid of cloud) */
export const VOL_U = { volA: { value: blank(new Uint8Array(4), THREE.DataTexture, 1, 1) }, volB: { value: blank(new Uint8Array(4), THREE.DataTexture, 1, 1) }, volAt: { value: new THREE.Vector4() }, volK: { value: new THREE.Vector3(0, 0, 1) } };
/** volume(d): rgb: r the sun's light that comes out of the cloud there, g the sky's; a: how much it hides (rgb times it already) */
export const VOLUME_GLSL = `uniform sampler2D volA; uniform sampler2D volB; uniform vec4 volAt; uniform vec3 volK;
vec2 volMap(vec2 q) { return q * (0.5 / (1.0 + sqrt(1.0 + dot(q, q)))) + 0.5; }
vec4 volume(vec3 d) { vec2 q = d.xz / (d.y + ${F(DECK.LIFT)}); vec4 a = volK.y < 1.0 ? textureLod(volA, volMap(q + volAt.xy), 0.0) : vec4(0.0); if (volK.y > 0.0) a = mix(a, textureLod(volB, volMap(q + volAt.zw), 0.0), volK.y); return a * volK.x; }`;

const COVER = `varying vec2 vQ; uniform vec2 at; uniform float edge; ${CLOUD_NOISE_GLSL}
float coverAt(vec2 p) { return smoothstep(edge + ${F(DECK.FROM)}, edge + ${F(DECK.FULL)}, cloudNoise(p / ${CLOUDS.SCALE.toFixed(1)})); }
void main() {                                                           // r: how much cloud; g: how high it grows, by how much there is round about: a small one on its own stays low and wide, and the tops are round
  vec2 p = at + vQ * ${F(MARCH.WIDE)}; float c = coverAt(p), m = c; for (int i = 0; i < ${DECK.ROUND}; i++) { float a = float(i) * ${F(2 * Math.PI / DECK.ROUND)}; m += coverAt(p + vec2(cos(a), sin(a)) * ${F(DECK.WIDTH)}); } m *= ${F(1 / (DECK.ROUND + 1))};
  gl_FragColor = vec4(c, m * (2.0 - m), 0.0, 1.0);
}`;
const FRAG = `precision highp sampler3D; varying vec2 vQ; uniform vec2 at; uniform sampler2D cover; uniform sampler3D billow; uniform vec3 sun; uniform float steps; uniform float rise;
float body(vec3 p, bool fine) {                                         // p: m, y over the undersides, xz from right over you
  float a = p.y * ${F(1 / DECK.THICK)}; if (a <= 0.0 || a >= 1.0) return 0.0;
  vec2 got = textureLod(cover, p.xz * ${F(0.5 / MARCH.WIDE)} + 0.5, 0.0).rg; float c = got.r; if (c <= 0.004) return 0.0;
  float tall = ${F(DECK.LOW)} + ${F(1 - DECK.LOW)} * got.g, h = a / tall; if (h >= 1.0) return 0.0;
  vec3 q = vec3(p.xz + at, p.y - rise).xzy;
  vec2 n = textureLod(billow, q * ${F(1 / DECK.SHAPE)}, 0.0).rg;
  float much = min(0.62 + 0.3 * c, c * 1.9) *  smoothstep(0.0, 0.2 / tall, h + 0.05) * (1.0 - h * h * h), s = n.r * (0.75 + 0.25 * h) + 0.25 * (1.0 - h) + much * 1.12 - 1.0;      // what sticks out of a level that is the lower the more cloud there is
  if (s <= 0.0) return 0.0; if (fine) s -= (1.0 - textureLod(billow, q * ${F(1 / DECK.FINE)}, 0.0).g) * 0.3 * (1.0 - smoothstep(0.0, 0.6, s));
  return clamp(s * 4.5, 0.0, 1.0);
}
void main() {
  float rr = dot(vQ, vQ); gl_FragColor = vec4(0.0); if (rr > ${F(RIM * RIM)}) return;
  vec2 lean = vQ * (2.0 / (1.0 - rr)); float N = floor(steps * (1.0 + min(1.5, length(lean) * 0.16))), dy = ${F(DECK.THICK)} / N, ds = dy * sqrt(1.0 + dot(lean, lean));
  float through = 1.0, lit = 0.0, sky = 0.0, j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 l = normalize(vec3(sun.x, max(sun.y, 0.12), sun.z));
  for (float i = 0.0; i < N; i += 1.0) {
    float y = (i + j) * dy; vec3 p = vec3(lean * (${F(DECK.BASE)} + y), y).xzy; float d = body(p, true); if (d <= 0.0) continue;
    float deep = 0.0, t = 24.0 + 22.0 * fract(j * 7.13 + i * 0.618), was = 0.0; for (int k = 0; k < 6; k++) { deep += body(p + l * (was + t * 0.5), false) * t; was += t; t *= 1.7; } deep *= ${F(DECK.THIN)};
    float got = through * (1.0 - exp(-d * ${F(DECK.THIN)} * ds));
    lit += got * (0.5 * exp(-deep) + 0.3 * exp(-deep * 0.22) + 0.2 * exp(-deep * 0.05)) * (1.0 - 0.4 * exp(-d * 4.0));       // (light that has gone about in it gets deeper than what comes straight)
    sky += got * (0.35 + 0.65 * smoothstep(0.0, 0.8, y * ${F(1 / DECK.THICK)})); through -= got; if (through < 0.015) { through = 0.0; break; }
  }
  gl_FragColor = vec4(lit, sky, 0.0, 1.0 - through);
}`;
const VERT = 'varying vec2 vQ; void main() { vQ = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export class CloudMarch {
  constructor() { this.tier = null; this.maps = null; this.shown = -1; this.next = -1; this.of = null; this.count = 0; this.marched = 0; this.noise = null; }
  /** the noise the billows are made of (src/cloudpaint.js paintBillow): from then on there are clouds */
  grow(px, n) { const t = this.noise = new THREE.Data3DTexture(px, n, n, n); t.format = THREE.RGFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; }
  build(tier) {
    const target = (s, format) => new THREE.WebGLRenderTarget(s, s, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format }), size = MARCH.SIZE[tier] || MARCH.SIZE.low;
    if (!this.mat) {
      const mat = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, vertexShader: VERT, fragmentShader, uniforms });
      this.where = target(MARCH.COVERS, THREE.RGFormat); this.at = v2(); this.wide = mat(COVER, { at: this.at, edge: { value: 1 } });
      this.mat = mat(FRAG, { at: v2(), cover: { value: this.where.texture }, billow: { value: this.noise }, sun: { value: new THREE.Vector3(0, 1, 0) }, steps: { value: 36 }, rise: { value: 0 } });
      this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.quad); this.cam = new THREE.Camera();
    }
    // (another tier: the pictures there are stay up until the first of the new size is done)
    this.tier = tier; this.size = size; this.next = -1; this.tiles = null; this.mat.uniforms.steps.value = MARCH.STEPS[tier] || MARCH.STEPS.low; this.make = () => target(size, THREE.RGBAFormat); this.maps ||= [null, null];
  }
  /** what the next picture is asked for: null while the one there is does. now: { x, z (where you are in the clouds' noise, m), sun, edge, time } */
  due(now) {
    const o = this.of; if (!o || o.size !== this.size) return 'first'; const turn = o.sun.angleTo(now.sun), far = Math.hypot(now.x - o.x, now.z - o.z);
    if (turn > MARCH.SUDDEN || Math.abs(now.edge - o.edge) > MARCH.COVER * 3 || far > DECK.BASE * 2) return 'sudden';
    return turn > MARCH.TURN || Math.abs(now.edge - o.edge) > MARCH.COVER || far > MARCH.FAR || now.time - o.time > MARCH.AGE ? 'on' : null;
  }
  /** Once a frame, before it is drawn. now: as above, with yaw (the way you look) and tier. -> true if anything was marched */
  tend(renderer, now, dt) {
    if (!this.noise) return false; if (now.tier !== this.tier) this.build(now.tier); const K = VOL_U.volK.value, V = VOL_U.volAt.value;
    if (this.shown >= 0) { const fade = this.quick ? MARCH.QUICK : MARCH.FADE; K.x = Math.min(1, K.x + dt / MARCH.QUICK); K.y += Math.sign(this.shown - K.y) * Math.min(Math.abs(this.shown - K.y), dt / fade); }
    // (gone in one LEAP, put down at another trail's start: the clouds over you come along. Seen from far off where it was marched the picture is all smeared. One half marched there is begun again here)
    const gx = now.x - (this.px ?? now.x), gz = now.z - (this.pz ?? now.z); this.px = now.x; this.pz = now.z;
    if (Math.hypot(gx, gz) > MARCH.LEAP) { this.next = -1; if (this.ats) for (const o of this.ats) if (o) { o.x += gx; o.z += gz; } }
    if (this.ats) for (const o of this.ats) if (o && Math.hypot(now.x - o.x, now.z - o.z) > DECK.BASE * 2) { o.x = now.x; o.z = now.z; }   // (nor may it run off its rim)
    if (this.ats) { const [a, b] = this.ats; if (a) { V.x = (now.x - a.x) / DECK.BASE; V.y = (now.z - a.z) / DECK.BASE; } if (b) { V.z = (now.x - b.x) / DECK.BASE; V.w = (now.z - b.z) / DECK.BASE; } }
    if (!this.ready) {
      if (this.ready === undefined) { this.ready = false; const was = renderer.getRenderTarget(), go = (m) => { this.quad.material = m; return renderer.compileAsync ? renderer.compileAsync(this.scene, this.cam) : null; }; renderer.setRenderTarget(this.where); const p = [go(this.wide), go(this.mat)]; renderer.setRenderTarget(was); Promise.all(p).then(() => { this.ready = true; }); }
      return false;
    }
    const was = renderer.getRenderTarget(), clear = renderer.autoClear;
    if (this.next < 0) {
      if (this.shown >= 0 && K.y !== this.shown) return false;            // (one still fades in: both are in use)
      const why = this.due(now); if (!why) return false; const k = this.next = this.shown === 0 ? 1 : 0, u = this.mat.uniforms; this.why = why; this.step = 0;
      if (!this.maps[k] || this.maps[k].width !== this.size) { if (this.maps[k]) this.maps[k].dispose(); this.maps[k] = this.make(); this.maps[k].scissorTest = true; }
      this.tiles = tilesOf(this.size, why === 'on' ? null : now.yaw); this.of = { x: now.x, z: now.z, sun: now.sun.clone(), edge: now.edge, time: now.time, size: this.size };
      this.at.value.set(now.x, now.z); this.wide.uniforms.edge.value = now.edge; const P = DECK.SHAPE * DECK.FINE / 10; u.at.value.set(((now.x % P) + P) % P, ((now.z % P) + P) % P); u.sun.value.copy(now.sun); u.rise.value = (now.time * DECK.RISE) % P;
      this.quad.material = this.wide; renderer.autoClear = false; renderer.setRenderTarget(this.where); renderer.render(this.scene, this.cam); renderer.setRenderTarget(was); renderer.autoClear = clear; return true;
    }
    const every = MARCH.EVERY[this.tier] || 1, n = this.why === 'first' ? MARCH.FIRST : this.why === 'sudden' ? MARCH.HURRY : ++this.count % every ? 0 : 1; if (!n) return false;
    const t = this.maps[this.next]; this.quad.material = this.mat; renderer.autoClear = false;
    for (let i = 0; i < n && this.step < this.tiles.length; i++) { const q = this.tiles[this.step++]; t.scissor.set(q[0], q[1], MARCH.TILE, MARCH.TILE); renderer.setRenderTarget(t); renderer.render(this.scene, this.cam); this.marched++; }
    renderer.setRenderTarget(was); renderer.autoClear = clear;
    if (this.step >= this.tiles.length) {
      const k = this.next; VOL_U[k ? 'volB' : 'volA'].value = t.texture; (this.ats ||= [null, null])[k] = { x: this.of.x, z: this.of.z }; if (this.shown < 0) { K.x = 0; K.y = k; } this.quick = this.why !== 'on'; this.shown = k; this.next = -1;
    }
    return true;
  }
  /** the graphics card lost what was marched: again from the start */
  lost() { this.shown = this.next = -1; this.of = this.ats = null; this.ready = undefined; VOL_U.volK.value.x = VOL_U.volK.value.y = 0; }
}
