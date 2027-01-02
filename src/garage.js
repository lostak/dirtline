// The Garage: a walk-around 3D bike shop where your kit hangs on the walls (Bradley, Dec 18 2026:
// "be able to customize in an actual like garage ... triple a game on a website").
// Frames on the back wall, jerseys and helmets on the left, rims on the right, the trophy case by the
// open roller door (the mountains are right outside) and your bike and rider on a turntable in the
// middle. On a computer you walk it (WASD, drag to look, click anything). On a phone it's a showcase:
// the camera frames one wall at a time, a flick goes to the next wall, dragging spins your bike, and a
// tap tries anything on. Unlocked kit is equipped at once; locked kit is previewed on your rider and
// says how to earn it. Same kit, same actions on both.
// The layout, camera framing and walking rules are pure (tested in node); the Garage class draws.
import * as THREE from '../vendor/three.module.min.js';
import { buildRider, disposeRider, poseRider } from './model.js';
import { ink, PRINT, CUT } from './cloth.js';
import { YOU, PARTS, person, withPart } from './person.js';
import { bikeCards } from './bikes.js';
import { say } from './controls.js';
import { indoors } from './skylight.js';
import { POSES, HEADING, OPEN_YAW, poseById, poseXform, LIGHTS, lightById, targetFor, fitDist, orbitPos, clampOrbit, snapSize, shotFov, photoFree, stampLayout, stampLines, photoName } from './photomode.js';
import { GEAR, GEAR_KINDS, ACH, gearItem, PRESET_N } from './progress.js';

// ---------------- room + layout (pure) ----------------
import { ROOM, PLINTH, EYE } from './room.js';
import { painted, pen } from './pen.js';
import { keepPrograms, neverDelete } from './regain.js';
import { asksWhy } from './ready.js';
export { ROOM, PLINTH, EYE };
const _aim = new THREE.Vector3();
const WALLS = {
  back: { n: [0, 0, 1], at: (u, y) => [u, y, -ROOM.z + 0.06] },
  right: { n: [-1, 0, 0], at: (u, y) => [ROOM.x - 0.06, y, u] },
  left: { n: [1, 0, 0], at: (u, y) => [-ROOM.x + 0.06, y, -u] },
  front: { n: [0, 0, -1], at: (u, y) => [-u, y, ROOM.z - 0.06] },
};
export const KINDS = Object.keys(GEAR_KINDS);          // frame, jersey, helmet, rims
export const STATIONS = [
  { id: 'bike', name: 'Bike' },
  { id: 'you', name: 'Rider' },          // who rides it: you stand by the bike for this too
  { id: 'frame', name: 'Frames', wall: 'back', u: 0, y: 2.2, cols: 4, rows: 0, du: 0.82, dy: 0.66, size: [0.74, 0.46] },
  { id: 'jersey', name: 'Jerseys', wall: 'left', u: -2.3, y: 1.7, cols: 7, rows: 0, du: 0.74, dy: 1.05, size: [0.72, 0.8] },
  { id: 'helmet', name: 'Helmets', wall: 'left', u: 2.6, y: 1.6, cols: 5, rows: 0, du: 0.46, dy: 0.6, size: [0.34, 0.26] },
  { id: 'rims', name: 'Rims', wall: 'right', u: -2.2, y: 1.85, cols: 3, rows: 0, du: 0.6, dy: 0.64, size: [0.48, 0.48] },
  { id: 'trophy', name: 'Trophies', wall: 'front', u: -3.2, y: 1.68, cols: 16, rows: 0, du: 0.27, dy: 0.42, size: [0.2, 0.32] },
];
const byBike = (id) => id === 'bike' || id === 'you';
export const stationById = (id) => STATIONS.find((s) => s.id === id);
export const keyOf = (kind, id) => `${kind}:${id}`;

// every piece of kit and every achievement trophy gets a spot on its wall.
// returns [{ kind: 'gear'|'trophy', id ('kind:id' for gear), station, pos: [x,y,z], n: [nx,0,nz] }]
export function layout(gear = GEAR, achs = ACH) {
  const out = [];
  for (const st of STATIONS) {
    if (!st.wall) continue;
    const items = st.id === 'trophy' ? achs.map((a) => ({ kind: 'trophy', id: a.id })) : (gear[st.id] || []).map((g) => ({ kind: 'gear', id: keyOf(st.id, g.id) }));
    const n = items.length; if (!n) continue;
    const cols = st.cols || Math.ceil(n / (st.rows || 1));
    const rows = Math.ceil(n / cols);
    const W = WALLS[st.wall];
    items.forEach((it, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      const inRow = r === rows - 1 ? n - r * cols : cols;
      const u = st.u + (c - (inRow - 1) / 2) * st.du;
      const y = st.y + ((rows - 1) / 2 - r) * st.dy;
      out.push({ ...it, station: st.id, pos: W.at(u, y), n: W.n });
    });
  }
  return out;
}
// the box a station's items cover (item size included), for framing the camera
export function stationBox(stId, lay) {
  const st = stationById(stId);
  const its = lay.filter((l) => l.station === stId);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const [w, h] = st.size;
  for (const it of its) {
    const side = it.n[0] !== 0 ? [0, 0, 1] : [1, 0, 0];   // along the wall
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const p = [it.pos[0] + side[0] * sx * w / 2, it.pos[1] + sy * h / 2, it.pos[2] + side[2] * sx * w / 2];
      for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); }
    }
  }
  return { min, max, n: its.length ? its[0].n : [0, 0, 1] };
}
// The shop lamp of a wall comes along its rail to the kit you look at (the jerseys hung in the dark next to where it stood):
// which of the lamps (back, right, left, front), where it goes and what it points at. Far enough out to light all of a wide rail
export function lampOver(box) {
  const { min, max, n } = box, c = [0, 1, 2].map((k) => (min[k] + max[k]) / 2), wide = n[0] ? max[2] - min[2] : max[0] - min[0], out = Math.min(4, Math.max(2.4, wide * 0.72));
  return { lamp: n[2] === 1 ? 0 : n[0] === -1 ? 1 : n[0] === 1 ? 2 : 3, pos: [c[0] + n[0] * out, ROOM.h - 0.15, c[2] + n[2] * out], at: [c[0], c[1] - 0.1, c[2]] };
}

// Where the camera stands to show a whole station in the part of the screen the HUD leaves free.
// view = { aspect: free width / free height, vfov: the camera's vertical fov (deg), frac: free height /
// screen height }. The view is centred on the free area (Garage.resize). Returns { pos, look }.
export function fitView(box, view, margin = 1.12) {
  const c = [0, 1, 2].map((k) => (box.min[k] + box.max[k]) / 2);
  const along = box.n[0] !== 0 ? (box.max[2] - box.min[2]) : (box.max[0] - box.min[0]);
  const halfW = along / 2, halfH = (box.max[1] - box.min[1]) / 2;
  const t = Math.tan((view.vfov * Math.PI / 180) / 2) * (view.frac || 1);
  let d = Math.max(halfH / t, halfW / (t * view.aspect)) * margin + 0.08;
  d = Math.max(1.4, d);
  const pos = [c[0] + box.n[0] * d, c[1], c[2] + box.n[2] * d];
  const cl = clampWalk(pos[0], pos[2], 0.25);
  return { pos: [cl.x, Math.min(3.2, Math.max(0.9, pos[1])), cl.z], look: c, dist: d };
}
export const BIKE_VIEW = (view) => {
  // the bike, rider and turntable (2.8 m wide, 2 m tall) from the front-right three-quarter, a little
  // above: the diagonal leaves room to step back far enough even on a tall phone screen
  const t = Math.tan((view.vfov * Math.PI / 180) / 2) * (view.frac || 1);
  const dir = [0.5, 0.866];
  const room = Math.min((ROOM.z - 0.35 - PLINTH.z) / dir[1], (ROOM.x - 0.35 - PLINTH.x) / dir[0]);
  const d = Math.min(room, Math.max(3.4, 1.15 / t, 1.6 / (t * view.aspect)));
  return { pos: [PLINTH.x + dir[0] * d, 1.55, PLINTH.z + dir[1] * d], look: [PLINTH.x, 0.95, PLINTH.z], dist: d };
};

// is the bike in the way between the camera and what it looks at? (then it fades out)
export function bikeBlocks(cam, look) {
  const ax = look[0] - cam[0], az = look[2] - cam[2], L2 = ax * ax + az * az;
  if (L2 < 1e-6) return false;
  const u = ((PLINTH.x - cam[0]) * ax + (PLINTH.z - cam[2]) * az) / L2;
  if (u <= 0 || u >= 1) return false;
  const px = cam[0] + ax * u - PLINTH.x, pz = cam[2] + az * u - PLINTH.z;
  return Math.hypot(px, pz) < 1.0;
}

