// Your real rides on the screen: opened from a file, kept in a list, and on the mountain a list of the trails you rode, with your real time on each and that
// ride to race. Loaded when it is first asked for. What is read and worked out: src/realride.js.
import { REAL, RideBook, entry, foundIn, lineOf, readRide, timesOn, trailFrom, unpackRide } from './realride.js';
import { SAYS, codeOf, decodeTrail, survey } from './drawn.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const WHO = 'Your real self', REACH = 5900, MOSTLY = 0.8;   // m from a mountain's middle that can be ridden; the share of your ways down that has to lie in there
const SEND = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 12v7h16v-7M12 3v12M7 8l5-5 5 5"/></svg>';
const SEE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>';
export const dayOf = (at) => (at > 0 ? new Date(at * 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '');
// the featured mountain a ride was on: the one with the most of its ways down in reach, the nearest of those, or null. ways: src/realride.js waysDown
export function spotOf(ways, spots) {
  const P = ways.flatMap((w) => w.pts.filter((_, i) => i % 8 === 0 || i === w.pts.length - 1)); if (!P.length) return null; const kx = 111320 * Math.cos(P[0].lat * Math.PI / 180); let best = null;
  for (const s of spots) { if (Math.abs(s.lat - P[0].lat) > 1) continue; let n = 0, far = 0; for (const p of P) { const d = Math.hypot((s.lat - p.lat) * 111320, (s.lon - p.lon) * kx); far += d; if (d < REACH) n++; } const share = n / P.length, d = far / P.length; if (share >= MOSTLY && (!best || share > best.share + 0.02 || (share > best.share - 0.02 && d < best.d))) best = { s, share, d }; }
  return best && best.s;
}
async function bytesOf(file) {
  if (file.size > REAL.BYTES) return null; let b = new Uint8Array(await file.arrayBuffer());
  if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); return b;
}
export class RealRides {
  // o: spots (the featured mountains), go(place), toast, fmtTime, fmtLen, fmtAlt, dif(grade, est), best(route), fresh(): the list has changed
  constructor(o, store) { this.o = o; this.book = new RideBook(store); this.sure = false; }
  // files you chose or dropped on the page; one alone is ridden at once
  async open(files) {
    let last = null, n = 0, why = ''; for (const f of [...files].slice(0, REAL.KEEP)) {
      let r = null; try { const b = await bytesOf(f); r = b && readRide(b, f.name); } catch { /* not what it says it is */ } if (!r) { why = `There is no ride in ${f.name}. It takes GPX, TCX and FIT files.`; continue; }
      if (!r.legs.some((l) => l.every((p) => Number.isFinite(p.e)))) { why = `${f.name} says nothing of the height. Export it again with elevation.`; continue; }
      const e = entry(r); if (!e) { why = `${r.name} never goes downhill for long enough.`; continue; } const s = spotOf(unpackRide(e.w), this.o.spots); e.place = s ? s.name : ''; this.book.add(e); last = e; n++;
    }
    this.o.fresh(); if (why) this.o.toast(why, 6000); if (n === 1 && files.length === 1) this.ride(last.id); else if (n) this.o.toast(`${n} rides added.`, 3000);
  }
  ride(id) { const e = this.book.all.find((r) => r.id === id); if (!e) return; const s = spotOf(unpackRide(e.w) || [], this.o.spots); this.o.go(s ? { ...s, featured: true, real: e.id } : { name: 'Real ride', lat: e.lat, lon: e.lon, real: e.id }); }
  // ---- the list beside the globe ----
  html() {
    const all = this.book.all, o = this.o; return `<div class="realtop"><b>Race your real self</b><p>Open the file of a ride you did for real, from Strava, Garmin or any bike computer. You get the trails you rode, your real time on each, and your own ride to race.</p><button class="btn go" id="realOpen">Open a ride file</button><small class="muted">GPX, TCX or FIT. The file stays on this device.</small></div>`
      + all.map((r) => `<button class="card" data-ride="${esc(r.id)}"><b>${esc(r.name)}</b><div class="meta">${r.at ? `<span>${esc(dayOf(r.at))}</span>` : ''}<span>${esc(r.place || 'A place of your own')}</span></div><p>${r.n} ${r.n === 1 ? 'way' : 'ways'} down, ${o.fmtAlt(r.drop)} in all</p></button>`).join('') + (all.length ? `<button class="btn sm" id="realForget">${this.sure ? 'Really remove them all?' : 'Remove these rides'}</button>` : '');
  }
  forget() { if (!this.sure) { this.sure = true; this.o.fresh(); return; } this.sure = false; this.book.put([]); this.o.fresh(); }
  // ---- on the mountain ----
  // ride: the game's; worked out once for every trail map it gets
  found(ride) {
    if (!ride.place.real) return null; const was = ride.real; if (was && was.of === ride.listed) return was; const e = this.book.all.find((r) => r.id === ride.place.real), ways = e && unpackRide(e.w); if (!ways) return null;
    return (ride.real = { of: ride.listed, e, ...foundIn(ways, ride.listed, ride.frame) });
  }
  say(f) { const n = f.on.length, m = f.off.length, t = (k) => `${k} ${k === 1 ? 'trail' : 'trails'}`; return `${f.e.name}${f.e.at ? `, ${dayOf(f.e.at)}` : ''}. ${n ? `You rode ${t(n)} that ${n === 1 ? 'is' : 'are'} on the map${m ? `, and ${m} that ${m === 1 ? 'is' : 'are'} not` : ''}.` : m ? `None of it is on the map, but it can be built.` : 'Nothing of it is in reach here.'}`; }
  rows(f) {
    const o = this.o; return f.on.map((x, i) => { const r = x.route, b = o.best(r), won = b && b.time < x.best.secs; return `<div class="rrow"><button class="trow" data-real="${i}">${o.dif(r.diff, r.diffEst)}<span class="nm">${won ? '<span class="ck" title="You beat it">✓</span>' : ''}${esc(r.name)}${f.on.some((q) => q !== x && q.route.name === r.name) ? ` <small>${o.fmtLen(r.len)}</small>` : ''}${x.runs.length > 1 ? `<span class="pk" title="Times you rode it">${x.runs.length}×</span>` : ''}</span><span class="mt">${o.fmtTime(x.best.secs)}</span></button><button class="icon-btn" data-see="${i}" title="Watch your real ride" aria-label="Watch your real ride of ${esc(r.name)}">${SEE}</button><button class="icon-btn" data-send="${i}" title="Challenge a friend to beat it" aria-label="Challenge a friend to beat your real time on ${esc(r.name)}">${SEND}</button></div>`; }).join('')
      + f.off.map((x, i) => `<button class="trow" data-off="${i}"><span class="dif dn"></span><span class="nm">${esc(this.nameFor(f, i))}<span class="pk drw">NOT ON THE MAP</span></span><span class="mt">${o.fmtLen(x.len)}</span></button>`).join('');
  }
  nameFor(f, i) { return f.off.length > 1 ? `${f.e.name.slice(0, 24).trim()} ${i + 1}` : f.e.name; }
  // the same for a friend: a link that lets them race it (src/main.js challengeLink keeps every second point)
  sent(x, height) { return { route: x.route, time: x.best.secs, ghost: lineOf(x.best, x.route, height, REAL.EVERY / 2), real: true }; }
  // what the race needs (src/main.js ride.nextRival)
  rival(route, run, height) { return { route, ghost: lineOf(run, route, height), time: run.secs, name: WHO, look: '', real: true, flat: true }; }
  // a stretch that is on no map, as a trail: { t } or { why }. at: src/drawn.js survey's
  build(f, i, at, frame) { const x = f.off[i], T = trailFrom(x, this.nameFor(f, i)), I = survey(T.line, at); if (I.bad && I.bad !== 'far') return { why: SAYS[I.bad] }; const t = decodeTrail(codeOf(T.line, T, frame)); return t ? { t } : { why: 'That one can\'t be built here.' }; }
  // your best time on the trail that was built from it
  timed(f, i, route) { let best = null; for (const P of f.off[i].all) for (const r of timesOn(P, route, 0.75)) if (!best || r.secs < best.secs) best = r; return best; }
}
