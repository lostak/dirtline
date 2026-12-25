// The Daily panel (today's daily, your streak and pace, the last two weeks, a calendar of every daily) and the
// daily part of the result card. HTML builders only, no DOM: main.js puts them on screen and wires the buttons.
import { dailySpot, dailyCondition, dailyNumber, dailyOpen, recentDailies, paceVsPrevious, monthGrid, monthOf, shiftMonth, fmtDay, fmtMonth, dailyStreak, DAILY_EPOCH } from './daily.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MEDAL = ['', 'Bronze', 'Silver', 'Gold'];
const days = (n) => `${n} day${n === 1 ? '' : 's'}`;
const pct = (p) => `${p.toFixed(p >= 100 ? 0 : 1)}%`;

// the streak on the front page's daily card; hoursLeft = whole hours until the next daily
export function streakNote(st, hoursLeft) {
  if (!st || !st.current) return '';
  const left = hoursLeft < 1 ? 'under an hour' : hoursLeft < 6 ? `${hoursLeft} h` : '';
  return `🔥 ${days(st.current)}${st.doneToday ? '' : left ? `, ${left} left to keep it` : ', ride today to keep it'}`;
}

// what one day was for you, in words
export function dayResult(e, fmt) {
  if (!e) return '';
  const parts = [];
  if (e.t) parts.push(`${fmt(e.t)}${e.m ? ` · ${MEDAL[e.m]}` : ''}${e.n > 1 ? ` · ${e.n} tries` : ''}`);
  if (e.lt) parts.push(`practice ${fmt(e.lt)}`);
  return parts.join(' · ');
}

// height of a pace bar, 0..1: 60% of gold pace at the bottom, 110% (faster than gold) at the top
export const barOf = (p) => (p > 0 ? Math.max(0.08, Math.min(1, (p - 60) / 50)) : 0);

