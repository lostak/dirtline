// Which shop sells what, which piece of a wall is whose, where its door is, and how far a shop is lifted to a street that climbs past its house.
// The same on every phone. Pure (tests/shops.accuracy.test.js); what is in the windows: src/ware-paint.js.
import { lot } from './house-style.js';
import { WARE, GOODS } from './ware-paint.js';

const OF = [
  [WARE.BAKERY, /^(bakery|ice_cream|pastry|confectionery|chocolate|candy)$/], [WARE.BOTTLES, /^(bar|beer|pub|biergarten|alcohol|alcohol_shop|wine|beverages|liquor)$/], [WARE.GROCER, /^(supermarket|convenience|grocery|greengrocer|deli|butcher|general|marketplace|farm|cheese|dairy|health_food|variety_store|department_store|mall)$/],
  [WARE.WEAR, /^(clothes|clothing_store|shoes|boutique|bag|bags|fashion|fabric|tailor|laundry|dry_cleaning|second_hand|ski)$/], [WARE.GIFTS, /^(gift|books|toys|art|art_gallery|craft|jewelry|stationery|newsagent|florist|perfumery|music|musical_instrument|photo|video|kiosk|antiques|houseware|interior_decoration|furniture|pottery|video_games)$/],
  [WARE.OFFICE, /^(bank|hairdresser|beauty|pharmacy|chemist|optician|post|post_office|copyshop|travel_agency|estate_agent|insurance|mobile_phone|electronics|computer|car|car_repair|hardware|doityourself|medical_supply|cosmetics|massage|tattoo)$/],
];
// what trade t (src/trades.js) sells; where the map does not say, most shops in a mountain village sell clothes or things to take home
export function wareOf(t) {
  if (t.kind === 'bike') return WARE.BIKES; const k = OF.find((q) => q[1].test(t.sub || '')); if (k) return k[0]; if (t.kind === 'food') return WARE.TABLES;
  const r = lot(t.id, 9); return r < 0.45 ? WARE.WEAR : r < 0.8 ? WARE.GIFTS : WARE.OFFICE;
}
// how much higher than the house's floor the shop's is, where the street climbs past it. r: the outline, low: how high the ground is at its corners
export function shopLift(t, r, low, base, top, floor) {
  if (!low || t.kind === 'inn') return 0; const a = r[t.i], j = (t.i + 1) % r.length, b = r[j], L = Math.hypot(b[0] - a[0], b[1] - a[1]), up = low[t.i] + (low[j] - low[t.i]) * Math.max(0, Math.min(1, 0.5 + t.s / L)) - base;
  const y = Math.min(up, top - base - floor); return up < GOODS.LIFT || y < 0.05 ? 0 : y;
}
// Wall i with n windows of w metres each, shared out among the trades on it: runs of windows [{ t, c0, c1 (the last one and one), door: the window its
// door takes the place of }] from the left. at: the window the house's own door is in, on this wall, or 255
export function shopRuns(trades, i, n, w, at = 255) {
  const on = trades.filter((t) => t.i === i).sort((p, q) => p.s - q.s); if (!on.length || !n) return []; const out = [];
  for (let c = 0; c < n; c++) { const x = (c + 0.5 - n / 2) * w; let t = on[0]; for (const o of on) if (Math.abs(o.s - x) < Math.abs(t.s - x) - 1e-6) t = o; const l = out[out.length - 1]; if (l && l.t === t) l.c1 = c + 1; else out.push({ t, c0: c, c1: c + 1, door: 255 }); }
  for (const o of out) o.door = at >= o.c0 && at < o.c1 ? at : o.c0 + Math.floor(lot(o.t.id, 8) * (o.c1 - o.c0)); return out;
}

// the pavement before the shops, ROOM metres deep: no tree grows there, one sees what they have. at(b, t) -> { x, z, nx, nz, ux, uz }: where on its wall one is
export class Fronts {
  constructor() { this.cells = new Map(); }
  set(houses, at) {
    const C = GOODS.CELL, D = GOODS.ROOM; this.cells = new Map(); for (const b of houses) for (const t of b.trades || []) {
      if (t.kind === 'inn') continue; const s = at(b, t), f = { ...s, half: t.room / 2 }, X = [], Z = []; for (const a of [-f.half, f.half]) for (const o of [0, D]) { X.push(s.x + s.ux * a + s.nx * o); Z.push(s.z + s.uz * a + s.nz * o); }
      for (let i = Math.floor(Math.min(...X) / C); i <= Math.floor(Math.max(...X) / C); i++) for (let j = Math.floor(Math.min(...Z) / C); j <= Math.floor(Math.max(...Z) / C); j++) { const k = i * 65536 + j, l = this.cells.get(k); if (l) l.push(f); else this.cells.set(k, [f]); }
    }
  }
  near(x, z) {
    if (!this.cells.size) return false; const l = this.cells.get(Math.floor(x / GOODS.CELL) * 65536 + Math.floor(z / GOODS.CELL)); if (!l) return false;
    for (const f of l) { const dx = x - f.x, dz = z - f.z, o = dx * f.nx + dz * f.nz; if (o > -0.5 && o < GOODS.ROOM && Math.abs(dx * f.ux + dz * f.uz) < f.half) return true; } return false;
  }
}
