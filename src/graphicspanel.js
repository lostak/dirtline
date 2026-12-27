// The Custom part of the graphics settings: a row for each thing (src/graphics.js GROUPS), the three ready mixes to start from, how fast it runs right now,
// and Apply now for what only a place built anew shows.
import { GROUPS, TIERS, mixOf } from './graphics.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
export class GraphicsPanel {
  // h: { mix(): the graphics in force, custom(): are they the player's own, set(mix), waits(): is some of it not built yet, apply(), fps(): 0 when nothing is ridden }
  constructor(root, h) { this.root = root; this.h = h; this.rows = null; }
  waits() { return this.h.waits(); }
  build() {
    const { root } = this; this.rows = []; root.textContent = '';
    const top = el('div', 'set'), label = el('label', '', 'Start from'); label.append(el('small', '', 'Copies a ready mix, then change what you like')); const seg = el('div', 'seg'); seg.dataset.from = '1';
    for (const t of TIERS) { const b = el('button', '', t === 'medium' ? 'Med' : t[0].toUpperCase() + t.slice(1)); b.type = 'button'; b.dataset.v = t; b.onclick = () => this.h.set(mixOf(t)); seg.append(b); } top.append(label, seg); this.box = el('div'); this.box.append(top);
    for (const g of GROUPS) {
      this.box.append(el('div', 'sec', g.name));
      for (const r of g.rows) {
        const row = el('div', 'set'), l = el('label', '', r.name), s = el('div', 'seg'); s.dataset.gfx = r.k; s.setAttribute('role', 'group'); s.setAttribute('aria-label', r.name);
        if (r.heavy) { const d = el('i', 'heavy', '●'.repeat(r.heavy)); d.title = 'How hard its highest setting works your device: ' + ['a little', 'more', 'most'][r.heavy - 1]; d.setAttribute('aria-label', d.title); l.append(d); } l.append(el('small', '', r.hint));
        for (const [v, name] of r.opts) { const b = el('button', '', name); b.type = 'button'; b.dataset.v = v; b.onclick = () => this.h.set({ ...this.h.mix(), [r.k]: v }); s.append(b); }
        row.append(l, s); this.box.append(row); this.rows.push([r.k, s]);
      }
    }
    this.box.append(el('p', 'muted gfxnote', '●●● works your device the hardest. Turn those down first if it stutters or runs hot.'));
    this.bar = el('div', 'gfxbar'); this.rate = el('span'); this.go = el('button', 'btn go sm', 'Apply now'); this.go.type = 'button'; this.go.id = 'gfxApply'; this.go.onclick = () => this.h.apply(); this.bar.append(this.rate, this.go); root.append(this.box, this.bar);
  }
  draw() {
    const on = this.h.custom(), waits = this.h.waits(); if (!this.rows) { if (!on && !waits) return; this.build(); }
    this.root.classList.toggle('hide', !on && !waits); this.box.classList.toggle('hide', !on); const m = this.h.mix(); for (const [k, s] of this.rows) for (const b of s.children) { const is = b.dataset.v === m[k]; b.classList.toggle('on', is); b.setAttribute('aria-pressed', is); }
    this.go.classList.toggle('hide', !waits); this.tick(); if (!this.timer && this.root.offsetParent) this.timer = setInterval(() => { if (!this.root.offsetParent) { clearInterval(this.timer); this.timer = 0; } else this.tick(); }, 500);
  }
  tick() { const f = Math.round(this.h.fps()), waits = this.h.waits(); this.rate.textContent = [f ? `${f} FPS` : '', waits ? 'Part of it needs a reload' : ''].filter(Boolean).join(' · '); this.bar.classList.toggle('hide', !this.rate.textContent && !waits); }
}
