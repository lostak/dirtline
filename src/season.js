// A race season to ride on your own: a calendar of real race tracks, and the same twenty-four rivals all the way. At every round one qualifying run,
// then the final: whoever was slowest in qualifying goes first, so the time to beat grows better all afternoon, and once you are down you sit in the
// hot seat while the rest still come. Points at every round, a table, and the best three move up a class. What the rivals do is worked out from the class,
// the season and the round, never kept: only your own times are. Pure: no DOM, no network.
import { hashStr, rng } from './geo.js';
import { CONDITIONS } from './daily.js';
import { FIELD, nth } from './field.js';

export const SEASON = {
  CLASSES: [
    // pace: the best rider's and the last one's times, times the trail's reference time (gold is 1.1, silver 1.3, bronze 1.65)
    { id: 'regional', name: 'Regional', pace: [1.24, 1.82], rounds: [['winterberg', 'Freeride'], ['bpw', 'Watts Occurring'], ['northstar', 'Coaster'], ['hafjell', 'Buldreløypa'], ['rotorua', 'Storm Trooper']] },
    { id: 'national', name: 'National', pace: [1.13, 1.55], rounds: [['bromont', '7 Sept'], ['kranjska', 'Robe Twist'], ['sunpeaks', 'DH'], ['mammoth', 'Bullet DH'], ['angelfire', 'World Cup'], ['whistler', 'Lower A-Line']] },
    { id: 'world', name: 'World', pace: [1.055, 1.34], rounds: [['rotorua', 'Taniwha'], ['snowshoe', 'Pro DH'], ['mtstanne', 'A La Coupe du Monde'], ['pal', 'Best World Cup DHI 2019'], ['leogang', 'speedster'], ['schladming', 'Pro Downhill'], ['hafjell', 'NM-Løypa']] },
  ],
  CUT: 16, TRIES: 3,                                 // so many ride the final; times you may leave the start hut for one run: the first that you finish counts
  FINAL: [100, 84, 72, 62, 54, 47, 41, 36, 31, 27, 23, 19, 16, 13, 10, 8], QUALI: [10, 8, 6, 5, 4, 3, 2, 1],
  UP: 3,                                             // the best so many of a season move up
  EASY: 1.012,                                       // nobody risks everything in qualifying
  FORM: 0.016, BENT: 0.014, WET: 1.05,               // how much a day is worth either way; how much more or less for a steep or a wet one, by rider; everybody in the rain
  FALL: [0.05, 5, 13],                               // the chance that one of them goes down, and the s it costs
  STEEP: 0.17,                                       // a track that falls more than this (m per m) is a steep one
  SEAT: { RIDER: 2.4, ALL: 16, MIN: 0.7 },           // s one rider takes to come down while you wait, all of them together at most, and no quicker than that
  KEEP: 30,                                          // seasons that are remembered
  // light and rain of a round; 'rain' wets the track for you too
  WET_DAYS: 5,                                       // one round in so many is a wet one
  RIDERS: ['Mara Quill', 'Tobin Ash', 'Ilse Varga', 'Dario Penn', 'Saoirse Lund', 'Koa Merritt', 'Vik Halloran', 'Noor Castell', 'Bram Oxley', 'Tess Arvid', 'Rafe Dunmore', 'Lina Sorrel', 'Jonah Pike', 'Yuki Brandt', 'Cato Wilder', 'Freya Stroud', 'Emil Rask', 'Pia Lomax', 'Otto Fenwick', 'Zara Kestrel', 'Hank Dorsey', 'Milo Tarn', 'Greta Falk', 'Sol Embry'],
};
const S = SEASON, N = S.RIDERS.length, r2 = (v) => Math.round(v * 100) / 100, clampI = (v, a, b) => Math.min(b, Math.max(a, v | 0));
export const classOf = (st) => S.CLASSES[st.c];
// how your season stands. c: the class; n: which season there, from 1; h: [{ r: the track's reference time (s), g: how steep it is, q, f: your times (0: not
// ridden yet, -1: not finished) }], one for each round begun; t: how often you left the hut for the run at hand; up: the highest class open to you; w: [[class, season, place]]
export const newSeason = (c = 0, n = 1, up = c, w = []) => ({ c, n, h: [], t: 0, up, w });
const time = (v) => (v === -1 ? -1 : Number.isFinite(v) && v > 0 && v < 3600 ? r2(v) : 0);
export function cleanSeason(s) {
  if (!s || typeof s !== 'object' || !(s.c >= 0) || !(s.n >= 1)) return null; const c = clampI(s.c, 0, S.CLASSES.length - 1), of = S.CLASSES[c].rounds.length, h = [];
  for (const e of Array.isArray(s.h) ? s.h.slice(0, of) : []) { const r = Number(e && e.r), q = time(e && e.q), f = time(e && e.f); if (!(r > 5 && r < 3600) || !q) break; h.push({ r: r2(r), g: Math.min(1, Math.max(0, Number(e.g) || 0)), q, f }); if (!f && !outOf(h[h.length - 1], c, clampI(s.n, 1, 9999), h.length - 1)) break; }
  const w = (Array.isArray(s.w) ? s.w : []).filter((x) => Array.isArray(x) && S.CLASSES[x[0]] && x[1] >= 1 && x[2] >= 1 && x[2] <= N + 1).map((x) => x.slice(0, 3).map((v) => v | 0)).slice(-S.KEEP);
  return { c, n: clampI(s.n, 1, 9999), h, t: clampI(s.t, 0, S.TRIES), up: Math.max(c, clampI(s.up, 0, S.CLASSES.length - 1)), w };
}
// of two devices' seasons the one that is further on
const far = (s) => (s ? s.w.length * 1000 + s.h.reduce((a, e) => a + 1 + (e.f ? 1 : 0), 0) : -1);
export function mergeSeasons(a, b) { const A = cleanSeason(a), B = cleanSeason(b); if (!A || !B) return A || B; const out = far(B) > far(A) ? B : A; out.up = Math.max(A.up, B.up); return out; }

