// What you just did in the air, in words, in points, and in five small numbers for the others riding with you
// (src/crew.js). Pure: no DOM. Only numbers go over the wire, never text, so there is nothing to moderate.
import { LINE } from './manual.js';
import { WALL } from './wallride.js';
import { NOSE } from './nose.js';
export const TRICKS = {
  AIR: 1,                                                          // s: a jump this long is worth telling without a trick in it
  POINTS: { flip: 400, spin: 250, whip: 150, scrub: 120, tail: 350, bars: 200, sup: 250, noh: 180, gap: 150, drop: 150, hip: 150, wall: 150, nose: 150, lake: 200, air: 100 },   // air: a second
  MANUAL: 1.5, LINE: 0.25,                                         // s: a manual worth telling (its points: air's, a second); each thing before it in one line (src/manual.js) makes it worth this much more
  COMBO: 0.25,                                                     // each further kind of trick in one jump makes all of it worth this much more
  QUALITY: ['sketchy', 'clean', 'perfect'], WORTH: [0.5, 1, 1.5],
  GAP: 1500,                                                       // ms between two tellings
  MAX: 1e7,
};
const isWall = (ev) => ev.type === 'wall' || !!ev.wall;   // (src/wallride.js)
const isNose = (ev) => ev.type === 'nose' || !!ev.nose, degs = (ev) => Math.round((ev.turned || 0) * 180 / Math.PI / 5) * 5;   // (src/nose.js; in steps of 5)
const times = (n) => (n > 1 ? `${n}x ` : '');
export function describeLanding(ev) {
  const parts = []; if (ev.type === 'manual' || ev.manual) return ['Manual']; if (isWall(ev)) return ['Wall ride']; if (isNose(ev)) return ['Nose pivot'];
  if (ev.flips) parts.push(`${ev.flips > 1 ? ev.flips + 'x ' : ''}${ev.flipDir > 0 ? 'Frontflip' : 'Backflip'}`);
  if (ev.spins) parts.push(`${ev.spins * 360}`);
  if (ev.tails) parts.push(`${times(ev.tails)}Tailwhip`);
  if (ev.bars) parts.push(`${times(ev.bars)}Barspin`);
  if (ev.sup) parts.push('Superman');
  if (ev.noh) parts.push('No-hander');
  if (ev.whip) parts.push('Whip');
  if (ev.scrub) parts.push('Scrub');
  if (ev.gap) parts.push('Gap');   // (cleared: src/trails.js. Your own game counts it; over the wire goes the jump without it, its points in your total)
  if (ev.drop) parts.push('Drop');   // (flown, not rolled: src/drops.js; told as a gap is)
  if (ev.hip) parts.push('Hip');   // (turned with it in the air: src/hips.js; told as a gap is)
  if (ev.lake) parts.push('Jetty jump');   // (off a jetty into the water: src/jetty.js; told as a gap is)
  return parts;
}
const secs = (ev) => ev.time ?? ev.airtime ?? 0;
export const trickWords = (ev) => (isNose(ev) ? `Nose pivot ${degs(ev)}°` : isWall(ev) ? `Wall ride ${secs(ev).toFixed(1)} s` : ev.type === 'manual' || ev.manual ? `Manual ${secs(ev).toFixed(1)} s` : describeLanding(ev).join(' + ')) || `${ev.airtime.toFixed(1)} s air`;
export const worthTelling = (ev) => (ev.type === 'manual' || ev.manual ? secs(ev) >= TRICKS.MANUAL : describeLanding(ev).length > 0 || (ev.airtime >= TRICKS.AIR && ev.quality !== 'sketchy'));
// what a line is worth to the things in it: link of them came before this one
export const lineWorth = (link) => 1 + TRICKS.LINE * Math.max(0, Math.min(LINE.MOST, link || 0));
export function trickPoints(ev) {
  const P = TRICKS.POINTS, n = describeLanding(ev).length; if (ev.type === 'manual' || ev.manual) return Math.round(secs(ev) * P.air * lineWorth(ev.link) / 10) * 10;
  if (isNose(ev)) return Math.round(P.nose * degs(ev) / 90 * lineWorth(ev.link) / 10) * 10;
  if (isWall(ev)) return Math.round((P.wall + secs(ev) * P.air) * lineWorth(ev.link) / 10) * 10;
  const raw = (ev.flips || 0) * P.flip + (ev.spins || 0) * P.spin + (ev.whip ? P.whip : 0) + (ev.scrub ? P.scrub : 0) + (ev.tails || 0) * P.tail + (ev.bars || 0) * P.bars + (ev.sup ? P.sup : 0) + (ev.noh ? P.noh : 0) + (ev.gap ? P.gap : 0) + (ev.hip ? P.hip : 0) + (ev.drop ? P.drop : 0) + (ev.lake ? P.lake : 0) + (ev.airtime || 0) * P.air;
  return Math.round(raw * (1 + TRICKS.COMBO * Math.max(0, n - 1)) * (TRICKS.WORTH[TRICKS.QUALITY.indexOf(ev.quality)] ?? 1) * lineWorth(ev.link) / 10) * 10;
}
// [full spins, flips (front +, back -), whip 1 | scrub 2 | manual 4 | barspins 8, 16 | tailwhips 32, 64 | superman 128 | no-hander 256 | a wall ride 512 | a nose pivot 1024 (then the fourth is how far round, in 5 degrees), tenths of a second in the air (or on one wheel), how it was landed]
export const packTrick = (ev) => isNose(ev) ? [0, 0, 1024, Math.min(200, degs(ev) / 5), 1] : isWall(ev) ? [0, 0, 512, Math.min(200, Math.round(secs(ev) * 10)), 1] : ev.type === 'manual' || ev.manual ? [0, 0, 4, Math.min(200, Math.round(secs(ev) * 10)), 1] : [ev.spins || 0, (ev.flips || 0) * (ev.flipDir > 0 ? 1 : -1) || 0, (ev.whip ? 1 : 0) | (ev.scrub ? 2 : 0) | (ev.bars || 0) << 3 | (ev.tails || 0) << 5 | (ev.sup ? 128 : 0) | (ev.noh ? 256 : 0), Math.round((ev.airtime || 0) * 10), Math.max(0, TRICKS.QUALITY.indexOf(ev.quality))];
// what came in, or null when it is not something a rider can do
const LIMITS = [[0, 9], [-9, 9], [0, 1024], [0, 200], [0, 2]];
export function unpackTrick(k, link = 0) {
  if (!Array.isArray(k) || k.length !== 5 || !k.every((v, i) => Number.isInteger(v) && v >= LIMITS[i][0] && v <= LIMITS[i][1])) return null;
  const line = Number.isInteger(link) && link > 0 ? { link: Math.min(LINE.MOST, link) } : {}; if (k[2] === 4) { const m = { manual: true, airtime: k[3] / 10, quality: 'clean', ...line }; return !k[0] && !k[1] && worthTelling(m) ? m : null; }
  if (k[2] === 1024) return !k[0] && !k[1] && k[3] * 5 >= Math.floor(NOSE.TOLD * 180 / Math.PI / 5) * 5 && k[3] * 5 <= NOSE.TURN * NOSE.MOST * 60 ? { nose: true, turned: k[3] * Math.PI / 36, airtime: 0, quality: 'clean', ...line } : null;
  if (k[2] === 512) return !k[0] && !k[1] && k[3] >= WALL.TOLD[0] * 10 ? { wall: true, airtime: k[3] / 10, quality: 'clean', ...line } : null;
  if (k[2] & 4 || k[2] > 511) return null;   // (on one wheel and in the air at once)
  const ev = { ...line, spins: k[0], flips: Math.abs(k[1]), flipDir: Math.sign(k[1]), whip: !!(k[2] & 1), scrub: !!(k[2] & 2), bars: k[2] >> 3 & 3, tails: k[2] >> 5 & 3, sup: !!(k[2] & 128), noh: !!(k[2] & 256), airtime: k[3] / 10, quality: TRICKS.QUALITY[k[4]] };
  return worthTelling(ev) ? ev : null;
}
// The trick book (the Rider panel): what there is to do in the air and on one wheel, how, and where it is counted (src/progress.js)
export const BOOK = [
  { name: 'Whip', stat: 'whips', points: TRICKS.POINTS.whip, key: 'Hold <kbd>J</kbd> in the air, let go before you land. <kbd>A</kbd> or <kbd>D</kbd> picks the side.', touch: 'Hold <b>TRICK</b> in the air, let go before you land. The pad picks the side.' },
  { name: 'Barspin', stat: 'barspins', points: TRICKS.POINTS.bars, key: 'Tap <kbd>J</kbd> in the air.', touch: 'Tap <b>TRICK</b> in the air.' },
  { name: 'Tailwhip', stat: 'tailwhips', points: TRICKS.POINTS.tail, key: 'Hold <kbd>A</kbd> or <kbd>D</kbd> and tap <kbd>J</kbd>.', touch: 'Pad to one side and tap <b>TRICK</b>.' },
  { name: 'No-hander', stat: 'nohanders', points: TRICKS.POINTS.noh, key: 'Pull <kbd>S</kbd> and hold <kbd>J</kbd>. Hands back before you land.', touch: 'Pad down and hold <b>TRICK</b>. Hands back before you land.' },
  { name: 'Superman', stat: 'supermans', points: TRICKS.POINTS.sup, key: 'Push <kbd>W</kbd> and hold <kbd>J</kbd>. Feet back before you land.', touch: 'Pad up and hold <b>TRICK</b>. Feet back before you land.' },
  { name: 'Backflip and frontflip', stat: 'flips', points: TRICKS.POINTS.flip, key: 'Hold <kbd>S</kbd> or <kbd>W</kbd> in the air until you are round.', touch: 'Hold the pad down or up in the air until you are round.' },
  { name: '360', stat: 'spins', points: TRICKS.POINTS.spin, key: 'Hold <kbd>A</kbd> or <kbd>D</kbd> in the air until you are round.', touch: 'Hold the pad to one side in the air until you are round.' },
  { name: 'Gap jump', stat: 'gaps', points: TRICKS.POINTS.gap, key: 'Come in fast, fly over the pit and land past the second lip. Too slow? Just roll through it.', touch: 'Come in fast, fly over the pit and land past the second lip. Too slow? Just roll through it.' },
  { name: 'Drop', stat: 'drops', points: TRICKS.POINTS.drop, key: 'Two orange stakes at the edge of a ledge: ride off with some speed and land on the slope below. Or roll down it slowly.', touch: 'Two orange stakes at the edge of a ledge: ride off with some speed and land on the slope below. Or roll down it slowly.' },
  { name: 'Hip', stat: 'hips', points: TRICKS.POINTS.hip, key: 'A jump in a bend of the trail. Off the lip, tap <kbd>A</kbd> or <kbd>D</kbd> to turn the bike the way the landing goes.', touch: 'A jump in a bend of the trail. Off the lip, push the pad the way the landing goes.' },
  { name: 'Wall ride', stat: 'walls', points: TRICKS.POINTS.wall, key: 'A wall of planks round the outside of a bend. Come in fast and it carries you up and round. A touch of <kbd>A</kbd> or <kbd>D</kbd> toward it as you reach it takes you higher.', touch: 'A wall of planks round the outside of a bend. Come in fast and it carries you up and round. Push the pad toward it for a moment as you reach it to go higher.' },
  { name: 'Jetty jump', stat: 'lakes', points: TRICKS.POINTS.lake, key: 'Find a jetty by a lake or the sea, ride out along it and go off the end.', touch: 'Find a jetty by a lake or the sea, ride out along it and go off the end.' },
  { name: 'Nose pivot', stat: 'noses', points: TRICKS.POINTS.nose, key: 'Slow, in a hairpin: hold <kbd>S</kbd> with <kbd>A</kbd> or <kbd>D</kbd>, then hold <kbd>Space</kbd>. The back wheel comes up and the bike swings round until you let go.', touch: 'Slow, in a hairpin: pad down and to one side, then hold <b>HOP</b>. The back wheel comes up and the bike swings round until you let go.' },
  { name: 'Manual', stat: 'bigManual', secs: true, points: TRICKS.POINTS.air, key: 'On the ground: hold <kbd>J</kbd> and pull <kbd>S</kbd>, then balance.', touch: 'On the ground: hold <b>PUMP</b> and pull the pad down, then balance.' },
];
// The session: id -> { name, total, best: { words, points } }. add() returns the row, and whether it just took the lead from someone
export class TrickSession {
  constructor() { this.rows = new Map(); }
  add(id, name, ev, total) {
    const points = trickPoints(ev), was = this.leader(), r = this.rows.get(id) || { id, name, total: 0, best: { words: '', points: 0 } };
    this.rows.set(id, r); r.name = name;
    // the rider's own count, when they send one: a landing that got lost on the way, or from before you came, still counts
    r.total = Number.isFinite(total) && total >= points && total <= TRICKS.MAX ? Math.round(total) : r.total + points;
    if (points > r.best.points) r.best = { words: trickWords(ev), points };
    const now = this.leader(); return { row: r, points, lead: !!(was && now === r && was.id !== id), from: was };
  }
  leader() { let top = null; for (const r of this.rows.values()) if (!top || r.total > top.total) top = r; return top; }
  standings() { return [...this.rows.values()].sort((a, b) => b.total - a.total); }
  drop(id) { this.rows.delete(id); }
  clear() { this.rows.clear(); }
}
