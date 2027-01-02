// Rider profile page: level and title, records, trail personal bests, career numbers, trophies and
// the bike you ride, for you and (signed in) as a public page at ?rider=NAME. Pure: main.js supplies
// the data and puts the HTML on screen.
import { wordsIn } from './measure.js';
import { ACH, GEAR_KINDS, gearItem, levelOf, xpFrom } from './progress.js';

export const TITLES = [[1, 'Rookie'], [5, 'Trail rat'], [10, 'Shredder'], [15, 'Ripper'], [20, 'Sender'], [28, 'Pro'], [35, 'Legend']];
export const titleFor = (level) => TITLES.reduce((t, [l, name]) => (level >= l ? name : t), TITLES[0][1]);

// The public part of progress (what a profile shows and what the server hands out for a name):
// counts of trails, places and daily days, never the lists (they say where someone rides).
export function cardFrom(p) {
  if (!p) return { stats: {}, unlocked: [], trails: 0, places: 0, daily: 0, medals: { gold: 0, silver: 0, bronze: 0 }, gear: {}, pbs: [] };
  if (typeof p.medalCounts === 'function') {
    return { stats: { ...p.stats }, unlocked: Object.keys(p.unlocked), trails: p.trails.size, places: p.places.size, daily: p.dailyDays.size, medals: p.medalCounts(), gear: {}, pbs: [] };
  }
  const m = p.medals || {};
  return {
    stats: { ...(p.stats || {}) }, unlocked: Array.isArray(p.unlocked) ? [...p.unlocked] : Object.keys(p.unlocked || {}),
    trails: p.trails | 0, places: p.places | 0, daily: p.daily | 0,
    medals: { gold: m.gold | 0, silver: m.silver | 0, bronze: m.bronze | 0 }, gear: { ...(p.gear || {}) }, pbs: (p.pbs || []).slice(0, 8),
  };
}

// your local personal bests (localStorage dirtline:best:<place>:<route>), newest first
export function localBests(store = globalThis.localStorage, n = 8) {
  const out = [];
  try {
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i); if (!k || !k.startsWith('dirtline:best:')) continue;
      const rest = k.slice('dirtline:best:'.length), j = rest.indexOf(':');
      const route = rest.slice(j + 1);
      let v = null; try { v = JSON.parse(store.getItem(k)); } catch { /* bad row */ }
      if (!v || !(v.time > 0)) continue;
      out.push({ name: routeName(route), secs: v.time, at: v.at || 0 });
    }
  } catch { /* storage off */ }
  // one row per trail name (old pin-keyed copies of the same trail keep the faster)
  const best = new Map();
  for (const r of out) { const c = best.get(r.name); if (!c || r.secs < c.secs) best.set(r.name, r); }
  return [...best.values()].sort((a, b) => b.at - a.at || a.secs - b.secs).slice(0, n);
}
// "mtb:a-line" -> "A-line"; ids without a name stay as a plain label
export function routeName(route) {
  const m = /^[a-z]+:(.+)$/.exec(String(route || ''));
  if (!m || /^(way|relation|node|r)\d/.test(m[1])) return 'Unnamed trail';
  const t = m[1].trim(); return t.charAt(0).toUpperCase() + t.slice(1);
}

