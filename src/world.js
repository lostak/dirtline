// The streamed world: terrain tiles (heights, imagery, trees, trail ribbons, jumps) around the rider,
// a low-detail backdrop of the surrounding mountains, and lifts. Physics queries go through here too.
import { thinRun, DRESS, rectDist, chunkRects, featureGrid, featureCells } from './lod.js';
import * as THREE from '../vendor/three.module.min.js';
import { tileAt, tilesAround, pxToLat, pxToLon, lonToPx, latToPx, tileKey, hashStr } from './geo.js';
import { Terrain } from './terrain.js';
import { buildGrid, buildAdaptive } from './grid.js';
import { TERRAIN_URL, IMAGERY, tileUrl, fetchTimeout } from './loader.js';
import { cutsFor, tileBox } from './baked.js';
import { Water, waterFromTile, tilesAround as waterTiles } from './water.js';
import { Buildings, buildingsFromTile } from './buildings.js';
import { Bridges, planBridges, BRIDGE } from './bridges.js';
import { Roads, roadsFromTile } from './roads.js';
import { tileTemplate } from './osmtiles.js';
import { decodeTile } from './mvt.js';
import { loadPeaks, PEAKS } from './peaks.js';
import { photoGlsl } from './phototrue.js';
import { WET_U, WET_PARS, WET_SKY, WET_SHEEN, RAIN, wettenAs } from './rain.js';
import { COVER_PARS, COVER_MAP, COVER_BUMP } from './groundcover.js';
import { Forest, FOREST } from './forest.js';
import { Crags, CRAGS } from './crags.js';
import { FARV, ringSquare, farEdge } from './farview.js';
import { planDetail, DetailIndex } from './detail.js';
import { TrailDetailView, rockGeometry } from './rocks.js';
import { TrailIndex, FeatureIndex, TreadIndex, TREAD, planFeatures, featureHeight, featureProfile, DIFF, UNRATED, pointAt } from './trails.js';

// riding on a road: asphalt grips and rolls best and is smooth; gravel roads in between trail and asphalt
export const roadSurface = (r, n) => ({ onTrail: false, road: r.cls, paved: !!r.paved, grip: r.paved ? 1.12 : 0.98, roll: r.paved ? 0.008 : 0.016, rough: r.paved ? 0.02 : 0.3, dir: n ? n.dir : null, dist: n ? n.dist : 99, cx: n && n.x, cz: n && n.z, trail: n && n.trail });
const Z = 14, BZ = 11, BUILD_MS = 3, BACK_DROP = 4, BACK_TOL = 15;   // backdrop: sunk this far under the riding tiles, drawn within BACK_TOL m of the DEM   // BUILD_MS: building chunks built per frame, at most this long
// trail ribbons ride this far above the surface the tyres touch (was 0.1 m: the wheels looked sunk into the dirt)
export const RIBBON_LIFT = 0.025;

export const QUALITY = {
  // seg: grid per ring (2^k; the mesh itself is adaptive, src/rtin.js). tol: metres off the true ground allowed
  // near the rider, and per metre of distance beyond (0.0012 ≈ 1 px at 1080p and a 56° view)
  low: { radius: 2, seg: [256, 128, 32, 16], tol: [0.05, 0.0028], treeChunks: 1, img: [2, 1, 0, 0], treeRings: 1, treeMax: 1400, treeSpacing: 9, shadows: false, dpr: 1.0, aniso: 4, backdrop: 1, shade: true, far: 0, forest: FOREST.low, crags: CRAGS.low, rocksR: 30 },
  medium: { radius: 2, seg: [256, 256, 64, 32], tol: [0.045, 0.0018], img: [2, 2, 1, 0], treeRings: 1, treeMax: 2600, treeSpacing: 7.5, shadows: false, dpr: 1.5, aniso: 8, backdrop: 1, shade: true, far: 1, post: true, cover: true, forest: FOREST.medium, crags: CRAGS.medium, rocksR: 45 },
  high: { radius: 3, seg: [256, 256, 64, 32], tol: [0.04, 0.0012], img: [3, 2, 1, 0], treeRings: 1, treeMax: 4500, treeSpacing: 6.5, shadows: true, dpr: 2, aniso: 8, backdrop: 1, shade: true, far: 2, post: true, cover: true, forest: FOREST.high, crags: CRAGS.high, rocksR: 65 },
};

// ---------- shared materials ----------
let detailTex = null;
function detailTexture() {
  if (detailTex) return detailTex;
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), img = g.createImageData(N, N);
  // tileable value noise, a few octaves
  const rnd = (x, y, s) => { const h = Math.sin(((x % s) + s) % s * 127.1 + (((y % s) + s) % s) * 311.7 + s * 17.3) * 43758.5453; return h - Math.floor(h); };
  const noise = (x, y, s) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi; const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = rnd(xi, yi, s), b = rnd(xi + 1, yi, s), c = rnd(xi, yi + 1, s), d = rnd(xi + 1, yi + 1, s); return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0, amp = 0.5, tot = 0;
    for (const s of [8, 16, 32, 64]) { v += noise((x / N) * s, (y / N) * s, s) * amp; tot += amp; amp *= 0.55; }
    v = v / tot; const k = (y * N + x) * 4; const c = Math.round(v * 255);
    img.data[k] = img.data[k + 1] = img.data[k + 2] = c; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  detailTex = new THREE.CanvasTexture(cv);
  detailTex.wrapS = detailTex.wrapT = THREE.RepeatWrapping;
  detailTex.colorSpace = THREE.NoColorSpace;
  return detailTex;
}

const placeholder = (() => { const t = new THREE.DataTexture(new Uint8Array([92, 104, 70, 255]), 1, 1); t.needsUpdate = true; t.colorSpace = THREE.SRGBColorSpace; return t; })();

