// Night riding. After dark the land is lit by the real moon (where it is over the spot you ride, and how full it is:
// a full moon throws blue light and shadows, a new moon leaves only starlight), the sky fills with stars, and the
// rider's helmet lamp lights the trail ahead. Other riders carry a lamp and a red tail light too.
// moonPosition: the Astronomical Almanac's low-precision lunar series (~0.3 degree), seen from the ground (the
// Earth's radius shifts the moon by up to a degree: parallax). Checked against solar eclipses, when the sun and the
// moon line up to a fraction of a degree. The lamp and the stars have JS twins of their shader maths (tested).
import * as THREE from '../vendor/three.module.min.js';

const rad = Math.PI / 180, sin = (d) => Math.sin(d * rad), cos = (d) => Math.cos(d * rad);

// the moon's height and bearing (degrees; 0 north, 90 east) at (lat, lon), time t (ms UTC), and how much of its
// face is lit (0 new .. 1 full); elong: degrees between the sun and the moon
export function moonPosition(lat, lon, t) {
  const n = t / 86400000 + 2440587.5 - 2451545.0, T = n / 36525;
  const lam = 218.32 + 481267.881 * T + 6.29 * sin(135.0 + 477198.87 * T) - 1.27 * sin(259.3 - 413335.36 * T) + 0.66 * sin(235.7 + 890534.22 * T)
    + 0.21 * sin(269.9 + 954397.74 * T) - 0.19 * sin(357.5 + 35999.05 * T) - 0.11 * sin(186.5 + 966404.03 * T);
  const bet = 5.13 * sin(93.3 + 483202.02 * T) + 0.28 * sin(228.2 + 960400.89 * T) - 0.28 * sin(318.3 + 6003.15 * T) - 0.17 * sin(217.6 - 407332.21 * T);
  const par = 0.9508 + 0.0518 * cos(135.0 + 477198.87 * T) + 0.0095 * cos(259.3 - 413335.36 * T) + 0.0078 * cos(235.7 + 890534.22 * T) + 0.0028 * cos(269.9 + 954397.74 * T);
  const eps = 23.439 - 0.0130 * T;
  const l = cos(bet) * cos(lam), m = cos(eps) * cos(bet) * sin(lam) - sin(eps) * sin(bet), k = sin(eps) * cos(bet) * sin(lam) + cos(eps) * sin(bet);
  const ra = Math.atan2(m, l), dec = Math.asin(k);
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  const ha = (gmst + lon / 15) * 15 * rad - ra, phi = lat * rad;
  let el = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha)) / rad;
  let az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha)) / rad;
  if (az < 0) az += 360;
  el -= par * Math.cos(el * rad);   // seen from the ground, not from the Earth's centre
  // the sun's ecliptic longitude (as in live.js sunPosition) for the phase
  const g = 357.528 + 0.9856003 * n, ls = 280.46 + 0.9856474 * n + 1.915 * sin(g) + 0.02 * sin(2 * g);
  const elong = Math.acos(Math.max(-1, Math.min(1, cos(bet) * cos(lam - ls)))) / rad;
  return { el, az, illum: (1 - cos(elong)) / 2, elong };
}

export const NIGHT = {
  MOON_SI: 0.3,           // moonlight strength from a full moon high in the sky (the night preset's light)
  STAR_SI: 0.025,         // what's left with the moon down: starlight and airglow, from straight above
  MOON_UP: [-1, 12],      // degrees: moonlight fades in as the moon rises through these
  PHASE: 1.5,             // moonlight ~ lit fraction ^ PHASE (a half moon gives well under half the light of a full one)
  STAR_DIR: [0.15, 0.97, 0.2],
};
// the night preset for a moon ({ el, az, illum } or null: the preset's own moon, full and high)
export function nightLight(base, moon = null, dirOf = null) {
  if (!moon) return { ...base };
  const up = Math.max(0, Math.min(1, (moon.el - NIGHT.MOON_UP[0]) / (NIGHT.MOON_UP[1] - NIGHT.MOON_UP[0])));
  const lit = Math.pow(Math.max(0, moon.illum), NIGHT.PHASE) * up;
  const si = NIGHT.STAR_SI + (NIGHT.MOON_SI - NIGHT.STAR_SI) * lit;
  // the light comes from the moon while it's up; with it down, from overhead (no shadows to speak of)
  const md = dirOf ? dirOf(Math.max(moon.el, 2), moon.az) : base.dir;
  const w = up > 0 ? Math.min(1, up * 3) : 0, dir = md.map((v, i) => v * w + NIGHT.STAR_DIR[i] * (1 - w));
  // the disc shows while the moon is above the horizon, dimmer as a crescent
  return { ...base, dir, si, disc: moon.el > -0.5 ? Math.max(0.25, moon.illum) : 0, moonLit: moon.illum };
}

