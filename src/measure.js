// What a rider has done, in their own units: the numbers, and the words of an achievement. Written once in metres, kilometres and km/h
// (src/progress.js), read in feet, miles and mph by who rides in those. Pure.
const N = (v) => Math.round(v).toLocaleString('en-US');
export function measure(v, f, imperial = false) {
  if (f === 'm') return imperial ? `${N(v * 3.28084)} ft` : `${N(v)} m`;
  if (f === 'km') { const d = v / (imperial ? 1609.344 : 1000); return `${d.toFixed(d > 10 ? 0 : 1)} ${imperial ? 'mi' : 'km'}`; }
  if (f === 'kmh') return imperial ? `${Math.round(v * 2.23694)} mph` : `${Math.round(v * 3.6)} km/h`;
  if (f === 's') return v >= 120 ? `${Math.floor(v / 60)} min` : v < 10 ? `${(Math.floor(v * 10) / 10).toFixed(1)} s` : `${Math.floor(v)} s`;
  return Math.floor(v).toLocaleString('en-US');
}
// 'Descend 1,000 m' -> 'Descend 3,281 ft'
const OF = { m: [1, 'm'], km: [1000, 'km'], 'km/h': [1 / 3.6, 'kmh'] };
export const wordsIn = (text, imperial = false) => (imperial ? text.replace(/(\d[\d,]*(?:\.\d+)?) (km\/h|km|m)(?![\w/])/g, (_, n, u) => measure(Number(n.replace(/,/g, '')) * OF[u][0], OF[u][1], true)) : text);
// a map's scale bar: the first round length, in the rider's units, that is wider than `least` pixels -> { m, text }
const BARS = [[50, '50 m'], [100, '100 m'], [200, '200 m'], [500, '500 m'], [1000, '1 km'], [2000, '2 km']], FT = 0.3048, MI = 1609.344;
const BARS_US = [[200 * FT, '200 ft'], [500 * FT, '500 ft'], [1000 * FT, '1,000 ft'], [MI / 2, '½ mi'], [MI, '1 mi'], [MI * 2, '2 mi']];
export function scaleBar(pxPerM, imperial = false, least = 70) { const L = imperial ? BARS_US : BARS, [m, text] = L.find(([v]) => v * pxPerM > least) || L.at(-1); return { m, text }; }
