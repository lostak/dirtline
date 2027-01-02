// Drawing a trail on the trail map: one finger draws the line, two move the map; what it is like shows as you draw (how long, how
// far down, how steep, where it climbs), then a name, what is to be built on it, and it is there to ride. The line itself: src/drawn.js. In the
// style "Custom" the pen puts pieces on that line instead: jumps, gaps, drops, walls ... (src/pieces.js), and a trail of yours can be opened again and changed.
import { SAYS, STYLES, codeOf, decodeTrail, joined, laid, lengthOf, survey, toneOf, wayOf } from './drawn.js';
import { DIFF, parseArea, pointAt } from './trails.js';
import { PIECES, WHY, filled, place, refit } from './pieces.js';
import { rng } from './geo.js';

const $ = (id) => document.getElementById(id);
export const TONES = { down: '#7fe3a1', steep: '#ffb347', flat: '#d8dcd2', up: '#ff6b6b' };
// the names it offers: the first that is not taken
const OWN = STYLES.findIndex((s) => s.id === 'own'), PICK = 26, SLOP = 6;   // px: how near a piece or the line a finger has to come; what it may move and still be a tap
const idOf = (p) => `${p.k}.${p.size}.${p.s}`, svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
export const freeName = (taken) => { const has = new Set(taken); for (let n = 1; ; n++) { const s = n > 1 ? `My trail ${n}` : 'My trail'; if (!has.has(s)) return s; } };

