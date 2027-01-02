// A fair start: a group run for friends who are not equally fast. Everybody's game says how long it will take them down this trail (their own best
// there, else how they ride elsewhere); who takes longest drops first, the others as much later as they are quicker. Ridden as expected, all meet at the
// finish, so whoever is first over the line has ridden better than usual and wins. Pure (tests/fair.accuracy.test.js); src/crew.js carries it.
export const FAIR = {
  MOST: 90,                // s: the last one never waits longer
  PACE: 1.35, RANGE: [0.7, 4],   // times a trail's reference time a rider takes of whom nothing is known, and what is believed
  LEARN: 0.3,              // how much one run says about how you ride
  KNOWN: [3, 3600],        // s that can be a time
};
const clamp = (v, [a, b]) => Math.max(a, Math.min(b, v)), fine = (v) => typeof v === 'number' && v >= FAIR.KNOWN[0] && v <= FAIR.KNOWN[1];
// how you ride, from what was known and a run just ridden: your time over the trail's reference time
export const learn = (pace, time, ref) => { if (!fine(time) || !(ref > 0)) return pace || null; const r = clamp(time / ref, FAIR.RANGE); return Math.round((pace > 0 ? pace + (r - pace) * FAIR.LEARN : r) * 1000) / 1000; };
// s this rider will take: best: theirs on this trail or 0; ref: the trail's reference time; pace: as learnt, or nothing yet
export const expected = ({ best, ref, pace }) => Math.round((fine(best) ? best : clamp(ref * clamp(pace > 0 ? pace : FAIR.PACE, FAIR.RANGE), FAIR.KNOWN)) * 10) / 10;
export const cleanPace = (v) => (fine(v) ? Math.round(v * 10) / 10 : null);
export const cleanLate = (v) => (typeof v === 'number' && v >= 0 && v <= FAIR.MOST ? Math.round(v * 10) / 10 : 0);
// how much later than the first each one drops, s. secs: Map id -> s they are expected to take
export function lates(secs) { const most = Math.max(0, ...secs.values()); return new Map([...secs].map(([id, s]) => [id, Math.round(Math.min(FAIR.MOST, most - s) * 10) / 10])); }
// what it means for you, as the first one drops. L: lates(), name(id)
export function fairWords(L, me, name) {
  const mine = L.get(me) ?? 0, others = [...L].filter(([id]) => id !== me).sort((a, b) => a[1] - b[1]), s = (v) => `${Math.round(v)} s`; if (!others.length) return '';
  const before = others.filter(([, v]) => v < mine - 0.5), after = others.filter(([, v]) => v > mine + 0.5); if (!before.length && !after.length) return 'Fair start: you are equally fast. Off you go together.';
  return before.length ? `Fair start: ${name(before[0][0])} is off. You drop ${s(mine - before[0][1])} later. Catch them!` : `Fair start: you drop first. ${name(after[0][0])} comes ${s(after[0][1] - mine)} after you.`;
}
