// How people build where a park is: what a house there is covered and roofed with, how steep, what its windows are like. Boxes on the map,
// the first that fits; within one, each house has its own by its id. Pure (tested); src/buildings.js builds by it.
import { COAT, BAY } from './facade-paint.js';
const { PLASTER, SIDING, BOARDS, STONE, LOGS, BRICK, SLATE, TILES, SEAM, IRON } = COAT, B = BAY;
// doors: [kind, how many of ten], the rest the plain one
// band: [share of its houses, which of BAND (src/facade-band.js)] round the windows, on plaster
// peak: [share of its houses, coat, colours] of the triangle under a gable, where that is not of what the walls are of
// share: how many of ten are like this; coat, colours: the walls; base: another coat for the ground floor. upper, other: its windows (other: a few of
// them), ground: those of the ground floor; accents: shutters and doors; frames: 0 dark wood .. 1 white
const W = (share, coat, colours, o = {}) => ({ share, coat, colours, base: null, frames: [1], ...o });
const TIMBER = ['#5a4534', '#6b5440', '#4c3a2d', '#7a624a', '#87705a'], CREAM = ['#e6dfcf', '#ded3bd', '#efe9dc', '#d9cdb4', '#e3d6c2'];
const EARTH = ['#6b5a48', '#7a6a55', '#57503f', '#8a7a62', '#5f4a3a', '#75695c'], PAINT = ['#d9d6cc', '#c3c8c6', '#8f9b9a', '#b8ac93', '#7a2f28', '#5d6e74', '#e4e0d4', '#a39a84'];
export const PLACES = [
  // the Riviera: ochre and rose plaster, green shutters, low roofs of clay tiles
  { name: 'riviera', band: [0.75, [1]], doors: [[B.PANEL, 4], [B.PLANK, 3]], box: [42, 44.75, 6.5, 11], pitch: [0.3, 0.36], eave: 0.35, gable: 0.4, roofs: [[TILES, ['#a8593a', '#b56a45', '#9a5238', '#b87a55']]], tall: 22, balcony: 0.3, quoins: [0.3, '#e0d3bb'], chimney: 0.6, flowers: 0.3, solar: 0.1,
    walls: [W(10, PLASTER, ['#dcb583', '#e3c79c', '#d29a78', '#e8d6b0', '#cf8f6a', '#e9dcc4'], { upper: B.SHUTTERS, other: B.SHUTTERS, ground: B.SHUTTERS, accents: ['#2f5a3c', '#39654a', '#4a3a2a'] })] },
  // the Alps: plaster below, sun-burnt boards above, wide eaves over balconies; and much like them the Pyrenees
  { name: 'alps', band: [0.8, [1, 2, 2]], doors: [[B.PLANK, 6], [B.GLAZED, 1.5]], box: [44.75, 48.6, 5, 17], also: [42.2, 43.2, -2, 3.2], pitch: [0.36, 0.5], eave: 1.15, gable: 0.88, roofs: [[TILES, ['#6b4a3a', '#7a5140', '#5a4238', '#8a5a44']], [SLATE, ['#4d4c4c', '#5c5a57', '#443f3c']], [SEAM, ['#5a5c5c', '#4a4038']]], tall: 20, balcony: 0.85, wood: 0.5, quoins: [0.3, '#b5ada0'], peak: [[0.6, BOARDS, TIMBER]], chimney: 0.85, flowers: 0.7, solar: 0.22, rooflight: 0.35,
    walls: [W(5, BOARDS, TIMBER, { base: [PLASTER, CREAM], upper: B.SHUTTERS, other: B.CASEMENT, ground: B.SHUTTERS, accents: ['#7a3322', '#2f5238', '#6b4a30', '#efe9dc'], frames: [1, 1, 0.2] }),
      W(3, PLASTER, CREAM, { upper: B.SHUTTERS, other: B.CASEMENT, ground: B.CASEMENT, accents: ['#2f5238', '#6b4a30', '#7a3322', '#5a6a72'], frames: [1, 0.2] }),
      W(2, BOARDS, TIMBER, { base: [STONE, ['#8d877c', '#9a9284', '#7f7a70']], upper: B.CASEMENT, other: B.SHUTTERS, ground: B.SMALL, accents: ['#4a3020', '#7a3322'], frames: [0.15, 1] })] },
  // the low German hills: white walls, dark slate on the roof and often on the weather side
  { name: 'sauerland', band: [0.4, [1]], doors: [[B.GLAZED, 4], [B.PLANK, 2], [B.PANEL, 1]], box: [48.6, 54, 5, 15], pitch: [0.8, 0.95], eave: 0.5, gable: 0.8, roofs: [[SLATE, ['#3a3e44', '#44474c', '#33363b']]], tall: 16, balcony: 0.35, wood: 0.3, quoins: [0.2, '#b0a894'], peak: [[0.35, SLATE, ['#5a5f66', '#666a71', '#4d5157']], [0.25, BOARDS, TIMBER]], chimney: 0.8, flowers: 0.35, solar: 0.3, rooflight: 0.45,
    walls: [W(7, PLASTER, ['#ece9e2', '#e2ded4', '#f0ede6'], { upper: B.CASEMENT, other: B.CASEMENT, ground: B.CASEMENT, accents: ['#2f3a34', '#3a3e44', '#5a3322'] }), W(3, SLATE, ['#666a71', '#5a5f66', '#74777c'], { base: [PLASTER, ['#ece9e2', '#e2ded4']], upper: B.CASEMENT, other: B.SMALL, ground: B.CASEMENT, accents: ['#2f3a34', '#5a3322'] })] },
  // the Scottish Highlands: whitewashed or stone, slate roofs, small panes
  { name: 'highlands', band: [0.7, [3, 3, 1]], doors: [[B.PLANK, 3], [B.PANEL, 3]], box: [50, 60, -11, 2], pitch: [0.78, 0.92], eave: 0.22, gable: 0.92, roofs: [[SLATE, ['#474b52', '#3e4249', '#52555a']]], tall: 14, balcony: 0, wood: 0.2, quoins: [0.85, '#b3a78f'], chimney: 1, flowers: 0.2, solar: 0.08, rooflight: 0.45,
    walls: [W(6, PLASTER, ['#ebe8df', '#e0dccf', '#d8d4c8', '#efece4'], { upper: B.SASH, other: B.SASH, ground: B.SASH, accents: ['#2b3f55', '#5a2525', '#264534', '#333333'] }), W(3, STONE, ['#8f897e', '#7f7a71', '#9c9080'], { upper: B.SASH, other: B.SASH, ground: B.SASH, accents: ['#2b3f55', '#5a2525', '#264534'] }), W(1, SIDING, ['#6b5a48', '#57503f'], { upper: B.CASEMENT, other: B.PICTURE, ground: B.CASEMENT, accents: ['#333333'], frames: [0.2] })] },
  // Norway and Sweden: boards, painted with the red of the Falun mine or ochre, white trim, or tarred dark in the mountains
  { name: 'nordic', doors: [[B.PLANK, 4], [B.PANEL, 3], [B.GLAZED, 2]], box: [55.3, 71.5, 4, 31.6], pitch: [0.4, 0.5], eave: 0.55, gable: 0.85, roofs: [[SEAM, ['#3a3d40', '#4a4e50', '#2f3234']], [TILES, ['#8a4634', '#3c3a3a', '#7a3f30']]], tall: 14, balcony: 0.3, wood: 0.5, chimney: 0.7, flowers: 0.1, solar: 0.05,
    walls: [W(5, BOARDS, ['#7c2f24', '#86362a', '#702a20', '#8d3d2f'], { base: [STONE, ['#8a8780', '#77756f']], upper: B.PAIR, other: B.SASH, ground: B.PAIR, accents: ['#efeae0', '#2f4236', '#3a3a3a'] }), W(3, BOARDS, ['#4a3b30', '#584638', '#3f332b', '#6b5644'], { base: [STONE, ['#8a8780', '#6f6d68']], upper: B.PICTURE, other: B.PAIR, ground: B.PICTURE, accents: ['#7c2f24', '#2f4236', '#efeae0'], frames: [1, 0.1] }),
      W(2, SIDING, ['#dcc78f', '#e6e1d3', '#c9b06a', '#b9c0bb', '#e9e5da'], { upper: B.PAIR, other: B.SASH, ground: B.PAIR, accents: ['#4a5a4a', '#7c2f24', '#3a4652'] })] },
  // the mountains of Japan: brown boards and cream plaster, dark tiles or painted metal that sheds the snow
  { name: 'japan', doors: [[B.GLAZED, 5], [B.PLANK, 3]], box: [30, 46, 128, 146.5], pitch: [0.38, 0.5], eave: 0.75, gable: 0.7, roofs: [[SEAM, ['#5a3a30', '#3f4a55', '#44504a', '#6b4a3a']], [TILES, ['#3c4148', '#4a4e54', '#33373d']]], tall: 15, balcony: 0.3, wood: 0.5, chimney: 0.1, flowers: 0.1, solar: 0.15,
    walls: [W(5, BOARDS, ['#5f4636', '#6f5340', '#4c3a2e', '#7f624a'], { base: [PLASTER, ['#e2dac6', '#d9cfb8']], upper: B.PAIR, other: B.PICTURE, ground: B.PAIR, accents: ['#3a2c22', '#4a3a2e'], frames: [0.1] }), W(3, PLASTER, ['#e2dac6', '#d9cfb8', '#e9e3d4', '#cfc3aa'], { upper: B.PAIR, other: B.SMALL, ground: B.PICTURE, accents: ['#4a3a2e', '#3a2c22'], frames: [0.1, 1] }), W(2, SIDING, ['#b8ac93', '#a39a84', '#c9c3b4'], { upper: B.PAIR, other: B.PAIR, ground: B.PAIR, accents: ['#4a3a2e', '#5a3a30'] })] },
  // the desert: smooth stucco the colour of the ground, low roofs
  { name: 'desert', doors: [[B.PLANK, 4], [B.GLAZED, 3]], box: [31, 39.6, -115, -107.8], pitch: [0.26, 0.38], eave: 0.55, gable: 0.6, roofs: [[SEAM, ['#7a5a45', '#8a8478', '#6b4a3a']], [SLATE, ['#7f6a58', '#8d7c6a', '#6e5f52']], [TILES, ['#a8654a', '#96583f']]], tall: 9, balcony: 0.1, chimney: 0.3, flat: 0.35, solar: 0.25,
    walls: [W(8, PLASTER, ['#c9a585', '#b98d6d', '#d3b797', '#a97e62', '#c4a88c', '#d9c7ac'], { upper: B.PAIR, other: B.PICTURE, ground: B.PAIR, accents: ['#3f6a6a', '#6b3a28', '#4a3a2e'], frames: [0.15, 1] }), W(2, SIDING, EARTH, { upper: B.PAIR, other: B.PICTURE, ground: B.PAIR, accents: ['#6b3a28', '#3f4a3a'] })] },
  // the Cape: white walls, thatch-dark or iron roofs, green and brown doors
  { name: 'cape', doors: [[B.PANEL, 4], [B.PLANK, 3]], box: [-35, -33, 18, 20.5], pitch: [0.5, 0.72], eave: 0.3, gable: 0.8, roofs: [[IRON, ['#4f555a', '#6b6f70', '#4a5a50', '#8d9294']], [SLATE, ['#5a4c3e', '#66584a']], [TILES, ['#9a5a42', '#7a4a38']]], tall: 11, balcony: 0.12, chimney: 0.5, solar: 0.3, flowers: 0.15,
    walls: [W(8, PLASTER, ['#f1eee6', '#e9e4d8', '#f4f1ea', '#dfd6c4'], { upper: B.SASH, other: B.PAIR, ground: B.SASH, accents: ['#2f4a3a', '#4a3222', '#3a4652'] }), W(2, BRICK, ['#8f5a44', '#a06a50'], { upper: B.PAIR, other: B.PICTURE, ground: B.PAIR, accents: ['#e9e4d8', '#4a3222'] })] },
  // Tasmania, Victoria, Queensland and New Zealand: weatherboard and corrugated iron
  { name: 'south', doors: [[B.PANEL, 3], [B.GLAZED, 2]], box: [-48, -10, 140, 180], pitch: [0.42, 0.58], eave: 0.5, gable: 0.55, roofs: [[IRON, ['#8d9294', '#6b3a32', '#4a5a50', '#5c6468', '#a5a8a6', '#3f4a55']]], tall: 9, balcony: 0.3, wood: 0.2, peak: [[0.3, BOARDS, ['#e0ddd0', '#8f9a86', '#6b5a48', '#5c6468']]], chimney: 0.5, solar: 0.35, rooflight: 0.12, flowers: 0.06,
    walls: [W(7, SIDING, ['#e0ddd0', '#c9cfc6', '#d8cdb2', '#a9b5b8', '#8f9a86', '#b5a58c'], { upper: B.PAIR, other: B.PICTURE, ground: B.PAIR, accents: ['#5a2f28', '#2f4a42', '#3a4652'] }), W(2, BRICK, ['#8a4a38', '#9c6a50', '#7a4638'], { upper: B.PICTURE, other: B.PAIR, ground: B.PICTURE, accents: ['#e0ddd0', '#3a4652'] }), W(1, BOARDS, EARTH, { upper: B.PICTURE, other: B.PAIR, ground: B.PICTURE, accents: ['#333333'], frames: [0.1] })] },
  // the east of North America: clapboard and brick, white trim, steep roofs
  { name: 'east', doors: [[B.PANEL, 7]], box: [30, 52, -97, -60], pitch: [0.62, 0.85], eave: 0.42, gable: 0.78, roofs: [[SLATE, ['#4a4a4c', '#5a5048', '#3f4448', '#66594d']], [SEAM, ['#5a6a62', '#7a3a30', '#5f676b', '#8d9294']]], tall: 13, balcony: 0.15, wood: 0.25, quoins: [0.5, '#cfc6b4'], peak: [[0.35, SIDING, ['#e4e0d4', '#8f9b9a', '#7a6a55', '#5d6e74']]], chimney: 0.6, garage: 0.3, flowers: 0.22, solar: 0.08, rooflight: 0.12,
    walls: [W(7, SIDING, PAINT, { upper: B.PAIR, other: B.SHUTTERS, ground: B.PAIR, accents: ['#2b3a2f', '#24303c', '#5a2525', '#333333'] }), W(2, BRICK, ['#8a4a38', '#7a3f30', '#96604a'], { upper: B.SASH, other: B.PAIR, ground: B.SASH, accents: ['#24303c', '#2b3a2f'] }), W(1, LOGS, ['#7a5636', '#8a6440'], { base: [STONE, ['#857d70']], upper: B.PAIR, other: B.PICTURE, ground: B.PAIR, accents: ['#2b3a2f', '#5a2525'], frames: [0.25] })] },
  // and the mountains of the west, where nothing else fits either: stained boards on a foot of stone, big panes, metal roofs that shed snow
  { name: 'west', doors: [[B.GLAZED, 4], [B.PLANK, 2], [B.PANEL, 1]], box: [-90, 90, -180, 180], pitch: [0.55, 0.78], eave: 0.85, gable: 0.8, roofs: [[SLATE, ['#4a4540', '#5a5048', '#3f4246', '#665a4d']], [SEAM, ['#3f5a4c', '#5c4636', '#5f676b', '#6b3a2e', '#44505a']]], tall: 16, balcony: 0.45, wood: 0.4, peak: [[0.35, BOARDS, ['#6d4a2f', '#5b4634', '#57503f', '#8a6a48']]], chimney: 0.7, garage: 0.35, flowers: 0.2, solar: 0.12, rooflight: 0.15,
    walls: [W(4, SIDING, EARTH, { base: [STONE, ['#857d70', '#8f8577', '#77716a']], upper: B.PAIR, other: B.PICTURE, ground: B.PICTURE, accents: ['#2f4236', '#5a2a20', '#3a2a1e'], frames: [0.2, 1, 0.1] }), W(3, SIDING, [...EARTH, ...PAINT.slice(1, 4)], { upper: B.PAIR, other: B.PICTURE, ground: B.PAIR, accents: ['#2f4236', '#5a2a20', '#24303c'], frames: [1, 0.2] }),
      W(2, BOARDS, ['#6d4a2f', '#7d5a3a', '#5b4634', '#8a6a48'], { base: [STONE, ['#857d70', '#77716a']], upper: B.PICTURE, other: B.PAIR, ground: B.PICTURE, accents: ['#2f4236', '#3a2a1e'], frames: [0.1] }), W(1, LOGS, ['#8a6440', '#7a5636', '#96703f'], { base: [STONE, ['#857d70']], upper: B.PAIR, other: B.PICTURE, ground: B.PAIR, accents: ['#2f4236', '#5a2a20'], frames: [0.25] })] },
];
const inBox = (b, lat, lon) => !!b && lat >= b[0] && lat <= b[1] && lon >= b[2] && lon <= b[3];
export const placeAt = (lat, lon) => PLACES.find((p) => inBox(p.box, lat, lon) || inBox(p.also, lat, lon));
export const lot = (id, k) => { let h = (Math.imul(id | 0, 2654435761) + Math.imul(k + 1, 1597334677)) | 0; h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; h = Math.imul(h, 3266489917); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const pick = (a, r) => a[Math.min(a.length - 1, Math.floor(r * a.length))];
export const HUT = 38, HALL = 420;   // m2: smaller than the one it is a shed, larger than the other a hotel, a lodge or a hall
const peakOf = (list, id, coat) => { let t = lot(id, 132); const q = list.find((o) => (t -= o[0]) < 0); return q && !(q[1] === coat && coat !== SIDING) ? [q[1], pick(q[2], lot(id, 133))] : null; };
// its front door: how many of ten are of which kind there; a house of logs or boards has one of planks more often
export function doorKind(place, id, coat) { let t = lot(id, 134) * 10; if ((coat === LOGS || coat === BOARDS) && lot(id, 135) < 0.5) return B.PLANK; const q = (place.doors || []).find((o) => (t -= o[1]) < 0); return q ? q[0] : B.DOOR; }
// one house's own style. area m2, h metres to its eaves; colour: what the map says its walls are (or null)
export function houseStyle(place, id, area, h, colour = null) {
  let t = lot(id, 1) * 10, w = place.walls.find((q) => (t -= q.share) < 0) || place.walls[0]; const hut = area < HUT, hall = area > HALL, roof = pick(place.roofs, lot(id, 2) ** 1.5);
  // a big house is seldom of logs; a shed is of plain boards, with one small window and a barn's door
  if (hall && w.coat === LOGS) w = place.walls[0]; const boards = hut && place.name !== 'riviera' && place.name !== 'desert';
  const storeys = Math.max(1, Math.round(h / (hall ? 3.1 : 2.8)));
  return {
    coat: boards ? BOARDS : w.coat, colour: colour ? '~' + colour : pick(boards ? (place.name === 'south' || (place.name === 'nordic' && w.coat === BOARDS) ? w.colours : TIMBER) : w.colours, lot(id, 3)), base: hut || storeys < 2 ? null : w.base && [w.base[0], pick(w.base[1], lot(id, 4))],
    upper: hut ? B.SMALL : w.upper, other: hut ? B.SMALL : w.other, ground: hut ? B.SMALL : hall && lot(id, 5) < 0.5 ? B.SHOP : w.ground, door: hut ? B.BARN : hall ? B.FRENCH : doorKind(place, id, w.coat), garage: !hut && !hall && lot(id, 6) < (place.garage || 0),
    accent: pick(w.accents, lot(id, 7)), frame: pick(w.frames, lot(id, 8)), storeys, floor: h / storeys, seed: Math.floor(lot(id, 9) * 251),
    roof: roof[0], roofColour: pick(roof[1], lot(id, 10)), pitch: place.pitch[0] + (place.pitch[1] - place.pitch[0]) * lot(id, 11), eave: hut ? Math.min(0.35, place.eave) : place.eave * (0.85 + 0.3 * lot(id, 12)), gable: lot(id, 13) < (hut ? 1 : place.gable), flat: lot(id, 14) < (place.flat || 0) && !hut,
    flowers: !hut && lot(id, 18) < (place.flowers || 0), solar: !hut && lot(id, 19) < (place.solar || 0), rooflight: !hut && lot(id, 20) < (place.rooflight || 0), southern: place.name === 'south',
    quoins: !hut && place.quoins && lot(id, 131) < place.quoins[0] ? place.quoins[1] : null,   // (dressed stones at the corners: src/house-trim.js)
    peak: hut || !place.peak || w.coat === BOARDS || w.coat === LOGS ? null : peakOf(place.peak, id, w.coat),   // (what is under the roof at its ends, over the last storey: [coat, colour] or null for the same as the walls)
    band: !hut && place.band && lot(id, 136) < place.band[0] ? pick(place.band[1], lot(id, 137)) : 0,   // (a frame painted round its windows)
    chimney: !hut && !hall && lot(id, 15) < place.chimney, balcony: !hut && storeys > 1 && storeys < 7 && lot(id, 16) < place.balcony, wood: !hut && !hall && lot(id, 17) < (place.wood || 0), hut, hall, tall: place.tall,
  };
}