// cover: paint the surface detail the photo is too coarse to show, near the rider (src/groundcover.js)
export function groundMaterial(hole, cover = false) {
  const m = new THREE.MeshLambertMaterial({ map: placeholder });
  if (cover) m.defines = { GROUND_COVER: '' };
  m.userData.hole = hole || null;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.detailMap = { value: detailTexture() };
    sh.uniforms.hole = hole || { value: new THREE.Vector4(1, 1, -1, -1) };
    sh.uniforms.wetP = WET_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorldP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorldP;\nuniform sampler2D detailMap;\nuniform vec4 hole;\n' + photoGlsl() + WET_PARS + COVER_PARS)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vWorldP.x > hole.x && vWorldP.x < hole.z && vWorldP.z > hole.y && vWorldP.z < hole.w) discard;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        // detail is projected along the slope (triplanar), so it never smears down a steep face the way a
        // top-down projection does; very steep ground turns to rock, where the satellite photo stretches most
        vec3 wn = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz);
        vec3 bw = pow(abs(wn), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        #define TRI(s) (texture2D(detailMap, vWorldP.zy * (s)).r * bw.x + texture2D(detailMap, vWorldP.xz * (s)).r * bw.y + texture2D(detailMap, vWorldP.xy * (s)).r * bw.z)
        float camD = distance(vWorldP, cameraPosition);
        float dn = TRI(0.23) * 0.55 + TRI(0.041) * 0.45;
        float dfade = 1.0 - smoothstep(30.0, 320.0, camD);
        float fine = TRI(1.3);
        float ffade = 1.0 - smoothstep(4.0, 45.0, camD);
        diffuseColor.rgb *= mix(1.0, 0.7 + dn * 0.6, dfade) * mix(1.0, 0.82 + fine * 0.36, ffade);
        ${COVER_MAP}
        float steep = smoothstep(0.8, 0.6, wn.y);
        if (steep > 0.0) {
          float strata = 0.85 + 0.3 * smoothstep(0.35, 0.65, fract(vWorldP.y * 0.31 + TRI(0.05) * 1.7));
          float lum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
          vec3 rock = vec3(0.5, 0.47, 0.43) * (0.55 + lum * 0.9) * strata * (0.8 + dn * 0.4);
          diffuseColor.rgb = mix(diffuseColor.rgb, rock, steep * 0.7);
        }
        // everything above works on the photo's own colours; turn them into the albedo that renders as the photo
        diffuseColor.rgb = photoTrue(diffuseColor.rgb);
        // rain: wet soil and rock are darker (the albedo), and flat ground takes a water film's sheen (below)
        diffuseColor.rgb *= 1.0 - ${(1 - RAIN.DARK).toFixed(2)} * wetP.x;
        float wetFlat = smoothstep(0.7, 0.95, wn.y) * (1.0 - smoothstep(200.0, 900.0, camD));`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n' + COVER_BUMP)
      .replace('#include <opaque_fragment>', WET_SKY + WET_SHEEN + '#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'dirtline-ground2' + (cover ? '-cover' : '');
  return m;
}

// ---------- geometry ----------
// Grid arrays come from buildGrid (pure; runs in the tile worker when it can). This wraps them for three.js.
function gridGeometry(arr) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(arr.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(arr.nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(arr.uv, 2));
  g.setIndex(new THREE.BufferAttribute(arr.idx, 1));
  g.computeBoundingSphere();
  return g;
}
export function tileGeometry(frame, store, z, tx, ty, seg, drop = 0) { return gridGeometry(buildGrid(frame, store, z, tx, ty, seg, drop)); }

function mergeGeoms(list) {
  // list of non-indexed geometries with position/normal/color
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}
function colored(g, hex) {
  g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals();
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const shade = 0.85 + 0.15 * (g.attributes.position.getY(i) > 0 ? 1 : 0); a[i * 3] = c.r * shade; a[i * 3 + 1] = c.g * shade; a[i * 3 + 2] = c.b * shade; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
// Many small static parts (lift towers, stations, sign posts) baked into one vertex-coloured mesh:
// one draw call instead of hundreds. parts: [geometry, hex colour, x, y, z, rotY]
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _one = new THREE.Vector3(1, 1, 1);
function bake(parts) {
  const list = [];
  for (const [geo, hex, x, y, z, ry = 0] of parts) {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone());
    g.applyMatrix4(_m4.compose(new THREE.Vector3(x, y, z), _q.setFromAxisAngle(_up, ry), _one));
    const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    list.push(g);
  }
  const out = mergeGeoms(list);
  for (const g of list) g.dispose();
  out.computeBoundingSphere();
  return out;
}
let bakedMat = null;
const bakedMaterial = () => bakedMat || (bakedMat = new THREE.MeshLambertMaterial({ vertexColors: true }));

// ---------- trees: a conifer and a broadleaf, shaded per vertex (dark inside, sunlit tips) ----------
// Each cone tier is a ragged skirt: alternate rim vertices pushed out and down so the silhouette reads
// as branches, not a smooth cone. Colours are baked in; instances add a little brightness variation.
function shade(g, fn) {
  g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals();
  const P = g.attributes.position, n = P.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const c = fn(P.getX(i), P.getY(i), P.getZ(i)); a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
// Foliage reads as a soft mass, not as flat facets: each normal leans (by k) toward the crown's own smooth surface
// normal, fn(x, y, z) -> [nx, ny, nz]. Silhouettes stay ragged; only the lighting across them goes round.
export function softNormals(g, fn, k = 0.7) {
  const P = g.attributes.position, N = g.attributes.normal;
  for (let i = 0; i < P.count; i++) {
    const s = fn(P.getX(i), P.getY(i), P.getZ(i)), sl = Math.hypot(s[0], s[1], s[2]) || 1;
    const x = N.getX(i) * (1 - k) + (s[0] / sl) * k, y = N.getY(i) * (1 - k) + (s[1] / sl) * k, z = N.getZ(i) * (1 - k) + (s[2] / sl) * k, l = Math.hypot(x, y, z) || 1;
    N.setXYZ(i, x / l, y / l, z / l);
  }
  return g;
}
// a cone's smooth normal (radius r at its base, height h): outward and up by the cone's slope
const coneNormal = (r, h) => (x, y, z) => { const d = Math.hypot(x, z); return d < 1e-4 ? [0, 1, 0] : [(x / d) * h, r, (z / d) * h]; };
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function tier(r, y, h, sides, seed) {
  const g = new THREE.ConeGeometry(r, h, sides, 1, true);
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const py = P.getY(i);
    if (py < -h / 2 + 1e-3) {                       // rim: ragged, drooping branch tips
      const ang = Math.atan2(P.getZ(i), P.getX(i)), k = Math.round(((ang + Math.PI) / (2 * Math.PI)) * sides) + seed;
      const out = k % 2 ? 1.18 : 0.86;
      P.setX(i, P.getX(i) * out); P.setZ(i, P.getZ(i) * out); P.setY(i, py - (k % 2 ? 0.35 : 0));
    }
  }
  return g.translate(0, y + h / 2, 0);
}
// tree detail by distance from the rider to the tree's chunk (metres)
export const SIGN_BUILD = 700;

// The part of World.setArea that needs no ground: lookups, planned berms and jumps, tread, resampled trails.
// startRide works it out while the ground is still downloading (~0.6 s of a slowed phone's main thread).
export function prepareArea(area) { for (const step of areaSteps(area)) step(); return area.prepared; }
// the same work as separate steps, so a caller can run one per frame and let tile replies in between
export function areaSteps(area) {
  const { trails } = area, P = {};
  return [
    () => {
      for (const t of trails) {
        t.samples = resample(t.pts, 1.5);
        // box around the samples: a dressing chunk skips every trail whose box misses it
        let d = 0, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        const S = t.samples;
        for (let i = 0; i < S.length; i++) {
          const p = S[i];
          if (i) { const ex = p.x - S[i - 1].x, ez = p.z - S[i - 1].z; d += Math.sqrt(ex * ex + ez * ez); }
          p.s = d; if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.z < z0) z0 = p.z; if (p.z > z1) z1 = p.z;
        }
        t.box = [x0, x1, z0, z1];
      }
    },
    () => { P.index = new TrailIndex(trails); },
    () => { P.featureList = planFeatures(trails); P.features = new FeatureIndex(P.featureList); },
    () => { P.detail = new DetailIndex(planDetail(trails, (x, z) => P.features.height(x, z) > 0.02)); },
    () => { P.tread = new TreadIndex(trails); area.prepared = P; },
  ];
}
// the ground's detail texture is painted once (~0.1 s on a slowed phone): do it while waiting on the network
export const warmGround = () => { detailTexture(); };
export const TREE_LOD = { chunks: 2, near: 400, far: 1000 };
// Upload priorities (lower first) for riding tiles by ring (0 = the rider's tile). A tile's first mesh (no ground
// there yet) comes first, then its imagery, then a refined re-mesh, ring by ring: so the photo on the ground round
// the rider never waits behind meshes for far tiles or the stream of re-meshes that arriving neighbours cause.
// (Imagery used to rank after every mesh of every ring: on a slow machine the rider's ground stayed bare for
// 15-35 s.) The backdrop (30+) and far view (45+) come after all of these.
export const UPLOAD = { mesh: (ring, first) => ring * 3 + (first ? 0 : 2), image: (ring) => ring * 3 + 1 };
export const treeGeo = (G, kind, d) => (kind ? (d < TREE_LOD.near ? G.broad : d < TREE_LOD.far ? G.broadLo : G.broadFar) : (d < TREE_LOD.near ? G.conifer : d < TREE_LOD.far ? G.coniferLo : G.coniferFar));
let treeGeos = null;
// a fallen log: a 7-sided cylinder along x (length 1, radius 1), shared by every log
let logGeo = null;
function logGeometry() { return logGeo || (logGeo = new THREE.CylinderGeometry(1, 1, 1, 7, 1).rotateZ(Math.PI / 2)); }
export function treeGeometries() {
  if (treeGeos) return treeGeos;
  const bark = lin('#4a3626'), barkDark = lin('#2e2118');
  const trunk = (r0, r1, h) => shade(new THREE.CylinderGeometry(r0, r1, h, 4, 1, true).translate(0, h / 2, 0), (x, y) => mixc(barkDark, bark, Math.min(1, y / h)));
  // conifer: six overlapping whorls of drooping branches (a spruce's layered skirt, not a stack of cones),
  // darkest at the base and inside, lighter at the tips and toward the top
  const dark = lin('#132817'), mid = lin('#24462b'), tip = lin('#4f7a43');
  const cparts = [trunk(0.11, 0.2, 2.4)];
  const tiers = [[2.4, 1.5, 2.8], [2.05, 2.7, 2.6], [1.7, 3.9, 2.4], [1.35, 5.0, 2.25], [1.0, 6.1, 2.1], [0.62, 7.2, 2.0]];
  tiers.forEach(([r, y, h], i) => cparts.push(softNormals(shade(tier(r, y, h, 7, i), (x, py, z) => {
    const rad = Math.hypot(x, z) / r, up = (py - y) / h;                   // 0 inside .. 1 at the branch tips
    const c = mixc(dark, mid, Math.min(1, 0.35 + up * 0.5 + i * 0.055));
    return mixc(c, tip, Math.max(0, rad - 0.55) * 0.9 * (0.6 + i * 0.07));
  }), coneNormal(r, h))));
  const conifer = mergeGeoms(cparts); conifer.computeBoundingSphere();
  // broadleaf: a trunk and a lumpy crown of three blobs, lit from above
  const leafDark = lin('#2d4a1f'), leaf = lin('#4f7a2e'), leafTip = lin('#86a54a');
  const blob = (r, x, y, z, k, detail = 0) => {
    const g = new THREE.IcosahedronGeometry(r, detail); const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const j = 1 + 0.1 * Math.sin(P.getX(i) * 3.1 + k) * Math.cos(P.getZ(i) * 2.7 - k); P.setXYZ(i, P.getX(i) * j, P.getY(i) * j * 0.86, P.getZ(i) * j); }
    return softNormals(shade(g.translate(x, y, z), (px, py, pz) => { const up = (py - y) / r, side = Math.hypot(px - x, pz - z) / r; return mixc(mixc(leafDark, leaf, 0.5 + up * 0.5), leafTip, Math.max(0, up) * 0.45 + side * 0.12); }),
      (px, py, pz) => [px - x, (py - y) / 0.74, pz - z]);
  };
  // near: a real deciduous crown is a cauliflower of leaf masses round a shaded core, not three smooth balls.
  // BROAD.N clumps on the crown's ellipsoid (a golden-angle spiral, none on the underside), each lit partly as
  // the whole crown (one soft mass) and partly as itself (the lumps), each its own shade of green; a darker
  // core fills the gaps; three limbs fork from the trunk into it. Same triangles as the old three-ball crown.
  const broad = mergeGeoms([trunk(0.12, 0.22, 3.6), ...broadLimbs(bark, barkDark), ...broadCrown(leafDark, leaf, leafTip)]); broad.computeBoundingSphere();
  // far versions (a third of the triangles): same silhouette and colours, fewer facets
  const coniferLo = mergeGeoms([[2.3, 1.6, 4.4], [1.6, 3.9, 3.6], [0.95, 6.0, 3.1]].map(([r, y, h], i) => softNormals(shade(tier(r, y, h, 5, i), (x, py, z) => mixc(mixc(dark, mid, 0.45 + i * 0.12 + (py - y) / h * 0.3), tip, Math.max(0, Math.hypot(x, z) / r - 0.6) * 0.6)), coneNormal(r, h))));
  coniferLo.computeBoundingSphere();
  const broadLo = mergeGeoms([blob(2.3, 0, 5.2, 0, 0.8)]); broadLo.computeBoundingSphere();
  // distant versions (past TREE_LOD.far): a four-sided spire and an eight-faced crown, a few pixels tall there
  const coniferFar = mergeGeoms([softNormals(shade(tier(2.0, 1.2, 7.6, 4, 0), (x, py, z) => mixc(mixc(dark, mid, 0.5 + (py - 1.2) / 7.6 * 0.35), tip, Math.max(0, Math.hypot(x, z) / 2 - 0.6) * 0.5)), coneNormal(2.0, 7.6))]);
  coniferFar.computeBoundingSphere();
  const oct = new THREE.OctahedronGeometry(2.3, 0); oct.scale(1, 0.86, 1); oct.translate(0, 5.2, 0);
  const broadFar = mergeGeoms([softNormals(shade(oct, (px, py) => mixc(leafDark, leaf, 0.5 + (py - 5.2) / 2 * 0.5)), (px, py, pz) => [px, (py - 5.2) / 0.74, pz])]); broadFar.computeBoundingSphere();
  return (treeGeos = { conifer, broad, coniferLo, broadLo, coniferFar, broadFar });
}
// The near broadleaf's crown (see treeGeometries): an ellipsoid of clumps. Pure geometry, tested.
export const BROAD = { C: [0, 5.3, 0], R: [1.85, 1.55, 1.85], N: 10, CLUMP: [0.75, 1.02], AT: 0.8, LEAN: 0.7 };
const golden = Math.PI * (3 - Math.sqrt(5));
// clump centres: unit directions on the upper ~85% of a sphere (y from -0.55 to 0.95), spread by the golden angle
export function crownDirs(n = BROAD.N) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const y = 0.95 - (i / (n - 1)) * 1.5, r = Math.sqrt(1 - y * y), a = i * golden;
    out.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  return out;
}
const crownNormal = (x, y, z) => [(x - BROAD.C[0]) / BROAD.R[0] ** 2, (y - BROAD.C[1]) / BROAD.R[1] ** 2, (z - BROAD.C[2]) / BROAD.R[2] ** 2];
function broadCrown(leafDark, leaf, leafTip) {
  const [cx, cy, cz] = BROAD.C, [rx, ry, rz] = BROAD.R, parts = [];
  const tint = (px, py, pz, k) => {
    const up = (py - cy) / ry, out = Math.hypot((px - cx) / rx, (pz - cz) / rz);
    const c = mixc(mixc(leafDark, leaf, Math.min(1, 0.42 + up * 0.38 + out * 0.2)), leafTip, Math.max(0, up) * 0.4 + Math.max(0, out - 0.7) * 0.25);
    return c.map((v) => v * k);
  };
  // the core: unlit-looking gaps between the clumps read as depth inside the crown
  const core = new THREE.IcosahedronGeometry(1, 0).scale(rx * 0.78, ry * 0.8, rz * 0.78).translate(cx, cy - 0.1, cz);
  parts.push(softNormals(shade(core, (px, py, pz) => tint(px, py, pz, 0.62)), crownNormal, 0.85));
  crownDirs().forEach(([dx, dy, dz], i) => {
    const h = Math.sin(i * 12.9898 + 4.1) * 43758.5453, f = h - Math.floor(h);        // 0..1 per clump
    const r = BROAD.CLUMP[0] + (BROAD.CLUMP[1] - BROAD.CLUMP[0]) * f, k = 0.9 + 0.2 * ((f * 7.31) % 1);
    const x = cx + dx * rx * BROAD.AT, y = cy + dy * ry * BROAD.AT, z = cz + dz * rz * BROAD.AT;
    const g = new THREE.IcosahedronGeometry(r, 0).rotateY(f * 6.28).rotateX(f * 2.1);
    g.scale(1, 0.84, 1).translate(x, y, z);
    parts.push(softNormals(shade(g, (px, py, pz) => tint(px, py, pz, k)), crownNormal, BROAD.LEAN));
  });
  return parts;
}
// three limbs from the top of the trunk up and out into the crown (seen under it, up close)
function broadLimbs(bark, barkDark) {
  return [0, 2.1, 4.2].map((a) => {
    const L = 2.0, g = new THREE.CylinderGeometry(0.05, 0.1, L, 3, 1, true).translate(0, L / 2, 0);
    g.rotateZ(-0.62).rotateY(a).translate(0, 3.1, 0);
    return shade(g, () => mixc(barkDark, bark, 0.6));
  });
}

// wind: the top of every tree sways a little, each on its own phase (cheap: a few lines in the vertex shader)
export const wind = { value: 0 };
// edge: { value: [radius, fade] } makes trees past radius - fade grow out of the ground toward the rider
// (the forest ring near the rider, src/forest.js), so its edge never pops.
// Sunlight through leaves: looking toward the sun, crowns glow at their thin edges (yellow-green, as light passed
// through needles and leaves is). Taken from the sun as it reaches the crown, so shadowed trees don't glow.
// glow = sun x leaf colour x TINT x K x back^POW x (EDGE + (1 - EDGE) x (1 - |n.v|)^2), back = cos(view, sun) behind the
// crown: mostly at the crown's rim, so a backlit tree stays a dark mass with a bright edge
export const TREE_GLOW = { POW: 5, K: 0.5, EDGE: 0.15, TINT: [1.1, 1.25, 0.55] };
export const treeGlow = (back, ndv) => TREE_GLOW.K * Math.pow(Math.min(1, Math.max(0, back)), TREE_GLOW.POW) * (TREE_GLOW.EDGE + (1 - TREE_GLOW.EDGE) * (1 - Math.abs(ndv)) ** 2);
// the light loop with one line added after the sun's (directional) light is applied: what reaches the crown,
// through cloud, terrain and shadow-map shade, is summed into tTrans for the glow
export function glowLights(chunk) {
  const i = chunk.indexOf('directionalLights[ i ]'), j = chunk.indexOf('RE_Direct(', i), k = chunk.indexOf(';', j) + 1;
  if (i < 0 || j < 0) return chunk;
  return chunk.slice(0, k) + `\n\t\ttTrans += directLight.color * pow(clamp(dot(-geometryViewDir, directLight.direction), 0.0, 1.0), ${TREE_GLOW.POW.toFixed(1)});` + chunk.slice(k);
}
export function treeMaterial(edge = null) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = wind;
    if (edge) { sh.uniforms.uEdge = edge; sh.uniforms.uCenter = edge.center; }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;\nvarying vec3 vTreeP;' + (edge ? '\nuniform vec2 uEdge;\nuniform vec2 uCenter;' : ''))
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTreeP = position;
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.17;
          float bend = max(0.0, transformed.y - 1.2) * 0.012;
          transformed.x += sin(uWind * 1.3 + ph) * bend * (1.0 + 0.4 * sin(uWind * 3.1 + ph * 2.0));
          transformed.z += cos(uWind * 1.1 + ph * 1.3) * bend * 0.7;
          ${edge ? 'transformed *= clamp((uEdge.x - distance(instanceMatrix[3].xz, uCenter)) / uEdge.y, 0.0, 1.0);' : ''}
        #endif`);
    // foliage up close: clumps of light and shadow across every crown (needle sprays, leaf bunches), so a crown
    // reads as foliage rather than painted plastic; faded out where it would shimmer
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vTreeP;
        vec3 tTrans = vec3(0.0); float tLeaf = 0.0;
        float fh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float fn3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(fh(i), fh(i + vec3(1, 0, 0)), f.x), mix(fh(i + vec3(0, 1, 0)), fh(i + vec3(1, 1, 0)), f.x), f.y),
                     mix(mix(fh(i + vec3(0, 0, 1)), fh(i + vec3(1, 0, 1)), f.x), mix(fh(i + vec3(0, 1, 1)), fh(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float leafy = step(diffuseColor.r * 1.12, diffuseColor.g);
          vec3 q = vTreeP * 2.2;
          float far = smoothstep(0.35, 1.1, length(fwidth(q)));
          float fine = 1.0 - smoothstep(0.12, 0.4, length(fwidth(q * 3.3)));
          float n = fn3(q) * 0.55 + fn3(q * 3.3 + 7.1) * (0.3 + 0.15 * fine) + (fn3(q * 9.0 + 3.3) - 0.5) * 0.3 * fine;
          diffuseColor.rgb *= mix(1.0, 0.68 + n * 0.62, leafy * (1.0 - far));
          tLeaf = leafy;
        }`)
      .replace('#include <lights_fragment_begin>', () => glowLights(THREE.ShaderChunk.lights_fragment_begin))
      .replace('#include <opaque_fragment>', `outgoingLight += tTrans * diffuseColor.rgb * vec3(${TREE_GLOW.TINT.map((v) => v.toFixed(2)).join(', ')}) * ${TREE_GLOW.K.toFixed(2)} * tLeaf
          * (${TREE_GLOW.EDGE.toFixed(2)} + ${(1 - TREE_GLOW.EDGE).toFixed(2)} * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0));
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (edge ? 'dirtline-tree3-edge' : 'dirtline-tree3');
  return m;
}