// ---------- the rivals ----------
// what each of them is like: the same all through their lives. steep, wet: how much better (below 0) or worse they are on such a day; calm: how even
const TRAITS = S.RIDERS.map((name) => { const r = rng(hashStr(`season rider:${name}`)); return { steep: r() * 2 - 1, wet: r() * 2 - 1, calm: 0.5 + r() * 0.9 }; });
// how good they are in this class, this season: 0 the best, 1 the last
function rank(c, n) { return S.RIDERS.map((name, i) => [hashStr(`season:${c}:${n}:${name}`) + 0, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).reduce((o, [, i], k) => { o[i] = k / (N - 1); return o; }, []); }
export const wetRound = (c, n, i) => hashStr(`season rain:${c}:${n}:${i}`) % S.WET_DAYS === 0;
const RAIN = { id: 'rain', light: 'rain', name: 'Rain', icon: '🌧️' };
export const roundCondition = (c, n, i) => (wetRound(c, n, i) ? RAIN : CONDITIONS[hashStr(`season light:${c}:${n}:${i}`) % CONDITIONS.length]);
// their times in a run, 'q' or 'f': [{ id, name, time, fell }], in the order of RIDERS
export function rivalTimes(c, n, i, run, { r: ref, g = 0 }) {
  const [lo, hi] = S.CLASSES[c].pace, at = rank(c, n), wet = wetRound(c, n, i);
  return S.RIDERS.map((name, k) => {
    const d = rng(hashStr(`season run:${c}:${n}:${i}:${run}:${name}`)), T = TRAITS[k], form = (d() + d() - 1) * 2 * S.FORM * T.calm, fell = d() < S.FALL[0], cost = S.FALL[1] + d() * (S.FALL[2] - S.FALL[1]);
    const v = ref * (lo + (hi - lo) * Math.pow(at[k], 0.85)) * (1 + form + (g > S.STEEP ? T.steep * S.BENT : 0) + (wet ? T.wet * S.BENT : 0)) * (wet ? S.WET : 1) * (run === 'q' ? S.EASY : 1);
    return { id: `s${k}`, name, time: r2(Math.max(ref * FIELD.FLOOR, v) + (fell ? cost : 0)), fell };
  });
}
// everybody of a run in the order they finish, you too; who did not finish comes last
const order = (L) => L.sort((a, b) => (a.time < 0) - (b.time < 0) || a.time - b.time || (a.you ? -1 : b.you ? 1 : a.name < b.name ? -1 : 1)).map((x, i) => ({ ...x, place: i + 1 }));
const you = (time) => ({ id: 'you', name: 'You', you: true, time });
export const qualiRows = (c, n, i, e) => order([...rivalTimes(c, n, i, 'q', e), ...(e.q ? [you(e.q)] : [])]);
const outOf = (e, c, n, i) => { const me = qualiRows(c, n, i, e).find((x) => x.you); return !!me && (me.time < 0 || me.place > S.CUT); };
// who starts when in the final, the slowest of qualifying first
export const startList = (c, n, i, e) => qualiRows(c, n, i, e).slice(0, S.CUT).filter((x) => x.time > 0).reverse();
// the final: of those who made it
export function finalRows(c, n, i, e) {
  const T = new Map(rivalTimes(c, n, i, 'f', e).map((x) => [x.id, x])), L = startList(c, n, i, e).filter((x) => !x.you).map((x) => T.get(x.id)); return order([...L, ...(e.f && !outOf(e, c, n, i) ? [you(e.f)] : [])]);
}
// a round is over when you have ridden the final, or are out of it
export const roundOver = (st, i) => { const e = st.h[i]; return !!e && (!!e.f || (!!e.q && outOf(e, st.c, st.n, i))); };
// the round at hand, or the number of rounds when the season is done
export const roundAt = (st) => { let i = 0; while (roundOver(st, i)) i++; return i; };
export const seasonDone = (st) => roundAt(st) >= classOf(st).rounds.length;
// what comes next: { i, run: 'q' | 'f', spot, trail, cond, tries }, or null at the season's end
export function nextUp(st) { const i = roundAt(st), R = classOf(st).rounds[i]; return R ? { i, run: st.h[i] ? 'f' : 'q', spot: R[0], trail: R[1], cond: roundCondition(st.c, st.n, i), tries: S.TRIES - st.t } : null; }
// the track: the longest of that name on the map there
export const roundTrack = (name, routes) => routes.filter((r) => r.kind === 'mtb' && r.name === name).sort((a, b) => b.len - a.len || (a.id < b.id ? -1 : 1))[0] || null;

// whose time you go for as you leave the hut. In qualifying: the last one who makes the final; in the final: who leads just then. null: nobody is down yet
export function toBeat(c, n, i, run, e) {
  if (run === 'q') { const L = order(rivalTimes(c, n, i, 'q', e)), x = L[S.CUT - 1]; return { ...x, why: 'the last one into the final' }; }
  const L = startList(c, n, i, e), at = L.findIndex((x) => x.you), before = new Set(L.slice(0, at).map((x) => x.id)), T = finalRows(c, n, i, { ...e, f: 0 }).filter((x) => before.has(x.id)); return T.length ? { ...T[0], why: 'leads' } : null;
}
// The hot seat: those who come down after you, one by one. [{ name, split: [s ahead (below 0) or behind the best time so far, at two points], time, gap, place (so far), lead: the best
// time so far, of whom }]. rows: how the table stands after each
export function hotSeat(c, n, i, e) {
  const L = startList(c, n, i, e), at = L.findIndex((x) => x.you), T = new Map(finalRows(c, n, i, e).map((x) => [x.id, x])); let down = L.slice(0, at + 1).map((x) => T.get(x.id)).filter(Boolean); const out = [];
  for (const q of L.slice(at + 1)) {
    const x = T.get(q.id), best = order(down.map((v) => ({ ...v })))[0], lead = best && best.time > 0 ? best : null, d = rng(hashStr(`season split:${c}:${n}:${i}:${x.id}`)), gap = lead ? x.time - lead.time : 0, at2 = x.fell ? 0.35 : 1;
    const split = [0.34, 0.69].map((k) => r2(gap * k * (x.fell ? at2 : 1) + (d() - 0.5) * 0.012 * x.time * (1 - k))); down = [...down, x]; const rows = order(down.map((v) => ({ ...v })));
    out.push({ id: x.id, name: x.name, split, time: x.time, fell: x.fell, gap: r2(gap), place: rows.find((v) => v.id === x.id).place, you: (rows.find((v) => v.you) || {}).place || 0, rows });
  }
  return out;
}
// s for each of n who are still to come
export const seatPace = (n) => Math.max(S.SEAT.MIN, Math.min(S.SEAT.RIDER, S.SEAT.ALL / Math.max(1, n)));

// ---------- points ----------
// what a round gave everybody: Map id -> points
export function roundPoints(st, i) {
  const e = st.h[i], out = new Map(); if (!e) return out; const give = (rows, P) => rows.forEach((x) => { if (x.time > 0 && P[x.place - 1]) out.set(x.id, (out.get(x.id) || 0) + P[x.place - 1]); });
  give(qualiRows(st.c, st.n, i, e), S.QUALI); if (roundOver(st, i)) give(finalRows(st.c, st.n, i, e), S.FINAL); return out;
}
// the table: [{ id, name, you, points, place, best: the best place in a final }]. Level on points: who has the better best place, and then you
export function standings(st) {
  const by = new Map([...S.RIDERS.map((name, k) => [`s${k}`, { id: `s${k}`, name, points: 0, best: 99 }]), ['you', { id: 'you', name: 'You', you: true, points: 0, best: 99 }]]);
  st.h.forEach((e, i) => { for (const [id, p] of roundPoints(st, i)) by.get(id).points += p; if (roundOver(st, i)) for (const x of finalRows(st.c, st.n, i, e)) if (x.time > 0) by.get(x.id).best = Math.min(by.get(x.id).best, x.place); });
  return [...by.values()].sort((a, b) => b.points - a.points || a.best - b.best || (a.you ? -1 : b.you ? 1 : a.name < b.name ? -1 : 1)).map((x, i) => ({ ...x, place: i + 1 }));
}
// the first few, and you with those just before and behind you
export const shownRows = (rows, n = 5) => { const at = rows.findIndex((r) => r.you); return rows.filter((r, i) => i < n || (at >= 0 && Math.abs(i - at) <= 1)); };

// ---------- what happens ----------
// you leave the hut: false when there is no start left (that run is then down as not finished)
export function leaveHut(st, e) { if (st.t < S.TRIES) { st.t++; return true; } rode(st, -1, e); return false; }
// a run of yours is in: time (s), or -1. e: { r, g } of the track. -> { run, i, rows, me, out: not in the final, over: the round, done: the season }
export function rode(st, time, { r, g = 0 }) {
  const up = nextUp(st); if (!up || !(r > 5)) return null; const v = time > 0 ? r2(time) : -1; st.t = 0;
  if (up.run === 'q') st.h.push({ r: r2(r), g: Math.round(g * 1000) / 1000, q: v, f: 0 }); else st.h[up.i].f = v;
  const e = st.h[up.i], out = up.run === 'q' && outOf(e, st.c, st.n, up.i), rows = up.run === 'q' ? qualiRows(st.c, st.n, up.i, e) : finalRows(st.c, st.n, up.i, e);
  return { run: up.run, i: up.i, rows, me: rows.find((x) => x.you), out, over: roundOver(st, up.i), done: seasonDone(st) };
}
// the season is over: it is written down, and the next one begins, a class higher for the best three. -> { place, up, st }
export function endSeason(st) {
  if (!seasonDone(st)) return null; const place = standings(st).find((x) => x.you).place, next = Math.min(S.CLASSES.length - 1, st.c + 1), up = place <= S.UP && next > st.up, w = [...st.w, [st.c, st.n, place]].slice(-S.KEEP), open = up ? next : st.up;
  return { place, up, title: place === 1, st: seasonIn(up ? next : st.c, open, w) };
}
// the next season in a class that is open to you
export const seasonIn = (c, up, w) => newSeason(Math.min(c, up), w.filter((x) => x[0] === Math.min(c, up)).reduce((m, x) => Math.max(m, x[1]), 0) + 1, up, w);
export const titles = (st) => st.w.filter((x) => x[2] === 1).length;

// ---------- what is written about it ----------
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const signed = (v) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(2)}`;
export const seasonKey = (st) => `${st.c}:${st.n}:${roundAt(st)}`;
// the season and round a mountain was opened for, as in its key: the light it is ridden in
export const keyCondition = (k) => { const [c, n, i] = String(k).split(':').map(Number); return roundCondition(c, n, i); };
export const seasonTitle = (st) => `${classOf(st).name} season${st.n > 1 ? ` ${st.n}` : ''}`;
const row = (r, t, cls = '') => `<li class="${r.you ? 'me' : ''}${cls}"><span class="n">${r.place}</span><span class="who">${esc(r.name)}${r.fell ? ' <small>fell</small>' : ''}</span><span class="t">${t}</span></li>`;
// rows of a run; those who are not next to each other have a gap between them. cut: the line under the last one into the final
export function runTable(rows, fmt, n = 5, cut = 0) {
  const L = shownRows(rows, n); return `<ol class="lb cuplb">${L.map((r, i) => `${i && r.place > L[i - 1].place + 1 ? '<li class="gap" aria-hidden="true"></li>' : ''}${row(r, r.time > 0 ? fmt(r.time) : 'did not finish', cut && r.place > cut ? ' out' : '')}`).join('')}</ol>`;
}
export const pointsTable = (rows, n = 5) => { const L = shownRows(rows, n); return `<ol class="lb cuplb">${L.map((r, i) => `${i && r.place > L[i - 1].place + 1 ? '<li class="gap" aria-hidden="true"></li>' : ''}${row(r, `${r.points} <small>pts</small>`)}`).join('')}</ol>`; };
// one who comes down while you wait. step: 0 on the way, 1 and 2: past the split times, 3: down
export function seatHtml(list, at, step, fmt, first) {
  const x = list[at], rows = step > 2 ? x.rows : at ? list[at - 1].rows : first, me = rows.find((r) => r.you), left = list.length - at - (step > 2 ? 1 : 0);
  const say = (v) => `<i class="${v < 0 ? 'down' : 'up'}">${signed(v)}</i>`;   // (ahead of the best: bad news for you)
  return `<div class="seat"><small>${me && me.place === 1 ? 'You sit in the hot seat' : `You are ${nth(me ? me.place : rows.length)} for now`} · ${left ? `${left} still to come` : 'everybody is down'}</small><p class="sr"><b>${esc(x.name)}</b>${step > 0 ? say(x.split[0]) : ''}${step > 1 ? say(x.split[1]) : ''}${step > 2 ? `<em>${fmt(x.time)}</em>` : '<em>on the track</em>'}</p>${runTable(rows, fmt, 3)}</div><button class="btn sm" data-season="skip">Skip to the result</button>`;
}
// the rounds of the season, one a row: where, and what came of it
export function roundsHtml(st, place) {
  const at = roundAt(st); return `<ol class="cupst">${classOf(st).rounds.map(([id, trail], i) => { const over = roundOver(st, i), e = st.h[i], me = over && e.f ? finalRows(st.c, st.n, i, e).find((x) => x.you) : null, p = over ? roundPoints(st, i).get('you') || 0 : 0;
    return `<li class="${over ? 'in' : ''}${i === at ? ' now' : ''}"><small>${i + 1}</small><span>${esc(place(id))} <small>${esc(trail)}</small></span><b>${over ? (me && me.time > 0 ? nth(me.place) : 'out') : i === at && e ? 'final next' : roundCondition(st.c, st.n, i).icon}</b><u>${over ? `+${p}` : ''}</u></li>`; }).join('')}</ol>`;
}
// what to do now: [the button's words, a line over it]
export function seasonSay(st, place) {
  const u = nextUp(st), R = classOf(st).rounds.length; if (!u) { const p = standings(st).find((x) => x.you).place, up = p <= S.UP && st.c + 1 < S.CLASSES.length && st.up <= st.c; return { go: up ? `On to the ${S.CLASSES[st.c + 1].name} season` : 'Start the next season', head: `${seasonTitle(st)} is over`, name: p === 1 ? 'You won it' : `You finished ${nth(p)}`, what: up ? `The best ${S.UP} move up a class` : '' }; }
  return { go: `${u.run === 'q' ? 'Ride qualifying' : 'Ride the final'}${u.tries < S.TRIES ? ` (${u.tries ? `${u.tries} start${u.tries > 1 ? 's' : ''} left` : 'no start left'})` : ''}`, head: `${seasonTitle(st)} · round ${u.i + 1} of ${R}`, name: place(u.spot), what: `${u.cond.icon} ${u.cond.name} · ${u.trail}` };
}
// the card among the mountains (panel: false), or the whole of it in its panel
export function seasonHtml(st, place, panel = false) {
  const w = seasonSay(st, place), T = standings(st), me = T.find((x) => x.you), u = nextUp(st), on = st.h.length > 0, head = `<small>${esc(w.head)}</small><b>${esc(w.name)}</b>`, mine = on ? `${nth(me.place)} in the table, ${me.points} points` : '';
  if (!panel) return `<div class="daily season">${head}<span class="muted">${[esc(w.what), mine || 'your own race season: 24 rivals, a qualifying run and a final at every round'].filter(Boolean).join(' · ')}</span><span class="drow"><button class="btn go sm" data-season="${u ? 'go' : 'next'}">${esc(w.go)}</button><button class="btn sm" data-season="panel">${on ? 'Table' : 'How it works'}</button></span></div>`;
  const pick = st.up > 0 && !on ? `<div class="seg">${S.CLASSES.slice(0, st.up + 1).map((c, i) => `<button data-season="class" data-c="${i}" class="${i === st.c ? 'on' : ''}">${c.name}</button>`).join('')}</div>` : '';
  const how = on ? '' : `<span class="muted">${classOf(st).rounds.length} rounds on real race tracks, always the same 24 rivals. One qualifying run, and the best ${S.CUT} ride the final, the slowest first: once you are down you wait in the hot seat while the rest still come. You may leave the start ${S.TRIES} times for each run; the first one you finish counts. The best ${S.UP} of the season move up a class.</span>`;
  return `<div class="dtoday season">${head}<span class="dres">${esc(w.what)}</span>${pick}${how}${roundsHtml(st, place)}${on ? `<p class="lbh">${mine}</p>${pointsTable(T)}` : ''}<div class="drow"><button class="btn go sm" data-season="${u ? 'go' : 'next'}">${esc(w.go)}</button>${u ? '<button class="btn sm" data-season="try">Practise the track</button>' : ''}</div></div>`;
}
