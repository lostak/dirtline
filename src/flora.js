// Which wildflowers grow where: a meadow in Morzine has globeflowers, sage and red clover in it, one in Queenstown lupins, one in Moab
// globemallow. Few flowers are left in autumn: the late ones. src/grass.js plants them. Pure (tests/flora.accuracy.test.js)

// name: [colour (sRGB), height of a stem (m), the shape it is built in (src/grass.js flowerGeometry), late: still in flower in autumn]
const F = {
  lupine: ['#6a5cc8', 0.45, 'spike'], arnica: ['#f0c02a', 0.3, 'daisy'], paintbrush: ['#d4402c', 0.32, 'brush'], fleabane: ['#e9e4ef', 0.25, 'daisy'], fireweed: ['#cf4e93', 0.55, 'spike'],
  aster: ['#9a86d6', 0.32, 'daisy', 1], goldenrod: ['#e2b01e', 0.5, 'brush', 1], everlasting: ['#f1efe4', 0.3, 'globe', 1], columbine: ['#8fa6e6', 0.34, 'cup'],
  oxeye: ['#f6f4ec', 0.36, 'daisy'], susan: ['#f2a81c', 0.4, 'daisy'], redclover: ['#c65f8e', 0.2, 'globe'], milkweed: ['#e8772a', 0.36, 'brush'], coneflower: ['#c878a6', 0.45, 'daisy'], phlox: ['#c79ad8', 0.3, 'cup'],
  buttercup: ['#f7cf1c', 0.28, 'cup'], globeflower: ['#f3d437', 0.34, 'globe'], bellflower: ['#7a78d8', 0.26, 'cup'], sage: ['#5c4fb4', 0.38, 'spike'], crocus: ['#c9a0dc', 0.14, 'cup', 1], hawkbit: ['#f0b71e', 0.2, 'daisy', 1],
  foxglove: ['#c0569c', 0.7, 'spike'], campion: ['#e0609a', 0.36, 'cup'], knapweed: ['#9c56b4', 0.34, 'globe', 1], scabious: ['#7484d4', 0.34, 'globe', 1],
  poppy: ['#dc3218', 0.34, 'cup'], lavender: ['#8a78cc', 0.36, 'spike'], camomile: ['#f8f5ea', 0.24, 'daisy'], mallow: ['#c86cae', 0.36, 'cup', 1],
  billybutton: ['#f0c420', 0.3, 'globe'], snowdaisy: ['#fbfaf4', 0.22, 'daisy'], triggerplant: ['#d8619c', 0.4, 'spike'], bluebell: ['#6f86dc', 0.24, 'cup'], strawflower: ['#f0b428', 0.28, 'daisy', 1],
  russell: ['#8a5cc8', 0.6, 'spike'], russellpink: ['#dd7fb0', 0.58, 'spike'], mountaindaisy: ['#fbfaf3', 0.26, 'daisy'], hawkweed: ['#efc02c', 0.24, 'daisy', 1],
  globemallow: ['#e8743a', 0.4, 'cup'], marigold: ['#f4c622', 0.3, 'daisy', 1], penstemon: ['#cf4a5e', 0.42, 'spike'], rabbitbrush: ['#dcb42a', 0.4, 'brush', 1],
  mulesears: ['#f5c322', 0.5, 'daisy'], goldpoppy: ['#f28a1c', 0.28, 'cup'], monkeyflower: ['#ea9a48', 0.45, 'cup'], buckwheat: ['#efe2d2', 0.4, 'globe', 1], watsonia: ['#e77a9a', 0.7, 'spike'], capedaisy: ['#f49a2c', 0.24, 'daisy'], sugarbush: ['#d9688a', 0.55, 'globe', 1],
  daylily: ['#f2b32a', 0.5, 'cup'], burnet: ['#8e2f48', 0.5, 'globe', 1],
};
// much: how many of the meadow cells are in flower, against src/grass.js FLOWERS.SHARE (the Rockies'). The first box a place lies in counts: [S, N, W, E]
export const FLORA = {
  // (mule's ears by the hillside, and lupine and paintbrush between them: there is no meadow like it)
  butte: { of: ['mulesears', 'lupine', 'mulesears', 'paintbrush', 'columbine', 'fleabane'], late: ['aster', 'goldenrod'], much: 2.8, box: [38.6, 39.3, -107.4, -106.7] },
  chaparral: { of: ['goldpoppy', 'monkeyflower', 'lupine', 'buckwheat'], late: ['buckwheat'], much: 0.8, box: [32.3, 36, -121.6, -116.7] },
  cape: { of: ['watsonia', 'capedaisy', 'sugarbush', 'everlasting'], late: ['sugarbush', 'everlasting'], much: 1, box: [-35, -32, 17.5, 21] },
  japan: { of: ['daylily', 'bellflower', 'fireweed', 'burnet', 'oxeye'], late: ['burnet', 'scabious'], much: 1.4, box: [33, 46, 129, 146] },
  rockies: { of: ['lupine', 'arnica', 'paintbrush', 'fleabane', 'fireweed'], late: ['aster', 'goldenrod'], much: 1 },
  coast: { of: ['fireweed', 'oxeye', 'lupine', 'paintbrush', 'everlasting'], late: ['everlasting', 'aster'], much: 1, box: [41, 56, -130, -120.5] },
  desert: { of: ['globemallow', 'marigold', 'penstemon', 'paintbrush'], late: ['rabbitbrush', 'marigold'], much: 1, box: [33, 39.5, -114, -108.6] },
  east: { of: ['oxeye', 'susan', 'redclover', 'lupine', 'buttercup'], late: ['aster', 'goldenrod'], much: 1.1, box: [41, 50, -80, -60] },
  south: { of: ['susan', 'coneflower', 'milkweed', 'oxeye', 'phlox'], late: ['goldenrod', 'aster'], much: 1, box: [30, 41, -96, -74] },
  alps: { of: ['oxeye', 'buttercup', 'bellflower', 'redclover', 'sage', 'globeflower'], late: ['crocus', 'hawkbit'], much: 2.1, box: [44.4, 48.5, 5, 17] },
  south_eu: { of: ['poppy', 'lavender', 'camomile', 'mallow'], late: ['mallow'], much: 0.9, box: [35, 44.4, -10, 30] },
  north_eu: { of: ['buttercup', 'foxglove', 'oxeye', 'campion', 'knapweed'], late: ['scabious', 'knapweed'], much: 1.1, box: [48.5, 72, -11, 32] },
  australia: { of: ['billybutton', 'snowdaisy', 'triggerplant', 'bluebell'], late: ['strawflower'], much: 1.1, box: [-45, -10, 110, 155] },
  zealand: { of: ['russell', 'russellpink', 'mountaindaisy', 'buttercup', 'foxglove'], late: ['hawkweed'], much: 1.1, box: [-48, -34, 166, 179] },
};
export const LATE = 0.4;   // share of the summer's flowers that an autumn meadow has
const built = (names) => names.map((n) => [n, ...F[n]]), inside = ([S, N, W, E], lat, lon) => lat >= S && lat <= N && lon >= W && lon <= E;
export const floraName = (lat, lon) => { for (const [k, r] of Object.entries(FLORA)) if (r.box && inside(r.box, lat, lon)) return k; return 'rockies'; };
// { species: [[name, colour, height, shape, late], ..], much }
export function floraAt(lat, lon, autumn = false) { const r = FLORA[floraName(lat, lon)]; return { species: built(autumn ? r.late : r.of), much: r.much * (autumn ? LATE : 1) }; }
export const ROCKIES = built(FLORA.rockies.of);
