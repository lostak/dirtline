// The card of "Take turns" (src/turns.js): who rides, whose turn it is, and who won. Loaded when somebody first picks it.
import { esc, TURNS, Turns, namesOf, tableHtml, wordsOf, wonBy } from './turns.js';

export class TurnsUi {
  // h: { $, fmt, ride(route): to its start, for the next turn; show(on): the card; kit(jersey id or null): what the rider wears; names(): those of last time; keep(names, rounds); chime(good); me: your own name }
  constructor(h) { this.h = h; this.T = null; this.route = null; this.step = 'who'; h.$('turnBody').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) this.press(b); }); h.$('turnBody').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); this.start(); } }); }
  // the game that a run down this trail belongs to
  at(key) { return this.T && !this.T.over && this.T.key === key ? this.T : null; }
  open(route, key) {
    const last = this.h.names(); this.route = route; this.key = key; this.step = this.at(key) ? 'next' : 'who'; if (this.step === 'who') { this.T = null; this.names = last.names.length >= TURNS.MIN ? [...last.names] : [this.h.me(), '']; this.rounds = last.rounds; } this.draw(); this.h.show(true);
  }
  // a turn is ridden (time: s, 0 for none)
  done(time, line) { const l = this.T.put(time, line); this.step = this.T.over ? 'over' : 'next'; this.draw(); this.h.show(true); this.h.chime(!!l && l.took || this.T.over); return l; }
  kitOf(i) { return TURNS.KITS[i][0]; }
  typed() { const el = this.h.$('turnBody').querySelectorAll('input'); if (el.length) this.names = [...el].map((i) => i.value); }
  start() { this.typed(); this.names = namesOf(this.names); this.h.keep(this.names, this.rounds); this.T = new Turns({ key: this.key, trail: this.route.name, names: this.names, rounds: this.rounds }); this.step = 'next'; this.draw(); this.h.$('turnBody').querySelector('.go').focus(); }
  press(b) {
    const a = b.dataset.a; if (a === 'start') this.start();
    else if (a === 'more') { this.typed(); this.names.push(''); this.draw(); this.h.$('turnBody').querySelectorAll('input')[this.names.length - 1].focus(); }
    else if (a === 'less') { this.typed(); this.names.splice(+b.dataset.i, 1); this.draw(); }
    else if (a === 'rounds') { this.typed(); this.rounds = +b.dataset.v; this.draw(); }
    else if (a === 'go') { this.step = 'ride'; this.h.kit(this.kitOf(this.T.who)); this.h.show(false); this.h.ride(this.route); }
    else if (a === 'skip') this.done(0);
    else if (a === 'same') { this.T = null; this.step = 'who'; this.start(); }
    else if (a === 'who') { this.T = null; this.step = 'who'; this.draw(); }
    else if (a === 'end') this.end();
  }
  end() { this.T = null; this.step = 'who'; this.h.kit(null); this.h.show(false); }
  draw() {
    const el = this.h.$('turnBody'), T = this.T, { fmt } = this.h, seg = (v) => `<button data-a="rounds" data-v="${v}"${v === this.rounds ? ' class="on"' : ''}>${v}</button>`; this.h.$('turnHead').textContent = this.step === 'who' ? 'Take turns' : this.step === 'over' ? 'Final result' : `Round ${T.round + 1} of ${T.rounds}`;
    if (this.step === 'who') {
      el.innerHTML = `<p class="muted">Pass the device round: everybody rides ${esc(this.route.name)} once a round, and the best time wins.</p>${this.names.map((n, i) => `<div class="tnm"><i class="jer" style="background:${TURNS.KITS[i][1]}"></i><input maxlength="${TURNS.NAME}" value="${esc(n)}" placeholder="Rider ${i + 1}" aria-label="Name of rider ${i + 1}" autocomplete="off" spellcheck="false" enterkeyhint="go">${this.names.length > TURNS.MIN ? `<button class="icon-btn" data-a="less" data-i="${i}" aria-label="Take rider ${i + 1} out">✕</button>` : ''}</div>`).join('')}
        ${this.names.length < TURNS.MAX ? '<div class="row"><button class="btn" data-a="more">One more rider</button></div>' : ''}<div class="set"><label>Rounds</label><div class="seg">${TURNS.ROUNDS.map(seg).join('')}</div></div><p class="muted">Your own bests, medals and leaderboards are not touched.</p><div class="row last"><button class="btn go" data-a="start">Start</button></div>`; return;
    }
    const said = wordsOf(T.last, fmt);
    if (this.step === 'over') { el.innerHTML = `<h3>${esc(wonBy(T))}</h3><p>${esc(said)}</p>${tableHtml(T, fmt)}<div class="row last"><button class="btn go" data-a="same">Once more</button><button class="btn" data-a="who">Other riders</button><button class="btn" data-a="end">Done</button></div>`; return; }
    el.innerHTML = `${said ? `<p>${esc(said)}</p>` : ''}<h3><i class="jer" style="background:${TURNS.KITS[T.who][1]}"></i>${esc(T.name)}, you're up</h3><p class="muted">${T.lead ? `${T.lead.i === T.who ? 'Your own' : `${esc(T.lead.name)}'s`} ${fmt(T.lead.time)} is the time to beat.` : 'You set the first time.'}</p>${T.last ? tableHtml(T, fmt) : ''}<div class="row last"><button class="btn go" data-a="go">Ready</button><button class="btn" data-a="skip">Skip turn</button><button class="btn" data-a="end">End game</button></div>`;
  }
}