// trail surface: a worn riding line, pebbles, braking bumps and a ragged edge, all in the shader.
// Each ribbon vertex carries trl = (metres from the centre line, metres along the trail, half width).
export function trailMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.wetP = WET_U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 trl;\nvarying vec3 vTrl;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrl = trl;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vTrl;
        float tPud = 0.0, wetFlat = 1.0; vec2 tQ = vec2(0.0);
        ${WET_PARS}
        float th(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float tn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(th(i), th(i + vec2(1, 0)), f.x), mix(th(i + vec2(0, 1)), th(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float lat = vTrl.x, al = vTrl.y, hw = max(vTrl.z, 0.3);
          vec2 q = vec2(lat, al);
          float fw = fwidth(al) + fwidth(lat);
          float near = 1.0 - smoothstep(0.08, 0.5, fw);
          // ragged edge: noise eats into the fade so the trail never ends in a ruler line
          float edge = abs(lat) / hw + (tn(q * vec2(1.7, 0.9)) - 0.5) * 0.45 + (tn(q * 6.0) - 0.5) * 0.18 * near;
          // solid across the tread; the shoulder (built-up fill / cut bank) fades out toward natural ground
          float sh = max(abs(lat) - hw, 0.0) / ${TREAD.SH.toFixed(2)};
          diffuseColor.a *= 1.0 - smoothstep(0.82, 1.18, edge) * (0.55 + 0.45 * smoothstep(0.1, 0.85, sh + (tn(q * 2.3) - 0.5) * 0.3));
          diffuseColor.rgb *= 1.0 - 0.12 * smoothstep(0.0, 0.6, sh);
          // the riding line: darker, packed dirt that wanders a little
          float wob = (tn(vec2(al * 0.11, 3.7)) - 0.5) * hw * 0.5;
          float wide = step(1.2, hw);
          float d1 = abs(lat - wob - wide * hw * 0.45), d2 = abs(lat - wob + wide * hw * 0.45);
          float line = 1.0 - smoothstep(0.08, 0.28 + 0.1 * wide, min(d1, mix(9.0, d2, wide)));
          float shade = 1.0 - line * 0.16;
          // braking bumps on the line, loose lighter dirt off it
          shade *= 1.0 + line * 0.06 * sin(al * 2.6 + tn(vec2(al * 0.5, 1.0)) * 3.0) * near;
          shade *= 1.0 + (1.0 - line) * 0.07;
          // blotchy soil and scattered pebbles up close
          shade *= 0.88 + 0.24 * tn(q * 0.8) * 0.6 + 0.24 * tn(q * 3.1) * 0.4;
          vec2 pq = mat2(0.8, -0.6, 0.6, 0.8) * q * 6.0;
          vec2 cell = floor(pq); float pk = th(cell), sz = 0.08 + 0.1 * th(cell + 11.0);
          float peb = step(0.9, pk) * (1.0 - smoothstep(sz * 0.6, sz, length(fract(pq) - 0.5 - (vec2(th(cell + 7.0), th(cell + 3.0)) - 0.5) * 0.6)));
          vec3 stone = diffuseColor.rgb * (1.25 + 0.35 * th(cell + 5.0));
          diffuseColor.rgb = mix(diffuseColor.rgb * shade, stone, peb * near * (1.0 - line * 0.7));
          // rain: darker wet dirt; the riding line's ruts hold puddles (patchy, along the line)
          diffuseColor.rgb *= 1.0 - ${(1 - RAIN.DARK).toFixed(2)} * wetP.x;
          float pn = tn(vec2(al * 0.16, lat * 0.7 + 3.1)) * 0.7 + tn(q * vec2(0.9, 1.6)) * 0.3;
          float rut = 1.0 - smoothstep(hw * 0.35, hw * 0.75, abs(lat - wob));
          tPud = wetP.x * smoothstep(${RAIN.PUDDLE[0].toFixed(2)}, ${RAIN.PUDDLE[1].toFixed(2)}, pn) * rut * (1.0 - smoothstep(0.75, 1.0, edge));
          tQ = q;
        }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        // standing water is flat: its normal is the world's up (in view space), rippled by raindrops
        if (tPud > 0.01) {
          vec2 rg = wetRings(tQ) * 0.35;
          vec3 up = normalize((viewMatrix * vec4(-rg.x, 1.0, -rg.y, 0.0)).xyz);
          normal = normalize(mix(normal, up, smoothstep(0.0, 0.5, tPud)));
        }`)
      .replace('#include <opaque_fragment>', `${WET_SKY}
        wetFlat = smoothstep(0.75, 0.95, (vec4(normal, 0.0) * viewMatrix).y);
        // a puddle: dark muddy water under a mirror of the sky (fresnel, much stronger than the wet film)
        if (tPud > 0.01) {
          float ndvP = dot(normal, normalize(vViewPosition)), pk = smoothstep(0.0, 0.5, tPud);
          // muddy water under a mirror that's mostly the forest and banks round it, not open sky: kept dim
          vec3 pw = outgoingLight * 0.4;
          outgoingLight = mix(outgoingLight, mix(pw, wetSky * 0.55, clamp(0.08 + wetFres(ndvP) * 0.7, 0.0, 0.6)), pk);
          wetFlat *= 1.0 - pk;
        }
        ${WET_SHEEN}
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'dirtline-trail2';
  return m;
}

// ---------- the world ----------
export class World {
  constructor(scene, frame, loader, { quality = QUALITY.medium, imagery = 'esri', maxAniso = 8, baked = null } = {}) {
    this.scene = scene; this.frame = frame; this.loader = loader; this.q = quality; this.imagery = IMAGERY[imagery] || IMAGERY.esri;
    this.baked = this.imagery.baked ? baked || [] : null;   // baked spot photos (src/baked.js) instead of tile URLs
    this.maxAniso = maxAniso;
    this.dressBudget = 3;   // ms a frame for new trail dressing (startRide raises it while the loading screen is up)
    this.terrain = new Terrain(frame, Z);
    this.tiles = new Map(); this.buildQueue = []; this.uploadQueue = [];
    this.root = new THREE.Group(); scene.add(this.root);
    this.trails = []; this.lifts = []; this.index = new TrailIndex([]); this.features = new FeatureIndex([]);
    this.treeGrid = new Map();
    this.hole = { value: new THREE.Vector4(1, 1, -1, -1) };
    this.backdrop = new Map(); this.bstore = new Terrain(frame, BZ); this.bcenter = null;
    // far view (src/farview.js): drawn in scene.js's first pass, so it lives outside root
    this.far = new Map(); this.fstore = new Terrain(frame, FARV.Z); this.fcenter = null;
    this.farRoot = new THREE.Group(); this.farRoot.visible = false;
    this.farHole = { value: new THREE.Vector4(1, 1, -1, -1) };
    this.center = null; this.disposed = false;
    this.treeMat = treeMaterial();
    this.ribbonMat = trailMaterial();
    this.featMat = wettenAs(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'wood');
    this.dirtMat = wettenAs(new THREE.MeshLambertMaterial({ color: '#8a6a4a' }), 'soil');
    this.liftGroup = new THREE.Group(); this.root.add(this.liftGroup);
    this.liftBuilt = new Set(); this.chairs = [];
    this.stats = { tiles: 0, trees: 0 };
    this.detail = null;
    this.water = new Water(this.root); this.buildings = new Buildings(this.root); this.bridges = new Bridges(this.root); this.roads = new Roads(this.root); this.waterEpoch = -1;
    this.terrain.bridges = this.bridges;
    this.rocks = quality.rocksR ? new TrailDetailView(this.root, quality.rocksR) : null;
    // the forest ring around the rider, at the stand density the imagery shows (src/forest.js)
    this.forest = quality.forest ? new Forest(this.root, {
      canopyAt: (x, z) => this.canopyAt(x, z),
      has: (x, z) => this.terrain.has(x, z),
      ground: (x, z) => this.terrain.ground(x, z),
      clear: (x, z) => {
        const n = this.index.nearest(x, z, 5, (tr) => tr.kind !== 'run');
        if (n && n.dist < n.trail.width / 2 + 1.7) return false;
        return !this.nearLift(x, z, 7) && !(this.features && this.features.height(x, z) > 0.01) && !this.wet(x, z);
      },
    }, quality.forest, { ...treeGeometries(), log: logGeometry(), boulder: rockGeometry() }, treeMaterial) : null;
    // rock breaking out of the steep faces around the rider (src/crags.js); none in forest (where the imagery
    // shows canopy), on water, roads or buildings, or within a few metres of a trail, lift or jump
    this.crags = quality.crags ? new Crags(this.root, {
      has: (x, z) => this.terrain.has(x, z),
      ground: (x, z) => this.terrain.ground(x, z),
      clear: (x, z) => {
        const n = this.index.nearest(x, z, 12, (tr) => tr.kind !== 'run');
        if (n && n.dist < n.trail.width / 2 + 6) return false;
        return !this.nearLift(x, z, 10) && !(this.features && this.features.height(x, z) > 0.01) && !this.wet(x, z);
      },
      open: (x, z) => { const c = this.canopyAt(x, z); return c === undefined || c < 0.45; },
    }, quality.crags) : null;
  }
  // on a lake, pond or river (OSM water)
  wet(x, z) { return this.water.wet(x, z) || this.buildings.inside(x, z) || this.roads.on(x, z, 0.5); }
  // share of tree canopy the imagery shows at (x, z), 0..1; undefined until that tile's imagery is in
  canopyAt(x, z) {
    const [px, py] = this.terrain.toPx(x, z), tx = Math.floor(px / 256), ty = Math.floor(py / 256);
    const t = this.tiles.get(tileKey(Z, tx, ty));
    if (!t || !t.canopy) return undefined;
    return t.canopy[Math.floor(py - ty * 256) * 256 + Math.floor(px - tx * 256)] / 255;
  }

  // ---- data ----
  // bridges where trails cross mapped creeks, then rocks and roots (kept off jumps, berms and decks);
  // redress: re-mesh tiles already up so their trail ribbons stop at the decks
  planCrossings(redress) {
    if (!this.trails) return;
    const list = planBridges(this.trails, this.water.lines);
    this.bridges.set(list);
    if (!list.length) return;
    // rocks and roots under a deck come out (the deck carries the trail there)
    const off = [];
    for (const b of list) for (const it of this.detail.near(b.cx, b.cz, b.L / 2 + BRIDGE.RAMP + 3)) if (this.bridges.on(it.x, it.z, 1.5)) off.push(it);
    this.detail.drop(off);
    if (this.rocks && off.length) this.rocks.setIndex(this.detail);
    if (redress) {
      // only the tiles a deck touches: their ribbons stop at it (a full redress would stall a frame)
      this.trailsVer = (this.trailsVer || 0) + 1;
      for (const t of this.tiles.values()) {
        if (!t.mesh) continue;
        const [x0, x1, z0, z1] = this.tileRect(t);
        if (list.some((b) => Math.max(b.x0, b.x1) > x0 - 2 && Math.min(b.x0, b.x1) < x1 + 2 && Math.max(b.z0, b.z1) > z0 - 2 && Math.min(b.z0, b.z1) < z1 + 2)) this.dressTile(t);
      }
    }
  }
  // area: parseArea's { trails, lifts }, prepared (prepareArea) or not
  setArea(area) {
    const P = area.prepared || prepareArea(area);
    const { trails, lifts } = area;
    this.trails = trails; this.lifts = lifts;
    this.index = P.index;
    this.featureList = P.featureList;
    this.features = P.features;
    this.terrain.features = this.features;
    this.terrain.tread = P.tread;
    // rocks and roots on technical trails (planned per trail from its tags, kept off jumps and berms)
    this.detail = P.detail;
    this.terrain.detail = this.detail;
    if (this.rocks) this.rocks.setIndex(this.detail);
    this.planCrossings(false);
    // re-dress tiles that are already up, and re-mesh them around the new trails
    this.trailsVer = (this.trailsVer || 0) + 1;
    for (const t of this.tiles.values()) if (t.mesh) { this.dressTile(t); this.queueBuild(t); }
    this.liftBuilt.clear(); this.liftGroup.clear(); this.chairs = [];
    this.buildLifts();
    if (this.forest) this.forest.reset();
    if (this.crags) this.crags.reset();
  }

  // open-ground colour of the imagery under (x, z): undefined before its imagery loaded, null if no open ground
  tintAt(x, z) { const c = tileAt(this.frame, Z, x, z), t = this.tiles.get(tileKey(Z, c.tx, c.ty)); return !t || t.k < 0 ? undefined : t.tint || null; }
  height(x, z) { return this.terrain.height(x, z); }
  ground(x, z) { return this.terrain.ground(x, z); }
  normal(x, z) { return this.terrain.normal(x, z); }
  surface(x, z) {
    const n = this.index.nearest(x, z, 6, (t) => t.kind !== 'run');
    const road = this.roads.at(x, z);
    if (n) {
      const on = n.dist < n.trail.width / 2 + 0.5;
      if (!on && road) return roadSurface(road, n);
      // rough: 0 (groomed) .. 1 (rock garden), for the bike's chatter; off the trail it's rough ground
      const rough = on ? Math.min(1, 0.06 + (n.trail.tech || 0) * 0.55 + (this.detail && this.detail.height(x, z) > 0 ? 0.35 : 0)) : 0.6;
      return { onTrail: on, grip: on ? 1.05 : 0.88, roll: on ? 0.014 : 0.04, rough, dir: n.dir, dist: n.dist, cx: n.x, cz: n.z, trail: n.trail };
    }
    if (road) return roadSurface(road, null);
    return { onTrail: false, grip: 0.86, roll: 0.045, rough: 0.6, dir: null, dist: 99 };
  }
  // is (x, y, z) inside a tree's crown? (for the camera: checks the neighbouring cells too, crowns are wide)
  // full: the whole drawn crown (conifer tiers 2.75 s wide at the base with their ragged tips, broadleaf blob y 2.6-7.5 s, r ~2.3 s), for
  // whatever must not show through the branches (the camera's own check stays narrower so it doesn't jump in)
  treeBlock(x, y, z, full = false) {
    if (this.buildings && this.buildings.block(x, y, z)) return true;
    const cx = Math.floor(x / 8), cz = Math.floor(z / 8);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (let src = 0; src < 2; src++) {
      const a = src ? this.forest && this.forest.cell(cx + dx, cz + dz) : this.treeGrid.get((cx + dx) * 73856093 ^ (cz + dz) * 19349663);
      if (!a) continue;
      for (let i = 0; i < a.length; i += 4) {
        const s = a[i + 3], ex = x - a[i], ez = z - a[i + 1], h = y - a[i + 2];
        if (full) {
          const hs = h / s, e2 = ex * ex + ez * ez, bh = h - 5.2 * s, r = (2.75 - 0.33 * (hs - 1.6)) * s;   // conifer tiers' outline, ragged tips included
          if ((hs > 1.4 && hs < 9.2 && e2 < r * r) || e2 + bh * bh * 1.2 < 5.3 * s * s) return true;
          continue;
        }
        if (h < 1.2 * s || h > 9 * s) continue;
        const r = 1.6 * s * (1 - (h - 1.2 * s) / (8.5 * s));   // crowns narrow toward the top
        if (ex * ex + ez * ez < r * r) return true;
      }
    }
    return false;
  }
  // truthy when the rider runs into a trunk, or 'wall' for a building
  treeHit(x, y, z) {
    if (this.buildings && this.buildings.hit(x, y, z)) return 'wall';
    const cx = Math.floor(x / 8), cz = Math.floor(z / 8);
    for (let src = 0; src < 2; src++) {
      const a = src ? this.forest && this.forest.cell(cx, cz) : this.treeGrid.get(cx * 73856093 ^ cz * 19349663);
      if (!a) continue;
      for (let i = 0; i < a.length; i += 4) {
        const dx = x - a[i], dz = z - a[i + 1];
        if (dx * dx + dz * dz < 0.36 * a[i + 3] * a[i + 3] && y < a[i + 2] + 9 * a[i + 3]) return true;
      }
    }
    return false;
  }

  // ---- streaming ----
  ringParams(ring) {
    const q = this.q, i = Math.min(ring, 3);
    return { seg: q.seg[i], k: q.img[i] };
  }
  // Lakes, rivers, creeks and buildings around (lat, lon) from OpenFreeMap's vector tiles; quietly nothing if
  // they fail.
  async loadWater(lat, lon, radius = 3000) {
    try {
      const tpl = await tileTemplate(), polys = [], lines = [], houses = [], roads = [], want = new Set(['water', 'waterway', 'building', 'transportation']);
      await Promise.all(waterTiles(lat, lon, radius).map(async (t) => {
        try {
          const r = await fetchTimeout(tpl.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y), {}, 15000);
          if (!r.ok || this.disposed) return;
          const layers = decodeTile(new Uint8Array(await r.arrayBuffer()), want), w = waterFromTile(layers, t.z, t.x, t.y, this.frame);
          polys.push(...w.polys); lines.push(...w.lines); houses.push(...buildingsFromTile(layers, t.z, t.x, t.y, this.frame)); roads.push(...roadsFromTile(layers, t.z, t.x, t.y, this.frame));
        } catch { /* one tile missing: the rest still shows */ }
      }));
      if (this.disposed) return;
      this.water.set({ polys, lines }); this.buildings.set(houses); this.roads.set(roads); this.waterEpoch = -1;
      this.planCrossings(true);
      // what was planted before the water was known comes out of the lakes
      for (const t of this.tiles.values()) if (t.trees && t.treeRaw) this.plantTrees(t, t.treeRaw);
      if (this.forest) this.forest.reset();
      if (this.crags) this.crags.reset();
      this.onWater && this.onWater();
    } catch { /* no tiles service: no water */ }
  }
  // named summits around the park (for the skyline labels); [] when the tiles service is down
  async loadPeaks(lat, lon) {
    try { const p = await loadPeaks(lat, lon, this.frame, { template: tileTemplate, fetch: (u) => fetchTimeout(u, {}, 15000), decode: decodeTile, radius: this.q.far ? PEAKS.RADIUS_FAR : PEAKS.RADIUS }); return this.disposed ? [] : p; }
    catch { return []; }
  }
  // the ground as it is DRAWN anywhere in sight (labels sit on it, sight lines graze it): the riding tiles inside
  // the built square, else the backdrop (its mesh stays within BACK_TOL of these heights); null where neither is in
  drawnGround(x, z) {
    const h = this.hole.value;
    if (h.x < h.z && x > h.x && x < h.z && z > h.y && z < h.w && this.terrain.has(x, z)) return this.terrain.ground(x, z);
    if (this.bstore.has(x, z)) return this.bstore.ground(x, z) - BACK_DROP;
    if (this.farRoot.visible && this.fstore.has(x, z)) return this.fstore.ground(x, z);
    return this.terrain.has(x, z) ? this.terrain.ground(x, z) : null;
  }
  update(x, z) {
    if (this.disposed) return;
    // water: (re)built when its data arrives and whenever terrain tiles change while some of it still waits
    this.water.update(this.scene.fog && this.scene.fog.color);
    const g = this.groundOrNull ||= (wx, wz) => (this.terrain.has(wx, wz) ? this.terrain.ground(wx, wz) : null);
    if ((this.water.dirty || this.buildings.dirty || this.bridges.pending > 0 || this.roads.pending > 0) && this.terrain.epoch !== this.waterEpoch) {
      this.waterEpoch = this.terrain.epoch;
      if (this.water.dirty) this.water.build(g);
      this.bridges.touch(); this.roads.touch();
      this.buildings.touch();
    }
    // one of buildings / bridges / roads builds a few ms a frame: big villages never stall
    if (this.buildings.queue.length) this.buildings.build(g, BUILD_MS);
    else if (this.bridges.dirty) this.bridges.build(this.baseOrNull ||= (wx, wz) => (this.terrain.has(wx, wz) ? this.terrain.base(wx, wz) : null), g, BUILD_MS);
    else if (this.roads.dirty) this.roads.build(g, BUILD_MS);
    this.roads.update(x, z);
    (this.focus ||= { x: 0, z: 0 }).x = x; this.focus.z = z;
    let ranDress = false;
    const c = tileAt(this.frame, Z, x, z);
    const moved = !this.center || c.tx !== this.center.tx || c.ty !== this.center.ty;
    if (moved) {
      this.center = c;
      const want = tilesAround(c.tx, c.ty, this.q.radius);
      const keep = new Set();
      for (const w of want) {
        const key = tileKey(Z, w.tx, w.ty); keep.add(key);
        let t = this.tiles.get(key);
        if (!t) { t = { key, tx: w.tx, ty: w.ty, ring: w.ring, state: 'new', seg: 0, k: -1, mesh: null }; this.tiles.set(key, t); }
        t.ring = w.ring;
        const p = this.ringParams(w.ring);
        t.wantSeg = p.seg; t.wantK = p.k;
        if (t.state === 'new') this.requestHeights(t);
        else if (t.state === 'ready') { if (t.seg < t.wantSeg) this.queueBuild(t); if (t.k < t.wantK && !t.imgPending) this.requestImagery(t); if (t.ring <= this.q.treeRings && !t.trees && t.k >= 1 && !t.imgPending) this.requestImagery(t, true); }
      }
      // tiles we've moved away from: keep one spare ring (cheap to come back), drop the rest. Their ring is
      // measured fresh, so a teleport across the mountain frees everything it left behind.
      for (const [key, t] of this.tiles) if (!keep.has(key)) {
        const d = Math.max(Math.abs(t.tx - c.tx), Math.abs(t.ty - c.ty));
        t.ring = d;
        if (d > this.q.radius + 1) this.dropTile(t);
      }
      this.loader.reprioritize((job) => job.prio ? job.prio() : job.priority);
      if (this.q.backdrop) this.updateBackdrop(x, z);
      if (this.q.far) this.updateFar(x, z);
    }
    // retry imagery that failed (once a second is plenty)
    const now = performance.now();
    if (!this.lastImgCheck || now - this.lastImgCheck > 1000) {
      this.lastImgCheck = now;
      for (const t of this.tiles.values()) {
        if (t.state !== 'ready' || !t.mesh || t.imgPending || !t.imgRetryAt || now < t.imgRetryAt) continue;
        if (t.k < t.wantK || t.imgPartial) { t.imgRetryAt = 0; this.requestImagery(t); }
      }
    }
    // trailhead signs are only readable up close: hide far ones (each is two draw calls)
    if (!this.lastSignCull || now - this.lastSignCull > 500) {
      this.lastSignCull = now;
      this.buildSigns();
      for (const sg of this.signs || []) if (sg.mesh) sg.mesh.visible = (sg.x - x) ** 2 + (sg.z - z) ** 2 < 450 * 450;
      this.lodDress(x, z);
      ranDress = true;
      // adaptive terrain follows the rider: re-mesh a tile once the rider has moved a quarter of the way closer
      // to it (40 m at least), nearest first
      for (const t of this.tiles.values()) {
        if (t.state !== 'ready' || !t.mesh || !t.meshAt || t.building) continue;
        const b = t.bounds || (t.bounds = this.tileBounds(t));
        if (Math.hypot(x - t.meshAt.x, z - t.meshAt.z) > Math.max(40, 0.25 * rectDist(b, x, z))) this.queueBuild(t);
      }
      // trees, per chunk of a tile: full detail near the rider, a light version further out, a spire far away
      const G = treeGeometries();
      for (const t of this.tiles.values()) {
        if (!t.trees) continue;
        for (const im of t.trees.children) {
          const g = treeGeo(G, im.userData.kind, rectDist(im.userData.b, x, z));
          if (im.geometry !== g) im.geometry = g;
        }
      }
    }
    if (this.dressWant && !ranDress) this.lodDress(x, z);
    // build a little each frame: never more than ~5 ms of mesh work
    const t0 = performance.now();
    this.buildQueue.sort((a, b) => a.ring - b.ring);
    while (this.buildQueue.length && performance.now() - t0 < 5) this.buildTile(this.buildQueue.shift());
    // uploads to the GPU, most wanted first (ground meshes nearest the rider, then imagery, then the backdrop):
    // two a frame while riding, more behind the loading screen
    const nUp = this.dressBudget > 3 ? 8 : 2;
    for (let i = 0; i < nUp && this.uploadQueue.length && performance.now() - t0 < this.dressBudget + 5; i++) this.nextUpload()();
    if (this.forest) this.forest.update(x, z, performance.now() - t0 < 6 ? 2 : 0.5);
    if (this.crags) this.crags.update(x, z, performance.now() - t0 < 6 ? 1 : 0.3);
    if (this.rocks) this.rocks.update(x, z, (px, pz) => this.terrain.base(px, pz) + this.features.height(px, pz), (px, pz) => this.tintAt(px, pz) || null);
    this.updateHole();
  }
  requestHeights(t) {
    t.state = 'loading';
    this.loader.request({ kind: 'height', keep: true, z: Z, tx: t.tx, ty: t.ty, url: tileUrl(TERRAIN_URL, Z, t.tx, t.ty), priority: t.ring * 10, urgent: t.ring <= 1, prio: () => t.ring * 10, stillWanted: () => this.tiles.get(t.key) === t })
      .then((r) => {
        if (this.disposed || this.tiles.get(t.key) !== t) return;
        if (!r.ok) { t.state = 'new'; t.fails = (t.fails || 0) + 1; if (t.fails < 4) setTimeout(() => this.tiles.get(t.key) === t && this.requestHeights(t), 1500 * t.fails); return; }
        this.terrain.setTile(t.tx, t.ty, r.heights);
        t.state = 'ready';
        this.queueBuild(t);
        // neighbours' edges can now match ours
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = this.tiles.get(tileKey(Z, t.tx + dx, t.ty + dy)); if (n && n.mesh) { n.seg = 0; this.queueBuild(n); } }
        if (this.onTile) this.onTile(t);
      });
  }
  // GPU uploads wait here, each with a priority (lower first; ties in arrival order; see UPLOAD)
  // (pri may be a function: a tile's ring changes as the rider moves)
  upload(pri, fn) { fn.pri = pri; this.uploadQueue.push(fn); }
  nextUpload() {
    const Q = this.uploadQueue, p = (f) => (typeof f.pri === 'function' ? f.pri() : f.pri);
    let best = 0, bp = p(Q[0]);
    for (let i = 1; i < Q.length; i++) { const v = p(Q[i]); if (v < bp) { bp = v; best = i; } }
    return Q.splice(best, 1)[0];
  }
  queueBuild(t) { if (!this.buildQueue.includes(t)) this.buildQueue.push(t); }
  buildTile(t) {
    if (this.tiles.get(t.key) !== t || t.state !== 'ready') return;
    const seg = t.wantSeg;
    if (this.loader.worker) {
      // off the main thread: the worker holds its own copy of the heights
      if (t.building) { t.rebuild = true; return; }
      t.building = true;
      const f = this.frame;
      const lod = this.meshLod(t, seg);
      this.loader.request({ kind: 'mesh', z: Z, tx: t.tx, ty: t.ty, seg, drop: 0, lod, frame: { lat0: f.lat0, lon0: f.lon0, kx: f.kx, kz: f.kz }, priority: -1 }).then((r) => {
        t.building = false;
        if (this.disposed || this.tiles.get(t.key) !== t || !r.ok) return;
        const first = !t.mesh;
        this.upload(() => UPLOAD.mesh(t.ring, first && !t.mesh), () => this.applyGeometry(t, gridGeometry(r), seg));
        if (t.rebuild) { t.rebuild = false; this.queueBuild(t); }
      });
      return;
    }
    const lod = this.meshLod(t, seg); lod.cache = t.gridCache || (t.gridCache = {});
    this.applyGeometry(t, gridGeometry(buildAdaptive(this.frame, this.terrain, Z, t.tx, t.ty, seg, 0, lod)), seg);
  }
  // what the adaptive mesh needs: the rider in grid units, the tolerance, and the trails crossing the tile (their
  // cells keep finer triangles so ribbons sit on the ground). Remembers where the rider was, for rebuilds.
  meshLod(t, seg) {
    const b = t.bounds || (t.bounds = this.tileBounds(t)), F = this.focus || { x: (b[0] + b[1]) / 2, z: (b[2] + b[3]) / 2 };
    const gx = (x) => ((x - b[0]) / (b[1] - b[0])) * seg, gz = (z) => ((z - b[2]) / (b[3] - b[2])) * seg;
    t.meshAt = { x: F.x, z: F.z };
    if (t.trailGrid?.ver !== this.trailsVer || t.trailGrid?.seg !== seg) {
      const pts = [], m = 30, unit = (b[1] - b[0]) / seg;
      let wide = 0;
      for (const tr of this.trails) {
        if (tr.kind === 'run' || !tr.samples) continue;
        if (tr.box && (tr.box[1] < b[0] - m || tr.box[0] > b[1] + m || tr.box[3] < b[2] - m || tr.box[2] > b[3] + m)) continue;
        let on = false;
        for (const p of tr.samples) {
          if (p.x > b[0] - m && p.x < b[1] + m && p.z > b[2] - m && p.z < b[3] + m) { pts.push(gx(p.x), gz(p.z)); on = true; wide = Math.max(wide, tr.width / 2 + TREAD.SH); }
          else if (on) { pts.push(NaN, NaN); on = false; }
        }
        if (on) pts.push(NaN, NaN);
      }
      t.trailGrid = { ver: this.trailsVer, seg, pts: new Float32Array(pts), reach: Math.ceil(wide / unit) + 1 };
    }
    const [floor, perM] = this.q.tol || [0.04, 0.0012];
    return { fx: gx(F.x), fy: gz(F.z), floor, perM, trails: t.trailGrid.pts, trailsKey: this.trailsVer, trailReach: t.trailGrid.reach };
  }
  applyGeometry(t, geo, seg) {
    if (this.tiles.get(t.key) !== t) { geo.dispose(); return; }
    if (!t.mesh) {
      t.mesh = new THREE.Mesh(geo, groundMaterial(null, !!this.q.cover));
      t.mesh.receiveShadow = this.q.shadows;
      t.mesh.matrixAutoUpdate = false;
      this.root.add(t.mesh);
      this.requestImagery(t);
      this.dressTile(t);
      this.stats.tiles++;
    } else { t.mesh.geometry.dispose(); t.mesh.geometry = geo; }
    t.seg = seg;
  }
  // What to fetch for tile (z, tx, ty) drawn at zoom zi on a size x size canvas: its imagery tile URLs, or cuts
  // from the baked spot photos (null when none reaches it: the ground keeps its plain colour, no retries).
  imageryJob(z, tx, ty, zi, size) {
    const n = 2 ** (zi - z);
    if (this.baked) {
      const { cuts } = cutsFor(this.baked, tileBox(z, tx, ty), size);
      return cuts.length ? { baked: cuts, n, size } : null;
    }
    const urls = [];
    for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) urls.push([tileUrl(this.imagery.url, zi, tx * n + dx, ty * n + dy), dx, dy]);
    return { urls, n, size };
  }
  requestImagery(t, forTrees = false) {
    const k = Math.max(t.wantK, forTrees ? 1 : 0), n = 2 ** k, zi = Z + k;
    if (zi > this.imagery.max) return;
    const job = this.imageryJob(Z, t.tx, t.ty, zi, 256 * n);
    if (!job) { t.imgNone = true; return; }
    const wantTrees = t.ring <= this.q.treeRings && !t.trees;
    const mpp = (2 * Math.PI * 6378137 * Math.cos(this.frame.lat0 * Math.PI / 180)) / (256 * 2 ** zi);
    t.imgPending = true;
    this.loader.request({
      kind: 'image', ...job, priority: 15 + t.ring * 10, prio: () => 15 + t.ring * 10, stillWanted: () => this.tiles.get(t.key) === t,
      trees: wantTrees ? { spacing: Math.max(2, this.q.treeSpacing / mpp), max: this.q.treeMax, seed: hashStr(t.key) } : null,
    }).then((r) => {
      t.imgPending = false;
      if (this.disposed || this.tiles.get(t.key) !== t) return;
      // failed or patchy imagery: try again later (backing off), instead of leaving the tile bare
      if (!r.ok || r.partial) {
        t.imgFails = (t.imgFails || 0) + 1;
        t.imgRetryAt = performance.now() + Math.min(30000, 1500 * 2 ** t.imgFails);
        t.imgPartial = !!(r.ok && r.partial && t.imgFails < 4);
        if (!r.ok) return;
      } else { t.imgFails = 0; t.imgPartial = false; }
      this.upload(() => UPLOAD.image(t.ring), () => {
        if (this.tiles.get(t.key) !== t || !t.mesh) { r.bitmap && r.bitmap.close && r.bitmap.close(); return; }
        const tex = r.bitmap instanceof HTMLCanvasElement ? new THREE.CanvasTexture(r.bitmap) : new THREE.Texture(r.bitmap);
        tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(this.maxAniso, this.q.aniso);
        tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.needsUpdate = true;
        const old = t.mesh.material.map;
        t.mesh.material.map = tex;
        if (old && old !== placeholder) old.dispose();
        t.k = k;
        if (r.tint) t.tint = r.tint;
        if (r.canopy) t.canopy = r.canopy;
        if (r.trees && r.trees.length) this.plantTrees(t, r.trees);
      });
    });
  }
  plantTrees(t, arr) {
    if (t.trees) { this.root.remove(t.trees); for (const c of t.trees.children) c.dispose(); this.unindexTrees(t); this.stats.trees -= t.treeN || 0; }
    t.treeRaw = arr;
    const count = arr.length / 3, m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const G = treeGeometries();
    // two species: broadleaf trees mix in lower down (valleys), conifers own the high slopes
    const sp = new Uint8Array(count), keep = new Float32Array(count * 4);
    let n = 0, nb = 0; t.treePts = [];
    for (let i = 0; i < count; i++) {
      const px = t.tx * 256 + arr[i * 3] * 256, py = t.ty * 256 + arr[i * 3 + 1] * 256, sc = arr[i * 3 + 2];
      const x = (pxToLon(px, Z) - this.frame.lon0) * this.frame.kx, z = -(pxToLat(py, Z) - this.frame.lat0) * this.frame.kz;
      // keep trails, lift lines and jumps clear
      const near = this.index.nearest(x, z, 4.5, (tr) => tr.kind !== 'run');
      if (near && near.dist < near.trail.width / 2 + 1.8) continue;
      if (this.nearLift(x, z, 7)) continue;
      if (this.wet(x, z)) continue;          // dark lakes read as canopy in the photo; no trees through roofs
      const y = this.terrain.ground(x, z);
      const h = ((i * 2654435761) >>> 0) / 4294967296, broadP = Math.max(0, Math.min(0.5, (1450 - y) / 900));
      sp[n] = h < broadP ? 1 : 0; if (sp[n]) nb++;
      keep[n * 4] = x; keep[n * 4 + 1] = y; keep[n * 4 + 2] = z; keep[n * 4 + 3] = sc;
      t.treePts.push(x, z, y, sc);
      n++;
    }
    // one instanced mesh per species per chunk of the tile: each chunk picks its own detail and is culled
    // on its own when it's off screen
    const grp = new THREE.Group(), col = new THREE.Color();
    const b = t.bounds || (t.bounds = this.tileBounds(t)), NC = this.q.treeChunks || TREE_LOD.chunks, rects = chunkRects(b, NC), ch = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const fx = (keep[i * 4] - b[0]) / (b[1] - b[0]), fz = (keep[i * 4 + 2] - b[2]) / (b[3] - b[2]);
      ch[i] = Math.min(NC - 1, Math.max(0, Math.floor(fz * NC))) * NC + Math.min(NC - 1, Math.max(0, Math.floor(fx * NC)));
    }
    const F = this.focus;
    for (let c = 0; c < rects.length; c++) for (const kind of [0, 1]) {
      let total = 0; for (let i = 0; i < n; i++) if (sp[i] === kind && ch[i] === c) total++;
      if (!total) continue;
      const im = new THREE.InstancedMesh(treeGeo(G, kind, F ? rectDist(rects[c], F.x, F.z) : 0), this.treeMat, total);
      im.userData.kind = kind; im.userData.b = rects[c];
      let k = 0;
      for (let i = 0; i < n; i++) {
        if (sp[i] !== kind || ch[i] !== c) continue;
        const sc = keep[i * 4 + 3], tall = 0.88 + ((i * 7) % 6) * 0.05;
        q.setFromAxisAngle(up, (i * 2.399) % 6.283);
        s.set(sc, sc * tall, sc); p.set(keep[i * 4], keep[i * 4 + 1] - 0.3, keep[i * 4 + 2]);
        m.compose(p, q, s); im.setMatrixAt(k, m);
        const v = 0.84 + ((i * 13) % 7) * 0.045, w = kind ? 0.96 + ((i * 5) % 5) * 0.03 : 1;
        col.setRGB(v * w, v * (0.96 + ((i * 3) % 4) * 0.025), v * (kind ? 0.9 : 1)); im.setColorAt(k, col);
        k++;
      }
      im.castShadow = false; im.receiveShadow = false;
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      grp.add(im);
    }
    this.root.add(grp); t.trees = grp; t.treeKind = sp.slice(0, n);
    this.indexTrees(t);
    this.stats.trees += n; t.treeN = n;
  }
  indexTrees(t) {
    const a = t.treePts; if (!a) return;
    for (let i = 0; i < a.length; i += 4) {
      const k = Math.floor(a[i] / 8) * 73856093 ^ Math.floor(a[i + 1] / 8) * 19349663;
      let arr = this.treeGrid.get(k); if (!arr) this.treeGrid.set(k, (arr = []));
      arr.push(a[i], a[i + 1], a[i + 2], a[i + 3]);
    }
  }
  unindexTrees(t) {
    const a = t.treePts; if (!a) return;
    for (let i = 0; i < a.length; i += 4) this.treeGrid.delete(Math.floor(a[i] / 8) * 73856093 ^ Math.floor(a[i + 1] / 8) * 19349663);
    t.treePts = null;
  }
  // every drawn tree in the box: fn(x, y, z, scale, kind 0 conifer / 1 broadleaf) (y: the ground at its foot).
  // For the tree shadows (src/treeshade.js): the tiles' trees and the forest ring's.
  eachTree(x0, x1, z0, z1, fn) {
    for (const t of this.tiles.values()) {
      const a = t.treePts, kd = t.treeKind; if (!a || !t.trees) continue;
      const b = t.bounds; if (b && (b[1] < x0 || b[0] > x1 || b[3] < z0 || b[2] > z1)) continue;
      for (let i = 0, k = 0; i < a.length; i += 4, k++) { const x = a[i], z = a[i + 1]; if (x >= x0 && x <= x1 && z >= z0 && z <= z1) fn(x, a[i + 2], z, a[i + 3], kd ? kd[k] : 0); }
    }
    if (this.forest) this.forest.eachTree(x0, x1, z0, z1, fn);
  }
  treeCount() { return this.stats.trees + (this.forest ? this.forest.count : 0); }
  nearLift(x, z, d) {
    for (const l of this.lifts) for (let i = 1; i < l.pts.length; i++) {
      const a = l.pts[i - 1], b = l.pts[i], dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz;
      let t = L ? ((x - a.x) * dx + (z - a.z) * dz) / L : 0; t = Math.max(0, Math.min(1, t));
      if ((x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2 < d * d) return true;
    }
    return false;
  }
  dropTile(t) {
    this.tiles.delete(t.key);
    this.loader.forget(Z, t.tx, t.ty);
    this.terrain.dropTile(t.tx, t.ty);
    if (t.mesh) { this.root.remove(t.mesh); t.mesh.geometry.dispose(); if (t.mesh.material.map !== placeholder) t.mesh.material.map.dispose(); t.mesh.material.dispose(); }
    if (t.trees) { this.root.remove(t.trees); for (const c of t.trees.children) c.dispose(); this.unindexTrees(t); }
    this.undressTile(t);
    this.stats.tiles--;
  }
  // which square of tiles around the centre is fully built: the backdrop is cut away there
  updateHole() {
    if (!this.center) return;
    let r = -1;
    for (let k = 0; k <= this.q.radius; k++) {
      let ok = true;
      for (let dy = -k; dy <= k && ok; dy++) for (let dx = -k; dx <= k; dx++) {
        const t = this.tiles.get(tileKey(Z, this.center.tx + dx, this.center.ty + dy));
        if (!t || !t.mesh) { ok = false; break; }
      }
      if (!ok) break; r = k;
    }
    if (r < 0) { this.hole.value.set(1, 1, -1, -1); return; }
    const c = this.center;
    const x0 = (pxToLon((c.tx - r) * 256, Z) - this.frame.lon0) * this.frame.kx, x1 = (pxToLon((c.tx + r + 1) * 256, Z) - this.frame.lon0) * this.frame.kx;
    const z0 = -(pxToLat((c.ty - r) * 256, Z) - this.frame.lat0) * this.frame.kz, z1 = -(pxToLat((c.ty + r + 1) * 256, Z) - this.frame.lat0) * this.frame.kz;
    this.hole.value.set(x0 + 20, z0 + 20, x1 - 20, z1 - 20);
  }
  tileBounds(t) {
    const x0 = (pxToLon(t.tx * 256, Z) - this.frame.lon0) * this.frame.kx, x1 = (pxToLon((t.tx + 1) * 256, Z) - this.frame.lon0) * this.frame.kx;
    const z0 = -(pxToLat(t.ty * 256, Z) - this.frame.lat0) * this.frame.kz, z1 = -(pxToLat((t.ty + 1) * 256, Z) - this.frame.lat0) * this.frame.kz;
    return [Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1)];
  }
  readyAround(x, z, rings = 1) {
    const c = tileAt(this.frame, Z, x, z);
    for (let dy = -rings; dy <= rings; dy++) for (let dx = -rings; dx <= rings; dx++) {
      const t = this.tiles.get(tileKey(Z, c.tx + dx, c.ty + dy));
      if (!t || !t.mesh) return false;
    }
    return true;
  }
  // heights (not meshes) for the inner rings: enough to measure trails and pick a start
  heightsProgress() {
    let n = 0, done = 0;
    for (const t of this.tiles.values()) { if (t.ring > 1) continue; n++; if (t.state === 'ready') done++; }
    return n ? done / n : 0;
  }
  // every tile within r metres of (x, z) has its ground built: the rider can start here
  nearReady(x, z, r = 250) {
    const a = tileAt(this.frame, Z, x - r, z - r), b = tileAt(this.frame, Z, x + r, z + r);
    for (let ty = Math.min(a.ty, b.ty); ty <= Math.max(a.ty, b.ty); ty++) for (let tx = Math.min(a.tx, b.tx); tx <= Math.max(a.tx, b.tx); tx++) {
      const t = this.tiles.get(tileKey(Z, tx, ty));
      if (!t || !t.mesh) return false;
    }
    return this.dressedNear(x, z, Math.min(r, 150));
  }
  progress() {
    let n = 0, done = 0;
    for (const t of this.tiles.values()) { if (t.ring > 1) continue; n++; if (t.mesh) done++; }
    return n ? done / n : 0;
  }

  // ---- backdrop: the mountains on the horizon ----
  updateBackdrop(x, z) {
    const c = tileAt(this.frame, BZ, x, z);
    if (this.bcenter && Math.abs(c.tx - this.bcenter.tx) < 1 && Math.abs(c.ty - this.bcenter.ty) < 1) return;
    this.bcenter = c;
    for (const w of tilesAround(c.tx, c.ty, 1)) {
      const key = tileKey(BZ, w.tx, w.ty);
      if (this.backdrop.has(key)) continue;
      const b = { key, tx: w.tx, ty: w.ty, mesh: null };
      this.backdrop.set(key, b);
      this.loader.request({ kind: 'height', keep: true, z: BZ, tx: w.tx, ty: w.ty, url: tileUrl(TERRAIN_URL, BZ, w.tx, w.ty), priority: 25 + w.ring * 5 }).then(async (r) => {
        if (this.disposed || !r.ok) return;
        this.bstore.setTile(w.tx, w.ty, r.heights);
        // the far mountains at full DEM resolution where it shows (ridgelines, summits) and coarse where it's flat:
        // an adaptive mesh within BACK_TOL m of every DEM point, built off the main thread. A regular 64-segment
        // grid had about as many triangles and shaved summits by up to ~110 m.
        const f = this.frame, lod = { fx: 0, fy: 0, floor: BACK_TOL, perM: 0 };
        const arr = this.loader.worker
          ? await this.loader.request({ kind: 'mesh', z: BZ, tx: w.tx, ty: w.ty, seg: 256, drop: BACK_DROP, lod, frame: { lat0: f.lat0, lon0: f.lon0, kx: f.kx, kz: f.kz }, priority: 30 })
          : { ok: true, ...buildAdaptive(f, this.bstore, BZ, w.tx, w.ty, 256, BACK_DROP, lod) };
        if (this.disposed || this.backdrop.get(key) !== b || !arr.ok) return;
        this.upload(30, () => {
          const geo = gridGeometry(arr);
          b.mesh = new THREE.Mesh(geo, groundMaterial(this.hole));
          b.mesh.matrixAutoUpdate = false;
          this.root.add(b.mesh);
          this.refreshFar();
          const zi = Math.min(BZ + 2, this.imagery.max), n = 2 ** (zi - BZ), job = this.imageryJob(BZ, w.tx, w.ty, zi, Math.min(1024, 256 * n));
          if (!job) return;
          // the far mountains stay flat green without imagery: retry a failed or patchy load, backing off
          const getImg = (tries = 0) => this.loader.request({ kind: 'image', ...job, priority: 40 }).then((ri) => {
            if (this.disposed || this.backdrop.get(key) !== b) return;
            if ((!ri.ok || ri.partial) && tries < 5) setTimeout(() => getImg(tries + 1), 2000 * 2 ** tries);
            if (!ri.ok) return;
            this.upload(40, () => {
              const tex = ri.bitmap instanceof HTMLCanvasElement ? new THREE.CanvasTexture(ri.bitmap) : new THREE.Texture(ri.bitmap);
              tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
              const old = b.mesh.material.map;
              b.mesh.material.map = tex; b.mesh.material.needsUpdate = !old || old === placeholder;
              if (old && old !== placeholder) old.dispose();
            });
          });
          getImg();
        });
      });
    }
  }

  // ---- far view: the mountains out to 50-75 km (src/farview.js) ----
  updateFar(x, z) {
    const c = tileAt(this.frame, FARV.Z, x, z);
    if (this.fcenter && c.tx === this.fcenter.tx && c.ty === this.fcenter.ty) return;
    this.fcenter = c;
    const want = new Set(tilesAround(c.tx, c.ty, 1).map((w) => tileKey(FARV.Z, w.tx, w.ty)));
    for (const [key, b] of this.far) if (!want.has(key)) this.dropFar(key, b);
    for (const w of tilesAround(c.tx, c.ty, 1)) {
      const key = tileKey(FARV.Z, w.tx, w.ty);
      if (this.far.has(key)) continue;
      const b = { key, tx: w.tx, ty: w.ty, mesh: null };
      this.far.set(key, b);
      // last in line: everything nearer loads first
      this.loader.request({ kind: 'height', keep: true, z: FARV.Z, tx: w.tx, ty: w.ty, url: tileUrl(TERRAIN_URL, FARV.Z, w.tx, w.ty), priority: 45 + w.ring }).then(async (r) => {
        if (this.disposed || this.far.get(key) !== b || !r.ok) return;
        this.fstore.setTile(w.tx, w.ty, r.heights);
        // tolerance grows from the rider's spot (in this tile's grid)
        const f = this.frame, fp = this.focus || { x, z }, g = f.toGeo(fp.x, fp.z);
        const lod = { fx: lonToPx(g.lon, FARV.Z) - w.tx * 256, fy: latToPx(g.lat, FARV.Z) - w.ty * 256, floor: FARV.TOL, perM: FARV.PER_M };
        const arr = this.loader.worker
          ? await this.loader.request({ kind: 'mesh', z: FARV.Z, tx: w.tx, ty: w.ty, seg: 256, drop: 0, lod, frame: { lat0: f.lat0, lon0: f.lon0, kx: f.kx, kz: f.kz }, priority: 46 })
          : { ok: true, ...buildAdaptive(f, this.fstore, FARV.Z, w.tx, w.ty, 256, 0, lod) };
        if (this.disposed || this.far.get(key) !== b || !arr.ok) return;
        this.upload(46, () => {
          b.mesh = new THREE.Mesh(gridGeometry(arr), groundMaterial(this.farHole));
          b.mesh.matrixAutoUpdate = false;
          this.farRoot.add(b.mesh);
          this.refreshFar();
          const zi = Math.min(FARV.Z + this.q.far, this.imagery.max), n = 2 ** (zi - FARV.Z), job = this.imageryJob(FARV.Z, w.tx, w.ty, zi, 256 * n);
          if (!job) return;
          const getImg = (tries = 0) => this.loader.request({ kind: 'image', ...job, priority: 47 }).then((ri) => {
            if (this.disposed || this.far.get(key) !== b) return;
            if ((!ri.ok || ri.partial) && tries < 4) setTimeout(() => getImg(tries + 1), 3000 * 2 ** tries);
            if (!ri.ok) return;
            this.upload(47, () => {
              if (this.far.get(key) !== b) return;
              const tex = ri.bitmap instanceof HTMLCanvasElement ? new THREE.CanvasTexture(ri.bitmap) : new THREE.Texture(ri.bitmap);
              tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
              const old = b.mesh.material.map;
              b.mesh.material.map = tex; b.mesh.material.needsUpdate = !old || old === placeholder;
              if (old && old !== placeholder) old.dispose();
            });
          });
          getImg();
        });
      });
    }
  }
  dropFar(key, b) {
    this.far.delete(key); this.loader.forget(FARV.Z, b.tx, b.ty); this.fstore.dropTile && this.fstore.dropTile(b.tx, b.ty);
    if (b.mesh) { this.farRoot.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh.material.map && b.mesh.material.map.dispose(); b.mesh.material.dispose(); }
    this.refreshFar();
  }
  // The far ring shows once a nearer backdrop square is complete (it hides the ring's middle) and some of the
  // ring is in; its hole is that square, a little smaller so the two overlap. When the rider crosses into a new
  // backdrop square the hole stays on the old one (still drawn: backdrop tiles are kept) until the new one is in.
  refreshFar() {
    const c = this.bcenter;
    const full = !!c && !!this.q.far && tilesAround(c.tx, c.ty, 1).every((w) => { const b = this.backdrop.get(tileKey(BZ, w.tx, w.ty)); return b && b.mesh; });
    if (full) { const s = ringSquare(this.frame, c, BZ, FARV.INSET); this.farHole.value.set(s.x0, s.z0, s.x1, s.z1); this.farHoleSet = true; }
    this.farRoot.visible = !!this.farHoleSet && this.farRoot.children.length > 0;
  }
  // terrain shadows (src/terrainshade.js): the best ground height known at (x, z), riding tiles first
  shadeHeight(x, z) {
    if (this.terrain.has(x, z)) return this.terrain.ground(x, z);
    if (this.bstore.has(x, z)) return this.bstore.ground(x, z);
    return this.fstore.has(x, z) ? this.fstore.ground(x, z) : null;
  }
  shadeEpoch() { return `${this.terrain.epoch}/${this.bstore.epoch}/${this.fstore.epoch}`; }
  // the highest ground loaded anywhere (for the shadow march to know when to stop)
  shadeTop() {
    const k = `${this.bstore.epoch}/${this.fstore.epoch}`;
    if (this.topKey !== k) {
      this.topKey = k; let m = -Infinity;
      for (const st of [this.bstore, this.fstore]) for (const h of st.tiles.values()) for (let i = 0; i < h.length; i += 7) if (h[i] > m) m = h[i];
      this.topVal = m + 30;   // every 7th sample: allow for the ones skipped
    }
    return this.topVal;
  }
  // how far the haze may let you see from (x, z): out to just inside the far ring once it shows, else 14 km
  hazeEdge(x, z) {
    return this.farRoot.visible && this.fcenter ? farEdge(this.frame, this.fcenter, x, z) : FARV.EDGE_MIN;
  }

  // ---- trailhead signs (difficulty symbol + name), placed at the top of each listed trail ----
  setSigns(routes) {
    for (const g of this.signMeshes || []) { this.root.remove(g); }
    this.signMeshes = [];
    this.signs = routes.filter((r) => r.kind === 'mtb' || r.kind === 'run').slice(0, 80).map((r) => {
      const a = r.pts[0], b = r.pts[Math.min(r.pts.length - 1, 2)];
      const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
      // stand it just beside the trail, facing riders coming in
      return { r, x: a.x - (dz / L) * 2.2, z: a.z + (dx / L) * 2.2, yaw: Math.atan2(dx, dz), built: false };
    });
    this.buildSigns();
  }
  // a route's rating changed (estimated once its terrain loaded): repaint its sign
  refreshSigns(routes) {
    const set = new Set(routes);
    for (const sg of this.signs || []) if (set.has(sg.r) && sg.built) {
      this.root.remove(sg.mesh); sg.mesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map) o.material.map.dispose(); });
      this.signMeshes = this.signMeshes.filter((m) => m !== sg.mesh); sg.mesh = null; sg.built = false;
    }
    this.buildSigns();
  }
  // signs are painted (a canvas each) only within SIGN_BUILD of the rider; the 500 ms pass paints the rest
  // as the rider gets near (all 80 at once cost ~0.1 s of a phone's load). They show inside 450 m.
  buildSigns() {
    const f = this.focus;
    for (const sg of this.signs || []) {
      if (sg.built || !this.terrain.has(sg.x, sg.z)) continue;
      if (f && (sg.x - f.x) ** 2 + (sg.z - f.z) ** 2 > SIGN_BUILD * SIGN_BUILD) continue;
      sg.built = true;
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 192;
      const g = cv.getContext('2d');
      g.fillStyle = '#2b1d12'; g.fillRect(0, 0, 512, 192);
      g.fillStyle = '#4a3322'; g.fillRect(8, 8, 496, 176);
      const d = sg.r.diff, cx = 86, cy = 96;
      g.save(); g.translate(cx, cy);
      if (d === 0) { g.fillStyle = '#36c46a'; g.beginPath(); g.arc(0, 0, 48, 0, 7); g.fill(); }
      else if (d === 1) { g.fillStyle = '#3b8cff'; g.fillRect(-44, -44, 88, 88); }
      else if (d >= 2) {
        const n = d === 3 ? 2 : 1;
        for (let i = 0; i < n; i++) { g.save(); g.translate((i - (n - 1) / 2) * 50, 0); g.rotate(Math.PI / 4); g.fillStyle = d === 4 ? '#ff7a2f' : '#0d0f12'; g.strokeStyle = '#fff'; g.lineWidth = 5; g.fillRect(-30, -30, 60, 60); g.strokeRect(-30, -30, 60, 60); g.restore(); }
      } else { g.fillStyle = '#c9a27a'; g.fillRect(-44, -10, 88, 20); }
      g.restore();
      g.fillStyle = '#f2efe8'; g.font = '700 46px "Barlow Condensed", Arial Narrow, sans-serif'; g.textBaseline = 'middle';
      let name = sg.r.name; while (g.measureText(name).width > 330 && name.length > 4) name = name.slice(0, -2);
      if (name !== sg.r.name) name += '…';
      g.fillText(name, 160, 80);
      g.font = '600 26px Inter, Arial, sans-serif'; g.fillStyle = '#d9c7b0';
      g.fillText(sg.r.kind === 'run' ? 'SKI RUN' : (['EASY', 'INTERMEDIATE', 'DIFFICULT', 'EXPERT', 'PRO LINE'][d] || 'TRAIL') + (sg.r.diffEst ? ' · BY SLOPE' : ''), 160, 130);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const grp = new THREE.Group();
      // posts and the plain back plank in one mesh; printed face on the front only (no mirrored text)
      const postG = new THREE.BoxGeometry(0.1, 2.0, 0.1), backG = new THREE.BoxGeometry(1.96, 0.76, 0.05);
      grp.add(new THREE.Mesh(bake([[postG, '#3d2a1b', -0.75, 1.0, 0], [postG, '#3d2a1b', 0.75, 1.0, 0], [backG, '#3d2a1b', 0, 1.7, 0.03]]), bakedMaterial()));
      postG.dispose(); backG.dispose();
      const board = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.71), new THREE.MeshLambertMaterial({ map: tex }));
      board.position.set(0, 1.7, 0.06); grp.add(board);
      grp.position.set(sg.x, this.terrain.ground(sg.x, sg.z) - 0.05, sg.z);
      grp.rotation.y = sg.yaw + Math.PI;
      this.root.add(grp); this.signMeshes.push(grp); sg.mesh = grp;
    }
  }

  // ---- trail ribbons and jumps on a tile ----
  // Trail ribbons and jumps/berms, per chunk of the tile (src/lod.js DRESS): the far version is built with the
  // tile; the full one when the rider comes within DRESS.near of the chunk (lodDress), and the two swap there.
  // a tile's [x0, x1, z0, z1] in the local frame
  tileRect(t) {
    const x0 = (pxToLon(t.tx * 256, Z) - this.frame.lon0) * this.frame.kx, x1 = (pxToLon((t.tx + 1) * 256, Z) - this.frame.lon0) * this.frame.kx;
    const z0 = -(pxToLat(t.ty * 256, Z) - this.frame.lat0) * this.frame.kz, z1 = -(pxToLat((t.ty + 1) * 256, Z) - this.frame.lat0) * this.frame.kz;
    return [x0, x1, z0, z1];
  }
  dressTile(t) {
    this.undressTile(t);
    const [x0, x1, z0, z1] = this.tileRect(t);
    // chunks are built by lodDress, nearest first, a few milliseconds a frame (a tile's 4 chunks built at
    // once cost ~0.8 s of main thread on a throttled phone when the trails came in, Dec 18)
    t.dress = chunkRects([x0, x1, z0, z1]).map((b) => ({ b, geo: [null, null], built: [false, false], lod: -1, rib: null, feat: null }));
    this.dressWant = true;
    // lifts and signs that touch this tile can go up now
    this.buildLifts();
    this.buildSigns();
  }
  undressTile(t) {
    for (const ch of t.dress || []) {
      for (const m of [ch.rib, ch.feat]) if (m) this.root.remove(m);
      for (const g of ch.geo) if (g) { if (g.rib) g.rib.dispose(); if (g.feat) g.feat.dispose(); }
    }
    t.dress = null;
  }
  // show chunk ch at lod 0 (full) or 1 (far), building that version the first time
  setDressLod(ch, lod) {
    if (ch.lod === lod) return;
    if (!ch.built[lod]) { ch.geo[lod] = this.buildDress(ch.b, lod === 1); ch.built[lod] = true; }
    ch.lod = lod;
    const g = ch.geo[lod];
    for (const [k, mat, order] of [['rib', this.ribbonMat, 1], ['feat', this.featMat, 0]]) {
      if (g[k]) {
        if (!ch[k]) {
          ch[k] = new THREE.Mesh(g[k], mat); ch[k].renderOrder = order; ch[k].matrixAutoUpdate = false;
          ch[k].receiveShadow = this.q.shadows; if (k === 'feat') ch[k].castShadow = this.q.shadows;
          this.root.add(ch[k]);
        } else ch[k].geometry = g[k];
        ch[k].visible = true;
      } else if (ch[k]) ch[k].visible = false;
    }
  }
  // chunks near the rider get their full dressing, the rest the far version: versions already built swap
  // at once, new ones are built nearest first within budgetMs (at least one a call). Runs every frame while
  // anything is missing (dressWant) and in the 500 ms pass.
  lodDress(x, z, budgetMs = this.dressBudget) {
    const t0 = performance.now(), want = [];
    for (const t of this.tiles.values()) for (const ch of t.dress || []) {
      const d = rectDist(ch.b, x, z), lod = d < DRESS.near ? 0 : 1;
      if (lod !== ch.lod) want.push([d, ch, lod]);
    }
    want.sort((a, b) => a[0] - b[0]);
    let builds = 0, left = false;
    for (const [, ch, lod] of want) {
      if (!ch.built[lod]) {
        if (builds && performance.now() - t0 > budgetMs) { left = true; continue; }
        // while riding, the far versions trickle in (one per 50 ms): a backlog of them right after the start
        // must not cost a build every frame; the full versions near the rider never wait
        if (lod === 1 && budgetMs <= 3 && t0 - (this.lastFarBuild || -1e9) < 50) { left = true; continue; }
        if (lod === 1) this.lastFarBuild = t0;
        builds++;
      }
      this.setDressLod(ch, lod);
    }
    this.dressWant = left;
    return builds;
  }
  // every dressing chunk within r of (x, z) shows a version (the start must not pop its trail in)
  dressedNear(x, z, r) {
    for (const t of this.tiles.values()) for (const ch of t.dress || []) if (ch.lod < 0 && rectDist(ch.b, x, z) < r) return false;
    return true;
  }
  buildDress(b, far) {
    const inside = (p) => p.x >= b[0] && p.x < b[1] && p.z >= b[2] && p.z < b[3];
    const pos = [], col = [], idx = [], trl = [];
    const dirt = new THREE.Color('#7a5a3c'), dirtDark = new THREE.Color('#5b412a'), track = new THREE.Color('#8d7b66');
    const ground = (x, z) => this.terrain.height(x, z);   // ribbons keep a vertex where the line bends or the ground does (src/lod.js)
    const opt = far ? DRESS.ribbonFar : DRESS.ribbonNear;
    for (const tr of this.trails) {
      if (tr.kind === 'run' || !tr.samples) continue;
      if (tr.box && (tr.box[1] < b[0] || tr.box[0] >= b[1] || tr.box[3] < b[2] || tr.box[2] >= b[3])) continue;
      const S = tr.samples;
      let run = [];
      const flush = () => {
        if (run.length >= 2) this.ribbon(thinRun(run, ground, { ...opt, side: tr.width / 2 + TREAD.SH }), tr, pos, col, idx, trl, tr.kind === 'track' ? track : tr.kind === 'mtb' ? dirtDark : dirt, far);
        run = [];
      };
      for (let i = 0; i < S.length; i++) {
        if (this.bridges.on(S[i].x, S[i].z, 0)) { if (run.length) flush(); continue; }   // the deck is the trail here
        if (inside(S[i])) { if (!run.length && i > 0) run.push(S[i - 1]); run.push(S[i]); }
        else if (run.length) { run.push(S[i]); flush(); }
      }
      flush();
    }
    const out = { rib: null, feat: null };
    if (idx.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
      g.setAttribute('trl', new THREE.Float32BufferAttribute(trl, 3));
      g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
      out.rib = g;
    }
    // jumps, rollers and berms whose centre is in this chunk (src/lod.js featureGrid: polar grids for berms)
    const fl = (this.featureList || []).filter((f) => inside(f));
    if (fl.length) {
      const fp = [], fi = [], fc = [];
      for (const f of fl) {
        const gr = featureGrid(f, far, featureProfile, featureHeight);
        featureCells(gr, fp.length / 3, fi);
        for (let k = 0; k < gr.hs.length; k++) {
          const x = gr.xs[k], z = gr.zs[k], hgt = gr.hs[k];
          fp.push(x, this.terrain.base(x, z) + hgt + 0.04 - (hgt < 0.02 ? 0.06 : 0), z);
          const shade = 0.82 + Math.min(0.25, hgt * 0.12);
          fc.push(0.52 * shade, 0.38 * shade, 0.25 * shade);
        }
      }
      if (fi.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
        g.setIndex(fi); g.computeVertexNormals(); g.computeBoundingSphere();
        out.feat = g;
      }
    }
    return out;
  }
  ribbon(pts, tr, pos, col, idx, trl, color, far = false) {
    // five across: shoulder, tread edge, centre (the rut), tread edge, shoulder. The shoulders reach the
    // natural ground (TREAD.SH past the edge), so the benched tread and its fill read as one surface.
    // Far away three do (shoulder, centre, shoulder): the shader draws the edges from trl either way.
    const half = tr.width / 2, base = pos.length / 3, W = far ? [-(half + TREAD.SH), 0, half + TREAD.SH] : [-(half + TREAD.SH), -half, 0, half, half + TREAD.SH], nw = W.length;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b.x - a.x, dz = b.z - a.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const p = pts[i];
      for (const w of W) {
        const x = p.x - dz * w, z = p.z + dx * w;
        // the tyres sit on this surface (physics height), lifted just clear of the terrain mesh under it;
        // where the rut dips below the natural ground the mesh would cover it, so stay a hair above that
        const ph = this.terrain.base(x, z) + this.features.height(x, z), ng = this.terrain.ground(x, z);   // rocks/roots are drawn on top
        pos.push(x, Math.max(ph + RIBBON_LIFT, ng + RIBBON_LIFT + 0.01), z);
        col.push(color.r, color.g, color.b, 0.92);
        trl.push(w, p.s || 0, half);
      }
      if (i) { for (let q = 0; q < nw - 1; q++) { const a0 = base + (i - 1) * nw + q, a1 = a0 + 1, b0 = a0 + nw, b1 = b0 + 1; idx.push(a0, a1, b0, a1, b1, b0); } }
    }
  }

  // ---- lifts: towers, cables, moving chairs ----
  buildLifts() {
    for (const l of this.lifts) {
      if (this.liftBuilt.has(l.id)) continue;
      if (!l.pts.every((p) => this.terrain.has(p.x, p.z))) continue;
      this.liftBuilt.add(l.id);
      const g = new THREE.Group(), parts = [];
      const STEEL = '#8b9099', HOUSE = '#c9c3b6', ROOF = '#4b4f57';
      const stationG = new THREE.BoxGeometry(9, 5, 12), roofG = new THREE.BoxGeometry(10, 0.6, 13), towerG = new THREE.CylinderGeometry(0.35, 0.5, l.type === 'gondola' || l.type === 'cable_car' ? 11 : 8.5, 8), armG = new THREE.BoxGeometry(5, 0.35, 0.35);
      const path = resample(l.pts, Math.max(40, Math.min(90, l.len / 8)));
      const H = l.type === 'gondola' || l.type === 'cable_car' ? 11 : 8.5;
      const top = path.map((p) => new THREE.Vector3(p.x, this.terrain.ground(p.x, p.z) + H, p.z));
      path.forEach((p, i) => {
        const y = this.terrain.ground(p.x, p.z);
        if (i === 0 || i === path.length - 1) {
          const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], ry = Math.atan2(b.x - a.x, b.z - a.z);
          parts.push([stationG, HOUSE, p.x, y + 2.5, p.z, ry], [roofG, ROOF, p.x, y + 5.3, p.z, ry]);
        } else {
          const a = path[i - 1], b = path[i + 1];
          parts.push([towerG, STEEL, p.x, y + H / 2, p.z], [armG, STEEL, p.x, y + H, p.z, Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2]);
        }
      });
      const baked = new THREE.Mesh(bake(parts), bakedMaterial()); g.add(baked);
      for (const x of [stationG, roofG, towerG, armG]) x.dispose();
      // cables (up and down sides)
      const lineMat = new THREE.LineBasicMaterial({ color: '#2a2c30' });
      const sides = [];
      for (const s of [-2.2, 2.2]) {
        const pts = top.map((v, i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)]; const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1; return new THREE.Vector3(v.x - (dz / L) * s, v.y - 0.3, v.z + (dx / L) * s); });
        g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
        sides.push(pts);
      }
      // chairs
      const chairGeo = l.type === 'gondola' || l.type === 'cable_car' ? new THREE.BoxGeometry(1.8, 2.2, 1.8) : new THREE.BoxGeometry(2.4, 0.25, 0.8);
      const nChairs = Math.min(80, Math.floor(l.len / 30));
      const im = new THREE.InstancedMesh(chairGeo, new THREE.MeshLambertMaterial({ color: l.type === 'gondola' ? '#d23b2f' : '#30343a' }), nChairs * 2);
      g.add(im);
      this.chairs.push({ im, sides, n: nChairs, len: l.len, t: 0, hang: l.type === 'gondola' || l.type === 'cable_car' ? 2.6 : 2.0 });
      this.liftGroup.add(g);
      l.cable = sides[0];
    }
  }
  animate(dt) {
    wind.value += dt;
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
    for (const c of this.chairs) {
      c.t += dt * 4.5;
      let k = 0;
      for (let side = 0; side < 2; side++) {
        const pts = c.sides[side];
        const total = polyLen3(pts);
        for (let i = 0; i < c.n; i++) {
          let d = ((c.t + (i * total) / c.n) % total);
          if (side) d = total - d;
          at3(pts, d, p);
          p.y -= c.hang;
          m.compose(p, q, s); c.im.setMatrixAt(k++, m);
        }
      }
      c.im.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    this.disposed = true;
    this.water.dispose(); this.buildings.dispose(); this.bridges.dispose(); this.roads.dispose();
    if (this.forest) this.forest.dispose();
    if (this.crags) this.crags.dispose();
    if (this.rocks) this.rocks.dispose();
    for (const t of [...this.tiles.values()]) this.dropTile(t);
    for (const b of this.backdrop.values()) this.loader.forget(BZ, b.tx, b.ty);
    for (const b of this.backdrop.values()) if (b.mesh) { b.mesh.geometry.dispose(); b.mesh.material.map && b.mesh.material.map.dispose(); b.mesh.material.dispose(); }
    for (const [key, b] of [...this.far]) this.dropFar(key, b);
    this.farRoot.removeFromParent();
    this.scene.remove(this.root);
  }
}

export function resample(pts, step) {
  const out = [];
  if (!pts.length) return out;
  out.push({ x: pts[0].x, z: pts[0].z, s: 0 });
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], ex = b.x - a.x, ez = b.z - a.z, L = Math.sqrt(ex * ex + ez * ez);
    let d = step - carry;
    while (d <= L) { out.push({ x: a.x + (ex * d) / L, z: a.z + (ez * d) / L, s: 0 }); d += step; }
    carry = L - (d - step);
  }
  const last = pts[pts.length - 1], pl = out[out.length - 1];
  if (Math.hypot(last.x - pl.x, last.z - pl.z) > 0.2) out.push({ x: last.x, z: last.z });
  return out;
}
function polyLen3(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += pts[i].distanceTo(pts[i - 1]); return L; }
function at3(pts, d, out) {
  for (let i = 1; i < pts.length; i++) { const L = pts[i].distanceTo(pts[i - 1]); if (d <= L) return out.lerpVectors(pts[i - 1], pts[i], L ? d / L : 0); d -= L; }
  return out.copy(pts[pts.length - 1]);
}

export { DIFF, UNRATED, pointAt };
