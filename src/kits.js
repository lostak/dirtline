// Telling friends apart: a rider in the same everyday jersey as you, or as a friend, is drawn in another one on your screen,
// with their dot, arrow and list row to match. A jersey somebody earned is always shown as it is.
export class Kits {
  constructor(free) { this.free = free; this.shown = new Map(); }   // free: ids of the jerseys everybody has
  // mine: your jersey; riders: [{ id, jersey }]
  deal(mine, riders) {
    const was = this.shown, now = this.shown = new Map(), worn = new Set([mine]), left = [];
    for (const r of [...riders].sort((a, b) => (a.id < b.id ? -1 : 1))) {
      if (worn.has(r.jersey) && this.free.includes(r.jersey)) left.push(r); else { worn.add(r.jersey); now.set(r.id, r.jersey); }
    }
    for (const r of left) {
      let n = 0; for (const c of r.id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
      const open = this.free.filter((j) => !worn.has(j)), had = was.get(r.id), j = open.includes(had) ? had : open.length ? open[n % open.length] : r.jersey;   // (more riders than colours: their own)
      worn.add(j); now.set(r.id, j);
    }
  }
  of(r) { return this.shown.get(r.id) || r.jersey; }
}
