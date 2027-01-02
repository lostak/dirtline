// The streamed world: terrain tiles (heights, imagery, trees, trail ribbons, jumps) around the rider,
// a low-detail backdrop of the surrounding mountains, and lifts. Physics queries go through here too.
import { FINER } from './finer.js';
import { FIRE } from './campfire.js';
import { larchesAt, setLarches } from './larch.js';
import { seasonFall, setFall, leavesStay } from './autumn.js';
import { floraAt } from './flora.js';
import { ballOf, castNear } from './nearcast.js';
import { thinning, atFeet, withRows, DRESS, rectDist, chunkRects, featureGrid, featureCells, coarsePick, cutHole } from './lod.js';
import * as THREE from '../vendor/three.module.min.js';
import { tileAt, tilesAround, pxToLat, pxToLon, lonToPx, latToPx, tileKey, hashStr } from './geo.js';
import { Terrain } from './terrain.js';
import { buildGrid, buildAdaptive } from './grid.js';
import { COVER_G } from './decode.js';
import { FARF, spireBlocks } from './spires.js';
import { coastal, SEA } from './heights.js';
import { clings, spiring, placeSpires, spireMaterial, crownTint, growCards } from './farforest.js';
import { earthOf } from './earths.js';
import { SOIL, SOIL_U, PATCH, soilSum, dirtTint, patchTint, roadTint, redRock, redStone, easeSoil } from './soil.js';
import { growClouds } from './clouds.js';
import { Stir, FLUID_U, FLUID_PARS, FLUID_HERE } from './stir.js';
import { detailTexture, growDetail, swardTexture, setGrain, growSward, rockTexture, growRock, slickTexture, growSlick, ribsTexture, growRibs, floorTexture, growFloor } from './sward.js';
import { SWARD } from './sward-paint.js';
import { TERRAIN_URL, IMAGERY, FUN_IMAGERY, tileUrl, fetchTimeout, again, bytesOf } from './loader.js';
import { cutsFor, tileBox } from './baked.js';
import { leafyShare, regionAt, winterOf, pinesAt, dryMost } from './woods.js';
import { kinAt, birchAt, aspenShare, fernsAt, lushAt, fernShare, sageShare, brushShare, brushy, mossAt, moorAt, bloomsAt, setBlooms } from './kin.js';
import { leafLight, hazeOnce } from './leaflight.js';
import { creekMaterial, CREEK, fordFade } from './creek.js';
import { BASIN, digTile } from './basin.js';
import { SLAB, SLAB_U, SLAB_HUE, SLAB_PARS, SLICK_PARS, SLAB_JUMP, SLAB_MAP, SLAB_BUMP, SLAB_POOL, SLAB_FACE, SLAB_TRAIL, setSlabs, slabsAt, slabAt, bedrock, rocky, BED } from './slab.js';
import { AFTER_PARS, SKY_THERE_GLSL, skyLevel } from './skyline.js';
import { MOSS_U } from './weathering.js';
import { Water, WATER, waterFromTile, tilesAround as waterTiles, SEA_GLSL, SEA_LOOK } from './water.js';
import { Fronts } from './shops.js';
import { Buildings, buildingsFromTile, growFacades, untangle, doorOf, freeTrails } from './buildings.js';
import { placeAt } from './house-style.js';
import { Street } from './street.js';
import { leftHand } from './traffic.js';
import { tradesFromTile, placeTrades, windOf } from './trades.js';
import { Eaves } from './eaves.js';
import { PAVE_U, Pavements } from './pavement.js';
import { Snowbanks } from './snowbank.js';
import { Gardens } from './gardens.js';
import { Bases, BASE, TERRACE, planTerraces } from './base.js';
import { LOGS } from './logs.js';
import { prepareArea, laddersOf, mappedOf, SAMPLE } from './area.js';
import { Bridges, planBridges, under, beside, inTheWay, onRoads, BRIDGE, parts, timberMesh, timberLook } from './bridges.js';
import { Lifts, isStation } from './lifts.js';
import { FirstLook, LOOK } from './firstlook.js';
import { ROAD, Roads, roadsFromTile, ROAD_U, yellowLines, growTar } from './roads.js';
import { tileTemplate } from './osmtiles.js';
import { decodeTile } from './mvt.js';
import { loadPeaks, PEAKS } from './peaks.js';
import { funAt, funVents } from './funmaps.js';
import { photoGlsl, photoAlbedo, srgbToLinear } from './phototrue.js';
import { RIBS_MAP } from './farslope.js';
import { SLENDER, sidesOf, slender } from './slender.js';
import { SNOW_GROUND, FOREST_GLSL, SNOW_DRIFTS, SNOW_TRAIL, SNOW_JUMP, ICE, iceSnow, EVER_U } from './winter.js';
import { EARTH, MATTER_AT, WETTED, isMatter, partOf } from './matter.js';
import { WET_U, WET_PARS, WET_SKY, WET_SHEEN, PUDDLE_PARS, RAIN, WET, puddleLevel, puddleDeep, puddleBend, rutSide, wettenAs } from './rain.js';
import { MEADOW_U, MOOR_U, BRUSH_U, BRUSH_FAR, EARTH_U, earthHue, meadow, coverOf, LITTER, meadowHue, COVER_PARS, COVER_MAP, GRAIN_MAP, COVER_BUMP, LITTER_K, LITTER_MAP, FLOOR_U, DAMP_U, mossy, floorOf, groundLights, KEEN } from './groundcover.js';
import { Forest, FOREST, HUE } from './forest.js';
import { CLIFF_PARS, CLIFF_MAP, UNBLUE_MAP, GREENEST, natureGlsl } from './cliff.js';
import { LEDGE_MAP } from './ledges.js';
import { HILL_MAP } from './hillside.js';
import { loadClimate, dryness, juniperShare } from './climate.js';
import { openness, isYoung, youngSize, fitted, letDown, uneven, roomFor, HABIT_GLSL } from './stature.js';
import { snagGeometry, snagShare } from './snag.js';
import { STANDS_GLSL, STANDS_READ, FRONT_GLSL, FOOT_GLSL, BURIED_GLSL, LAID_GLSL } from './treefoot.js';
import { FLARE, Leaves, spruce, pine, leafyTree, juniperTree, SPRUCE, PINE, CONIFER, JUNIPER, KIN_U, treeFernGeometry, shared, inCrown, wearFoliage, growBark, foliageParams, foliageTexture, leavesOut, paintBy, FOL, FOLD, SEE_GLSL, FOLD_GLSL } from './foliage.js';
import { Crags, CRAGS } from './crags.js';
import { FARV, ringSquare, farEdge } from './farview.js';
import { CLIP, clipPicture, clipShader, middles, skyline, tileFit, wedge } from './clipmap.js';
import { ClipTile } from './clipland.js';
import { rootsToStones, rootCover } from './detail.js';
import { TrailDetailView, rockGeometry, STONE_MAP } from './rocks.js';
import { Signs } from './signs.js';
import { Traps } from './radar.js';
import { VIEWS, viewFrom, lookouts, shutsView, before as beforeBench } from './lookout.js';
import { isDrawn } from './drawnid.js';
import { kindAt, gradePoints, gradeTile } from './city.js';
import { BUMPS, BUMPS_LAY, BUMPS_LEAN, BUMPS_PARS, across, depthFor, stretches, swell, wave } from './brakebumps.js';
import { WAY_LAY, WAY_TOP, WAY_JUMP, WAY_OPEN, WAY_DUST, woodsRound, stony } from './treadface.js';
import { DROP, FACED, LEDGE_JUMP, LEDGE_SNOW, edgeOf } from './drops.js';
import { LADDER, woodJump, woodWall, gapStakes, planked, dropOf, sunkAt, onPlanks } from './woodjump.js';
import { WALL, planks, wallAt } from './wallride.js';
import { logGeometry } from './deadwood.js';
import { Still } from './still.js';
import { golfAt } from './golf-at.js';
import { hayAt } from './hay-at.js';
import { grovesAt, OLIVE } from './grove-at.js';
import { steamAt } from './steam-at.js';
import { ASH_U, LAVA_U, ASH_PARS, ASH_ON, ASH_OFF, ASH_MAP, LAVA_LIGHT, ashShare, barren } from './ash.js';
import { TrailIndex, FeatureIndex, TREAD, featureHeight, featureProfile, belowLip, BANKED, DIFF, UNRATED, alongAt, pointAt } from './trails.js';
import { painted } from './pen.js';

// riding on a road: asphalt grips and rolls best and is smooth; gravel roads in between trail and asphalt
export const roadSurface = (r, n) => ({ onTrail: false, road: r.cls, paved: !!r.paved, grip: r.paved ? 1.12 : 0.98, roll: r.paved ? 0.008 : 0.016, rough: r.paved ? 0.02 : 0.3, dir: n ? n.dir : null, dist: n ? n.dist : 99, cx: n && n.x, cz: n && n.z, trail: n && n.trail });
const Z = 14, BZ = 11, BUILD_MS = 3, BACK_DROP = 4, BACK_TOL = 15;   // backdrop: sunk this far under the riding tiles, drawn within BACK_TOL m of the DEM   // BUILD_MS: building chunks built per frame, at most this long
// trail ribbons ride this far above the surface the tyres touch (was 0.1 m: the wheels looked sunk into the dirt)
export const RIBBON_LIFT = 0.025, SEAT = { SINK: 0.015, FADE: 0.3, EASE: 14, HALF: 0.59, DOWN: -0.14, UP: 0.16 };   // (seat: World.seat; EASE: 1/s, how fast a model follows it; HALF: m from a bike's middle to where a tyre touches; DOWN, UP: World.span's ends)

// Trails and jumps in the distance: m past which a 2 m wide ribbon or a 1.5 m jump is under about a pixel and a half on
// screen. Whole chunks further off than that are neither drawn nor built.
// Low changes from the full version of them to the light one nearer by (m): what that moves, 15 cm at most, is there under a
// pixel of a phone's screen.
// Puts each part of a jump mesh (geometry.userData.parts) into its index in full or, further off than near metres, rough. True: it changed
export function detailParts(g, x, z, near) {
  const P = g.userData.parts; let turn = false;
  for (const p of P) { const d = Math.hypot(p.x - x, p.z - z) - p.r, off = !!p.rough && d > near * (p.off ? 1 : 1.06); if (off !== p.off) { p.off = off; turn = true; } }
  if (!turn) return false;
  const I = g.index.array; let n = 0; for (const p of P) { const a = p.off ? p.rough : p.fine; I.set(a, n); p.start = n; p.count = a.length; n += a.length; }
  g.index.needsUpdate = true; g.setDrawRange(0, n); return true;
}
// from how far off a jump is drawn by fewer corners (what that leaves out: under a pixel)
export const FEAT_NEAR = { low: 80, medium: 120, high: 160 };
// where a trail's light version takes over: as soon as what it leaves out is under a pixel on that setting's finest screen
export const DRESS_NEAR_LOW = 150, DRESS_NEAR = { medium: 220, high: 300 }, dressNear = (q) => q.dressNear || DRESS.near;
export const DRESS_FAR = { low: { rib: 1300, feat: 900 }, medium: { rib: 1900, feat: 1300 }, high: { rib: 2600, feat: 1800 } };
// one piece of the trails' dressing: the rectangle it covers, its full and its far version, and what of it is up
const chunkOf = (b) => ({ b, geo: [null, null], built: [false, false], lod: -1, rib: null, feat: null, wood: null });
// ch: a tile's chunk { rib, feat (meshes), lod, geo }, d: m from the rider. 5% of slack, so none flickers at the line
export function dressShown(ch, d, far) {
  ch.hid ||= { rib: false, feat: false };
  for (const k of ['rib', 'feat']) { ch.hid[k] = d > far[k] * (ch.hid[k] ? 0.95 : 1); if (ch[k]) ch[k].visible = !ch.hid[k] && ch.lod >= 0 && !!ch.geo[ch.lod][k]; }
  if (ch.wood) ch.wood.visible = !ch.hid.feat && ch.lod >= 0 && !!ch.geo[ch.lod].wood;
}
// a chunk of a tile's own trees, d m from the rider: drawn until the far forest that stands in for it is at full height
// (spires: that is there, or about to be)
// a tile is a quarter wider in Carolina than at Whistler: more planting cells there, or its woods would be thinner
export const closeCells = (S, lat) => Math.round(S.CLOSE * Math.max(1, Math.cos(lat * Math.PI / 180) / Math.cos(50 * Math.PI / 180)) / FARF.BLOCKS) * FARF.BLOCKS;
export const treesShown = (d, spires, S) => !spires || d < S.NEAR + S.FADE;
export const QUALITY = {
  // seg: grid per ring (2^k; the mesh itself is adaptive, src/rtin.js). tol: metres off the true ground allowed
  // near the rider, and per metre of distance beyond (0.0012 ≈ 1 px at 1080p and a 56° view)
  low: { fine: FINER.FINE.low, treeLod: 0.4, radius: 2, seg: [256, 128, 32, 16], tol: [0.05, 0.0028], treeChunks: 5, img: [2, 1, 0, 0], treeRings: 1, treeMax: 1400, treeSpacing: 9, shadows: false, dpr: 1.0, sharp: 1.65, aniso: 4, backdrop: 1, shade: true, far: 0, forest: FOREST.low, spires: FARF.low, crags: CRAGS.low, rocksR: 30, dressFar: DRESS_FAR.low, dressNear: DRESS_NEAR_LOW, featNear: FEAT_NEAR.low },
  medium: { fine: FINER.FINE.medium, treeLod: 0.6, radius: 2, seg: [256, 256, 64, 32], tol: [0.045, 0.0018], img: [2, 2, 1, 0], treeRings: 1, treeChunks: 5, treeMax: 2600, treeSpacing: 7.5, shadows: false, dpr: 1.5, sharp: 2.1, aniso: 8, backdrop: 1, shade: true, far: 1, post: true, cover: true, forest: FOREST.medium, spires: FARF.medium, crags: CRAGS.medium, rocksR: 45, dressFar: DRESS_FAR.medium, dressNear: DRESS_NEAR.medium, featNear: FEAT_NEAR.medium },
  high: { fine: FINER.FINE.high, radius: 3, seg: [256, 256, 64, 32], tol: [0.04, 0.0012], img: [3, 2, 1, 0], treeRings: 1, treeChunks: 5, treeMax: 4500, treeSpacing: 6.5, shadows: true, ao: true, dpr: 2, aniso: 8, backdrop: 1, shade: true, far: 2, post: true, cover: true, forest: FOREST.high, spires: FARF.high, crags: CRAGS.high, rocksR: 65, dressFar: DRESS_FAR.high, dressNear: DRESS_NEAR.high, featNear: FEAT_NEAR.high },
};

// ---------- shared materials ----------
// Land whose photo is still on its way is one plain colour: the mean of the open ground seen so far (the hills round Moab
// come in red, not green), darker and greener the more of it is woods, and a dull green before there is any.
const UNSEEN = [92, 104, 70], WOODS = [62, 76, 50], placeholder = (() => { const t = new THREE.DataTexture(new Uint8Array([...UNSEEN, 255]), 1, 1); t.needsUpdate = true; t.colorSpace = THREE.SRGBColorSpace; return t; })();
// seen: [{ tint: [r, g, b], wooded: 0..1 }]
export function unseen(seen) {
  const d = placeholder.image.data, n = seen.length, to = UNSEEN.map((v, i) => Math.round(n ? seen.reduce((s, t) => s + t.tint[i] + (WOODS[i] - t.tint[i]) * t.wooded, 0) / n : v));
  if (to.some((v, i) => Math.abs(v - d[i]) > 2)) { d.set(to); placeholder.needsUpdate = true; }
  return d;
}
export const WADE = { UNDER: 0.12, DEEP: 0.35 };   // m over the sea's level the ground may be and still be sea; how deep it is for a wheel
// A photo of which squares are missing, or came from a coarser one (sureSquare in src/loader.js): is it worth putting up over
// the one tile t has? Never bare squares over a whole photo, and no second time for the same
export const betterPhoto = (t, k, r) => t.k < 0 || (r.bare || 0) < (t.imgBare || 0) || (!r.bare && (k > t.k || (k === t.k && r.sharp > (t.imgSharp ?? Infinity)) || (!t.canopy && !!r.canopy)));
// ask once more for a photo out of reach of the rider's own tiles? As long as squares are bare; for sharper ones a few times
export const askAgain = (r, tries, most) => !r.ok || r.bare > 0 || (!!r.partial && tries < most), askIn = (tries, ms) => Math.min(30000, ms * 2 ** tries);
export const woodedShare = (canopy) => { let n = 0, s = 0; for (let i = 0; i < canopy.length; i += 37) { s += canopy[i]; n++; } return n ? s / n / 255 : 0; };

// cover: paint the surface detail the photo is too coarse to show, near the rider (src/groundcover.js)
// The ground is drawn in triangles 6 m across; the benched trail, the tyres and the creeks on it follow the true shape,
// and a triangle can stand some 15 cm proud of them. So the ground tests its depth as if it lay a little further away along
// the line of sight (metres, by distance): whatever lies on it wins the near-tie, while a crest still hides what is
// more than a few steps behind it. Only the depth moves, not the picture.
const SLICE = { SHARE: 0.1, MOST: 60, PURSE: 5, OF: 0.3, ALL: 300, LEAST: 0.4 };   // of a frame's time, for one kind of work, and at most so many ms; all of it together: ms, or this share of a slow machine's frame, at most ALL; and what each gets even so
// brings the nearest of the pieces waiting to be built to the front -> how far it is, m. A piece begun is finished first, unless one is much nearer
export function nearFirst(Q, x, z, at) {
  let best = -1, D = Infinity; for (let i = 0; i < Q.length; i++) { const c = Q[i], p = at(c), d = Math.hypot(p[0] - x, p[1] - z) - (c.work ? 60 : 0); if (d < D) { D = d; best = i; } }
  if (best > 0) Q.unshift(Q.splice(best, 1)[0]); return D;
}
const HAY_LATE = 2600;   // ms after the map: the meadows' hay is sent for when the rest is under way
const SPIRE_MS = 1.2;   // ms a turn for placing the far forest, and for planting a tile's trees
// round a lift's line: [x0, x1, z0, z1], kept with its points
const LIFT_BOX = new WeakMap(), liftBox = (pts) => { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const p of pts) { a = Math.min(a, p.x); b = Math.max(b, p.x); c = Math.min(c, p.z); d = Math.max(d, p.z); } const B = [a, b, c, d]; LIFT_BOX.set(pts, B); return B; };
export const SINK = { NEAR: 0.35, PER_M: 0.1, MAX: 4 };
export const sinkAt = (d) => Math.min(SINK.MAX, SINK.NEAR + SINK.PER_M * d);
const SINK_GLSL = `
  { float gd = length(mvPosition.xyz), gs = min(${SINK.MAX.toFixed(1)}, ${SINK.NEAR.toFixed(2)} + ${SINK.PER_M.toFixed(2)} * gd); gl_Position.z -= projectionMatrix[3][2] * gs / (gd + gs); }`;
