// Who you rode with, for your replays and photos: everyone near you is recorded as they were drawn on your screen, on the clock of your
// own recording (src/replay.js), so that a replay shows them where they rode then, and can follow one of them instead of you.
// Pure: src/together.js says where they are, src/main.js draws what this gives back.
import { Recorder } from './replay.js';

// HZ: frames a second kept of each; NEAR: metres from you within which they are; MOST: riders at once, the nearest; GAP: s without
// a frame after which they were not there; LEAST: s they have to be in a replay to be in it at all; KEEP: s, as long as your own
export const COMPANY = { HZ: 20, NEAR: 150, MOST: 6, GAP: 0.35, LEAST: 0.5, KEEP: 600 };

export class Company {
  constructor() { this.all = new Map(); this.last = -1; }
  reset() { this.all.clear(); this.last = -1; }
  // riders: [{ id, d (m from you), who (how they look, their name), f (a frame: src/replay.js FIELDS) }], t: your recording's clock
  tick(t, riders) {
    const step = 1 / COMPANY.HZ; if (t < this.last) this.last = -1;
    if (t - this.last < step - 1e-6) return;
    this.last = Math.max(this.last + step, t - step); let n = 0;   // (HZ on average, whatever the screen's own rate)
    for (const r of riders) {
      if (n >= COMPANY.MOST) break; if (!(r.d <= COMPANY.NEAR)) continue; n++;
      let o = this.all.get(r.id); if (!o) this.all.set(r.id, o = { rec: new Recorder({ hz: COMPANY.HZ, keep: COMPANY.KEEP, start: 256 }) });
      o.who = r.who; const R = o.rec; if (R.n && t - R.end > COMPANY.GAP) R.cut();
      R.t = t; R.push(r.f);
    }
    // gone for longer than you can look back
    if (this.all.size > n) for (const [id, o] of this.all) if (t - o.rec.end > COMPANY.KEEP) this.all.delete(id);
  }
  // one of them landed something: secs after it began (as Recorder.note)
  note(id, t, secs, words, points) { const o = this.all.get(id); if (!o || t - o.rec.end > COMPANY.GAP) return false; o.rec.t = t; o.rec.note(secs, words, points); return true; }
  // everyone in your recording from `from` to `to`, the one who was there longest first
  clip(from, to) {
    const out = [];
    for (const [id, o] of this.all) { const c = o.rec.clip(from - COMPANY.GAP, to + COMPANY.GAP); if (c.length > 1) { const p = new Past(id, o.who, c, c.from - from); if (p.secs(0, to - from) >= COMPANY.LEAST) out.push(p); } }
    return out.sort((a, b) => b.secs(0, to - from) - a.secs(0, to - from) || (a.id < b.id ? -1 : 1));
  }
}

// One rider in a replay. off: the replay's time at which their own clip begins
export class Past {
  constructor(id, who, clip, off) { this.id = id; this.who = who; this.clip = clip; this.off = off; }
  // how they were t seconds into the replay, or null when they were not there
  at(t) {
    const c = this.clip, u = t - this.off, i = c.indexAt(u), slack = 1.5 / COMPANY.HZ; if (u < -slack || u > c.duration + slack) return null;
    if (i + 1 < c.length && c.ts[i + 1] - c.ts[i] > COMPANY.GAP) { if (u - c.ts[i] <= slack) return c.sample(c.ts[i]); return c.ts[i + 1] - u <= slack ? c.sample(c.ts[i + 1]) : null; }
    return c.sample(u);
  }
  // how long they were there between a and b
  secs(a, b) { const { ts } = this.clip; let s = 0; for (let i = 1; i < ts.length; i++) { const g = ts[i] - ts[i - 1]; if (g <= COMPANY.GAP) s += Math.max(0, Math.min(b, ts[i] + this.off) - Math.max(a, ts[i - 1] + this.off)); } return s; }
  // the moment nearest to t at which they were there
  nearest(t, end) {
    if (this.at(t)) return t; let best = null; for (const x of this.clip.ts) { const u = Math.max(0, Math.min(end, x + this.off)); if (this.at(u) && (best == null || Math.abs(u - t) < Math.abs(best - t))) best = u; } return best;
  }
  // what they landed, on the replay's clock
  get marks() { return this.clip.marks.map((m) => ({ ...m, t: m.t + this.off, id: this.id, name: this.who.name })); }
}
// Whom a photo shows besides the one it is of, for its caption: 'with Sam and Kim'
export const withWords = (names) => (!names.length ? '' : names.length > 3 ? `with ${names.length} riders` : `with ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ` : ''}${names[names.length - 1]}`);
