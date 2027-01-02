// The weekly cup: one mountain a week for everybody, three trails down it, the lowest sum of your best times wins. Monday 00:00 UTC to the next one;
// ride the stages in any order and as often as you like, on any day. Every stage has a board of its own (src/online.js, as the daily trail does);
// the cup's own table is worked out from the three. Pure: no DOM, no network.
import { hashStr } from './geo.js';
import { addDays, daysBetween, dailySpot, CONDITIONS, LATE } from './daily.js';

export const CUP = {
  STAGES: 3, FROM: '2026-12-28',                     // the first one's Monday
  FALL: [[60, 600], [30, 400], [12, 250]], LONG: 5000,   // m it drops and is long, the best there is first (as the daily); none longer than this
  AGAIN: 10,                                         // weeks a mountain is not picked again
  TOP: 50, SHOW: 5,                                  // rows asked of each stage's board, and shown
  NOT: ['fortwilliam', 'silverstar', 'thredbo'], SINCE: { chatel: '2027-01-11' },   // SINCE: has had them since its map was widened; the weeks before stay as they were
               // parks without three trails for it on the map (tests/cup.accuracy.test.js)
  DULL: /\b(climb|mont[ée]e|uphill|ascent|walk|walkway|access|connector|road|track)\b/i,   // a way up, or on foot: no race down it
  PLAIN: /\b(route|chemin|sentier|sentiero|strada|via)\b|(weg|strasse|straße|veg|vei|vegen|veien|løypa)\b/i,   // a road or a way to walk by its name: only where there is nothing better
  KEEP: 60,                                          // weeks of yours that are kept
};
const real = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(Date.parse(d + 'T00:00:00Z') || 0).toISOString().slice(0, 10) === d;
// the Monday of a day's week
export const weekOf = (day) => addDays(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7));
const isWeek = (w) => real(w) && w >= CUP.FROM && weekOf(w) === w;
export const cupNumber = (week) => (isWeek(week) ? daysBetween(CUP.FROM, week) / 7 + 1 : 0);
// only this week's can be ridden
export const cupOpen = (week, today) => isWeek(week) && weekOf(today) === week;
export const cupLeft = (now = Date.now()) => Date.parse(addDays(weekOf(new Date(now).toISOString().slice(0, 10)), 7) + 'T00:00:00Z') - now;
export const cupCondition = (week) => CONDITIONS[hashStr('cup light:' + week) % CONDITIONS.length];
export const stageBoard = (week, i) => [`cup:${week}`, `stage:${i + 1}`];   // its place and its route on the boards

// The week's mountain: no one of the last ten weeks', and no daily's of that week. Worked out from the first week on, so that all get the same
export function cupSpot(week, spots) {
  if (!isWeek(week)) return null; const past = []; let pick = null;
  for (let w = CUP.FROM; w <= week; w = addDays(w, 7)) {
    const parks = spots.filter((s) => s.kind === 'park' && !CUP.NOT.includes(s.id) && !(w < CUP.SINCE[s.id]) && (!s.added || s.added <= w)).sort((a, b) => (a.id < b.id ? -1 : 1)); if (!parks.length) { pick = null; continue; }
    const daily = Array.from({ length: 7 }, (_, i) => (dailySpot(addDays(w, i), spots) || {}).id), last = past.slice(-Math.min(CUP.AGAIN, parks.length - 1)), fresh = parks.filter((p) => !last.includes(p.id)), free = fresh.filter((p) => !daily.includes(p.id)), from = free.length ? free : fresh;
    pick = from[hashStr('cup:' + w) % from.length]; past.push(pick.id);
  }
  return pick;
}
// its three trails, the easiest first, the same on every device (by the drop that came with the park's trails); null where there are not three
export function cupStages(week, routes) {
  const byName = new Map(), fit = routes.filter((r) => r.kind === 'mtb' && r.name && !r.via && !r.nameless && !(r.late && week < LATE) && r.len <= CUP.LONG && !CUP.DULL.test(r.name)), tiers = CUP.FALL.flatMap(([fall, len]) => [[fall, len, 1], [fall, len, 0]]);   // (the easiest of all, and the plain ones, only where there is nothing else)
  tiers.forEach(([fall, len, easy], tier) => {
    if (byName.size >= CUP.STAGES) return;
    for (const r of fit) { const o = byName.get(r.name); if ((r.fall ?? r.drop ?? 0) >= fall && r.len >= len && !(easy && (r.diff === 0 || CUP.PLAIN.test(r.name))) && !(o && (o.tier < tier || o.r.len >= r.len))) byName.set(r.name, { r, tier }); }
  });
  if (byName.size < CUP.STAGES) return null; const of = [...byName.keys()].sort((a, b) => hashStr(`cup:${week}:${a}`) - hashStr(`cup:${week}:${b}`) || (a < b ? -1 : 1)).slice(0, CUP.STAGES).map((n) => byName.get(n).r), diff = (r) => (r.diff >= 0 ? r.diff : 1);
  return of.sort((a, b) => diff(a) - diff(b) || a.len - b.len || (a.name < b.name ? -1 : 1));
}

