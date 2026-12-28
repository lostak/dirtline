// What a trail note looks like: a painted plank on a post, turned to who comes down the trail, its edge in the colour of what it is about.
// All near ones are two draw calls, the wood and the lettering. Fetched when the first one is near (src/notes.js has the rules).
import * as THREE from '../vendor/three.module.min.js';
import { NOTE } from './notes.js';
import { Shape } from './lifts.js';
import { wettenAs } from './rain.js';
import { grained } from './woodgrain.js';
import { lot } from './house-style.js';

export const SIGN = { W: 0.98, H: 0.5, Y: 1.18, COLS: 3, ROWS: 4, PX: [340, 172] };   // m: the plank and the height of its middle; the picture with all phrases
const EDGE = ['#e8662a', '#5fae3a', '#2f86c9'];
// the phrase in one or two lines of about the same length
export function lines(text) { const w = text.split(' '); if (text.length < 10) return [text]; let best = [text], least = text.length; for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), m = Math.max(a.length, b.length); if (m < least) { least = m; best = [a, b]; } } return best; }
function atlas() {
  const [w, h] = SIGN.PX, c = document.createElement('canvas'); c.width = w * SIGN.COLS; c.height = h * SIGN.ROWS; const g = c.getContext('2d');
  NOTE.SAYS.forEach(([text, sort], k) => {
    const x = (k % SIGN.COLS) * w, y = Math.floor(k / SIGN.COLS) * h; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = '#6f5033'; g.fillRect(x, y, w, h);
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(${lot(i + k * 71, 1) < 0.5 ? '40,24,10' : '190,150,100'},${(0.05 + 0.13 * lot(i, 2)).toFixed(3)})`; g.fillRect(x + w * (lot(i + k * 71, 3) - 0.3), y + h * lot(i + k * 71, 4), w * (0.3 + 0.9 * lot(i, 5)), 1 + 2.4 * lot(i, 6)); }
    g.strokeStyle = EDGE[sort]; g.lineWidth = 15; g.strokeRect(x + 7, y + 7, w - 14, h - 14);
    const L = lines(text); let px = L.length > 1 ? 66 : 84; for (; px > 30; px -= 2) { g.font = `800 ${px}px Inter, "Helvetica Neue", Arial, sans-serif`; if (L.every((t) => g.measureText(t).width < w - 58)) break; }
    g.fillStyle = '#fbf3dc'; g.textAlign = 'center'; g.textBaseline = 'middle'; L.forEach((t, i) => g.fillText(t, x + w / 2, y + h / 2 + 3 + (i - (L.length - 1) / 2) * Math.min(px * 1.02, 66))); g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export class NoteLook {
  constructor(scene) { this.scene = scene; this.wood = this.face = null; this.sig = ''; }
  // near: Notes.round; ground(x, z) -> m or null
  show(near, ground) {
    const on = near.map((q) => [q, ground(q.x, q.z)]).filter(([, y]) => y != null), sig = on.map(([q, y]) => `${q.key}${q.k}${y.toFixed(1)}`).sort().join(); if (sig === this.sig) return; this.sig = sig; this.off('wood'); this.off('face'); if (!on.length) return;
    const S = new Shape(true), pos = [], uv = [], idx = [], { W, H, Y } = SIGN;
    for (const [q, y] of on) {
      const dx = Math.sin(q.y), dz = Math.cos(q.y); S.at(q.x, y, q.z, dx, dz);
      S.tube([0, -0.25, -0.06], [0.02, Y + H / 2 + 0.06, -0.06], 0.045, 0.038, 6, '#5d4630', true); S.box(0, Y, 0, W / 2, H / 2, 0.022, '#6a4d31'); for (const s of [-1, 1]) S.box(0.01, Y + s * H * 0.28, 0.026, 0.016, 0.016, 0.006, '#b9b4a8');
      const n = pos.length / 3, u = q.k % SIGN.COLS, v = Math.floor(q.k / SIGN.COLS), e = 0.004; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const X = a * W / 2, Q = Y + b * H / 2; pos.push(q.x + X * dz + 0.0235 * dx, y + Q, q.z - X * dx + 0.0235 * dz); uv.push((u + (a > 0 ? 1 - e : e)) / SIGN.COLS, 1 - (v + (b > 0 ? e : 1 - e)) / SIGN.ROWS); } idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setIndex(idx); G.computeVertexNormals(); G.computeBoundingSphere();
    this.put('wood', S.geometry('#ffffff'), this.mat ||= wettenAs(grained(new THREE.MeshLambertMaterial({ vertexColors: true })), 'roof', 0.3, 'wood')); this.put('face', G, this.ink ||= wettenAs(new THREE.MeshLambertMaterial({ map: atlas() }), 'roof', 0));
  }
  put(k, geo, mat) { const m = this[k] = new THREE.Mesh(geo, mat); m.name = `note ${k}`; m.matrixAutoUpdate = false; m.castShadow = k === 'wood'; m.receiveShadow = true; this.scene.add(m); }
  off(k) { if (this[k]) { this.scene.remove(this[k]); this[k].geometry.dispose(); this[k] = null; } }
  clear() { this.off('wood'); this.off('face'); this.sig = ''; }
}
