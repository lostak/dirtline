// Three goals on every bike trail beside its medals: ride it clean, something its own ground asks for (fly its jumps; or, where
// it has hardly any, touch a speed), and style: points for tricks. Each counts once it is done, in whichever run. Worked out from the
// trail alone, so they are the same for everybody and from one day to the next. Pure: no DOM. What a trail
// asks is found in src/trailgoals.js; this is what the progress and the rider's page need too

export const GOALS = {
  CLEAN: 1, RIDE: 2, STYLE: 4, ALL: 7,                             // bits: what is done on a trail (src/progress.js keeps them)
  NEAR: 1.6, WAY: 0.85,                                            // m from the trail's line, and how well in its way a jump has to stand to be one of its
  JUMPS: 3,                                                        // this many make the second goal the jumps
  EVERY: 5, SHARE: 0.75,                                           // up to so many: all of them; of more, this share
  LIP: [12, 1.6], PAST: 1.2, AIR: 0.3,                             // a jump is flown when you leave the ground so far before its lip, or so little past it, and come down so far beyond; s in the air
  FAST: 0.85, TOP: [18, 65], PACE: { vmax: 20, power: 260 },       // the speed to touch: this share of what the trail's own pace reaches; km/h, least and most; how that one rides
  STYLE_BASE: 300, STYLE_JUMP: 110, STYLE_MOST: 2500,              // points: with no jump, for each that stands there, and never more
  XP: 25,
};
const G = GOALS;
// One run against them
export class Tally {
  // had: the bits done before. run only what the run itself tells it: no clock, no ground
  constructor(goals, had = 0) { this.g = goals; this.had = had; this.flown = new Set(); this.points = 0; this.fast = 0; this.falls = 0; this.from = null; }
  launch(s) { this.from = s; }
  // a landing s m along; true when it flew one of the trail's jumps that was still to do
  land(s, airtime) {
    const a = this.from; this.from = null; if (a === null || !(airtime >= G.AIR)) return false; let hit = false;
    this.g.jumps.forEach((j, i) => { if (!this.flown.has(i) && a > j.s - G.LIP[0] && a < j.s + G.LIP[1] && s > j.s + G.PAST) { this.flown.add(i); hit = true; } });
    return hit;
  }
  score(points) { if (points > 0) this.points += points; }
  ride(speed) { if (speed * 3.6 > this.fast) this.fast = speed * 3.6; }
  crash() { this.falls++; this.from = null; }
  // the bits this run has done so far; clean only counts at the end
  done(over = false) {
    const g = this.g; return (over && !this.falls ? G.CLEAN : 0) | ((g.need ? this.flown.size >= g.need : this.fast >= g.top) ? G.RIDE : 0) | (this.points >= g.style ? G.STYLE : 0);
  }
}
const pts = (n) => (n >= 1000 ? `${Math.floor(n / 1000)} ${String(n % 1000).padStart(3, '0')}` : String(n));
// What they are in words. speed: how the game writes km/h (or mph); c: a run that is on, or null
export function goalWords(g, c = null, speed = (v) => `${Math.round(v)} km/h`) {
  const all = g.need === g.jumps.length;
  return [
    { bit: G.CLEAN, name: 'Clean', text: 'Top to bottom without a crash', at: c ? (c.falls ? 'crashed' : 'so far') : '', lost: !!(c && c.falls) },
    g.need ? { bit: G.RIDE, name: 'Jumps', text: all ? `Fly all ${g.need} jumps` : `Fly ${g.need} of the ${g.jumps.length} jumps`, at: c ? `${Math.min(c.flown.size, g.need)}/${g.need}` : '' }
      : { bit: G.RIDE, name: 'Speed', text: `Touch ${speed(g.top)}`, at: c ? speed(Math.min(c.fast, g.top)) : '' },
    { bit: G.STYLE, name: 'Style', text: `${pts(g.style)} points of tricks`, at: c ? `${pts(c.points)}/${pts(g.style)}` : '' },
  ];
}
export const countOf = (bits) => (bits & 1) + (bits >> 1 & 1) + (bits >> 2 & 1);
// what was saved, and nothing else
export function cleanGoals(o) { const out = {}; if (o && typeof o === 'object' && !Array.isArray(o)) for (const [k, v] of Object.entries(o)) if (Number.isInteger(v) && v > 0 && v <= G.ALL) out[k] = v; return out; }
// three small marks, full where it is done: what a trail's row, its card and the run's box show
export const marksHtml = (bits, cls = '') => `<span class="gls${cls ? ` ${cls}` : ''}" title="${countOf(bits)} of 3 goals">${[1, 2, 4].map((b) => `<i${bits & b ? ' class="on"' : ''}></i>`).join('')}</span>`;
