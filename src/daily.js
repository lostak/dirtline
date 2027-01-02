// The daily trail: one bike-park trail a day for everyone, with its own leaderboard. Picked from the
// featured parks (their trail data ships with the site, so every rider gets the same trail).
import { hashStr } from './geo.js';

export const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);   // UTC day: a new trail at 00:00 UTC
export function dailySpot(day, spots) {
  const parks = spots.filter((s) => s.kind === 'park' && (!s.added || s.added <= day)).sort((a, b) => (a.id < b.id ? -1 : 1));
  return parks.length ? parks[hashStr('spot:' + day) % parks.length] : null;
}
export const DAILY_FALL = [[60, 600], [30, 400], [12, 250]];   // m: how far it drops, how long it is
export const LATE = '2027-01-06';   // from this day on the lines that were missing until Jan 2 2027 (src/trails.js isLine) have their turn too: the days before keep their trail
// a proper descent with a name, chosen the same way on every device
export function dailyRoute(day, routes) {
  // (by the drop that came with the park's trails: what is measured here depends on which ground is in, and all must get the same one)
  // (a few parks have no such descent on the map: then the most of one they have)
  const down = (fall, len) => routes.filter((r) => r.kind === 'mtb' && r.name && !r.via && !r.nameless && !(r.late && day < LATE) && (r.fall ?? r.drop ?? 0) >= fall && r.len >= len), ok = DAILY_FALL.reduce((got, [fall, len]) => (got.length ? got : down(fall, len)), [])
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.len - b.len));
  const names = [...new Set(ok.map((r) => r.name))];
  if (!names.length) return null;
  const name = names[hashStr('trail:' + day) % names.length];
  return ok.filter((r) => r.name === name).sort((a, b) => b.len - a.len)[0];
}
export const dailyBoard = (day) => `day:${day}`;
export function msToNextDay(now = Date.now()) { const d = new Date(now); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - now; }