// sea: { level, horizon, zenith } where the far land takes in the sea: what is level at that height to the centimetre
// (or a little lower, and blue in the photo: shallows) is open water (src/water.js farSea), out to the horizon
// clip: the uniforms of a far tile whose points look up their heights (src/clipmap.js)
export function groundMaterial(hole, cover = false, sea = null, clip = null) {
  const m = new THREE.MeshLambertMaterial({ map: placeholder });
  if (cover) m.defines = { GROUND_COVER: '' };
  m.userData.hole = hole || null; m.userData.vital = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.detailMap = { value: detailTexture() }; sh.uniforms.swardMap = { value: swardTexture() }; sh.uniforms.ribsMap = { value: ribsTexture() };
    sh.uniforms.hole = hole || { value: new THREE.Vector4(1, 1, -1, -1) };
    sh.uniforms.ashK = ASH_U; sh.uniforms.lavaP = LAVA_U; sh.uniforms.wetP = WET_U; sh.uniforms.meadowK = MEADOW_U; sh.uniforms.earthK = EARTH_U; sh.uniforms.moorK = MOOR_U; sh.uniforms.brushK = BRUSH_U; sh.uniforms.uEver = EVER_U; sh.uniforms.slabK = SLAB_U; sh.uniforms.slabHue = SLAB_HUE; sh.uniforms.bedMap = bedrock.U; SLAB_FACE.value ||= rockTexture(); sh.uniforms.rockMap = SLAB_FACE; sh.uniforms.floorMap = { value: floorTexture() }; sh.uniforms.floorK = FLOOR_U; sh.uniforms.mossK = DAMP_U; sh.uniforms.turfy = TURF_U; if (sea) { sh.uniforms.uHorizon = sea.horizon; sh.uniforms.uZenith = sea.zenith; }
    if (clip) { Object.assign(sh.uniforms, clip); sh.vertexShader = clipShader(sh.vertexShader); }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorldP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;')
      .replace('#include <project_vertex>', '#include <project_vertex>' + SINK_GLSL);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorldP;\nuniform sampler2D detailMap;\nuniform sampler2D swardMap, ribsMap, rockMap, floorMap;\nuniform vec4 hole; uniform float uEver; ' + ASH_PARS + '\n' + (sea ? 'uniform vec3 uHorizon, uZenith;\n' + SEA_GLSL : '') + photoGlsl() + WET_PARS + PUDDLE_PARS + SLAB_PARS + SLICK_PARS + '\nfloat tPud = 0.0;\n' + COVER_PARS + CLIFF_PARS)
      // only the land with a hole in it may contain a discard: without one the GPU tests depth before shading, so
      // riding ground behind a tree costs nothing
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>' + (hole ? '\nif (vWorldP.x > hole.x && vWorldP.x < hole.z && vWorldP.z > hole.y && vWorldP.z < hole.w) discard;' : ''))
      .replace('#include <map_fragment>', `#include <map_fragment>
        ${sea ? `vec3 seaP = diffuseColor.rgb; float seaY = vWorldP.y - ${sea.level.toFixed(1)}; bool atSea = abs(seaY) < 0.02 || (seaY < 0.6 && seaY > ${(SEA.MARSH - 0.6).toFixed(1)} && seaP.b > seaP.r * 1.05 && seaP.b > seaP.g * 0.8);` : ''}
        ${hole ? '' : UNBLUE_MAP}
        ${FOREST_GLSL}
        ${natureGlsl('diffuseColor.rgb', GREENEST.LAND)}
        // detail is projected along the slope (triplanar), so it never smears down a steep face the way a
        // top-down projection does; very steep ground turns to rock, where the satellite photo stretches most
        vec3 wn = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz);
        // (a side that adds next to nothing is left out: most ground needs one look-up of the three)
        vec3 bw = max(pow(abs(wn), vec3(4.0)) - 0.08, 0.0); bw /= (bw.x + bw.y + bw.z);
        #define TRI(s) ((bw.x > 0.0 ? texture2D(detailMap, vWorldP.zy * (s)).r * bw.x : 0.0) + (bw.y > 0.0 ? texture2D(detailMap, vWorldP.xz * (s)).r * bw.y : 0.0) + (bw.z > 0.0 ? texture2D(detailMap, vWorldP.xy * (s)).r * bw.z : 0.0))
        float camD = distance(vWorldP, cameraPosition);
        float dfade = 1.0 - smoothstep(30.0, 320.0, camD), dn = 0.5;
        #ifdef GROUND_COVER
        if (dfade > 0.0 || wn.y < 0.8) dn = TRI(0.23) * 0.55 + TRI(0.041) * 0.45;
        #else
        // Low, and the land far off: one look at the grain from above (the three-sided look only where it is steep), and none
        // where the growth on the hillsides has taken over from it (HILL_MAP)
        if (wn.y < 0.72 && camD < 700.0) dn = TRI(0.23); else { dfade = 1.0 - smoothstep(30.0, 110.0, camD); if (dfade > 0.0) dn = texture2D(detailMap, vWorldP.xz * 0.23).r; }
        #endif
        diffuseColor.rgb *= mix(1.0, 0.7 + dn * 0.6, dfade) ;
        ${ASH_ON}
        ${LITTER_K}
        ${ASH_OFF}
        ${GRAIN_MAP}
        ${BRUSH_FAR}
        ${COVER_MAP}
        ${HILL_MAP}
        ${RIBS_MAP}
        ${LITTER_MAP}${ASH_MAP}${SLAB_MAP}
        ${CLIFF_MAP}${LEDGE_MAP}
        // everything above works on the photo's own colours; turn them into the albedo that renders as the photo
        diffuseColor.rgb = photoTrue(diffuseColor.rgb);
        ${LAVA_LIGHT}
        float snowOn = 0.0;   // how much of the ground here is snow
        // rain: wet soil and rock are darker (the albedo), and flat ground takes a water film's sheen (below)
        diffuseColor.rgb *= 1.0 - ${(1 - RAIN.DARK).toFixed(2)} * wetP.x;
        ${SNOW_GROUND}
        float wetFlat = smoothstep(0.7, 0.95, wn.y) * (1.0 - smoothstep(200.0, 900.0, camD));`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n' + COVER_BUMP + SLAB_BUMP + SNOW_DRIFTS)
      .replace(MATTER_AT, `${isMatter('soil')} ${EARTH}${WETTED}\n${MATTER_AT}`)
      .replace('#include <lights_fragment_begin>', () => groundLights(THREE.ShaderChunk.lights_fragment_begin))
      .replace('#include <opaque_fragment>', WET_SKY + SLAB_POOL + WET_SHEEN + (sea ? '\nif (atSea) { vec3 toC = normalize(cameraPosition - vWorldP), away = normalize(vec3(-toC.x, 0.0, -toC.z)); outgoingLight = farSea(toC.y, ' + skyLevel('away', SEA_LOOK.RIM) + ', ' + skyLevel('away', SEA_LOOK.UPPER) + '); }\n' : '') + '#include <opaque_fragment>')
      .replace(AFTER_PARS, AFTER_PARS + (sea ? SKY_THERE_GLSL : ''));
  };
  m.customProgramCacheKey = () => 'dirtline-ground43' + (cover ? '-cover' : '') + (hole ? '-hole' : '') + (sea ? '-sea' + sea.level : '') + (clip ? '-clip' : '');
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

// ---------- trees (their shapes and needle and leaf texture: src/foliage.js) ----------
// tree detail by distance from the rider to the tree's chunk (metres)

// Draw order of the opaque scene (renderOrder): the forest round the rider, then the tiles' trees nearest first,
// everything else, and the ground last. What a crown covers is then never shaded behind it: leaves, and even more
// the ground's many layers, cost a pixel only where they are seen.
export const DRAW = { forest: -0.9, trees: (d) => -0.8 + 0.7 * Math.min(1, d / 2000), spires: 0.1, ground: 0.5, back: 0.6 };
export const TREE_LOD = { chunks: 2, near: 400, far: 1000 };
// Upload priorities (lower first) for riding tiles by ring (0 = the rider's tile). A tile's first mesh (no ground
// there yet) comes first, then its imagery, then a refined re-mesh, ring by ring: so the photo on the ground round
// the rider never waits behind meshes for far tiles or the stream of re-meshes that arriving neighbours cause.
// (Imagery used to rank after every mesh of every ring: on a slow machine the rider's ground stayed bare for
// 15-35 s.) The backdrop (30+) and far view (45+) come after all of these.
const WOODS_AT = 500;   // m from the start: the trees that are there from the first
export const UPLOAD = { mesh: (ring, first) => ring * 3 + (first ? 0 : 2), image: (ring) => ring * 3 + 1 };
// k: the quality's reach (QUALITY.treeLod): on phones' smaller, coarser pictures each step comes nearer
// leafy trees mix in lower down (valleys), conifers own the high slopes: the leafy share at a height, and the i-th tree's draw
export { leafyShare };   // (src/woods.js: by place and height)
const species = (i) => ((i * 2654435761) >>> 0) / 4294967296, dries = (i) => species(i * 7 + 3);
export const treeGeo = (G, kind, d0, k = 1, d = d0 / k) => (kind ? (d < TREE_LOD.near ? G.broad : d < TREE_LOD.far ? G.broadLo : G.broadFar) : (d < TREE_LOD.near ? G.conifer : d < TREE_LOD.far ? G.coniferLo : G.coniferFar));
let treeGeos = null, pineGeos = null;
// The drawn trees, by detail. hero: round the rider in the forest ring (src/forest.js), arching boughs; conifer /
// broad: the tiles' trees up to TREE_LOD.near; Lo: to TREE_LOD.far; Far: a solid spire or lump a few pixels tall.
// each corner is worked out once, however many triangles meet at it (the leaves' light and shade are worked out per corner)
const desertGeos = [null, null], broadGeos = {}, once = (G) => { for (const g of Object.values(G)) shared(g); return G; };
export function treeGeometries(pines = CONIFER.pine, desert = CONIFER.desert, broad = CONIFER.broad) {
  if (desert) return (desertGeos[+pines] ||= once({ ...treeGeometries(pines, false, 'maple'), broadHero: juniperTree(8), broad: juniperTree(9, { lobes: 3, size: 1.3, stems: 3, sides: 3 }), broadLo: juniperTree(8, { lobes: 1, size: 1.6, stems: 0 }) }));
  // the same slots with other trees in them: no more kinds, so no more draw calls
  return (broadGeos[broad + pines] ||= { ...(pines ? pineGeometries() : spruceGeometries()), ...leafyGeometries(broad) });
}
// (a thin white stem is what tells an aspen from far off: it keeps its trunk longer. Its small crown needs fewer sprays)
const leafyGeometries = (kind) => (broadGeos[kind] ||= once({
  broadHero: leafyTree(11, { trunkSides: 10, kind }), broad: leafyTree(kind === 'aspen' ? 6 : 9, { lobes: 3, size: kind === 'aspen' ? 1.45 : 1.25, trunkSides: 3, limbs: false, kind }),
  broadLo: leafyTree(kind === 'aspen' ? 6 : 8, { lobes: 1, size: kind === 'aspen' ? 1.8 : 1.6, trunkSides: kind === 'aspen' || kind === 'gum' ? 3 : 0, limbs: false, kind }), broadFar: leafyTree(0, { lobes: 1, trunkSides: 0, limbs: false, kind }),
}));
const pineGeometries = () => (pineGeos ||= once({ coniferHero: pine(17, 3, 11, 1, 10, 2), conifer: pine(3, 2, 0, 1.1, 3, 2), coniferLo: pine(0, 0, 0, 1, 3, 2), coniferFar: farPine() }));
const spruceGeometries = () => (treeGeos ||= once({ coniferHero: spruce(11, 8, 7, 11, 8, 3, 0.54), conifer: spruce(0, 6, 0, 4, 0, 2), coniferLo: spruce(0, 5, 0, 0, 0, 2), coniferFar: farConifer() }));
function farConifer() {
  const L = new Leaves(), g = new THREE.Color('#2c4226');
  L.tube(4, 0, SPRUCE.BASE, 0, SPRUCE.R * 0.85, 0, SPRUCE.TOP, 0, 0, [g.r * 0.7, g.g * 0.7, g.b * 0.7], [g.r, g.g, g.b]);
  return L.geometry();
}

// a round lump: widest part way up, drawn in down to where the bare trunk ends (six triangles)
function farPine() {
  const L = new Leaves(), g = new THREE.Color('#33432a'), lo = [g.r * 0.7, g.g * 0.7, g.b * 0.7], hi = [g.r, g.g, g.b], m = PINE.BASE + (PINE.TOP - PINE.BASE) * 0.45, r = PINE.R * 0.85;
  L.tube(3, 0, m, 0, r, 0, PINE.TOP, 0, 0, lo, hi); L.tube(3, 0, m, 0, r, 0, PINE.BASE - 0.6, 0, 0, lo, lo);
  return L.geometry();
}

// wind: the top of every tree sways a little, each on its own phase (cheap: a few lines in the vertex shader)
export const wind = { value: 0 };
// edge: { value: [radius, fade] } makes trees past radius - fade grow out of the ground toward the rider
// (the forest ring near the rider, src/forest.js), so its edge never pops.
// Sunlight through leaves: looking toward the sun, crowns glow at their thin edges (yellow-green, as light passed
// through needles and leaves is). Taken from the sun as it reaches the crown, so shadowed trees don't glow.
// glow = sun x leaf colour x TINT x K x back^POW x (EDGE + (1 - EDGE) x (1 - |n.v|)^2), back = cos(view, sun) behind the
// crown: mostly at the crown's rim, so a backlit tree stays a dark mass with a bright edge
// needle: a spruce against a low sun is near black with a fine bright rim: NEEDLE of the glow, and that only where the crown turns away
// from the eye, (1 - |n.v|)^4. (With the leaves' glow it stood there golden all over, like a larch in October.)
export const TREE_GLOW = { POW: 5, K: 0.5, EDGE: 0.15, TINT: [1.1, 1.25, 0.55], NEEDLE: 0.6 };
export const treeGlow = (back, ndv, needle = false) => { const g = (1 - Math.abs(ndv)) ** 2; return TREE_GLOW.K * Math.pow(Math.min(1, Math.max(0, back)), TREE_GLOW.POW) * (needle ? TREE_GLOW.NEEDLE * g * g : TREE_GLOW.EDGE + (1 - TREE_GLOW.EDGE) * g); };
// Light down through the crown: a leaf lets about as much light through as it throws back, yellower, so from below a
// crown is a lit green roof, not a black lump. What falls on the far side of the leaves (away from the crown's normal)
// comes through: SUN of the sun's light (every shadow on it kept; it has come through many leaves by then: with all of it a tree against a low sun
// was lemon yellow from side to side), SKY of the sky's.
export const LEAF_THRU = { SUN: 0.4, SKY: 1, TINT: [1.2, 1.3, 0.55], NEEDLE: 0.25 };   // NEEDLE: a needle is thick, it lets little through
// the light loop with one line added after the sun's (directional) light is applied: what reaches the crown,
// through cloud, terrain and shadow-map shade, is summed into tTrans for the glow
export function glowLights(chunk) {
  const i = chunk.indexOf('directionalLights[ i ]'), j = chunk.indexOf('RE_Direct(', i), k = chunk.indexOf(';', j) + 1;
  if (i < 0 || j < 0) return chunk;
  return chunk.slice(0, k) + `\n\t\ttTrans += directLight.color * tPow5(clamp(dot(-geometryViewDir, directLight.direction), 0.0, 1.0));\n\t\ttThru += directLight.color * max(-dot(geometryNormal, directLight.direction), 0.0);` + chunk.slice(k);
}
// smooth: the frame has MSAA (src/foliage.js foliageParams)
// taken: { value: (x, z, reach) }: trees nearer than that to (x, z) are drawn by the forest ring (Forest.takeIn), not by this material
export const CROWN_ROUND = 1.2;   // how far the middle of a painted crown leans toward you, of its lean to the sky: as much as the boughs drawn one by one do (Leaves.skirt)
export function treeMaterial(edge = null, smooth = false, taken = null) {
  const m = new THREE.MeshLambertMaterial(foliageParams(smooth));
  m.onBeforeCompile = (sh) => {
    wearFoliage(sh);
    sh.uniforms.uWind = wind;
    if (edge) { sh.uniforms.uEdge = edge; sh.uniforms.uCenter = edge.center; } if (taken) sh.uniforms.uTaken = taken;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;' + STANDS_GLSL + SEE_GLSL + FOLD_GLSL + HABIT_GLSL + (edge ? '\nuniform vec2 uEdge;\nuniform vec2 uCenter;' : '') + (taken ? '\nuniform vec3 uTaken;' : ''))
      .replace('void main() {', 'void main() {' + STANDS_READ)
      .replace('#include <project_vertex>', '#include <project_vertex>' + FRONT_GLSL)
      .replace('vFol = aFol;', 'vFol = aFol; if (heartBark > 0.0) vFol.z = -heartBark;').replace('vSnow = 0.0;', 'vSnow = 0.0;' + FOOT_GLSL).replace('#include <project_vertex>', LAID_GLSL + '#include <project_vertex>')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float heartBark = 0.0;
        #ifdef USE_INSTANCING
          #ifdef USE_INSTANCING_COLOR
            if (aFol.z < -0.5 && instanceColor.r > ${HUE.KNOWN.toFixed(2)} * instanceColor.b) vColor.rgb *= vec3(${HUE.RUST.map((v) => (HUE.BARK / v).toFixed(3)).join(', ')});   // (a dying tree's needles are red, not its bark)
          #endif
          float ph = instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.17;
          ${BURIED_GLSL}
          if (stands.x < 0.5) transformed = habit(transformed, instanceMatrix[3].xz, step(${FOL.NEEDLE[3].toFixed(2)}, aFol.y) * step(0.5, aFol.z));   // (src/stature.js: no two alike)
          if (stands.y > 0.0 && aFol.z < -0.5) { if (transformed.y < -0.05) transformed.xz /= ${FLARE.toFixed(2)}; transformed.y = max(transformed.y, stands.y); }   // (a trunk ends where the ground is, and its own wide foot is not wanted)
          float bend = max(0.0, transformed.y - 1.2) * 0.012;
          transformed.x += sin(uWind * 1.3 + ph) * bend * (1.0 + 0.4 * sin(uWind * 3.1 + ph * 2.0));
          transformed.z += cos(uWind * 1.1 + ph * 1.3) * bend * 0.7;
          ${edge ? 'transformed *= clamp((uEdge.x - distance(instanceMatrix[3].xz, uCenter)) / uEdge.y, 0.0, 1.0);' : ''}${taken ? 'if (distance(instanceMatrix[3].xz, uTaken.xy) < uTaken.z * min(1.0, 0.3 + length(instanceMatrix[0].xyz))) transformed *= 0.0;' : ''}
          // leaves between the camera and the rider fold back to the trunk; the dark heart of a spruce does too, but stays as
          // thick as the trunk, which ends inside it
          vec2 footV = instanceMatrix[3].xz - cameraPosition.xz;
          // (a painted crown stands for a round one: what you see of it is the side toward you, not a sheet that faces the sky. Its middle
          // was lit from above whatever side the sun was on, a pale top on a dark tree when it stood against the light)
          if (aFol.z > 0.5 && aFol.x > ${FOL.BURST[0].toFixed(3)}) vNormal = normalize(vNormal + mat3(viewMatrix) * vec3(-footV.x, 0.0, -footV.y) * (${CROWN_ROUND.toFixed(2)} * max(0.0, 1.0 - length(normal.xz)) / max(length(footV), 0.01)));
          if (aFol.z > -0.5 && dot(footV, footV) < foldReach2()) {
            float back = folded((instanceMatrix * vec4(transformed, 1.0)).xyz - cameraPosition, aFol.z < 0.5 || aFol.y < ${FOL.NEEDLE[3].toFixed(2)});
            if (aFol.z < 0.5 && aFol.y > 0.0) { back = smoothstep(0.0, ${FOLD.BARE.toFixed(2)}, back); heartBark = back; vColor.rgb *= mix(vec3(1.0), vec3(${FOLD.BARK.map((v) => v.toFixed(3)).join(', ')}), back); }
            transformed.xz *= 1.0 - back * (aFol.z < 0.5 ? ${FOLD.HEART.toFixed(2)} : 1.0);
          }
        #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n        vec3 tTrans = vec3(0.0), tThru = vec3(0.0);\n        float tPow5(float v) { float w = v * v; return w * w * v; }   // (TREE_GLOW.POW)')
      .replace('#include <lights_fragment_begin>', () => glowLights(THREE.ShaderChunk.lights_fragment_begin))
      .replace('#include <opaque_fragment>', `bool needly = vFol.y < ${FOL.NEEDLE[3].toFixed(2)} || vFol.x > ${FOL.BURST[0].toFixed(2)}; float rimG = 1.0 - abs(dot(normal, geometryViewDir)); rimG *= rimG;
        outgoingLight += tTrans * diffuseColor.rgb * vec3(${TREE_GLOW.TINT.map((v) => v.toFixed(2)).join(', ')}) * ${TREE_GLOW.K.toFixed(2)} * leafy
          * (needly ? ${TREE_GLOW.NEEDLE.toFixed(2)} * rimG * rimG : ${TREE_GLOW.EDGE.toFixed(2)} + ${(1 - TREE_GLOW.EDGE).toFixed(2)} * rimG);
        #if NUM_HEMI_LIGHTS > 0
          tThru = tThru * ${LEAF_THRU.SUN.toFixed(2)} + hemisphereLights[0].skyColor * treeSS.y * ${LEAF_THRU.SKY.toFixed(2)} * (0.5 - 0.5 * dot(normal, hemisphereLights[0].direction));
          outgoingLight += tThru * diffuseColor.rgb * vec3(${LEAF_THRU.TINT.map((v) => v.toFixed(2)).join(', ')}) * RECIPROCAL_PI * leafy * (needly ? ${LEAF_THRU.NEEDLE.toFixed(2)} : 1.0);
        #endif
        #include <opaque_fragment>`);
    leafLight(sh); hazeOnce(sh, true);
  };
  m.customProgramCacheKey = () => `dirtline-tree33${edge ? '-edge' : ''}${taken ? '-taken' : ''}`;
  return m;
}

// Built dirt (jumps, rollers, berms): a packed riding line over the middle, tyre-worn along its length; loose, blotchy soil
// with stones in it either side; and grass from around it grown up the shovelled sides, ragged, thick at the foot and
// thinning towards the top. Its grain is read off the world position, so it never stretches. fh: metres of built dirt at
// the vertex; ride: [across, metres along (src/lod.js featureGrid), how deep in the woods (src/treadface.js)]; color: the turf round about (turfAt; black: not known).
export const JUMP = {
  COLOR: [0.126, 0.0755, 0.042], FOOT: [0.02, 0.15], RIB: [0.15, 0.32], SLIDE: [0.61, 0.47],
  LINE: [0.35, 0.85],      // across: packed up to the first, loose from the second
  PACK: 0.55,              // how much of the grain is ridden away on the line
  RAKED: [0.8, 1.3],       // across: stones raked out up to the first (REST of them left), as many as in the trail from the second
  REST: 0.12,
  PAT: [0.46, 0.3, 0.2],   // the face is patted down with a shovel: a pat's length along and across (of the half width), and how much their tones differ
  TOE: 0.3,                // a berm's own share of FOOT
  CRUMBS: [0.85, 0.35],    // how much of the earth's own grain is left in it, and how much less on the line
  GRIT: [2.9, 0.75, 0.1],  // the packed face up close: the earth's grain again at a third the size, how strong, and how much of its small gravel shows
  TYRES: [0.021, 0.3],    // the lines riders have worn over it: a tyre's half width (of the jump's half width), and how much darker they are
  WORN: [[-0.1, 0.09, 0.55, 0], [0.16, 0.13, 0.38, 1.7], [-0.02, 0.2, 0.21, 4]],   // each line's way over it: across = first + second * sin(metres along * third + fourth)
  TURF: [0.92, 1.2],       // across: from where grass grows on the sides .. thick
  BARE: 0.16,              // and how much thinner it gets with each metre of height
  NARROW: [0.12, 0.6, 0.3, 2.6], // its dirt starts as wide as the trail and widens to the lip: m wider than the trail on each side at the foot and at the lip, and from how far below the lip (m) .. to where
  LIP: [0.42, 0.3, 0.3, 0.2],  // the lip, worn to pale dust: m back from it, how much lighter; the edge of shade under it: m, how much darker
  BED: 0.08,               // m: how much lower a berm lies under the trail's dirt
  LUMP: 0.09,              // m: how lumpy the shovelled sides are
};
// how much of the trail's own dirt lies on this much built dirt (m)
export const ribAlpha = (fh) => 1 - Math.min(1, Math.max(0, (fh - JUMP.RIB[0]) / (JUMP.RIB[1] - JUMP.RIB[0])));
// how far over its true height a berm's dirt is drawn (m). Lower where the trail's own dirt lies on it: that goes straight from bend to bend, up to 5 cm
// too low in between, and the bank came up through it in a long bare wedge
export const bankLift = (h) => (h < 0.02 ? -0.02 : Math.max(-0.6 * h, 0.04 - JUMP.BED * ribAlpha(h)));
// how far across a jump its bare dirt goes, at its foot and at its lip (of its half width): a little more than the trail over it. Berms are all ridden
export const dirtWide = (f, tr) => (f.kind === 'berm' || !tr ? [1, 1] : JUMP.NARROW.slice(0, 2).map((m) => Math.min(1, (tr.width / 2 + m) / f.halfW)));
// how much of a jump's side is grown over (0..1) before the patches are cut out of it; the shader has the same line
export const turfShare = (across, h) => { const t = Math.min(1, Math.max(0, (across - JUMP.TURF[0]) / (JUMP.TURF[1] - JUMP.TURF[0]))); return t * t * (3 - 2 * t) * Math.max(0, 1 - h * JUMP.BARE); };
// a photo taken with the slope in shadow makes its grass black, and black tufts on a pale jump look like soot: no darker than grass is
export const TURF_LEAST = 0.075;
export const turfLift = (c) => { const l = 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2]; return l > 1e-5 && l < TURF_LEAST ? c.map((v) => v * TURF_LEAST / l) : c; };
// the share of the trail's stones left across a jump, off the packed line (the shader adds that, and wanders the edge)
export const stonesLeft = (across) => { const t = Math.min(1, Math.max(0, (across - JUMP.RAKED[0]) / (JUMP.RAKED[1] - JUMP.RAKED[0]))); return 1 - (1 - JUMP.REST) * (1 - t * t * (3 - 2 * t)); };
// the lumps, metres: none on what is ridden, nor where the side runs out into the ground
export const lumpAt = (x, z, across, h) => { const k = Math.min(1, Math.max(0, (Math.abs(across) - 1) * 4)) * Math.min(1, h * 4); return k && k * JUMP.LUMP * (Math.sin(x * 2.9 + z * 1.7) * Math.sin(z * 3.7 - x * 1.3) + 0.5 * Math.sin(x * 6.1 - z * 5.3)) / 1.5; };
// where across a jump the lines riders have worn run, so many metres along it
export const wornAt = (along) => JUMP.WORN.map(([o, w, k, p]) => o + w * Math.sin(along * k + p));
// where on the flat dirt texture a spot of a jump reads: it slides with height (SLIDE), always away from the way the
// face looks, so a steep face spreads the texture out; slid the other way its stones smear into streaks
export const jumpUV = (x, y, z, nx, nz) => { const [a, b] = JUMP.SLIDE, s = nx * a + nz * b > 0 ? -1 : 1; return [x + y * a * s, z + y * b * s]; };
// (only its top is drawn: where a side stands out over a slope that falls away, its unlit underside showed as black shards)
const JUMP_PALE = 'clamp((vColor.a - 1.0) * 0.6, 0.0, 0.6)';
export function jumpMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, shadowSide: THREE.DoubleSide }), f2 = (v) => v.toFixed(2);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.detailMap = { value: detailTexture() }; sh.uniforms.soilK = SOIL_U; sh.uniforms.turfy = TURF_U; sh.uniforms.swardMap = { value: swardTexture() };
    SLAB_FACE.value ||= rockTexture(); sh.uniforms.rockMap = SLAB_FACE; sh.uniforms.slabK = SLAB_U; sh.uniforms.slabHue = SLAB_HUE; sh.uniforms.bedMap = bedrock.U;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float fh;\nattribute vec3 ride;\nattribute vec3 lip;\nvarying vec3 vLips;\nvarying vec4 vDirt;\nvarying vec4 vRide;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLips = lip; vDirt = vec4(position, fh); vRide = vec4(ride.xy, dot(normal.xz, vec2(${JUMP.SLIDE.join(', ')})) * sign(normal.y + 1e-4), ride.z);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLips;\nvarying vec4 vDirt;\nvarying vec4 vRide;\nuniform sampler2D detailMap, swardMap, rockMap;\nuniform vec3 soilK;\nuniform float turfy;' + SLAB_PARS + SLICK_PARS + photoGlsl())
      .replace('#include <color_fragment>', `
        {
          float vLip = vLips.x; vec3 turf = vColor.rgb; diffuseColor.rgb = vec3(${JUMP.COLOR.join(', ')});
          diffuseColor.rgb *= soilK; diffuseColor.rgb *= vColor.a; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))) * vec3(1.12, 1.0, 0.82), ${JUMP_PALE});   // (src/soil.js patchTint: pale ground is greyer)
          // which way the texture slides with height (jumpUV); the change-over wanders a little, lost among the stones
          vec2 jp = vDirt.xz + vDirt.y * vec2(${JUMP.SLIDE.join(', ')}) * (vRide.z + sin(vDirt.x * 7.1 + vDirt.z * 3.3) * sin(vDirt.z * 9.7 - vDirt.x * 4.1) * 0.08 > 0.0 ? -1.0 : 1.0);
          // broad blotches, and the same painted earth as the trail (its grain at two sizes)
          float a = texture2D(detailMap, jp * 0.13).r;
          float keen = ${KEEN('vDirt.xz')};
          vec4 e1 = texture2D(swardMap, jp * ${(1 / SWARD.M).toFixed(4)}, keen), e2 = texture2D(swardMap, jp * ${(TRAIL_GRAIN.BIG / SWARD.M).toFixed(4)} + 0.37, keen);
          float woodsy = clamp(vRide.w, 0.0, 1.0);${WAY_JUMP}
          float rag = e2.g * 0.25 + e1.g * 0.35 + texture2D(detailMap, jp * 5.1 + 0.7).r * 0.4;
          if (vDirt.w < (vRide.w < -0.5 ? 0.35 : 1.0) * mix(${JUMP.FOOT[0].toFixed(3)}, ${JUMP.FOOT[1].toFixed(3)}, smoothstep(0.3, 0.7, rag)) * (vLip > ${BANKED.toFixed(1)} ? ${f2(JUMP.TOE)} : 1.0)) discard;   // (a berm's foot is so flat that its rim would be a metre of holes)
          // the riding line: packed smooth and a little darker, with the tyres' streaks along it
          float line = 1.0 - smoothstep(${f2(JUMP.LINE[0])}, ${f2(JUMP.LINE[1])}, abs(vRide.x) + (a - 0.5) * 0.5);
          float streak = texture2D(detailMap, vec2(vRide.x * 0.9, vRide.y * 0.05)).r;
          matWorn = line; float loose = 1.0 - ${f2(JUMP.PACK)} * line;
          // what is ridden was raked and patted down with the back of a shovel: no stones, smooth flat pats, the edge of each catching the light
          float raked = 1.0 - smoothstep(${f2(JUMP.RAKED[0])}, ${f2(JUMP.RAKED[1])}, abs(vRide.x) + (a - 0.5) * 0.4), stony = loose * (1.0 - ${f2(1 - JUMP.REST)} * raked);
          // (its crumbs and clods stay, lit as the sun stands: only the stones are gone)
          float bare1 = mix(e1.g, 0.5, e1.a * raked), bare2 = mix(e2.g, 0.5, e2.a * raked), crumbs = raked * (${f2(JUMP.CRUMBS[0])} - ${f2(JUMP.CRUMBS[1])} * line) * (bare1 + bare2 - 1.0);
          vec2 pt = vRide.yx / vec2(${f2(JUMP.PAT[0])}, ${f2(JUMP.PAT[1])}); pt.x += 0.37 * floor(pt.y + (e2.r - 0.5) * 0.3); pt += (vec2(a, e2.g) - 0.5) * 1.1; vec2 pi = floor(pt), pf = pt - pi;
          float tone = fract(sin(dot(pi, vec2(41.3, 289.1))) * 43758.5453) - 0.5, rim = smoothstep(0.8, 0.94, pf.x) - smoothstep(0.94, 1.0, pf.x) * 1.8 - smoothstep(0.12, 0.0, pf.x) * 0.8 - 0.6 * smoothstep(0.88, 1.0, pf.y);
          float pats = raked * (1.0 - 0.6 * line) * clamp(1.6 - 5.0 * fwidth(vRide.y), 0.0, 1.0);
          diffuseColor.rgb *= (0.8 + 0.42 * a + 0.6 * stony * (e1.g + e2.g - 1.0) + 0.16 * raked * (rag - 0.5) + crumbs + pats * ${f2(JUMP.PAT[2])} * (tone + 0.55 * rim)) * mix(vec3(1.0), vec3(1.25, 1.3, 1.38), max(e1.a, e2.a * 0.7) * 0.6 * stony);
          diffuseColor.rgb *= 1.0 + line * (0.5 * (streak - 0.5) - 0.1);
          // up close: grit and small stones trodden into it, and the worn lines of the tyres before you, their knobs printed at the edges
          float close = clamp(1.5 - 14.0 * fwidth(vRide.y), 0.0, 1.0);
          if (close > 0.0) {
            vec4 e3 = texture2D(swardMap, jp * ${(JUMP.GRIT[0] / SWARD.M).toFixed(4)} + 0.61, keen);
            diffuseColor.rgb *= 1.0 + close * raked * ${f2(JUMP.GRIT[1])} * (e3.g - 0.5); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.3, 1.36, 1.42), close * raked * ${f2(JUMP.GRIT[2])} * e3.a * smoothstep(0.35, 0.75, e2.r + a - 0.45));
            ${JUMP.WORN.map(([o, w, k, p], i) => `float w${i + 1} = vRide.x - (${f2(o)}) - ${f2(w)} * sin(vRide.y * ${f2(k)} + ${f2(p)});`).join(' ')}
            float way = min(abs(w1), min(abs(w2), abs(w3))) / ${JUMP.TYRES[0].toFixed(3)}, knob = step(0.5, fract(vRide.y * 13.0 + step(0.0, w1) * 0.5));
            diffuseColor.rgb *= 1.0 - close * smoothstep(0.04, 0.3, vDirt.w) * ${f2(JUMP.TYRES[1])} * (smoothstep(1.15, 0.85, way) * mix(0.45, 1.1, knob) - 0.35 * (smoothstep(1.0, 1.3, way) - smoothstep(1.3, 1.9, way))) * (0.55 + 0.9 * e2.g);
          }
          float lipK = raked * (0.6 + 0.8 * rag); diffuseColor.rgb *= 1.0 + lipK * (${f2(JUMP.LIP[1])} * smoothstep(-${f2(JUMP.LIP[0])}, -0.05, vLip) * smoothstep(0.06, -0.02, vLip) - ${f2(JUMP.LIP[3])} * smoothstep(0.0, 0.07, vLip) * smoothstep(${f2(JUMP.LIP[2])}, 0.07, vLip));
          ${WAY_DUST(WAY_OPEN('woodsy'), 'line * (0.6 + 0.8 * a)')}
          // damp, darker soil low down, dried paler on top
          diffuseColor.rgb *= mix(0.84, 1.06, smoothstep(0.1, 1.1, vDirt.w));
          // grass grown up the sides (turfShare), in the colour of the ground around, and in patches
          float side = abs(vRide.x) / mix(vLips.z, vLips.y, smoothstep(${f2(JUMP.NARROW[2])}, ${f2(JUMP.NARROW[3])}, vLip));
          float grown = smoothstep(${f2(JUMP.TURF[0])}, ${f2(JUMP.TURF[1])}, side) * max(0.0, 1.0 - vDirt.w * ${f2(JUMP.BARE)}) * step(0.0005, turf.g) * (0.3 + 0.7 * turfy);   // (hardly any in dry country)
          grown = smoothstep(0.42, 0.62, grown * 0.72 + (a - 0.5) * 0.5 + (e2.r - 0.5) * 0.9 + (e1.r - 0.5) * 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, turf * (0.45 + 1.1 * e1.r), grown); ${SLAB_JUMP}${LEDGE_JUMP} bool banked = vLip > ${BANKED.toFixed(1)};${SNOW_JUMP}${LEDGE_SNOW}
        }`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (vRide.w < -0.5) normal = normalize(normal - (viewMatrix * vec4(slabLean.x, 0.0, slabLean.y, 0.0)).xyz);');
  };
  m.customProgramCacheKey = () => 'dirtline-jump26';
  return m;
}

// the trail's grain up close: K: how strong, PACKED: how much of its fine grain is ridden away on the line, SUNK: and of its big lumps, BIG: the second look's
// size, STONE: gravel against the dirt's own brightness (greyer, a little paler)
export const TRAIL_GRAIN = { K: 1.0, PACKED: 0.15, SUNK: 0.8, BIG: 0.43, STONE: [1.2, 1.14, 1.06] };
// where trail and turf meet, up close: BLADE: how far single blades reach in over the dirt (a share of the half width),
// CRISP: over how much of it one gives way to the other near you (WIDE: farther off, where it is a blur anyway), LIP: the
// shade under the turf's edge, LITTER: how much dead grass and needles gathers there, and its colour against the dirt's own brightness
export const TRAIL_EDGE = { BLADE: 0.6, CRISP: 0.1, WIDE: 0.36, LIP: 0.24, LITTER: 0.75, STRAW: [2.0, 1.7, 1.12], DRY: 0.8 };
export const TURF_U = { value: 1 };   // how much turf there is to it: 1 in green country, 0 in a desert (loose dust, no lip)
// trail surface: a worn riding line, pebbles, braking bumps and a ragged edge, all in the shader.
// Each ribbon vertex carries trl = (metres from the centre line, metres along the trail, half width).
export function trailMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, FLUID_U); sh.uniforms.wetP = WET_U; sh.uniforms.soilK = SOIL_U; sh.uniforms.turfy = TURF_U; sh.uniforms.slabK = SLAB_U; sh.uniforms.slabHue = SLAB_HUE; sh.uniforms.bedMap = bedrock.U; sh.uniforms.swardMap = { value: swardTexture() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 trl;\nattribute vec2 way;\nattribute float bmp;\nvarying vec3 vTrl;\nvarying vec2 vTg;\nvarying vec3 vWay;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrl = trl; vWay = vec3(way, bmp); vTg = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vTrl; varying vec2 vTg; varying vec3 vWay; uniform vec3 soilK; uniform float turfy; uniform sampler2D swardMap;${BUMPS_PARS}
        float tPud = 0.0, wetFlat = 1.0; vec2 tQ = vec2(0.0);
        ${WET_PARS}${PUDDLE_PARS}${SLAB_PARS}${FLUID_PARS}
        float th(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float tn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(th(i), th(i + vec2(1, 0)), f.x), mix(th(i + vec2(0, 1)), th(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= soilK;
        {
          float lat = vTrl.x, al = vTrl.y, hw = max(vTrl.z, 0.3);
          vec2 q = vec2(lat, al);
          float fw = fwidth(al) + fwidth(lat);
          float near = 1.0 - smoothstep(0.08, 0.5, fw);
          // the painted earth (src/sward-paint.js: crumbs, clods and gravel), seen twice at two sizes, so it doesn't
          // repeat down the trail, and laid as the land lies, not along the trail: the sun is painted in it; it roughens the edge too
          float keen = ${KEEN('vTg')};
          vec4 e1 = texture2D(swardMap, vTg * ${(1 / SWARD.M).toFixed(4)}, keen), e2 = texture2D(swardMap, vTg * ${(TRAIL_GRAIN.BIG / SWARD.M).toFixed(4)} + 0.37, keen);
          // ragged edge: noise eats into the fade so the trail never ends in a ruler line
          float calm = smoothstep(0.7, 2.5, fw);   // where a pixel spans several of its lumps it is their average, or a far trail falls to pieces
          float ragged = mix(tn(q * vec2(1.7, 0.9)), 0.5, calm), blotch = mix(tn(q * 0.8), 0.5, calm), wander = tn(vec2(al * 0.11, 3.7));
          float edge = abs(lat) / hw + (ragged - 0.5) * mix(0.45, 0.24, near), turfE = edge + ((e1.r - 0.45) * ${TRAIL_EDGE.BLADE.toFixed(2)} * (0.4 + 0.6 * turfy) * min(1.0, 0.8 / hw) + (e1.g - 0.5) * 0.12) * near;
          float half1 = mix(${(TRAIL_EDGE.WIDE / 2).toFixed(3)}, ${(TRAIL_EDGE.CRISP / 2).toFixed(3)} * (3.0 - 2.0 * turfy), near), turfK = smoothstep(1.0 - half1, 1.0 + half1, turfE);
          // solid across the tread; the shoulder (built-up fill / cut bank) fades out toward natural ground
          float sh = max(abs(lat) - hw, 0.0) / ${TREAD.SH.toFixed(2)};
          diffuseColor.a *= 1.0 - turfK * (0.55 + 0.25 * near + (0.45 - 0.25 * near) * smoothstep(0.1, 0.85, sh + (e2.g - 0.5) * 0.4));
          diffuseColor.rgb *= 1.0 - 0.12 * smoothstep(0.0, 0.6, sh);
          // the riding line: darker, packed dirt that wanders a little
          float wob = (wander - 0.5) * hw * 0.5;
          float wide = step(1.2, hw);
          float d1 = abs(lat - wob - wide * hw * 0.45), d2 = abs(lat - wob + wide * hw * 0.45);
          float line = 1.0 - smoothstep(0.08, 0.28 + 0.1 * wide, min(d1, mix(9.0, d2, wide)));
          matWorn = line; float shade = (1.0 - line * (0.16 + 0.1 * (1.0 - turfy))) * mix(${TRAIL_EDGE.DRY.toFixed(2)}, 1.0, turfy);   // no turf to frame it in a desert: packed darker than the dust round it, so you can see where it goes
          // the turf's lip shades the dirt under it
          float rim = smoothstep(0.55, 0.95, edge); shade *= 1.0 - ${TRAIL_EDGE.LIP.toFixed(2)} * turfy * near * smoothstep(0.72, 1.0, turfE);
          // braking bumps before a corner (src/brakebumps.js), loose lighter dirt off the line${BUMPS_LAY}
          shade *= 1.0 + (1.0 - line) * 0.12;
          // blotchy soil and its grain: ridden smooth on the line, loose beside it
          shade *= 0.88 + 0.24 * blotch;
          // what it is made of here: loam and needles, sand, or stones (src/treadface.js)${WAY_LAY}
          float loose = 1.0 - ${TRAIL_GRAIN.PACKED.toFixed(2)} * line, deepIn = 1.0 - ${TRAIL_GRAIN.SUNK.toFixed(2)} * line, gv = max(e1.a * loose, e2.a * 0.7 * deepIn);
          shade *= 1.0 + ${TRAIL_GRAIN.K.toFixed(2)} * crumb * (loose * (e1.g - 0.5) + deepIn * (e2.g - 0.5));
          float dl = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dl) * vec3(${TRAIL_GRAIN.STONE.map((v) => v.toFixed(2)).join(', ')}), gv * 0.6);${WAY_TOP}
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dl) * vec3(${TRAIL_EDGE.STRAW.map((v) => v.toFixed(2)).join(', ')}), smoothstep(0.52, 0.72, e2.r) * rim * near * (0.35 + 0.65 * turfy) * ${TRAIL_EDGE.LITTER.toFixed(2)}) * shade;
          ${WAY_DUST(WAY_OPEN('vWay.x') + ' * turfy', 'line * (0.6 + 0.8 * blotch)')}
          // rain: darker wet dirt; the riding line's ruts hold puddles (patchy, along the line)
          diffuseColor.rgb *= 1.0 - ${(1 - RAIN.DARK).toFixed(2)} * wetP.x;
          if (wetP.x > 0.0) {
          float deep = puddleDeep(al), rutD = min(d1, mix(9.0, d2, wide)) / (hw * mix(0.8, 0.45, wide));
          float lvl = puddleLevel(deep, rutD, (e1.r - 0.45) * 0.2 + (e2.g - 0.5) * 0.24 * near + puddleBend(q), (vec4(normalize(vNormal), 0.0) * viewMatrix).y), shoreW = ${RAIN.PUDDLE.HALF.toFixed(3)} * (1.0 + calm);
          tPud = wetP.x * smoothstep(${RAIN.PUDDLE.SHORE.toFixed(3)} - shoreW, ${RAIN.PUDDLE.SHORE.toFixed(3)} + shoreW, lvl) * (1.0 - smoothstep(0.75, 1.0, edge));
          diffuseColor.rgb *= 1.0 - wetP.x * ${RAIN.PUDDLE.SOAK.toFixed(2)} * smoothstep(${(RAIN.PUDDLE.SHORE - RAIN.PUDDLE.RIM).toFixed(3)}, ${RAIN.PUDDLE.SHORE.toFixed(3)}, lvl);   // soaked round it
          }
          ${SLAB_TRAIL.replace('vSeen', 'vViewPosition')}
          ${SNOW_TRAIL}
          tQ = q;
        }`)
      .replace(MATTER_AT, `${isMatter('soil')} ${EARTH}${WETTED}\n${MATTER_AT}`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>${BUMPS_LEAN}
        vec3 stirred = vec3(0.0);
        // standing water is flat: its normal is the world's up (in view space), rippled by raindrops
        if (tPud > 0.01) {
          stirred = fluidAt(${FLUID_HERE}); vec2 rg = wetRings(tQ) * 0.22 + stirred.xy;
          vec3 up = normalize((viewMatrix * vec4(-rg.x, 1.0, -rg.y, 0.0)).xyz);
          normal = normalize(mix(normal, up, smoothstep(0.0, 0.5, tPud)));
        }`)
      .replace('#include <opaque_fragment>', `${WET_SKY}
        wetFlat = smoothstep(0.75, 0.95, (vec4(normal, 0.0) * viewMatrix).y);
        // a puddle: dark muddy water under a mirror of the sky (fresnel, much stronger than the wet film)
        if (tPud > 0.01) {
          vec3 toEye = normalize(vViewPosition); float pk = smoothstep(0.0, 0.5, tPud);
          // muddy water under a mirror: the trees round it (as many as there are here, vWay.x), and the sky over them
          vec3 mr = (vec4(reflect(-toEye, normal), 0.0) * viewMatrix).xyz;
          outgoingLight = mix(outgoingLight, mix(outgoingLight * 0.6, mirrored(normalize(vec3(mr.x, max(mr.y, 0.0), mr.z)), vWay.x, wetSky), wetFres(dot(normal, toEye))), pk);
          outgoingLight = mix(outgoingLight, wetSky * vec3(0.52, 0.45, 0.36), 0.6 * pk * stirred.z);   // (stirred up by wheels: src/stir.js)
          wetFlat *= 1.0 - pk;
        }
        ${WET_SHEEN}
        #include <opaque_fragment>`);
    slender(sh, SLENDER.TRAIL);
  };
  m.customProgramCacheKey = () => 'dirtline-trail26';
  return m;
}