export class Maker {
  // o: map (the trail map), say(id), fmtLen, fmtAlt, frame() of the ride, at() (survey's), names() taken here, build(trail)
  constructor(o) {
    this.o = o; this.strokes = []; this.line = []; this.now = null; this.tones = []; this.where = null; this.style = 0; this.of = null; this.info = null; this.on = false; this.seen = 0;
    this.pieces = []; this.tool = 0; this.size = 1; this.way = null; this.past = []; this.held = null; this.why = ''; this.was = null; this.luck = 1;   // pieces: on the line `way`, as it will be built; tool: the one the pen puts there, or -1: it draws; past: to undo to; held: what a finger has hold of
    $('mkStyle').innerHTML = STYLES.map((s, i) => `<button data-v="${i}">${s.label}</button>`).join('');
    $('mkStyle').onclick = (e) => { const b = e.target.closest('button'); if (b) { this.style = Number(b.dataset.v); this.why = ''; this.lay(); this.render(); this.o.map.draw(); } };
    $('mkPieces').innerHTML = PIECES.map((p, i) => `<button data-v="${i}" aria-label="${p.label}">${svg(p.icon)}<span>${p.label}</span></button>`).join(''); $('mkPieces').onclick = (e) => { const b = e.target.closest('button'); if (b) { this.tool = Number(b.dataset.v); this.why = ''; this.render(); } };
    $('mkSize').innerHTML = ['S', 'M', 'L'].map((s, i) => `<button data-v="${i}" aria-label="${['Small', 'Medium', 'Large'][i]}">${s}</button>`).join(''); $('mkSize').onclick = (e) => { const b = e.target.closest('button'); if (b) { this.size = Number(b.dataset.v); this.render(); } };
    $('mkLine').onclick = () => { this.tool = this.tool < 0 ? 0 : -1; this.why = ''; this.render(); }; $('mkFill').onclick = () => this.fill();
    $('mkKey').innerHTML = [['down', 'Down'], ['steep', 'Steep'], ['up', 'Uphill']].map(([k, t]) => `<span><i style="background:${TONES[k]}"></i>${t}</span>`).join('');
    $('mkUndo').onclick = () => this.undo(); $('mkClose').onclick = () => this.close(); $('mkBuild').onclick = () => this.build();
    $('mkName').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
    o.map.onClose = () => this.close();
  }
  open() {
    const f = this.o.frame(); if (!f) return; if (this.of !== f) { this.of = f; this.forget(); }   // (a line begun here is still there when you come back to it)
    this.on = true; const m = this.o.map; m.root.classList.add('drawing'); if (m.scale < 0.4) m.scale = 0.4; m.hold(this); this.relay();
  }
  // quiet: nobody has to hear of it
  close(quiet = false) { if (!this.on) return; this.on = false; this.now = null; this.held = null; if (!quiet && this.onClose) this.onClose(); this.o.map.root.classList.remove('drawing'); if (this.o.map.pen === this) this.o.map.hold(null); }
  forget() { this.strokes = []; this.line = []; this.info = null; this.pieces = []; this.past = []; this.way = null; this.was = null; this.why = ''; this.tool = 0; $('mkName').value = ''; }
  // a trail that is there already, to be changed: its line, what is on it, its name
  load(t) {
    const f = this.o.frame(); if (!f) return; this.of = f; this.forget(); this.was = t.id; this.style = t.style; this.pieces = (t.pieces || []).map((p) => ({ ...p })); $('mkName').value = t.name;
    this.strokes = [{ pts: t.pts.map((g) => f.toLocal(g.lat, g.lon)), m: 0, done: true }]; this.open();
  }
  // ---- with others (src/planning.js) ----
  get busy() { return !!this.now || !!this.held; }   // a finger is on it
  // the trail as it stands, or null. What only keeps it from being built here yet (too short, a house in the way) is for its builder to see
  draft() { const I = this.info; return !this.on || !I || this.line.length < 2 ? null : this.decoded(this.style === OWN ? this.pieces : []); }
  // others changed it. p: what it is now (src/plans.js Plan); news.line: the line too
  take(p, news) {
    const t = p.trail, name = $('mkName'), had = new Set(this.pieces.map(idOf)), P = p.pieces, has = new Set(P.map(idOf)); if ((name.value.trim() || name.placeholder) !== t.name) name.value = t.name; this.style = t.style; this.why = '';
    // (Undo takes back what you did, never what they did)
    const past = this.past.map((L) => [...L.filter((q) => has.has(idOf(q)) || !had.has(idOf(q))), ...P.filter((q) => !had.has(idOf(q)) && !L.some((o) => idOf(o) === idOf(q)))].sort((a, b) => a.s - b.s));
    this.pieces = P; if (news.line) { this.strokes = [{ pts: t.pts.map((g) => this.of.toLocal(g.lat, g.lon)), m: 0, done: true }]; this.relay(); this.past = past; return; } this.past = past; this.lay(); this.render(); this.o.map.draw();
  }
  // all of the line in sight
  show() { const P = this.line, m = this.o.map; if (P.length < 2) return; const X = P.map((p) => p.x), Z = P.map((p) => p.z), x0 = Math.min(...X), x1 = Math.max(...X), z0 = Math.min(...Z), z1 = Math.max(...Z), r = m.cv.getBoundingClientRect(), wide = r.width > r.height; m.scale = Math.max(0.15, Math.min(1, (r.width - (wide ? 460 : 60)) / (x1 - x0 + 20), (r.height * (wide ? 0.8 : 0.42)) / (z1 - z0 + 20))); m.cx = (x0 + x1) / 2 + (wide ? 190 / m.scale : 0); m.cz = (z0 + z1) / 2 + (wide ? 0 : r.height * 0.22 / m.scale); m.draw(); }
  get same() { return this.strokes.length === 1 && !!this.strokes[0].done; }
  get putting() { return this.style === OWN && this.tool >= 0 && !!this.way; }
  // ---- pieces ----
  // the line as it will be built, and what is on it: after every change of the line they go to where they still fit
  lay() {
    const I = this.info; this.way = null; if (this.style !== OWN || !I || I.bad) return; const t = this.decoded([]); this.way = t && parseArea([wayOf(t)], this.of).trails[0]; if (!this.way) return;
    this.pieces = refit(this.way, this.pieces, this.land());
  }
  land() { const a = this.o.at(); return { ground: a.height, creek: a.creek || null, other: a.other ? (x, z, r) => a.other(x, z, r, this.was) : null }; }
  // how far along the line (x, z) is, and how far off it, m
  along(x, z) { let m = Infinity, s = 0; for (let q = 0; q <= this.way.len; q += 1) { const p = pointAt(this.way.pts, q), d = Math.hypot(p.x - x, p.z - z); if (d < m) { m = d; s = q; } } return [s, m]; }
  hit(x, z) { const k = this.o.map.scale; let best = null, m = Math.max(9, Math.min(PICK, 9 * k)) / k;   // (from far off they stand close: only the one under the finger)
    for (const p of this.pieces) { const q = pointAt(this.way.pts, p.s), d = Math.hypot(q.x - x, q.z - z); if (d < m) { m = d; best = p; } } return best; }
  // where they are on the map: the one in hand bigger
  marks() { return this.style === OWN && this.way && !this.now ? this.pieces.map((p) => { const q = pointAt(this.way.pts, p.s); return { x: q.x, z: q.z, icon: PIECES[p.k].icon, held: !!this.held && p === this.held.p }; }) : []; }
  remember() { this.past.push(this.pieces.map((p) => ({ ...p }))); if (this.past.length > 50) this.past.shift(); }
  put(p, others) { const r = place(this.way, p, others, this.land()); this.why = r.why ? WHY[r.why] : ''; return r.p; }
  grab(x, z) {
    let p = this.hit(x, z); const fresh = !p, was = this.pieces; if (fresh) {
      const [s, m] = this.along(x, z); if (m > PICK * 1.4 / this.o.map.scale) { this.why = ''; this.held = { p: null }; this.render(); return; }
      p = this.put({ k: this.tool, size: PIECES[this.tool].sizes.length > 1 ? this.size : 0, s }, was); if (!p) { this.held = { p: null }; this.render(); return; }
    }
    this.remember(); this.held = { p, fresh, x, z, moved: false, rest: was.filter((q) => q !== p) }; this.pieces = [...this.held.rest, p]; this.render();
  }
  drag(x, z) {
    const H = this.held; if (!H.p || (!H.moved && Math.hypot(x - H.x, z - H.z) * this.o.map.scale < SLOP)) return; H.moved = true;
    const q = place(this.way, { ...H.p, s: this.along(x, z)[0] }, H.rest, this.land()).p; if (q) { H.p = q; this.pieces = [...H.rest, q]; this.profile(); }
  }
  release(back = false) { const H = this.held; this.held = null; if (H && H.p && (back || (!H.fresh && !H.moved))) this.pieces = back ? this.past.pop() : H.rest; this.pieces.sort((a, b) => a.s - b.s); this.render(); }
  fill() { if (!this.way) return; this.remember(); this.why = ''; this.pieces = filled(this.way, this.info.grade, rng(Math.round(this.way.len * 977) + this.luck++), this.land()); this.render(); this.o.map.draw(); }
  undo() { this.why = ''; if (this.style === OWN && this.past.length) { this.pieces = this.past.pop(); if (this.way) this.pieces = refit(this.way, this.pieces, this.land()); this.render(); this.o.map.draw(); return; } if (this.same && this.withs && this.withs().length) return; this.strokes.pop(); this.relay(); }   // (a line that came from a friend is not yours to take away)
  // ---- the pen (src/trailmap.js hold) ----
  start(x, z) { if (this.putting) { this.grab(x, z); return; } this.now = [{ x, z }]; this.base = this.line; }
  move(x, z) {
    if (this.held) { this.drag(x, z); return; }
    const N = this.now; if (!N) return; const e = N[N.length - 1]; if (Math.hypot(x - e.x, z - e.z) * this.o.map.scale < 3) return; N.push({ x, z });
    this.line = joined(this.base, N); const t = performance.now(); if (t - this.seen > 60) { this.seen = t; this.look(); }
  }
  end() { if (this.held) { this.release(); return; } const N = this.now; this.now = null; if (N && N.length > 1) this.strokes.push({ pts: N, m: 4 / this.o.map.scale }); this.relay(); this.clear(); }
  // the panel grew over the end of the line: the map makes room for it
  clear() {
    const m = this.o.map, e = this.now ? null : this.line[this.line.length - 1]; if (!e) return; const c = m.cv.getBoundingClientRect(), r = $('tmMake').getBoundingClientRect(), [x, y] = m.toScreen(e.x, e.z), up = y + c.top - r.top + 40, left = x + c.left - r.left + 40;
    if (up <= 0 || left <= 0) return; if (r.width > c.width * 0.6) m.cz += up / m.scale; else m.cx += left / m.scale; m.draw();
  }
  drop() { if (this.held) { this.release(this.held.p && this.held.fresh ? true : this.held.moved); return; } this.now = null; this.relay(); }
  tone(i) { return TONES[this.tones[i]] || TONES.flat; }
  // the line anew from its strokes
  relay() { const raw = this.strokes.reduce((a, s) => joined(a, s.pts), []); this.line = this.same ? raw : raw.length > 1 ? laid(raw, Math.max(...this.strokes.map((s) => s.m))) : []; this.past = []; this.look(); this.o.map.draw(); }
  look() {
    const P = this.line, at = this.o.at(); this.info = P.length > 1 ? survey(P, at) : null; this.tones = this.info ? toneOf(P, at.height, this.info.down) : []; this.where = this.now ? null : this.info && this.info.where;
    if (!this.now && this.info && !this.info.down) { this.line = [...P].reverse(); this.info.down = true; this.tones = toneOf(this.line, at.height); }   // (drawn from the bottom up: its white end is the start all the same)
    if (!this.now) this.lay();
    this.render();
  }
  render() {
    const I = this.info, o = this.o, done = !!I && !this.now, S = STYLES[this.style];
    $('mkNums').innerHTML = I ? `<b>${o.fmtLen(I.len)}</b>${I.known ? `<span>↓${o.fmtAlt(Math.max(0, I.drop))}</span>${I.climb > 1 ? `<span>↑${o.fmtAlt(I.climb)}</span>` : ''}<span><i class="dif d${I.grade}"></i>${DIFF[I.grade].label || ''}</span>` : ''}` : '';
    const own = done && this.style === OWN && !I.bad; $('tmMake').classList.toggle('own', own); $('mkOwn').classList.toggle('hide', !own); if (own) this.kit();
    $('mkSay').textContent = own && this.why ? this.why : own && this.tool >= 0 ? (this.pieces.length ? `${this.pieces.length} ${this.pieces.length === 1 ? 'piece' : 'pieces'}. ` : '') + o.say('drawPiece') : !I ? o.say('drawHow') : I.bad ? o.words(SAYS[I.bad]) : I.note ? o.words(SAYS[I.note]) : done ? o.say('drawMore') : ''; $('mkSay').classList.toggle('bad', (!!I && !!I.bad && !this.now) || (own && !!this.why));
    $('mkPlan').classList.toggle('hide', !done); $('mkGo').classList.toggle('hide', !done); $('mkKey').classList.toggle('hide', !I); $('mkBuild').disabled = !I || !!I.bad; $('mkWhat').textContent = S.says; const W = this.withs ? this.withs() : []; $('mkTitle').textContent = W.length ? `With ${W.length > 1 ? `${W.length} friends` : W[0]}` : this.was ? 'Change a trail' : 'Draw a trail'; $('mkBuild').textContent = this.was ? 'Rebuild and ride it' : 'Build and ride it';
    for (const b of $('mkStyle').children) { const on = Number(b.dataset.v) === this.style; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    $('mkName').placeholder = freeName(o.names()); this.profile();
  }
  kit() {
    const mark = (el, on) => { el.classList.toggle('on', on); el.setAttribute('aria-pressed', on); }; for (const b of $('mkPieces').children) mark(b, Number(b.dataset.v) === this.tool); for (const b of $('mkSize').children) mark(b, Number(b.dataset.v) === this.size); mark($('mkLine'), this.tool < 0);
    $('mkSize').classList.toggle('dim', this.tool < 0 || PIECES[this.tool].sizes.length < 2);
  }
  // the way down, from the side
  profile() {
    const cv = $('mkSide'), I = this.info; cv.classList.toggle('hide', !I || !I.known); if (!I || !I.known) return; const w = cv.clientWidth || 280, h = cv.clientHeight || 34, k = Math.min(3, devicePixelRatio || 1), P = I.down ? this.line : [...this.line].reverse(), at = this.o.at(), n = P.length; if (n < 2) return;
    if (cv.width !== Math.round(w * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k); } const g = cv.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h);
    const y = P.map((p) => at.height(p.x, p.z)), s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + lengthOf([P[i - 1], P[i]])); let lo = Math.min(...y), hi = Math.max(...y); if (hi - lo < 8) hi = lo + 8; const X = (i) => s[i] / s[n - 1] * (w - 4) + 2, Y = (i) => h - 3 - (y[i] - lo) / (hi - lo) * (h - 6);
    g.beginPath(); g.moveTo(X(0), h); for (let i = 0; i < n; i++) g.lineTo(X(i), Y(i)); g.lineTo(X(n - 1), h); g.fillStyle = 'rgba(255,255,255,.1)'; g.fill(); g.lineWidth = 2.5; g.lineJoin = g.lineCap = 'round';
    for (let i = 0; i + 1 < n;) { const c = this.tone(i); g.strokeStyle = c; g.beginPath(); g.moveTo(X(i), Y(i)); do { i++; g.lineTo(X(i), Y(i)); } while (i + 1 < n && this.tone(i) === c); g.stroke(); }
    if (this.style === OWN && this.way) for (const p of this.pieces) { const u = p.s / this.way.len; let i = 0; while (i < n - 2 && s[i + 1] < u * s[n - 1]) i++; const x = 2 + u * (w - 4), y0 = Y(i) + (Y(i + 1) - Y(i)) * Math.min(1, Math.max(0, (x - X(i)) / (X(i + 1) - X(i) || 1))); g.fillStyle = '#fff'; g.strokeStyle = '#0c1411'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y0, 3, 0, 7); g.stroke(); g.fill(); }
  }
  // what is drawn -> the trail as everybody gets it, or null
  decoded(pieces) { const I = this.info; return decodeTrail(codeOf(this.line, { name: $('mkName').value.trim() || $('mkName').placeholder, style: this.style, grade: I.grade, down: I.down, pieces, same: this.same }, this.of)); }
  trail() { const I = this.info; return !I || I.bad ? null : this.decoded(this.style === OWN ? this.pieces : []); }
  build() { const t = this.trail(), was = this.was; if (!t) return; if (this.onBuild) this.onBuild(t); this.close(); this.forget(); this.o.build(t, was); }
}