// s: { today, month, sel, log, dailyDays, spots, hoursLeft, fmt }
export function dailyPanelHtml(s) {
  const { today, log = {}, spots, fmt } = s;
  const month = s.month || monthOf(today), sel = s.sel && dailyOpen(s.sel, today) ? s.sel : today;
  const spot = dailySpot(today, spots), cond = dailyCondition(today), mine = log[today];
  const st = dailyStreak(s.dailyDays || [], today), pv = paceVsPrevious(log, today, 7);
  const h = s.hoursLeft;
  // today
  let html = `<div class="dtoday"><small>Daily #${dailyNumber(today)} · ${fmtDay(today)} · new in ${h ? h + ' h' : 'under an hour'}</small>
    <b>${esc(spot ? spot.name : 'No daily today')}</b>
    <div class="dchips"><span class="chip">${cond.icon} ${esc(cond.name)}</span>${mine && mine.trail ? `<span class="chip">${esc(mine.trail)}</span>` : ''}</div>
    <span class="dres">${mine && mine.t ? `Your best today <b>${fmt(mine.t)}</b>${mine.m ? ` · ${MEDAL[mine.m]}` : ''} · ${mine.n} ${mine.n === 1 ? 'try' : 'tries'}` : 'Not ridden yet today. One trail, one leaderboard, the same for every rider.'}</span>
    <div class="drow"><button class="btn go sm" data-ride="${today}">${mine && mine.t ? 'Ride it again' : "Ride today's trail"}</button>${mine && mine.t ? `<button class="btn sm" data-share="${today}">Share result</button>` : ''}</div></div>`;
  // streak and pace
  html += `<div class="record drec"><div><small>Daily streak</small><b>${st.current ? '🔥 ' + days(st.current) : 'None yet'}</b><small>${st.current && !st.doneToday ? 'Ride today to keep it' : st.current ? 'Kept today' : "Finish today's daily to start one"}${st.best ? ` · best ${days(st.best)}` : ''}</small></div>
    <div><small>Pace today</small><b>${pv.now ? pct(pv.now) + ' of gold' : '–'}</b><small>${pv.now && pv.days ? `${pv.diff >= 0 ? '+' : ''}${pv.diff.toFixed(1)} vs your last ${pv.days === 1 ? 'daily' : pv.days + ' dailies'}` : pv.days ? `Your last ${pv.days === 1 ? 'daily' : pv.days + ' dailies'}: ${pct(pv.avg)}` : 'Gold time = 100%'}</small></div></div>`;
  // the last two weeks: one bar per day, as tall as your pace, in your medal's colour
  const last = recentDailies(log, today, 14);
  html += `<div class="sec">Your last 14 days</div><div class="dbars" aria-label="Pace on your last 14 dailies">${last.map((x) => {
    const b = barOf(x.pace), title = `${fmtDay(x.day)}: ${x.done ? `${fmt(x.time)}${x.pace ? `, ${pct(x.pace)} of gold` : ''}${x.medal ? `, ${MEDAL[x.medal]}` : ''}` : x.late ? 'ridden later as practice' : x.open ? 'missed' : 'before the first daily'}`;
    return `<button class="dbar${x.day === today ? ' now' : ''}${x.done ? ' m' + x.medal : ''}${x.open ? '' : ' na'}" data-day="${x.open ? x.day : ''}"${x.open ? '' : ' disabled'} title="${esc(title)}" aria-label="${esc(title)}"><span class="bt"><i style="height:${x.done ? Math.round(b * 100) : 0}%"></i></span><em>${Number(x.day.slice(8))}</em></button>`;
  }).join('')}</div><p class="muted dhint">Bar height: your time against the trail's gold time. Colour: the medal you earned.</p>`;
  // the calendar
  const prev = shiftMonth(month, -1), next = shiftMonth(month, 1);
  const canPrev = prev >= monthOf(DAILY_EPOCH), canNext = next <= monthOf(today);
  html += `<div class="dcal"><div class="dmon"><button class="btn sm" data-mon="${prev}" aria-label="Previous month"${canPrev ? '' : ' disabled'}>‹</button><b>${fmtMonth(month)}</b><button class="btn sm" data-mon="${next}" aria-label="Next month"${canNext ? '' : ' disabled'}>›</button></div>
    <div class="dgrid dwk">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span>${d}</span>`).join('')}</div>
    <div class="dgrid">${monthGrid(month, today).flat().map((c) => {
      const e = log[c.day], open = !c.before && !c.future;
      const cls = ['dcell', c.inMonth ? '' : 'out', open ? '' : 'off', c.today ? 'today' : '', c.day === sel ? 'sel' : '', e && e.t ? 'done m' + (e.m || 0) : '', e && !e.t && e.lt ? 'late' : ''].filter(Boolean).join(' ');
      return `<button class="${cls}" data-day="${c.day}"${open ? '' : ' disabled'} aria-label="${fmtDay(c.day)}${c.num ? `, daily #${c.num}` : ''}${e && e.t ? ', finished' : ''}"><span>${c.d}</span><i></i></button>`;
    }).join('')}</div></div>`;
  // the chosen day
  const sp = dailySpot(sel, spots), sc = dailyCondition(sel), se = log[sel];
  html += `<div class="dsel"><small>Daily #${dailyNumber(sel)} · ${fmtDay(sel)}${sel === today ? ' · today' : ''}</small><b>${esc(sp ? sp.name : '')}</b>
    <span class="muted">${sc.icon} ${esc(sc.name)}${se && se.trail ? ` · ${esc(se.trail)}` : ''}</span>
    <span class="dres">${se ? esc(dayResult(se, fmt)) : sel === today ? 'Not ridden yet' : 'Missed'}</span>
    <div class="drow"><button class="btn sm${sel === today ? ' go' : ''}" data-ride="${sel}">${sel === today ? "Ride today's trail" : 'Ride it as practice'}</button>${se && (se.t || se.lt) ? `<button class="btn sm" data-share="${sel}">Share</button>` : ''}</div>
    ${sel === today ? '' : '<small class="muted">Past dailies ride as practice: your time is kept here but does not count for the streak or the leaderboard.</small>'}</div>`;
  return html;
}

// the daily strip on the result card: try number, today's best, pace against your previous dailies, a week of squares
export function dailyResultHtml({ day, today, log, dailyDays, time, best, tries, fmt }) {
  const late = day !== today, e = (log || {})[day] || {};
  const st = dailyStreak(dailyDays || [], today), pv = paceVsPrevious(log, today, 7);
  const week = recentDailies(log, day, 7);
  const head = late
    ? `Practice on Daily #${dailyNumber(day)} · ${fmtDay(day)} · best ${fmt(e.lt || time)}`
    : `${tries === 1 ? 'First run today' : best ? `Try ${tries} · new best today` : `Try ${tries} · today's best ${fmt(e.t || time)}`}${st.current ? ` · 🔥 ${st.current}-day streak` : ''}`;
  const pace = !late && pv.now ? `${pct(pv.now)} of gold pace${pv.days ? ` · ${pv.diff >= 0 ? '+' : ''}${pv.diff.toFixed(1)} vs your last ${pv.days === 1 ? 'daily' : pv.days + ' dailies'}` : ''}` : '';
  return `<div class="dresult"><span>${esc(head)}</span>${pace ? `<span class="muted">${esc(pace)}</span>` : ''}<span class="dweek" aria-label="Your last 7 dailies">${week.map((x) => `<i class="${x.done ? 'm' + x.medal : x.late ? 'late' : x.open ? 'miss' : 'na'}${x.day === day ? ' now' : ''}" title="${esc(fmtDay(x.day) + (x.done ? ': ' + fmt(x.time) : ''))}"></i>`).join('')}</span></div>`;
}
