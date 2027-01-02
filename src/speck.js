// One pixel that is no number (0 / 0, or brighter than the picture's format can hold) is a speck nobody would see. But the bloom spreads what it is given
// over ever smaller pictures, and what has no number in it anywhere stays without one: the speck became a black box over a third of a phone's screen.
// So no lit surface gives one out (installSpeckGuard), and whoever reads the finished frame looks for them (SPECK_GLSL: src/bloom.js, src/post.js).
// And a speck of light: where a thin far triangle only brushes a dot, the smoothed edges work its colour out for the dot's middle, which lies beside it, past
// every colour its corners have: a far deer, a plant or a rider's shoe shone three times as bright as snow. So nothing gives back more light than falls on it.
// Only the photo on the ground may (src/phototrue.js): it has its own shade in it and is lifted by as much.
import * as THREE from '../vendor/three.module.min.js';

export const SPECK = { MOST: 1000 };   // the brightest a surface can be (the sun's disc is about 6, the small format ends at 65024)
// what is no number, or without end: told by its bits, as a phone's compiler may take x != x for never true
export const SPECK_GLSL = `
bool broken(vec3 c) { return (floatBitsToUint(c.r + c.g + c.b) & 0x7f800000u) == 0x7f800000u; }
vec3 sound(vec3 c) { return broken(c) ? vec3(0.0) : c; }
`;
// JS twin
const F = new Float32Array(1), U = new Uint32Array(F.buffer);
export const broken = (c) => { F[0] = c[0] + c[1] + c[2]; return (U[0] & 0x7f800000) === 0x7f800000; };

export function installSpeckGuard(T = THREE) {
  const C = T.ShaderChunk, out = 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );'; if (C.opaque_fragment.includes('clamp( outgoingLight')) return false;
  if (!C.opaque_fragment.includes(out)) throw new Error('three opaque chunk changed: the guard against broken pixels needs a new hook');
  C.opaque_fragment = C.opaque_fragment.replace(out, `gl_FragColor = vec4( clamp( outgoingLight, 0.0, ${SPECK.MOST.toFixed(1)} ), diffuseColor.a );`);
  for (const k of ['lights_lambert_fragment', 'lights_physical_fragment']) C[k] = `#ifndef PHOTO_TRUE\ndiffuseColor.rgb = clamp( diffuseColor.rgb, 0.0, 1.0 );\n#endif\n${C[k]}`;
  return true;
}
