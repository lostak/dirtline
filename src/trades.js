// The hotels, cafés, shops, huts and churches of the map (OpenFreeMap's `poi` layer, in the same tiles as the houses): each finds the
// house it is in and the wall it looks out of, so a village's houses are what they are in real life, by name. What that looks like:
// src/shopfront.js (signs), src/house-dress.js (awnings), src/buildings.js (shop windows, church towers). Pure (tested).
import { pxToLat, pxToLon } from './geo.js';
import { ringArea } from './water.js';
import { lot } from './house-style.js';

export const TRADE = {
  REACH: 12,                 // m: how far from a house its dot on the map may lie
  WALL: 3.2,                 // m: no sign on a shorter wall
  LONG: [2.2, 7.5, 9.5],     // m: a sign's length, least and most; and most for an inn
  ROOM: 3.4,                 // m of wall each one there needs
  LETTERS: 30,               // the longest name painted
};
const KINDS = [
  ['inn', /^(lodging)$/], ['food', /^(restaurant|fast_food|cafe|bar|beer|ice_cream|bakery)$/], ['bike', /^(bicycle|bicycle_rental)$/],
  ['shop', /^(shop|clothing_store|grocery|butcher|alcohol_shop|bank|hairdresser|laundry|pharmacy|music|art_gallery|post|car)$/],
];
export function kindOf(cls, sub) {
  if (cls === 'place_of_worship') return sub === 'christian' ? 'church' : null; if (/^(camp_site|caravan_site|shelter|artwork|ticket|vending|charging_station|post_box|parking)$/.test(sub || '')) return null;
  if (cls === 'shop' && /^(bicycle|sports|outdoor)$/.test(sub)) return 'bike'; const k = KINDS.find((q) => q[1].test(cls)); return k ? k[0] : null;
}
// the name as it is painted: Latin letters only, no legal tail, not longer than a board
export function signName(tags) {
  let n = [tags.name, tags['name:latin'], tags.name_en].find((v) => typeof v === 'string' && v && /^[\u0020-\u024f\u2010-\u201f\u2026\u20ac]+$/.test(v)); if (!n) return null;
  n = n.replace(/\s+/g, ' ').replace(/\s*(\(|\s[-–|]\s).*$/, (m, _, i) => (i > 1 ? '' : m)).replace(/\b(GmbH|Ltd\.?|Inc\.?|S\.?r\.?l\.?|LLC)\b.*$/i, '').trim(); if (n.length < 2) return null;
  while (n.length > TRADE.LETTERS && n.includes(' ')) n = n.slice(0, n.lastIndexOf(' ')); return n.length > TRADE.LETTERS ? null : n;
}
// One decoded tile -> [{ x, z, kind, sub, name }]; a dot in two tiles' rims is kept by the one it lies in
export function tradesFromTile(layers, z, tx, ty, frame) {
  const L = layers.poi, out = []; if (!L) return out; const E = L.extent;
  for (const f of L.features) {
    const p = f.geom[0] && f.geom[0][0]; if (f.type !== 1 || !p || p[0] < 0 || p[1] < 0 || p[0] >= E || p[1] >= E) continue; const kind = kindOf(f.tags.class, f.tags.subclass); if (!kind) continue;
    const name = signName(f.tags); if (!name && kind !== 'church') continue; const l = frame.toLocal(pxToLat((ty + p[1] / E) * 256, z), pxToLon((tx + p[0] / E) * 256, z)); out.push({ x: l.x, z: l.z, kind, sub: f.tags.subclass || '', name });
  }
  return out;
}

// Gives the houses their trades. at(x, z) -> the house there or null; road(x, z): is one there? b.trades: [{ kind, name, i: the wall (of the
// outline as src/buildings.js winds it), s: metres along it from its middle, w: the sign's length, id }], b.wall: the wall they are on, b.church
export const windOf = (b) => (ringArea(b.outer) > 0 ? [...b.outer].reverse() : b.outer);
export function houseAt(at, x, z) {
  const b = at(x, z); if (b) return b; for (let r = 3; r <= TRADE.REACH; r += 3) for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6, q = at(x + Math.cos(a) * r, z + Math.sin(a) * r); if (q) return q; } return null;
}
export function wallFor(b, x, z, at, road) {
  const r = windOf(b); let best = -1, low = Infinity;
  for (let i = 0; i < r.length; i++) {
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length], L = Math.hypot(bx - ax, bz - az); if (L < TRADE.WALL) continue; const ux = (bx - ax) / L, uz = (bz - az) / L, mx = (ax + bx) / 2, mz = (az + bz) / 2, out = (d) => [mx - uz * d, mz + ux * d];
    if (at(...out(2.5)) || at(...out(0.4))) continue;   // the neighbour's wall
    const t = Math.max(0, Math.min(L, (x - ax) * ux + (z - az) * uz)), d = Math.hypot(x - ax - ux * t, z - az - uz * t); let far = 4; while (far < 24 && !road(...out(far))) far += 4;
    const v = d * 0.7 + far * 0.5 - Math.min(L, 12) * 0.3 + (at(...out(6)) ? 5 : 0); if (v < low - 1e-9) { low = v; best = i; }
  }
  return best;
}
export function placeTrades(trades, at, road) {
  const of = new Map(); let n = 0;
  for (const t of trades) { const b = houseAt(at, t.x, t.z); if (!b) continue; if (t.kind === 'church') { b.church = true; n++; continue; } const l = of.get(b); if (l) l.push(t); else of.set(b, [t]); }
  for (const [b, all] of of) {
    if (b.church) continue; all.sort((p, q) => p.x - q.x || p.z - q.z || (p.name < q.name ? -1 : 1)); const seen = new Set(), l = all.filter((t) => !seen.has(t.name.toLowerCase()) && seen.add(t.name.toLowerCase())), r = windOf(b), rows = new Map();
    for (const t of l) { const i = wallFor(b, t.x, t.z, at, road); if (i < 0) continue; const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length], L = Math.hypot(bx - ax, bz - az), o = { ...t, i, L, a: ((t.x - ax) * (bx - ax) + (t.z - az) * (bz - az)) / L }; if (rows.has(i)) rows.get(i).push(o); else rows.set(i, [o]); }
    b.trades = []; let most = 0; for (const [i, row] of rows) {
      row.sort((p, q) => p.a - q.a || (p.name < q.name ? -1 : 1)); const L = row[0].L, m = Math.max(1, Math.floor(L / TRADE.ROOM)), k = row.slice(0, m), each = L / k.length;   // side by side in the order they lie in
      k.forEach((t, j) => b.trades.push({ kind: t.kind, sub: t.sub, name: t.name, i, s: (j + 0.5) * each - L / 2, w: Math.max(TRADE.LONG[0], Math.min(each - 0.8, t.kind === 'inn' ? TRADE.LONG[2] : TRADE.LONG[1], 1.4 + t.name.length * (t.kind === 'inn' ? 0.42 : 0.34))), room: each, id: Math.floor(lot(b.id, 40 + j + i * 7) * 1e6) })); if (k.length > most) { most = k.length; b.wall = i; }
    }
    n += b.trades.length; if (!b.trades.length) b.trades = null;
  }
  return n;
}