// ---------- the helmet lamp ----------
// A beam shaped like a good bike lamp's (a cut-off beam, as road lamps are made): wide across; above the aim line it
// falls away fast (it lights the trail, not the trees' crowns); below it, it fades as 1/(1+(t/LOW)^2) so the ground
// from a few metres out to the aim spot gets about even light (the nearer ground would otherwise blaze: closer, and
// struck less at a glance). Brightness falls with the square of distance. Angles as tangents (no trig in the shader).
export const LAMP = {
  HEAD: 1.68, FWD: 0.18,         // m: the lamp on the helmet, above and ahead of the bike's ground point
  AHEAD: 18,                     // m: where it's aimed (a spot on the ground ahead)
  WIDE: Math.tan(21 * rad), TALL: Math.tan(7 * rad),    // the beam's spread (gaussian, 1/e) across, and above the aim
  LOW: Math.tan(3.9 * rad),      // below the aim: the even-ground fade's width
  POWER: 3100,                   // strength (sun units x m^2) at the preset's lamp 1
  NEAR: 60,                      // m^2 added to the squared distance (a trunk or lip 5 m off is not blown out)
  EYE: 4,                        // the eye closes to what the beam hits square on (a jump's face, a trunk: ten times the light on the ground), or it is all white
  RANGE: 90,                     // m: nothing past this
  SPILL: { K: 0.00011, R: 8 },   // what leaks round the beam and comes back off the ground: a soft pool about R m round the bike
  EASE: 9,                       // 1/s: the beam's aim follows the rider's head on a spring (no jitter, no snaps)
  COLOR: [1.0, 0.95, 0.86],      // LED white, a touch warm
};
// shared uniforms (typed arrays: three copies plain numbers into each material, keeps typed arrays by reference)
export const LAMP_P = new Float32Array(4);   // lamp position (world), strength (0 off)
export const LAMP_A = new Float32Array(4);   // beam axis (world, unit)
export const LAMP_R = new Float32Array(4);   // beam's right (world, unit)

