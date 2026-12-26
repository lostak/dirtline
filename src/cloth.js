// The rider's clothes: soft folds in the jersey and trousers, and at speed the wind ripples them.
// Folds are read off the cloth's own shape (the pose it was cut to), so they stay with it as the rider moves. They bend
// the light, not the mesh; only the ripple moves the cloth itself, by a few millimetres.

export const CLOTH = {
  FOLD: 0.062,           // m: how deep the folds look where the cloth hangs loose
  CREASE: [18, 5.5],       // folds a metre: across them (one in 5 cm), along them (15 cm long)
  FLAP: 0.006,           // m: how far the wind lifts the cloth at full speed
  WIND: [4, 15],         // m/s: from no ripple to all of it
  DRIFT: 0.085,          // m the ripple runs along the cloth for each metre ridden (about 8 ripples a second at 10 m/s:
                         // faster would flicker instead of flow)
  WAVE: 0.11,            // m from one ripple to the next
};
export const flapAt = (speed) => { const t = Math.min(1, Math.max(0, (speed - CLOTH.WIND[0]) / (CLOTH.WIND[1] - CLOTH.WIND[0]))); return t * t * (3 - 2 * t); };
const f = (v) => v.toFixed(4);
// The cut of it, sharp at any size, from where on the cloth a spot is (src/body.js, attribute seam: m along the limb or the way up the
// back, which piece: 0 the trunk, 1 a limb; the sine and cosine round it, the sine towards the back or the outside of the bend).
// HOOP: the white hoop on a sleeve; ARM: from where on the forearm is dark; UNDER: from here on, so far round, the sleeve's underside;
// FLANK: dark sides so far round, up to the pack; COLLAR; and the trousers': STRIPE down the outer seam from here on; HEM
export const TRIM = { HOOP: [0.205, 0.228], ARM: 0.39, UNDER: [0.06, 0.55], FLANK: [0.3, 0.68], COLLAR: 0.97, SHADE: [0.05, 0.055, 0.075], STRIPE: [0.05, 0.955], HEM: 0.385 };
const RIPPLE = `
  uniform vec2 clothW;   // how far the ripple has run (m), how strong (0..1)
  float clothRipple(vec3 p) { float s = (p.z - p.y * 0.35 + clothW.x) * ${f((Math.PI * 2) / CLOTH.WAVE)}; return sin(s + sin(p.x * 21.0) * 1.3 + p.y * 9.0) * (0.65 + 0.35 * sin(s * 0.37 + p.x * 13.0)); }
`;
// cloth: { value: Float32Array [run, strength] }, this rider's own
// print: the jersey's, white stripes that rise from the small of the back to the flanks, sharp at any size: PRINT.AT metres up the
// back from the hips, WIDE each, UP: how steeply they rise. Where the shape's own colours go past 1, the cloth is white too.
export const PRINT = { AT: [0.045, 0.1], WIDE: 0.026, UP: 0.42, HIP: [0.98, 0.2], SPINE: [0.606, -0.795], WHITE: 0.74, DARK: 0.045, PALE: 0.3 };
// ... and its cut: a yoke over the shoulders in a deeper shade of the same dye, down to TOP metres (lower towards the middle of
// the back by DIP a metre), set off by a PIPE of white; the hem shades off over FADE metres. Cloth is never as pure as
// its dye (what is marked PURE has none of this): GREYED of the colour goes, and the knit (KNIT a metre) mottles it.
export const CUT = { TOP: 1.262, DIP: 0.3, PIPE: 0.007, DEEP: 0.3, FADE: [0.98, 1.1], HEM: 0.62, GREYED: 0.16, KNIT: 150 };
export const PURE = [1, 1, 2];
export const yoke = ([x, y]) => y - (CUT.TOP - CUT.DIP * Math.max(0, 0.2 - Math.abs(x)));   // m over the seam
// (dark on a pale jersey: by the dye itself, so that a stripe is one colour from end to end, over the shaded hem and the knit too)
export const ink = ([r, g, b]) => (r * 0.3 + g * 0.59 + b * 0.11 > PRINT.PALE ? PRINT.DARK : PRINT.WHITE);
export const printed = ([x, y, z]) => { const s = (y - PRINT.HIP[0]) * PRINT.SPINE[0] + (z - PRINT.HIP[1]) * PRINT.SPINE[1] - Math.abs(x) * PRINT.UP; return Math.abs(x) < 0.2 && PRINT.AT.some((a) => s > a && s < a + PRINT.WIDE); };
// what else a jersey can have on it (src/person.js YOU.print, in that order): the chevrons above; hoops round the body; a sash from hip
// to shoulder; one half in the deeper shade; nothing; fading into the print's white towards the hem
export const KITS = { HOOP: [0.03, 0.075, 0.03], SASH: [0.13, 0.9, 0.06], SEAM: 0.008, FADE: [-0.02, 0.17] };   // hoops from, every, wide; the sash's middle, slope, width (m up the back)
export function wearCloth(m, cloth, print = false, kit = 0) {
  const uKit = { value: kit };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.clothW = cloth; if (print) sh.uniforms.uKit = uKit;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 drape, seam;\nvarying vec4 vDrape, vSeam;\nvarying vec3 vCloth;${RIPPLE}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n\tvCloth = position; vDrape = drape; vSeam = seam; transformed += normal * (clothRipple(position) * clothW.y * ${f(CLOTH.FLAP)});`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vDrape, vSeam; varying vec3 vCloth;${RIPPLE}${print ? '\n      uniform float uKit;' : ''}
      vec4 clH(vec4 n) { return fract(sin(n) * 43758.5453); }
      // (whole numbers: a corner must come out the same from all eight cells round it)
      // a smooth noise and, in yzw, how steeply it rises along each axis
      vec4 clN(vec3 p) { vec3 i = floor(p), q = p - i, u = q * q * (3.0 - 2.0 * q), du = 6.0 * q * (1.0 - q); float n = dot(i, vec3(127.0, 311.0, 74.0));
        vec4 a = clH(n + vec4(0.0, 127.0, 311.0, 438.0)), b = clH(n + vec4(74.0, 201.0, 385.0, 512.0)), m = mix(a, b, u.z), d = b - a;
        vec2 e = mix(m.xz, m.yw, u.x), g = mix(d.xz, d.yw, u.x); return vec4(mix(e.x, e.y, u.y), mix(m.y - m.x, m.w - m.z, u.y) * du.x, (e.y - e.x) * du.y, mix(g.x, g.y, u.y) * du.z); }
      // how high the cloth stands at a spot of it, 0 .. 1, and the slope: long folds, bent by a slower noise, round-backed with a tighter valley between
      vec4 clFolds(vec3 p) {
        vec4 w = clN(p * 4.6 + 7.3); vec3 up = vec3(0.0, ${f(CLOTH.CREASE[0])}, 0.0) + w.yzw * (4.6 * 2.6); float y = p.y * ${f(CLOTH.CREASE[0])} + w.x * 2.6;
        vec4 a = clN(vec3(p.x * ${f(CLOTH.CREASE[1])}, y, p.z * ${f(CLOTH.CREASE[1])})), b = clN(vec3(p.x * 13.0 + 5.0, y * 1.7 + 3.1 + p.x * 9.0, p.z * 13.0));
        vec3 ga = vec3(a.y, 0.0, a.w) * ${f(CLOTH.CREASE[1])} + a.z * up, gb = vec3(b.y + b.z * 9.0 / 13.0, 0.0, b.w) * 13.0 + b.z * 1.7 * up;
        float c = a.x * 2.8 - 1.4, k = sqrt(c * c + 0.05); return vec4(k * 0.74 + b.x * 0.26, (c / k * 2.8 * 0.74) * ga + 0.26 * gb); }
      float clEdge(float v) { return clamp(v / max(fwidth(v), 1e-5) + 0.5, 0.0, 1.0); }
      float clFold = 0.85;`)
      .replace('#include <color_fragment>', `
      { float white = 0.0${print ? ', dark2 = 0.0' : ''}, limb = step(0.5, vSeam.y), trunk = step(-0.5, vSeam.y) * (1.0 - limb);
        ${print ? `if (abs(vCloth.x) < 0.2) { float s = dot(vCloth.yz - vec2(${PRINT.HIP.map(f).join(', ')}), vec2(${PRINT.SPINE.map(f).join(', ')})) - abs(vCloth.x) * ${f(PRINT.UP)}, w = max(fwidth(s), 1e-4);
          if (uKit < 0.5) { ${PRINT.AT.map((a) => `white = max(white, clamp((${f(PRINT.WIDE / 2)} - abs(s - ${f(a + PRINT.WIDE / 2)})) / w + 0.5, 0.0, 1.0));`).join(' ')} }
          else { float up = s + abs(vCloth.x) * ${f(PRINT.UP)}, uw = max(fwidth(up), 1e-4);
            if (uKit < 1.5) white = max(white, clamp((${f(KITS.HOOP[2] / 2)} - abs(mod(up - ${f(KITS.HOOP[0])}, ${f(KITS.HOOP[1])}) - ${f(KITS.HOOP[2] / 2)})) / uw + 0.5, 0.0, 1.0) * min(1.0, ${f(KITS.HOOP[2])} / uw) * step(${f(KITS.HOOP[0] - 0.004)}, up));
            else if (uKit < 2.5) { float a = up - ${f(KITS.SASH[0])} - vCloth.x * ${f(KITS.SASH[1])}; white = max(white, clamp((${f(KITS.SASH[2] / 2)} - abs(a)) / max(fwidth(a), 1e-4) + 0.5, 0.0, 1.0)); }
            else if (uKit < 3.5) white = max(white, clamp((${f(KITS.SEAM / 2)} - abs(vCloth.x)) / max(fwidth(vCloth.x), 1e-4) + 0.5, 0.0, 1.0));
            else if (uKit > 4.5) white = max(white, 0.9 - 0.9 * smoothstep(${KITS.FADE.map(f).join(', ')}, up)); } }
          if (abs(uKit - 3.0) < 0.5) dark2 = clamp(vCloth.x / max(fwidth(vCloth.x), 1e-4) + 0.5, 0.0, 1.0);
          { float seam = vCloth.y - (${f(CUT.TOP)} - ${f(CUT.DIP)} * max(0.0, 0.2 - abs(vCloth.x))), sw = max(fwidth(seam), 1e-4), cut = step(vColor.b, 1.5), over = cut * max(clamp(seam / sw + 0.5, 0.0, 1.0), dark2);
            white = max(white * (1.0 - cut * clamp(seam / sw + 0.5, 0.0, 1.0)), clamp((${f(CUT.PIPE / 2)} - abs(seam)) / sw + 0.5, 0.0, 1.0) * min(1.0, ${f(CUT.PIPE)} / sw) * cut);
            vec3 kp = fract(floor(vCloth * ${f(CUT.KNIT)}) * 0.1031); kp += dot(kp, kp.zyx + 31.32); float knit = fract((kp.x + kp.y) * kp.z) - 0.5;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), ${f(CUT.GREYED)}) * mix(1.0, ${f(CUT.DEEP)}, over) * mix(${f(CUT.HEM)}, 1.0, smoothstep(${CUT.FADE.map(f).join(', ')}, vCloth.y)) * (1.0 + 0.16 * knit * clamp(1.6 - sw * 220.0, 0.0, 1.0)); }` : ''}
        ${print ? `white = max(white, limb * step(0.5, abs(uKit - 4.0)) * clEdge(vSeam.x - ${f(TRIM.HOOP[0])}) * clEdge(${f(TRIM.HOOP[1])} - vSeam.x));
        float deep = limb * max(clEdge(vSeam.x - ${f(TRIM.ARM)}), clEdge(vSeam.x - ${f(TRIM.UNDER[0])}) * clEdge(vSeam.z - ${f(TRIM.UNDER[1])})) + trunk * max(clEdge(${f(TRIM.FLANK[0])} - abs(vSeam.z)) * clEdge(${f(TRIM.FLANK[1])} - vSeam.x), clEdge(vSeam.x - ${f(TRIM.COLLAR)}));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(${TRIM.SHADE.join(', ')}), deep);` : `diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * 6.2, vec3(0.72)), limb * clEdge(vSeam.x - ${f(TRIM.STRIPE[0])}) * clEdge(vSeam.w - ${f(TRIM.STRIPE[1])}) * clEdge(${f(TRIM.HEM)} - vSeam.x)) * (1.0 - 0.55 * limb * clEdge(vSeam.x - ${f(TRIM.HEM)}));`}
        diffuseColor.rgb = mix(diffuseColor.rgb * min(vColor.rgb, 1.0), vec3(dot(diffuse, vec3(0.3, 0.59, 0.11)) > ${f(PRINT.PALE)} ? ${f(PRINT.DARK)} : ${f(PRINT.WHITE)}), white); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        // (gone once a pixel is wider than a fold: a rider far down the trail is plain)
        vec3 cw = fwidth(vCloth); float px = max(cw.x, max(cw.y, cw.z)), seen = 1.0 - smoothstep(0.014, 0.045, px);
        if (seen > 0.0) {
          // (slopes are worked out, not read off the neighbouring dots: those come in pairs, and the folds came out in steps)
          vec4 fold = clFolds(vDrape.xyz); vec3 rise = fold.yzw * (vDrape.w * ${f(CLOTH.FOLD)} * seen);
          float s = (vCloth.z - vCloth.y * 0.35 + clothW.x) * ${f((Math.PI * 2) / CLOTH.WAVE)}; vec3 flap = cos(s + sin(vCloth.x * 21.0) * 1.3 + vCloth.y * 9.0) * vec3(cos(vCloth.x * 21.0) * 27.3, 9.0 - ${f(0.35 * Math.PI * 2 / CLOTH.WAVE)}, ${f(Math.PI * 2 / CLOTH.WAVE)}) * (clothW.y * ${f(CLOTH.FLAP * 0.65)} * seen);
          // the slope of the cloth's height over the screen turns the normal (as three's bump maps do)
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection;
          vec2 dh = vec2(dot(rise, dFdx(vDrape.xyz)) + dot(flap, dFdx(vCloth)), dot(rise, dFdy(vDrape.xyz)) + dot(flap, dFdy(vCloth)));
          normal = normalize((abs(det) + 1e-9) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
          clFold = mix(0.85, -0.15 + 1.75 * min(fold.x, 0.8), vDrape.w);
        }
        clFold = mix(0.85, clFold, seen);
      }`)
      // (less light down between the folds)
      .replace('#include <opaque_fragment>', 'outgoingLight *= 0.32 + 0.8 * clFold;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'dirtline-cloth6' + (print ? '-print' : '');
  return m;
}
// each frame: metres ridden (any start) and the speed through the air
export function blowCloth(cloth, ridden, speed) { const c = cloth.value; c[0] = (ridden * CLOTH.DRIFT) % (CLOTH.WAVE * 1000); c[1] = flapAt(speed); }
export const newCloth = () => ({ value: new Float32Array(2) });
