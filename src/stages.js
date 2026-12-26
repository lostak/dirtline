// An enduro in the game (the rules: src/enduro.js): it takes you from stage to stage, holds the times, and says how it stands on the
// result card and, once that is closed, in a line at the top. main.js hands in what it owns.
import { ENDURO, Enduro, isStage, pickStages } from './enduro.js';
import { nth } from './field.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class Stages {
  // h: crew() the room or null; routes() on this map; routeKey, routeForKey, startOf; fieldFor(route, riders, seed) → who else rides, or null;
  // ride(route, at) to its gate, dropping at `at` (null: a countdown); toast; fmtTime; pause(then): a break first, where there are ads
  constructor(h) {
    this.h = h; this.e = null; this.done = -1; this.doneAt = 0; this.crewed = this.mine = false; this.field = null; this.sig = '';
    $('resNext').onclick = $('sbGo').onclick = () => this.next(); $('sbClose').onclick = () => this.quit();
  }
  get on() { return !!this.e; }
  get me() { const c = this.h.crew(); return this.crewed && c ? c.me.id : 'you'; }
  get over() { return this.on && this.done === this.e.stages.length - 1; }
  // is this trail the stage that is on?
  at(route) { return this.on && this.e.stages[this.e.i][0] === this.h.routeKey(route); }

  // friends: everybody in the room is asked along
  start(route, friends = false) {
    const c = this.h.crew(), picks = isStage(route) ? pickStages(route, this.h.routes(), this.h.routeKey) : [];
    if (picks.length < 2) { this.h.toast(isStage(route) ? 'Too few trails near this one for an enduro.' : 'An enduro starts on a longer named trail.', 3000); return false; }
    this.quit(); this.crewed = friends && !!c && c.joined; this.mine = true; this.seed = Math.random().toString(36).slice(2, 12);
    this.e = new Enduro({ id: this.seed, stages: picks.map((r) => [this.h.routeKey(r), r.name]) }); this.go(0); return true;
  }
  go(i) {
    const e = this.e, route = this.h.routeForKey(e.stages[i][0]), c = this.h.crew(); if (!route) { this.h.toast(`${e.stages[i][1]} isn't on your map here.`, 3000); this.quit(); return; }
    e.i = i; $('result').classList.add('hide'); this.render();
    if (!this.crewed) { this.field = this.h.fieldFor(route, 0, this.seed); this.h.ride(route, null); return; }
    const g = c.callGroup(e.stages[i][0], e.stages[i][1], i ? ENDURO.LEAD : undefined, this.h.fieldFor(route, 1 + c.peers.size, this.seed), e.wire(), this.h.startOf(route)); this.field = g.field; this.h.ride(route, g.at);
  }
  // on to the next stage, if that is yours to say
  next() { if (!this.on || this.done < this.e.i) return false; if (this.over) { this.quit(); return false; } if (!this.mine) return true; const e = this.e, on = () => { if (this.e === e) this.go(this.done + 1); }; if (this.crewed) on(); else this.h.pause(on); return true; }
  quit() { this.e = null; this.done = -1; this.crewed = this.mine = false; this.field = null; this.render(0); }

  // the room's group run changed: a stage called by a friend, or somebody's time
  heard() {
    const c = this.h.crew(), g = c && c.group, w = g && g.enduro; if (!w) return;
    if (!g.mine && g.joined && (!this.on || this.e.id !== w.id)) { this.quit(); this.e = new Enduro({ id: w.id, stages: w.s, i: w.i }); this.crewed = true; this.field = g.field; this.e.hear(w, this.me); this.by = g.byId; }
    else if (this.on && this.e.id === w.id && w.i > this.e.i) {
      this.e.hear(w, this.me); this.field = g.field; const route = this.h.routeForKey(g.key, g.start);
      if (route) { $('result').classList.add('hide'); this.render(); this.h.ride(route, g.at); } else this.h.toast(`${g.name} isn't on your map here.`, 3000);
    }
    if (this.on && this.e.id === w.id) for (const [id, r] of g.results) this.e.put(w.i, id, r.name, r.time);
  }
  // you are down: your time, and everybody's of the game's riders
  finish(route, time, name, bots) {
    if (!this.at(route)) return false; const e = this.e; if (this.done < e.i) { this.done = e.i; this.doneAt = Date.now(); }
    e.put(e.i, this.me, name, time, { you: true }); for (const w of bots || []) e.put(e.i, w.id, w.name, w.time, { bot: true }); return true;
  }
  // everybody else still on the trail? (the caller waits for them, for a while)
  waiting() { const c = this.h.crew(); return this.crewed && c ? c.race({ at: 1e9, t: 0, hist: [] }).filter((r) => !r.you && !r.done).length : 0; }
  table() { return this.e.table(this.done + 1); }
  place() { return this.on && this.done >= 0 ? this.table().find((r) => r.you) : null; }
  title() {
    const me = this.place(), n = this.e.stages.length; if (!me) return '';
    return this.over ? (me.place === 1 ? 'Enduro won' : `Enduro: ${nth(me.place)} of ${this.e.riders.size}`) : `Stage ${this.done + 1} of ${n}`;
  }
  html() {
    const n = this.done + 1, all = this.e.stages.length, rows = this.table();
    return `<p class="lbh">${this.over ? `Enduro, all ${all} stages` : `Enduro after stage ${n} of ${all}`}</p><ol class="lb">${rows.map((r) => `<li class="${r.you ? 'me' : ''}"><span class="n">${r.place}</span><span class="who">${esc(r.you ? 'You' : r.name)}${r.up ? ` <small class="${r.up > 0 ? 'up' : 'dn'}">${r.up > 0 ? '▲' : '▼'}${Math.abs(r.up)}</small>` : ''}</span>${r.place > 1 ? `<small class="gp">+${r.gap.toFixed(1)}</small>` : ''}<span class="t">${this.h.fmtTime(r.total)}</span></li>`).join('')}</ol>`;
  }
  // a few times a second. card: the result card is up; riding: a run is on
  tick(card, riding, now = Date.now()) {
    if (!this.on) return; const c = this.h.crew();
    if (this.crewed && !c) { this.quit(); return; }
    if (this.crewed && !this.mine && !this.over && this.by && !c.peers.has(this.by)) { this.h.toast('The enduro is over: its caller left.', 3000); this.quit(); return; }
    let left = 0;
    if (this.crewed && this.mine && this.done === this.e.i && !this.over) {
      const wait = this.waiting(); if (!wait && !this.clearAt) this.clearAt = now; if (wait) this.clearAt = 0;
      const at = Math.min(this.doneAt + ENDURO.WAIT, wait ? Infinity : Math.max(this.doneAt, this.clearAt) + ENDURO.SEE); left = Math.max(0, Math.ceil((at - now) / 1000)); if (now >= at) { this.clearAt = 0; this.go(this.done + 1); return; }
    }
    this.render(left, card, riding);
  }
  render(left = 0, card = false, riding = false) {
    const e = this.e, between = !!e && this.done === e.i && !riding, nx = between && !this.over ? e.stages[this.done + 1][1] : '', wait = nx && this.crewed && this.mine ? this.waiting() : 0;
    const sig = [between, nx, this.mine, left, wait, card, this.over].join('|'); if (sig === this.sig) return; this.sig = sig;
    $('result').classList.toggle('stage', !!e && !this.over);
    const b = $('resNext'); b.classList.toggle('hide', !nx); b.disabled = !this.mine; b.textContent = !nx ? '' : !this.mine ? 'Next stage: when its caller says' : wait ? `Next stage (${wait} still riding)` : `Next: ${nx}${left ? ` (${left})` : ''}`;
    $('stageBar').classList.toggle('hide', !nx || card); $('sbText').innerHTML = nx ? `Stage ${this.done + 2} of ${e.stages.length}: <b>${esc(nx)}</b>${left && !wait ? ` in ${left} s` : ''}` : ''; $('sbGo').classList.toggle('hide', !this.mine);
  }
}