const f = (v) => v.toFixed(5);
export const LAMP_GLSL = `
uniform vec4 lampP; uniform vec4 lampA; uniform vec4 lampR;
// how much of light e the eye lets in: all of it as bright as the ground ahead, less and less above
float lampEye( float e ) { return ${f(1 + 1.3 / LAMP.EYE)} / ( 1.0 + max( e, 0.0 ) * ${f(1 / LAMP.EYE)} ); }
// the lamp's light reaching a point v (lamp -> point, world), squared distance d2
float lampBeam( vec3 v, float d2 ) {
  float along = dot( v, lampA.xyz ), sp = 1.0 / ( 1.0 + d2 * ${f(1 / LAMP.SPILL.R ** 2)} ), spill = sp * sp * ${LAMP.SPILL.K.toFixed(7)};
  if ( d2 > ${f(LAMP.RANGE * LAMP.RANGE)} ) return 0.0;
  if ( along <= 0.0 ) return spill;
  vec3 up = cross( lampR.xyz, lampA.xyz );
  float sx = dot( v, lampR.xyz ) / ( along * ${f(LAMP.WIDE)} ), ty = dot( v, up ) / along;
  float sy = ty / ${f(LAMP.TALL)}, sl = ty / ${f(LAMP.LOW)};
  float fall = 1.0 - d2 / ${f(LAMP.RANGE * LAMP.RANGE)};
  return spill + exp( - sx * sx ) * ( ty > 0.0 ? exp( - sy * sy ) : 1.0 / ( 1.0 + sl * sl ) ) / ( d2 + ${f(LAMP.NEAR)} ) * fall * fall;
}
`;
export const lampEye = (e) => (1 + 1.3 / LAMP.EYE) / (1 + Math.max(0, e) / LAMP.EYE);
// JS twin: the beam's strength (before the lamp's power) at world point q
export function lampBeam(P, A, R, q) {
  const v = [q[0] - P[0], q[1] - P[1], q[2] - P[2]], d2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
  const along = v[0] * A[0] + v[1] * A[1] + v[2] * A[2], spill = LAMP.SPILL.K / (1 + d2 / LAMP.SPILL.R ** 2) ** 2;
  if (d2 > LAMP.RANGE * LAMP.RANGE) return 0;
  if (along <= 0) return spill;
  const up = [R[1] * A[2] - R[2] * A[1], R[2] * A[0] - R[0] * A[2], R[0] * A[1] - R[1] * A[0]];
  const sx = (v[0] * R[0] + v[1] * R[1] + v[2] * R[2]) / (along * LAMP.WIDE), ty = (v[0] * up[0] + v[1] * up[1] + v[2] * up[2]) / along;
  const sy = ty / LAMP.TALL, sl = ty / LAMP.LOW, fall = 1 - d2 / (LAMP.RANGE * LAMP.RANGE);
  return spill + Math.exp(-sx * sx) * (ty > 0 ? Math.exp(-sy * sy) : 1 / (1 + sl * sl)) / (d2 + LAMP.NEAR) * fall * fall;
}
// light on a surface (normal n, unit) from the lamp: what the shader feeds the lit materials (x Lambert's cosine)
export function lampLight(P, A, R, q, n, power) {
  const v = [P[0] - q[0], P[1] - q[1], P[2] - q[2]], d = Math.hypot(...v) || 1;
  const e = power * lampBeam(P, A, R, q) * Math.max(0, (v[0] * n[0] + v[1] * n[1] + v[2] * n[2]) / d); return e * lampEye(e);
}

// hooks the lamp into every lit material, after the scene's own lights
export function installLamp(T = THREE) {
  if (T.ShaderChunk.lights_pars_begin.includes('lampBeam(')) return false;
  const L = T.ShaderChunk.lights_fragment_begin;
  const call = L.match(/RE_Direct\( directLight, ([^)]*)\);/), at = '#if defined( RE_IndirectDiffuse )';
  if (!call || !L.includes(at)) throw new Error('three lights chunk changed: the lamp needs new hooks');
  T.ShaderChunk.lights_pars_begin += LAMP_GLSL;
  const block = `#if defined( RE_Direct )
	if ( lampP.w > 0.0 ) {
		vec3 lampV = ( vec4( geometryPosition - viewMatrix[ 3 ].xyz, 0.0 ) * viewMatrix ).xyz - lampP.xyz;
		float lampD2 = dot( lampV, lampV ), lampK = lampBeam( lampV, lampD2 );
		if ( lampK > 0.0 ) {
			directLight.direction = normalize( ( viewMatrix * vec4( -lampV, 0.0 ) ).xyz );
			directLight.color = vec3( ${LAMP.COLOR.map(f).join(', ')} ) * ( lampP.w * lampK * lampEye( lampP.w * lampK * dot( geometryNormal, directLight.direction ) ) );
			directLight.visible = true;
			RE_Direct( directLight, ${call[1]});
		}
	}
	#endif
	`;
  T.ShaderChunk.lights_fragment_begin = L.replace(at, block + at);
  for (const k of ['lambert', 'phong', 'standard', 'physical', 'toon']) {
    const u = T.ShaderLib[k] && T.ShaderLib[k].uniforms;
    if (!u) continue;
    u.lampP = { value: LAMP_P }; u.lampA = { value: LAMP_A }; u.lampR = { value: LAMP_R };
  }
  return true;
}

