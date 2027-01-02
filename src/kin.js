// Which broadleaf trees grow where, so that a place has its own woods and not one tree for the whole world:
//   aspen   the Rockies from New Mexico to Montana: groves of thin, dead straight white stems with black eyes, light green
//           on top, in a belt of the mountain under the spruce. A grove is one plant and has a sharp edge.
//   gum     Australia: a tall smooth trunk, cream and grey where the bark has come off in strips, a rough foot, and an open
//           crown of separate clumps
//   birch   the North, Britain and the Alps: among the other hardwoods, one tree in so many has white bark (SHARE)
//   maple   everywhere else: the grey-barked hardwood of src/foliage.js
// Where the groves are: in the belt (aspenShare), in patches (groves), and the photo has a say: aspens are light and
// smooth from above, spruces dark with black gaps (paleWoods, in the tile worker). Pure (tested); the shapes are in src/foliage.js.
// box: south, north, west, east
export const ASPEN = {
  BOX: [35.4, 47.5, -114.6, -104], SHARE: 0.93, REST: 0.04,          // share of the trees that are aspens in a grove, and between groves
  LOW: (lat) => 2050 - 90 * (lat - 39), HIGH: (lat) => 3230 - 90 * (lat - 39), BLEND: 220,   // m
  PATCH: 105, EDGE: [0.44, 0.5],   // m across; how much grove there is (the noise it is cut from, 0 .. 1)
  SAY: 0.35,                       // how far a pale or dark photo moves that
};
export const BIRCH = [
  { box: [41.5, 52, -96, -57], share: 0.3 }, { box: [50.5, 71, -11, 32], share: 0.4 }, { box: [44.5, 50.5, 4, 25], share: 0.2 },
  { box: [48.3, 60, -128, -114], share: 0.35 }, { box: [35.5, 46, 136, 146], share: 0.4 },
];
const GUMS = [-44, -10, 112, 154], WET_TROPICS = [-19.2, -15.5, 144.9, 146.6];   // round Cairns the forest is rain forest: dark, closed crowns, no gums
// Tree ferns stand under the forest where it is mild and wet: Tasmania and the south-east corner of Australia, and New
// Zealand's North Island and west coast. SHARE: of the forest's sites, inside their gullies (GULLY: as the groves are cut), TOP: m, and none higher.
// [south, north, west, east, the share between the gullies]. LOW: and of the smaller ones under the trees, over the share there, from canopy LOW.FROM on
export const TREE_FERNS = { BOXES: [[-43.8, -40.5, 144.5, 148.6, 0.07], [-39, -37.2, 144.8, 149.5, 0.07], [-41.8, -34.3, 172.4, 178.7, 0.2], [-19.2, -15.5, 144.9, 146.6, 0.12]], SHARE: 0.34, LOW: { SHARE: 1.7, FROM: 0.25, SIZE: [0.3, 0.95] }, GULLY: [0.42, 0.56], TOP: 700, WOODS: 0.45 };
// What the bushes beside the trail are in flower with, where a place is known for it: [colour, share of them, 'low': only ever a cushion on the ground] each. The first
// box that fits. (The desert's sagebrush never is.)
export const BLOOMS = [
  { id: 'rhododendron', box: [33.5, 39.8, -84.8, -78], of: [['#c9729f', 0.34], ['#efe6ea', 0.12]] },           // southern Appalachians: and mountain laurel
  { id: 'meadowsweet', box: [40.5, 49, -80, -64], of: [['#e8dde0', 0.16], ['#c8779c', 0.08]] },                 // New England, Quebec: and sheep laurel
  { id: 'gorse', box: [49.8, 59, -11, 2], of: [['#eebb12', 0.12], ['#b06cb4', 0.55, 'low']] },                         // Britain and Ireland: and, most of all, heather
  { id: 'broom', box: [36, 44.5, -10, 12], of: [['#ecc21a', 0.26], ['#ece3ee', 0.12]] },                        // Mediterranean: and rock rose
  { id: 'alpenrose', box: [44.5, 48, 5.5, 16], of: [['#cc3f63', 0.3, 'low']] },                                        // Alps
  { id: 'fynbos', box: [-35, -33, 18, 20], of: [['#c8688c', 0.2], ['#ddd05a', 0.16]] },                        // the Cape: heaths and proteas
  { id: 'buckwheat', box: [32.4, 34.6, -119.6, -117.1], of: [['#ead9cf', 0.2], ['#dd8b3c', 0.07]] },             // the coast of southern California: and monkeyflower
  { id: 'wattle', box: [-44, -28, 140, 154], of: [['#efc62b', 0.24], ['#eeeae0', 0.14]] },                      // south-east Australia: and tea tree
  { id: 'kanuka', box: [-41.8, -34, 172.4, 179], of: [['#efeae6', 0.1], ['#ecc21a', 0.03]] },                    // New Zealand's North Island: green, most of it
  { id: 'manuka', box: [-47.5, -34, 166, 179], of: [['#efeae6', 0.26], ['#ecc21a', 0.12]] },                    // New Zealand: and broom
  { id: 'salal', box: [41.8, 60, -136, -121.7], of: [['#c9688f', 0.06], ['#ece8df', 0.05]] },                      // the wet coast of the north-west: green, nearly all of it; salmonberry, thimbleberry
  { id: 'spirea', box: [44, 56, -128, -114], of: [['#c9688f', 0.14], ['#ece8df', 0.1]] },                       // inland of it, British Columbia: and thimbleberry
  { id: 'cinquefoil', box: [35.4, 47.5, -114.6, -104], of: [['#ecc83a', 0.17], ['#d98aa6', 0.09]] },            // Rockies: and wild rose
  { id: 'whitethorn', box: [35, 41.5, -122.6, -118], of: [['#b9a9d8', 0.14], ['#e5c33f', 0.1]] },               // Sierra Nevada: and rabbitbrush
];
// The two blooms of where we are, as the shrubs' material reads them (r, g, b linear, share), and which of them the shrub at
// (x, z) carries: 0 or 1, or -1, none. The shader asks the same. TIPS: how young a painted leaf must be to be a flower; FAR: how much of
// a flowering bush is flower, from a way off
export const BLOOM = { A: { value: new Float32Array(4) }, B: { value: new Float32Array(4) }, PER_M: [0.0971, 0.1213], MIX: [23.7, 13.9, 29], TIPS: [0.36, 0.6], FAR: 0.34, LOW: [false, false] };
export function setBlooms(of) {
  [BLOOM.A, BLOOM.B].forEach((u, i) => { const [hex, share] = of[i] || ['#000000', 0]; for (let c = 0; c < 3; c++) { const v = parseInt(hex.slice(1 + c * 2, 3 + c * 2), 16) / 255; u.value[c] = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; } u.value[3] = share; BLOOM.LOW[i] = !!(of[i] && of[i][2]); });
}
export function bloomAt(x, z) {
  const fr = (v) => v - Math.floor(v), u = fr(x * BLOOM.PER_M[0]), v = fr(z * BLOOM.PER_M[1]), h = fr(u * BLOOM.MIX[0] + v * BLOOM.MIX[1] + u * v * BLOOM.MIX[2]), a = BLOOM.A.value[3];
  return h < a ? 0 : h < a + BLOOM.B.value[3] ? 1 : -1;
}
export const bloomsAt = (lat, lon) => (BLOOMS.find((b) => inside(b.box, lat, lon)) || { of: [] }).of;
const inside = ([s, n, w, e], lat, lon) => lat >= s && lat <= n && lon >= w && lon <= e;
export const kinAt = (lat, lon) => (inside(ASPEN.BOX, lat, lon) ? 'aspen' : inside(GUMS, lat, lon) ? (inside(WET_TROPICS, lat, lon) ? 'maple' : 'gum') : birchAt(lat, lon) ? 'birch' : 'maple');
export const birchAt = (lat, lon) => (BIRCH.find((b) => inside(b.box, lat, lon)) || { share: 0 }).share;