// Daily trail streak from the set of UTC day keys you finished the daily on (Dec 18 2026).
// current = consecutive days up to today, or up to yesterday while today's is still open;
// best = longest run ever.
export function dailyStreak(days, today = dayKey()) {
  // real calendar days only: '2026-13-45' used to throw (Invalid time value) and '2026-02-30' counted as a day
  const real = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(Date.parse(d + 'T00:00:00Z') || 0).toISOString().slice(0, 10) === d;
  const set = new Set([...(days || [])].filter(real));
  const prev = (d) => new Date(Date.parse(d + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
  let best = 0;
  for (const d of set) {
    if (set.has(prev(d))) continue; // count each run once, from its first day
    let n = 0, x = d;
    while (set.has(x)) { n++; x = new Date(Date.parse(x + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10); }
    best = Math.max(best, n);
  }
  let current = 0, x = set.has(today) ? today : prev(today);
  while (set.has(x)) { current++; x = prev(x); }
  return { current, best, doneToday: set.has(today) };
}

// ---------------- Daily challenge: number, conditions, your log, calendar, share (Dec 18 2026) ----------------
// Everything here is pure (no DOM, no storage) so it is tested to the digit in tests/daily.test.js.
export const DAILY_EPOCH = '2026-12-11';   // the first daily trail (#29)
const DAY = 864e5;
const realDay = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(Date.parse(d + 'T00:00:00Z') || 0).toISOString().slice(0, 10) === d;
export const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
// Daily #1 is the first day; days before it have no number
export const dailyNumber = (day) => (realDay(day) && day >= DAILY_EPOCH ? daysBetween(DAILY_EPOCH, day) + 1 : 0);
// a day you can ride as a daily: a real calendar day from the first daily up to today (never tomorrow's)
export const dailyOpen = (day, today = dayKey()) => realDay(day) && day >= DAILY_EPOCH && day <= today;

// The day's light, the same for everyone: the sky, sun and fog presets the scene already has.
export const CONDITIONS = [
  { id: 'day', light: 'day', name: 'Midday sun', icon: '☀️' },
  { id: 'golden', light: 'golden', name: 'Golden hour', icon: '🌅' },
  { id: 'overcast', light: 'overcast', name: 'Overcast', icon: '☁️' },
  { id: 'dusk', light: 'dusk', name: 'Dusk', icon: '🌆' },
];
export const dailyCondition = (day) => CONDITIONS[hashStr('cond:' + day) % CONDITIONS.length];

// Your daily log: { [day]: { t, n, m, g, spot, trail, lt, lm } }
//   t best time on the day itself, n finishes that day, m best medal (0-3), g the trail's gold time (for pace),
//   lt / lm best time and medal ridden later as practice (never counts for the streak or the board)
// Returns { entry, best, prev, late, tries } and changes the log in place.
export function logDaily(log, { day, today, time, medal = 0, gold = 0, spot = '', trail = '' }) {
  if (!realDay(day) || !(time > 0)) return null;
  const late = day !== today, e = log[day] || (log[day] = {});
  if (spot) e.spot = spot; if (trail) e.trail = trail; if (gold > 0) e.g = gold;
  if (late) {
    const prev = e.lt || 0, best = !prev || time < prev;
    if (best) e.lt = time;
    e.lm = Math.max(e.lm || 0, medal | 0);
    return { entry: e, best, prev, late, tries: e.n || 0 };
  }
  const prev = e.t || 0, best = !prev || time < prev;
  if (best) e.t = time;
  e.n = (e.n || 0) + 1;
  e.m = Math.max(e.m || 0, medal | 0);
  return { entry: e, best, prev, late, tries: e.n };
}
// keep only real days with sane numbers, newest `keep` days
export function cleanDailyLog(log, keep = 400) {
  const out = {};
  if (!log || typeof log !== 'object') return out;
  const days = Object.keys(log).filter(realDay).sort().slice(-keep);
  const num = (v) => (Number.isFinite(v) && v > 0 && v < 36000 ? v : 0);
  for (const d of days) {
    const e = log[d]; if (!e || typeof e !== 'object') continue;
    const o = {};
    if (num(e.t)) { o.t = num(e.t); o.n = Math.max(1, Math.min(9999, e.n | 0)); }
    if (e.m >= 1 && e.m <= 3) o.m = e.m | 0;
    if (num(e.g)) o.g = num(e.g);
    if (num(e.lt)) o.lt = num(e.lt);
    if (e.lm >= 1 && e.lm <= 3) o.lm = e.lm | 0;
    if (typeof e.spot === 'string' && e.spot) o.spot = e.spot.slice(0, 40);
    if (typeof e.trail === 'string' && e.trail) o.trail = e.trail.slice(0, 80);
    if (o.t || o.lt) out[d] = o;
  }
  return out;
}
// another device's log joins this one: the faster time, the better medal, the larger try count
export function mergeDailyLog(a, b) {
  const out = cleanDailyLog(a);
  for (const [d, e] of Object.entries(cleanDailyLog(b))) {
    const o = out[d] || (out[d] = {});
    for (const k of ['t', 'lt']) if (e[k] && (!o[k] || e[k] < o[k])) o[k] = e[k];
    for (const k of ['n', 'm', 'lm', 'g']) if (e[k] && e[k] > (o[k] || 0)) o[k] = e[k];
    for (const k of ['spot', 'trail']) if (e[k] && !o[k]) o[k] = e[k];
  }
  return out;
}
// pace: how close to the trail's gold time, in percent (100 = exactly gold, more = faster than gold),
// capped at 200 (twice gold pace is no real run: a teleport or a broken trail line)
export const pace = (time, gold) => (time > 0 && gold > 0 ? Math.min(200, Math.round((1000 * gold) / time) / 10) : 0);

// the last n days up to today, oldest first, with what you did on each
export function recentDailies(log, today, n = 7) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const day = addDays(today, -i), e = (log || {})[day] || {};
    out.push({ day, num: dailyNumber(day), done: !!e.t, time: e.t || 0, medal: e.m || 0, pace: pace(e.t, e.g), late: !e.t && !!e.lt, open: day >= DAILY_EPOCH });
  }
  return out;
}
// Your pace on today's daily against your previous dailies (days you finished on the day, before today)
export function paceVsPrevious(log, today, n = 7) {
  const prev = recentDailies(log, addDays(today, -1), n).filter((x) => x.done && x.pace > 0);
  const e = (log || {})[today] || {}, now = pace(e.t, e.g);
  const avg = prev.length ? Math.round((10 * prev.reduce((s, x) => s + x.pace, 0)) / prev.length) / 10 : 0;
  const better = prev.filter((x) => now > x.pace).length;
  return { now, avg, days: prev.length, better, diff: avg && now ? Math.round((now - avg) * 10) / 10 : 0 };
}

// A month of the calendar, weeks Monday first: cells { day, d, inMonth, today, future, before, num }
export function monthGrid(month, today) {
  const [y, m] = month.split('-').map(Number), first = `${month}-01`;
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;   // Monday = 0
  const len = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const weeks = [], start = addDays(first, -lead), cells = Math.ceil((lead + len) / 7) * 7;
  for (let i = 0; i < cells; i++) {
    const day = addDays(start, i);
    if (i % 7 === 0) weeks.push([]);
    weeks[weeks.length - 1].push({ day, d: Number(day.slice(8)), inMonth: day.slice(0, 7) === month, today: day === today, future: day > today, before: day < DAILY_EPOCH, num: dailyNumber(day) });
  }
  return weeks;
}
export const monthOf = (day) => day.slice(0, 7);
export function shiftMonth(month, n) { const [y, m] = month.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); }
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const fmtDay = (day) => { const t = new Date(day + 'T00:00:00Z'); return `${WDAY[t.getUTCDay()]} ${MON[t.getUTCMonth()]} ${t.getUTCDate()}`; };
export const fmtMonth = (month) => `${MONTH[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;

// One emoji square per day for the share text: gold, silver, bronze, finished without a medal, missed
export const SQUARE = ['🟩', '🟫', '⬜', '🟨'];
export const MISSED = '⬛';
export function dailyShareText({ day, today = day, place, trail, cond, time, medal = 0, tries = 0, streak = 0, log = {}, url = '', fmt = (t) => t.toFixed(2) }) {
  const num = dailyNumber(day), late = day !== today;
  const strip = recentDailies(log, day, 7).filter((x) => x.open).map((x) => (x.done ? SQUARE[x.medal] : MISSED)).join('');
  const medalName = ['', ' 🥉 Bronze', ' 🥈 Silver', ' 🥇 Gold'][medal] || '';
  return [
    `Dirtline Daily #${num} · ${fmtDay(day)}${late ? ' (practice)' : ''}`,
    `${place}${trail ? ` · ${trail}` : ''}${cond ? ` · ${cond.icon} ${cond.name}` : ''}`,
    `⏱ ${fmt(time)}${medalName}${tries > 1 ? ` · ${tries} tries` : ''}`,
    !late && streak > 1 ? `🔥 ${streak}-day streak` : '',
    late ? '' : strip,
    url,
  ].filter(Boolean).join('\n');
}