// The lamp's driver: on the rider's head, aimed at the ground ahead, the aim eased.
export class Headlamp {
  constructor() { this.a = null; this.p = null; }
  // pos: the rider's drawn position, yaw: heading, ground(x, z), level: 0..1 (the light preset's lamp), dt
  update(pos, yaw, ground, level, dt) {
    if (!(level > 0)) { this.off(); return; }
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const P = [pos.x + fx * LAMP.FWD, pos.y + LAMP.HEAD, pos.z + fz * LAMP.FWD];
    const tx = pos.x + fx * LAMP.AHEAD, tz = pos.z + fz * LAMP.AHEAD;
    let gy = ground(tx, tz); if (!Number.isFinite(gy)) gy = pos.y;
    const want = [tx - P[0], gy - P[1], tz - P[2]], wl = Math.hypot(...want) || 1;
    for (let i = 0; i < 3; i++) want[i] /= wl;
    const jumped = !this.p || Math.hypot(P[0] - this.p[0], P[2] - this.p[2]) > 20;
    if (!this.a || jumped) this.a = want;
    else {
      const k = 1 - Math.exp(-LAMP.EASE * Math.max(0, dt));
      const a = this.a.map((v, i) => v + (want[i] - v) * k), al = Math.hypot(...a) || 1;
      this.a = a.map((v) => v / al);
    }
    this.p = P;
    const A = this.a, rl = Math.hypot(A[2], A[0]) || 1, R = [-A[2] / rl, 0, A[0] / rl];   // right = axis x up, level
    LAMP_P[0] = P[0]; LAMP_P[1] = P[1]; LAMP_P[2] = P[2]; LAMP_P[3] = LAMP.POWER * level;
    LAMP_A[0] = A[0]; LAMP_A[1] = A[1]; LAMP_A[2] = A[2];
    LAMP_R[0] = R[0]; LAMP_R[1] = R[1]; LAMP_R[2] = R[2];
  }
  off() { LAMP_P[3] = 0; this.a = null; this.p = null; }
}

// ---------- the moon's disc ----------
// Drawn a little larger than life (2 degrees across; the real one, 0.5 degrees, reads as a bright star on a phone),
// with its seas, lit on the side facing the sun: phase = [lit fraction, side (+1: the lit limb toward the
// sky's +t axis, t = moon x up)], so a crescent is a crescent, the right way round. A faint glow round it.
export const MOON = { R: 1.0 * rad };
export const MOON_GLSL = `
// the moon over sky colour c (k: how much of it shows: the disc's and the night's weight)
vec3 moonOver( vec3 c, vec3 d, vec3 m, vec2 phase, float k ) {
  vec3 mt = normalize( cross( m, vec3( 0.0, 1.0, 0.0 ) ) ), mu = cross( mt, m );
  vec2 mp = vec2( dot( d, mt ), dot( d, mu ) ) / ${f(Math.sin(MOON.R))};
  float s = max( dot( d, m ), 0.0 ), r = length( mp );
  vec3 halo = vec3( 0.75, 0.8, 0.95 ) * ( pow( s, 300.0 ) * 0.05 + pow( s, 40.0 ) * 0.025 * phase.x ) * k;
  if ( r > 1.2 || dot( d, m ) < 0.0 ) return c + halo;
  float aa = max( fwidth( r ), 0.002 ), edge = 1.0 - smoothstep( 1.0 - aa, 1.0 + aa, r );
  float z = sqrt( max( 0.0, 1.0 - r * r ) ), ci = 2.0 * phase.x - 1.0, si = sqrt( max( 0.0, 1.0 - ci * ci ) );
  float lit = smoothstep( -0.06, 0.06, phase.y * mp.x * si + z * ci );
  float seas = 0.6 + 0.4 * smoothstep( 0.3, 0.7, n2( mp * 2.2 + 7.0 ) * 0.65 + n2( mp * 6.0 + 3.0 ) * 0.35 );
  vec3 face = mix( c * 0.9, vec3( 0.93, 0.94, 1.0 ) * ( 0.62 + 0.25 * z ) * seas, lit );   // the dark side hides the stars
  return mix( c, face, edge * k ) + halo;
}
`;
// the lit limb's side for a moon direction m and the true sun direction (both world, unit): the shader's phase.y
export function moonSide(m, sun) {
  const tl = Math.hypot(m[2], m[0]) || 1;   // t = m x up = (-m.z, 0, m.x)
  return (-m[2] * sun[0] + m[0] * sun[2]) / tl >= 0 ? 1 : -1;
}
// JS twin: is a point on the disc (mp in moon radii along t, u) lit, for phase [k, side]
export function moonLitAt(mp, phase) {
  const r = Math.hypot(mp[0], mp[1]), z = Math.sqrt(Math.max(0, 1 - r * r)), ci = 2 * phase[0] - 1, si = Math.sqrt(Math.max(0, 1 - ci * ci));
  return phase[1] * mp[0] * si + z * ci > 0;
}