// ---------- the world ----------
export class World {
  constructor(scene, frame, loader, { quality = QUALITY.medium, imagery = 'esri', season = 'summer', maxAniso = 8, baked = null } = {}) {
    paintBy(loader); foliageTexture();     // (first of all: the tile worker has nothing else to do yet)
    this.scene = scene; this.frame = frame; this.loader = loader; this.q = quality; this.fun = frame ? funAt(frame.lat0, frame.lon0) : null;   // a made-up place (src/funmaps.js): nothing about it is downloaded
    ASH_U.value = (this.fun && this.fun.ash) || 0; LAVA_U.value[3] = 0; this.lava = (this.fun && this.fun.lava) || null; if (this.lava) import('./lava.js').then((M) => { if (!this.disposed) this.lavaLake = new M.Lava(this.root, this.lava); }).catch(() => { /* a dark hole, then */ });
    this.imagery = this.fun ? FUN_IMAGERY : IMAGERY[imagery] || IMAGERY.esri;
    this.baked = this.imagery.baked ? baked || [] : null;   // baked spot photos (src/baked.js) instead of tile URLs
    this.maxAniso = maxAniso;
    setGrain(this.q.cover ? Math.min(4, this.maxAniso) : 1);
    this.waited = false;    // the loading screen is up: what isn't needed for the first metres comes after it
    this.frameMs = 16; this.dressBudget = 3;   // ms a frame for new trail dressing (startRide raises it while the loading screen is up)
    this.terrain = new Terrain(frame, Z); this.terrain.fits = (f) => this.dropFits(f); this.terrain.laid = (f) => this.dropLaid(f);
    this.tiles = new Map(); this.buildQueue = []; this.uploadQueue = [];
    this.root = new THREE.Group(); scene.add(this.root);
    this.trails = []; this.lifts = []; this.index = new TrailIndex([]); this.features = new FeatureIndex([]);
    this.treeGrid = new Map();
    this.hole = { value: new THREE.Vector4(1, 1, -1, -1) };
    this.backdrop = new Map(); this.bstore = new Terrain(frame, BZ); this.bcenter = null;
    // far view (src/farview.js): drawn in scene.js's first pass, so it lives outside root
    this.far = new Map(); this.fstore = new Terrain(frame, FARV.Z); this.fcenter = null;
    this.farRoot = new THREE.Group(); this.farRoot.visible = false; this.farRoot.userData.aim = (cam) => this.aimFar(cam); this.farView = null;
    this.farHole = { value: new THREE.Vector4(1, 1, -1, -1) };
    this.center = null; this.disposed = false; SOIL_U.value.fill(1); earthHue(0, EARTH_U.value); STONE_MAP.value = rockTexture(); unseen([]);
    this.woods = frame ? regionAt(frame.lat0, frame.lon0) : null;   // which woods grow here
    this.dryMost = frame ? dryMost(frame.lat0, frame.lon0) : 1; const dryPines = frame && pinesAt(frame.lat0, frame.lon0, 0); this.openWoods = !!dryPines && dryPines.broad < 0.2;   // (by the map alone: the photos are asked for before the ground is here)
    this.kin = frame ? kinAt(frame.lat0, frame.lon0) : 'maple'; MOOR_U.value.set(frame && !this.fun ? moorAt(frame.lat0, frame.lon0) : [1, 1, 1, 0]); EVER_U.value = frame && leavesStay(frame.lat0, frame.lon0) ? 1 : 0; KIN_U.uBirch.value = frame ? birchAt(frame.lat0, frame.lon0) : 0; CONIFER.broad = this.kin; this.fall = frame ? seasonFall(season, frame.lat0, frame.lon0) : null; setFall(this.fall); setLarches(frame && !this.fun ? larchesAt(frame.lat0, frame.lon0) : [0, 0, 0, 1]); this.flora = frame ? floraAt(frame.lat0, frame.lon0, !!this.fall) : null; setBlooms(frame && !this.fall && season !== 'winter' ? bloomsAt(frame.lat0, frame.lon0) : []);
    this.taken = { value: new THREE.Vector3() }; this.treeMat = treeMaterial(null, !!quality.post && quality.samples !== 0, quality.forest ? this.taken : null);
    this.ribbonMat = trailMaterial();
    this.featMat = wettenAs(jumpMaterial(), 'wood', 0, 'soil', EARTH); this.woodMat = timberLook();
    this.dirtMat = wettenAs(new THREE.MeshLambertMaterial({ color: '#8a6a4a' }), 'soil');
    this.liftLines = new Lifts(this.root);
    this.signs = new Signs(this.root, { has: (x, z) => this.terrain.has(x, z), ground: (x, z) => this.terrain.ground(x, z), trail: (x, z) => this.height(x, z), clear: (x, z) => this.signRoom(x, z) });
    this.traps = new Traps(this.root, { has: (x, z) => this.terrain.has(x, z), ground: (x, z) => this.terrain.ground(x, z), clear: (x, z) => this.signRoom(x, z) });   // (src/radar.js)
    this.firstLook = new FirstLook((z, x, y, wanted) => this.loadLook(z, x, y, wanted), (t, tex) => { const m = t.mesh.material, old = m.map; m.map = tex; if (old !== placeholder) old.dispose(); });
    this.stats = { tiles: 0, trees: 0 };
    this.detail = null;
    this.stir = new Stir((x, z, out) => this.standing(x, z, out), (x, z, r) => this.waterBy(x, z, r)); this.water = new Water(this.root, (u) => creekMaterial({ ...u, turf: TURF_U, detail: detailTexture(), sward: swardTexture() })); this.buildings = new Buildings(this.root, frame ? placeAt(frame.lat0, frame.lon0) : null); this.bridges = new Bridges(this.root); this.roads = new Roads(this.root); this.roads.dirtAt = (x, z) => this.trailDirt(x, z); this.waterEpoch = -1;
    this.terrain.bridges = this.bridges;
    // parked cars and street lamps, clear of houses, trails, lifts, water and every other road's lane
    const W = this; this.street = new Street(this.root, {
      roads: this.roads, left: !!frame && leftHand(frame.lat0, frame.lon0), region: frame ? placeAt(frame.lat0, frame.lon0).name : 'west', shut: (x, z, dx, dz) => this.streetShut(x, z, dx, dz), yard: (x, z) => this.buildings.yard(x, z), ground: (x, z) => (this.terrain.has(x, z) ? this.terrain.ground(x, z) : null),
      other: (x, z, r, w, s) => this.roads.index.at(x, z, w, r.id, true, s), inside: (x, z) => this.buildings.inside(x, z), house: (x, z) => (this.buildings.index ? this.buildings.index.at(x, z) : null), town: (x, z) => (this.pave ? this.pave.town(x, z) : 0), deck: function* (x, z) { yield* W.pave.surveyed(x, z); return W.pave.at(x, z); },
      door: (x, z) => { const b = this.buildings.index && this.buildings.index.at(x, z), d = b && doorOf(b); return !!d && Math.hypot(d.x - x, d.z - z) < 1.5; },
      free: (x, z, w) => { const n = this.index.nearest(x, z, w + 5, (t) => t.kind !== 'run'); if (n && n.dist < n.trail.width / 2 + w + (n.trail.lane ? 2.4 : 0.6) || Math.hypot(x, z) < 9 || this.nearLift(x, z, 7) || this.tableNear(x, z, w + 1.7) || this.water.wet(x, z) || this.water.creeks.near(x, z, 1)) return false; for (const [a, b] of [[0, 0], [w, w], [w, -w], [-w, w], [-w, -w]]) if (this.buildings.inside(x + a, z + b)) return false; return true; },
    });
    // the yards at the lifts' feet (src/base.js): room there is where nothing of the map or the trails is
    // pavements beside the roads in the towns: where no house, other road, trail or water is
    this.pave = new Pavements(this.root, {
      house: (x, z) => this.buildings.inside(x, z),
      roads: this.roads, yard: (x, z) => this.buildings.yard(x, z), ground: (x, z) => (this.terrain.has(x, z) ? this.terrain.ground(x, z) : null),
      free: (x, z, r, s) => { const q = this.roads.index.at(x, z, 0.15, r.id, false, s); if (q && !q.yard || this.buildings.inside(x, z) || this.water.wet(x, z) || this.water.creeks.near(x, z, 0.5) || Math.hypot(x, z) < 6) return false; const n = this.index.nearest(x, z, 6, (t) => t.kind !== 'run'); return !(n && n.dist < n.trail.width / 2 + 0.5); },
    });
    // hedges, walls and fences round the houses' gardens, open where a road, a trail, water or a lift comes through
    this.gardens = new Gardens({
      region: frame ? placeAt(frame.lat0, frame.lon0).name : 'west', roads: () => this.roads.index, town: (x, z) => this.pave.town(x, z), ground: (x, z) => (this.terrain.has(x, z) ? this.terrain.ground(x, z) : null),
      free: (x, z) => { if (Math.hypot(x, z) < 12 || this.roads.index.at(x, z, 0.8) || this.buildings.inside(x, z) || !!this.graves && this.graves.mown(x, z) || this.nearLift(x, z, 5) || this.tableNear(x, z, 1.5) || this.water.wet(x, z) || this.water.creeks.near(x, z, 0.8)) return false; const n = this.index.nearest(x, z, 9, (t) => t.kind !== 'run'); return !(n && n.dist < n.trail.width / 2 + 2.2); },
    });
    // (a path to a door may pass closer to things than a hedge)
    Object.assign(this.gardens.o, { built: (x, z) => this.buildings.inside(x, z), equator: frame && frame.lat0 < 0 ? [0, -1] : [0, 1], door: doorOf, way: (x, z) => { if (Math.hypot(x, z) < 6 || this.roads.index.at(x, z, 0.05) || this.buildings.inside(x, z) || this.nearLift(x, z, 2) || this.tableNear(x, z, 0.4) || this.water.wet(x, z) || this.water.creeks.near(x, z, 0.4)) return false; const n = this.index.nearest(x, z, 6, (t) => t.kind !== 'run'); return !(n && n.dist < n.trail.width / 2 + 0.8); } });
    this.gardens.o.more = (x, z, r) => [...(this.courts ? this.courts.darks(x, z, r) : []), ...(this.wayside ? this.wayside.darks(x, z, r) : []), ...(this.hay ? this.hay.darks(x, z, r) : []), ...(this.graves ? this.graves.darks(x, z, r) : [])];
    // what the plough left beside the roads, in winter: open where anything comes in
    this.banks = new Snowbanks(this.root, {
      roads: this.roads, ground: (x, z) => (this.terrain.has(x, z) ? this.terrain.ground(x, z) : null), on: (x, z) => Math.max(this.pave.at(x, z), this.roads.at(x, z) ? ROAD.LIFT : 0), paved: (x, z) => this.pave.at(x, z) > 0, survey: (x, z) => this.surveyed(x, z),
      free: (x, z, r, s) => { const q = this.roads.index.at(x, z, 0.5, r.id, false, s); if (q && !q.yard || this.buildings.inside(x, z) || this.water.wet(x, z) || this.water.creeks.near(x, z, 0.5) || this.gardens.on(x, z) || this.nearLift(x, z, 2) || Math.hypot(x, z) < 8) return false; const n = this.index.nearest(x, z, 6, (t) => t.kind !== 'run'); return !(n && n.dist < n.trail.width / 2 + 0.7); },
    });
    this.buildings.roads = () => { const I = this.roads.index; return I && ((x, z, r) => I.near(x, z, r)); };
    this.gardens.o.snow = () => WET[3] > 0.5; this.gardens.o.up = (b) => this.buildings.dress.has(b);
    this.buildings.dress.extra = (b, M, piece, N) => this.gardens.build(b, M, piece, N);
    // the roofs over the doors keep their posts off the roads and the trails
    this.buildings.dress.room = { ground: (x, z) => (this.terrain.has(x, z) ? this.terrain.ground(x, z) : null), free: (x, z) => { if (this.roads.at(x, z)) return false; const n = this.index.nearest(x, z, 5, (t) => t.kind !== 'run'); return !(n && n.dist < n.trail.width / 2 + 0.3); } };
    this.eaves = new Eaves(this.root, (b) => this.buildings.dress.has(b));   // snow, icicles, lights and smoke on the houses, in winter
    this.bases = new Bases(this.root, {
      step: (x, z) => this.pave.at(x, z), ground: (x, z) => (this.terrain.has(x, z) ? this.terrain.ground(x, z) : null), far: (x, z) => this.shadeHeight(x, z), yard: (id, roads) => { this.roads.yard(id, roads); this.waterEpoch = -1; const f = this.focus, [px, pz] = roads[0].pts[0]; if (f && Math.hypot(px - f.x, pz - f.z) < 160 && this.onWater) this.onWater(); },
      free: (x, z, r) => { const n = this.index.nearest(x, z, r + 5, (t) => t.kind !== 'run'); if (n && n.dist < n.trail.width / 2 + r + 0.5 || (this.features && this.features.height(x, z) > 0.02) || this.nearLift(x, z, r + 1) || !this.liftFoot(x, z)) return false; for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) { const q = this.roads.at(x + a, z + b); if ((q && !q.yard) || this.water.wet(x + a, z + b) || this.water.creeks.near(x + a, z + b, 0.3) || this.buildings.inside(x + a, z + b)) return false; } return true; },
    });
    this.terrain.ice = (x, z) => { if (!(WET[3] > ICE.BEARS)) return null; const l = this.water.lakeAt(x, z); return l && l.level + WATER.LIFT; };
    this.toDig = new Set(); this.dugTiles = new Set();
    this.rocks = quality.rocksR ? new TrailDetailView(this.root, quality.rocksR, quality.fine) : null;
    if (this.rocks) this.rocks.more = (x, z, R) => this.water.creeks.stones(x, z, R, (sx, sz) => { const n = this.index.nearest(sx, sz, 5, (t) => t.kind !== 'run'); return !n || n.dist - n.trail.width / 2 > 0.8; });
    if (this.rocks) this.rocks.mossy = (x, z) => Math.min(1, 1.6 * this.loamAt(x, z));
    if (this.rocks) this.rocks.known = (x, z) => this.canopyAt(x, z) !== undefined || !!(this.tileOver(x, z) || {}).imgNone;
    // the forest ring around the rider, at the stand density the imagery shows (src/forest.js)
    loadClimate();                       // asked for before the first tile arrives; loadWater replants if it came late
    mossy(frame ? mossAt(frame.lat0, frame.lon0) : 0.7);
    this.ferny = !!frame && fernsAt(frame.lat0, frame.lon0); this.lush = !!frame && lushAt(frame.lat0, frame.lon0); this.sagy = !!frame && !this.fun && sageShare(frame.lat0, frame.lon0, 0) > 0; this.brushK = BRUSH_U.value = frame && !this.fun ? brushShare(frame.lat0, frame.lon0) : 0;
    this.forest = quality.forest ? new Forest(this.root, {
      dryAt: (x, z) => this.dryAt(x, z), leafyAt: (x, z, y) => this.leafyAt(x, z, y), tint: this.woods && this.woods.tint, mossy: frame ? mossAt(frame.lat0, frame.lon0) : undefined,
      grove: (x, z) => !!this.groves && this.groves.on(x, z), olives: (...box) => { if (this.groves) this.groves.trees(...box); }, inWall: (...a) => this.inWall(...a),
      stone: (x, z) => this.stoneAt(x, z), snags: frame ? snagShare(frame.lat0, frame.lon0) : 0,
      canopyAt: (x, z) => this.canopyAt(x, z), taken: this.taken, planted: (x, z, r, fn) => this.planted(x, z, r, fn),
      has: (x, z) => this.terrain.has(x, z),
      ground: (x, z) => this.terrain.ground(x, z), pine: () => CONIFER.pine, slim: this.kin === 'aspen', fernAt: this.ferny ? (x, z, y) => fernShare(frame.lat0 - z / frame.kz, frame.lon0 + x / frame.kx, y) : null, room: (x, z) => this.roomAt(x, z),
      clear: (x, z) => {
        const n = this.index.nearest(x, z, 5, (tr) => tr.kind !== 'run');
        if (n && n.dist < n.trail.width / 2 + 1.7) return false;
        return !this.nearLift(x, z, 10) && !this.liftFoot(x, z) && !this.tableNear(x, z) && !this.bridges.on(x, z, BRIDGE.TREES) && !(this.features && this.features.height(x, z) > 0.01) && !this.wet(x, z) && !(this.buildings && this.buildings.walled(x, z)) && !(this.gardens && this.gardens.on(x, z, 0.9)) && !(this.courts && this.courts.on(x, z, 1.4) || this.wayside && this.wayside.on(x, z, 0.9)) && !this.inView(x, z);
      },
    }, quality.forest, { ...treeGeometries(), treeFern: shared(treeFernGeometry()), treeFernFar: shared(treeFernGeometry(true)), snag: snagGeometry(), log: logGeometry(), boulder: rockGeometry(), boulderClose: quality.fine > 1 ? rockGeometry(quality.fine) : null, feet: this.treeSorts() }, (edge) => treeMaterial(edge, !!quality.post && quality.samples !== 0)) : null;
    // rock breaking out of the steep faces around the rider (src/crags.js); none in forest (where the imagery
    // shows canopy), on water, roads or buildings, or within a few metres of a trail, lift or jump
    this.crags = quality.crags ? new Crags(this.root, {
      has: (x, z) => this.terrain.has(x, z),
      ground: (x, z) => this.terrain.ground(x, z),
      clear: (x, z) => {
        const n = this.index.nearest(x, z, 12, (tr) => tr.kind !== 'run');
        if (n && n.dist < n.trail.width / 2 + 6) return false;
        return !this.nearLift(x, z, 10) && !this.liftFoot(x, z) && !this.tableNear(x, z) && !this.bridges.on(x, z, BRIDGE.TREES) && !(this.features && this.features.height(x, z) > 0.01) && !this.wet(x, z);
      },
      open: (x, z) => { const c = this.canopyAt(x, z); return c === undefined || c < 0.45; },
      colorAt: (x, z) => this.stoneAt(x, z),
    }, { ...quality.crags, fine: quality.fine }) : null;
  }
  // how dry the climate is at (x, z), 0 .. 1 (src/climate.js)
  dryAt(x, z) { return this.fun ? this.fun.dry : Math.min(this.dryMost, dryness(this.frame.lat0 - z / this.frame.kz, this.frame.lon0 + x / this.frame.kx)); }
  // which share of the shrubs on a bare open slope there is sagebrush (src/kin.js)
  sageAt(x, z) { return sageShare(this.frame.lat0 - z / this.frame.kz, this.frame.lon0 + x / this.frame.kx, this.terrain.ground(x, z)); }
  // how much of the ground there is under a blanket of brush: its share of the land, where the photo shows neither grass, earth nor rock
  // nothing grows here: volcanic ash (src/ash.js). lot: 0 .. 1, the plant's own
  barren(x, z, lot) { if (!ASH_U.value) return false; const c = this.coverAt(x, z); return !!c && barren(ashShare(c.map((v) => srgbToLinear(v / 255))), lot); }
  brushAt(x, z) { const c = this.brushK > 0 && this.coverAt(x, z); return c ? brushShare(this.frame.lat0 - z / this.frame.kz, this.frame.lon0 + x / this.frame.kx, this.terrain.ground(x, z)) * brushy(...c.map((v) => srgbToLinear(v / 255))) : 0; }
  // a house's garden: the grass there is mown and little grows wild
  mown(x, z) { return this.buildings.yard(x, z) > 1 || !!this.golf && this.golf.rough(x, z) || !!this.hay && this.hay.mown(x, z) || !!this.groves && this.groves.on(x, z) || !!this.graves && this.graves.mown(x, z); }
  lawn(x, z) { return !!this.gardens && this.gardens.mown(x, z); }
  // m from (x, z) to the nearest trail's edge, 5 and more: 5
  roomAt(x, z) { const n = this.index.nearest(x, z, 6, (t) => t.kind !== 'run'); return n ? Math.min(5, n.dist - n.trail.width / 2) : 5; }
  // on a lake, pond or river (OSM water)
  yardAt(x, z) { const r = this.roads.at(x, z); return !!r && !!r.yard; }
  wet(x, z) { return this.water.wet(x, z) || this.water.drowned(x, z, this.terrain.ground(x, z)) || this.water.creeks.near(x, z, 0.3) || this.buildings.inside(x, z) || this.roads.on(x, z, 0.5) || !!this.rail && this.rail.on(x, z, 0.3) || !!this.golf && this.golf.on(x, z) || !!this.steam && this.steam.on(x, z) || this.pave.at(x, z) > 0 || this.gardens.on(x, z) || !!this.courts && this.courts.on(x, z) || !!this.graves && this.graves.on(x, z) || !!this.wayside && this.wayside.on(x, z, 0); }
  // whose feet the trees round you stand on (src/treefoot.js): the conifers', the broadleaves' (none where these are junipers)
  treeSorts() { return [CONIFER.pine ? 'pine' : 'spruce', CONIFER.desert ? null : CONIFER.broad]; }
  // spruce or pine: one kind of conifer a park, by the height at its start (or in the middle of tile t, whose photo came
  // first), settled before a tree is planted
  chooseConifer(t) {
    if (this.conifer) return;
    const b = t.bounds || (t.bounds = this.tileBounds(t)), o = this.terrain.has(0, 0) ? [0, 0] : [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2];
    this.pines = pinesAt(this.frame.lat0, this.frame.lon0, this.terrain.ground(...o)); CONIFER.pine = !!this.pines; CONIFER.desert = juniperShare(this.dryAt(...o)) >= JUNIPER.ONLY; this.conifer = CONIFER.pine ? 'pine' : 'spruce'; foliageTexture(); if (this.forest && this.forest.sorts) this.forest.sorts(...this.treeSorts());
    const G = treeGeometries(); if (this.forest) { this.forest.meshes[0].geometry = G.coniferHero; this.forest.meshes[2].geometry = G.conifer; this.forest.meshes[1].geometry = G.broadHero; this.forest.meshes[3].geometry = G.broad; (this.forest.lone || []).forEach((im, k) => { im.geometry = k ? G.broad : G.conifer; }); }
  }
  // the share of broadleaf trees at (x, z), y m up: by region and height, and where the photo shows bare hardwoods, all but a few;
  // what stayed green beside them in such a winter photo is mostly evergreen
  leafyAt(x, z, y) {
    const lat = this.frame.lat0 - z / this.frame.kz, lon = this.frame.lon0 + x / this.frame.kx, aspens = this.kin === 'aspen', own = Math.min(leafyShare(y, lat, lon), this.pines ? this.pines.broad : 1), px = lonToPx(lon, Z), py = latToPx(lat, Z), tx = Math.floor(px / 256), ty = Math.floor(py / 256), t = this.tiles.get(tileKey(Z, tx, ty));
    if (aspens) return Math.max(own, aspenShare(lat, lon, y, t && t.leaf ? t.leaf[Math.floor(py - ty * 256) * 256 + Math.floor(px - tx * 256)] / 255 : null));
    if (!t || !t.leaf) return own;
    return Math.max(own * (1 - this.woods.pines * t.winter), 0.92 * t.leaf[Math.floor(py - ty * 256) * 256 + Math.floor(px - tx * 256)] / 255);
  }
  // share of tree canopy the imagery shows at (x, z), 0..1; undefined until that tile's imagery is in
  tileOver(x, z) { const c = tileAt(this.frame, Z, x, z); return this.tiles.get(tileKey(Z, c.tx, c.ty)); }
  canopyAt(x, z) {
    const T = this.terrain, px = T.px0 + x * T.pxPerM, py = T.yOf(z), tx = Math.floor(px / 256), ty = Math.floor(py / 256);
    let t = this.overT; if (!t || t.tx !== tx || t.ty !== ty || this.tiles.get(t.key) !== t) t = this.overT = this.tiles.get(tileKey(Z, tx, ty));   // (asked thousands of times over, nearly always of the same tile)
    if (!t || !t.canopy) return undefined;
    return t.canopy[Math.floor(py - ty * 256) * 256 + Math.floor(px - tx * 256)] / 255;
  }

  // the open ground's own colour at (x, z), sRGB 0..255, smoothed between the grid's cells; undefined until it is in
  coverAt(x, z) {
    const [px, py] = this.terrain.toPx(x, z), tx = Math.floor(px / 256), ty = Math.floor(py / 256), t = this.tiles.get(tileKey(Z, tx, ty));
    if (!t || !t.cover) return undefined;
    const G = COVER_G, u = Math.min(G - 1, Math.max(0, (px / 256 - tx) * G - 0.5)), v = Math.min(G - 1, Math.max(0, (py / 256 - ty) * G - 0.5)), i = Math.min(G - 2, Math.floor(u)), j = Math.min(G - 2, Math.floor(v)), a = u - i, b = v - j, C = t.cover, k = (j * G + i) * 3, o = [0, 0, 0];
    for (let c = 0; c < 3; c++) o[c] = (C[k + c] * (1 - a) + C[k + 3 + c] * a) * (1 - b) + (C[k + G * 3 + c] * (1 - a) + C[k + G * 3 + 3 + c] * a) * b;
    return o;
  }

  // ---- data ----
  // a roller is about to become the drop f (src/trails.js FeatureIndex.settle): is there room for it? No road, water or deck by it
  dropFits(f) {
    for (let a = -f.len / 2; a <= f.len / 2; a += 1) for (const b of [-f.halfW - 0.5, 0, f.halfW + 0.5]) {
      const x = f.x + f.dx * a - f.dz * b, z = f.z + f.dz * a + f.dx * b, r = this.roads.index && this.roads.mapped(x, z, 0.5);
      if ((r && !r.bridge) || this.bridges.on(x, z, 1) || this.water.wet(x, z) || this.water.creeks.near(x, z, 0.5)) return false;
    }
    return true;
  }
  // all there are on the land that is in
  knownDrops() { for (const f of this.featureList || []) if (f.step && this.terrain.has(f.x, f.z)) this.features.settle(f); return (this.featureList || []).filter((f) => f.kind === 'drop'); }
  // it is one: the rocks and roots that lay where it stands now go
  dropLaid(f) {
    const off = this.detail ? this.detail.near(f.x, f.z, f.len / 2 + 2, [], true).filter((it) => featureHeight(f, it.x, it.z) > 0.02) : [];
    if (off.length) { this.detail.drop(off); if (this.rocks) this.rocks.setIndex(this.detail); }
  }
  // bridges where trails cross mapped creeks, then rocks and roots (kept off jumps, berms and decks);
  // redress: re-mesh tiles already up so their trail ribbons stop at the decks
  planCrossings(redress) {
    if (!this.trails) return;
    const own = this.mapped ||= mappedOf(this.trails, this.spans), over = planBridges(this.trails, this.water.lines, own), P = this.planned, at = this.frame;
    // ladders of planks: not where a creek or a road runs, nor by a bridge
    const L = this.ladders ||= P && at && !this.fun ? laddersOf(this.trails, P, at) : [];
    const free = (b) => !(this.roads.index && b.path.some((p) => this.roads.mapped(p.x, p.z, 1.5))) && ![...own, ...over].some((o) => beside(o, b, 6) && b.path.some((p) => under(o, p.x, p.z, 6)));
    const list = [...own, ...over, ...L.filter(free), ...(this.piers || [])];
    this.bridges.set(list);
    // jumps and berms lying across a creek, a deck or a road go
    const gone = P ? [...new Set([...inTheWay(P.features, list, this.water.lines, featureHeight), ...(this.roads.index ? onRoads(P.featureList, this.roads.index, featureHeight) : [])])] : [];
    if (P && (gone.length || this.featureList !== P.featureList)) {
      const out = new Set(gone); this.featureList = gone.length ? P.featureList.filter((f) => !out.has(f)) : P.featureList;
      this.features = gone.length ? new FeatureIndex(this.featureList) : P.features; this.terrain.features = this.features;
    }
    this.roads.redo();
    // rocks and roots under a deck come out (the deck carries the trail there), and on a road
    const off = this.roads.index ? this.detail.items.filter((it) => { const r = this.roads.mapped(it.x, it.z); return r && !r.bridge; }) : [];
    if (!list.length && !gone.length && !off.length) return;
    for (const b of list) for (const it of this.detail.near(b.cx, b.cz, b.L / 2 + BRIDGE.RAMP + 3, [], true)) if (this.bridges.on(it.x, it.z, 1.5)) off.push(it);
    this.detail.drop(off); for (const t of this.tiles ? this.tiles.values() : []) if (t.rooting) this.rootsSoon(t);   // (one that was half way might turn a root on this road into a stone)
    if (this.rocks && off.length) this.rocks.setIndex(this.detail);
    if (redress) {
      // only the tiles a deck touches: their ribbons stop at it (a full redress would stall a frame)
      this.trailsVer = (this.trailsVer || 0) + 1;
      for (const t of this.tiles.values()) {
        if (!t.mesh) continue;
        const [x0, x1, z0, z1] = this.tileRect(t);
        if (gone.some((f) => { const R = f.len / 2 + f.halfW + 2; return f.x + R > x0 && f.x - R < x1 && f.z + R > z0 && f.z - R < z1; }) || list.some((b) => !b.log && Math.max(b.x0, b.x1) > x0 - 2 && Math.min(b.x0, b.x1) < x1 + 2 && Math.max(b.z0, b.z1) > z0 - 2 && Math.min(b.z0, b.z1) < z1 + 2)) this.dressTile(t);
      }
    }
  }
  // the drawn trail's surface: the one the tyres sit on (physics height; fh: the built dirt there), lifted just clear of
  // the terrain mesh under it; where the rut dips below the natural ground the mesh would cover it, so a hair above that.
  // Rocks and roots sit on it (src/rocks.js)
  trailY(x, z, fh) { return Math.max(this.terrain.base(x, z) + fh + RIBBON_LIFT, this.terrain.ground(x, z) + RIBBON_LIFT + 0.01); }
  // m that ground is drawn over what the tyres ride on at (x, z): a trail's rut lies up to 8 cm under the land, and its dirt over it. Who
  // rides or walks there is drawn so much higher (top: the ground as it shows), or their wheels were in it to the rims. A knob's depth less: SINK
  seat(x, z) {
    if (this.bridges.on(x, z, 0)) return 0;
    const r = this.roads.index && this.roads.index.at(x, z), road = Math.max(this.pave.at(x, z), r && !r.bridge ? ROAD.LIFT + (r.rank || 0) : 0); if (road) return road - SEAT.SINK;   // on the tarmac or up on the pavement
    const n = this.index && this.index.nearest(x, z, 4, (t) => t.kind !== 'run' && t.samples), e = n ? Math.min(1, (n.trail.width / 2 + TREAD.SH + SEAT.FADE - n.dist) / SEAT.FADE) : 0, fh = this.terrain.built(x, z);
    if (this.onWood(x, z)) return LADDER.UP - SEAT.SINK;
    if (n && n.trail.lane && this.lanes && e > 0) return (this.laneM.LANE.LIFT + this.laneM.LANE.RISE / 2) * e;
    return e > 0 ? Math.max(0, this.trailY(x, z, fh) - this.terrain.base(x, z) - fh - SEAT.SINK) * e : 0;
  }
  top(x, z) { return this.height(x, z) + (this.bag(x, z) ? -this.bags.sag(x, z) : this.seat(x, z)); }
  // m that a bike's middle stands over the ground under it: it stands on its two tyres. Over a crest it is less than nothing (the ground between
  // them is the higher), through a dip more: a model put on its middle hung in the air over every roller and was in the dirt between them
  span(x, z, yaw) { const a = -Math.sin(yaw) * SEAT.HALF, b = -Math.cos(yaw) * SEAT.HALF, d = (this.height(x + a, z + b) + this.height(x - a, z - b)) / 2 - this.height(x, z); return d === d ? Math.max(SEAT.DOWN, Math.min(SEAT.UP, d)) : 0; }
  // both for a model that moves, without a step where the ground has one. st: what remembers them (st.seat, st.span, st.tyred); yaw: where it points (none: on
  // its middle); air: it is off the ground, where it goes back to its middle (in `soft` seconds' worth, for a replay that has the ground at once)
  sit(st, x, z, dt, yaw, air = false, soft = dt) {
    const k = (t) => (t <= 0 || st.seat == null ? 1 : 1 - Math.exp(-t * SEAT.EASE)), ease = k(dt), on = yaw == null || air ? 0 : 1; st.tyred = st.tyred == null ? on : st.tyred + (on - st.tyred) * k(soft); if (on) st.span = this.span(x, z, yaw);
    const over = st.tyred * (st.span || 0), d = this.bags && this.bags.dents.length ? this.bags.sag(x, z) : 0; if (d) return (st.seat = -d);
    st.seat = (st.seat || 0) + (this.seat(x, z) - (st.seat || 0)) * ease; return st.seat + over;
  }
  // a tile's photo is in: its trails keep their roots only where it shows trees
  rootsHere(t) { const job = this.rooting(t); while (!job.next().done); }
  // (a tile has thousands of roots and stones: a sixty-fourth of it at a time while one rides)
  rootsSoon(t) {
    // behind the loading screen only the ground at the start: the others follow once you ride (update)
    if (this.waited && this.focus && rectDist(t.bounds || (t.bounds = this.tileBounds(t)), this.focus.x, this.focus.z) > DRESS.first) { t.rooting = null; t.rootsDue = this.rootsDue = true; return; }
    t.rootsDue = false; const job = t.rooting = this.rooting(t), D = this.detail, some = () => {
      if (t.rooting !== job || this.detail !== D || this.tiles.get(t.key) !== t) return;
      const t0 = performance.now(), ms = this.slice(SPIRE_MS); let s; do s = job.next(); while (!s.done && performance.now() - t0 < ms);
      if (s.done) t.rooting = null; else this.upload(() => UPLOAD.image(t.ring), some);
    };
    this.upload(() => UPLOAD.image(t.ring), some);
  }
  *rooting(t) {
    if (!this.detail || !this.trails) return;
    const [x0, x1, z0, z1] = this.tileRect(t), dry = juniperShare(this.dryAt((x0 + x1) / 2, (z0 + z1) / 2)), N = 8, w = (x1 - x0) / N, d = (z1 - z0) / N, gone = [], stones = [], here = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const a = x0 + i * w, c = z0 + j * d, b = i === N - 1 ? x1 : x0 + (i + 1) * w, e = j === N - 1 ? z1 : z0 + (j + 1) * d;
      const part = this.detail.near((a + b) / 2, (c + e) / 2, Math.hypot(w, d) / 2 + 0.01).filter((it) => it.x >= a && it.x < b && it.z >= c && it.z < e); if (!part.length) continue; here.push(part.length);
      const [g, s] = rootsToStones(part, (px, pz) => rootCover(this.canopyAt(px, pz), dry)); gone.push(...g); stones.push(...s); yield;
    }
    if (gone.length) { this.detail.drop(gone); this.detail.add(stones); }
    if (this.rocks && here.length) this.rocks.setIndex(this.detail);   // (the ones that stay show from now on)
  }
  // area: parseArea's { trails, lifts }, prepared (prepareArea) or not
  setArea(area) {
    const P = area.prepared || prepareArea(area);
    const { trails, lifts } = area;
    this.trails = trails; this.lifts = lifts; this.spans = area.spans; this.dropStarter();
    this.index = P.index;
    this.planned = P; this.featureList = P.featureList; this.mapped = P.mapped || null; this.ladders = (!this.fun && P.ladders) || null;   // (worked out beforehand: src/area.js)
    this.features = P.features;
    this.terrain.features = this.features;
    this.terrain.tread = P.tread;
    // rocks and roots on technical trails (planned per trail from its tags, kept off jumps and berms)
    this.detail = P.detail;
    this.detail.sift = (items) => items.filter((it) => { const r = this.roads.index && this.roads.mapped(it.x, it.z); return !(r && !r.bridge) && !this.bridges.on(it.x, it.z, 1.5); });   // (as planCrossings does with those there are)
    this.terrain.detail = this.detail;
    for (const t of this.tiles.values()) if (t.dug) this.toDig.add(t);   // (the banks leave room for these trails now)
    for (const t of this.tiles.values()) if (t.canopy) { if (this.waited) this.rootsSoon(t); else this.rootsHere(t); }
    if (this.rocks) this.rocks.setIndex(this.detail);
    this.planCrossings(false);
    // re-dress tiles that are already up, and re-mesh them around the new trails
    this.trailsVer = (this.trailsVer || 0) + 1;
    for (const t of this.tiles.values()) if (t.mesh) { this.dressTile(t); this.queueBuild(t); }
    this.liftLines.clear(); this.bases.clear(); this.setHouses(); if (this.houses && this.buildings.index) { if (this.trades && this.trades.length) this.openShops(); this.setTables(); this.pave.set(this.buildings.list); this.gardens.set(this.buildings.list); if (this.courts) this.courts.set(); if (this.graves) this.graves.set(); if (this.rail) this.rail.set(); if (this.wayside) { this.wayside.set(); this.tellSigns(); } this.banks.set(); this.buildings.dress.renew(this.buildings.list); } if (this.hay) this.hay.set();
    this.liftsDue = true;
    if (this.forest) this.forest.reset();
    if (this.crags) this.crags.reset();
    this.laidLanes();
  }
  // the stone lanes of a city downhill (src/lane.js), where there is one; its walls once the houses are known
  laidLanes() {
    const own = this.trails.some((t) => t.lane); if (!own && !this.lanes) return; const go = (M) => {
      if (this.disposed) return; this.laneM = M; this.lanes ||= new M.Lanes(this.root, { ground: (x, z) => (this.terrain.has(x, z) ? this.terrain.base(x, z) : null), free: (x, z) => this.wallRoom(x, z), road: (x, z, over) => (over ? this.laneOver(x, z) : this.laneRoad(x, z)) });
      this.lanes.setQuality(this.laneQ); this.lanes.set(this.trails); if (this.laid) this.lanes.stand();
    }; if (this.laneM) go(this.laneM); else import('./lane.js').then(go).catch(() => { /* bare ground, then */ });
  }
  // a street the town has shut for its downhill: the course runs along it here (not across it)
  streetShut(x, z, dx, dz) { const n = this.index && this.index.nearest(x, z, 5, (t) => !!t.lane); if (!n) return false; const a = n.trail.pts[n.seg - 1], b = n.trail.pts[n.seg]; return Math.abs((b.x - a.x) * dx + (b.z - a.z) * dz) > 0.8 * Math.hypot(b.x - a.x, b.z - a.z); }
  // is there a road (or a paved square) to be seen at (x, z)? where a town's line has none it is paved like the rest of it
  laneRoad(x, z) { return !this.laid || !!this.roads.mapped(x, z, 0.3) || !!this.pave.at(x, z); }
  laneOver(x, z) { const r = this.laid && this.roads.mapped(x, z, -0.7); return !!r && !r.bridge && r.paved; }
  // may a garden wall stand at (x, z)? not on a road or its pavement, on another trail, in a house or within reach of its wall, or in water
  wallRoom(x, z) { const n = this.index.nearest(x, z, 3.5, (t) => t.kind !== 'run'); return !(n && n.dist < n.trail.width / 2 + (n.trail.lane ? 0.28 : 0.5)) && !this.roads.mapped(x, z, 1) && !this.buildings.inside(x, z) && !this.water.wet(x, z) && !this.pave.at(x, z); }

  // open-ground colour of the imagery under (x, z): undefined before its imagery loaded, null if no open ground
  // how red the rock is known to be round here (src/slab.js PLACES)
  // how much of the grass is straw rather than green: as dry as the country is, and never a lawn on red rock (0 .. 1)
  strawAt(x, z) { return this.fun && this.fun.ash && this.barren(x, z, 1) ? 1 : Math.max(juniperShare(this.dryAt(x, z)), this.redLand() * 0.75); }
  redLand() { if (this.slabs === undefined) this.slabs = this.fun ? this.fun.slab || null : slabsAt(this.frame.lat0, this.frame.lon0); if (this.slabs && this.slabs.red && this.slabs.hue) this.stoneHue ||= this.slabs.hue.map((v, i) => v * 0.6 + SOIL.ROCK.HUE[i] * 0.4); /* (a broken face is fresher than the rock the sun has bleached) */ return (this.slabs && this.slabs.red) || 0; }
  // the photo's open ground under a stone, for its colour (src/cliff.js stoneColor); null until it is in
  stoneAt(x, z) { return redStone(this.coverAt(x, z) || this.tintAt(x, z) || null, this.soilWant ? this.soilWant.red : this.redLand(), this.redLand() && this.stoneHue || undefined); }
  tintAt(x, z) { const c = tileAt(this.frame, Z, x, z), t = this.tiles.get(tileKey(Z, c.tx, c.ty)); return !t || t.k < 0 ? undefined : t.tint || null; }
  // whose ground is asked for from here on: y, how high up he is. Where one trail runs over another that says which of the two he is on
  level(y) { if (this.bridges) this.bridges.level = y; }
  height(x, z) { return this.terrain.height(x, z); }
  ground(x, z) { return this.terrain.ground(x, z); }
  normal(x, z) { return this.terrain.normal(x, z); }
  lip(p, dir) { return this.terrain.lip(p, dir); }   // (src/bike.js)
  hip(p, v) { return this.terrain.hip(p, v); }
  wall(x, z) { return wallAt(this.features, x, z); }
  // how much of a trail's dirt lies on a road at (x, z): all of it where the trail crosses, none 4 m past its edge
  trailDirt(x, z) { const n = this.index.nearest(x, z, 6, (t) => t.kind === 'mtb' && !t.lane); return n ? Math.max(0, Math.min(1, 1 - (n.dist - n.trail.width / 2) / 4)) : 0; }
  // the braking bumps of a trail (src/brakebumps.js): which of its corners have them, and how deep, once the ground there is in. None on a jump, a drop or a deck
  bumpsOn(t) {
    if (t.lane) return [];   // (stone)
    const L = t.bumpy ||= stretches(t); if (!t.bumpsDue && t.bumpsDue !== undefined) return L; t.bumpsDue = 0;
    for (const z of L) if (z.deep === undefined) {
      const p = pointAt(t.pts, z.a), q = pointAt(t.pts, z.b); if (!this.terrain.has(p.x, p.z) || !this.terrain.has(q.x, q.z)) { t.bumpsDue++; continue; }
      let d = depthFor(z, this.terrain.ground(p.x, p.z) - this.terrain.ground(q.x, q.z)); for (let s = z.a - 2; d > 0 && s < z.b + 2; s++) { const m = pointAt(t.pts, Math.max(0, s)); if (this.features.at(m.x, m.z).some((f) => f.kind !== 'berm' && Math.hypot(f.x - m.x, f.z - m.z) < (f.len || 8) / 2 + 6) || (this.bridges && this.bridges.on(m.x, m.z, 0))) d = 0; }
      z.deep = d;
    }
    return L;
  }
  // those of a trail mesh that was built before the ground at both their ends was in, once it is
  tickBumps() {
    for (const ch of this.pieces()) { const g = ch.geo[0] && ch.geo[0].rib, O = g && g.userData.owes; if (!O) continue; const T = g.attributes.trl.array, B = g.attributes.bmp; let left = 0;
      for (const o of O) { const Z = this.bumpsOn(o[0]), a = T[o[1] * 3 + 1], b = T[o[2] * 3 - 2]; if (Z.some((q) => q.deep === undefined && q.b > a && q.a < b)) { left++; continue; } for (let i = o[1]; i < o[2]; i++) { let v = 0; for (const q of Z) if (q.deep > 0) v = Math.max(v, swell(q, q.deep, T[i * 3 + 1])); B.array[i] = v; } B.needsUpdate = true; }
      if (!left) delete g.userData.owes; }
  }
  bumpAt(t, s) { let k = 0; if (t.kind === 'mtb') for (const z of this.bumpsOn(t)) { if (z.a > s) break; if (z.deep > 0 && s < z.b) k = Math.max(k, swell(z, z.deep, s)); } return k; }
  // how much loam the ground has at (x, z), 0 .. 1: all of it deep in the woods, none in the open (src/treadface.js)
  loamAt(x, z) { return woodsRound((a, b) => this.canopyAt(a, b), x, z) || 0; }
  deck(x, z) { return !!this.bridges && this.bridges.under(x, z) || !!this.bags && this.bags.all.length > 0 && this.bags.high(x, z) > 0; }   // are there boards (or a kicker, or an air bag) over or under it?
  // the air bags that stand here (src/airbag.js), and the one at (x, z)
  setBags(bags) { this.bags = this.terrain.bags = bags; }
  // the pump tracks (src/pumptrack.js)
  setPumps(pumps) { this.pumps = this.terrain.pumps = pumps; this.withPumps(); }
  // (what grows, lies or stands on the land asks the jumps' index if it may: one answers for the other. The index is a new one when a park's trails come in)
  withPumps() { const P = this.pumps, T = this.terrain; if (!P || !this.features || this.features.more) return; this.features.more = (x, z, base) => (P.all.length ? P.high(x, z, base || (T.baseFn ||= (a, b) => T.base(a, b))) : 0); }
  // its trees once more, round (x, z): those where something was set up go, and come back after it
  replant(x, z, r) { for (const t of this.tiles.values()) if (t.treeRaw && (t.trees || t.planting) && rectDist(t.bounds, x, z) < r) this.plantSoon(t, t.treeRaw); }
  bag(x, z) { return this.bags && this.bags.all.length ? this.bags.bag(x, z) : null; }
  // are the tyres on planks at (x, z): a bridge's deck, or a wooden jump?
  onWood(x, z) {
    if (this.bridges.on(x, z, 0)) return true; if (this.wall(x, z)) return true;
    for (const f of this.features ? this.features.at(x, z) : []) if (f.wood && onPlanks(f, x, z, (a, b) => this.terrain.base(a, b))) return true;
    return false;
  }
  // m of lake water over the ground at (x, z); 0 off the lakes, on bridges, and when they are frozen
  // the sea round your wheels: the height data have it as flat land at its level, so it is as deep as shallows are. Not on a
  // jetty, nor where a road or a trail goes through it (the map's shore and the data's are not the same). It never freezes
  seaAround(x, z) {
    const p = this.water && this.water.index && this.water.index.at(x, z); if (!p || p.cls !== 'ocean' || p.level == null || !(this.terrain.height(x, z) < p.level + WADE.UNDER)) return 0;
    if (this.roads && this.roads.at(x, z)) return 0; const n = this.index.nearest(x, z, 3, (t) => t.kind !== 'run'); return n && n.dist < n.trail.width / 2 + 0.5 ? 0 : WADE.DEEP;
  }
  deepAt(x, z) { const sea = this.seaAround(x, z); if (sea) return sea; if (WET[3] > ICE.BEARS) return 0; const l = this.water.lakeAt(x, z); return l ? Math.max(0, l.level + WATER.LIFT - this.terrain.height(x, z)) : 0; }
  // is (x, z) on a jetty, or just off its end?
  onJetty(x, z, room = 1.2) { return !!this.piers && this.piers.some((b) => under(b, x, z, room)); }
  // how far the next trail is that runs on bare rock, for src/slab.js; null where the park has none
  rockWays() {
    if (this.rockIn !== this.index) { this.rockIn = this.index; const ways = new Set(this.slabs && this.index && this.index.trails ? this.index.trails.filter(rocky) : []), is = (t) => ways.has(t); this.rockIds = new Set([...ways].map((t) => t.id)); this.rockWay = ways.size ? (x, z) => { const n = this.index.nearest(x, z, BED.NEAR[1], is); return n ? n.dist : Infinity; } : null; }
    return this.rockWay;
  }
  // a jump on such a trail is a hump of the same rock
  ofStone(f) { return !!this.rockWays() && this.rockIds.has(f.trail); }
  // bare rock at (x, z), 0 .. 1 (src/slab.js); none under snow, a built jump (but on a trail of rock) or a road, or in the woods
  bareRock(x, z) { return SLAB_U.value[0] > 1 || WET[3] > 0.5 || this.roads.at(x, z) ? 0 : this.features && this.features.height(x, z) > 0.02 ? (this.rockWays() && this.rockWays()(x, z) < 6 ? 1 : 0) : slabAt(x, z, woodsRound((a, b) => this.canopyAt(a, b), x, z) || 0); }
  // the ground under the tyres; `hold`: a log ride that helps you stay on it (src/logs.js)
  surface(x, z) {
    if (this.bags && this.bags.all.length) { const s = this.bags.surface(x, z, () => this.solid(x, z)); if (s) return s; }
    if (this.pumps && this.pumps.all.length) { const s = this.pumps.surface(x, z); if (s) return s; }
    const s = this.solid(x, z), h = this.bridges && this.bridges.holdAt ? this.bridges.holdAt(x, z) : null; if (!h) return s;
    return h.on && this.bridges.on(x, z, 0) ? { onTrail: true, grip: LOGS.GRIP, roll: LOGS.ROLL, rough: 0.06, dir: h.dir, dist: s.dist, cx: s.cx, cz: s.cz, trail: s.trail, hold: h } : { ...s, hold: h };
  }
  solid(x, z) {
    const s = this.under(x, z); if (s.deep === undefined && WET[3] > 0.5 && this.banks) s.bank = this.banks.at(x, z);   // (what the plough threw up: src/snowbank.js)
    if (s.deep !== undefined || s.road) return s;
    // off the trail in a river: its water lies this much over the ground you ride on
    if (!s.onTrail && this.water.inRiver(x, z)) return { ...s, grip: 0.7, deep: WATER.EDGE[0][2] };
    if (!s.onTrail) { const deep = this.seaAround(x, z); if (deep) return { ...s, grip: 0.7, roll: 0.03, rough: 0.1, deep }; }
    if (!s.onTrail && this.golf) { const g = this.golf.surface(x, z, s); if (g !== s) return g; }
    return !(s.trail && s.trail.kind === 'track') && this.bareRock(x, z) > 0.5 ? { ...s, slab: true, paved: true, grip: SLAB.GRIP[SLAB_U.value[1] ? 'GRANITE' : 'SAND'], roll: SLAB.ROLL, rough: SLAB.ROUGH } : s;
  }
  under(x, z) {
    const l = this.water.lakeAt(x, z);
    if (l) {
      const h = this.terrain.height(x, z), top = l.level + WATER.LIFT;
      if (WET[3] > ICE.BEARS ? h <= top + 0.01 : h < top - 0.02) return { onTrail: false, grip: WET[3] > ICE.BEARS ? ICE.GRIP + (0.86 - ICE.GRIP) * iceSnow(x, z) : 0.7, roll: 0.03, rough: 0.1, dir: null, dist: 99, deep: this.deepAt(x, z) };
    }
    const n = this.index.nearest(x, z, 6, (t) => t.kind !== 'run'), wall = n && this.wall(x, z);
    if (wall) return { onTrail: true, grip: WALL.GRIP, roll: WALL.ROLL, rough: 0.08, dir: n.dir, dist: n.dist, cx: n.x, cz: n.z, trail: n.trail, wall };   // (up on the planks you are on the trail, however far out from its line)
    const road = this.roads.at(x, z);
    if (n) {
      const on = n.dist < n.trail.width / 2 + 0.5;
      if (!on && road) return roadSurface(road, n);
      if (road && road.paved && !road.bridge) return { ...roadSurface(road, n), onTrail: true };   // a trail over the road: tarmac under the tyres
      // rough: 0 (groomed) .. 1 (rock garden), for the bike's chatter; off the trail it's rough ground
      const rough = on ? Math.min(1, 0.06 + (n.trail.tech || 0) * 0.55 + (this.detail && this.detail.height(x, z) > 0 ? 0.35 : 0)) : 0.6;
      const o = { onTrail: on, grip: on ? 1.05 : 0.88, roll: on ? 0.014 : 0.04, rough, dir: n.dir, dist: n.dist, cx: n.x, cz: n.z, trail: n.trail };
      if (on && n.trail.lane && this.laneM) {
        const A = this.laneM.LANE, s = alongAt(n.trail.pts, n.seg - 1) + n.t * Math.hypot(n.trail.pts[n.seg].x - n.trail.pts[n.seg - 1].x, n.trail.pts[n.seg].z - n.trail.pts[n.seg - 1].z), k0 = kindAt(n.trail.lane, s), k = k0 === 'r' && !this.laneRoad(x, z) ? 'p' : k0, st = k === 's';
        if (k !== 'r') { Object.assign(o, { grip: A.GRIP, roll: A.ROLL, rough: A.ROUGH[st ? 1 : 0], paved: true }); if (st && !(this.features && this.features.height(x, z) > 0.03)) o.bumps = { k: 1, s, stair: true }; return o; }
      }
      if (on && n.trail.kind === 'mtb' && n.trail.pts) { const s = alongAt(n.trail.pts, n.seg - 1) + n.t * Math.hypot(n.trail.pts[n.seg].x - n.trail.pts[n.seg - 1].x, n.trail.pts[n.seg].z - n.trail.pts[n.seg - 1].z), k = this.bumpAt(n.trail, s) * across(n.dist, n.trail.width / 2); if (k > 0.01) { o.bumps = { k, s }; o.rough = Math.min(1, rough + BUMPS.ROUGH * k); } }
      return o;
    }
    if (road) return roadSurface(road, null);
    return { onTrail: false, grip: 0.86, roll: 0.045, rough: 0.6, dir: null, dist: 99 };
  }
  // is (x, y, z) inside a building, or a tree's crown as drawn? (whatever must not show through the branches;
  // checks the neighbouring cells too, crowns are wide). The camera only minds buildings (sightBlock): branches
  // in its way dissolve (src/foliage.js SEE) instead of shoving it about.
  sightBlock(x, y, z) { return !!this.buildings && this.buildings.block(x, y, z) || !!this.lanes && !!this.lanes.hit(x, y, z) || !!this.street && (this.street.hit(x, y, z, 1.15) || !!this.street.traffic.hit(x, y, z, 1.15)); }
  treeBlock(x, y, z) {
    if (this.sightBlock(x, y, z)) return true;
    const cx = Math.floor(x / 8), cz = Math.floor(z / 8);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (let src = 0; src < 2; src++) {
      const a = src ? this.forest && this.forest.cell(cx + dx, cz + dz) : this.treeGrid.get((cx + dx) * 73856093 ^ (cz + dz) * 19349663);
      if (!a) continue;
      for (let i = 0; i < a.length; i += 4) { const s = a[i + 3]; if (inCrown((x - a[i]) / s, (y - a[i + 2]) / s, (z - a[i + 1]) / s)) return true; }
    }
    return false;
  }
  // may a campfire burn there? Off the trails and the roads, on dry level ground, clear of trunks and walls
  fireRoom(x, z, steep = FIRE.STEEP[0], off = 1.7) {
    if (!this.terrain.has(x, z)) return false; const n = this.index.nearest(x, z, 9), g = this.ground(x, z), e = 1.2; if (n && n.dist < n.trail.width / 2 + off || this.nearLift(x, z, 5) || this.wet(x, z) || this.roads.mapped(x, z, 1.5) || !(g > -1e5)) return false;
    if (Math.hypot(this.ground(x + e, z) - this.ground(x - e, z), this.ground(x, z + e) - this.ground(x, z - e)) / (2 * e) > steep) return false;
    for (let k = 0; k < 6; k++) if (this.treeHit(x + Math.sin(k) * e * (k ? 1 : 0), g + 0.6, z + Math.cos(k) * e * (k ? 1 : 0))) return false; return true;
  }
  // how far (x, z) is off the edge of the nearest trail, m, below 0 on it; null: none near
  trailEdge(x, z) { const n = this.index.nearest(x, z, 9, (t) => t.kind !== 'run'); return n ? n.dist - n.trail.width / 2 : null; }
  // where one may sit within r of (x, z): at camps, viewpoints and picnic tables, before the cafés, in the gardens and by the doors
  seats(x, z, r) {
    const S = this.sat ||= { x: Infinity, z: 0, at: 0, L: [] }, now = performance.now(); if (Math.hypot(S.x - x, S.z - z) < 12 && now - S.at < 2000) return S.L; S.x = x; S.z = z; S.at = now;
    const near = (s) => Math.hypot(s.x - x, s.z - z) < r + 12; return (S.L = [...(this.wayside ? this.wayside.seats || [] : []), ...this.bases.seats(x, z, r + 12), ...this.gardens.seats(x, z, Math.min(r, 90))].filter(near));
  }
  // the camps' fire rings within r of (x, z)
  fireRings(x, z, r) { const out = []; if (this.wayside) for (const a of this.wayside.near(x, z, r)) if (a.kind === 'fire') out.push({ x: a.spot.x, z: a.spot.z, id: a.id }); return out; }
  // truthy when the rider runs into a trunk, or 'wall' for a building
  treeHit(x, y, z) {
    if (this.buildings && this.buildings.hit(x, y, z)) return 'wall';
    if (this.street && this.street.hit(x, y, z)) return 'car'; if (this.street && this.street.traffic.hit(x, y, z)) return 'moving car'; const c = this.street && this.street.post(x, y, z); if (c) return c.what || 'pole';
    const o = this.lanes && this.lanes.hit(x, y, z) || this.bases && this.bases.hit(x, y, z) || this.gardens && this.gardens.hit(x, y, z) || this.courts && this.courts.hit(x, y, z) || this.graves && this.graves.hit(x, y, z) || this.wayside && this.wayside.hit(x, y, z) || this.rail && this.rail.hit(x, y, z) || this.boats && this.boats.hit(x, y, z) || this.golf && this.golf.hit(x, y, z) || this.hay && this.hay.hit(x, y, z) || this.groves && this.groves.hit(x, y, z); if (o) return o;
    const cx = Math.floor(x / 8), cz = Math.floor(z / 8);
    for (let src = 0; src < 2; src++) {
      const a = src ? this.forest && this.forest.cell(cx, cz) : this.treeGrid.get(cx * 73856093 ^ cz * 19349663);
      if (!a) continue;
      for (let i = 0; i < a.length; i += 4) {
        const dx = x - a[i], dz = z - a[i + 1];
        if (dx * dx + dz * dz < 0.36 * a[i + 3] * a[i + 3] && y < a[i + 2] + SPRUCE.TOP * 0.95 * a[i + 3]) return true;
      }
    }
    return false;
  }

  // a trunk or a wall in the way of something r thick at (x, y, z), moving by (vx, vz): which way is out of it, and how deep in
  // it is (src/fall.js). Its real bark, where treeHit leaves room for a rider
  trunk(x, y, z, r, vx = 0, vz = 0) {
    if (this.buildings && this.buildings.hit(x, y, z) || this.street && (this.street.hit(x, y, z) || this.street.traffic.hit(x, y, z))) { const L = Math.hypot(vx, vz); return L > 0.05 ? { x: -vx / L, z: -vz / L, deep: L / 60 } : null; }
    const c = this.street && this.street.post(x, y, z, r); if (c) { const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz); return d > 1e-3 ? { x: dx / d, z: dz / d, deep: c.r + r - d } : { x: 1, z: 0, deep: r }; }
    const cx = Math.floor(x / 8), cz = Math.floor(z / 8);
    for (let src = 0; src < 2; src++) {
      const a = src ? this.forest && this.forest.cell(cx, cz) : this.treeGrid.get(cx * 73856093 ^ cz * 19349663);
      for (let i = 0; a && i < a.length; i += 4) {
        const dx = x - a[i], dz = z - a[i + 1], R = SPRUCE.TRUNK * a[i + 3] + r, d = Math.hypot(dx, dz);
        if (d < R && y < a[i + 2] + SPRUCE.TOP * 0.95 * a[i + 3]) return d > 1e-3 ? { x: dx / d, z: dz / d, deep: R - d } : { x: 1, z: 0, deep: R };
      }
    }
    return null;
  }

  // is a tree's foot within r of (x, z)?
  trunkNear(x, z, r) {
    for (const src of [0, 1]) for (let i = Math.floor((x - r) / 8); i <= Math.floor((x + r) / 8); i++) for (let j = Math.floor((z - r) / 8); j <= Math.floor((z + r) / 8); j++) {
      const a = src ? this.forest && this.forest.cell(i, j) : this.treeGrid.get(i * 73856093 ^ j * 19349663);
      for (let k = 0; a && k < a.length; k += 4) if (Math.hypot(a[k] - x, a[k + 1] - z) < r) return true;
    }
    return false;
  }

  // ---- streaming ----
  ringParams(ring) {
    const q = this.q, i = Math.min(ring, 3);
    return { seg: q.seg[i], k: q.img[i] };
  }
  // tennis courts, football pitches and playgrounds, where the map has them and nothing of it or of the trails crosses them: src/courts.js, which comes once there are any
  // on the map here, so that nobody waits for it before riding
  async laidCourts(tiles) {
    if (!tiles.some((l) => l.landuse)) return null; let M; try { M = await Promise.race([import('./courts.js'), new Promise((r) => setTimeout(r, 4000))]); } catch { /* none, then */ } if (!M || this.disposed) return null;   // (nor do the houses and the lakes)
    this.courts ||= new M.Courts(this.root, {
      region: this.gardens.o.region, ground: (x, z) => (this.terrain.has(x, z) ? this.terrain.ground(x, z) : null), snow: () => WET[3] > 0.5,
      free: (x, z) => { const q = this.roads.index && this.roads.index.at(x, z, 0.1); if (q && !q.yard || Math.hypot(x, z) < 6 || this.buildings.inside(x, z) || this.nearLift(x, z, 2) || this.tableNear(x, z, 0.5) || this.water.wet(x, z) || this.water.creeks.near(x, z, 0.4)) return false; const n = this.index.nearest(x, z, 6, (t) => t.kind !== 'run'); return !(n && n.dist < n.trail.width / 2 + 0.8); },
    });
    this.courts.setQuality(this.pave.q); const out = { grounds: [], sports: [] };
    for (const l of tiles) { const g = M.courtsFromTile(l, l.at.z, l.at.x, l.at.y, this.frame); out.grounds.push(...g.grounds); out.sports.push(...g.sports); }
    return out;
  }
  // graveyards, where the map has them: src/graves.js, which comes once there is one
  async laidGraves(tiles) {
    if (!tiles.some((l) => l.landuse && l.landuse.features.some((f) => f.tags.class === 'cemetery'))) return null; let M; try { M = await Promise.race([import('./graves.js'), new Promise((r) => setTimeout(r, 4000))]); } catch { /* none, then */ } if (!M || this.disposed) return null;
    this.graves ||= new M.Graves(this.root, {
      region: this.gardens.o.region, mat: this.buildings.mat, ground: (x, z) => (this.terrain.has(x, z) ? this.terrain.ground(x, z) : null), snow: () => WET[3] > 0.5,
      free: (x, z, r) => { const n = this.index.nearest(x, z, r + 5, (t) => t.kind !== 'run'); return !(n && n.dist < n.trail.width / 2 + r + 0.2) && Math.hypot(x, z) > 7 && !this.nearLift(x, z, r + 1) && !this.liftFoot(x, z, 12) && !this.roads.mapped(x, z, r * 0.6) && ![[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([p, q]) => this.buildings.inside(x + p, z + q)) && !this.water.wet(x, z) && !this.water.creeks.near(x, z, r) && !(this.features && this.features.height(x, z) > 0.02); },
    });
    this.graves.setQuality(this.pave.q); return tiles.flatMap((l) => M.gravesFromTile(l, l.at.z, l.at.x, l.at.y, this.frame));
  }
  // the piers these map tiles have, once one does: src/jetty.js plans them when the water is known (standPiers)
  async laidPiers(tiles) {
    if (!tiles.some((l) => l.transportation && l.transportation.features.some((f) => f.tags.class === 'pier'))) return null; let M; try { M = await Promise.race([import('./jetty.js'), new Promise((r) => setTimeout(r, 4000))]); } catch { /* none, then */ } if (!M || this.disposed) return null;
    return { M, got: tiles.flatMap((l) => M.piersFromTile(l, l.at.z, l.at.x, l.at.y, this.frame)) };
  }
  standPiers({ M, got }) {
    const water = (x, z) => { const p = this.water.index && this.water.index.at(x, z); return p && p.flat && p.cls !== 'swimming_pool' ? p : null; }, own = this.mapped ||= mappedOf(this.trails, this.spans);
    this.piers = M.planJetties(got, water, (x, z) => own.some((b) => under(b, x, z, 1))); if (!this.piers.length) return;
    this.boats ||= new M.Boats(this.root, { water, ground: (x, z) => (this.terrain.has(x, z) ? this.terrain.base(x, z) : null), ice: () => WET[3] > ICE.BEARS }); this.boats.setQuality(this.pave.q); this.boats.set(this.piers);
  }
  // the golf course of a featured park that has one: src/golf.js
  async laidGolf(spot) {
    if (!spot || !golfAt(spot)) return;
    try {
      const [M, raw] = await Promise.race([Promise.all([import('./golf.js'), fetchTimeout(`data/golf/${spot}.json`, {}, 4000).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.json(); })]), new Promise((_, no) => setTimeout(() => no(new Error('late')), 4000))]);
      if (this.disposed || this.golf) return; const course = new M.Course(M.readCourse(raw, this.frame));
      this.golf = new M.Golf(this.root, { ground: (x, z) => (this.terrain.has(x, z) ? this.terrain.ground(x, z) : null), snow: () => WET[3] > 0.5, room: (x, z) => { const n = this.index.nearest(x, z, 6, (t) => t.kind !== 'run'); return n ? n.dist - n.trail.width / 2 : 9; },
        free: (x, z, r) => { const n = this.index.nearest(x, z, r + 4, (t) => t.kind !== 'run'); return !(n && n.dist < n.trail.width / 2 + r) && !this.nearLift(x, z, r + 1) && !this.roads.mapped(x, z, r) && !this.buildings.inside(x, z) && !this.water.wet(x, z) && !this.water.creeks.near(x, z, r) && !(this.features && this.features.height(x, z) > 0.02); } });
      this.golf.setQuality(this.pave.q); this.golf.set(course); if (this.onWater) this.onWater();   // (what was planted there already goes)
    } catch { /* the photo has it */ }
  }
  // the olive groves and vineyards of a featured park that has some: src/grove.js. Before the trees are planted, if it can be
  async laidGroves(spot) {
    if (!grovesAt(spot)) return;
    try {
      const [M, raw] = await Promise.race([Promise.all([import('./grove.js'), fetchTimeout(`data/groves/${spot}.json`, {}, 4000).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.json(); })]), new Promise((_, no) => setTimeout(() => no(new Error('late')), 4000))]); if (this.disposed || this.groves) return;
      this.groves = new M.Groves(this.root, { ground: (x, z) => (this.terrain.has(x, z) ? this.terrain.ground(x, z) : null), mat: this.buildings.mat, season: () => (WET[3] > 0.5 ? 'winter' : this.fall ? 'fall' : ''),
        free: (x, z, r) => { const n = this.index.nearest(x, z, r + 4, (t) => t.kind !== 'run'); return !(n && n.dist < n.trail.width / 2 + r) && Math.hypot(x, z) > 7 && !this.nearLift(x, z, r + 2) && !this.liftFoot(x, z, 10) && !this.roads.mapped(x, z, r) && !this.buildings.inside(x, z) && this.buildings.yard(x, z) < 1 && !this.water.wet(x, z) && !this.water.creeks.near(x, z, r) && !(this.features && this.features.height(x, z) > 0.02); } });
      this.groves.setQuality(this.pave.q); this.groves.set(M.readGroves(raw, this.frame)); this.inWall = M.inWall; this.olive = M.GROVE; this.replantGroves();
    } catch { /* woods, then */ }
  }
  // the woods that stand there already make way
  replantGroves() { for (const t of this.tiles.values()) if (t.treeRaw) this.plantSoon(t, t.treeRaw); if (this.forest) this.forest.reset(); if (this.onWater) this.onWater(); }
  // the steam vents, hot springs and geysers of a featured park that has some: src/steam.js, in the same way
  async laidSteam(spot) {
    if (!steamAt(spot) && !this.lava) return;
    try {
      const [M, raw] = await Promise.all([import('./steam.js'), this.lava ? null : fetchTimeout(`data/steam/${spot}.json`, {}, 9000).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.json(); })]); if (this.disposed || this.steam) return;
      const off = (x, z, r) => { let q = [x, z]; for (let k = 0; k < 3; k++) { const n = this.index.nearest(q[0], q[1], 14, (t) => t.kind !== 'run'); const was = q; q = M.besides(q[0], q[1], r, n && { dist: n.dist, x: n.x, z: n.z, half: n.trail.width / 2 }); if (q[0] === was[0] && q[1] === was[1]) break; } return q; };
      this.steam = new M.Steam(this.root, { ground: (x, z) => (this.terrain.has(x, z) ? this.terrain.ground(x, z) : null) }); this.steam.setQuality(this.pave.q); this.steam.set(raw ? M.readSteam(raw, this.frame, off) : funVents(this.fun).map((v) => { const [x, z] = off(v.x, v.z, v.r); return { ...v, x, z }; })); if (this.onWater) this.onWater();   // (nothing grows on them)
    } catch { /* a cold hill, then */ }
  }
  // reeds in the shallows, once the map turns out to have a lake: src/reeds.js
  async growReeds() {
    if (!this.water.polys.some((p) => p.flat && p.cls !== 'ocean' && p.cls !== 'swimming_pool')) return; this.reedy = true;
    try {
      const M = await import('./reeds.js'); if (this.disposed) return; const road = (x, z) => !!this.roads.index && !!this.roads.index.at(x, z, 1);
      this.reeds = new M.Reeds(this.root, { lakes: () => this.water.polys, ground: (x, z) => (this.terrain.has(x, z) ? this.terrain.ground(x, z) : null), wet: (x, z) => this.water.wet(x, z), leafy: (x, z, y) => this.leafyAt(x, z, y) || 0,
        free: (x, z) => { const n = this.index.nearest(x, z, 6, (t) => t.kind !== 'run'); return !(n && n.dist < n.trail.width / 2 + 1.2) && !road(x, z) && !this.bridges.on(x, z, 1.2) && !this.nearLift(x, z, 3) && !(this.rail && this.rail.on(x, z, 1.5)) && !(this.features && this.features.height(x, z) > 0.02); } });
      this.reeds.setQuality(this.plants);
    } catch { /* an open shore, then */ }
  }
  // the hay meadows beside the trails of a featured park that has some: src/hay.js. Nothing waits for them
  async laidHay(spot) {
    if (!spot || !hayAt(spot)) return;
    try {
      const [M, raw] = await Promise.all([import('./hay.js'), fetchTimeout(`data/hay/${spot}.json`, {}, 9000).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.json(); })]); if (this.disposed || this.hay) return;
      this.hay = new M.Hay(this.root, { look: M.lookOf(placeAt(this.frame.lat0, this.frame.lon0).name, this.frame.lon0), ground: (x, z) => (this.terrain.has(x, z) ? this.terrain.ground(x, z) : null), snow: () => WET[3] > 0.2, wood: (x, z) => this.canopyAt(x, z),
        free: (x, z, r) => { const n = this.index.nearest(x, z, r + 5, (t) => t.kind !== 'run'); return !(n && n.dist < n.trail.width / 2 + r + M.HAY.ROOM - 0.9) && Math.hypot(x, z) > 9 && !this.nearLift(x, z, r + 3) && !this.liftFoot(x, z, 14) && !this.roads.mapped(x, z, r + 0.6) && !this.buildings.inside(x, z) && this.buildings.yard(x, z) < 1 && !this.water.wet(x, z) && !this.water.creeks.near(x, z, r) && !(this.golf && this.golf.on(x, z, 4)) && !(this.courts && this.courts.on(x, z, 2)) && !(this.wayside && this.wayside.on(x, z, r)) && !(this.rail && this.rail.on(x, z, r + 1)) && !(this.features && this.features.height(x, z) > 0.02); } });
      this.hay.setQuality(this.pave.q); this.hay.set(M.readHay(raw, this.frame)); if (this.onWater) this.onWater();   // (the grass there is short)
    } catch { /* a meadow, then */ }
  }
  // signposts, bus stops, viewpoints and so on, where the map has them: src/wayside.js, which comes the same way
  async stoodWayside(tiles) {
    if (!tiles.length) return null; let M; try { M = await Promise.race([import('./wayside.js'), new Promise((r) => setTimeout(r, 4000))]); } catch { /* none, then */ } if (!M || this.disposed) return null;
    const land = M.landOf(this.frame.lat0, this.frame.lon0), other = (t) => t.kind !== 'run';
    this.wayside ||= new M.Wayside(this.root, {
      vans: (l) => this.street.host(l), land, alps: ['swiss', 'austria', 'france', 'italy', 'germany'].includes(land), place: '', snow: () => WET[3] > 0.5, ground: (x, z) => (this.terrain.has(x, z) ? this.terrain.ground(x, z) : null), trails: () => this.trails.filter((t) => t.kind === 'mtb' || t.kind === 'track').map((t) => ({ pts: t.pts, kind: t.kind, colour: t.kind === 'mtb' ? (DIFF[t.diff] || UNRATED).color : '#b9ad92' })),
      map: () => ({ lakes: this.water.polys.map((p) => p.outer), roads: this.roads.list.filter((r) => !r.yard), houses: this.buildings.list.map((b) => b.outer[0]) }),
      free: (x, z, r) => {
        const n = this.index.nearest(x, z, r + 5, other); if (n && n.dist < n.trail.width / 2 + r + 0.3 || Math.hypot(x, z) < 7 || this.nearLift(x, z, r + 1.5) || this.liftFoot(x, z, 12) || this.tableNear(x, z, r + 1) || this.courts && this.courts.on(x, z, r) || this.rail && this.rail.on(x, z, r) || this.water.creeks.near(x, z, r)) return false;
        for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (this.roads.mapped(x + a, z + b, 0.25) || this.buildings.inside(x + a, z + b) || this.water.wet(x + a, z + b)) return false; return !(this.features && this.features.height(x, z) > 0.02);
      },
      // the road or the trail a gate at (x, z) stands across: { x, z: its middle there, dx, dz: the way it goes, w: m wide }, or null
      across: (x, z) => {
        let b = null, d = 3; const try3 = (ax, az, bx, bz, w) => { const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < 0.01) return; const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (L * L))), X = ax + dx * t, Z = az + dz * t, l = Math.hypot(X - x, Z - z); if (l < d - (b ? 0.3 : 0)) { d = l; b = { x: X, z: Z, dx: dx / L, dz: dz / L, w }; } };
        for (const r of this.roads.index ? this.roads.index.near(x, z, 4) : []) if (!r.bridge) for (let i = 1; i < r.pts.length; i++) try3(...r.pts[i - 1], ...r.pts[i], r.w);
        const n = this.index.nearest(x, z, 4, other); if (n) for (let i = 1; i < n.trail.pts.length; i++) { const p = n.trail.pts[i - 1], q = n.trail.pts[i]; try3(p.x, p.z, q.x, q.z, n.trail.width + 0.6); } return !b || Math.hypot(b.x, b.z) < 9 || this.features && this.features.height(b.x, b.z) > 0.02 || this.tableNear(b.x, b.z, 2) || this.buildings.inside(b.x, b.z) ? null : b;
      },
      // the way to the road (a bus stop's, a village's) or to the trail it stands by, whichever is nearer
      toward: (x, z) => {
        let b = null, d = 24; const try2 = (ax, az, bx, bz, w) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), ex = ax + dx * t - x, ez = az + dz * t - z, l = Math.hypot(ex, ez); if (l - w < d && l > 0.05) { d = l - w; b = [ex / l, ez / l]; } };
        for (const r of this.roads.index ? this.roads.index.near(x, z, 24) : []) if (!r.yard) for (let i = 1; i < r.pts.length; i++) try2(...r.pts[i - 1], ...r.pts[i], r.w / 2);
        const n = this.index.nearest(x, z, 24, other); if (n) for (let i = 1; i < n.trail.pts.length; i++) { const p = n.trail.pts[i - 1], q = n.trail.pts[i]; try2(p.x, p.z, q.x, q.z, n.trail.width / 2); } return b;
      },
    });
    this.wayside.setQuality(this.pave.q); return tiles.flatMap((l) => M.waysideFromTile(l, l.at.z, l.at.x, l.at.y, this.frame));
  }
  // railways with their trains, where the map has them: src/railway.js, which comes the same way
  async laidRails(tiles) {
    if (!tiles.some((l) => l.transportation && l.transportation.features.some((f) => f.tags.class === 'rail'))) return null; let M, W; try { [M, W] = await Promise.race([Promise.all([import('./railway.js'), import('./wayside.js')]), new Promise((r) => setTimeout(() => r([]), 4000))]); } catch { /* none, then */ } if (!M || this.disposed) return null;
    const got = tiles.flatMap((l) => M.railsFromTile(l, l.at.z, l.at.x, l.at.y, this.frame)); if (!got.length) return null;
    this.rail ||= new M.Railway(this.root, {
      land: W.landOf(this.frame.lat0, this.frame.lon0), left: leftHand(this.frame.lat0, this.frame.lon0), soil: SOIL_U, ground: (x, z) => (this.terrain.has(x, z) ? this.terrain.ground(x, z) : null), far: (x, z) => this.drawnGround(x, z), tint: (x, z) => this.coverAt(x, z),
      road: (x, z) => { const r = this.roads.index && this.roads.index.at(x, z, 0.4); return !!r && !r.yard && !r.bridge; }, trail: (x, z) => { const n = this.index.nearest(x, z, 5, (t) => t.kind !== 'run'); return !!n && n.dist < n.trail.width / 2 + 0.6; },
    });
    this.rail.setQuality(this.pave.q); return got;
  }
  // what the signposts may tell of: summits, villages and lakes, the lifts and the trails, each where it begins
  tellSigns() {
    if (!this.wayside) return; const seen = new Set(), own = (list, kind) => list.filter((t) => t.name && t.pts.length && !seen.has(t.name) && seen.add(t.name)).map((t) => ({ name: t.name, x: t.pts[0].x, z: t.pts[0].z, kind }));
    const near = (this.named || []).filter((p) => p.kind === 'place').sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0]; this.wayside.o.place = near ? near.name : '';
    this.wayside.tell([...(this.named || []), ...own(this.lifts.filter((l) => l.rideable), 'lift'), ...own(this.trails.filter((t) => t.kind === 'mtb'), 'trail')]);
  }
  // Lakes, rivers, creeks and buildings around (lat, lon) from OpenFreeMap's vector tiles; quietly nothing if
  // they fail.
  async loadWater(lat, lon, radius = 3000, spot = null) {
    const golf = this.laidGolf(spot), groves = this.laidGroves(spot);   // (its own file: it is there without the map's servers too)
    if (hayAt(spot)) setTimeout(() => this.laidHay(spot), HAY_LATE); if (steamAt(spot) || this.lava) setTimeout(() => this.laidSteam(spot), HAY_LATE);
    try {
      const tpl = this.fun ? '' : await again(tileTemplate), polys = [], lines = [], houses = [], roads = [], trades = [], want = new Set(['water', 'waterway', 'building', 'transportation', 'poi', 'landuse']), ground = [];
      const got = await Promise.all((this.fun ? [] : waterTiles(lat, lon, radius)).map(async (t) => {
        try {
          const buf = await again(() => bytesOf(tpl.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y)));
          if (!buf || this.disposed) return;
          const layers = decodeTile(new Uint8Array(buf), want), w = waterFromTile(layers, t.z, t.x, t.y, this.frame);
          return { w, houses: buildingsFromTile(layers, t.z, t.x, t.y, this.frame), roads: roadsFromTile(layers, t.z, t.x, t.y, this.frame), trades: tradesFromTile(layers, t.z, t.x, t.y, this.frame), layers: { landuse: layers.landuse, poi: layers.poi, transportation: layers.transportation, at: t } };
        } catch { /* one tile missing: the rest still shows */ }
      }));
      // (in the tiles' order, not in the one they came in: roads get their number by it, and what stands along them goes by that number)
      for (const g of got) if (g) { polys.push(...g.w.polys); lines.push(...g.w.lines); houses.push(...g.houses); roads.push(...g.roads); trades.push(...g.trades); ground.push(g.layers); }
      const [courts, wayside, rails, graves, piers] = await Promise.all([this.laidCourts(ground), this.stoodWayside(ground), this.laidRails(ground), this.laidGraves(ground), this.laidPiers(ground), loadClimate(), golf, groves]);
      if (this.disposed) return;
      this.water.set({ polys, lines }); this.houses = untangle(houses); this.setHouses(); ROAD_U.yellow.value = yellowLines(lon) ? 1 : 0; this.roads.set(roads); this.waterEpoch = -1;
      this.trades = trades; if (trades.length && this.buildings.index) { this.openShops(); this.setTables(); }
      PAVE_U.slabs.value = yellowLines(lon) || lat < 0 ? 1 : 0; this.pave.set(this.buildings.list); if (this.graves) this.graves.set(graves); this.gardens.set(this.buildings.list); if (this.courts) this.courts.set(courts); if (this.rail) this.rail.set(rails); if (this.wayside) { this.wayside.set(wayside); this.tellSigns(); } if (this.hay) this.hay.set(); this.banks.set();
      if (roads.length) growTar(this.loader);
      if (piers) this.standPiers(piers);
      if (this.detail) this.planCrossings(true);   // (the map was quicker than the trails: then setArea does it)
      // what was planted before the water was known comes out of the lakes
      for (const t of this.tiles.values()) if (t.treeRaw) this.plantSoon(t, t.treeRaw);
      for (const t of this.tiles.values()) if (t.spires) this.standSpires(t, t.spireRaw);
      if (this.forest) this.forest.reset();
      if (this.crags) this.crags.reset();
      this.laid = true; if (this.lanes) this.lanes.stand(); this.fordSoon(); this.onWater && this.onWater();
    } catch { /* no tiles service: no water */ }
  }
  // The benches with the best views (src/lookout.js), a little a frame, once the houses and the far land are in: the map's own by a trail, and the best places the land
  // has. looks: [{ x, z, y, dx, dz, name }], on every machine the same
  lookSome() {
    const B = this.bstore, W = this.wayside, far = this.lookFar ||= (x, z) => (B.has(x, z) ? B.ground(x, z) : null);
    if (!this.lookJob) {
      const own = []; for (const a of W.list) if (a.kind === 'view' && own.length < 8 && this.index.nearest(a.x, a.z, VIEWS.TRAIL, (t) => t.kind === 'mtb') && W.stands(a)) { const v = viewFrom(a.spot.x, a.spot.z, far); if (v && v.score > VIEWS.LEAST * 0.7 && own.every((o) => Math.hypot(o.x - a.spot.x, o.z - a.spot.z) > VIEWS.APART / 3)) own.push({ score: v.score, x: a.spot.x, z: a.spot.z, dx: v.dx, dz: v.dz, id: a.id, name: a.name }); }
      const stands = (o) => { const a = { ...o, kind: 'view' }; if (!W.stands(a)) return false; o.x = a.spot.x; o.z = a.spot.z; return !beforeBench(o).some(([x, z]) => this.buildings.inside(x, z)); };
      this.lookOwn = own; this.lookJob = lookouts(this.lookRoutes, far, { taken: own, n: VIEWS.N - Math.min(3, own.length), ok: stands });
    }
    const t0 = performance.now(); let s; do s = this.lookJob.next(); while (!s.done && performance.now() - t0 < 0.8); if (!s.done) return;
    for (const o of this.lookOwn) for (const L of [W.raw, W.list]) for (const a of L) if (a.id === o.id && a.kind === 'view') a.way = [o.dx, o.dz];
    this.looks = [...this.lookOwn, ...s.value].map((o) => ({ ...o, eye: far(o.x, o.z) + VIEWS.EYE })); W.add(s.value.map((o) => ({ kind: 'view', x: o.x, z: o.z, id: o.id, name: '', way: [o.dx, o.dz] })));
    const [R] = VIEWS.CUT, by = (b) => this.looks.some((o) => rectDist(b, o.x, o.z) < R); for (const t of this.tiles.values()) if (t.treeRaw && by(t.bounds || (t.bounds = this.tileBounds(t)))) this.plantSoon(t, t.treeRaw);
    const F = this.focus; if (this.forest && F && this.looks.some((o) => Math.hypot(o.x - F.x, o.z - F.z) < 500)) this.forest.reset(); this.onLooks && this.onLooks();
  }
  // one of them, once its own ground is in, fine as it is ridden: a knoll the far land does not know may stand before it, so it looks the best way it has from there
  lookFine() {
    if (this.lookEpoch === this.terrain.epoch) return; this.lookEpoch = this.terrain.epoch; const T = this.terrain, h = (x, z) => (T.has(x, z) ? T.ground(x, z) : this.lookFar(x, z));
    for (const o of this.looks) {
      if (o.fine || ![[0, 0], [200, 0], [-200, 0], [0, 200], [0, -200]].every(([a, b]) => T.has(o.x + a, o.z + b))) continue; o.fine = true; const v = viewFrom(o.x, o.z, h); o.eye = T.ground(o.x, o.z) + VIEWS.EYE; if (!v || v.dx * o.dx + v.dz * o.dz > 0.97) continue;
      o.dx = v.dx; o.dz = v.dz; for (const L of [this.wayside.raw, this.wayside.list]) for (const a of L) if (a.id === o.id && a.kind === 'view') { a.way = [o.dx, o.dz]; a.seen = undefined; } this.wayside.clear();
      for (const t of this.tiles.values()) if (t.treeRaw && rectDist(t.bounds || (t.bounds = this.tileBounds(t)), o.x, o.z) < VIEWS.CUT[0]) this.plantSoon(t, t.treeRaw); const F = this.focus; if (this.forest && F && Math.hypot(o.x - F.x, o.z - F.z) < 500) this.forest.reset();
    }
  }
  inView(x, z) { return !!this.looks && shutsView(this.looks, x, z, this.terrain.ground(x, z)); }
  // named summits around the park (for the skyline labels); [] when the tiles service is down
  async loadPeaks(lat, lon) {
    if (this.fun) return [];
    try { const p = await loadPeaks(lat, lon, this.frame, { template: tileTemplate, fetch: (u) => again(() => fetchTimeout(u, {}, 15000).then((r) => { if (r.status >= 500 || r.status === 429) throw new Error(`${r.status}`); return r; })), decode: decodeTile, radius: this.q.far ? PEAKS.RADIUS_FAR : PEAKS.RADIUS }); if (this.disposed) return []; this.named = p; this.tellSigns(); return p; }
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
  // the trails' dirt takes the colour of the bare ground in the tiles round the rider (src/soil.js): straight away when the
  // first photos land, eased from then on
  tickSoil(dt, x, z) {
    if ((this.bumpT = (this.bumpT || 0) + dt) > 1) { this.bumpT = 0; this.tickBumps(); }
    const c = this.center; if (!c) return;
    if (!this.soilWant || this.soilWant.c !== c) {
      const sums = []; for (const t of this.tiles.values()) if (t.soil && Math.max(Math.abs(t.tx - c.tx), Math.abs(t.ty - c.ty)) <= 1) sums.push(t.soil);
      if (!sums.length) return;
      const dry = juniperShare(this.dryAt(x, z)), least = this.redLand(), red = redRock(sums, dry, least); this.soilWant = { c, red, k: this.fun && this.fun.soil ? this.fun.soil.map((v, i) => v / SOIL.REF[i]) : dirtTint(sums, dry, least, this.fun || least ? null : earthOf(this.frame.lat0 - z / this.frame.kz, this.frame.lon0 + x / this.frame.kx, dry)), earth: earthHue(red) };
      // (patches are told against it: another dirt round about, and all of them are gone over again)
      const k = this.soilWant.k; if (!this.tintK || k.some((v, i) => Math.abs(v / this.tintK[i] - 1) > 0.04)) { this.tintK = k; this.toTint ||= new Set(); for (const ch of this.pieces()) for (const g of ch.geo) if (g) { if (g.rib) this.toTint.add(g.rib); if (g.feat) this.toTint.add(g.feat); } }
    }
    if (this.toTint && this.toTint.size) { const t0 = performance.now(), ms = this.waited ? 20 : 0.6; for (const g of this.toTint) { this.toTint.delete(g); this.tintSoon(g); if (performance.now() - t0 > ms) break; } }
    if (this.soilSeen) { easeSoil(this.soilWant.k, dt); easeSoil(this.soilWant.earth, dt, EARTH_U.value); } else { SOIL_U.value.set(this.soilWant.k); EARTH_U.value.set(this.soilWant.earth); this.soilSeen = true; }
  }
  // what is built while you ride gets some ms of every frame. On a phone that draws few frames, that many times a second would be next to
  // nothing (62 stretches of trail took minutes at one frame a second): there it gets this share of the time instead
  // ms this piece of work may take now. Everything built while riding (houses, roads, trails, ground, trees, boulders) pays out of one purse a
  // frame: each on its own had been modest, but in the first seconds, with all of them at it, a frame took three times as long as later on
  slice(ms) {
    const want = Math.max(ms, Math.min(SLICE.MOST, this.frameMs * SLICE.SHARE)); if (this.began === undefined || this.waited || this.dressBudget > 3) return want;   // (behind the loading screen it is what is waited for)
    return Math.min(want, Math.max(SLICE.LEAST, Math.max(SLICE.PURSE, Math.min(SLICE.ALL, this.frameMs * SLICE.OF)) - (performance.now() - this.began)));
  }
  // how long a frame takes here, of late (slice goes by it). By the middle one of the last three: one that stuck is no slow machine. It had counted in full, so for
  // a second after every hitch the frames were given three times the building work, and the next hitch was made of that
  tookFrame(ms) {
    const [a, b] = this.took || [ms, ms]; this.took = [b, ms]; this.frameMs += (Math.min(1000, Math.max(Math.min(a, b), Math.min(Math.max(a, b), ms))) - this.frameMs) * 0.1;
  }
  update(x, z) {
    if (this.disposed) return;
    { const now = this.began = performance.now(); if (this.lastUp) this.tookFrame(now - this.lastUp); this.lastUp = now; }
    if (!(this.floorIn-- > 0) && this.leafyAt) { this.floorIn = 20; floorOf((a, b) => this.leafyAt(a, b, this.ground(a, b) || 0) || 0, x, z, this.kin === 'gum'); }
    { const dry = this.strawAt(x, z); meadowHue(dry, MEADOW_U.value); TURF_U.value = MOSS_U.value = 1 - dry; this.redLand(); setSlabs(this.slabs); SLAB_FACE.value = this.slabs && this.slabs.kind === 'sand' ? slickTexture() : rockTexture(); }
    const soilT = performance.now(); this.tickSoil(Math.min(0.1, (soilT - (this.soilAt || soilT)) / 1000), x, z); this.soilAt = soilT;
    if (this.toFord && this.toFord.size) { const [g] = this.toFord; this.toFord.delete(g); this.ford(g); }
    // water: (re)built when its data arrives and whenever terrain tiles change while some of it still waits
    this.water.update(this.scene.fog && this.scene.fog.color);
    const g = this.groundOrNull ||= (wx, wz) => (this.terrain.has(wx, wz) ? this.terrain.ground(wx, wz) : null);
    bedrock.update(x, z, g, this.photoAt ||= (wx, wz) => this.coverAt(wx, wz) || this.tintAt(wx, wz) || null, this.rockWays(), this.loamHere ||= (wx, wz) => this.loamAt(wx, wz));
    this.water.follow(x, z, g, this.terrain.epoch);
    this.water.look(x, z, (wx, wz) => this.shadeHeight(wx, wz), this.shadeEpoch());   // what stands round the lake
    if (!this.toDig.size) this.water.shallows(x, z, this.terrain);
    if ((this.water.dirty || this.buildings.dirty || this.bridges.pending > 0 || this.roads.pending > 0) && this.terrain.epoch !== this.waterEpoch) {
      this.waterEpoch = this.terrain.epoch;
      if (this.water.dirty) this.dig(this.water.build((wx, wz) => (this.terrain.has(wx, wz) ? this.terrain.ground(wx, wz) : this.coming(wx, wz) ? undefined : null)));
      this.bridges.touch(); this.roads.touch();
      this.buildings.touch();
    }
    this.digSome(); if (!this.looks && this.laid && this.wayside && this.lookRoutes && this.lookRoutes.length && this.bstore.tiles.size > 8) this.lookSome(); else if (this.looks) this.lookFine();
    // one of buildings / bridges / roads builds a few ms a frame: big villages never stall
    // (once the lakes round about are dug: they stand by them)
    // (and turn about with the trails: a frame has one or the other)
    this.turn = !this.turn; const dress = !!this.dressWant && !this.waited && this.turn;
    // The nearest of each first; bridges, then the roads round about you (they lie on the decks), and only then the houses
    const byRoad = nearFirst(this.roads.queue, x, z, (c) => [c.x, c.z]) < ROAD.CHUNK; nearFirst(this.buildings.queue, x, z, (c) => [Math.max(c.box[0], Math.min(c.box[1], x)), Math.max(c.box[2], Math.min(c.box[3], z))]);
    this.bridges.from ||= { x, z }; if (!this.waited) this.bridges.rest();
    if (this.toDig.size || dress) { /* next frame */ }
    else if (this.bridges.dirty) this.bridges.build(this.baseOrNull ||= (wx, wz) => (this.terrain.has(wx, wz) ? this.terrain.base(wx, wz) : null), g, this.slice(BUILD_MS), this.waited);
    else if (this.roads.dirty && (byRoad || !this.buildings.queue.length)) this.roads.build(g, this.slice(BUILD_MS));
    else if (this.buildings.queue.length) this.buildings.build(g, this.slice(BUILD_MS));
    else this.buildings.dress.update(x, z, 1.5);
    if (this.lanes) { this.lanes.update(x, z); this.lanes.tick(this.waited ? 8 : 1); } this.bridges.look(x, z); this.roads.update(x, z); this.street.update(x, z); this.pave.update(x, z); this.pave.tick(); if (this.courts) { this.courts.update(x, z); this.courts.tick(); } if (this.graves) { this.graves.update(x, z); this.graves.tick(); } if (this.golf) { this.golf.update(x, z); this.golf.tick(); } if (this.groves) { this.groves.update(x, z); this.groves.tick(); } if (this.hay) { this.hay.update(x, z); this.hay.tick(); } if (this.steam) this.steam.update(x, z); if (this.lavaLake) this.lavaLake.update(x, z); if (this.boats) this.boats.update(x, z, wind.value); if (this.reeds) { this.reeds.update(x, z); this.reeds.tick(); } else if (!this.waited && !this.reedy) this.growReeds(); if (this.wayside) { this.wayside.update(x, z); this.wayside.tick(x, z); } if (this.rail) { this.rail.update(x, z); this.rail.tick(this.waited ? 0.6 : 3); } if (this.roads.index && !this.waited) { this.banks.update(x, z, this.buildings.count); this.banks.tick(); }
    (this.focus ||= { x: 0, z: 0 }).x = x; this.focus.z = z;
    if (this.rootsDue) { this.rootsDue = false; for (const t of this.tiles.values()) if (t.rootsDue) this.rootsSoon(t); }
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
        if (!t) { t = { key, z: Z, tx: w.tx, ty: w.ty, ring: w.ring, state: 'new', seg: 0, k: -1, mesh: null }; this.tiles.set(key, t); }
        t.ring = w.ring;
        const p = this.ringParams(w.ring);
        t.wantSeg = p.seg; t.wantK = p.k;
        if (t.state === 'new') this.requestHeights(t);
        else if (t.state === 'ready') { if (t.seg < t.wantSeg) this.queueBuild(t); if (!t.imgPending && this.wantsImage(t)) this.requestImagery(t, t.k >= 1); }
      }
      for (const key of keep) { const t = this.tiles.get(key); if (t.k < 0) this.firstLook.want(t); }   // (after the heights are asked for: those come first)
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
    // imagery that failed, or that was still on its way when the tile came nearer (once a second is plenty)
    const now = performance.now();
    if (!this.lastImgCheck || now - this.lastImgCheck > 1000) {
      this.lastImgCheck = now;
      this.checkImagery(now);
    }
    if (this.liftsDue && !this.waited) this.raiseLift(x, z);
    this.bases.tick(); this.buildings.boards.tick(); this.eaves.tick();
    if (!this.lastSignCull || now - this.lastSignCull > 500) {
      this.lastSignCull = now;
      { const snow = WET[3] > 0.5; if (this.snowy !== undefined && snow !== this.snowy) this.buildings.dress.renew(this.buildings.list); this.snowy = snow; }   // (the washing comes in: src/outside.js)
      if (!this.waited || !this.signs.list.some((s) => s.mesh)) this.signs.update(x, z);   // (the start's own is there from the first)
      if (!this.waited) this.traps.update(x, z);
      if (!this.waited) this.buildings.boards.update(x, z); this.eaves.update(x, z, this.buildings.count + this.buildings.dress.made); if (this.roads.index) this.bases.update(x, z);
      this.lodDress(x, z); this.featDetail(x, z);
      ranDress = true;
      // adaptive terrain follows the rider: re-mesh a tile once the rider has moved a quarter of the way closer
      // to it (40 m at least), nearest first
      for (const t of this.tiles.values()) {
        if (t.state !== 'ready' || !t.mesh || !t.meshAt || t.building) continue;
        const b = t.bounds || (t.bounds = this.tileBounds(t));
        if (Math.hypot(x - t.meshAt.x, z - t.meshAt.z) > Math.max(40, 0.25 * rectDist(b, x, z))) this.queueBuild(t);
      }
      // trees, per chunk of a tile: full detail near the rider, a light version further out, a spire far away
      for (const t of this.tiles.values()) { this.lodTrees(t, x, z); this.lodSpires(t, x, z); }
    }
    if (this.dressWant && !ranDress && (dress || this.waited || !(this.buildings.queue.length || this.bridges.dirty || this.roads.dirty))) this.lodDress(x, z);
    // build a little each frame: never more than ~5 ms of mesh work
    const t0 = performance.now(), most = this.slice(5);
    this.buildQueue.sort((a, b) => a.ring - b.ring);
    // (behind the loading screen one further off keeps the ground it has: it is laid round the new trails once you ride)
    while (this.buildQueue.length && performance.now() - t0 < most && !(this.waited && this.buildQueue[0].ring > 1 && this.buildQueue[0].mesh)) this.buildTile(this.buildQueue.shift());
    // uploads to the GPU, most wanted first (ground meshes nearest the rider, then imagery, then the backdrop):
    // two a frame while riding, more behind the loading screen
    const nUp = this.dressBudget > 3 ? 8 : 2;
    for (let i = 0; i < nUp && this.uploadQueue.length && (!i || this.slice(3) > 1); i++) { const f = this.nextUpload(); if (!f) break; f(); }
    if (!this.waited && this.detail && this.detail.waiting) { const ms = this.slice(1); if (ms > 0) this.detail.work(performance.now() + ms); }   // (the rocks and roots of the trails further off)
    if (this.forest) this.forest.update(x, z, Math.min(2, this.slice(2)));
    if (this.crags) this.crags.update(x, z, Math.min(1, this.slice(1)));
    if (this.rocks) this.rocks.update(x, z, (px, pz) => this.trailY(px, pz, this.terrain.built(px, pz)), (px, pz) => this.stoneAt(px, pz));
    this.updateHole(); this.began = undefined;
  }
  // a rider's line (x, y, z, yaw, over and over) is made of the ground it runs over; where that is not loaded yet, its heights are fetched and put right in it
  async groundLine(g) {
    const T = this.terrain, S = new Terrain(this.frame, Z), far = [], want = new Map(), at = (i) => [T.px0 + g[i] * T.pxPerM, T.yOf(g[i + 2])];
    for (let i = 0; i < g.length; i += 4) { const [px, py] = at(i); let all = true; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const tx = Math.floor((px + a) / 256), ty = Math.floor((py + b) / 256); if (!T.hasTile(tx, ty)) { all = false; want.set(tileKey(Z, tx, ty), [tx, ty]); } } if (!all) far.push(i); }
    if (!far.length) return g; const near = S.pix.bind(S); S.pix = (x, y) => { const h = T.pix(x, y); if (h === null) return near(x, y); S.lastK = -1; S.lastT = T.lastT; return h; };
    await Promise.all([...want.values()].map(async ([tx, ty]) => { for (let n = 0; n < 3 && !this.disposed; n++) { const q = await this.loader.request({ kind: 'height', z: Z, tx, ty, url: tileUrl(TERRAIN_URL, Z, tx, ty), priority: 3 }); if (q.ok) { S.setTile(tx, ty, q.heights); return; } } }));
    for (const i of far) { const h = S.atPx(...at(i)); if (h != null) g[i + 1] = h; } return g;
  }
  requestHeights(t, check = false) {
    t.state = 'loading'; t.checked = check;
    this.loader.request({ kind: 'height', keep: true, check, z: Z, tx: t.tx, ty: t.ty, url: tileUrl(TERRAIN_URL, Z, t.tx, t.ty), priority: t.ring * 10, urgent: t.ring <= 1, prio: () => t.ring * 10, stillWanted: () => this.tiles.get(t.key) === t })
      .then((r) => {
        if (this.disposed || this.tiles.get(t.key) !== t) return;
        if (!r.ok) { t.state = 'new'; t.fails = (t.fails || 0) + 1; if (t.fails < 4) setTimeout(() => this.tiles.get(t.key) === t && this.requestHeights(t, check), 1500 * t.fails); return; }
        t.mended = r.mended;
        // next to a tile that was one big hole (src/heights.js) the data is often a poor stand-in too, tens of metres off:
        // hold this one against the level above before anyone rides on it
        const by = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => this.tiles.get(tileKey(Z, t.tx + dx, t.ty + dy))).filter(Boolean);
        if (!r.mended && !t.checked && by.some((n) => n.mended === 'all')) { this.requestHeights(t, true); return; }
        if (r.mended === 'all') for (const n of by) if (n.state === 'ready' && !n.mended && !n.checked) this.requestHeights(n, true);
        const put = gradeTile(r.heights, this.frame, Z, t.tx, t.ty, this.lanePoints ||= gradePoints(this.frame)); if (put) this.loader.dig(Z, t.tx, t.ty, put.idx, put.h);   // (a city's lanes: src/city.js)
        this.terrain.setTile(t.tx, t.ty, r.heights); t.dug = null; this.digOut(t);
        t.state = 'ready';
        this.queueBuild(t);
        // neighbours' edges can now match ours
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = this.tiles.get(tileKey(Z, t.tx + dx, t.ty + dy)); if (n && n.mesh) { n.seg = 0; this.queueBuild(n); } }
        if (this.onTile) this.onTile(t);
      });
  }
  // GPU uploads wait here, each with a priority (lower first; ties in arrival order; see UPLOAD)
  // (pri may be a function: a tile's ring changes as the rider moves)
  // the clouds: once you ride (they are 217 KB, and the start does not wait for them)
  growSky() { growDetail(this.loader); growClouds(this.loader, (fn) => this.upload(UPLOAD.image(1), fn)); }
  upload(pri, fn, woods = null) { fn.pri = pri; fn.woods = woods; this.uploadQueue.push(fn); }
  // (woods: a tile whose trees these are. Behind the loading screen those further off than WOODS_AT m wait until you ride; null: nothing but them is left)
  nextUpload() {
    const Q = this.uploadQueue, p = (f) => (typeof f.pri === 'function' ? f.pri() : f.pri), later = (f) => this.waited && f.woods && this.focus && rectDist(f.woods.bounds || (f.woods.bounds = this.tileBounds(f.woods)), this.focus.x, this.focus.z) > WOODS_AT;
    let best = -1, bp = Infinity;
    for (let i = 0; i < Q.length; i++) { const v = p(Q[i]); if (v < bp && !later(Q[i])) { bp = v; best = i; } }
    return best < 0 ? null : Q.splice(best, 1)[0];
  }
  queueBuild(t) { if (!this.buildQueue.includes(t)) this.buildQueue.push(t); }
  buildTile(t) {
    if (this.tiles.get(t.key) !== t || t.state !== 'ready') return;
    const seg = t.wantSeg;
    if (this.loader.worker) {
      // off the main thread: the worker holds its own copy of the heights
      if (t.building) { t.rebuild = true; return; }
      t.building = true;
      const f = this.frame, ver = this.trailsVer;
      const lod = this.meshLod(t, seg);
      this.loader.request({ kind: 'mesh', z: Z, tx: t.tx, ty: t.ty, seg, drop: 0, lod, frame: { lat0: f.lat0, lon0: f.lon0, kx: f.kx, kz: f.kz }, priority: -1 }).then((r) => {
        t.building = false;
        if (this.disposed || this.tiles.get(t.key) !== t || !r.ok) return;
        const first = !t.mesh;
        this.upload(() => UPLOAD.mesh(t.ring, first && !t.mesh), () => { this.applyGeometry(t, gridGeometry(r), seg); t.laidVer = ver; });
        if (t.rebuild) { t.rebuild = false; this.queueBuild(t); }
      });
      return;
    }
    const lod = this.meshLod(t, seg); lod.cache = t.gridCache || (t.gridCache = {});
    this.applyGeometry(t, gridGeometry(buildAdaptive(this.frame, this.terrain, Z, t.tx, t.ty, seg, 0, lod)), seg); t.laidVer = this.trailsVer;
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
        if (tr.kind === 'run') continue;
        if (tr.box && (tr.box[1] < b[0] - m || tr.box[0] > b[1] + m || tr.box[3] < b[2] - m || tr.box[2] > b[3] + m)) continue;
        if (!tr.samples) continue;   // (made when they are asked for: only of those that come by here)
        let on = false;
        for (let S = tr.samples, i = 0; i < S.length; i++) {
          const p = S[i], out = Math.max(b[0] - m - p.x, p.x - b[1] - m, b[2] - m - p.z, p.z - b[3] - m);
          if (out < 0) { pts.push(gx(p.x), gz(p.z)); on = true; wide = Math.max(wide, tr.width / 2 + TREAD.SH); continue; }
          if (on) { pts.push(NaN, NaN); on = false; }
          i += Math.floor(out / (SAMPLE.STEP + 0.01));   // (none of the next can be inside: they lie no more than STEP apart)
        }
        if (on) pts.push(NaN, NaN);
      }
      t.trailGrid = { ver: this.trailsVer, seg, pts: new Float32Array(pts), reach: Math.ceil(wide / unit) + 1 };
    }
    const [floor, perM] = this.q.tol || [0.04, 0.0012];
    return { fx: gx(F.x), fy: gz(F.z), floor, perM, trails: t.trailGrid.pts, trailsKey: this.trailsVer, trailReach: t.trailGrid.reach };
  }
  // ---- lake beds (src/basin.js) ----
  // is the ground at (x, z) still on its way? (only close by: water further off doesn't wait for it)
  coming(x, z) { const c = tileAt(this.frame, Z, x, z), t = this.tiles.get(tileKey(Z, c.tx, c.ty)); return !!t && t.state !== 'ready' && t.ring <= 2 && !(t.fails >= 4); }
  lakesBy(t) {
    const b = t.bounds || (t.bounds = this.tileBounds(t)), m = BASIN.REACH;
    return this.water.polys.filter((p) => p.flat && p.cls !== 'ocean' && p.level != null && p.box[0] < b[1] + m && p.box[1] > b[0] - m && p.box[2] < b[3] + m && p.box[3] > b[2] - m);
  }
  // the level of these lakes is known now: the tiles they reach into are dug, one a frame
  dig(lakes) { if (lakes.length) for (const t of this.tiles.values()) if (t.state === 'ready' && this.lakesBy(t).some((p) => lakes.includes(p))) this.toDig.add(t); }
  // t's ground with the beds of all its lakes cut into the heights the map gave. True when that changed something
  digOut(t) {
    const lakes = this.lakesBy(t); if (!lakes.length && !t.dug) return false;
    const H = this.terrain.tiles.get(t.key), was = t.dug; if (was) for (let i = 0; i < was.idx.length; i++) H[was.idx[i]] = was.h[i];
    const f = this.frame, room = this.index ? (x, z, max) => { const n = this.index.nearest(x, z, max, (tr) => tr.kind !== 'run'); return n ? n.dist - n.trail.width / 2 : Infinity; } : null;
    const cut = digTile(H, lakes, f, Z, t.tx, t.ty, room, (x, z) => this.water.inRiver(x, z) || !!(this.water.creeks && this.water.creeks.near(x, z, 4)));
    if (was) this.loader.dig(Z, t.tx, t.ty, was.idx, was.h);
    t.dug = cut && { idx: cut.idx, h: Float32Array.from(cut.idx, (k) => H[k]) };
    if (cut) { this.terrain.setPixels(t.tx, t.ty, cut.idx, cut.h); this.loader.dig(Z, t.tx, t.ty, cut.idx, cut.h); }
    t.gridCache = null; return !!(cut || was);
  }
  digSome() {
    for (const t of this.toDig) {
      this.toDig.delete(t); if (this.tiles.get(t.key) !== t || t.state !== 'ready' || !this.digOut(t)) continue;
      this.dugTiles.add(t);
      for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = this.tiles.get(tileKey(Z, t.tx + dx, t.ty + dy)); if (n && n.mesh) { n.seg = 0; this.queueBuild(n); } }
      break;
    }
    if (this.toDig.size || !this.dugTiles.size) return;
    // all dug: what stood on the old ground there is set down again
    for (const t of this.dugTiles) {
      if (this.tiles.get(t.key) !== t) continue;
      this.water.touch(t.bounds); if (t.dress) this.dressTile(t);
      if (t.treeRaw) this.plantSoon(t, t.treeRaw);
      if (t.spires) this.standSpires(t, t.spireRaw);
    }
    const m = BASIN.REACH, boxes = []; for (const t of this.dugTiles) for (const { box: b } of this.lakesBy(t)) boxes.push([b[0] - m, b[1] + m, b[2] - m, b[3] + m]);
    this.dugTiles.clear(); this.bridges.redo(boxes); this.roads.redo(); this.buildings.redo(boxes);
    if (this.forest) this.forest.reset();
    if (this.crags) this.crags.reset();
    if (this.rocks && this.detail) this.rocks.setIndex(this.detail);
    this.fordSoon(); this.onWater && this.onWater();
  }
  seaAt(level) { return { level, horizon: this.water.horizon, zenith: this.water.zenith }; }
  applyGeometry(t, geo, seg) {
    if (this.tiles.get(t.key) !== t) { geo.dispose(); return; }
    if (!t.mesh) {
      // (past the water the map has loaded, a tile with sea in it draws its own)
      const H = this.terrain.tiles.get(t.key), sea = H && coastal(H) ? this.seaAt(0) : null;
      t.mesh = new THREE.Mesh(geo, groundMaterial(null, !!this.q.cover, sea));
      t.mesh.receiveShadow = this.q.shadows;
      t.mesh.renderOrder = DRAW.ground;
      t.mesh.matrixAutoUpdate = false;
      this.root.add(t.mesh);
      this.firstLook.stands(t); this.requestImagery(t);
      this.dressTile(t);
      this.stats.tiles++;
    } else { t.mesh.geometry.dispose(); t.mesh.geometry = geo; }
    t.seg = seg;
  }
  // a coarse photo for the tiles whose own is still on its way (src/firstlook.js)
  loadLook(z, tx, ty, wanted) {
    const zi = Math.max(z, LOOK.ZOOM), job = this.imageryJob(z, tx, ty, zi, LOOK.SIZE * 2 ** (zi - z)); if (!job) return Promise.resolve(null);
    // (the few round you go out at once, beside the heights: they hold no sharp photo up)
    return this.loader.request({ kind: 'image', look: true, ...job, woods: this.woodsJob(BZ), priority: LOOK.BACK, urgent: z === LOOK.ZOOM, stillWanted: wanted }).then((r) => {
      if (!r.ok) return null;
      if (this.disposed) { r.bitmap.close && r.bitmap.close(); return null; }
      const tex = r.bitmap instanceof HTMLCanvasElement ? painted(r.bitmap) : new THREE.Texture(r.bitmap);
      tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; return tex;
    });
  }
  // What to fetch for tile (z, tx, ty) drawn at zoom zi on a size x size canvas: its imagery tile URLs, or cuts
  // from the baked spot photos (null when none reaches it: the ground keeps its plain colour, no retries).
  imageryJob(z, tx, ty, zi, size) {
    const n = 2 ** (zi - z);
    if (this.fun) return { fun: true, urls: [], n, size, at: [z, tx, ty] };
    if (this.baked) {
      const { cuts } = cutsFor(this.baked, tileBox(z, tx, ty), size);
      return cuts.length ? { baked: cuts, n, size, at: [z, tx, ty], fall: this.fall && this.fall.id } : null;
    }
    const urls = [];
    for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) urls.push([tileUrl(this.imagery.url, zi, tx * n + dx, ty * n + dy), dx, dy]);
    return { urls, from: [this.imagery.url, zi, tx * n, ty * n], n, size, at: [z, tx, ty], sky: this.imagery.sky ? this.imagery.url : undefined, fall: this.fall && this.fall.id };
  }
  // woods can stand leafless in the photo here (src/woods.js): the worker asks the map where they are. Not for the coarse
  // tiles far off: there it is only a hill's colour
  woodsJob(z) { return this.kin === 'aspen' ? (z === Z ? { id: 'aspen' } : undefined) : this.woods && !this.baked ? { id: this.woods.id, map: z === Z } : undefined; }
  // A tile first fetched for a hill far off has a coarse photo and no canopy, so nothing grows on it. Is there more to get
  // for where it is now?
  wantsImage(t) { return !t.imgNone && (t.k < t.wantK || (t.ring <= this.q.treeRings && !t.canopy)); }
  checkImagery(now) {
    for (const t of this.tiles.values()) {
      if (t.state !== 'ready' || !t.mesh || t.imgPending || (t.imgRetryAt && now < t.imgRetryAt)) continue;
      if (t.imgPartial || this.wantsImage(t)) { t.imgRetryAt = 0; this.requestImagery(t, t.k >= 1); }
    }
  }
  requestImagery(t, forTrees = false) {
    const k = Math.max(t.wantK, forTrees ? 1 : 0), n = 2 ** k, zi = Z + k;
    if (zi > this.imagery.max) return;
    const job = this.imageryJob(Z, t.tx, t.ty, zi, 256 * n);
    if (!job) { t.imgNone = true; return; }
    const wantTrees = t.ring <= this.q.treeRings && (!t.trees || t.imgBare > 0) && !t.planting, spireN = this.q.spires ? (t.ring <= 1 ? closeCells(this.q.spires, this.frame.lat0) : this.q.spires.N) : 0;
    const mpp = (2 * Math.PI * 6378137 * Math.cos(this.frame.lat0 * Math.PI / 180)) / (256 * 2 ** zi);
    t.imgPending = true;
    this.loader.request({
      kind: 'image', ...job, woods: this.woodsJob(Z), wood: this.openWoods ? 'pines' : true, priority: 15 + t.ring * 10, prio: () => 15 + t.ring * 10, stillWanted: () => this.tiles.get(t.key) === t,
      trees: wantTrees ? { spacing: Math.max(2, this.q.treeSpacing / mpp), max: this.q.treeMax, seed: hashStr(t.key) } : null,
      spires: this.q.spires && (spireN > (t.spireN || 0) || t.imgBare > 0) && !(t.spires && t.ring > 1) ? { n: spireN, seed: hashStr(t.key) + 7 } : null,
    }).then((r) => {
      if (this.disposed || this.tiles.get(t.key) !== t || !r.ok) t.imgPending = false;   // (else once it is up: until then the tile doesn't know what it has)
      if (this.disposed || this.tiles.get(t.key) !== t) return;
      // failed or patchy imagery: try again later (backing off), instead of leaving the tile bare
      if (!r.ok || r.partial) {
        t.imgFails = (t.imgFails || 0) + 1;
        t.imgRetryAt = performance.now() + Math.min(30000, 1500 * 2 ** t.imgFails);
        // (squares that came from a coarser photo look right, and are let be after a few goes; bare ones never)
        t.imgPartial = !!(r.ok && r.partial && (t.imgFails < 4 || r.bare));
        if (!r.ok) return;
        if (!betterPhoto(t, k, r)) { t.imgPending = false; r.bitmap.close && r.bitmap.close(); return; }
      } else { t.imgFails = 0; t.imgPartial = false; }
      t.imgSharp = r.partial ? r.sharp : Infinity; t.imgBare = r.bare || 0;
      this.upload(() => UPLOAD.image(t.ring), () => {
        t.imgPending = false;
        if (this.tiles.get(t.key) !== t || !t.mesh) { r.bitmap && r.bitmap.close && r.bitmap.close(); return; }
        const tex = r.bitmap instanceof HTMLCanvasElement ? painted(r.bitmap) : new THREE.Texture(r.bitmap);
        tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(this.maxAniso, this.q.aniso);
        tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.needsUpdate = true;
        this.firstLook.done(t);
        const old = t.mesh.material.map;
        t.mesh.material.map = tex;
        if (old && old !== placeholder) old.dispose();
        t.k = k;
        if (r.tint) { t.tint = r.tint; t.wooded = r.canopy ? woodedShare(r.canopy) : t.wooded || 0; unseen([...this.tiles.values()].filter((o) => o.tint)); }
        if (r.leaf !== undefined) { t.leaf = r.leaf; t.winter = r.leaf ? winterOf(r.leaf) : 0; }
        if (r.canopy) { t.canopy = r.canopy; this.rootsSoon(t); }
        if (r.cover) { t.cover = r.cover; t.soil = soilSum(r.cover); this.soilWant = null; for (const ch of [...(t.dress || []), ...(this.starter ? [this.starter] : [])]) for (const g of ch.geo) if (g) { if (g.feat) this.growTurf(g.feat); if (g.rib) this.layWay(g.rib); } }
        growDetail(this.loader); growSward(this.loader); growBark(this.loader, (fn) => this.upload(UPLOAD.image(1), fn)); growRock(this.loader); if (this.slabs && this.slabs.kind === 'sand') growSlick(this.loader); growRibs(this.loader); growFloor(this.loader); if (this.q.spires) growCards(this.loader);
        this.chooseConifer(t);
        t.spiresDue = !!(r.spires && r.spires.length) || !!t.spiresDue;   // on its way: the trees it stands in for never show
        if (r.trees && r.trees.length) this.plantSoon(t, r.trees);
        if (r.spires && r.spires.length) this.upload(() => UPLOAD.image(t.ring) + 2, () => { if (this.tiles.get(t.key) === t) this.standSpires(t, r.spires, spireN); }, t);
      });
    });
  }
  // the mountainside's forest (src/farforest.js): not on lakes, nor under a lift line. Round the rider in blocks, one a turn of
  // the upload queue: each is skipped while it is out of view, and thinned far off (lodSpires)
  standSpires(t, raw, n = t.spireN) {
    this.dropSpires(t); t.spireRaw = raw; t.spireN = n;
    const b = t.bounds || (t.bounds = this.tileBounds(t)), grp = t.spires = new Still(), close = n >= this.q.spires.CLOSE, k = close ? FARF.BLOCKS : 1, rects = chunkRects(b, k), parts = close ? spireBlocks(raw, n, k) : [null];
    const dry = juniperShare(this.dryAt((b[0] + b[1]) / 2, (b[2] + b[3]) / 2)); this.root.add(grp);
    parts.forEach((part, c) => {
      if (part && !part.ids.length) return;
      const stand = () => {
        if (t.spires !== grp) return;
        const r = rects[c], o = [(r[0] + r[1]) / 2, this.terrain.ground((r[0] + r[1]) / 2, (r[2] + r[3]) / 2), (r[2] + r[3]) / 2];
        const spots = placeSpires(raw, (u, v, i) => {
          const x = b[0] + (b[1] - b[0]) * u, z = b[2] + (b[3] - b[2]) * v;
          const y = this.terrain.ground(x, z), E = 6, sx = (this.terrain.ground(x + E, z) - y) / E, sz = (this.terrain.ground(x, z + E) - y) / E;
          return this.water.wet(x, z) || this.water.creeks.near(x, z, 0.8) || this.nearLift(x, z, 10) || this.liftFoot(x, z) || this.tableNear(x, z) ? null : dries(i) < dry ? [x, y, z, true, 0.4] : [x, y, z, species(i) < this.leafyAt(x, z, y) || (CONIFER.pine && 'pine'), 1, sx, sz];
        }, part), job = (function* () { return yield* spiring(raw, yield* spots, o); })();
        // a block has a thousand of them and more: a little a turn, or that one frame is a hitch
        const some = () => {
          if (t.spires !== grp) return;
          const t0 = performance.now(), ms = this.slice(SPIRE_MS); let s;
          while (!(s = job.next()).done) if (performance.now() - t0 > ms) { this.upload(() => UPLOAD.image(t.ring) + 2, some, t); return; }
          const g = s.value, m = new THREE.Mesh(g, this.spireMat ||= spireMaterial({ value: new Float32Array([this.q.spires.NEAR, this.q.spires.FADE]) }, CONIFER.desert, crownTint(this.woods, this.kin)));
          m.position.set(...o); m.updateMatrix(); m.matrixAutoUpdate = false; m.name = 'spires'; m.renderOrder = DRAW.spires; m.userData.b = r;
          grp.add(m); if (this.focus) this.lodSpires(t, this.focus.x, this.focus.z);
        };
        some();
      };
      if (c) this.upload(() => UPLOAD.image(t.ring) + 2, stand, t); else stand();
    });
  }
  dropSpires(t) { if (!t.spires) return; this.root.remove(t.spires); for (const m of t.spires.children) m.geometry.dispose(); t.spires = null; }
  // far blocks: only the trees that stay (the others have sunk away: THIN)
  lodSpires(t, x, z) {
    if (t.spires) for (const m of t.spires.children) m.geometry.setDrawRange(0, rectDist(m.userData.b, x, z) > FARF.THIN[1] ? m.geometry.userData.stay * 6 : Infinity);
  }
  // a tile's trees all at once, or a little a turn of the upload queue: a tile has two thousand, and in a village each asks
  // about the gardens and pavements round it. Until the new ones are all planted the old ones stand
  plantTrees(t, arr) { t.planting = null; const job = this.planting(t, arr); while (!job.next().done); }
  plantSoon(t, arr) {
    t.treeRaw = arr; const job = t.planting = this.planting(t, arr);
    const some = () => {
      if (t.planting !== job || this.tiles.get(t.key) !== t) return;
      const t0 = performance.now(), ms = this.slice(SPIRE_MS); let s; do s = job.next(); while (!s.done && performance.now() - t0 < ms);
      if (s.done) t.planting = null; else this.upload(() => UPLOAD.image(t.ring), some, t);
    };
    this.upload(() => UPLOAD.image(t.ring), some, t);
  }
  // what is planned round (x, z) before wet() can tell: the gardens and pavements, one at a time
  *surveyed(x, z) { yield* this.pave.surveyed(x, z); yield* this.gardens.surveyed(x, z); }
  *planting(t, arr) {
    t.treeRaw = arr;
    const count = arr.length / 3, m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const G = treeGeometries();
    // two species: broadleaf trees mix in lower down (valleys), conifers own the high slopes
    const sp = new Uint8Array(count), keep = new Float32Array(count * 4), jun = new Uint8Array(count), tb = t.bounds || (t.bounds = this.tileBounds(t)), dry = juniperShare(this.dryAt((tb[0] + tb[1]) / 2, (tb[2] + tb[3]) / 2));
    let n = 0, nb = 0; const pts = [];
    for (let i = 0; i < count; i++) {
      if (i) yield;
      const px = t.tx * 256 + arr[i * 3] * 256, py = t.ty * 256 + arr[i * 3 + 1] * 256;
      const x = (pxToLon(px, Z) - this.frame.lon0) * this.frame.kx, z = -(pxToLat(py, Z) - this.frame.lat0) * this.frame.kz;
      // keep trails, lift lines and jumps clear
      const near = this.index.nearest(x, z, 4.5, (tr) => tr.kind !== 'run');
      if (near && near.dist < near.trail.width / 2 + 1.8) continue;
      if (this.nearLift(x, z, 10) || this.liftFoot(x, z) || this.tableNear(x, z) || this.bridges.on(x, z, BRIDGE.TREES) || this.pumps && this.pumps.clears(x, z)) continue;
      yield* this.surveyed(x, z);
      if (this.wet(x, z) || this.buildings.walled(x, z) || this.gardens.on(x, z, 0.9) || this.courts && this.courts.on(x, z, 1.4) || this.wayside && this.wayside.on(x, z, 0.9) || this.inView(x, z)) continue;          // dark lakes read as canopy in the photo; no trees through roofs
      let y = this.terrain.ground(x, z), sc = arr[i * 3 + 2];
      if (!clings(Math.hypot(this.terrain.ground(x + 6, z) - y, this.terrain.ground(x, z + 6) - y) / 6, species(i * 23 + 9))) continue;   // (a rock wall)
      if (this.groves && this.groves.on(x, z)) { jun[n] = 2; sp[n] = 1; sc = this.olive.SIZE[0] + (this.olive.SIZE[1] - this.olive.SIZE[0]) * species(i * 19 + 2); }
      else if (dries(i) < dry) { jun[n] = sp[n] = 1; sc *= JUNIPER.SIZE; y -= JUNIPER.SINK * sc; }
      else {
        sp[n] = species(i) < this.leafyAt(x, z, y) ? 1 : 0;
        const open = openness((a, b) => this.canopyAt(a, b), x, z), young = isYoung(open, species(i * 11 + 5)), sort = sp[n] ? 2 : CONIFER.pine ? 1 : 0, room = roomFor(this.roomAt(x, z), x, z);
        if (young) sc *= youngSize(species(i * 13 + 7)); if (!sort) sc = fitted(open, sc, room); y -= Math.max(letDown(sort, young, open, sc, room), uneven(sort, species(i * 17 + 3), sc, room));
      }
      if (sp[n]) nb++;
      keep[n * 4] = x; keep[n * 4 + 1] = y; keep[n * 4 + 2] = z; keep[n * 4 + 3] = sc;
      pts.push(x, z, y, sc);
      n++;
    }
    // one instanced mesh per species per chunk of the tile: each chunk picks its own detail and is culled
    // on its own when it's off screen
    const grp = new Still(), col = new THREE.Color(), gum = this.woods && this.woods.tint;
    const b = t.bounds || (t.bounds = this.tileBounds(t)), NC = this.q.treeChunks || TREE_LOD.chunks, rects = chunkRects(b, NC), ch = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const fx = (keep[i * 4] - b[0]) / (b[1] - b[0]), fz = (keep[i * 4 + 2] - b[2]) / (b[3] - b[2]);
      ch[i] = Math.min(NC - 1, Math.max(0, Math.floor(fz * NC))) * NC + Math.min(NC - 1, Math.max(0, Math.floor(fx * NC)));
    }
    const F = this.focus;
    for (let c = 0; c < rects.length; c++) for (const kind of [0, 1]) {
      let total = 0; for (let i = 0; i < n; i++) if (sp[i] === kind && ch[i] === c) total++;
      if (!total) continue;
      const im = new THREE.InstancedMesh(treeGeo(G, kind, F ? rectDist(rects[c], F.x, F.z) : 0, this.q.treeLod), this.treeMat, total);
      im.userData.kind = kind; im.userData.b = rects[c]; im.userData.odd = new Uint8Array(total);   // (odd: a juniper or an olive, which stand on feet of their own)
      let k = 0;
      for (let i = 0; i < n; i++) {
        if (sp[i] !== kind || ch[i] !== c) continue; if (k && k % 64 === 0) yield;
        const sc = keep[i * 4 + 3], tall = 0.88 + ((i * 7) % 6) * 0.05;
        q.setFromAxisAngle(up, (i * 2.399) % 6.283);
        s.set(sc, sc * tall, sc); p.set(keep[i * 4], keep[i * 4 + 1] - 0.3, keep[i * 4 + 2]); if (jun[i] === 2) { s.x *= OLIVE.WIDE; s.z *= OLIVE.WIDE; s.y *= OLIVE.HIGH; p.y -= OLIVE.SUNK * sc; }
        m.compose(p, q, s); im.setMatrixAt(k, m);
        const v = 0.84 + ((i * 13) % 7) * 0.045, w = kind ? 0.96 + ((i * 5) % 5) * 0.03 : 1;
        col.setRGB(v * w, v * (0.96 + ((i * 3) % 4) * 0.025), v * (kind ? 0.9 : 1)); if (jun[i]) { const T = jun[i] === 2 ? OLIVE.TINT : JUNIPER.TINT; col.setRGB(v * T[0], v * T[1], v * T[2]); } else if (kind && gum) col.setRGB(col.r * gum[0], col.g * gum[1], col.b * gum[2]); im.setColorAt(k, col); im.userData.odd[k] = jun[i];
        k++;
      }
      im.castShadow = false; im.receiveShadow = false; yield;
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      grp.add(im);
    }
    yield;
    if (t.trees) { this.root.remove(t.trees); for (const c of t.trees.children) c.dispose(); this.unindexTrees(t); this.stats.trees -= t.treeN || 0; }
    this.root.add(grp); t.trees = grp; t.treeKind = sp.slice(0, n); t.treePts = pts;
    if (F) this.lodTrees(t, F.x, F.z);
    if (F && this.forest && rectDist(b, F.x, F.z) < this.forest.near * 1.2) this.forest.dirty = true;   // (those by you are the ring's to draw)
    this.indexTrees(t);
    this.stats.trees += n; t.treeN = n;
  }
  // each piece of a tile's trees: its detail for the distance, or nothing where the far forest has taken over. In the
  // 500 ms pass, and at once for what has just been planted (or every piece would be drawn until the next pass)
  lodTrees(t, x, z) {
    if (!t.trees) return;
    const G = treeGeometries(); let any = false;
    for (const im of t.trees.children) {
      const d = rectDist(im.userData.b, x, z), g = treeGeo(G, im.userData.kind, d, this.q.treeLod);
      im.renderOrder = DRAW.trees(d);
      im.visible = treesShown(d, t.spires || t.spiresDue, this.q.spires); any ||= im.visible;
      if (im.geometry !== g) im.geometry = g;
    }
    t.trees.visible = any;   // (a tile whose trees are all beyond that isn't gone through)
  }
  // the pieces of the tiles' trees that reach within r of (x, z): fn(mesh)
  planted(x, z, r, fn) { for (const t of this.tiles.values()) if (t.trees && t.trees.visible && rectDist(t.bounds, x, z) < r) for (const im of t.trees.children) if (im.visible && rectDist(im.userData.b, x, z) < r) fn(im); }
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
  treeCount() { return this.stats.trees + (this.forest ? this.forest.count + this.forest.lone[0].full.n + this.forest.lone[1].full.n : 0); }
  // round the ends of a lift that takes bikes: no trees, no crags, room for its yard (src/base.js). (Told by the map alone, so it
  // is the same for everybody)
  // what is sold in which house (src/trades.js): once the map has said, and again when the trails have cut a house back
  openShops() { placeTrades(this.trades, (x, z) => this.buildings.index.at(x, z), (x, z) => !!this.roads.mapped(x, z, 1)); this.buildings.boards.set(this.buildings.list); }
  // tables before the cafés (src/base.js), where they stand in nobody's way; no tree grows there
  setTables() {
    const at = (b, t) => { const r = windOf(b), A = r[t.i], B = r[(t.i + 1) % r.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L, s = L / 2 + t.s; return { x: A[0] + ux * s, z: A[1] + uz * s, nx: -uz, nz: ux, ux, uz }; };
    const free = (x, z, r) => { const n = this.index.nearest(x, z, r + 5, (t) => t.kind !== 'run'); if (n && n.dist < n.trail.width / 2 + r + 0.8 || Math.hypot(x, z) < 9 || this.nearLift(x, z, r + 1) || this.liftFoot(x, z)) return false; for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (this.roads.mapped(x + a, z + b, 0.3) || this.water.wet(x + a, z + b) || this.water.creeks.near(x + a, z + b, 0.3) || this.buildings.inside(x + a, z + b)) return false; return true; };
    const squares = planTerraces(this.buildings.list, at, free); this.tables = new Map(squares.map((c) => [Math.floor(c.x / TERRACE.CELL) * 65536 + Math.floor(c.z / TERRACE.CELL), c.spots])); this.bases.terraces(squares); (this.fronts ||= new Fronts()).set(this.buildings.list, at);
  }
  // (d left out: may a tree not stand here, for a table or a shop's window?)
  tableNear(x, z, d) {
    if (d === undefined) { if (this.fronts && this.fronts.near(x, z)) return true; d = 2.6; }
    if (!this.tables || !this.tables.size) return false; const C = TERRACE.CELL, i0 = Math.floor((x - d) / C), i1 = Math.floor((x + d) / C), j0 = Math.floor((z - d) / C), j1 = Math.floor((z + d) / C);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = this.tables.get(i * 65536 + j); if (l) for (const o of l) if ((o.x - x) ** 2 + (o.z - z) ** 2 < d * d) return true; } return false;
  }
  liftFoot(x, z, d = BASE.ROOM) {
    if (this.feetOf !== this.lifts) { this.feetOf = this.lifts; this.feet = this.lifts.filter((l) => l.rideable).flatMap((l) => [l.pts[0], l.pts[l.pts.length - 1]]); }   // (asked for every tree)
    for (const p of this.feet) { const dx = p.x - x, dz = p.z - z; if (dx * dx + dz * dz < d * d) return true; } return false;
  }
  nearLift(x, z, d) {
    for (const l of this.lifts) { const B = LIFT_BOX.get(l.pts) || liftBox(l.pts); if (x < B[0] - d || x > B[1] + d || z < B[2] - d || z > B[3] + d) continue; for (let i = 1; i < l.pts.length; i++) {
      const a = l.pts[i - 1], b = l.pts[i], dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz;
      let t = L ? ((x - a.x) * dx + (z - a.z) * dz) / L : 0; t = Math.max(0, Math.min(1, t));
      if ((x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2 < d * d) return true;
    } }
    return false;
  }
  dropTile(t) {
    this.tiles.delete(t.key); this.firstLook.done(t);
    this.loader.forget(Z, t.tx, t.ty);
    this.terrain.dropTile(t.tx, t.ty);
    if (t.mesh) { this.root.remove(t.mesh); t.mesh.geometry.dispose(); if (t.mesh.material.map !== placeholder) t.mesh.material.map.dispose(); t.mesh.material.dispose(); }
    if (t.trees) { this.root.remove(t.trees); for (const c of t.trees.children) c.dispose(); this.unindexTrees(t); }
    this.dropSpires(t);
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
    const h = this.hole.value, was = [h.x, h.y, h.z, h.w];
    if (r < 0) h.set(1, 1, -1, -1);
    else {
      const c = this.center;
      const x0 = (pxToLon((c.tx - r) * 256, Z) - this.frame.lon0) * this.frame.kx, x1 = (pxToLon((c.tx + r + 1) * 256, Z) - this.frame.lon0) * this.frame.kx;
      const z0 = -(pxToLat((c.ty - r) * 256, Z) - this.frame.lat0) * this.frame.kz, z1 = -(pxToLat((c.ty + r + 1) * 256, Z) - this.frame.lat0) * this.frame.kz;
      h.set(x0 + 20, z0 + 20, x1 - 20, z1 - 20);
    }
    if (h.x !== was[0] || h.y !== was[1] || h.z !== was[2] || h.w !== was[3]) for (const b of this.backdrop.values()) if (b.mesh) cutHole(b.mesh.geometry, h);
  }
  tileBounds(t) {
    const x0 = (pxToLon(t.tx * 256, Z) - this.frame.lon0) * this.frame.kx, x1 = (pxToLon((t.tx + 1) * 256, Z) - this.frame.lon0) * this.frame.kx;
    const z0 = -(pxToLat(t.ty * 256, Z) - this.frame.lat0) * this.frame.kz, z1 = -(pxToLat((t.ty + 1) * 256, Z) - this.frame.lat0) * this.frame.kz;
    return [Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1)];
  }
  // is the ground here shaped for the trails as they are now? (a trail was drawn: src/drawn.js)
  laidOut(x, z, r = 60) {
    for (const [a, b] of [[-r, -r], [r, -r], [-r, r], [r, r]]) { const c = tileAt(this.frame, Z, x + a, z + b), t = this.tiles.get(tileKey(Z, c.tx, c.ty)); if (!t || !t.mesh || t.laidVer !== this.trailsVer) return false; } return true;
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
  // is (x, z) on the ground a ride waits for before it starts: the pin's tile and the eight round it?
  onStart(x, z) { const o = tileAt(this.frame, Z, 0, 0), t = tileAt(this.frame, Z, x, z); return Math.max(Math.abs(t.tx - o.tx), Math.abs(t.ty - o.ty)) < 2; }
  // every tile within r metres of (x, z) has its ground built: the rider can start here
  nearReady(x, z, r = 250) {
    const a = tileAt(this.frame, Z, x - r, z - r), b = tileAt(this.frame, Z, x + r, z + r);
    for (let ty = Math.min(a.ty, b.ty); ty <= Math.max(a.ty, b.ty); ty++) for (let tx = Math.min(a.tx, b.tx); tx <= Math.max(a.tx, b.tx); tx++) {
      const t = this.tiles.get(tileKey(Z, tx, ty));
      if (!t || !t.mesh) return false;
    }
    return leavesOut() && this.dressedNear(x, z, Math.min(r, 150));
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
      const b = { key, z: BZ, tx: w.tx, ty: w.ty, mesh: null };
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
          b.mesh = new THREE.Mesh(geo, groundMaterial(this.hole, false, this.seaAt(-BACK_DROP)));
          cutHole(geo, this.hole.value); b.mesh.renderOrder = DRAW.back;
          b.mesh.matrixAutoUpdate = false;
          this.root.add(b.mesh); this.firstLook.stands(b);
          this.refreshFar();
          const zi = Math.min(BZ + 2, this.imagery.max), n = 2 ** (zi - BZ), job = this.imageryJob(BZ, w.tx, w.ty, zi, Math.min(1024, 256 * n));
          if (!job) return;
          // the far mountains stay flat green without imagery: retry a failed or patchy load, backing off
          const getImg = (tries = 0) => this.loader.request({ kind: 'image', ...job, woods: this.woodsJob(BZ), priority: 40 }).then((ri) => {
            if (this.disposed || this.backdrop.get(key) !== b) return;
            if (askAgain(ri, tries, 5)) setTimeout(() => getImg(tries + 1), askIn(tries, 2000));
            if (!ri.ok || (b.photo && !betterPhoto(b.photo, 0, ri))) return;
            b.photo = { k: 0, canopy: true, imgSharp: ri.partial ? ri.sharp : Infinity, imgBare: ri.bare || 0 };
            this.upload(40, () => {
              const tex = ri.bitmap instanceof HTMLCanvasElement ? painted(ri.bitmap) : new THREE.Texture(ri.bitmap);
              tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
              this.firstLook.done(b);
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
    const c = tileAt(this.frame, FARV.Z, x, z); this.farAt = [x, z]; this.layFar();
    if (this.fcenter && c.tx === this.fcenter.tx && c.ty === this.fcenter.ty) return;
    this.fcenter = c;
    const want = new Set(tilesAround(c.tx, c.ty, 1).map((w) => tileKey(FARV.Z, w.tx, w.ty)));
    for (const [key, b] of this.far) if (!want.has(key)) this.dropFar(key, b);
    for (const w of tilesAround(c.tx, c.ty, 1)) {
      const key = tileKey(FARV.Z, w.tx, w.ty);
      if (this.far.has(key)) continue;
      const b = { key, tx: w.tx, ty: w.ty, mesh: null, clip: null };
      this.far.set(key, b);
      // last in line: everything nearer loads first
      b.got = this.loader.request({ kind: 'height', keep: true, z: FARV.Z, tx: w.tx, ty: w.ty, url: tileUrl(TERRAIN_URL, FARV.Z, w.tx, w.ty), priority: 45 + w.ring }).then((r) => { if (!r.ok || this.disposed || this.far.get(key) !== b) return; b.ok = true; this.fstore.setTile(w.tx, w.ty, r.heights); });
    }
    // once all have their heights (their edges' come from both sides): a picture of each, from which its points take them (src/clipmap.js). A tile that had one before gets it anew
    const all = [...this.far.values()]; Promise.all(all.map((b) => b.got)).then(() => { if (this.fcenter === c) for (const b of all) if (b.ok) this.clipFar(b); });
  }
  async clipFar(b) {
    const { key, tx, ty } = b, f = this.frame, gone = () => this.disposed || this.far.get(key) !== b, pic = this.loader.worker ? await this.loader.request({ kind: 'clip', z: FARV.Z, tx, ty, frame: { lat0: f.lat0, lon0: f.lon0, kx: f.kx, kz: f.kz }, priority: 46 }) : { ok: true, ...clipPicture(f, this.fstore, FARV.Z, tx, ty) };
    if (gone() || !pic.ok) return;
    this.upload(46, () => {
      if (gone()) return; if (b.clip) { b.clip.set(pic); return; }
      b.clip = new ClipTile(tx, ty, tileFit(f, FARV.Z, tx, ty), pic, (U) => groundMaterial(this.farHole, false, this.seaAt(0), U)); b.mesh = b.clip.mesh; this.layFar(true);
      this.farRoot.add(b.mesh); this.refreshFar();
      const zi = Math.min(FARV.Z + this.q.far, this.imagery.max), n = 2 ** (zi - FARV.Z), job = this.imageryJob(FARV.Z, tx, ty, zi, 256 * n);
      if (!job) return;
      const getImg = (tries = 0) => this.loader.request({ kind: 'image', ...job, woods: this.woodsJob(BZ), priority: 47 }).then((ri) => {
        if (gone()) return;
        if (askAgain(ri, tries, 4)) setTimeout(() => getImg(tries + 1), askIn(tries, 3000));
        if (!ri.ok || (b.photo && !betterPhoto(b.photo, 0, ri))) return;
        b.photo = { k: 0, canopy: true, imgSharp: ri.partial ? ri.sharp : Infinity, imgBare: ri.bare || 0 };
        this.upload(47, () => {
          if (gone()) return;
          const tex = ri.bitmap instanceof HTMLCanvasElement ? painted(ri.bitmap) : new THREE.Texture(ri.bitmap);
          tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
          const old = b.mesh.material.map;
          b.mesh.material.map = tex; b.mesh.material.needsUpdate = !old || old === placeholder;
          if (old && old !== placeholder) old.dispose();
        });
      });
      getImg();
    });
  }
  // the squares round the rider: laid out again when he has gone on by a patch, looks another way, or the hole has moved
  layFar(anew = false) {
    if (!this.farAt) return; const [x, y] = this.fstore.toPx(...this.farAt), at = middles(x, y).join() + '|' + this.farView + '|' + (this.farSky ? this.farSky.n : 0); if (!anew && at === this.farLaid) return; this.farLaid = at;
    const h = this.farHole.value, hole = h.x < h.z ? [...this.fstore.toPx(h.x, h.y), ...this.fstore.toPx(h.z, h.w)] : null; for (const b of this.far.values()) if (b.clip) b.clip.lay(x, y, hole, this.farView, this.farSky);
  }
  // before each picture (src/scene.js draw): only the patches this camera can see
  aimFar(cam) {
    // the nearer mountains' skyline from here, a little a frame. Gone on or up too far since: without it until it is there
    const p = cam.matrixWorld.elements, [x, y, z] = [p[12], p[13], p[14]], K = CLIP.SKY, S = this.farSky, off = (o) => Math.max(Math.hypot(x - o.at[0], z - o.at[2]) / K.MOVED, Math.abs(y - o.at[1]) / K.UP), epoch = this.bstore.epoch;
    if (S && (off(S) > 2 || S.epoch !== epoch)) this.farSky = null; if (this.skyJob && (off(this.skyJob) > 1 || this.skyJob.epoch !== epoch)) this.skyJob = null;
    if (!this.skyJob && (!this.farSky || off(this.farSky) > 1)) { const h = this.farHole.value; this.skyJob = { at: [x, y, z], epoch, it: skyline((a, b) => (this.bstore.has(a, b) ? this.bstore.ground(a, b) : null), x, z, y, Math.max(0, Math.min(x - h.x, h.z - x, z - h.y, h.w - z))) }; }
    if (this.skyJob) { const t0 = performance.now(); let q; do q = this.skyJob.it.next(); while (!q.done && performance.now() - t0 < 0.4); if (q.done) { const at = this.skyJob.at, [px, py] = this.fstore.toPx(at[0], at[2]); this.farSky = { at, epoch, line: q.value, eye: at[1], x: px, y: py, mpp: 1 / this.fstore.pxPerM, n: this.skyN = (this.skyN || 0) + 1 }; this.skyJob = null; } }
    const e = cam.projectionMatrixInverse.elements; this.farView = wedge(cam.matrixWorld.elements, e[0] + Math.abs(e[12]), e[5] + Math.abs(e[13])); this.layFar();
  }
  dropFar(key, b) {
    this.far.delete(key); this.loader.forget(FARV.Z, b.tx, b.ty); this.fstore.dropTile && this.fstore.dropTile(b.tx, b.ty);
    if (b.mesh) { this.farRoot.remove(b.mesh); b.clip.dispose(); b.mesh.material.map && b.mesh.material.map.dispose(); b.mesh.material.dispose(); }
    this.refreshFar();
  }
  // The far ring shows once a nearer backdrop square is complete (it hides the ring's middle) and some of the
  // ring is in; its hole is that square, a little smaller so the two overlap. When the rider crosses into a new
  // backdrop square the hole stays on the old one (still drawn: backdrop tiles are kept) until the new one is in.
  refreshFar() {
    const c = this.bcenter;
    const full = !!c && !!this.q.far && tilesAround(c.tx, c.ty, 1).every((w) => { const b = this.backdrop.get(tileKey(BZ, w.tx, w.ty)); return b && b.mesh; });
    if (full) { const s = ringSquare(this.frame, c, BZ, FARV.INSET); const h = this.farHole.value, same = h.x === s.x0 && h.y === s.z0 && h.z === s.x1 && h.w === s.z1; h.set(s.x0, s.z0, s.x1, s.z1); this.farHoleSet = true; if (!same) this.layFar(true); }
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

  // ---- what stands along the trails: a board at the head of each named one, and the gates of a timed run (src/signs.js) ----
  setSigns(routes, facts, name = '') { this.lookRoutes = routes.filter((r) => !isDrawn(r.id)); this.signs.set(routes, facts); this.traps.set(routes); this.bases.info = () => ({ trails: routes.filter((r) => r.kind === 'mtb'), lifts: this.lifts.filter((l) => l.rideable), name }); }
  refreshSigns(routes) { this.signs.refresh(routes); }
  setRun(route) { if (route !== this.signRun) { this.signRun = route; this.signs.run(route); } }
  // room for a sign: no trail, jump, road, water, building, lift or tree trunk there
  signRoom(x, z) {
    const n = this.index.nearest(x, z, 5, (t) => t.kind !== 'run');
    return !(n && n.dist < n.trail.width / 2 + 0.2) && !this.bridges.on(x, z, 0.5) && !(this.features && this.features.height(x, z) > 0.02) && !(this.yardAt(x, z) ? this.water.wet(x, z) || this.buildings.inside(x, z) : this.wet(x, z)) && !this.roads.mapped(x, z) && !this.nearLift(x, z, 6) && !this.trunkNear(x, z, 0.9);
  }

  // ---- trail ribbons and jumps on a tile ----
  // Trail ribbons and jumps/berms, per chunk of the tile (src/lod.js DRESS): the far version is built with the
  // tile; the full one when the rider comes within dressNear of the chunk (lodDress), and the two swap there.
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
    t.dress = chunkRects([x0, x1, z0, z1]).map(chunkOf);
    this.dressWant = true;
    this.liftsDue = true;   // those that touch this tile can go up now
  }
  undressTile(t) {
    for (const ch of t.dress || []) this.undress(ch);
    t.dress = null;
  }
  undress(ch) {
    for (const m of [ch.rib, ch.feat, ch.wood]) if (m) this.root.remove(m);
    for (const g of ch.geo) if (g) { for (const k of ['rib', 'feat', 'wood']) if (g[k]) g[k].dispose(); }
  }
  // The chunks at the start are 800 m wide: on a slow phone shaping the one or two a ride begins in was most of a second of the
  // loading screen. So first comes one piece with only what lies within DRESS.first m of the start (this.starter). It goes when all
  // the chunks it reaches into are there, in the same frame as they show, so no trail is ever drawn twice or missing
  dropStarter() { if (this.starter) this.undress(this.starter); this.starter = null; }
  *pieces() { for (const t of this.tiles.values()) yield* t.dress || []; if (this.starter) yield this.starter; }
  // show chunk ch at lod 0 (full) or 1 (far), building that version the first time
  setDressLod(ch, lod) {
    if (ch.lod === lod) return;
    ch.lod = lod;
    const g = ch.geo[lod];
    for (const [k, mat, order] of [['rib', this.ribbonMat, 1], ['feat', this.featMat, 0], ['wood', this.woodMat, 0]]) {
      if (g[k]) {
        if (!ch[k]) {
          ch[k] = new THREE.Mesh(g[k], mat); ch[k].renderOrder = order; ch[k].matrixAutoUpdate = false;
          ch[k].receiveShadow = this.q.shadows; if (k !== 'rib') castNear(ch[k]).castShadow = this.q.shadows;
          this.root.add(ch[k]);
        } else ch[k].geometry = g[k];
        ch[k].visible = !(ch.hid && ch.hid[k === 'wood' ? 'feat' : k]);
      } else if (ch[k]) ch[k].visible = false;
    }
  }
  // chunks near the rider get their full dressing, the rest the far version: versions already built swap
  // at once, new ones are built nearest first, budgetMs a call (one that isn't done goes on in the next). Runs every
  // frame while anything is missing (dressWant) and in the 500 ms pass.
  // works on a chunk's version until `until` (performance.now()), one step at least; true: it is built
  dressWork(ch, lod, until) {
    if (!ch.job || ch.job.lod !== lod) ch.job = { lod, steps: this.dressing(ch.b, lod === 1) };
    let s; do s = ch.job.steps.next(); while (!s.done && performance.now() < until);
    if (!s.done) return false; ch.job = null; ch.geo[lod] = s.value; return ch.built[lod] = true;
  }
  lodDress(x, z, budgetMs = this.waited ? 60 : this.slice(this.dressBudget)) {   // (60: behind the loading screen the trail at the start is what is waited for)
    const t0 = performance.now(), want = [], R = DRESS.first;
    if (this.waited && !this.starter) this.starter = chunkOf([x - R, x + R, z - R, z + R]);
    const S = this.starter, held = [];
    if (S && this.waited) { if (S.lod < 0 && this.dressWork(S, 0, t0 + budgetMs)) this.setDressLod(S, 0); this.dressWant = true; return 1; }
    if (S && S.lod < 0) this.dropStarter();   // (the loading screen didn't wait for it)
    for (const t of this.tiles.values()) for (const ch of t.dress || []) {
      const d = rectDist(ch.b, x, z), lod = d < dressNear(this.q) ? 0 : 1;
      dressShown(ch, d, this.q.dressFar);
      if (this.starter && ch.lod < 0 && ch.b[0] < S.b[1] && ch.b[1] > S.b[0] && ch.b[2] < S.b[3] && ch.b[3] > S.b[2]) held.push([ch, lod]);
      if (lod !== ch.lod && (!ch.hid.rib || !ch.hid.feat)) want.push([d, ch, lod]);
    }
    want.sort((a, b) => a[0] - b[0]);
    let builds = 0, left = false;
    for (const [, ch, lod] of want) {
      if (!ch.built[lod]) {
        if (builds && performance.now() - t0 > budgetMs) { left = true; continue; }
        // while riding, the far versions trickle in (one per 50 ms): a backlog of them right after the start
        // must not cost a build every frame; the full versions near the rider never wait
        if (lod === 1 && !this.waited && this.dressBudget <= 3 && !ch.job && t0 - (this.lastFarBuild || -1e9) < 50) { left = true; continue; }
        if (lod === 1) this.lastFarBuild = t0;
        builds++; if (!this.dressWork(ch, lod, t0 + budgetMs)) { left = true; continue; }
      }
      if (!held.some((h) => h[0] === ch)) this.setDressLod(ch, lod);
    }
    if (this.starter) { if (held.every(([ch, lod]) => ch.built[lod])) { for (const [ch, lod] of held) this.setDressLod(ch, lod); this.dropStarter(); } else left = true; }
    this.dressWant = left;
    return builds;
  }
  // jumps further off than q.featNear are drawn by fewer of their corners (src/lod.js coarsePick), each for itself: a chunk has dozens
  featDetail(x, z) {
    for (const ch of this.pieces()) if (ch.lod === 0 && ch.geo[0] && ch.geo[0].feat) detailParts(ch.geo[0].feat, x, z, this.q.featNear);
  }
  // every dressing chunk within r of (x, z) shows a version (the start must not pop its trail in)
  dressedNear(x, z, r) {
    const S = this.starter; if (S && S.lod === 0 && x - r >= S.b[0] && x + r <= S.b[1] && z - r >= S.b[2] && z + r <= S.b[3]) return true;
    for (const t of this.tiles.values()) for (const ch of t.dress || []) if (ch.lod < 0 && rectDist(ch.b, x, z) < r) return false;
    return true;
  }
  *dressing(b, far) {
    const inside = (p) => p.x >= b[0] && p.x < b[1] && p.z >= b[2] && p.z < b[3];
    const pos = [], col = [], idx = [], trl = [], way = [], bmp = [], owes = []; let bumpy = false;
    const dirt = new THREE.Color('#77604a'), dirtDark = new THREE.Color('#5c4633'), track = new THREE.Color('#8d7b66');
    const ground = (x, z) => this.terrain.height(x, z);   // ribbons keep a vertex where the line bends or the ground does (src/lod.js)
    const opt = far ? DRESS.ribbonFar : DRESS.ribbonNear;
    for (const tr of this.trails) {
      if (tr.kind === 'run' || tr.lane) continue;
      if (tr.box && (tr.box[1] < b[0] || tr.box[0] >= b[1] || tr.box[3] < b[2] || tr.box[2] >= b[3])) continue;
      if (!tr.samples) continue;   // (made when they are asked for: only of those that come by here)
      const S = tr.samples;
      let run = [];
      const flush = function* () {
        const from = trl.length / 3, st = stony(tr);
        let line = run.length >= 2 ? yield* thinning(run, ground, { ...opt, side: tr.width / 2 + TREAD.SH }) : null, m = S.length - 1;
        // a loose end of a trail comes out of the ground (or the trail it leaves) over its first sample's length
        if (line && m > 2) { if (line[0] === S[0] && line[1] !== S[1] && this.looseEnd(tr, 0)) line.splice(1, 0, S[1]); if (line[line.length - 1] === S[m] && line[line.length - 2] !== S[m - 1] && this.looseEnd(tr, 1)) line.splice(-1, 0, S[m - 1]); }
        const Z = far ? [] : this.bumpsOn(tr).filter((q) => q.deep !== 0);
        if (line && Z.length) line = withRows(line, S, Z);
        if (line && !far) { yield; line = atFeet(line, (x, z) => this.features.height(x, z), JUMP.RIB); yield; }
        if (line) yield* this.ribboning(line, tr, pos, col, idx, trl, tr.kind === 'track' ? track : tr.kind === 'mtb' ? dirtDark : dirt, far);
        for (let i = from; i < trl.length / 3; i++) { way.push(0, st); let v = 0; for (const q of Z) v = Math.max(v, swell(q, q.deep || 0, trl[i * 3 + 1])); bmp.push(v); if (v) bumpy = true; }
        if (Z.some((q) => q.deep === undefined && q.b > trl[from * 3 + 1] && q.a < trl[trl.length - 2])) owes.push([tr, from, trl.length / 3]);
        run = [];
      }.bind(this);
      for (let i = 0; i < S.length; i++) {
        if (this.bridges.on(S[i].x, S[i].z, 0, true, tr.id)) { if (run.length) yield* flush(); continue; }   // the deck is the trail here
        if (inside(S[i])) { if (!run.length && i > 0) run.push(S[i - 1]); run.push(S[i]); }
        else if (run.length) { run.push(S[i]); yield* flush(); }
        if (!(i & 63)) yield;
      }
      yield* flush();
    }
    const out = { rib: null, feat: null, wood: null };
    if (idx.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
      g.setAttribute('trl', new THREE.Float32BufferAttribute(trl, 3));
      g.setAttribute('way', new THREE.BufferAttribute(new Float32Array(way), 2)); if (bumpy || owes.length) g.setAttribute('bmp', new THREE.Float32BufferAttribute(bmp, 1)); if (owes.length) g.userData.owes = owes; g.userData.across = far ? 3 : 5; this.layWay(g);
      yield; this.lean(g, pos, trl); yield;
      g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
      out.rib = g; yield;
    }
    // jumps, rollers and berms whose centre is in this chunk (src/lod.js featureGrid: polar grids for berms)
    const fl = (this.featureList || []).filter((f) => { if (f.step && f.x > b[0] - DROP.ROOM && f.x < b[1] + DROP.ROOM && f.z > b[2] - DROP.ROOM && f.z < b[3] + DROP.ROOM) this.features.settle(f); return inside(f); });
    if (fl.length) {
      const fp = [], fi = [], fh = [], fr = [], fd = [], turf = [], cast = [], beams = [], base = (x, z) => this.terrain.base(x, z), epoch = this.terrain.epoch || 0; let timber = null;
      for (const f of fl) {
        const gr = featureGrid(f, far, featureProfile, featureHeight), span = f.wood ? planked(f, dropOf(f, base)) : null;
        const [foot, top] = dirtWide(f, this.trails.find((t) => t.id === f.trail));
        const i0 = fi.length, v0 = fp.length / 3, w0 = timber ? timber.pos.length / 3 : 0;
        if (span) { woodJump(timber ||= parts(), f, gr.as.slice(0, gr.na), base, (x, z) => featureHeight(f, x, z, base, epoch), far); }
        if ((f.gap || f.kind === 'drop') && !far) gapStakes(timber ||= parts(), f, base, (x, z) => featureHeight(f, x, z, base, epoch));
        if (f.wall) woodWall(timber ||= parts(), f, gr, base, far);
        if (timber) { const w1 = timber.pos.length / 3; if (w1 > w0) beams.push({ start: w0, count: w1 - w0, ...ballOf(timber.pos, w0, w1) }); }
        const hid = f.town ? () => true : f.wall ? (k) => planks(f, gr.as[k], gr.ls[k] * f.w) : span && ((k) => Math.abs(gr.ls[k]) < 1.001 && gr.as[k] >= span[0] && gr.as[k] <= span[1]);
        featureCells(gr, v0, fi, hid); turf.push([f, gr.hs.length]);
        for (let k = 0; k < gr.hs.length; k++) {
          const x = gr.xs[k], z = gr.zs[k], hgt = span ? featureHeight(f, x, z, base, epoch) : gr.hs[k];
          fp.push(x, this.terrain.base(x, z) + hgt + (f.kind === 'berm' ? bankLift(hgt) : hgt < 0.02 ? -0.02 : 0.04) + (far ? 0 : lumpAt(x, z, gr.ls[k], hgt) * (f.kind === 'drop' && gr.as[k] > edgeOf(f) - 0.3 ? 2.4 : 1)) - (f.wall && gr.ls[k] === 1 && hid(k) ? LADDER.SUNK : sunkAt(span, gr.as[k], gr.ls[k], hgt)), z);
          fh.push(hgt); fr.push(gr.ls[k], gr.as[k], 0); fd.push(belowLip(f, gr.as[k]), foot, top);
        }
        if (fi.length > i0) cast.push({ start: i0, count: fi.length - i0, ...ballOf(fp, v0, fp.length / 3), fine: Uint32Array.from(fi.slice(i0)), rough: far ? null : Uint32Array.from(featureCells(gr, v0, [], hid, coarsePick(gr))), off: false });
        yield;
      }
      if (fi.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
        g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(fp.length / 3 * 4).map((_, i) => (i % 4 === 3 ? 1 : 0)), 4));
        g.setAttribute('fh', new THREE.Float32BufferAttribute(fh, 1)); g.setAttribute('ride', new THREE.Float32BufferAttribute(fr, 3)); g.setAttribute('lip', new THREE.Float32BufferAttribute(fd, 3));
        g.userData.turf = turf; g.userData.parts = cast; this.growTurf(g); yield;
        g.setIndex(fi); g.computeVertexNormals(); g.computeBoundingSphere();
        out.feat = g; yield;
      }
      if (timber) { out.wood = timberMesh(timber); out.wood.userData.parts = beams; }
    }
    return out;
  }
  // the colour of the ground round a jump, as the ground draws it (linear albedo); null: its photo isn't here yet
  turfAt(f) {
    const o = [0, 0, 0], r = f.halfW + 2; let n = 0;
    for (const s of [-r, r]) { const c = this.coverAt(f.x - f.dz * s, f.z + f.dx * s); if (c) { n++; const l = c.map((v) => srgbToLinear(v / 255)), veg = Math.max(0.6, coverOf(...l).veg), g = meadow(l, MEADOW_U.value), e = meadow(l, EARTH_U.value), ash = ASH_U.value ? ashShare(l) : 0; for (let i = 0; i < 3; i++) o[i] += (g[i] * veg + e[i] * (1 - veg)) * (1 - ash) + l[i] * ash; } }
    if (!n) return null;
    const cv = this.canopyAt(f.x, f.z) || 0;
    return turfLift(photoAlbedo(o.map((v) => v / n))).map((v, i) => v + (LITTER.DUFF[i] - v) * cv * LITTER.K);   // under trees: the forest floor
  }
  // paints a feature mesh's jumps in it: when it is built, and again when the photo under it comes in
  growTurf(g) {
    const C = g.attributes.color, R = g.attributes.ride; let o = 0;
    for (const [f, n] of g.userData.turf) {
      const c = this.turfAt(f), w = woodsRound((x, z) => this.canopyAt(x, z), f.x, f.z), stone = this.ofStone(f);
      const edge = f.kind === 'drop' ? edgeOf(f) - 0.3 : Infinity;   // (the face of a drop is rock)
      for (let i = o; i < o + n; i++) { if (c) C.array.set(c, i * 4); if (R.array[i * 3 + 1] > edge) R.array[i * 3 + 2] = FACED; else if (stone) R.array[i * 3 + 2] = -1; else if (w !== undefined) R.array[i * 3 + 2] = w; }
      o += n;
    }
    C.needsUpdate = R.needsUpdate = true; this.tintSoon(g);
  }
  // how light a jump's dirt is there, in its turf colour's fourth number
  tintJumps(g) {
    const C = g.attributes.color; let o = 0;
    for (const [f, n] of g.userData.turf) { const t = this.patchAt(f.x, f.z, -f.dz, f.dx, f.halfW, woodsRound((x, z) => this.canopyAt(x, z), f.x, f.z)), a = t ? 0.3 * t[0] + 0.59 * t[1] + 0.11 * t[2] : 1; for (let i = o; i < o + n; i++) C.array[i * 4 + 3] = a; o += n; }
    C.needsUpdate = true;
  }
  // which way each vertex goes when the trail is drawn wider far off (src/slender.js); trails of several widths may share a mesh
  // the water at (x, z) at rest, for src/stir.js: out: its depth (m), and how fast it runs along x and z (m/s)
  standing(x, z, out) {
    if (WET[3] > ICE.BEARS || this.onWood(x, z)) return 0; const g = this.groundOrNull; if (g && this.water.creeks.flowAt(x, z, g, WET[0], out) > 0) return out[0];
    const deep = this.deepAt(x, z); return (out[0] = deep > 0 ? deep : WET[0] > 0.5 ? this.poolAt(x, z, 0.1) * 0.06 : 0);
  }
  // may there be any within r m?
  waterBy(x, z, r) { return !!this.water && WET[3] <= ICE.BEARS && (WET[0] > 0.5 || this.water.creeks.near(x, z, r) || !!this.water.index && this.water.index.near(x, z).length > 0); }
  // is there a puddle at (x, z)? 0: none, up to 1: right in it. The same sums as the trail's shader (less the grain of its shore)
  // (slack: how much further out its shore may lie, for the grain of it)
  poolAt(x, z, slack = 0) {
    const deep = this.deepAt(x, z); if (deep > 0) return Math.min(1, deep / 0.3);
    if (!(WET[0] > 0.5)) return 0;
    if (this.water && this.water.creeks.washAt(x, z) > 0 && !this.onWood(x, z)) return CREEK.DRY.POOL;   // (the wash runs)
    if (this.roads && this.roads.at(x, z)) { const h = (a, b) => this.height(x + a, z + b); return this.roads.pool(x, z, 1 / Math.hypot(1, (h(1, 0) - h(-1, 0)) / 2, (h(0, 1) - h(0, -1)) / 2)); }
    const n = this.index.nearest(x, z, 3, (t) => t.kind !== 'run' && t.samples), S = n && n.trail.samples; if (!S || S.length < 2 || this.features.height(x, z) > JUMP.RIB[0]) return 0;
    const hw = Math.max(n.trail.width / 2, 0.3); if (n.dist > hw * 0.9) return 0;
    let at = 1, u = 0, d = Infinity;
    for (let i = 1; i < S.length; i++) {
      const a = S[i - 1], ex = S[i].x - a.x, ez = S[i].z - a.z, k = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1))), q = (x - a.x - ex * k) ** 2 + (z - a.z - ez * k) ** 2;
      if (q < d) { d = q; at = i; u = k; }
    }
    const a = S[at - 1], b = S[at], L = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / L, dz = (b.z - a.z) / L, g = (this.height(x + dx, z + dz) - this.height(x - dx, z - dz)) / 2;
    const al = a.s + (b.s - a.s) * u, lat = (z - a.z) * dx - (x - a.x) * dz, over = puddleLevel(puddleDeep(al), rutSide(lat, hw), puddleBend(lat, al), 1 / Math.hypot(1, g)) - RAIN.PUDDLE.SHORE + slack;
    return Math.min(1, Math.max(0, over / 0.12));
  }
  lean(g, pos, trl) {
    const n = g.userData.across, S = new Float32Array(pos.length / 3 * 4);
    for (let i = 0; i < pos.length / 3; i += n) { const w = trl[(i + n - 1) * 3], share = []; for (let q = 0; q < n; q++) share.push(Math.abs(trl[(i + q) * 3]) / w); S.set(sidesOf(pos.slice(i * 3, (i + n) * 3), share), i * 4); }
    g.setAttribute('side', new THREE.BufferAttribute(S, 4));
  }
  // how deep in the woods each stretch of a trail mesh is (src/treadface.js): when it is built, and again when the photo comes in
  layWay(g) {
    const P = g.attributes.position.array, W = g.attributes.way, n = g.userData.across, mid = n >> 1, at = (x, z) => this.canopyAt(x, z);
    for (let i = 0; i + n <= W.count; i += n) { const w = woodsRound(at, P[(i + mid) * 3], P[(i + mid) * 3 + 2]); if (w !== undefined) for (let k = 0; k < n; k++) W.array[(i + k) * 2] = w; }
    W.needsUpdate = true; this.tintSoon(g); this.ford(g);
  }
  // where a trail goes through a creek its dirt gives way to the bed (src/creek.js fordFade): when it is built, and again when the water comes in (one a frame)
  ford(g) {
    const c = this.water && this.water.creeks; if (!c || !c.cells) return;
    const P = g.attributes.position.array, C = g.attributes.color, n = g.userData.across, was = g.userData.solid; let any = !!was;
    for (let v = 0; !any && v < C.count; v += n) any = c.washAt(P[(v + (n >> 1)) * 3], P[(v + (n >> 1)) * 3 + 2], 9) > -5;
    if (!any) return; const solid = g.userData.solid ||= Float32Array.from({ length: C.count }, (_, i) => C.array[i * 4 + 3]);
    for (let v = 0; v < C.count; v++) C.array[v * 4 + 3] = solid[v] * fordFade(c.washAt(P[v * 3], P[v * 3 + 2], 9));
    C.needsUpdate = true;
  }
  fordSoon() { this.toFord = new Set(); for (const ch of this.pieces()) for (const g of ch.geo) if (g && g.rib) this.toFord.add(g.rib); }
  // the dirt's own tint on the ground it lies on (src/soil.js patchTint): the ground on both sides of (x, z), hw m off; null: not in yet
  patchAt(x, z, nx, nz, hw, woods) {
    const S = this.soilWant; if (!S || this.fun) return null; const o = [0, 0, 0], r = hw + PATCH.SIDE; let n = 0;
    for (const s of [-r, r]) { const c = this.coverAt(x + nx * s, z + nz * s); if (c) { n++; const t = patchTint(c, S.k, woods, S.red); for (let i = 0; i < 3; i++) o[i] += t[i]; } }
    return n ? o.map((v) => v / n) : null;
  }
  // now, or as soon as it is known what the dirt round about looks like (tickSoil: one a frame)
  tintSoon(g) { if (this.fun) return; if (this.soilWant) { if (g.userData.across) this.tintWay(g); else this.tintJumps(g); } else (this.toTint ||= new Set()).add(g); }
  // a trail mesh's rows in it, evened out along the trail so that it changes over metres, not from one step to the next
  tintWay(g) {
    const P = g.attributes.position.array, C = g.attributes.color, T = g.attributes.trl.array, W = g.attributes.way.array, n = g.userData.across, m = Math.floor(C.count / n), was = g.userData.tint, to = new Float32Array(m * 3).fill(1), at = new Float32Array(m);
    for (let q = 0; q < m; q++) {
      const a = q * n, b = a + n - 1, dx = P[b * 3] - P[a * 3], dz = P[b * 3 + 2] - P[a * 3 + 2], L = Math.hypot(dx, dz) || 1, mid = a + (n >> 1); at[q] = T[mid * 3 + 1];
      const t = this.patchAt(P[mid * 3], P[mid * 3 + 2], dx / L, dz / L, T[mid * 3 + 2], W[mid * 2]), own = [0, 1, 2].map((i) => C.array[mid * 4 + i] / (was ? was[q * 3 + i] : 1)); if (own[1] > SOIL.REF[1] * 1.5) to.set(roadTint(t || [1, 1, 1], own, this.soilWant.k), q * 3); else if (t) to.set(t, q * 3);
    }
    const now = to.slice(), joined = (p, q) => Math.abs(at[q] - at[p]) < 40 && Math.hypot(P[(q * n) * 3] - P[(p * n) * 3], P[(q * n) * 3 + 2] - P[(p * n) * 3 + 2]) < 45;
    for (const way of [1, -1]) for (let q = way > 0 ? 1 : m - 2; q >= 0 && q < m; q += way) { const p = q - way; if (!joined(p, q)) continue; const e = Math.exp(-Math.abs(at[q] - at[p]) / PATCH.OVER); for (let i = 0; i < 3; i++) now[q * 3 + i] += (now[p * 3 + i] - now[q * 3 + i]) * e; }
    for (let q = 0; q < m; q++) for (let k = 0; k < n; k++) for (let i = 0; i < 3; i++) C.array[(q * n + k) * 4 + i] *= now[q * 3 + i] / (was ? was[q * 3 + i] : 1);
    g.userData.tint = now; C.needsUpdate = true;
  }
  // may a trail's dirt fade out at its beginning (end 0) or end (1)? On open ground, and on a trail that runs on through
  // there (its dirt is under it); not where it only meets another's end: the two are one trail, and it would gape
  looseEnd(tr, end) {
    const l = tr.loose ||= [null, null], R = 1.2; if (l[end] != null) return l[end];
    const last = (t) => t.pts[t.pts.length - 1], by = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < R, p = end ? last(tr) : tr.pts[0], tip = (t) => by(p, t.pts[0]) || by(p, last(t)), near = (is) => !!this.index.nearest(p.x, p.z, R, (t) => t !== tr && t.kind !== 'run' && is(t));
    return l[end] = !by(p, end ? tr.pts[0] : last(tr)) && (near((t) => !tip(t)) || !near(tip));
  }
  // where a trail meets another's end round a corner, or not quite: rounded off there, or a square corner sticks out of the bend and
  // a wedge of grass shows in it. No need where one runs straight on into the other
  roundEnd(tr, end) {
    const l = tr.rounds ||= [null, null]; if (l[end] != null) return l[end]; if (this.looseEnd(tr, end)) return l[end] = false;
    const way = (t, e) => { const P = t.pts, a = e ? P[P.length - 1] : P[0], b = e ? P[P.length - 2] : P[1], L = Math.hypot(a.x - b.x, a.z - b.z) || 1; return { x: a.x, z: a.z, dx: (a.x - b.x) / L, dz: (a.z - b.z) / L }; }, p = way(tr, end);   // out of the trail
    const on = (t) => [0, 1].some((e) => { if (t === tr && e === end) return false; const q = way(t, e); return Math.hypot(q.x - p.x, q.z - p.z) < 0.15 && q.dx * p.dx + q.dz * p.dz < -0.97; });
    return l[end] = !(on(tr) || this.index.nearest(p.x, p.z, 1.2, (t) => t !== tr && t.kind !== 'run' && on(t)));
  }
  ribbon(...a) { for (const _ of this.ribboning(...a)); }
  *ribboning(pts, tr, pos, col, idx, trl, color, far = false) {
    // five across: shoulder, tread edge, centre (the rut), tread edge, shoulder. The shoulders reach the
    // natural ground (TREAD.SH past the edge), so the benched tread and its fill read as one surface.
    // Far away three do (shoulder, centre, shoulder): the shader draws the edges from trl either way.
    const half = tr.width / 2, base = pos.length / 3, W = far ? [-(half + TREAD.SH), 0, half + TREAD.SH] : [-(half + TREAD.SH), -half, 0, half, half + TREAD.SH], nw = W.length;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b.x - a.x, dz = b.z - a.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const p = pts[i], S = tr.samples, up = S && ((p === S[0] && this.looseEnd(tr, 0)) || (p === S[S.length - 1] && this.looseEnd(tr, 1))) ? 0 : 1;
      for (const w of W) {
        const x = p.x - dz * w, z = p.z + dx * w;
        const fh = this.terrain.built(x, z);
        pos.push(x, this.trailY(x, z, fh), z);
        // on a jump or berm the built dirt is the trail: the ribbon fades out between JUMP.RIB metres of it (the jump's own
        // dirt has closed by then: before, grass showed through both, a row of flecks across the riding line), or
        // the two surfaces would cut through each other in hard-edged patches
        col.push(color.r, color.g, color.b, 0.92 * ribAlpha(fh) * up);
        trl.push(w, p.s || 0, half);
      }
      if (i) { for (let q = 0; q < nw - 1; q++) { const a0 = base + (i - 1) * nw + q, a1 = a0 + 1, b0 = a0 + nw, b1 = b0 + 1; idx.push(a0, a1, b0, a1, b1, b0); } }
      yield;
    }
    // where it only meets another's end: a little further, over the joint and fading (the two may lie some centimetres apart on the map,
    // and grass showed through as a line across the trail)
    // a round end: three more rows, each turned 30 degrees further until both sides meet (rows of nw, as lean() and layWay() take them)
    const S = tr.samples; if (S && pts.length > 1) for (const end of [0, 1]) {
      const p = end ? pts[pts.length - 1] : pts[0], o = end ? pts[pts.length - 2] : pts[1]; if (p !== (end ? S[S.length - 1] : S[0]) || this.looseEnd(tr, end)) continue; const round = this.roundEnd(tr, end);
      const L = Math.hypot(p.x - o.x, p.z - o.z) || 1, k = end ? 1 : -1, dx = (p.x - o.x) / L * k, dz = (p.z - o.z) / L * k; let last = end ? base + (pts.length - 1) * nw : base;
      for (const t of round ? [Math.PI / 6, Math.PI / 3, Math.PI / 2] : [0]) {
        const c = Math.cos(t), n = Math.sin(t) * k, row = pos.length / 3;
        for (const w of W) { const f = round ? Math.abs(w) * n : TREAD.LAP * k, x = p.x - dz * w * c + dx * f, z = p.z + dx * w * c + dz * f, fh = this.terrain.built(x, z); pos.push(x, this.trailY(x, z, fh), z); col.push(color.r, color.g, color.b, round ? 0.92 * ribAlpha(fh) : 0); trl.push(w, (p.s || 0) + f, half); }
        for (let q = 0; q < nw - 1; q++) { const a0 = (end ? last : row) + q, a1 = a0 + 1, b0 = (end ? row : last) + q, b1 = b0 + 1; idx.push(a0, a1, b0, a1, b1, b0); } last = row;
      }
    }
  }

  // the map's buildings, without the ones that are a lift's station (src/lifts.js builds those) and out of every bike trail's way
  setHouses() {
    if (!this.houses || (this.housed && this.housed[0] === this.houses && this.housed[1] === this.trails && this.housed[2] === this.lifts)) return; this.housed = [this.houses, this.trails, this.lifts];
    const keep = freeTrails(this.houses.filter((b) => !isStation(this.lifts, b.outer)), this.index), key = keep.map((b) => b.id + '/' + b.outer.length).join(); if (key === this.houseKey) return;
    this.houseKey = key; this.buildings.set(keep); this.eaves.set(this.buildings.list); this.waterEpoch = -1; if (keep.length) growFacades(this.loader, (fn) => this.upload(UPLOAD.image(1), fn));
  }

  // ---- lifts (src/lifts.js) ----
  // The lifts whose ground is all here go up, one a frame, the nearest to (x, z) first. Not behind the loading screen: a big park
  // has dozens, and on a slow phone the start waited a quarter of a second for them. Says whether one went up
  raiseLift(x, z) {
    let next = null, best = Infinity;
    for (const l of this.lifts) { if (this.liftLines.has(l.id) || !l.pts.every((p) => this.terrain.has(p.x, p.z))) continue; let d = Infinity; for (const p of l.pts) d = Math.min(d, (p.x - x) ** 2 + (p.z - z) ** 2); if (d < best) { best = d; next = l; } }
    this.liftsDue = !!next; if (!next) return false; const P = this.liftLines.add(next, (a, b) => this.terrain.ground(a, b)); if (next.rideable) this.bases.add(P); return true;
  }
  animate(dt) {
    wind.value += dt;
    const f = this.focus; if (f) this.liftLines.update(dt, f.x, f.z);
  }

  dispose() {
    this.disposed = true;
    if (this.lavaLake) this.lavaLake.dispose();
    if (this.lanes) this.lanes.dispose(); this.traps.dispose(); this.water.dispose(); this.stir.dispose(); this.buildings.dispose(); this.bridges.dispose(); this.roads.dispose(); this.street.dispose(); this.pave.dispose(); if (this.courts) this.courts.dispose(); if (this.graves) this.graves.dispose(); if (this.wayside) this.wayside.dispose(); if (this.golf) this.golf.dispose(); if (this.groves) this.groves.dispose(); if (this.hay) this.hay.dispose(); if (this.reeds) this.reeds.dispose(); if (this.boats) this.boats.dispose(); if (this.steam) this.steam.dispose(); if (this.rail) this.rail.dispose(); this.banks.dispose(); this.bases.dispose(); this.eaves.dispose(); this.liftLines.dispose(); this.signs.dispose();
    if (this.forest) this.forest.dispose();
    if (this.crags) this.crags.dispose();
    if (this.rocks) this.rocks.dispose();
    this.dropStarter(); this.firstLook.clear(); for (const t of [...this.tiles.values()]) this.dropTile(t);
    if (this.spireMat) this.spireMat.dispose();
    for (const b of this.backdrop.values()) this.loader.forget(BZ, b.tx, b.ty);
    for (const b of this.backdrop.values()) if (b.mesh) { b.mesh.geometry.dispose(); b.mesh.material.map && b.mesh.material.map.dispose(); b.mesh.material.dispose(); }
    for (const [key, b] of [...this.far]) this.dropFar(key, b);
    this.farRoot.removeFromParent();
    this.scene.remove(this.root);
  }
}

export { areaSteps, prepareArea, laySamples, resample } from './area.js';
export { DIFF, UNRATED, pointAt };