// Sagebrush grows far beyond the desert (src/climate.js knows that one): over the open, sunny slopes of the mountain West, from the east side
// of the Sierra and the Cascades to the front of the Rockies, up to where it gets alpine. [south, north, west, east, the share of the
// shrubs on bare, dry ground that are]. FADE: m under that height over which they give out. SOIL: how bare the photo shows the ground, from the first to all of them
export const SAGE = { BOXES: [[35.4, 47.5, -117.5, -104.6, 0.88], [37, 39, -119.3, -117.5, 0.75], [39, 42, -120.4, -117.5, 0.5], [42, 47.5, -121.7, -117.5, 0.55], [32.4, 34.6, -119.6, -117.1, 0.7]], TOP: (lat) => 3150 - 90 * (lat - 39), FADE: 300, SOIL: [0.06, 0.42] };
export function sageShare(lat, lon, y) { const b = SAGE.BOXES.find((q) => inside(q, lat, lon)); return b ? b[4] * clamp01((SAGE.TOP(lat) - y) / SAGE.FADE) : 0; }

// Brush: where winters are mild and wet and summers dry, a hillside that is neither woods nor grass lies under a closed blanket of shrubs, hip to head
// high: the chaparral and sage scrub of California, the fynbos of the Cape, the maquis round the Mediterranean. From above it is grey, olive or blue-green,
// which read as gravel. [south, north, west, east, the share of such ground it covers]; TOP, FADE: m up to which it grows, and over which it gives out under
// that. HUE: how much redder than green (of the brightest, linear) the photo shows dry grass and earth, from .. fully; PALE: and how bright bare rock, a road
export const BRUSH = { BOXES: [[32.4, 34.9, -120.8, -116.7, 0.92], [34.9, 38.3, -123.1, -121.2, 0.6], [-34.9, -32.4, 18, 20.6, 0.9], [43.5, 44.4, 7, 10.3, 0.6], [38.8, 43.1, 8, 9.9, 0.85], [42.9, 43.9, 3, 7, 0.6], [36, 42.4, -1.5, 3.4, 0.55], [34.8, 40.5, 20, 28, 0.6], [-36.5, -30, -72, -70.2, 0.65]],
  TOP: 1500, FADE: 350, HUE: [0.1, 0.26], PALE: [0.4, 0.58], LAWN: [1.3, 1.6] };