// ---------- stars ----------
// One star at most per cell of a direction grid (STARS.GRID cells per radian), a few percent of cells holding one
// (each star sits on the sky's sphere: a random point in its cell pushed out onto it, kept if it stays in the cell);
// brightness on a steep power law (a handful of bright stars, many faint), a little colour, a slow twinkle; fading
// into the haze near the horizon and gone behind cloud. A faint Milky Way band. Sized to about a pixel at any
// resolution (fwidth), so they neither vanish nor turn to blobs on a phone.
export const STARS = { GRID: 90, SHARE: 0.06, BRIGHT: 2.6, POW: 5, FADE: [0.02, 0.3], BAND: [0.21, 0.81, -0.55], BAND_W: 0.2, BAND_I: 0.05 };
const h3 = (x, y, z, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s) * 43758.5453; return v - Math.floor(v); };
export const STAR_GLSL = `
float starH( vec3 i, float s ) { return fract( sin( dot( i, vec3( 127.1, 311.7, 74.7 ) ) + s ) * 43758.5453 ); }
vec3 starField( vec3 d, float time ) {
  vec3 p = d * ${f(STARS.GRID)}, i = floor( p ), q = p - i;
  float has = starH( i, 0.0 );
  if ( has > ${f(STARS.SHARE)} ) return vec3( 0.0 );
  vec3 at = normalize( i + vec3( starH( i, 1.0 ), starH( i, 2.0 ), starH( i, 3.0 ) ) * 0.6 + 0.2 ) * ${f(STARS.GRID)};
  if ( floor( at ) != i ) return vec3( 0.0 );
  float px = max( length( fwidth( p ) ), 0.02 ), r = length( p - at ) / px;
  float b = pow( has / ${f(STARS.SHARE)}, ${f(STARS.POW)} ) * ${f(STARS.BRIGHT)} + 0.12;
  vec3 aq = at - i;
  b *= 0.8 + 0.2 * sin( time * ( 2.0 + 6.0 * aq.x ) + aq.y * 40.0 );
  float t = starH( i, 4.0 );
  vec3 tint = mix( vec3( 0.75, 0.85, 1.0 ), vec3( 1.0, 0.86, 0.7 ), t );
  return tint * b * exp( - r * r * 1.6 ) * smoothstep( ${f(STARS.FADE[0])}, ${f(STARS.FADE[1])}, d.y );
}
float milkyWay( vec3 d ) {
  float k = dot( d, normalize( vec3( ${STARS.BAND.map(f).join(', ')} ) ) );
  return exp( - k * k / ${f(STARS.BAND_W * STARS.BAND_W)} ) * smoothstep( 0.0, 0.35, d.y ) * ${f(STARS.BAND_I)};
}
`;
// a cell's star (grid units, on the sphere), or null when pushing it onto the sphere takes it out of the cell
export function starIn(i) {
  const a = [1, 2, 3].map((s, k) => i[k] + h3(i[0], i[1], i[2], s) * 0.6 + 0.2), l = Math.hypot(...a);
  const at = a.map((v) => (v / l) * STARS.GRID);
  return at.every((v, k) => Math.floor(v) === i[k]) ? at : null;
}
// JS twin of starField at one direction (no twinkle), for a pixel footprint px (grid cells per pixel)
export function starAt(d, px = 0.3) {
  const p = d.map((v) => v * STARS.GRID), i = p.map(Math.floor);
  const has = h3(i[0], i[1], i[2], 0);
  if (has > STARS.SHARE) return 0;
  const at = starIn(i);
  if (!at) return 0;
  const r = Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]) / Math.max(px, 0.02);
  const b = Math.pow(has / STARS.SHARE, STARS.POW) * STARS.BRIGHT + 0.12;
  const t = Math.max(0, Math.min(1, (d[1] - STARS.FADE[0]) / (STARS.FADE[1] - STARS.FADE[0])));
  return b * Math.exp(-r * r * 1.6) * t * t * (3 - 2 * t);
}