// Your cups: { [week]: { t: [s, 0: not yet, ...], n: [names], r: runs, spot } }. Returns { entry, best, prev, total, done } and changes the log in place
// times added up as they are shown, in hundredths: the three on the card always make the total under them
export const sumTimes = (t) => t.reduce((a, b) => a + Math.round(b * 100), 0) / 100;
const secs = (v) => (Number.isFinite(v) && v > 0 && v < 3600 ? v : 0), total = (t) => (t.every((v) => v > 0) ? sumTimes(t) : 0);
export function logCup(log, { week, i, time, spot = '', names = [] }) {
  if (!isWeek(week) || !(i >= 0 && i < CUP.STAGES) || !secs(time)) return null; const e = log[week] ||= { t: Array(CUP.STAGES).fill(0), n: [], r: 0, spot }, was = total(e.t), prev = e.t[i], best = !prev || time < prev;
  if (best) e.t[i] = time; e.r = Math.min(9999, e.r + 1); if (spot) e.spot = spot; if (names.length === CUP.STAGES) e.n = names.map((n) => String(n).slice(0, 80)); const sum = total(e.t);
  return { entry: e, best, prev, total: sum, first: sum > 0 && !was, done: e.t.filter(Boolean).length };
}
export function cleanCups(log) {
  const out = {}; if (!log || typeof log !== 'object') return out;
  for (const w of Object.keys(log).filter(isWeek).sort().slice(-CUP.KEEP)) {
    const e = log[w]; if (!e || !Array.isArray(e.t)) continue; const t = Array.from({ length: CUP.STAGES }, (_, i) => secs(e.t[i])); if (!t.some(Boolean)) continue;
    out[w] = { t, n: Array.isArray(e.n) && e.n.length === CUP.STAGES ? e.n.map((n) => String(n).slice(0, 80)) : [], r: Math.max(t.filter(Boolean).length, Math.min(9999, e.r | 0)), spot: typeof e.spot === 'string' ? e.spot.slice(0, 40) : '' };
  }
  return out;
}
// another device's joins this one: the faster time on every stage
export function mergeCups(a, b) {
  const out = cleanCups(a); for (const [w, e] of Object.entries(cleanCups(b))) { const o = out[w]; if (!o) { out[w] = e; continue; } o.t = o.t.map((v, i) => (v && e.t[i] ? Math.min(v, e.t[i]) : v || e.t[i])); o.r = Math.max(o.r, e.r); if (!o.n.length) o.n = e.n; if (!o.spot) o.spot = e.spot; }
  return cleanCups(out);
}
export const cupsRidden = (log) => Object.values(log).filter((e) => total(e.t) > 0).length;
// the next stage to ride: the first without a time of yours after stage i, or null when you have all three
export function nextStage(t, i = -1) { for (let k = 1; k <= CUP.STAGES; k++) { const j = (i + k + CUP.STAGES) % CUP.STAGES; if (!(t && t[j] > 0)) return j; } return null; }

// The table: who has all three first, by their sum; then two stages, then one. boards: the rows of each stage's board [{ rider, secs }]; me: your
// name; mine: your times, which may not have reached the boards. -> [{ rider, t, n, total, place, you }]
export function cupTable(boards, me = '', mine = null) {
  const by = new Map(), put = (who, i, s) => { let r = by.get(who); if (!r) by.set(who, r = { rider: who, t: Array(CUP.STAGES).fill(0) }); if (s > 0 && (!r.t[i] || s < r.t[i])) r.t[i] = s; };
  boards.forEach((rows, i) => { for (const r of rows || []) put(r.rider, i, r.secs); }); if (mine) mine.forEach((s, i) => { if (s > 0) put(me, i, s); });
  return [...by.values()].map((r) => ({ ...r, n: r.t.filter(Boolean).length, total: sumTimes(r.t), you: r.rider === me })).sort((a, b) => b.n - a.n || a.total - b.total || (a.rider < b.rider ? -1 : 1)).map((r, i) => ({ ...r, place: i + 1 }));
}
// the first few, and you wherever you stand
export const cupShown = (rows, n = CUP.SHOW) => rows.filter((r, i) => i < n || r.you);

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const leftText = (ms) => { const h = Math.floor(ms / 36e5); return h >= 48 ? `${Math.floor(h / 24)} days left` : h >= 1 ? `${h} h left` : 'under an hour left'; };
// your three stages, one a row. at: the one just ridden, or -1
export function stagesHtml(e, fmt, at = -1) {
  const t = e ? e.t : Array(CUP.STAGES).fill(0), sum = total(t);
  return `<ol class="cupst">${t.map((v, i) => `<li class="${i === at ? 'now' : ''}${v ? ' in' : ''}"><small>${i + 1}</small><span>${esc(e && e.n[i] ? e.n[i] : `Stage ${i + 1}`)}</span><b>${v ? fmt(v) : '–'}</b></li>`).join('')}<li class="sum"><small></small><span>${sum ? 'Your total' : `${t.filter(Boolean).length} of ${CUP.STAGES} ridden`}</span><b>${sum ? fmt(sum) : ''}</b></li></ol>`;
}
export function tableHtml(rows, fmt) {
  return rows.length ? `<ol class="lb cuplb">${cupShown(rows).map((r) => `<li${r.you ? ' class="me"' : ''}><span class="n">${r.place}</span><span class="who">${esc(r.rider)}</span><span class="t">${r.n === CUP.STAGES ? fmt(r.total) : `${r.n} of ${CUP.STAGES}`}</span></li>`).join('')}</ol>` : '<p class="muted">Nobody has a time yet. Be the first.</p>';
}
// what you send a friend
export function cupText({ week, place, e, fmt, url, pos = 0, of = 0 }) { const sum = total(e.t); return [`Dirtline weekly cup #${cupNumber(week)} · ${place}`, sum ? `Three stages in ${fmt(sum)}${pos ? ` · #${pos} of ${of}` : ''}` : `${e.t.filter(Boolean).length} of ${CUP.STAGES} stages ridden`, `Beat me: ${url}`].join('\n'); }
