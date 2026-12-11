// The streamed world: terrain tiles (heights, imagery, trees, trail ribbons, jumps) around the rider,
// a low-detail backdrop of the surrounding mountains, and lifts. Physics queries go through here too.
import * as THREE from '../vendor/three.module.min.js';
import { tileAt, tilesAround, pxToLat, pxToLon, tileKey, hashStr } from './geo.js';
import { Terrain } from './terrain.js';
import { buildGrid } from './grid.js';
import { TERRAIN_URL, IMAGERY, tileUrl } from './loader.js';
import { TrailIndex, FeatureIndex, planFeatures, featureHeight, DIFF, UNRATED, pointAt } from './trails.js';

const Z = 14, BZ = 11;

export const QUALITY = {
  low: { radius: 2, seg: [128, 128, 32, 16], img: [2, 1, 0, 0], treeRings: 1, treeMax: 1400, treeSpacing: 9, shadows: false, dpr: 1.0, aniso: 4, backdrop: 1 },
  medium: { radius: 2, seg: [128, 128, 48, 24], img: [2, 2, 1, 0], treeRings: 1, treeMax: 2600, treeSpacing: 7.5, shadows: false, dpr: 1.5, aniso: 8, backdrop: 1 },
  high: { radius: 3, seg: [256, 256, 64, 32], img: [3, 2, 1, 0], treeRings: 1, treeMax: 4500, treeSpacing: 6.5, shadows: true, dpr: 2, aniso: 8, backdrop: 1 },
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

function groundMaterial(hole) {
  const m = new THREE.MeshLambertMaterial({ map: placeholder });
  m.userData.hole = hole || null;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.detailMap = { value: detailTexture() };
    sh.uniforms.hole = hole || { value: new THREE.Vector4(1, 1, -1, -1) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorldP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorldP;\nuniform sampler2D detailMap;\nuniform vec4 hole;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vWorldP.x > hole.x && vWorldP.x < hole.z && vWorldP.z > hole.y && vWorldP.z < hole.w) discard;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float dn = texture2D(detailMap, vWorldP.xz * 0.23).r * 0.55 + texture2D(detailMap, vWorldP.xz * 0.041).r * 0.45;
        float dfade = 1.0 - smoothstep(30.0, 320.0, distance(vWorldP, cameraPosition));
        diffuseColor.rgb *= mix(1.0, 0.7 + dn * 0.6, dfade);
        diffuseColor.rgb = pow(diffuseColor.rgb, vec3(0.97)) * 1.04;`);
  };
  m.customProgramCacheKey = () => 'dirtline-ground';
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

let treeGeo = null;
function conifer() {
  if (treeGeo) return treeGeo;
  const parts = [colored(new THREE.CylinderGeometry(0.12, 0.2, 2.2, 4, 1, true).translate(0, 1.1, 0), '#4a3626')];
  const layers = [[2.2, 1.9, 4.4], [1.6, 4.6, 3.8], [1.0, 6.9, 3.2]];
  const greens = ['#1f3a24', '#24432a', '#284a2d', '#2d5232'];
  layers.forEach(([r, y, h], i) => parts.push(colored(new THREE.ConeGeometry(r, h, 6, 1, true).translate(0, y + h / 2 - 0.4, 0), greens[i])));
  treeGeo = mergeGeoms(parts);
  treeGeo.computeBoundingSphere();
  return treeGeo;
}

// ---------- the world ----------
export class World {
  constructor(scene, frame, loader, { quality = QUALITY.medium, imagery = 'esri', maxAniso = 8 } = {}) {
    this.scene = scene; this.frame = frame; this.loader = loader; this.q = quality; this.imagery = IMAGERY[imagery] || IMAGERY.esri;
    this.maxAniso = maxAniso;
    this.terrain = new Terrain(frame, Z);
    this.tiles = new Map(); this.buildQueue = []; this.uploadQueue = [];
    this.root = new THREE.Group(); scene.add(this.root);
    this.trails = []; this.lifts = []; this.index = new TrailIndex([]); this.features = new FeatureIndex([]);
    this.treeGrid = new Map();
    this.hole = { value: new THREE.Vector4(1, 1, -1, -1) };
    this.backdrop = new Map(); this.bstore = new Terrain(frame, BZ); this.bcenter = null;
    this.center = null; this.disposed = false;
    this.treeMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.ribbonMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    this.dirtMat = new THREE.MeshLambertMaterial({ color: '#8a6a4a' });
    this.liftGroup = new THREE.Group(); this.root.add(this.liftGroup);
    this.liftBuilt = new Set(); this.chairs = [];
    this.stats = { tiles: 0, trees: 0 };
  }

  // ---- data ----
  setArea({ trails, lifts }) {
    this.trails = trails; this.lifts = lifts;
    this.index = new TrailIndex(trails);
    this.featureList = planFeatures(trails);
    this.features = new FeatureIndex(this.featureList);
    this.terrain.features = this.features;
    for (const t of trails) t.samples = resample(t.pts, 1.5);
    // re-dress tiles that are already up
    for (const t of this.tiles.values()) if (t.mesh) { this.dressTile(t); }
    this.liftBuilt.clear(); this.liftGroup.clear(); this.chairs = [];
    this.buildLifts();
  }

  height(x, z) { return this.terrain.height(x, z); }
  ground(x, z) { return this.terrain.ground(x, z); }
  normal(x, z) { return this.terrain.normal(x, z); }
  surface(x, z) {
    const n = this.index.nearest(x, z, 6, (t) => t.kind !== 'run');
    if (n) {
      const on = n.dist < n.trail.width / 2 + 0.5;
      return { onTrail: on, grip: on ? 1.05 : 0.88, roll: on ? 0.014 : 0.04, dir: n.dir, dist: n.dist, cx: n.x, cz: n.z, trail: n.trail };
    }
    return { onTrail: false, grip: 0.86, roll: 0.045, dir: null, dist: 99 };
  }
  treeHit(x, y, z) {
    const a = this.treeGrid.get(Math.floor(x / 8) * 73856093 ^ Math.floor(z / 8) * 19349663);
    if (!a) return false;
    for (let i = 0; i < a.length; i += 4) {
      const dx = x - a[i], dz = z - a[i + 1];
      if (dx * dx + dz * dz < 0.36 * a[i + 3] * a[i + 3] && y < a[i + 2] + 9 * a[i + 3]) return true;
    }
    return false;
  }

  // ---- streaming ----
  ringParams(ring) {
    const q = this.q, i = Math.min(ring, 3);
    return { seg: q.seg[i], k: q.img[i] };
  }
  update(x, z) {
    if (this.disposed) return;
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
      for (const sg of this.signs || []) if (sg.mesh) sg.mesh.visible = (sg.x - x) ** 2 + (sg.z - z) ** 2 < 450 * 450;
    }
    // build a little each frame: never more than ~5 ms of mesh work
    const t0 = performance.now();
    this.buildQueue.sort((a, b) => a.ring - b.ring);
    while (this.buildQueue.length && performance.now() - t0 < 5) this.buildTile(this.buildQueue.shift());
    for (let i = 0; i < 2 && this.uploadQueue.length && performance.now() - t0 < 8; i++) this.uploadQueue.shift()();
    this.updateHole();
  }
  requestHeights(t) {
    t.state = 'loading';
    this.loader.request({ kind: 'height', keep: true, z: Z, tx: t.tx, ty: t.ty, url: tileUrl(TERRAIN_URL, Z, t.tx, t.ty), priority: t.ring * 10, prio: () => t.ring * 10, stillWanted: () => this.tiles.get(t.key) === t })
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
  queueBuild(t) { if (!this.buildQueue.includes(t)) this.buildQueue.push(t); }
  buildTile(t) {
    if (this.tiles.get(t.key) !== t || t.state !== 'ready') return;
    const seg = t.wantSeg;
    if (this.loader.worker) {
      // off the main thread: the worker holds its own copy of the heights
      if (t.building) { t.rebuild = true; return; }
      t.building = true;
      const f = this.frame;
      this.loader.request({ kind: 'mesh', z: Z, tx: t.tx, ty: t.ty, seg, drop: 0, frame: { lat0: f.lat0, lon0: f.lon0, kx: f.kx, kz: f.kz }, priority: -1 }).then((r) => {
        t.building = false;
        if (this.disposed || this.tiles.get(t.key) !== t || !r.ok) return;
        this.uploadQueue.unshift(() => this.applyGeometry(t, gridGeometry(r), seg));
        if (t.rebuild) { t.rebuild = false; this.queueBuild(t); }
      });
      return;
    }
    this.applyGeometry(t, tileGeometry(this.frame, this.terrain, Z, t.tx, t.ty, seg), seg);
  }
  applyGeometry(t, geo, seg) {
    if (this.tiles.get(t.key) !== t) { geo.dispose(); return; }
    if (!t.mesh) {
      t.mesh = new THREE.Mesh(geo, groundMaterial());
      t.mesh.receiveShadow = this.q.shadows;
      t.mesh.matrixAutoUpdate = false;
      this.root.add(t.mesh);
      this.requestImagery(t);
      this.dressTile(t);
      this.stats.tiles++;
    } else { t.mesh.geometry.dispose(); t.mesh.geometry = geo; }
    t.seg = seg;
  }
  requestImagery(t, forTrees = false) {
    const k = Math.max(t.wantK, forTrees ? 1 : 0), n = 2 ** k, zi = Z + k;
    if (zi > this.imagery.max) return;
    const urls = [];
    for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) urls.push([tileUrl(this.imagery.url, zi, t.tx * n + dx, t.ty * n + dy), dx, dy]);
    const wantTrees = t.ring <= this.q.treeRings && !t.trees;
    const mpp = (2 * Math.PI * 6378137 * Math.cos(this.frame.lat0 * Math.PI / 180)) / (256 * 2 ** zi);
    t.imgPending = true;
    this.loader.request({
      kind: 'image', urls, n, size: 256 * n, priority: 5 + t.ring * 10, prio: () => 5 + t.ring * 10, stillWanted: () => this.tiles.get(t.key) === t,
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
      this.uploadQueue.push(() => {
        if (this.tiles.get(t.key) !== t || !t.mesh) { r.bitmap && r.bitmap.close && r.bitmap.close(); return; }
        const tex = r.bitmap instanceof HTMLCanvasElement ? new THREE.CanvasTexture(r.bitmap) : new THREE.Texture(r.bitmap);
        tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(this.maxAniso, this.q.aniso);
        tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.needsUpdate = true;
        const old = t.mesh.material.map;
        t.mesh.material.map = tex;
        if (old && old !== placeholder) old.dispose();
        t.k = k;
        if (r.trees && r.trees.length) this.plantTrees(t, r.trees);
      });
    });
  }
  plantTrees(t, arr) {
    if (t.trees) { this.root.remove(t.trees); t.trees.dispose(); this.unindexTrees(t); }
    const count = arr.length / 3, m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const im = new THREE.InstancedMesh(conifer(), this.treeMat, count);
    const col = new THREE.Color();
    let n = 0; t.treePts = [];
    for (let i = 0; i < count; i++) {
      const px = t.tx * 256 + arr[i * 3] * 256, py = t.ty * 256 + arr[i * 3 + 1] * 256, sc = arr[i * 3 + 2];
      const x = (pxToLon(px, Z) - this.frame.lon0) * this.frame.kx, z = -(pxToLat(py, Z) - this.frame.lat0) * this.frame.kz;
      // keep trails, lift lines and jumps clear
      const near = this.index.nearest(x, z, 4.5, (tr) => tr.kind !== 'run');
      if (near && near.dist < near.trail.width / 2 + 1.8) continue;
      if (this.nearLift(x, z, 7)) continue;
      const y = this.terrain.ground(x, z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i * 2.399) % 6.283);
      s.set(sc, sc * (0.9 + ((i * 7) % 5) * 0.06), sc); p.set(x, y - 0.3, z);
      m.compose(p, q, s); im.setMatrixAt(n, m);
      const v = 0.82 + ((i * 13) % 7) * 0.05; col.setRGB(v, v * (0.95 + ((i * 3) % 4) * 0.03), v);
      im.setColorAt(n, col);
      t.treePts.push(x, z, y, sc);
      n++;
    }
    im.count = n; im.castShadow = false; im.receiveShadow = false;
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    this.root.add(im); t.trees = im;
    this.indexTrees(t);
    this.stats.trees += n;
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
    if (t.trees) { this.root.remove(t.trees); t.trees.dispose(); this.unindexTrees(t); }
    for (const m of [t.ribbon, t.feat]) if (m) { this.root.remove(m); m.geometry.dispose(); }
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
  readyAround(x, z, rings = 1) {
    const c = tileAt(this.frame, Z, x, z);
    for (let dy = -rings; dy <= rings; dy++) for (let dx = -rings; dx <= rings; dx++) {
      const t = this.tiles.get(tileKey(Z, c.tx + dx, c.ty + dy));
      if (!t || !t.mesh) return false;
    }
    return true;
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
      this.loader.request({ kind: 'height', url: tileUrl(TERRAIN_URL, BZ, w.tx, w.ty), priority: 25 + w.ring * 5 }).then((r) => {
        if (this.disposed || !r.ok) return;
        this.bstore.setTile(w.tx, w.ty, r.heights);
        this.uploadQueue.push(() => {
          const geo = tileGeometry(this.frame, this.bstore, BZ, w.tx, w.ty, 64, 4);
          b.mesh = new THREE.Mesh(geo, groundMaterial(this.hole));
          b.mesh.matrixAutoUpdate = false;
          this.root.add(b.mesh);
          const zi = Math.min(BZ + 2, this.imagery.max), n = 2 ** (zi - BZ), urls = [];
          for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) urls.push([tileUrl(this.imagery.url, zi, w.tx * n + dx, w.ty * n + dy), dx, dy]);
          // the far mountains stay flat green without imagery: retry a failed or patchy load, backing off
          const getImg = (tries = 0) => this.loader.request({ kind: 'image', urls, n, size: Math.min(1024, 256 * n), priority: 40 }).then((ri) => {
            if (this.disposed || this.backdrop.get(key) !== b) return;
            if ((!ri.ok || ri.partial) && tries < 5) setTimeout(() => getImg(tries + 1), 2000 * 2 ** tries);
            if (!ri.ok) return;
            this.uploadQueue.push(() => {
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
    for (const t of this.tiles.values()) if (t.mesh) this.buildSigns();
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
  buildSigns() {
    for (const sg of this.signs || []) {
      if (sg.built || !this.terrain.has(sg.x, sg.z)) continue;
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
  dressTile(t) {
    for (const m of [t.ribbon, t.feat]) if (m) { this.root.remove(m); m.geometry.dispose(); }
    t.ribbon = t.feat = null;
    const x0 = (pxToLon(t.tx * 256, Z) - this.frame.lon0) * this.frame.kx, x1 = (pxToLon((t.tx + 1) * 256, Z) - this.frame.lon0) * this.frame.kx;
    const z0 = -(pxToLat(t.ty * 256, Z) - this.frame.lat0) * this.frame.kz, z1 = -(pxToLat((t.ty + 1) * 256, Z) - this.frame.lat0) * this.frame.kz;
    const inside = (p) => p.x >= x0 && p.x < x1 && p.z >= z0 && p.z < z1;
    const pos = [], col = [], idx = [];
    const dirt = new THREE.Color('#7a5a3c'), dirtDark = new THREE.Color('#5b412a'), track = new THREE.Color('#8d7b66');
    for (const tr of this.trails) {
      if (tr.kind === 'run' || !tr.samples) continue;
      const S = tr.samples;
      let run = [];
      const flush = () => {
        if (run.length >= 2) this.ribbon(run, tr, pos, col, idx, tr.kind === 'track' ? track : tr.kind === 'mtb' ? dirtDark : dirt);
        run = [];
      };
      for (let i = 0; i < S.length; i++) {
        if (inside(S[i])) { if (!run.length && i > 0) run.push(S[i - 1]); run.push(S[i]); }
        else if (run.length) { run.push(S[i]); flush(); }
      }
      flush();
    }
    if (idx.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
      g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
      t.ribbon = new THREE.Mesh(g, this.ribbonMat); t.ribbon.renderOrder = 1; t.ribbon.receiveShadow = this.q.shadows;
      this.root.add(t.ribbon);
    }
    // jumps and rollers whose centre is on this tile
    const fl = (this.featureList || []).filter((f) => inside(f));
    if (fl.length) {
      const fp = [], fi = [], fc = [];
      for (const f of fl) {
        const A = f.len / 2 + 0.5, B = f.halfW + 1.6, na = Math.ceil((2 * A) / 0.4), nb = 8;
        const base = fp.length / 3;
        for (let j = 0; j <= nb; j++) for (let i = 0; i <= na; i++) {
          const a = -A + (2 * A * i) / na, bb = -B + (2 * B * j) / nb;
          const x = f.x + f.dx * a - f.dz * bb, z = f.z + f.dz * a + f.dx * bb;
          const hgt = featureHeight(f, x, z);
          fp.push(x, this.terrain.ground(x, z) + hgt + 0.04 - (hgt < 0.02 ? 0.06 : 0), z);
          const shade = 0.82 + Math.min(0.25, hgt * 0.12);
          fc.push(0.52 * shade, 0.38 * shade, 0.25 * shade);
        }
        for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) { const a = base + j * (na + 1) + i, b = a + 1, c = a + na + 1, d = c + 1; fi.push(a, c, b, b, c, d); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
      g.setIndex(fi); g.computeVertexNormals(); g.computeBoundingSphere();
      t.feat = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      t.feat.castShadow = this.q.shadows; t.feat.receiveShadow = this.q.shadows;
      this.root.add(t.feat);
    }
    // lifts and signs that touch this tile can go up now
    this.buildLifts();
    this.buildSigns();
  }
  ribbon(pts, tr, pos, col, idx, color) {
    const half = tr.width / 2, base = pos.length / 3;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b.x - a.x, dz = b.z - a.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const p = pts[i];
      for (const s of [-1.6, -1, 1, 1.6]) {
        const w = Math.abs(s) > 1.2 ? half + 0.35 : half;
        const x = p.x - dz * w * Math.sign(s), z = p.z + dx * w * Math.sign(s);
        pos.push(x, this.terrain.height(x, z) + 0.1, z);
        const alpha = Math.abs(s) > 1.2 ? 0 : 0.92;
        const v = 0.9 + 0.1 * Math.sin(i * 1.7 + s);
        col.push(color.r * v, color.g * v, color.b * v, alpha);
      }
      if (i) { for (let q = 0; q < 3; q++) { const a0 = base + (i - 1) * 4 + q, a1 = a0 + 1, b0 = a0 + 4, b1 = b0 + 1; idx.push(a0, a1, b0, a1, b1, b0); } }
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
    for (const t of [...this.tiles.values()]) this.dropTile(t);
    for (const b of this.backdrop.values()) if (b.mesh) { b.mesh.geometry.dispose(); b.mesh.material.map && b.mesh.material.map.dispose(); b.mesh.material.dispose(); }
    this.scene.remove(this.root);
  }
}

export function resample(pts, step) {
  const out = [];
  if (!pts.length) return out;
  out.push({ x: pts[0].x, z: pts[0].z });
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.z - a.z);
    let d = step - carry;
    while (d <= L) { out.push({ x: a.x + ((b.x - a.x) * d) / L, z: a.z + ((b.z - a.z) * d) / L }); d += step; }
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
