// Drawing a trail on the trail map: one finger draws the line, two move the map; what it is like shows as you draw (how long, how
// far down, how steep, where it climbs), then a name, what is to be built on it, and it is there to ride. The line itself: src/drawn.js.
import { DRAWN, SAYS, STYLES, codeOf, decodeTrail, joined, laid, lengthOf, survey, toneOf } from './drawn.js';
import { DIFF } from './trails.js';

const $ = (id) => document.getElementById(id);
export const TONES = { down: '#7fe3a1', steep: '#ffb347', flat: '#d8dcd2', up: '#ff6b6b' };
// the names it offers: the first that is not taken
export const freeName = (taken) => { const has = new Set(taken); for (let n = 1; ; n++) { const s = n > 1 ? `My trail ${n}` : 'My trail'; if (!has.has(s)) return s; } };

export class Maker {
  // o: map (the trail map), say(id), fmtLen, fmtAlt, frame() of the ride, at() (survey's), names() taken here, build(trail)
  constructor(o) {
    this.o = o; this.strokes = []; this.line = []; this.now = null; this.tones = []; this.where = null; this.style = 0; this.of = null; this.info = null; this.on = false; this.seen = 0;
    $('mkStyle').innerHTML = STYLES.map((s, i) => `<button data-v="${i}">${s.label}</button>`).join('');
    $('mkStyle').onclick = (e) => { const b = e.target.closest('button'); if (b) { this.style = Number(b.dataset.v); this.render(); } };
    $('mkKey').innerHTML = [['down', 'Down'], ['steep', 'Steep'], ['up', 'Uphill']].map(([k, t]) => `<span><i style="background:${TONES[k]}"></i>${t}</span>`).join('');
    $('mkUndo').onclick = () => { this.strokes.pop(); this.relay(); }; $('mkClose').onclick = () => this.close(); $('mkBuild').onclick = () => this.build();
    $('mkName').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
    o.map.onClose = () => this.close();
  }
  open() {
    const f = this.o.frame(); if (!f) return; if (this.of !== f) { this.of = f; this.strokes = []; $('mkName').value = ''; }   // (a line begun here is still there when you come back to it)
    this.on = true; const m = this.o.map; m.root.classList.add('drawing'); if (m.scale < 0.4) m.scale = 0.4; m.hold(this); this.relay();
  }
  close() { if (!this.on) return; this.on = false; this.now = null; this.o.map.root.classList.remove('drawing'); if (this.o.map.pen === this) this.o.map.hold(null); }
  // ---- the pen (src/trailmap.js hold) ----
  start(x, z) { this.now = [{ x, z }]; this.base = this.line; }
  move(x, z) {
    const N = this.now; if (!N) return; const e = N[N.length - 1]; if (Math.hypot(x - e.x, z - e.z) * this.o.map.scale < 3) return; N.push({ x, z });
    this.line = joined(this.base, N); const t = performance.now(); if (t - this.seen > 60) { this.seen = t; this.look(); }
  }
  end() { const N = this.now; this.now = null; if (N && N.length > 1) this.strokes.push({ pts: N, m: 4 / this.o.map.scale }); this.relay(); this.clear(); }
  // the panel grew over the end of the line: the map makes room for it
  clear() {
    const m = this.o.map, e = this.now ? null : this.line[this.line.length - 1]; if (!e) return; const c = m.cv.getBoundingClientRect(), r = $('tmMake').getBoundingClientRect(), [x, y] = m.toScreen(e.x, e.z), up = y + c.top - r.top + 40, left = x + c.left - r.left + 40;
    if (up <= 0 || left <= 0) return; if (r.width > c.width * 0.6) m.cz += up / m.scale; else m.cx += left / m.scale; m.draw();
  }
  drop() { this.now = null; this.relay(); }
  tone(i) { return TONES[this.tones[i]] || TONES.flat; }
  // the line anew from its strokes
  relay() { const raw = this.strokes.reduce((a, s) => joined(a, s.pts), []); this.line = raw.length > 1 ? laid(raw, Math.max(...this.strokes.map((s) => s.m))) : []; this.look(); this.o.map.draw(); }
  look() {
    const P = this.line, at = this.o.at(); this.info = P.length > 1 ? survey(P, at) : null; this.tones = this.info ? toneOf(P, at.height, this.info.down) : []; this.where = this.now ? null : this.info && this.info.where;
    if (!this.now && this.info && !this.info.down) { this.line = [...P].reverse(); this.info.down = true; this.tones = toneOf(this.line, at.height); }   // (drawn from the bottom up: its white end is the start all the same)
    this.render();
  }
  render() {
    const I = this.info, o = this.o, done = !!I && !this.now, S = STYLES[this.style];
    $('mkNums').innerHTML = I ? `<b>${o.fmtLen(I.len)}</b>${I.known ? `<span>↓${o.fmtAlt(Math.max(0, I.drop))}</span>${I.climb > 1 ? `<span>↑${o.fmtAlt(I.climb)}</span>` : ''}<span><i class="dif d${I.grade}"></i>${DIFF[I.grade].label || ''}</span>` : ''}` : '';
    $('mkSay').textContent = !I ? o.say('drawHow') : I.bad ? SAYS[I.bad] : I.note ? SAYS[I.note] : done ? o.say('drawMore') : ''; $('mkSay').classList.toggle('bad', !!I && !!I.bad && !this.now);
    $('mkPlan').classList.toggle('hide', !done); $('mkGo').classList.toggle('hide', !done); $('mkKey').classList.toggle('hide', !I); $('mkBuild').disabled = !I || !!I.bad; $('mkWhat').textContent = S.says;
    for (const b of $('mkStyle').children) { const on = Number(b.dataset.v) === this.style; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    $('mkName').placeholder = freeName(o.names()); this.profile();
  }
  // the way down, from the side
  profile() {
    const cv = $('mkSide'), I = this.info; cv.classList.toggle('hide', !I || !I.known); if (!I || !I.known) return; const w = cv.clientWidth || 280, h = cv.clientHeight || 34, k = Math.min(3, devicePixelRatio || 1), P = I.down ? this.line : [...this.line].reverse(), at = this.o.at(), n = P.length; if (n < 2) return;
    if (cv.width !== Math.round(w * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k); } const g = cv.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h);
    const y = P.map((p) => at.height(p.x, p.z)), s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + lengthOf([P[i - 1], P[i]])); let lo = Math.min(...y), hi = Math.max(...y); if (hi - lo < 8) hi = lo + 8; const X = (i) => s[i] / s[n - 1] * (w - 4) + 2, Y = (i) => h - 3 - (y[i] - lo) / (hi - lo) * (h - 6);
    g.beginPath(); g.moveTo(X(0), h); for (let i = 0; i < n; i++) g.lineTo(X(i), Y(i)); g.lineTo(X(n - 1), h); g.fillStyle = 'rgba(255,255,255,.1)'; g.fill(); g.lineWidth = 2.5; g.lineJoin = g.lineCap = 'round';
    for (let i = 0; i + 1 < n;) { const c = this.tone(i); g.strokeStyle = c; g.beginPath(); g.moveTo(X(i), Y(i)); do { i++; g.lineTo(X(i), Y(i)); } while (i + 1 < n && this.tone(i) === c); g.stroke(); }
  }
  // what is drawn -> the trail as everybody gets it, or null
  trail() { const I = this.info; if (!I || I.bad) return null; return decodeTrail(codeOf(this.line, { name: $('mkName').value.trim() || $('mkName').placeholder, style: this.style, grade: I.grade, down: I.down }, this.of)); }
  build() { const t = this.trail(); if (!t) return; this.close(); this.strokes = []; this.line = []; this.info = null; $('mkName').value = ''; this.o.build(t); }
}
