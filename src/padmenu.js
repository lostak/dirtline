// Everything but the riding with a controller: lifts, runs, every panel, both maps, the replay. One rule holds everywhere. The pad or the left stick goes
// from button to button, the way they lie on the screen; A presses the one that is lit, B goes back; the right stick moves a map, the triggers zoom it
// and X takes the spot in its middle. So a new panel needs nothing of its own here. What the game does on a key is asked for by that key (h.key).
import { BTN, deadzone } from './pad.js';
export const MENU = { FIRST: 380, AGAIN: 115, HOLD: 500, STICK: 0.55, SIDE: 2.2, AWAY: 260, PAN: 620, ZOOM: 1.9, MAIN: ['trails', 'map', 'crew', 'prof', 'settings'] };
// the next of them that way: near, and above all straight on. from, list: { x0, y0, x1, y1, g } (g: which panel it is in: one's own comes first)
export function nextWay(from, list, [dx, dy]) {
  let best = -1, least = Infinity; const fx = (from.x0 + from.x1) / 2, fy = (from.y0 + from.y1) / 2;
  list.forEach((r, i) => {
    const x = (r.x0 + r.x1) / 2, y = (r.y0 + r.y1) / 2, on = dx ? (x - fx) * dx : (y - fy) * dy; if (on < 2) return;
    const gap = dx ? Math.max(0, dx > 0 ? r.x0 - from.x1 : from.x0 - r.x1) : Math.max(0, dy > 0 ? r.y0 - from.y1 : from.y0 - r.y1);
    if (dx ? r.x0 < from.x1 - 4 && r.x1 > from.x0 + 4 && on < (from.x1 - from.x0) / 4 : r.y0 < from.y1 - 4 && r.y1 > from.y0 + 4) return;   // (beside it, not that way)
    const off = dx ? Math.max(0, r.y0 - from.y1, from.y0 - r.y1) : Math.max(0, r.x0 - from.x1, from.x0 - r.x1), mid = dx ? Math.abs(y - fy) : Math.abs(x - fx);
    const s = gap + off * MENU.SIDE + mid * 0.12 + (off > 0 ? 24 : 0) + (r.g === from.g ? 0 : MENU.AWAY); if (s < least) { least = s; best = i; }
  });
  return best;
}
const ASK = 'button,a[href],input,select,textarea,[role="button"],[tabindex="0"]', on = (b) => !!b && (b.pressed || b.value > 0.5);
const way = (gp) => { const b = gp.buttons, x = deadzone(gp.axes[0] || 0), y = deadzone(gp.axes[1] || 0), far = (v) => Math.abs(v) > MENU.STICK; return on(b[BTN.UP]) ? [0, -1] : on(b[BTN.DOWN]) ? [0, 1] : on(b[BTN.LEFT]) ? [-1, 0] : on(b[BTN.RIGHT]) ? [1, 0] : far(x) && Math.abs(x) >= Math.abs(y) ? [Math.sign(x), 0] : far(y) ? [0, Math.sign(y)] : null; };
const rect = (e) => { const r = e.getBoundingClientRect(); return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }; };

// whose buttons they are called after: the letters on it
export const MAKES = { xbox: { A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB', LT: 'LT', RT: 'RT', VIEW: 'View', MENU: 'Menu' }, sony: { A: '✕', B: '○', X: '□', Y: '△', LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', VIEW: 'Create', MENU: 'Options' }, nintendo: { A: 'B', B: 'A', X: 'Y', Y: 'X', LB: 'L', RB: 'R', LT: 'ZL', RT: 'ZR', VIEW: '-', MENU: '+' } };
export const makeOf = (id = '') => (/054c|sony|dualsense|dualshock|playstation/i.test(id) ? 'sony' : /057e|nintendo|joy-con|switch/i.test(id) ? 'nintendo' : 'xbox');

