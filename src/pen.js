// Pictures painted with the pen: signs, gates, boards. When the graphics crash, the browser empties every canvas of the page, on the graphics card
// or not, and the start gate was black afterwards (Dec 28 2026). So what the scene shows is never the canvas itself but its pixels, which stay.
import * as THREE from '../vendor/three.module.min.js';

export const pen = (cv) => cv.getContext('2d', { willReadFrequently: true });   // (its pixels are read back: kept off the graphics card, that costs next to nothing)
export const pixels = (cv) => pen(cv).getImageData(0, 0, cv.width, cv.height);
// the painted canvas as a texture
export function painted(cv) { const t = new THREE.Texture(pixels(cv)); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }
// the canvas has been painted over
export function repainted(t, cv) { t.image = pixels(cv); t.needsUpdate = true; return t; }
// pixels to paint with again
export function stamp(px) { const cv = document.createElement('canvas'); cv.width = px.width; cv.height = px.height; pen(cv).putImageData(px, 0, 0); return cv; }
