// The featured mountains by part of the world, the part nearest to you first. Which one that is goes by the clock's time zone (no question
// asked, nothing sent); the others follow by how far they are from it. Pure.
export const AREAS = [   // the first that fits; at: its middle
  { id: 'colorado', name: 'Colorado', at: [39, -106], has: (p) => /\bColorado$/.test(p.place) },
  { id: 'canada', name: 'Canada', at: [50.5, -119], has: (p) => p.lon < -50 && (p.lat > 48.9 || (p.lat > 45.02 && p.lon > -75)) },
  { id: 'pacific', name: 'Pacific coast', at: [40, -121], has: (p) => p.lon < -117.5 && p.lat > 20 },
  { id: 'west', name: 'Mountain West', at: [40, -111.5], has: (p) => p.lon < -103 && p.lat > 20 },
  { id: 'east', name: 'East & Midwest', at: [41, -78], has: (p) => p.lon < -50 && p.lat > 20 },
  { id: 'alps', name: 'Alps', at: [46.5, 9.5], has: (p) => p.lat > 44.6 && p.lat < 48 && p.lon > 5 && p.lon < 16.7 },
  { id: 'europe', name: 'More of Europe', at: [50, 0], has: (p) => p.lat > 35 && p.lon > -25 && p.lon < 45 },
  { id: 'south', name: 'Down Under', at: [-40, 160], has: (p) => p.lat < -9 && p.lon > 110 },
  { id: 'world', name: 'Japan & Africa', at: [20, 100], has: () => true },
];
export const areaOf = (p) => AREAS.find((a) => a.has(p));
const CANADA = /\/(Vancouver|Whitehorse|Dawson|Edmonton|Calgary|Regina|Winnipeg|Toronto|Montreal|Halifax|Moncton|St_Johns|Iqaluit|Yellowknife|Inuvik|Thunder_Bay|Glace_Bay|Goose_Bay|Creston|Fort_Nelson)/;
// 'America/Denver' -> 'colorado'; null where it says nothing
export function homeArea(zone) {
  const z = String(zone || '');
  if (/^America\/Denver|^US\/Mountain/.test(z)) return 'colorado'; if (CANADA.test(z) || /^Canada\//.test(z)) return 'canada';
  if (/\/(Los_Angeles|Anchorage|Juneau|Sitka|Nome|Tijuana|Honolulu)|^US\/(Pacific|Alaska|Hawaii)/.test(z)) return 'pacific'; if (/\/(Boise|Phoenix|Shiprock|Hermosillo|Ciudad_Juarez)|^US\/Arizona/.test(z)) return 'west';
  if (/^(America|US)\//.test(z)) return 'east'; if (/\/(Zurich|Vienna|Vaduz|Paris|Rome|Milan|Ljubljana|Monaco|Busingen)$/.test(z)) return 'alps'; if (/^(Europe|Atlantic)\//.test(z)) return 'europe';
  if (/^Australia\/|\/(Auckland|Chatham|Fiji|Noumea|Port_Moresby)$/.test(z)) return 'south'; if (/^(Asia|Africa|Indian)\//.test(z)) return 'world'; return null;
}
const far = (a, b) => { const r = Math.PI / 180, c = Math.sin(a[0] * r) * Math.sin(b[0] * r) + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.cos((a[1] - b[1]) * r); return Math.acos(Math.max(-1, Math.min(1, c))); };
// the mountains in their parts -> [{ id, name, spots }], home's first; in a part as they are listed, the new ones first (fresh(spot) -> is it new)
export function byArea(spots, home = null, fresh = () => false) {
  const from = (AREAS.find((a) => a.id === home) || AREAS[0]).at, L = AREAS.map((a) => ({ id: a.id, name: a.name, at: a.at, spots: [] }));
  for (const p of spots) L.find((a) => a.id === areaOf(p).id).spots.push(p);
  for (const a of L) a.spots = [...a.spots.filter(fresh), ...a.spots.filter((p) => !fresh(p))];
  return L.filter((a) => a.spots.length).sort((a, b) => far(from, a.at) - far(from, b.at)).map(({ id, name, spots }) => ({ id, name, spots }));
}
