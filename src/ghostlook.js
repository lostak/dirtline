// The ghost you race looks like whoever set the time: their bike and paint, their kit and themselves, pale as a ghost is, with their name over
// it. How a rider looks goes along with the line in one short code: `orange.blue.white.alloy.trail.204115`. On the leaderboard it stands in
// front of the line, where games from before this simply don't look. Pure (tested).
import { GEAR, gearItem } from './progress.js';
import { cleanBike } from './bikes.js';
import { cleanYou } from './person.js';

export const GHOST = { TINT: '#9fd0ff', PALE: 0.18, OWN: 'Your best', NEAR: 4 };   // what it is paled towards, and how far; m: no name over it nearer than this
const KINDS = ['frame', 'jersey', 'helmet', 'rims'];
// { frame, jersey, helmet, rims, bike, you } (ids) -> the code, and back: null for anything that isn't one. What this game doesn't know (gear from a
// newer one) becomes what everybody starts with
export const lookCode = (o) => (o ? [...KINDS.map((k) => gearItem(k, o[k]).id), cleanBike(o.bike), cleanYou(o.you)].join('.') : '');
export function readLook(code) {
  const p = typeof code === 'string' && code.length < 90 ? code.split('.') : []; if (p.length !== 6 || !p.every((s) => /^[\w-]{1,16}$/.test(s))) return null;
  return { ...Object.fromEntries(KINDS.map((k, i) => [k, GEAR[k].some((g) => g.id === p[i]) ? p[i] : GEAR[k][0].id])), bike: cleanBike(p[4]), you: cleanYou(p[5]) };
}
// '#rrggbb' k of the way to b
export const paled = (a, b = GHOST.TINT, k = GHOST.PALE) => '#' + [1, 3, 5].map((i) => { const [x, y] = [a, b].map((c) => parseInt(c.slice(i, i + 2), 16)); return Math.round(x + (y - x) * k).toString(16).padStart(2, '0'); }).join('');
// what src/model.js builds it from. look: ids or null (a time from before this: the pale blue one of old)
export function ghostKit(look, lookOf) {
  if (!look) return { ghost: true, frameColor: GHOST.TINT, jersey: GHOST.TINT };
  const o = lookOf(look); return { ...o, frameColor: paled(o.frameColor), jersey: paled(o.jersey), helmet: paled(o.helmet), rims: paled(o.rims), frameMetal: false, helmetMetal: false, ghost: true };
}
// whose it is, for the tag over it: a rival by name (nobody says who they are in an old link), or you
export const ghostName = (run) => (run.rival ? run.rival.name || 'Rival' : run.ghostData ? GHOST.OWN : '');
