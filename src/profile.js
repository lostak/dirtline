// The Rider panel (level, achievements, garage, stats) and the unlock toasts. Drawing only:
// progress.js keeps the numbers.
import { ACH, GEAR, GEAR_KINDS } from './progress.js';
import { bikeCards } from './bikes.js';
import { BOOK } from './tricks.js';
import { dailyStreak, dayKey } from './daily.js';
import { say } from './controls.js';

// The record strip at the top of the Garage: daily trail streak and medals held (Dec 18 2026).
export function garageRecord(p, today = dayKey()) {
  const st = dailyStreak(p.dailyDays, today), m = p.medalCounts(), total = m.gold + m.silver + m.bronze;
  const days = (n) => `${n} day${n === 1 ? '' : 's'}`;
  const streak = st.current ? days(st.current) : 'None yet';
  const sub = [st.current && !st.doneToday ? 'Ride today to keep it' : '', !st.current ? "Finish today's daily trail to start one" : '', st.best ? `best ${days(st.best)}` : ''].filter(Boolean).join(' · ');
  return { streak, sub: sub.charAt(0).toUpperCase() + sub.slice(1), current: st.current, best: st.best, medals: m, medalText: `${m.gold} gold · ${m.silver} silver · ${m.bronze} bronze`, medalSub: total ? `On ${total} trail${total === 1 ? '' : 's'}` : 'Beat a trail time to earn one' };
}

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class Profile {
  // h: { progress, settings, equip(kind, id), imperial() }
  constructor(h) {
    this.h = h; this.tab = 'ach'; this.queue = []; this.showing = false;
    document.querySelectorAll('#profTabs button').forEach((b) => b.addEventListener('click', () => { this.tab = b.dataset.k; this.render(); }));
    $('profBody').addEventListener('click', (e) => {
      if (e.target.closest('[data-daily]')) { if (this.h.openDaily) this.h.openDaily(); return; }
      if (e.target.closest('[data-contest]')) { this.h.contest(); return; }
      if (e.target.closest('[data-pump]')) { this.h.pump(); return; }
      if (e.target.closest('[data-practise]')) { this.h.practise(); return; }
      const bk = e.target.closest('[data-bike]'); if (bk) { this.h.equip('bike', bk.dataset.bike); this.render(); return; }
      const su = e.target.closest('[data-setup]'); if (su) { this.h.equip(...su.dataset.setup.split(':')); this.render(); return; }
      const b = e.target.closest('[data-gear]'); if (!b) return;
      const [kind, id] = b.dataset.gear.split(':');
      if (!this.h.progress.has(kind, id)) { this.toastLocked(this.h.progress.how(kind, id)); return; }
      this.h.equip(kind, id); this.render();
    });
  }
  fmt(v, f) {
    const imp = this.h.imperial();
    if (f === 'm') return imp ? `${Math.round(v * 3.281).toLocaleString()} ft` : `${Math.round(v).toLocaleString()} m`;
    if (f === 'km') return imp ? `${(v / 1609.34).toFixed(v > 16093 ? 0 : 1)} mi` : `${(v / 1000).toFixed(v > 10000 ? 0 : 1)} km`;
    if (f === 'kmh') return imp ? `${Math.round(v * 2.237)} mph` : `${Math.round(v * 3.6)} km/h`;
    if (f === 's') return v >= 120 ? `${Math.floor(v / 60)} min` : `${v.toFixed(v < 10 ? 1 : 0)} s`;
    return Math.floor(v).toLocaleString();
  }
  badge() {
    const p = this.h.progress, L = p.level;
    $('profLvl').textContent = L.level;
    $('bProf').classList.toggle('new', !!this.unseen);
  }
  render() {
    const p = this.h.progress, L = p.level;
    this.unseen = false; this.badge();
    $('profLevel').innerHTML = `<div class="lvl"><b>${L.level}</b><span>Level</span></div><div class="xp"><div class="xpbar"><i style="width:${(100 * L.into / L.need).toFixed(1)}%"></i></div><small>${L.into.toLocaleString()} / ${L.need.toLocaleString()} XP to level ${L.level + 1} · ${Object.keys(p.unlocked).length} of ${ACH.length} achievements</small></div>`;
    document.querySelectorAll('#profTabs button').forEach((b) => b.classList.toggle('on', b.dataset.k === this.tab));
    const el = $('profBody');
    if (this.tab === 'ach') {
      let group = '';
      el.innerHTML = ACH.map((a) => {
        const done = !!p.unlocked[a.id], v = Math.min(a.goal, p.value(a.stat)), gear = p.gearFor(a);
        const head = a.group !== group ? `<div class="sec">${esc((group = a.group))}</div>` : '';
        return `${head}<div class="ach${done ? ' done' : ''}"><span class="medal">${done ? '★' : ''}</span><span class="nm">${esc(a.name)}<br><small>${esc(a.desc)}</small>${done ? '' : `<span class="abar"><i style="width:${(100 * v / a.goal).toFixed(1)}%"></i></span><small class="muted">${this.fmt(v, a.fmt)} / ${this.fmt(a.goal, a.fmt)}</small>`}</span>${gear.length ? `<span class="rw" title="Unlocks ${esc(GEAR_KINDS[gear[0].kind])}: ${esc(gear[0].name)}"><i style="background:${gear[0].color}"></i>${esc(gear[0].name)}</span>` : `<span class="rw xpv">+${a.xp}</span>`}</div>`;
      }).join('');
    } else if (this.tab === 'tricks') {
      el.innerHTML = '<div class="sec">In the air</div>' + BOOK.map((t) => { const n = p.stats[t.stat] || 0; return `${t.secs ? '<div class="sec">On one wheel</div>' : ''}<div class="ach tk${n ? ' done' : ''}"><span class="medal">${n ? '★' : ''}</span><span class="nm">${t.name}<small>${this.h.touch ? t.touch : t.key}</small></span><span class="rw">${n ? (t.secs ? `best ${n.toFixed(1)} s` : `${Math.floor(n).toLocaleString()} landed`) : `${t.points} pts${t.secs ? ' a second' : ''}`}</span></div>`; }).join('')
        + '<p class="muted hint">Different tricks in one jump are worth more together, and so are jumps and manuals in one line.</p>' + (this.h.practise ? '<button class="btn sm" data-practise title="A kicker and a soft landing on the nearest open slope">Practise on an air bag</button> <button class="btn sm" data-pump title="A loop of rollers and banked turns on the nearest flat ground: round and round without a turn of the pedals">Set up a pump track</button>' + (this.h.contest ? ' <button class="btn sm" data-contest title="Seven big jumps down the nearest open slope, and judges who score your run out of 100">Ride a slopestyle course</button>' : '') : '');
    } else if (this.tab === 'gear') {
      const r = garageRecord(p);
      el.innerHTML = `<div class="record"><button class="rdaily" data-daily title="Daily calendar and your results"><span class="rgo">Calendar ›</span><small>Daily streak</small><b>${r.current ? '🔥 ' : ''}${esc(r.streak)}</b><small>${esc(r.sub)}</small></button><div aria-label="Medals: ${esc(r.medalText)}"><small>Medals</small><b class="mc"><span class="m3">${r.medals.gold}</span><span class="m2">${r.medals.silver}</span><span class="m1">${r.medals.bronze}</span></b><small>${esc(r.medalSub)}</small></div></div><div class="sec">Bike</div>${bikeCards(this.h.settings.bike, this.h.settings)}` + Object.entries(GEAR).map(([kind, list]) => `<div class="sec">${GEAR_KINDS[kind]}</div><div class="swatches">${list.map((g) => {
        const has = p.has(kind, g.id), on = this.h.settings[kind] === g.id;
        return `<button class="sw${on ? ' on' : ''}${has ? '' : ' locked'}" data-gear="${kind}:${g.id}" title="${esc(has ? g.name : `${g.name}: ${p.how(kind, g.id)}`)}"><i style="background:${g.color}${g.metal ? ';background-image:linear-gradient(135deg,rgba(255,255,255,.55),rgba(255,255,255,0) 55%)' : ''}"></i><span>${esc(g.name)}</span>${has ? '' : '<em>🔒</em>'}</button>`;
      }).join('')}</div>`).join('') + `<p class="muted hint">${say('lockedGear', this.h.touch)}</p>`;
    } else {
      const s = p.stats;
      const tiles = [['Distance', this.fmt(s.dist, 'km')], ['Descended', this.fmt(s.vert, 'm')], ['Airtime', this.fmt(s.air, 's')], ['Top speed', this.fmt(s.topSpeed, 'kmh')],
        ['Timed runs', s.runs], ['Trails ridden', p.trails.size], ['Trail goals', s.goals], ['Places', p.places.size], ['Lifts', s.lifts],
        ['Flips', s.flips], ['360s', s.spins], ['Whips', s.whips], ['Barspins', s.barspins], ['Tailwhips', s.tailwhips], ['No-handers', s.nohanders], ['Supermans', s.supermans], ['Nose pivots', s.noses], ['Longest manual', `${(s.bigManual || 0).toFixed(1)} s`], ['Ladder bridges', s.ladders || 0], ['Gaps cleared', s.gaps || 0], ['Drops', s.drops || 0], ['Hips', s.hips || 0], ['Wall rides', s.walls || 0], ['Best trick jam', (s.jamBest || 0).toLocaleString('en-US')], ['Longest with the fox tail', `${s.foxBest || 0} s`], ['Perfect landings', s.perfects],
        ['Personal bests', s.bests], ['Daily trails', s.daily], ['Races', `${s.races || 0}${s.raceWins ? ` · ${s.raceWins} won` : ''}`], ['Longest train', this.fmt(s.trainBest || 0, 'm')], ['In a slipstream', this.fmt(s.towed || 0, 'm')], ['Enduros', `${s.enduros || 0}${s.enduroWins ? ` · ${s.enduroWins} won` : ''}`], ['Group runs', `${s.groupRuns}${s.groupWins ? ` · ${s.groupWins} won` : ''}`], ['Biggest air', this.fmt(s.bigAir, 's')], ['Places cleaned out', s.cleared], ['Trail medals', `${p.value('golds')} gold · ${p.value('silvers') - p.value('golds')} silver · ${p.value('medals') - p.value('silvers')} bronze`]];
      el.innerHTML = `<div class="tiles">${tiles.map(([k, v]) => `<div class="tile"><small>${k}</small><b>${typeof v === 'number' ? v.toLocaleString() : v}</b></div>`).join('')}</div>`;
    }
  }
  // unlock toasts, one at a time
  announce(list) {
    if (!list || !list.length) return;
    const p = this.h.progress;
    for (const a of list) {
      if (a.level) { const g = p.gearForLevel(a.level); this.queue.push({ kind: 'Level up', title: `Rider level ${a.level}`, sub: g.length ? `Unlocked ${GEAR_KINDS[g[0].kind].toLowerCase()}: ${g[0].name}` : 'Keep riding for more gear', color: g[0] && g[0].color }); }
      else { const g = p.gearFor(a); this.queue.push({ kind: 'Achievement', title: a.name, sub: g.length ? `${a.desc} · Unlocked ${GEAR_KINDS[g[0].kind].toLowerCase()}: ${g[0].name}` : `${a.desc} · +${a.xp} XP`, color: g[0] && g[0].color }); }
    }
    this.unseen = true; this.badge();
    if (!this.showing) this.next();
  }
  next() {
    const it = this.queue.shift(), el = $('achToast');
    if (!it) { this.showing = false; el.classList.remove('on'); return; }
    this.showing = true;
    el.innerHTML = `<span class="medal">★</span><span><small>${esc(it.kind)}</small><b>${esc(it.title)}</b><em>${esc(it.sub)}</em></span>${it.color ? `<i style="background:${it.color}"></i>` : ''}`;
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    if (this.onShow) this.onShow(it);
    setTimeout(() => this.next(), 3400);
  }
  toastLocked(how) { const el = $('profHint'); el.textContent = `🔒 ${how}`; el.classList.add('on'); clearTimeout(this.ht); this.ht = setTimeout(() => el.classList.remove('on'), 2600); }
}