export function brushShare(lat, lon, y = 0) { const b = BRUSH.BOXES.find((q) => inside(q, lat, lon)); return b ? b[4] * clamp01((BRUSH.TOP - y) / BRUSH.FADE) : 0; }
// how much of it the photo's colour (linear) lets be brush, 0 .. 1. JS twin of src/groundcover.js BRUSH_GLSL
export const brushy = (r, g, b) => (1 - ss(...BRUSH.HUE, (r - g) / Math.max(r, g, b, 1e-4))) * (1 - ss(...BRUSH.PALE, 0.3 * r + 0.59 * g + 0.11 * b)) * (1 - ss(...BRUSH.LAWN, g / Math.max(r, b, 1e-4)));

// How much moss grows on fallen logs and boulders under the trees, 0..1: little in the dry-summer mountains of the American
// West and round the Mediterranean, a coat of it in rain forest, a fair share elsewhere. [south, north, west, east, how much]
// Moor and tussock: where it is cool and wet, brown open ground in the photo is no bare earth. It is last year's moor grass, heather and bracken, on peat.
// [south, north, west, east, [r, g, b] at the ground's brightness (linear), how much of the brown ground is that]; the first box that fits
export const MOORS = [
  [49.8, 61, -11, 2, [1.16, 1.03, 0.58], 0.92],      // Britain and Ireland
  [57, 71.5, 4, 31, [1.12, 1.04, 0.6], 0.8],         // Scandinavia: fell heath, dwarf birch
  [62.5, 67, -25, -13, [1.05, 1.07, 0.6], 0.6],      // Iceland: moss heath
  [-47.5, -40.4, 166, 174.5, [1.3, 1.02, 0.5], 0.75],// New Zealand's South Island: golden tussock
  [-38.6, -35, 146, 149.6, [1.2, 1.03, 0.56], 0.5],  // Australian Alps: snow grass
];
export const moorAt = (lat, lon) => { const b = MOORS.find((q) => inside(q, lat, lon)); return b ? [...b[4], b[5]] : [1, 1, 1, 0]; };
export const MOSS = { REST: 0.72, BOXES: [[-43.9, -43.5, 172.4, 173.2, 0.3], [-35, -33, 18, 20, 0.25], [-43.8, -40.5, 144.5, 148.6, 1], [-47.5, -34.3, 166, 178.7, 0.95], [44, 61, -135, -121.9, 1], [42, 44, -124.6, -121.75, 1], [48.8, 52, -118.6, -115.8, 0.6], [50, 59, -11, 2, 0.95], [30, 52, -122, -102, 0.16], [32, 42, -124.5, -114, 0.16], [34, 44.6, -10, 28, 0.35]] };
export const mossAt = (lat, lon) => { const b = MOSS.BOXES.find((q) => inside(q, lat, lon)); return b ? b[4] : MOSS.REST; };
// rain forest: sword ferns where elsewhere there are bushes (src/understory.js lush)
export const RAIN_COAST = [41.8, 60, -136, -121.7], lushAt = (lat, lon) => inside(RAIN_COAST, lat, lon) || fernsAt(lat, lon);
export const fernsAt = (lat, lon) => TREE_FERNS.BOXES.some((b) => inside(b, lat, lon));
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), ss = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (i, j) => { let h = (i * 374761393 + j * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (u, v) => { const i = Math.floor(u), j = Math.floor(v), f = ss(0, 1, u - i), g = ss(0, 1, v - j); return (hash(i, j) * (1 - f) + hash(i + 1, j) * f) * (1 - g) + (hash(i, j + 1) * (1 - f) + hash(i + 1, j + 1) * f) * g; };
// 0 .. 1 at metres e east and n north, even over the land: patches PATCH across with smaller bays in their edges
export const groves = (e, n) => { const a = noise(e / ASPEN.PATCH, n / ASPEN.PATCH), b = noise(e / ASPEN.PATCH * 2.7 + 31, n / ASPEN.PATCH * 2.7 + 7); return clamp01(0.5 + (a * 0.72 + b * 0.28 - 0.5) * 1.35); };
// how much of a hillside at y m is the aspens' (0 .. 1)
export const beltAt = (lat, y) => ss(0, 1, (y - ASPEN.LOW(lat)) / ASPEN.BLEND + 0.5) * ss(0, 1, (ASPEN.HIGH(lat) - y) / ASPEN.BLEND + 0.5);
// the share of aspens among the trees at (lat, lon), y m up. pale: what the photo says, 0 (dark spruce) .. 1, null: nothing
export function aspenShare(lat, lon, y, pale = null) {
  const belt = beltAt(lat, y); if (!belt) return 0;
  const own = groves(lon * 111320 * Math.cos(lat * Math.PI / 180), lat * 111320), say = pale === null ? 0 : (pale - 0.5) * 2 * ASPEN.SAY;
  return belt * (ASPEN.REST + (ASPEN.SHARE - ASPEN.REST) * ss(...ASPEN.EDGE, own + say));
}

// the share of a wood's sites that carry a tree fern
export const fernShare = (lat, lon, y, rest = (TREE_FERNS.BOXES.find((b) => inside(b, lat, lon)) || [0, 0, 0, 0, 0])[4]) => (y > TREE_FERNS.TOP ? 0 : rest + (TREE_FERNS.SHARE - rest) * ss(...TREE_FERNS.GULLY, groves(lon * 111320 * Math.cos(lat * Math.PI / 180) + 5000, lat * 111320)));

// How pale and smooth the woods in a photo (n x n RGBA) are, G x G bytes: 128 where it can't say (no woods), up to 255 for a
// smooth light green crown roof, down to 0 for a dark one with black gaps. green(r, g, b): how much a pixel is of tree crowns
export const PALE = { G: 256, LIGHT: [38, 64], WOODS: 0.3, REACH: 5 };
export function paleWoods(px, n, green, G = PALE.G) {
  if (n % G) return null;
  const q = n / G, C = G * G, sum = new Float32Array(C), cnt = new Float32Array(C), out = new Uint8Array(C).fill(128);
  for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++, k += 4) {
    const r = px[k], g = px[k + 1], b = px[k + 2], l = 0.299 * r + 0.587 * g + 0.114 * b;
    // (the gaps between crowns belong to the woods: they are what makes a spruce wood dark)
    if (l > 6 && green(r, g, b) < 0.35 && l > 26) continue;
    const c = Math.floor(y / q) * G + Math.floor(x / q); sum[c] += l; cnt[c]++;
  }
  // over a (2 REACH + 1) square: a stand, not a tree
  const S = blur(sum, G, PALE.REACH), N = blur(cnt, G, PALE.REACH), need = PALE.WOODS * q * q;
  for (let c = 0; c < C; c++) if (N[c] >= need) out[c] = Math.round(255 * ss(...PALE.LIGHT, S[c] / N[c]));
  return out;
}
function blur(a, G, k) {
  const t = new Float32Array(G * G), o = new Float32Array(G * G), n = 2 * k + 1, c = (i) => (i < 0 ? 0 : i >= G ? G - 1 : i);
  for (let y = 0; y < G; y++) { let s = 0; const r = y * G; for (let i = -k; i <= k; i++) s += a[r + c(i)]; for (let x = 0; x < G; x++) { t[r + x] = s / n; s += a[r + c(x + k + 1)] - a[r + c(x - k)]; } }
  for (let x = 0; x < G; x++) { let s = 0; for (let i = -k; i <= k; i++) s += t[c(i) * G + x]; for (let y = 0; y < G; y++) { o[y * G + x] = s / n; s += t[c(y + k + 1) * G + x] - t[c(y - k) * G + x]; } }
  return o;
}