// walking: inside the walls and never through the turntable
export function clampWalk(x, z, pad = 0.4) {
  x = Math.max(-ROOM.x + pad, Math.min(ROOM.x - pad, x));
  z = Math.max(-ROOM.z + pad, Math.min(ROOM.z - pad, z));
  const dx = x - PLINTH.x, dz = z - PLINTH.z, d = Math.hypot(dx, dz), R = PLINTH.r + 0.35;
  if (d < R) { const k = d > 1e-6 ? R / d : 0; if (k) { x = PLINTH.x + dx * k; z = PLINTH.z + dz * k; } else z = PLINTH.z + R; }
  return { x, z };
}

// what locked kit needs, with live numbers (p = Progress from progress.js)
export function lockInfo(kind, g, p) {
  if (!g) return null;
  if (p.has(kind, g.id)) return { locked: false, text: 'Unlocked' };
  if (g.level) { const L = p.level.level; return { locked: true, text: `Reach rider level ${g.level}`, sub: `You are level ${L}`, pct: Math.min(1, L / g.level) }; }
  const a = ACH.find((x) => x.id === g.unlock);
  if (!a) return { locked: true, text: 'Locked' };
  const v = Math.min(a.goal, p.value(a.stat));
  return { locked: true, text: `Achievement: ${a.name}`, sub: `${a.desc}. ${fmtA(v, a.fmt)} / ${fmtA(a.goal, a.fmt)}`, pct: v / a.goal };
}
export function fmtA(v, f) {
  if (f === 'm') return `${Math.round(v).toLocaleString('en-US')} m`;
  if (f === 'km') return `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)} km`;
  if (f === 'kmh') return `${Math.round(v * 3.6)} km/h`;
  if (f === 's') return v >= 120 ? `${Math.floor(v / 60)} min` : `${(Math.floor(v * 10) / 10).toString()} s`;
  return Math.floor(v).toLocaleString('en-US');
}

// ---------------- textures (browser only) ----------------
function tex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(pen(c), w, h);
  const t = painted(c); t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
