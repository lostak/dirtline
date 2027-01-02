// What colour the earth is where in the world, underfoot on a ridden trail in daylight: grey-brown over the granite and slate of the high mountains,
// red-brown in the old warm soils of the Appalachians and the Mediterranean, pale on pumice, dark on wet peat. From the air a forest hides it,
// so a photo can't tell; this is what is known of the soils of a region (their usual Munsell colours), as rough as the boxes are. Pure.
import { photoAlbedo, srgbToLinear } from './phototrue.js';

// [south, north, west, east, [r, g, b] as one sees it (sRGB), what]: the smallest box one stands in counts. null: known better from elsewhere (the red rock country of src/soil.js)
export const EARTHS = [
  // North America
  [48.2, 51.2, -128, -121, [104, 90, 73], 'coast mountains: volcanic and granite till'], [49, 54, -121, -114, [118, 104, 85], 'dry interior and Rockies of Canada'], [42, 46, -123, -120.4, [122, 103, 81], 'volcanic ash of the Cascades'],
  [36.3, 40.6, -121.6, -117.8, [131, 111, 86], 'granite and andesite of the Sierra'], [37.4, 37.8, -119.2, -118.8, [146, 131, 110], 'pumice at Mammoth'], [32, 36.3, -121, -114.5, [140, 114, 86], 'southern California'],
  [43, 45.2, -115.8, -113.4, [128, 111, 88], 'central Idaho'], [43, 49, -114, -108.5, [113, 98, 79], 'northern Rockies'], [40, 42, -112.3, -110.4, [124, 101, 78], 'Wasatch'], [37, 41.5, -108, -104.4, [124, 105, 83], 'granite grus of the Colorado Rockies'],
  [37.1, 37.5, -108.1, -107.6, [137, 121, 97], 'Mancos shale at Durango'], [35, 37, -106.6, -104.6, [130, 105, 80], 'Sangre de Cristo'], [34.3, 39.6, -113.4, -108.2, null, 'Colorado Plateau'],
  [34.5, 37.6, -95, -91, [128, 99, 71], 'cherty clay of the Ozarks'], [33.5, 37, -85.5, -79, [124, 91, 65], 'southern Appalachians'], [30, 35.5, -92, -76.5, [146, 97, 66], 'red clay of the South'], [37, 42, -82.5, -74, [112, 94, 72], 'central Appalachians'],
  [42, 49, -76, -66, [112, 90, 66], 'till of New England and Quebec'], [46, 48.5, -92.5, -84, [116, 90, 70], 'red-brown till of Lake Superior'],
  // Europe
  [55.8, 59, -7.8, -2.5, [104, 88, 69], 'granite grit and peat of the Highlands'], [50, 55.8, -6, 1.8, [105, 89, 71], 'England and Wales'], [52, 53.4, -4.8, -3.2, [99, 88, 75], 'slate and shale of Wales'], [57, 71, 4.5, 31, [98, 87, 72], 'till of Scandinavia'], [49, 53, 5.5, 19, [103, 91, 74], 'slate of the German uplands'],
  [45.2, 49, 5.4, 16.5, [109, 94, 74], 'slate and limestone of the Alps'], [35, 45.2, -10, 30, [146, 114, 82], 'red-brown earth of the Mediterranean'], [43.7, 44.7, 7.4, 10, [134, 108, 80], 'Liguria'],
  [42.2, 43.2, -1.8, 2.7, [112, 95, 73], 'schist and granite of the Pyrenees'],
  // Asia
  [30.9, 45.6, 129.5, 146, [97, 82, 64], 'volcanic ash and brown forest earth of Japan'],
  // the south
  [-47.5, -40.4, 166, 174.5, [120, 109, 90], 'grey schist of the Southern Alps'], [-39.6, -34, 172.5, 178.7, [116, 90, 64], 'volcanic ash of the North Island'], [-43.8, -40.4, 144.4, 148.6, [128, 104, 77], 'granite sand of Tasmania'], [-39.2, -34.5, 145.5, 150.5, [124, 106, 81], 'Australian Alps'],
  [-33, -17, 116, 143, [166, 96, 62], 'red centre of Australia'], [-19.2, -15.5, 144.9, 146.6, [141, 97, 66], 'red clay of the wet tropics'], [-34, -22, 143, 153.7, [134, 104, 76], 'eastern Australia'], [-35, -22, 16, 33, [150, 106, 74], 'southern Africa'], [-43.95, -43.5, 172.3, 173.2, [146, 124, 94], 'loess of the Port Hills'], [-41.7, -40.6, 172.6, 174.2, [134, 109, 78], 'weathered clay round Nelson'],
];
export const PLAIN = { WET: [108, 93, 74], DRY: [132, 114, 88], WARM: [142, 98, 66], WARMEST: 24 };   // where no box is: brown earth, dusty tan, and red-brown nearer to the equator than WARMEST where it rains
// the earth at a spot (dry: 0 .. 1 of its climate) -> sRGB bytes, or null
export function earthOf(lat, lon, dry = 0) {
  let best = null, size = Infinity; for (const e of EARTHS) { const [s, n, w, o] = e; if (lat < s || lat > n || lon < w || lon > o) continue; const a = (n - s) * (o - w); if (a < size) { size = a; best = e; } }
  if (best) return best[4]; const base = Math.abs(lat) < PLAIN.WARMEST ? PLAIN.WARM : PLAIN.WET; return base.map((v, i) => v + (PLAIN.DRY[i] - v) * dry);
}
// ... as the light of the game has to find it, to look like that on the screen: the picture's tone curve makes dark browns redder and deeper than they are
export const earthAlbedo = (c) => photoAlbedo(c.map((v) => srgbToLinear(v / 255)));
