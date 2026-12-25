// The rider's clothes: soft folds in the jersey and trousers, and at speed the wind ripples them.
// Folds are read off the cloth's own shape (the pose it was cut to), so they stay with it as the rider moves. They bend
// the light, not the mesh; only the ripple moves the cloth itself, by a few millimetres.

export const CLOTH = {
  FOLD: 0.012,         // m: how deep the folds look
  FLAP: 0.006,           // m: how far the wind lifts the cloth at full speed
  WIND: [4, 15],         // m/s: from no ripple to all of it
  DRIFT: 0.085,          // m the ripple runs along the cloth for each metre ridden (about 8 ripples a second at 10 m/s:
                         // faster would flicker instead of flow)
  WAVE: 0.11,            // m from one ripple to the next
};
export const flapAt = (speed) => { const t = Math.min(1, Math.max(0, (speed - CLOTH.WIND[0]) / (CLOTH.WIND[1] - CLOTH.WIND[0]))); return t * t * (3 - 2 * t); };
const f = (v) => v.toFixed(4);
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
// (dark on a pale jersey)
export const ink = ([r, g, b]) => (r * 0.3 + g * 0.59 + b * 0.11 > PRINT.PALE ? PRINT.DARK : PRINT.WHITE);
export const printed = ([x, y, z]) => { const s = (y - PRINT.HIP[0]) * PRINT.SPINE[0] + (z - PRINT.HIP[1]) * PRINT.SPINE[1] - Math.abs(x) * PRINT.UP; return Math.abs(x) < 0.2 && PRINT.AT.some((a) => s > a && s < a + PRINT.WIDE); };
// what else a jersey can have on it (src/person.js YOU.print, in that order): the chevrons above; hoops round the body; a sash from hip
// to shoulder; one half in the deeper shade; nothing; fading into the print's white towards the hem
export const KITS = { HOOP: [0.03, 0.075, 0.03], SASH: [0.13, 0.9, 0.06], SEAM: 0.008, FADE: [-0.02, 0.17] };   // hoops from, every, wide; the sash's middle, slope, width (m up the back)
export function wearCloth(m, cloth, print = false, kit = 0) {
  const uKit = { value: kit };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.clothW = cloth; if (print) sh.uniforms.uKit = uKit;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vCloth;${RIPPLE}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n\tvCloth = position; transformed += normal * (clothRipple(position) * clothW.y * ${f(CLOTH.FLAP)});`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vCloth;${RIPPLE}${print ? '\n      uniform float uKit;' : ''}
      float clH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float clN(vec3 p) { vec3 i = floor(p), q = fract(p); q = q * q * (3.0 - 2.0 * q);
        return mix(mix(mix(clH(i), clH(i + vec3(1, 0, 0)), q.x), mix(clH(i + vec3(0, 1, 0)), clH(i + vec3(1, 1, 0)), q.x), q.y),
          mix(mix(clH(i + vec3(0, 0, 1)), clH(i + vec3(1, 0, 1)), q.x), mix(clH(i + vec3(0, 1, 1)), clH(i + vec3(1, 1, 1)), q.x), q.y), q.z); }
      float clFold = 0.85;`)
      .replace('#include <color_fragment>', `
      { float white = clamp(vColor.r - 1.0, 0.0, 1.0) * ${print ? 'step(0.5, abs(uKit - 4.0))' : '0.0'}${print ? ', dark2 = 0.0' : ''};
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
        diffuseColor.rgb = mix(${print ? 'diffuseColor.rgb * min(vColor.rgb, 1.0)' : 'min(diffuseColor.rgb * vColor.rgb, vec3(0.72))'}, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) > ${f(PRINT.PALE)} ? ${f(PRINT.DARK)} : ${f(PRINT.WHITE)}), white); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        // (gone once a pixel is wider than a fold: a rider far down the trail is plain)
        vec3 cw = fwidth(vCloth); float px = max(cw.x, max(cw.y, cw.z)), seen = 1.0 - smoothstep(0.02, 0.06, px);
        if (seen > 0.0) {
          // two fans of creases slanting across each other, bent by a slow noise and each fading in and out along its length
          float nA = clN(vCloth * 6.5), nB = clN(vCloth * 9.0 + 3.7), sd = abs(vCloth.x) * 0.55;
          float u1 = (vCloth.y + vCloth.z * 0.55 + sd) * 38.0 + nA * 5.0, u2 = (vCloth.y * 0.9 - vCloth.z * 0.8 - vCloth.x * 0.7) * 31.0 + nB * 5.5;
          float c1 = pow(1.0 - abs(sin(u1)), 2.2) * smoothstep(0.38, 0.62, nB), c2 = pow(1.0 - abs(sin(u2)), 2.2) * smoothstep(0.45, 0.68, nA);
          clFold = 1.0 - max(c1, c2);
        }
        float hgt = (clFold * ${f(CLOTH.FOLD)} + clothRipple(vCloth) * clothW.y * ${f(CLOTH.FLAP)}) * (1.0 - smoothstep(0.009, 0.026, px));
        // the slope of the cloth's height over the screen turns the normal (as three's bump maps do)
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
        float det = dot(sx, r1) * faceDirection;
        normal = normalize(abs(det) * normal - sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2));
        clFold = mix(0.85, clFold, seen);
      }`)
      // (less light down between the folds)
      .replace('#include <opaque_fragment>', 'outgoingLight *= 0.53 + 0.55 * clFold;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'dirtline-cloth4' + (print ? '-print' : '');
  return m;
}
// each frame: metres ridden (any start) and the speed through the air
export function blowCloth(cloth, ridden, speed) { const c = cloth.value; c[0] = (ridden * CLOTH.DRIFT) % (CLOTH.WAVE * 1000); c[1] = flapAt(speed); }
export const newCloth = () => ({ value: new Float32Array(2) });