function noiseFill(g, w, h, base, n, a) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  let seed = 7; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) { const v = r() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${a * r()})`; const s = 1 + r() * 3; g.fillRect(r() * w, r() * h, s, s); }
}
const floorTex = () => tex(512, 512, (g, w, h) => {
  noiseFill(g, w, h, '#77767a', 9000, 0.09);
  // trowel swirls + saw-cut joints every 2.5 m (the texture repeats every 2.5 m)
  g.strokeStyle = 'rgba(255,255,255,0.035)'; g.lineWidth = 18;
  for (let i = 0; i < 14; i++) { g.beginPath(); g.arc((i * 97) % w, (i * 173) % h, 60 + (i * 31) % 90, 0, Math.PI * 1.3); g.stroke(); }
  g.fillStyle = 'rgba(20,20,24,0.55)'; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h);
}, [5.6, 4]);
const pegTex = () => tex(256, 256, (g, w, h) => {
  noiseFill(g, w, h, '#b48f62', 2000, 0.06);
  g.fillStyle = 'rgba(40,24,10,0.8)';
  for (let y = 16; y < h; y += 32) for (let x = 16; x < w; x += 32) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
}, [2, 2]);
// neon sign: original lettering, drawn once
function neonTex(text, sub, color, color2) {
  return tex(1024, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.font = '800 132px "Chakra Petch", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = color; g.shadowBlur = 34; g.strokeStyle = color; g.lineWidth = 9; g.strokeText(text, w / 2, h * 0.42);
    g.shadowBlur = 12; g.lineWidth = 3; g.strokeStyle = '#ffffff'; g.strokeText(text, w / 2, h * 0.42);
    g.font = '700 46px Manrope, sans-serif'; g.shadowColor = color2; g.shadowBlur = 20; g.fillStyle = color2; g.fillText(sub, w / 2, h * 0.84);
  });
}
function star(g, x, y, r, col) { g.fillStyle = col; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill(); }
function padlock(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.strokeStyle = '#d9dbe6'; g.lineWidth = 6; g.beginPath(); g.arc(0, -10, 13, Math.PI, 0); g.stroke();
  g.fillStyle = '#d9dbe6'; g.fillRect(-19, -10, 38, 30); g.fillStyle = '#20222e'; g.fillRect(-3, -2, 6, 12); g.restore();
}
export const inkOf = (hex) => { const c = new THREE.Color(hex), v = ink([c.r, c.g, c.b]); return '#' + c.setRGB(v, v, v).getHexString(); };   // the print on a jersey of this colour
function luma(hex) { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; }


// ---------------- geometry ----------------
function merge(parts) {
  // parts: [geometry] -> one BufferGeometry (positions, normals, uvs)
  const geos = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const n = geos.reduce((s, g) => s + g.attributes.position.count, 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let o = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}
const plankTex = () => tex(512, 512, (g, w, h) => {
  let seed = 11; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let x = 0; x < w; x += 64) {
    const l = 26 + r() * 10; g.fillStyle = `hsl(${24 + r() * 8},${30 + r() * 12}%,${l}%)`; g.fillRect(x, 0, 64, h);
    g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 1;
    for (let i = 0; i < 9; i++) { g.beginPath(); const ox = x + 6 + r() * 52; g.moveTo(ox, 0); g.bezierCurveTo(ox + 6, h * 0.3, ox - 6, h * 0.6, ox + 3, h); g.stroke(); }
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(x, 0, 3, h);
  }
  g.fillStyle = 'rgba(8,14,12,0.25)'; g.fillRect(0, 0, w, h);
}, [7, 2.2]);
// the view out of the roller door: original painted ridgelines, sky and a bike trail
const vistaTex = () => tex(2048, 768, (g, w, h) => {
  const sky = g.createLinearGradient(0, 0, 0, h * 0.7); sky.addColorStop(0, '#6fa8dc'); sky.addColorStop(0.6, '#bcd9ec'); sky.addColorStop(1, '#f4e3c6');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  let seed = 4; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = 'rgba(255,255,255,0.75)'; for (let i = 0; i < 8; i++) { const x = r() * w, y = 40 + r() * 160; for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(x + k * 40, y + Math.sin(k) * 8, 70, 20, 0, 0, 7); g.fill(); } }
  const ridge = (base, amp, col, snow) => {
    g.fillStyle = col; g.beginPath(); g.moveTo(0, h);
    const pts = []; for (let x = 0; x <= w; x += 16) { const y = base - amp * (0.55 * Math.abs(Math.sin(x * 0.0021 + base)) + 0.3 * Math.abs(Math.sin(x * 0.0057 + amp)) + 0.15 * Math.sin(x * 0.019)); pts.push([x, y]); g.lineTo(x, y); }
    g.lineTo(w, h); g.fill();
    if (snow) { g.fillStyle = 'rgba(255,255,255,0.85)'; for (const [x, y] of pts) if (y < base - amp * 0.62) g.fillRect(x, y, 16, (base - amp * 0.62 - y) * 0.7); }
  };
  ridge(h * 0.5, 260, '#7f93a8', true); ridge(h * 0.62, 180, '#55705e', false); ridge(h * 0.76, 120, '#3c5a3f', false);
  g.fillStyle = '#2d4a30'; for (let i = 0; i < 260; i++) { const x = r() * w, y = h * 0.7 + r() * h * 0.3, s = 10 + r() * 26; g.beginPath(); g.moveTo(x, y - s * 2); g.lineTo(x - s * 0.6, y); g.lineTo(x + s * 0.6, y); g.fill(); }
  g.strokeStyle = '#b98d5a'; g.lineWidth = 9; g.beginPath(); g.moveTo(w * 0.1, h); g.bezierCurveTo(w * 0.35, h * 0.86, w * 0.3, h * 0.8, w * 0.55, h * 0.74); g.stroke();
});

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
function tubeGeo(a, b, r) {
  const d = b.clone().sub(a), L = d.length();
  const g = new THREE.CylinderGeometry(r, r, L, 8, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  const m = a.clone().add(b).multiplyScalar(0.5); g.translate(m.x, m.y, m.z);
  return g;
}
// a hung frame: a trail bike's front triangle + rear end, drawn flat on the wall (bike scale x0.62)
function frameGeo() {
  const s = 0.62, P = (x, y) => V(x * s, y * s, 0);
  const R = P(-0.59, -0.04), BB = P(-0.1, -0.08), ST = P(-0.24, 0.44), HT = P(0.43, 0.55), HB = P(0.47, 0.39);
  return merge([tubeGeo(ST, HT, 0.024), tubeGeo(BB, HB, 0.03), tubeGeo(BB, ST, 0.024), tubeGeo(HB, HT, 0.034), tubeGeo(BB, R, 0.016), tubeGeo(P(-0.3, 0.25), R, 0.014),
    tubeGeo(P(-0.27, 0.32), P(-0.27, 0.6), 0.017)]);
}
function frameDarkGeo() {
  const s = 0.62, P = (x, y) => V(x * s, y * s, 0);
  return merge([tubeGeo(P(-0.15, 0.05), P(-0.36, 0.27), 0.03), tubeGeo(P(0.45, 0.55), P(0.45, 0.66), 0.018)]);
}
// a riding jersey on a hanger: the shirt's outline, extruded and bevelled so it reads as cloth
export const jerseyGeo = () => {
  const sh = new THREE.Shape();
  sh.moveTo(-0.075, 0.37); sh.quadraticCurveTo(0, 0.31, 0.075, 0.37);           // collar
  sh.lineTo(0.2, 0.34); sh.lineTo(0.34, 0.17); sh.lineTo(0.27, 0.1); sh.lineTo(0.2, 0.18);   // right sleeve
  sh.lineTo(0.21, -0.36); sh.quadraticCurveTo(0, -0.39, -0.21, -0.36);           // hem
  sh.lineTo(-0.2, 0.18); sh.lineTo(-0.27, 0.1); sh.lineTo(-0.34, 0.17); sh.lineTo(-0.2, 0.34); sh.lineTo(-0.075, 0.37);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.018, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, 0, -0.02);
  return g.index ? g.toNonIndexed() : g;
};
// its yoke, as worn (src/cloth.js CUT): the shoulders in a deeper shade of the same dye, down to a seam that dips in the middle
export const yokeGeo = () => {
  const sh = new THREE.Shape(); sh.moveTo(-0.075, 0.37); sh.quadraticCurveTo(0, 0.31, 0.075, 0.37); sh.lineTo(0.2, 0.34); sh.lineTo(0.27, 0.255); sh.lineTo(0.2, 0.2); sh.lineTo(0, 0.2 - 0.2 * CUT.DIP); sh.lineTo(-0.2, 0.2); sh.lineTo(-0.27, 0.255); sh.lineTo(-0.2, 0.34); sh.lineTo(-0.075, 0.37);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.044, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.019, bevelSegments: 3, curveSegments: 8 }); g.translate(0, 0, -0.022); return g.index ? g.toNonIndexed() : g;
};
// what a jersey's print looks like, small: a CSS background for each of YOU.print, in that order (src/cloth.js wearCloth)
export const printCss = (n, dye, print) => [`repeating-linear-gradient(160deg,${dye} 0 6px,${print} 6px 9px)`, `repeating-linear-gradient(0deg,${dye} 0 5px,${print} 5px 8px)`, `linear-gradient(135deg,${dye} 0 40%,${print} 40% 62%,${dye} 62%)`, `linear-gradient(90deg,${dye} 0 48%,${print} 48% 54%,${deepOf(dye)} 54%)`, dye, `linear-gradient(180deg,${dye} 25%,${print})`][n];
export const deepOf = (hex) => '#' + new THREE.Color(hex).multiplyScalar(CUT.DEEP).getHexString();
// its print, as worn (src/cloth.js PRINT): two stripes rising from the middle to the flanks, a hoop round each sleeve
export const printGeo = () => {
  const bar = (w, h, x, y, turn) => { const b = new THREE.BoxGeometry(w, h, 0.012); b.rotateZ(turn); b.translate(x, y, 0.046); return b; }, out = [];
  for (const s of [1, -1]) {
    for (const y of [-0.22, -0.15]) out.push(bar(0.225, PRINT.WIDE * 1.2, 0.103 * s, y + 0.103 * PRINT.UP, Math.atan(PRINT.UP) * s));
    for (const k of [0.68]) out.push(bar(0.02, 0.112, (0.2 + 0.105 * k) * s, 0.26 - 0.125 * k, -0.87 * s));   // (across the sleeve)
  }
  return merge(out);
};
const helmetGeo = () => {
  const shell = new THREE.SphereGeometry(0.15, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.6);
  const visor = new THREE.BoxGeometry(0.22, 0.02, 0.1); visor.rotateX(-0.3); visor.translate(0, 0.04, 0.15);
  const vent = []; for (const x of [-0.05, 0, 0.05]) { const v = new THREE.BoxGeometry(0.022, 0.012, 0.16); v.translate(x, 0.15, 0); vent.push(v); }
  return merge([shell, visor, ...vent]);
};
const rimGeo = () => {
  const rim = new THREE.TorusGeometry(0.21, 0.012, 6, 36);
  const sp = []; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; sp.push(tubeGeo(V(0, 0, 0), V(Math.cos(a) * 0.21, Math.sin(a) * 0.21, 0), 0.0035)); }
  const hub = new THREE.CylinderGeometry(0.03, 0.03, 0.09, 12); hub.rotateX(Math.PI / 2);
  return merge([rim, ...sp, hub]);
};
const tyreGeo = () => new THREE.TorusGeometry(0.235, 0.032, 8, 40);
const trophyGeo = () => {
  const base = new THREE.BoxGeometry(0.12, 0.05, 0.12); base.translate(0, 0.025, 0);
  const stem = new THREE.CylinderGeometry(0.012, 0.02, 0.08, 8); stem.translate(0, 0.09, 0);
  const pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector2(0.02 + 0.055 * Math.sin(t * Math.PI * 0.55), t * 0.12)); }
  const cup = new THREE.LatheGeometry(pts, 14); cup.translate(0, 0.13, 0);
  const handle = (s) => { const h = new THREE.TorusGeometry(0.03, 0.006, 5, 10, Math.PI); h.rotateZ(-s * Math.PI / 2); h.translate(s * 0.07, 0.2, 0); return h; };
  return merge([base, stem, cup, handle(1), handle(-1)]);
};

// ---------------- the Garage ----------------
export class Garage {
  // root: the #garage element (holds #gCanvas + the HUD).
  // h: { progress, look() -> { frame, jersey, helmet, rims } ids, lookOf(ids) -> buildRider options,
  //      equip(kind, id), coarse, onClose() }
  constructor(root, h) {
    this.root = root; this.h = h;
    this.canvas = root.querySelector('#gCanvas');
    this.station = 'bike';
    this.sel = null; this.preview = null;
    this.keys = new Set();
    this.cam = { pos: new THREE.Vector3(0, EYE, 4.2), yaw: 0, pitch: -0.08 };
    this.glide = null; this.built = false; this.running = false;
    this.spin = 0; this.spinUser = 0; this.t = 0;
    root.querySelector('#gDone').addEventListener('click', () => this.close());
  }
  open(station = 'bike') {
    if (!this.built) this.build();
    this.lay = this.lay || layout();
    this.preview = null; this.sel = null;
    this.refreshItems();
    if (!this.light) this.setLight('day');
    this.root.classList.remove('hide');
    this.station = station;
    const hint = this.root.querySelector('#gHint');
    if (hint) hint.textContent = say('garage', this.h.coarse);
    this.renderStations(); this.renderPanel();
    this.resize();
    this.go(station, true);
    if (!this.running) { this.running = true; this.last = performance.now(); requestAnimationFrame(this.frame); }
  }
  close() { if (this.photo) this.exitPhoto(); this.root.classList.add('hide'); this.preview = null; if (this.h.onClose) this.h.onClose(); }
  isOpen() { return !this.root.classList.contains('hide'); }
  // a 3/4 portrait of a rider in this kit, for the profile page (JPEG data URL; null if WebGL is off)
  portrait(ids, w = 300, h = 380) {
    try {
      if (!this.built) this.build();
      if (this.isOpen()) return null;
      this.setRider(ids);
      this.items.visible = false;
      const r = this.renderer; r.setPixelRatio(1); r.setSize(w * 2, h * 2, false);
      const cam = new THREE.PerspectiveCamera(32, w / h, 0.1, 60);
      cam.position.set(PLINTH.x + 2.4, 1.5, PLINTH.z + 3.0); cam.lookAt(PLINTH.x, 0.95, PLINTH.z);
      this.rider.rotation.y = -0.5;
      r.render(this.scene, cam);
      const url = this.canvas.toDataURL('image/jpeg', 0.86);
      this.items.visible = true; r.setPixelRatio(this.pr);
      this.setRider(this.h.look());
      return url;
    } catch (e) { return null; }
  }

  build() {
    this.built = true;
    const coarse = this.h.coarse;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' }); r.debug.checkShaderErrors = asksWhy(navigator, location);
    if (this.h.shy) neverDelete(r.getContext());
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true; r.shadowMap.type = coarse ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.pr = Math.min(window.devicePixelRatio || 1, coarse ? 1.6 : 2); r.setPixelRatio(this.pr);
    const S = this.scene = new THREE.Scene(); indoors(S);
    S.background = new THREE.Color('#9cc3e0');
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.05, 120); this.camera.rotation.order = 'YXZ';
    const std = (o) => new THREE.MeshStandardMaterial(o);

    // light: afternoon sun pours in through the open door, cool sky fill, shop lights over the stations
    const L = this.L = { washes: [] };
    S.add(L.hemi = new THREE.HemisphereLight('#cfe2ff', '#3a2a1a', 0.55));
    const sun = L.sun = new THREE.DirectionalLight('#ffe2b8', 2.2);
    sun.position.set(-3.5, 6.5, 11); sun.target.position.set(0, 0, 0); S.add(sun, sun.target);
    sun.castShadow = true; sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 1, far: 26 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
    for (const [x, z, tx, tz] of [[0, -2.4, 0, -ROOM.z], [ROOM.x - 2.4, 0, ROOM.x, 0], [-ROOM.x + 2.4, 0, -ROOM.x, 0], [3.2, ROOM.z - 2.4, 3.2, ROOM.z]]) {
      const w = new THREE.SpotLight('#fff1dc', 20, 11, 0.95, 0.75, 1.3); w.position.set(x, ROOM.h - 0.15, z); w.target.position.set(tx, 1.5, tz); S.add(w, w.target); L.washes.push(w);
    }
    const spot = new THREE.SpotLight('#fff3e0', 26, 10, 0.5, 0.55, 1.5); spot.position.set(PLINTH.x, ROOM.h - 0.1, PLINTH.z + 0.6); spot.target.position.set(PLINTH.x, 0.7, PLINTH.z); S.add(spot, spot.target); L.spot = spot;

    // shell: polished concrete, timber walls, the front wall open on the left (roller door up)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x * 2, ROOM.z * 2).rotateX(-Math.PI / 2), std({ map: floorTex(), roughness: 0.5, metalness: 0.05 }));
    floor.receiveShadow = true; S.add(floor);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x * 2, ROOM.z * 2).rotateX(Math.PI / 2), std({ color: '#2a2622', roughness: 0.9 })); ceil.position.y = ROOM.h; S.add(ceil);
    const wood = std({ map: plankTex(), roughness: 0.85 });
    const wall = (w, h, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wood); m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true; S.add(m); };
    wall(ROOM.x * 2, ROOM.h, 0, ROOM.h / 2, -ROOM.z, 0);
    wall(ROOM.z * 2, ROOM.h, -ROOM.x, ROOM.h / 2, 0, Math.PI / 2);
    wall(ROOM.z * 2, ROOM.h, ROOM.x, ROOM.h / 2, 0, -Math.PI / 2);
    const D0 = -6.2, D1 = -0.6, DH = 3.1;                                       // the door opening, x and height
    wall(ROOM.x + D0, ROOM.h, (-ROOM.x + D0) / 2, ROOM.h / 2, ROOM.z, Math.PI);
    wall(ROOM.x - D1, ROOM.h, (D1 + ROOM.x) / 2, ROOM.h / 2, ROOM.z, Math.PI);
    wall(D1 - D0, ROOM.h - DH, (D0 + D1) / 2, (DH + ROOM.h) / 2, ROOM.z, Math.PI);
    const steel = std({ color: '#3a3f47', roughness: 0.4, metalness: 0.7 });
    const box = (w, h, d, mat, x, y, z, cast = false) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; S.add(m); return m; };
    box(D1 - D0 + 0.2, 0.35, 0.35, steel, (D0 + D1) / 2, DH + 0.17, ROOM.z - 0.1);   // rolled-up door drum
    // outside: a gravel apron, then the mountains
    const out = new THREE.Mesh(new THREE.PlaneGeometry(40, 30).rotateX(-Math.PI / 2), std({ color: '#8a7a5e', roughness: 1 })); out.position.set(-3, -0.01, ROOM.z + 15); out.receiveShadow = true; S.add(out);
    const vista = new THREE.Mesh(new THREE.PlaneGeometry(60, 22.5), new THREE.MeshBasicMaterial({ map: vistaTex(), toneMapped: false, fog: false })); vista.position.set(-3.4, 8, ROOM.z + 26); vista.rotation.y = Math.PI; S.add(vista); L.vista = vista.material;
    // sign over the door
    const neon = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.75), new THREE.MeshBasicMaterial({ map: neonTex('DIRTLINE', 'THE GARAGE', '#ff7a2f', '#ffd27a'), transparent: true, toneMapped: false }));
    neon.position.set((D0 + D1) / 2, 3.85, ROOM.z - 0.05); neon.rotation.y = Math.PI; S.add(neon);

    // turntable with a rubber mat
    const pl = new THREE.Mesh(new THREE.CylinderGeometry(PLINTH.r, PLINTH.r + 0.05, PLINTH.h, 56), std({ color: '#2c2f36', roughness: 0.45, metalness: 0.4 }));
    pl.position.set(PLINTH.x, PLINTH.h / 2, PLINTH.z); pl.receiveShadow = true; S.add(pl);
    const mat = new THREE.Mesh(new THREE.CircleGeometry(PLINTH.r - 0.04, 64).rotateX(-Math.PI / 2), std({ roughness: 0.85, map: tex(512, 512, (g, w, h) => {
      g.fillStyle = '#23262c'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,255,255,0.05)'; g.lineWidth = 3; for (let i = -h; i < h * 2; i += 18) { g.beginPath(); g.moveTo(0, i); g.lineTo(w, i - w * 0.4); g.stroke(); }
      g.font = '800 58px "Chakra Petch", Impact, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,122,47,0.22)'; g.fillText('DIRTLINE', w / 2, h * 0.86);
    }) }));
    mat.position.set(PLINTH.x, PLINTH.h + 0.002, PLINTH.z); mat.receiveShadow = true; S.add(mat);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(PLINTH.r + 0.01, 0.015, 6, 64).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff7a2f', toneMapped: false }));
    ring.position.set(PLINTH.x, PLINTH.h, PLINTH.z); S.add(ring); this.ringMat = ring.material;

    // fixtures behind each station
    const pine = std({ color: '#a7804f', roughness: 0.75 });
    box(3.4, 2.9, 0.05, std({ map: pegTex(), roughness: 0.8 }), 0, 2.2, -ROOM.z + 0.03);                    // frame wall pegboard
    for (const y of [2.6, 1.55]) { const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 5.3, 8).rotateX(Math.PI / 2), steel); rail.position.set(-ROOM.x + 0.25, y, 2.3); S.add(rail); }
    for (const y of [1.124, 1.724]) box(0.38, 0.03, 2.4, pine, -ROOM.x + 0.19, y - 0.015, -2.6);              // helmet shelves
    box(0.04, 2.0, 2.2, std({ map: pegTex(), roughness: 0.8 }), ROOM.x - 0.03, 1.85, -2.2);                 // rim pegboard
    box(0.7, 0.92, 2.6, pine, ROOM.x - 0.36, 0.46, 2.0, true);                                              // workbench
    box(0.5, 0.04, 2.4, steel, ROOM.x - 0.3, 0.94, 2.0);
    for (let i = 0; i < 5; i++) box(0.04, 0.3, 0.05, steel, ROOM.x - 0.06, 1.7, 1.2 + i * 0.4);             // tools on the wall
    box(4.4, 2.95, 0.04, std({ color: '#2b2521', roughness: 0.7 }), 3.2, 1.68, ROOM.z - 0.03);               // trophy case back
    const shelf = std({ color: '#efe6d8', emissive: '#efe6d8', emissiveIntensity: 0.25 });
    { const T = STATIONS.find((st) => st.id === 'trophy'), rows = Math.ceil(ACH.length / T.cols); for (let i = 0; i < rows; i++) box(4.3, 0.02, 0.26, shelf, 3.2, T.y + ((rows - 1) / 2 - i) * T.dy - T.size[1] / 2 - 0.01, ROOM.z - 0.16); }   // (one under every row of trophies)
    // a work stand and a spare wheel by the bench, for the shop feel
    const stand = new THREE.Mesh(tubeGeo(V(0, 0, 0), V(0, 1.2, 0), 0.02), steel); stand.position.set(5.2, 0, 4.0); S.add(stand);

    this.shine();   // (drawn on the graphics card alone: a crash there takes it)
    this.canvas.addEventListener('webglcontextlost', () => { this.canvas.style.visibility = 'hidden'; });
    this.canvas.addEventListener('webglcontextrestored', () => { this.shine(); this.canvas.style.visibility = ''; });

    this.riderRoot = new THREE.Group(); this.riderRoot.position.set(PLINTH.x, PLINTH.h, PLINTH.z); S.add(this.riderRoot);
    this.spin = 0; this.spinUser = 0; this.hop = null; this.t = 0;
    this.setRider(this.h.look());

    this.geo = { frame: frameGeo(), frameDark: frameDarkGeo(), jersey: jerseyGeo(), helmet: helmetGeo(), rim: rimGeo(), tyre: tyreGeo(), trophy: trophyGeo(), stripe: printGeo(), yoke: yokeGeo(), hanger: (() => { const t = new THREE.TorusGeometry(0.018, 0.004, 5, 10, Math.PI * 1.4); t.translate(0, 0.43, 0); const bar = new THREE.CylinderGeometry(0.004, 0.004, 0.44, 5).rotateZ(Math.PI / 2); bar.translate(0, 0.38, 0); return merge([t, bar]); })() };
    this.mats = new Map();
    this.items = new THREE.Group(); S.add(this.items);
    this.pick = []; this.ray = new THREE.Raycaster();
    this.bind();
  }
  // what the shop's metal and paint mirror
  shine() {
    try {
      const pm = new THREE.PMREMGenerator(this.renderer);
      const env = new THREE.Scene(); env.background = new THREE.Color('#3b3a38');
      const sky = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ color: '#cfe4ff', side: THREE.DoubleSide })); sky.position.set(-3.4, 1.6, ROOM.z); env.add(sky);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(8, 0.1, 0.5), new THREE.MeshBasicMaterial({ color: '#fff1dc' })); lamp.position.set(0, ROOM.h, 0); env.add(lamp);
      const was = this.scene.environment; this.scene.environment = pm.fromScene(env, 0.02, 0.1, 30).texture; this.scene.environmentIntensity = 0.6;
      pm.dispose(); if (was) was.dispose();
    } catch (e) { /* plain lighting */ }
  }
  // (re)build the rider + bike in a kit (ids per kind)
  setRider(ids) {
    if (this.rider) { this.riderRoot.remove(this.rider); disposeRider(this.rider); }
    this.rider = buildRider(this.h.lookOf(ids));
    this.rider.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.rider.rotation.order = 'YXZ';          // heading, then pitch, then roll in the bike's own frame
    this.riderRoot.add(this.rider); this.fadeMats = null; this.fade = 1;
    poseRider(this.rider, { crouch: 0.1 });
  }
  mat(color, opts = {}) {
    const k = `${color}|${opts.metal ? 1 : 0}|${opts.dim ? 1 : 0}`;
    if (!this.mats.has(k)) {
      const c = new THREE.Color(color || '#888');
      if (opts.dim) { const hsl = {}; c.getHSL(hsl); c.setHSL(hsl.h, hsl.s * 0.35, hsl.l * 0.55); }
      this.mats.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: opts.metal ? 0.22 : 0.55, metalness: opts.metal ? 0.85 : 0.25 }));
    }
    return this.mats.get(k);
  }
  refreshItems() {
    const p = this.h.progress, look = this.h.look();
    for (const o of [...this.items.children]) { this.items.remove(o); o.traverse((m) => { if (m.isMesh && m.userData.own) { m.material.dispose(); m.geometry.dispose(); } }); }
    this.pick = []; this.byId = new Map();
    const rotFor = (n) => Math.atan2(n[0], n[2]);
    for (const it of this.lay) {
      const grp = new THREE.Group(); grp.position.set(...it.pos); grp.rotation.y = rotFor(it.n);
      let mesh, info;
      if (it.kind === 'trophy') {
        const a = ACH.find((x) => x.id === it.id), done = !!p.unlocked[it.id];
        mesh = new THREE.Mesh(this.geo.trophy, done ? this.mat('#ffcf3a', { metal: true }) : this.ghostMat || (this.ghostMat = new THREE.MeshStandardMaterial({ color: '#6a7190', roughness: 0.35, metalness: 0.5, transparent: true, opacity: 0.6 })));
        mesh.position.set(0, -0.155, 0.1);
        info = { kind: 'trophy', id: it.id, a, done };
      } else {
        const [kind, id] = it.id.split(':'), g = GEAR[kind].find((x) => x.id === id), ok = p.has(kind, id), dim = !ok;
        const m = this.mat(g.color, { metal: g.metal, dim });
        if (kind === 'frame') {
          mesh = new THREE.Mesh(this.geo.frame, m); mesh.position.set(0, -0.12, 0.08);
          const dk = new THREE.Mesh(this.geo.frameDark, this.mat('#16181d')); mesh.add(dk);
          const hook = new THREE.Mesh(this.geo.hanger, this.mat('#9aa3ad', { metal: true })); hook.position.set(0.02, -0.1, 0.06); hook.scale.setScalar(0.5); grp.add(hook);
        } else if (kind === 'jersey') {
          mesh = new THREE.Mesh(this.geo.jersey, m); mesh.position.set(0, -0.02, 0.19);
          const stripe = new THREE.Mesh(this.geo.stripe, this.mat(inkOf(g.color))); mesh.add(stripe, new THREE.Mesh(this.geo.yoke, this.mat(deepOf(g.color), { dim })));
          const hg = new THREE.Mesh(this.geo.hanger, this.mat('#cfd5de', { metal: true })); hg.position.set(0, -0.02, 0.19); grp.add(hg);
        } else if (kind === 'helmet') {
          mesh = new THREE.Mesh(this.geo.helmet, m); mesh.position.set(0, -0.13, 0.17); mesh.rotation.y = -0.5;
        } else {
          mesh = new THREE.Mesh(this.geo.rim, m); mesh.position.set(0, 0, 0.07);
          const ty = new THREE.Mesh(this.geo.tyre, this.mat('#1b1b1d')); mesh.add(ty);
        }
        mesh.castShadow = true;
        info = { kind: 'gear', id: it.id, gk: kind, g, ok, on: look[kind] === id };
        if (!ok) { const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.07), new THREE.MeshBasicMaterial({ map: lockTagTex(), transparent: true })); tag.userData.own = true; tag.position.set(0.12, 0.08, 0.3); grp.add(tag); }
      }
      mesh.userData.info = info; grp.add(mesh);
      if (info.on) {
        const st = stationById(it.station);
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.02), new THREE.MeshBasicMaterial({ color: '#ff7a2f', toneMapped: false })); bar.userData.own = true;
        bar.position.set(0, -st.size[1] / 2 - 0.06, 0.05); grp.add(bar);
      }
      this.items.add(grp); this.pick.push(mesh); this.byId.set(it.id, mesh);
    }
    this.setRider(this.preview ? { ...look, [this.preview.kind]: this.preview.id } : look);
  }

  // ---- camera ----
  freeRect() {
    const W = this.canvas.clientWidth || innerWidth, H = this.canvas.clientHeight || innerHeight;
    const cb = this.root.querySelector('#gStations')?.getBoundingClientRect();
    const top = cb && cb.height ? Math.min(H * 0.4, cb.bottom + 6) : 0;
    if (this.photo) return photoFree(W, H, this.root.querySelector('#gPhotoBar')?.getBoundingClientRect());
    const pn = this.root.querySelector('#gPanel'), b = pn && pn.getBoundingClientRect();
    if (!b || !b.width) return { x: 0, y: top, w: W, h: H - top, W, H };
    if (b.width > W * 0.8) return { x: 0, y: top, w: W, h: Math.max(120, b.top - 6 - top), W, H };
    return { x: 0, y: top, w: Math.max(160, b.left - 6), h: H - top, W, H };
  }
  viewFor(id) {
    const fr = this.freeRect(), v = { aspect: fr.w / fr.h, vfov: this.camera.fov, frac: fr.h / fr.H };
    return byBike(id) ? BIKE_VIEW(v) : fitView(stationBox(id, this.lay), v);
  }
  go(id, snap = false) {
    this.station = id;
    if (!byBike(id)) this.aim = lampOver(stationBox(id, this.lay));
    const v = this.viewFor(id);
    const dir = new THREE.Vector3(v.look[0] - v.pos[0], v.look[1] - v.pos[1], v.look[2] - v.pos[2]).normalize();
    const to = { pos: new THREE.Vector3(...v.pos), yaw: Math.atan2(-dir.x, -dir.z), pitch: Math.asin(dir.y) };
    if (snap) { this.cam.pos.copy(to.pos); this.cam.yaw = to.yaw; this.cam.pitch = to.pitch; this.glide = null; }
    else this.glide = { from: { pos: this.cam.pos.clone(), yaw: this.cam.yaw, pitch: this.cam.pitch }, to, t: 0 };
    this.renderStations();
  }
  resize() {
    const W = this.canvas.clientWidth || innerWidth, H = this.canvas.clientHeight || innerHeight;
    this.renderer.setPixelRatio(this.pr);
    this.renderer.setSize(W, H, false);
    this.camera.fov = H > W ? 62 : 55; this.camera.aspect = W / H;
    const fr = this.freeRect(), dx = W / 2 - (fr.x + fr.w / 2), dy = H / 2 - (fr.y + fr.h / 2);
    if (dx || dy) this.camera.setViewOffset(W, H, dx, dy, W, H); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }
  step(k) {
    const i = STATIONS.findIndex((s) => s.id === this.station), n = STATIONS.length;
    this.sel = null; this.go(STATIONS[(i + k + n) % n].id); this.renderPanel();
  }

  // ---- input ----
  bind() {
    const c = this.canvas;
    let drag = null;
    const pts = new Map();
    c.addEventListener('wheel', (e) => { if (!this.photo) return; e.preventDefault(); this.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) { const [a, b] = [...pts.values()]; this.pinch = Math.hypot(a.x - b.x, a.y - b.y); drag = null; return; }
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: 0, touch: e.pointerType !== 'mouse' };
    });
    c.addEventListener('pointermove', (e) => {
      if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2 && this.pinch) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (d > 0) { this.zoom(this.pinch / d); this.pinch = d; } return; }
      if (drag && e.pointerId === drag.id && this.photo) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
        this.orbit = clampOrbit({ ...this.orbit, yaw: this.orbit.yaw - dx * 0.008, pitch: this.orbit.pitch + dy * 0.006 }, this.target);
        return;
      }
      if (drag && e.pointerId === drag.id) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
        drag.moved += Math.abs(dx) + Math.abs(dy);
        if (drag.moved <= 6) return;
        if (drag.touch) { if (byBike(this.station)) this.spinUser += dx * 0.012; }
        else { this.glide = null; this.cam.yaw -= dx * 0.0045; this.cam.pitch = Math.max(-1.1, Math.min(0.9, this.cam.pitch - dy * 0.0045)); }
      } else if (e.pointerType === 'mouse') this.hoverAt(e.clientX, e.clientY);
    });
    c.addEventListener('pointerup', (e) => {
      pts.delete(e.pointerId); if (pts.size < 2) this.pinch = 0;
      if (!drag || e.pointerId !== drag.id) return;
      if (this.photo) { drag = null; return; }
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy, quick = performance.now() - drag.t < 450;
      if (drag.moved <= 6) this.tapAt(e.clientX, e.clientY);
      else if (drag.touch && !byBike(this.station) && quick && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) this.step(dx < 0 ? 1 : -1);
      else if (drag.touch && byBike(this.station) && quick && Math.abs(dy) > 70 && Math.abs(dy) > Math.abs(dx) * 1.4) this.step(dy < 0 ? 1 : -1);
      drag = null;
    });
    c.addEventListener('pointercancel', (e) => { drag = null; pts.delete(e.pointerId); this.pinch = 0; });
    addEventListener('keydown', (e) => {
      if (!this.isOpen() || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName || '')) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.code === 'Tab') return;
      e.stopImmediatePropagation();              // the game's own keys wait while you're in the garage
      if (e.code === 'Escape') { if (this.shotUrl) this.closeShot(); else if (this.photo) this.exitPhoto(); else this.close(); return; }
      if (this.photo) return;
      if (e.code === 'PageDown' || e.code === 'PageUp') { e.preventDefault(); this.step(e.code === 'PageDown' ? 1 : -1); return; }
      if (WALK_KEYS.has(e.code)) { this.keys.add(e.code); this.glide = null; e.preventDefault(); }
    }, true);
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('resize', () => { if (this.isOpen()) this.resize(); });
    this.root.querySelector('#gPhoto')?.addEventListener('click', () => this.enterPhoto());
    this.root.querySelector('#gPhotoBar')?.addEventListener('click', (e) => {
      const p = e.target.closest('[data-pose]'); if (p) { this.pose = p.dataset.pose; this.renderPhotoBar(); return; }
      const l = e.target.closest('[data-light]'); if (l) { this.setLight(l.dataset.light); this.renderPhotoBar(); return; }
      if (e.target.closest('#gpSnap')) this.snap();
      else if (e.target.closest('#gpExit')) this.exitPhoto();
    });
    this.root.querySelector('#gShot')?.addEventListener('click', (e) => {
      if (e.target.closest('#gsShare')) this.shareShot();
      else if (e.target.closest('#gsClose')) this.closeShot();
    });
    this.root.querySelector('#gStations').addEventListener('click', (e) => { const b = e.target.closest('[data-st]'); if (b) { this.sel = null; this.go(b.dataset.st); this.renderPanel(); } });
    this.root.querySelector('#gPanel').addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick]'); if (b) { this.select(b.dataset.pick); return; }
      const bk = e.target.closest('[data-bike]'); if (bk) { if (bk.dataset.bike !== this.h.look().bike) { this.h.equip('bike', bk.dataset.bike); this.setRider(this.h.look()); this.bunnyhop(); this.renderPanel(); } return; }
      const su = e.target.closest('[data-setup]'); if (su) { const [k, id] = su.dataset.setup.split(':'), at = su.closest('#gPanel').scrollTop; if (id !== this.h.look()[k]) { this.h.equip(k, id); if (k === 'tyres') this.setRider(this.h.look()); this.bunnyhop(); this.renderPanel(); this.root.querySelector('#gPanel').scrollTop = at; } return; }
      const y = e.target.closest('[data-you]'); if (y) { const [k, n] = y.dataset.you.split(':'), at = y.closest('#gPanel').scrollTop; this.h.equip('you', withPart(this.h.look().you, k, +n)); this.setRider(this.h.look()); this.renderPanel(); this.root.querySelector('#gPanel').scrollTop = at; return; }
      const w = e.target.closest('[data-wear]'); if (w) { this.wearPreset(+w.dataset.wear); return; }
      const sv = e.target.closest('[data-psave]'); if (sv) { if (this.h.progress.savePreset(+sv.dataset.psave, this.h.look())) { this.h.onChange?.(); this.renderPanel(); } return; }
      const cl = e.target.closest('[data-pclear]'); if (cl) { if (this.h.progress.clearPreset(+cl.dataset.pclear)) { this.h.onChange?.(); this.renderPanel(); } return; }
      const s = e.target.closest('[data-go]'); if (s) { this.go(s.dataset.go); this.renderPanel(); }
    });
  }
  hit(cx, cy) {
    const b = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((cx - b.left) / b.width) * 2 - 1, -((cy - b.top) / b.height) * 2 + 1), this.camera);
    const h = this.ray.intersectObjects([...this.pick, this.riderRoot], true)[0];
    if (!h) return null;
    let o = h.object; while (o && !o.userData.info && o !== this.riderRoot) o = o.parent;
    if (o === this.riderRoot) return { kind: 'bike' };
    return o ? o.userData.info : null;
  }
  hoverAt(x, y) {
    const t = performance.now(); if (t - (this.hoverT || 0) < 60) return; this.hoverT = t;
    const info = this.hit(x, y);
    this.canvas.style.cursor = info ? 'pointer' : 'grab';
    this.hover = info && info.id ? this.byId.get(info.id) : null;
  }
  tapAt(x, y) {
    const info = this.hit(x, y);
    if (!info) return;
    if (info.kind === 'bike') { this.go('bike'); this.renderPanel(); this.bunnyhop(); return; }
    this.select(info.id);
  }
  select(key) {
    const p = this.h.progress;
    if (key.includes(':')) {
      const [kind, id] = key.split(':');
      if (!GEAR[kind] || !GEAR[kind].some((g) => g.id === id)) return;
      if (this.station !== kind) this.go(kind);
      if (p.has(kind, id)) {
        this.preview = null;
        if (this.h.look()[kind] !== id) { this.h.equip(kind, id); this.refreshItems(); this.bunnyhop(); }
      } else {
        this.preview = { kind, id };
        this.setRider({ ...this.h.look(), [kind]: id }); this.bunnyhop();
      }
      this.sel = key;
    } else if (ACH.some((a) => a.id === key)) { if (this.station !== 'trophy') this.go('trophy'); this.sel = key; }
    this.renderPanel();
  }
  bunnyhop() { if (!this.hop) this.hop = { t: 0 }; }

  // ---- who rides it: skin, hair, print, shorts, goggles, socks (src/person.js), all free ----
  youHTML() {
    const look = this.h.look(), one = person(look.you), dye = gearItem('jersey', look.jersey).color, print = inkOf(dye);
    return `<h3>You</h3><p>All free. Friends see you like this too.</p>${PARTS.map((k) => `<div class="gyou"><span>${YOU[k].name}<b>${esc(YOU[k].all[one[k]].name)}</b></span><div role="radiogroup" aria-label="${YOU[k].name}">${YOU[k].all.map((o, i) => `<button type="button" role="radio" aria-checked="${one[k] === i}" data-you="${k}:${i}" title="${esc(o.name)}" aria-label="${esc(o.name)}"><i style="background:${k === 'print' ? printCss(i, dye, print) : o.color || 'repeating-linear-gradient(135deg,#0000 0 5px,#fff5 5px 7px)'}"></i></button>`).join('')}</div></div>`).join('')}`;
  }
  // ---- saved setups: one tap puts a whole bike setup on ----
  presetsHTML() {
    const p = this.h.progress, on = p.matchPreset(this.h.look()), cells = [];
    for (let i = 0; i < PRESET_N; i++) {
      const pr = p.preset(i);
      if (!pr) { cells.push(`<div class="gpre empty"><button data-psave="${i}" type="button"><b>+ Save setup ${i + 1}</b><small>Keep this bike and kit</small></button></div>`); continue; }
      const kit = {}; for (const k of KINDS) kit[k] = gearItem(k, pr.ids[k] || this.h.look()[k]);
      const locked = p.presetPlan(i).locked.length;
      cells.push(`<div class="gpre${on === i ? ' on' : ''}"><button data-wear="${i}" type="button"><span class="gsw">${KINDS.map((k) => `<i style="${sw(kit[k])}"></i>`).join('')}</span><b>Setup ${i + 1}${on === i ? ' · on' : ''}</b><small>${esc(kit.frame.name)}${locked ? ` · ${locked} locked` : ''}</small></button><span><button data-psave="${i}" type="button" title="Save this bike as setup ${i + 1}" aria-label="Save over setup ${i + 1}">Save</button><button data-pclear="${i}" type="button" title="Clear setup ${i + 1}" aria-label="Clear setup ${i + 1}">✕</button></span></div>`);
    }
    return `<div class="gsec">Saved setups</div><div class="gpres">${cells.join('')}</div>`;
  }
  wearPreset(i) {
    const plan = this.h.progress.presetPlan(i), look = this.h.look();
    const put = plan.put.filter(([k, id]) => look[k] !== id);
    for (const [k, id] of put) this.h.equip(k, id);
    if (put.length) { this.preview = null; this.refreshItems(); this.bunnyhop(); }
    this.renderPanel();
    return { put, locked: plan.locked };
  }

  // ---- photo mode: pose, light, orbit, snap ----
  enterPhoto() {
    if (this.photo) return;
    this.photo = true; this.preview = null; this.hop = null; this.pose = this.pose || 'ride';
    this.root.classList.add('photo');
    this.setRider(this.h.look());
    this.renderPhotoBar(); this.resize();
    this.target = targetFor(poseById(this.pose));
    const fr = this.freeRect();
    this.orbit = clampOrbit({ yaw: OPEN_YAW, pitch: 0.12, dist: fitDist(shotFov(this.camera.fov, fr.h, fr.H), fr.w / fr.h) }, this.target);
  }
  exitPhoto() {
    if (!this.photo) return;
    this.photo = false; this.closeShot();
    this.root.classList.remove('photo');
    this.setLight('day');
    const R = this.rider; R.position.set(0, 0, 0); R.rotation.set(0, 0, 0);
    this.resize(); this.go('bike', true); this.renderPanel();
  }
  zoom(k) { if (this.photo && this.orbit) this.orbit = clampOrbit({ ...this.orbit, dist: this.orbit.dist * k }, this.target); }
  setLight(id) {
    const P = lightById(id), L = this.L; this.light = P.id;
    this.renderer.toneMappingExposure = P.exp;
    L.hemi.color.set(P.hemi[0]); L.hemi.intensity = P.hemi[1];
    L.sun.color.set(P.sun[0]); L.sun.intensity = P.sun[1]; L.sun.position.set(...P.sun[2]);
    for (const w of L.washes) w.intensity = 20 * P.wash;
    L.spot.color.set(P.spot[0]); L.spot.intensity = P.spot[1];
    this.scene.background.set(P.bg); if (L.vista) L.vista.color.set(P.vista);
  }
  renderPhotoBar() {
    const el = this.root.querySelector('#gPhotoBar'); if (!el) return;
    el.innerHTML = `<div class="gp-row" role="toolbar" aria-label="Pose">${POSES.map((p) => `<button type="button" data-pose="${p.id}" class="${p.id === this.pose ? 'on' : ''}">${esc(p.name)}</button>`).join('')}</div>
      <div class="gp-row" role="toolbar" aria-label="Light">${LIGHTS.map((l) => `<button type="button" data-light="${l.id}" class="${l.id === (this.light || 'day') ? 'on' : ''}">${esc(l.name)}</button>`).join('')}</div>
      <div class="gp-act"><button class="btn" id="gpExit" type="button">Back</button><span>${say('garageShot', this.h.coarse)}</span><button class="btn go" id="gpSnap" type="button">Take photo</button></div>`;
  }
  snap() {
    const r = this.renderer, cam = this.camera, fr = this.freeRect(), sz = snapSize(fr.w, fr.h, 2560);
    const shot = new THREE.PerspectiveCamera(shotFov(cam.fov, fr.h, fr.H), fr.w / fr.h, cam.near, cam.far);
    shot.position.copy(cam.position); shot.quaternion.copy(cam.quaternion);
    let url = null;
    try {
      r.setPixelRatio(1); r.setSize(sz.w, sz.h, false); r.render(this.scene, shot);
      const out = document.createElement('canvas'); out.width = sz.w; out.height = sz.h;
      const g = out.getContext('2d'); g.drawImage(this.canvas, 0, 0);
      const L = stampLayout(sz.w, sz.h), t = stampLines(this.h.who ? this.h.who() : null);
      const grd = g.createLinearGradient(0, sz.h - L.big * 3.4, 0, sz.h); grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,.55)');
      g.fillStyle = grd; g.fillRect(0, sz.h - L.big * 3.4, sz.w, L.big * 3.4);
      g.fillStyle = '#ff7a2f'; g.font = `italic 800 ${L.big}px "Barlow Condensed", sans-serif`;
      g.fillText(t.mark, L.x, L.y - (t.line ? L.small * 1.5 : 0));
      if (t.line) { g.fillStyle = 'rgba(255,255,255,.9)'; g.font = `700 ${L.small}px Inter, sans-serif`; g.fillText(t.line, L.x, L.y); }
      url = out.toDataURL('image/jpeg', 0.92);
    } catch (e) { console.warn('photo', e); }
    this.resize();
    if (!url) return null;
    this.shotUrl = url;
    const box = this.root.querySelector('#gShot');
    if (box) { box.querySelector('img').src = url; const a = box.querySelector('#gsSave'); a.href = url; a.download = photoName(); box.classList.remove('hide'); }
    return url;
  }
  async shareShot() {
    if (!this.shotUrl) return;
    try {
      const blob = await (await fetch(this.shotUrl)).blob(), file = new File([blob], photoName(), { type: 'image/jpeg' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Dirtline' }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    this.root.querySelector('#gsSave')?.click();
  }
  closeShot() { this.shotUrl = null; this.root.querySelector('#gShot')?.classList.add('hide'); }

  // ---- HUD ----
  renderStations() {
    const el = this.root.querySelector('#gStations'); if (!el) return;
    el.innerHTML = STATIONS.map((s) => `<button data-st="${s.id}" class="${s.id === this.station ? 'on' : ''}">${s.name}</button>`).join('');
  }
  renderPanel() {
    const p = this.h.progress, look = this.h.look(), el = this.root.querySelector('#gPanel'), L = p.level;
    const lv = this.root.querySelector('#gLv'); if (lv) lv.innerHTML = `<b>Lv ${L.level}</b><i><u style="width:${(100 * L.into / L.need).toFixed(1)}%"></u></i>`;
    const total = KINDS.reduce((n, k) => n + GEAR[k].length, 0), owned = KINDS.reduce((n, k) => n + GEAR[k].filter((g) => p.has(k, g.id)).length, 0);
    let html = '';
    if (this.station === 'bike') {
      html = `<h3>Your bike</h3>${bikeCards(look.bike, look)}<p>${owned} of ${total} kit unlocked · ${say('shopWall', this.h.coarse)}</p><div class="gfit">${KINDS.map((k) => { const g = gearItem(k, look[k]); return `<button data-go="${k}"><i style="${sw(g)}"></i><span>${GEAR_KINDS[k]}</span><b>${esc(g.name)}</b></button>`; }).join('')}</div>` + this.presetsHTML();
    } else if (this.station === 'you') {
      html = this.youHTML();
    } else if (this.station === 'trophy') {
      const a = this.sel && ACH.find((x) => x.id === this.sel), done = Object.keys(p.unlocked).filter((k) => ACH.some((x) => x.id === k)).length;
      html = `<h3>Trophies · ${done} of ${ACH.length}</h3>` + (a ? infoAch(a, p) : '<p>Every achievement puts a trophy in the case.</p>')
        + `<div class="gitems">${ACH.map((x) => { const d = !!p.unlocked[x.id], v = Math.min(x.goal, p.value(x.stat)); return `<button data-pick="${x.id}" class="${d ? 'on' : 'locked'}${this.sel === x.id ? ' sel' : ''}" title="${esc(x.desc)}"><i class="tr${d ? ' gold' : ''}"></i><span>${esc(x.name)}</span><small>${d ? 'Earned' : `${Math.round(100 * v / x.goal)}%`}</small></button>`; }).join('')}</div>`;
    } else {
      const k = this.station, list = GEAR[k];
      const selG = this.sel && this.sel.startsWith(k + ':') ? gearItem(k, this.sel.split(':')[1]) : gearItem(k, look[k]);
      html = `<h3>${stationById(k).name}</h3>${infoGear(k, selG, p, look, this.h.coarse)}<div class="gitems">${list.map((g) => { const ok = p.has(k, g.id), on = look[k] === g.id; return `<button data-pick="${k}:${g.id}" class="${on ? 'on' : ''}${ok ? '' : ' locked'}${this.sel === keyOf(k, g.id) ? ' sel' : ''}" title="${esc(g.name)}"><i style="${sw(g)}"></i><span>${esc(g.name)}</span><small>${on ? 'On' : ok ? '' : '🔒'}</small></button>`; }).join('')}</div>`;
    }
    el.innerHTML = html;
  }

  // ---- loop ----
  frame = (now) => {
    if (!this.isOpen()) { this.running = false; this.keys.clear(); if (this.photo) this.exitPhoto(); return; }
    requestAnimationFrame(this.frame);
    if (document.hidden) return;
    const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000)); this.last = now;   // rAF time can trail the open() stamp
    this.update(dt);
    if (this.h.shy) keepPrograms(this.renderer.info.programs);
    this.renderer.render(this.scene, this.camera);
  };
  update(dt) {
    const C = this.cam, k = this.keys;
    if (this.photo) {
      const P = poseById(this.pose), want = targetFor(P), T = this.target, kk = Math.min(1, dt * 6);
      for (let i = 0; i < 3; i++) T[i] += (want[i] - T[i]) * kk;
      this.orbit = clampOrbit(this.orbit, T);
      const p = orbitPos(this.orbit, T);
      this.camera.position.set(...p); this.camera.lookAt(...T); C.pos.set(...p);
      this.t += dt;
      const R = this.rider, X = poseXform(P), head = HEADING;
      R.rotation.set(X.rx, head + X.ry, X.rz);
      R.position.set(Math.sin(head) * X.z, X.y, Math.cos(head) * X.z);
      poseRider(R, { crouch: (P.crouch || 0) + 0.02 * Math.sin(this.t * 1.7), fwdLean: P.fwdLean || 0, wheel: P.air ? this.t * 3 : 0, crank: 0.6 });
      if (this.fade !== 1 && this.fadeMats) { this.fade = 1; for (const m of this.fadeMats) { m.transparent = false; m.depthWrite = true; m.opacity = 1; m.needsUpdate = true; } }
      return;
    }
    const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const sx = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const turn = (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0) + (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0);
    if (turn) C.yaw -= turn * dt * 1.8;
    if (f || sx) {
      const sp = 2.8 * (k.has('ShiftLeft') ? 1.6 : 1), a = Math.atan2(sx, f), dir = C.yaw - a, m = Math.min(1, Math.hypot(f, sx));
      C.pos.x += -Math.sin(dir) * m * sp * dt; C.pos.z += -Math.cos(dir) * m * sp * dt;
      C.pos.y += (EYE - C.pos.y) * Math.min(1, dt * 4);
      const cl = clampWalk(C.pos.x, C.pos.z, 0.3); C.pos.x = cl.x; C.pos.z = cl.z;
    }
    if (this.glide) {
      const G = this.glide; G.t = Math.min(1, G.t + dt / 0.75);
      const e = G.t < 0.5 ? 4 * G.t ** 3 : 1 - (-2 * G.t + 2) ** 3 / 2;
      C.pos.lerpVectors(G.from.pos, G.to.pos, e);
      let dy = G.to.yaw - G.from.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      C.yaw = G.from.yaw + dy * e; C.pitch = G.from.pitch + (G.to.pitch - G.from.pitch) * e;
      if (G.t >= 1) this.glide = null;
    }
    this.camera.position.copy(C.pos); this.camera.rotation.set(C.pitch, C.yaw, 0);
    // turntable: the bike turns slowly, the rider breathes, a bunny hop when you change kit
    this.t += dt; this.spin += dt * 0.32;
    const R = this.rider;
    R.rotation.y = -Math.PI / 2 + 0.5 + Math.sin(this.spin) * 0.8 + this.spinUser;
    let crouch = 0.1 + 0.04 * Math.sin(this.t * 1.7), y = 0, pitch = 0;
    if (this.hop) {
      const H = this.hop; H.t += dt;
      if (H.t < 0.18) crouch = 0.1 + 0.6 * (H.t / 0.18);
      else if (H.t < 0.78) { const u = (H.t - 0.18) / 0.6; y = Math.sin(u * Math.PI) * 0.45; pitch = Math.sin(u * Math.PI * 1.3) * 0.25; crouch = 0.3; }
      else { crouch = 0.45 * Math.max(0, 1 - (H.t - 0.78) / 0.3); if (H.t > 1.1) this.hop = null; }
    }
    R.position.y = y; R.rotation.x = pitch;
    poseRider(R, { crouch, wheel: this.t * 0.6, crank: this.t * 0.6 });
    if (this.aim) { const w = this.L.washes[this.aim.lamp], k = 1 - Math.exp(-dt * 5); w.position.lerp(_aim.set(...this.aim.pos), k); w.target.position.lerp(_aim.set(...this.aim.at), k); if (w.target.position.distanceTo(_aim) < 0.002) this.aim = null; }
    // x-ray: fade the bike out when it stands between you and the wall you look at
    if (!this.fadeMats) { this.fadeMats = []; R.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (!this.fadeMats.includes(m)) this.fadeMats.push(m); }); }
    const fw = new THREE.Vector3(0, 0, -1).applyEuler(this.camera.rotation);
    const want = !byBike(this.station) && bikeBlocks([C.pos.x, 0, C.pos.z], [C.pos.x + fw.x * 9, 0, C.pos.z + fw.z * 9]) ? 0.14 : 1;
    if (Math.abs(this.fade - want) > 0.001) {
      this.fade += (want - this.fade) * Math.min(1, dt * 8); if (Math.abs(this.fade - want) < 0.01) this.fade = want;
      const tr = this.fade < 0.999;
      for (const m of this.fadeMats) { if (m.transparent !== tr) { m.transparent = tr; m.depthWrite = !tr; m.needsUpdate = true; } m.opacity = this.fade; }
    }
    for (const m of this.pick) { const w = m === this.hover || (m.userData.info && m.userData.info.id === this.sel) ? 1.08 : 1; m.scale.setScalar(m.scale.x + (w - m.scale.x) * Math.min(1, dt * 12)); }
    this.ringMat.color.setHSL(0.06, 1, 0.5 + 0.1 * Math.sin(this.t * 2.2));
  }
}
const WALK_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft']);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sw = (g) => `background:${esc(g.color)}${g.metal ? ';background-image:linear-gradient(135deg,rgba(255,255,255,.55),rgba(255,255,255,0) 55%)' : ''}`;
function infoGear(kind, g, p, look, touch) {
  const li = lockInfo(kind, g, p), on = look[kind] === g.id;
  return `<div class="ginfo${li.locked ? ' locked' : ''}"><i style="${sw(g)}"></i><div><b>${esc(g.name)}</b><span>${on ? 'On your bike' : li.locked ? esc(li.text) : say('fitIt', touch)}</span>${li.locked ? `<small>${esc(li.sub || '')}</small><em><u style="width:${Math.round(100 * (li.pct || 0))}%"></u></em><small>Previewing on your rider</small>` : ''}</div></div>`;
}
function infoAch(a, p) {
  const done = !!p.unlocked[a.id], v = Math.min(a.goal, p.value(a.stat));
  return `<div class="ginfo${done ? '' : ' locked'}"><i class="tr${done ? ' gold' : ''}"></i><div><b>${esc(a.name)}</b><span>${esc(a.desc)}</span><small>${done ? 'Earned' : `${fmtA(v, a.fmt)} / ${fmtA(a.goal, a.fmt)}`} · ${a.xp} XP</small>${done ? '' : `<em><u style="width:${Math.round(100 * v / a.goal)}%"></u></em>`}</div></div>`;
}
let _lockTag = null;
function lockTagTex() {
  if (_lockTag) return _lockTag;
  _lockTag = tex(64, 64, (g) => { g.fillStyle = 'rgba(10,12,22,0.85)'; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill(); padlock(g, 32, 34, 0.8); });
  return _lockTag;
}