const n0 = (v) => Math.round(v || 0).toLocaleString('en-US');
export function fmtDist(m, imp) { return imp ? `${((m || 0) / 1609.34).toFixed((m || 0) >= 160934 ? 0 : 1)} mi` : `${((m || 0) / 1000).toFixed((m || 0) >= 100000 ? 0 : 1)} km`; }
export function fmtVert(m, imp) { return imp ? `${n0((m || 0) * 3.281)} ft` : `${n0(m)} m`; }
export function fmtSpeed(ms, imp) { return imp ? `${Math.round((ms || 0) * 2.237)} mph` : `${Math.round((ms || 0) * 3.6)} km/h`; }
export function fmtDur(s) { s = Math.round(s || 0); return s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.floor(s % 3600 / 60)).padStart(2, '0')} m` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
export function fmtRun(secs) { const m = Math.floor(secs / 60), s = secs - m * 60; return `${m}:${s.toFixed(2).padStart(5, '0')}`; }

export function profileModel(card, who = {}, imperial = false) {
  const st = card.stats || {};
  const xp = xpFrom({ stats: st, trails: card.trails, places: card.places, medals: card.medals, unlocked: card.unlocked });
  const L = levelOf(xp), done = new Set(card.unlocked);
  const gear = {}; for (const k of Object.keys(GEAR_KINDS)) gear[k] = gearItem(k, (card.gear || {})[k]);
  return {
    name: who.name || 'You', guest: !!who.guest, since: who.since || null,
    level: L.level, title: titleFor(L.level), xp, into: L.into, need: L.need, pct: Math.round(100 * L.into / L.need),
    records: [
      ['Top speed', fmtSpeed(st.topSpeed, imperial)],
      ['Biggest air', `${(st.bigAir || 0).toFixed(1)} s`],
      ['Gold medals', n0(card.medals.gold)],
      ['Trail medals', n0(card.medals.gold + card.medals.silver + card.medals.bronze)],
    ],
    stats: [
      ['Distance', fmtDist(st.dist, imperial)],
      ['Descended', fmtVert(st.vert, imperial)],
      ['Airtime', fmtDur(st.air)],
      ['Timed runs', n0(st.runs)],
      ['Trail goals', n0(st.goals || 0)],
      ['Trails ridden', n0(card.trails)],
      ['Places', n0(card.places)],
      ['Lifts', n0(st.lifts)],
      ['Flips', n0(st.flips)],
      ['360s', n0(st.spins)],
      ['Whips', n0(st.whips)],
      ['Barspins', n0(st.barspins)], ['Tailwhips', n0(st.tailwhips)], ['No-handers', n0(st.nohanders)], ['Supermans', n0(st.supermans)], ['Gaps cleared', n0(st.gaps)], ['Drops', n0(st.drops)], ['Hips', n0(st.hips)], ['Wall rides', n0(st.walls)], ['Nose pivots', n0(st.noses)],
      ['Perfect landings', n0(st.perfects)],
      ['Personal bests', n0(st.bests)],
      ['Daily trails', n0(st.daily)],
      ['Races', `${n0(st.races)}${st.raceWins ? ` · ${n0(st.raceWins)} won` : ''}`], ['Group runs', `${n0(st.groupRuns)}${st.groupWins ? ` · ${n0(st.groupWins)} won` : ''}`],
    ],
    medals: card.medals,
    pbs: (card.pbs || []).map((r) => ({ name: r.name, time: fmtRun(r.secs), when: r.at ? new Date(r.at).toISOString().slice(0, 10) : '' })),
    achievements: ACH.map((a) => ({ id: a.id, name: a.name, desc: wordsIn(a.desc, imperial), done: done.has(a.id) })),
    achDone: ACH.filter((a) => done.has(a.id)).length, achTotal: ACH.length,
    gear,
  };
}

// You vs them, stat by stat (on someone else's page): higher wins every row. Plus head to head on
// trails you have both timed (lower time wins). Returns rows, trail rows and a tally.
const xpOf = (c) => xpFrom({ stats: c.stats || {}, trails: c.trails, places: c.places, medals: c.medals, unlocked: c.unlocked });
export const COMPARE = [
  ['Level', (c) => levelOf(xpOf(c)).level, (v) => n0(v)],
  ['XP', (c) => xpOf(c), (v) => n0(v)],
  ['Top speed', (c) => c.stats.topSpeed, (v, i) => fmtSpeed(v, i)],
  ['Biggest air', (c) => c.stats.bigAir, (v) => `${(v || 0).toFixed(1)} s`],
  ['Gold medals', (c) => c.medals.gold, (v) => n0(v)],
  ['Trail medals', (c) => c.medals.gold + c.medals.silver + c.medals.bronze, (v) => n0(v)],
  ['Trail goals', (c) => c.stats.goals || 0, (v) => n0(v)],
  ['Distance', (c) => c.stats.dist, (v, i) => fmtDist(v, i)],
  ['Descended', (c) => c.stats.vert, (v, i) => fmtVert(v, i)],
  ['Airtime', (c) => c.stats.air, (v) => fmtDur(v)],
  ['Trails ridden', (c) => c.trails, (v) => n0(v)],
  ['Places', (c) => c.places, (v) => n0(v)],
  ['Trophies', (c) => c.unlocked.filter((id) => ACH.some((a) => a.id === id)).length, (v) => n0(v)],
  ['Flips', (c) => c.stats.flips, (v) => n0(v)],
  ['Whips', (c) => c.stats.whips, (v) => n0(v)],
  ['Daily trails', (c) => c.stats.daily, (v) => n0(v)],
];
export function compareCards(me, them, imperial = false) {
  const rows = COMPARE.map(([label, get, fmt]) => {
    const a = +get(me) || 0, b = +get(them) || 0, max = Math.max(a, b);
    return { label, a, b, fa: fmt(a, imperial), fb: fmt(b, imperial), win: a > b ? 'me' : b > a ? 'them' : 'tie', pa: max ? Math.round(100 * a / max) : 0, pb: max ? Math.round(100 * b / max) : 0 };
  });
  const mine = new Map(); for (const r of me.pbs || []) { const k = String(r.name).toLowerCase(); if (r.secs > 0 && (!mine.has(k) || r.secs < mine.get(k).secs)) mine.set(k, r); }
  const trails = [];
  for (const r of them.pbs || []) {
    const m = mine.get(String(r.name).toLowerCase());
    if (!m || !(r.secs > 0) || r.name === 'Unnamed trail' || trails.some((t) => t.name.toLowerCase() === String(r.name).toLowerCase())) continue;
    const d = m.secs - r.secs;
    trails.push({ name: r.name, a: m.secs, b: r.secs, fa: fmtRun(m.secs), fb: fmtRun(r.secs), gap: `${d < 0 ? '−' : d > 0 ? '+' : '±'}${Math.abs(d).toFixed(2)} s`, win: Math.abs(d) < 0.005 ? 'tie' : d < 0 ? 'me' : 'them' });
  }
  const all = [...rows, ...trails];
  return { rows, trails, me: all.filter((r) => r.win === 'me').length, them: all.filter((r) => r.win === 'them').length, ties: all.filter((r) => r.win === 'tie').length };
}

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function profileHTML(m, opts = {}) {
  return `<div class="pf-hero">${opts.portrait ? `<img src="${esc(opts.portrait)}" alt="${esc(m.name)}'s bike">` : '<div class="pf-ph"></div>'}
    <div><div class="pf-title">${esc(m.title)}</div><h2>${esc(m.name)}</h2>
    <div class="pf-lv"><span>Level ${m.level}</span><span class="pf-bar"><u style="width:${m.pct}%"></u></span><span>${n0(m.into)} / ${n0(m.need)} XP</span></div>
    <div class="muted">${m.achDone} of ${m.achTotal} trophies · <span class="mc"><span class="m3">${m.medals.gold}</span><span class="m2">${m.medals.silver}</span><span class="m1">${m.medals.bronze}</span></span>${m.since ? ` · riding since ${esc(m.since)}` : ''}${m.guest ? ' · guest (sign in for a public profile)' : ''}</div></div></div>
    <div class="sec">Records</div><div class="tiles">${m.records.map(([k, v]) => `<div class="tile"><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}</div>
    <div class="sec">Trail bests</div>${m.pbs.length ? `<ol class="pf-list">${m.pbs.map((r, i) => `<li><b>${i + 1}</b><span>${esc(r.name)}<small>${esc(r.when)}</small></span><b>${esc(r.time)}</b></li>`).join('')}</ol>` : '<p class="muted">Finish a timed trail and your best time shows up here.</p>'}
    <div class="sec">Career</div><div class="tiles">${m.stats.map(([k, v]) => `<div class="tile"><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join('')}</div>
    <div class="sec">Trophies · ${m.achDone} of ${m.achTotal}</div><div class="pf-ach">${m.achievements.map((a) => `<i class="${a.done ? 'done' : ''}" data-n="${esc(a.name)}" title="${esc(a.name)}: ${esc(a.desc)}${a.done ? ' (earned)' : ''}"></i>`).join('')}</div>
    ${opts.compare ? compareHTML(opts.compare, m.name) : ''}
    ${opts.following ? followingHTML(opts.following) : ''}
    <div class="sec">The bike</div><div class="pf-fit">${Object.entries(GEAR_KINDS).map(([k, n]) => `<span><i style="background:${esc(m.gear[k].color)}"></i>${esc(n)}: ${esc(m.gear[k].name)}</span>`).join('')}</div>`;
}

export function compareHTML(c, name) {
  const verdict = c.me > c.them ? `You lead ${c.me}–${c.them}` : c.them > c.me ? `${esc(name)} leads ${c.them}–${c.me}` : `Dead even ${c.me}–${c.them}`;
  const head = `<div class="hd"><b>You</b><span></span><small></small><span></span><b>${esc(name)}</b></div>`;
  return `<div class="sec">You vs ${esc(name)} · ${verdict}</div><div class="pf-vs">${head}${c.rows.map((r) => `<div class="${r.win}"><b>${esc(r.fa)}</b><span><i style="width:${r.pa}%"></i></span><small>${esc(r.label)}</small><span><i style="width:${r.pb}%"></i></span><b>${esc(r.fb)}</b></div>`).join('')}</div>`
    + (c.trails.length ? `<div class="sec">Head to head · trails you've both timed</div><ol class="pf-list pf-h2h">${c.trails.map((t) => `<li class="${t.win}"><b>${esc(t.fa)}</b><span>${esc(t.name)}<small>${t.win === 'me' ? `You're ${esc(t.gap.slice(1))} faster` : t.win === 'them' ? `${esc(name)} is ${esc(t.gap.slice(1))} faster` : 'Dead heat'}</small></span><b>${esc(t.fb)}</b></li>`).join('')}</ol>` : '');
}
export function followingHTML(names) {
  return `<div class="sec">Following · ${names.length}</div>${names.length ? `<div class="pf-follow">${names.map((n) => `<button type="button" data-rider="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : '<p class="muted">Follow riders from their page and they are listed here.</p>'}`;
}

// profile links: ?rider=NAME (rider names: 3 to 16 of letters, digits, space, _ and -)
export const NAME_RE = /^[A-Za-z0-9_ -]{3,16}$/;
export function parseRiderParam(search) {
  let n = null; try { n = new URLSearchParams(String(search || '')).get('rider'); } catch { return null; }
  return n && NAME_RE.test(n) ? n : null;
}
export const riderLink = (base, name) => `${String(base).replace(/[?#].*$/, '')}?rider=${encodeURIComponent(name)}`;