export class PadMenu {
  // h: { open(): something lies over the ride, or there is none; riding(): on the bike with nothing over it; replay(): one is on; key(id, hold): press the key for that; back(): what Esc does;
  //      panel(name): open it; now(): which of MENU.MAIN is open; home(): the element to start in; map(): { pan(px, py), zoom(k), tap(), x, y } or null; card(): the result card, or null; look(dx, dy); used(make): a controller is what you hold }
  constructor(h, doc = globalThis.document) { this.h = h; this.doc = doc; this.was = []; this.at = null; this.last = null; this.card = false; this.hush = false; this.t = 0; this.way = null; this.next = 0; this.held = 0; this.c = 0; }   // c: the time by which a held button steps on: a picture that took long counts for 50 ms, or one press would be two steps
  get active() { return this.h.open() || this.card; }
  down(i, gp) { const v = on(gp.buttons[i]), f = v && !this.was[i]; this.was[i] = v; return f; }
  // Once a frame. -> true while the sticks and buttons are the menu's and not the bike's
  tick(gp, now) {
    const dt = Math.min(0.05, Math.max(0, (now - this.t) / 1000)); this.t = now; now = this.c += dt * 1000; if (!gp) { this.hush = false; return false; }
    const any = gp.buttons.some(on) || gp.axes.some((v) => Math.abs(v) > 0.4); if (any) this.h.used(makeOf(gp.id));
    const p = {}; for (const [k, i] of Object.entries(BTN)) p[k] = this.down(i, gp);
    if (this.card && !this.h.card()) this.card = false;
    const menu = this.active, w = way(gp);
    if (!menu) {
      if (this.mark) this.to(null); this.hm = undefined;
      if (this.hush) { this.hush = [BTN.A, BTN.B, BTN.X, BTN.MENU].some((i) => on(gp.buttons[i])); this.held = 0; return this.hush; }   // (the A that closed a menu is no hop)
      if (this.h.replay()) this.film(p, gp, w, now); else if (this.h.riding()) this.ride(p, gp, now, dt); this.way = w; return false;
    }
    this.hush = true; if (p.MENU && this.card) { this.card = false; this.to(null); return true; }
    if (p.B || p.MENU) { if (this.card) this.card = false; else this.h.back(); this.to(null); return true; }
    if ((p.LB || p.RB) && this.h.now()) { const M = MENU.MAIN.filter((k) => this.h.has(k)), i = M.indexOf(this.h.now()); this.h.panel(M[(i + (p.RB ? 1 : M.length - 1)) % M.length]); this.at = null; this.last = null; this.light(); return true; }
    // something has opened over what there was: on into it
    const hm = this.card ? this.h.card() : this.h.home(); if (hm !== this.hm && hm) { const first = this.hm === undefined; if (first || !this.mark || this.light(true)) this.hm = hm; }
    if (this.mark && !this.mark.isConnected) { const e = this.lit(); if (e) this.to(e); }   // (its list was drawn afresh)
    const map = this.h.map(); if (map) this.roam(map, gp, p, dt);
    if (w) { if (!this.way || this.way[0] !== w[0] || this.way[1] !== w[1]) { this.go(w); this.next = now + MENU.FIRST; } else if (now >= this.next) { this.go(w); this.next = now + MENU.AGAIN; } } this.way = w;
    if (p.A) { const e = this.lit(); if (!e) this.light(); else if (/^(text|search|)$/.test(e.type ?? '-') && /INPUT|TEXTAREA/.test(e.tagName)) e.focus(); else { this.last = { ...rect(e), g: this.group(e) }; e.click(); } }
    return true;
  }
  ride(p, gp, now, dt) {
    if (p.UP) this.h.key('lift'); if (p.DOWN) this.h.key('again'); if (p.LEFT) this.h.key('hand'); if (p.LS) this.h.key('mark'); if (p.RS) this.h.key('ball');
    // (a run is given up for it: not for a thumb that slipped)
    if (!on(gp.buttons[BTN.RIGHT])) this.held = 0; else if (this.held >= 0 && (this.held += dt * 1000) >= MENU.HOLD) { this.held = -1; this.h.key('restart'); }
    if (p.MENU) { if (this.h.card()) { this.card = true; this.light(); } else { this.h.panel('trails'); this.at = null; this.last = null; this.light(); } }
    const x = deadzone(gp.axes[2] || 0), y = deadzone(gp.axes[3] || 0); if (x || y) this.h.look(x, y, dt);
  }
  film(p, gp, w, now) {   // (Y and View are src/main.js padActions)
    if (p.A) this.h.key('hop'); if (p.X) this.h.key('tuck'); if (p.MENU) this.h.key('restart'); if (p.B) this.h.back();
    if (w && w[0] && (!this.way || this.way[0] !== w[0] || now >= this.next)) { this.h.seek(w[0]); this.next = now + (this.way && this.way[0] === w[0] ? MENU.AGAIN : MENU.FIRST); }
  }
  roam(map, gp, p, dt) {
    const x = deadzone(gp.axes[2] || 0), y = deadzone(gp.axes[3] || 0), z = (gp.buttons[BTN.RT]?.value || 0) - (gp.buttons[BTN.LT]?.value || 0);
    if (x || y) map.pan(x * MENU.PAN * dt, y * MENU.PAN * dt); if (Math.abs(z) > 0.06) map.zoom(MENU.ZOOM ** (z * dt * 1.6)); if (x || y || p.X || Math.abs(z) > 0.06) this.h.aim(map);
    if (p.X) { map.tap(); this.at = null; this.last = null; }
  }
  // everything there is to press: seen, and under nothing; or only scrolled out of a list that is
  all() {
    const d = this.doc, W = innerWidth, H = innerHeight, out = [], box = new Map(), root = this.card ? this.h.card() : d;
    const seen = (e, r) => { const x = (Math.max(0, r.x0) + Math.min(W, r.x1)) / 2, y = (Math.max(0, r.y0) + Math.min(H, r.y1)) / 2, h = d.elementFromPoint(x, y); return !!h && (e.contains(h) || h.contains(e) && h.closest('label,' + ASK) === e); };
    const lists = (e) => { for (let q = e.parentElement; q; q = q.parentElement) { if (box.has(q)) { if (box.get(q)) return box.get(q); continue; } const o = getComputedStyle(q), s = /auto|scroll/.test(o.overflowY) && q.scrollHeight > q.clientHeight + 2 || /auto|scroll/.test(o.overflowX) && q.scrollWidth > q.clientWidth + 2; let b = null; if (s) { const r = rect(q), h = d.elementFromPoint(Math.min(W - 1, Math.max(1, (r.x0 + r.x1) / 2)), Math.min(H - 1, Math.max(1, (r.y0 + r.y1) / 2))); b = { r, ok: !!h && q.contains(h) }; } box.set(q, b); if (b) return b; } return null; };
    for (const e of root.querySelectorAll(ASK)) { if (e.disabled || !e.offsetParent && getComputedStyle(e).position !== 'fixed' || e.closest('#touch')) continue; const r = rect(e); if (r.x1 - r.x0 < 4 || r.y1 - r.y0 < 4 || getComputedStyle(e).visibility === 'hidden') continue;
      const b = lists(e), cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2, away = b && (cx < b.r.x0 || cx > b.r.x1 || cy < b.r.y0 || cy > b.r.y1); if (away ? !b.ok : !seen(e, r)) continue; out.push({ e, ...r, g: this.group(e) }); }
    return out;
  }
  group(e) { return e.closest('.panel,#rail,#tmap > .glass,#result,#film,#shot,#garage,#riderPage,.maplibregl-popup') || this.doc.body; }
  // the one that is lit; a list that was drawn afresh has another in its place
  lit(list = null) {
    if (this.at && this.at.isConnected && this.at.offsetParent && (!this.card || this.h.card().contains(this.at))) return this.at; if (!this.last) return null;
    const L = list || this.all(), m = this.last; let best = null, least = 90; for (const r of L) { const s = Math.hypot((r.x0 + r.x1 - m.x0 - m.x1) / 2, (r.y0 + r.y1 - m.y0 - m.y1) / 2) + (r.g === m.g ? 0 : 400); if (s < least) { least = s; best = r.e; } } return best;
  }
  to(e) { if (this.mark && this.mark !== e) this.mark.classList.remove('padlit'); this.mark = e; this.at = e; if (!e) return; e.classList.add('padlit'); if (!/^(INPUT|TEXTAREA)$/.test(e.tagName) || e.type === 'range') e.focus({ preventScroll: true }); else this.doc.activeElement?.blur?.(); e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); this.last = { ...rect(e), g: this.group(e) }; }
  // where to begin: in what has just opened, at its first button that is not the way out
  light(only = false) { const L = this.all(), home = this.card ? this.h.card() : this.h.home(), own = L.filter((r) => home && home.contains(r.e)), q = own.find((r) => r.e.matches('.btn.go,.trow,.card')) || own.find((r) => !r.e.matches('[data-close],.icon-btn')) || own[0] || (only ? null : L[0]); if (!q && only) return false; this.to(q ? q.e : null); return true; }
  go(w) {
    const L = this.all(), e = this.lit(L); if (!e || !L.some((r) => r.e === e)) { this.light(); return; }
    if (w[0] && e.type === 'range') { const st = (Number(e.max || 100) - Number(e.min || 0)) / 40; e.value = Number(e.value) + w[0] * Math.max(st, Number(e.step) || 0); for (const k of ['input', 'change']) e.dispatchEvent(new Event(k, { bubbles: true })); return; }
    const from = { ...rect(e), g: this.group(e) }, rest = L.filter((r) => r.e !== e), i = nextWay(from, rest, w); if (i >= 0) this.to(rest[i].e); else this.to(e);
  }
}
