// Rider progress: lifetime stats, achievements, levels and the gear they unlock. Pure module (no DOM):
// main.js feeds it what happens on the bike and shows what it returns. Saved in localStorage now;
// shaped as one JSON blob so it can sync to an account later.

import { draw } from './person.js';
import { BIKE_IDS } from './bikes.js';
import { PUMP, paceOf } from './pumptrack.js';
import { logDaily, cleanDailyLog, mergeDailyLog } from './daily.js';
import { logCup, cleanCups, mergeCups, cupsRidden } from './cup.js';
import { cleanSeason, mergeSeasons } from './season.js';
import { GOALS, cleanGoals, countOf } from './goals.js';
// Gear. `free` items are always there; the rest unlock with an achievement or a rider level.
export const GEAR = {
  frame: [
    { id: 'orange', name: 'Orange', color: '#ff6a1a', free: true }, { id: 'teal', name: 'Teal', color: '#18b8a6', free: true },
    { id: 'lime', name: 'Lime', color: '#a6e22e', free: true }, { id: 'red', name: 'Red', color: '#e53935', free: true },
    { id: 'black', name: 'Black', color: '#2a2d33', free: true }, { id: 'white', name: 'White', color: '#e8e8e8', free: true },
    { id: 'mint', name: 'Mint', color: '#64e3b4', unlock: 'runs1' }, { id: 'purple', name: 'Purple', color: '#7c4dff', unlock: 'trails2' },
    { id: 'pink', name: 'Hot pink', color: '#ff4fa3', unlock: 'flip1' }, { id: 'raw', name: 'Raw alloy', color: '#a7adb5', metal: true, level: 5 },
    { id: 'gold', name: 'Gold', color: '#d4a537', metal: true, unlock: 'vert3' }, { id: 'dawn', name: 'Dawn', color: '#ff8f70', unlock: 'daily2' }, { id: 'chrome', name: 'Chrome', color: '#dfe6ee', metal: true, level: 15 },
    { id: 'trophy', name: 'Trophy', color: '#f0b429', metal: true, unlock: 'gold10' },
  ],
  jersey: [
    { id: 'blue', name: 'Blue', color: '#1f6feb', free: true }, { id: 'black', name: 'Black', color: '#22262d', free: true },
    { id: 'red', name: 'Red', color: '#c62828', free: true }, { id: 'yellow', name: 'Yellow', color: '#f2c230', free: true },
    { id: 'green', name: 'Green', color: '#2e7d4f', free: true }, { id: 'white', name: 'White', color: '#eeeeee', free: true },
    { id: 'moss', name: 'Moss', color: '#5b6b2f', unlock: 'trails1' }, { id: 'orange', name: 'Blaze', color: '#ff7a2f', unlock: 'air1' },
    { id: 'teal', name: 'Glacier', color: '#139c8f', unlock: 'places1' }, { id: 'purple', name: 'Royal', color: '#6a3fd1', unlock: 'crew1' },
    { id: 'pink', name: 'Flamingo', color: '#e8559a', unlock: 'group1' }, { id: 'gold', name: 'Champion', color: '#caa13a', unlock: 'groupwin' },
    { id: 'medal', name: 'Medalist', color: '#b9832f', unlock: 'medals25' }, { id: 'coral', name: 'Coral', color: '#ff7f6b', unlock: 'goals2' },
  ],
  helmet: [
    { id: 'white', name: 'White', color: '#f2f2f0', free: true }, { id: 'black', name: 'Black', color: '#1d2026', free: true },
    { id: 'red', name: 'Red', color: '#d83a2e', unlock: 'speed1' }, { id: 'blue', name: 'Blue', color: '#2f6fe0', unlock: 'dist1' },
    { id: 'neon', name: 'Neon', color: '#c6ff3d', unlock: 'spin1' }, { id: 'gold', name: 'Gold', color: '#d4a537', metal: true, unlock: 'expert' },
    { id: 'chrome', name: 'Chrome', color: '#dfe6ee', metal: true, level: 10 }, { id: 'sunrise', name: 'Sunrise', color: '#ff9f43', unlock: 'daily1' },
    { id: 'podium', name: 'Podium', color: '#c9ced6', metal: true, unlock: 'medal1' },
  ],
  rims: [
    { id: 'alloy', name: 'Alloy', color: '#9aa3ad', free: true }, { id: 'black', name: 'Black', color: '#25282d', unlock: 'lifts1' },
    { id: 'red', name: 'Red', color: '#d83a2e', unlock: 'clean5' }, { id: 'gold', name: 'Gold', color: '#d4a537', unlock: 'bests10' },
    { id: 'bronze', name: 'Bronze', color: '#b4783f', unlock: 'gold1' },
  ],
};
// what a new rider starts in: any free frame, jersey and helmet, so friends don't all turn up in the same blue. The jersey is
// never the frame's own colour
export function starterKit(rnd = Math.random) {
  const free = (kind, not) => { const L = GEAR[kind].filter((g) => g.free && g.id !== not); return L[Math.min(L.length - 1, Math.floor(rnd() * L.length))].id; };
  const frame = free('frame'); return { frame, jersey: free('jersey', frame), helmet: free('helmet'), you: draw(rnd) };
}
export const GEAR_KINDS = { frame: 'Frame', jersey: 'Jersey', helmet: 'Helmet', rims: 'Rims' };
export const gearItem = (kind, id) => (GEAR[kind] || []).find((g) => g.id === id) || (GEAR[kind] || [])[0];

// Achievements. `stat` is compared against `goal`; `fmt` says how to show progress.
const A = (id, group, name, desc, stat, goal, xp, fmt = 'n') => ({ id, group, name, desc, stat, goal, xp, fmt });
export const ACH = [
  A('runs1', 'Runs', 'First drop', 'Finish a timed trail run', 'runs', 1, 100),
  A('runs2', 'Runs', 'Lap dog', 'Finish 25 timed runs', 'runs', 25, 250),
  A('runs3', 'Runs', 'Season pass', 'Finish 100 timed runs', 'runs', 100, 600),
  A('trails1', 'Trails', 'Trail collector', 'Ride 10 different trails', 'trails', 10, 150),
  A('trails2', 'Trails', 'Trail hunter', 'Ride 50 different trails', 'trails', 50, 400),
  A('trails3', 'Trails', 'Trail encyclopedia', 'Ride 200 different trails', 'trails', 200, 1000),
  A('clear', 'Trails', 'Cleaned out', 'Ride every named bike trail at one place (5 or more)', 'cleared', 1, 500),
  A('vert1', 'Vertical', 'Gravity fed', 'Descend 1,000 m', 'vert', 1000, 100, 'm'),
  A('vert2', 'Vertical', 'Everest', 'Descend 8,849 m', 'vert', 8849, 400, 'm'),
  A('vert3', 'Vertical', 'Gravity addict', 'Descend 50,000 m', 'vert', 50000, 1200, 'm'),
  A('dist1', 'Distance', 'Saddle time', 'Ride 25 km', 'dist', 25000, 150, 'km'),
  A('dist2', 'Distance', 'Century', 'Ride 100 km', 'dist', 100000, 500, 'km'),
  A('speed1', 'Speed', 'Hauling', 'Hit 50 km/h', 'topSpeed', 50 / 3.6, 100, 'kmh'),
  A('speed2', 'Speed', 'Terminal velocity', 'Hit 70 km/h', 'topSpeed', 70 / 3.6, 300, 'kmh'),
  A('air1', 'Air', 'Hang time', 'Spend 60 s in the air', 'air', 60, 150, 's'),
  A('air2', 'Air', 'Frequent flyer', 'Spend 10 minutes in the air', 'air', 600, 500, 's'),
  A('bigair', 'Air', 'Big send', 'Stay airborne 2.5 s in one jump', 'bigAir', 2.5, 300, 's'),
  A('perfect10', 'Air', 'Smooth operator', 'Land 10 perfect landings', 'perfects', 10, 200),
  A('flip1', 'Tricks', 'Upside down', 'Land a flip', 'flips', 1, 200),
  A('flip2', 'Tricks', 'Double trouble', 'Land a double flip', 'doubleFlips', 1, 500),
  A('spin1', 'Tricks', 'Three-sixty', 'Land a 360', 'spins', 1, 200),
  A('whip10', 'Tricks', 'Whip it', 'Land 10 whips', 'whips', 10, 200),
  A('bar1', 'Tricks', 'Bus driver', 'Land a barspin', 'barspins', 1, 200),
  A('tail1', 'Tricks', 'Tail chaser', 'Land a tailwhip', 'tailwhips', 1, 300),
  A('noh1', 'Tricks', 'Look, no hands', 'Land a no-hander', 'nohanders', 1, 200),
  A('super1', 'Tricks', 'Cape not included', 'Land a superman', 'supermans', 1, 250),
  A('manual1', 'Tricks', 'Front wheel up', 'Hold a manual for 2 s', 'bigManual', 2, 150, 's'),
  A('manual2', 'Tricks', 'Balance act', 'Hold a manual for 8 s', 'bigManual', 8, 500, 's'),
  A('line1', 'Tricks', 'All in one line', 'String 5 jumps and manuals together', 'bigLine', 5, 400),
  A('gap1', 'Air', 'Mind the gap', 'Clear a gap jump', 'gaps', 1, 150),
  A('gap2', 'Air', 'Gapped it', 'Clear 50 gap jumps', 'gaps', 50, 600),
  A('drop1', 'Air', 'Send it', 'Ride off a drop', 'drops', 1, 150),
  A('drop2', 'Air', 'Drop everything', 'Ride off 50 drops', 'drops', 50, 600),
  A('hip1', 'Air', 'Hip to it', 'Turn with a hip in the air', 'hips', 1, 150),
  A('hip2', 'Air', 'Round the bend', 'Turn with 50 hips', 'hips', 50, 600),
  A('pump1', 'Tricks', 'Look, no pedals', 'Ride a lap of a pump track without pedalling', 'pumpLaps', 1, 150),
  A('pump2', 'Tricks', 'Perpetual motion', 'Ride 50 laps of a pump track without pedalling', 'pumpLaps', 50, 500),
  A('pump3', 'Tricks', 'Legs of gold', `Ride a lap of a pump track in ${PUMP.MEDALS[0]} s`, 'pumpGold', 1, 500),
  A('wall1', 'Tricks', 'Off the ground floor', 'Ride a wall ride', 'walls', 1, 150),
  A('drill1', 'Runs', 'Homework', 'Practise a place the coach shows you until you are quicker there', 'drills', 1, 150),
  A('drill2', 'Runs', 'Top of the class', 'Be quicker in 25 places you practised', 'drills', 25, 600),
  A('nose1', 'Tricks', 'Round the corner', 'Do a nose pivot', 'noses', 1, 150),
  A('nose2', 'Tricks', 'Switchback specialist', 'Do 50 nose pivots', 'noses', 50, 600),
  A('wall2', 'Tricks', 'Up the wall', 'Ride 50 wall rides', 'walls', 50, 600),
  A('lake1', 'Air', 'Off the deep end', 'Jump off a jetty into a lake', 'lakes', 1, 150),
  A('lake2', 'Air', 'Wetsuit weather', 'Jump off jetties 20 times', 'lakes', 20, 500),
  A('ladder1', 'Skill', 'Sure-footed', 'Ride a ladder bridge from end to end', 'ladders', 1, 100),
  A('ladder2', 'Skill', 'Shore thing', 'Ride 25 ladder bridges from end to end', 'ladders', 25, 500),
  A('lifts1', 'Lifts', 'Lift rat', 'Ride 10 lifts up', 'lifts', 10, 150),
  A('places1', 'Places', 'Road trip', 'Ride at 3 different places', 'places', 3, 150),
  A('places2', 'Places', 'Globetrotter', 'Ride at 10 different places', 'places', 10, 500),
  A('expert', 'Skill', 'Double black', 'Finish an expert trail', 'expert', 1, 300),
  A('clean5', 'Skill', 'Clean sheet', 'Finish 5 runs without crashing', 'cleanRuns', 5, 200),
  A('bests10', 'Skill', 'Personal best', 'Beat your own best time 10 times', 'bests', 10, 300),
  A('medal1', 'Medals', 'On the podium', 'Earn a medal on any trail', 'medals', 1, 100),
  A('gold1', 'Medals', 'Gold standard', 'Earn a gold medal', 'golds', 1, 250),
  A('medals25', 'Medals', 'Medal hunter', 'Earn medals on 25 trails', 'medals', 25, 500),
  A('gold10', 'Medals', 'Golden touch', 'Earn gold on 10 trails', 'golds', 10, 800),
  A('daily1', 'Daily', 'Daily rider', 'Finish 3 daily trails', 'daily', 3, 200),
  A('daily2', 'Daily', 'Habit forming', 'Finish 10 daily trails', 'daily', 10, 500),
  A('cup1', 'Daily', 'Cup rider', 'Ride all three stages of a weekly cup', 'cups', 1, 300),
  A('cup2', 'Daily', 'A whole season', 'Ride all three stages of 8 weekly cups', 'cups', 8, 1000),
  A('goal1', 'Trails', 'Hat trick', 'Reach all three goals of a trail', 'goalTrails', 1, 200),
  A('goal2', 'Trails', 'By the book', 'Reach all three goals on 25 trails', 'goalTrails', 25, 1000),
  A('goal3', 'Trails', 'All at once', 'Reach all three goals of a trail in one run', 'goalRuns', 1, 400),
  A('sea1', 'Racing', 'Into the final', 'Qualify for the final of a season round', 'seaFinals', 1, 150),
  A('sea2', 'Racing', 'Hot seat', 'Win a round of the season', 'seaWins', 1, 500),
  A('sea3', 'Racing', 'Season champion', 'Win a season, in any class', 'seaTitles', 1, 1500),
  A('race1', 'Racing', 'Wheel to wheel', 'Finish a race', 'races', 1, 100),
  A('race2', 'Racing', 'Podium', 'Finish a race in the top three', 'racePodiums', 1, 200),
  A('race3', 'Racing', 'First across the line', 'Win a race', 'raceWins', 1, 300),
  A('race4', 'Racing', 'Race winner', 'Win 10 races', 'raceWins', 10, 800),
  A('mass1', 'Racing', 'Through the pack', 'Pass 20 riders in one mass start', 'massPassed', 20, 300),
  A('mass2', 'Racing', 'Hole shot', 'Win a mass start', 'massWins', 1, 800),
  A('parts1', 'Racing', 'Clean sweep', 'Beat your best in every part of a trail', 'sweeps', 1, 300),
  A('parts2', 'Racing', 'Broom wagon', 'Beat your best in every part of a trail 10 times', 'sweeps', 10, 700),
  A('enduro1', 'Racing', 'All day long', 'Ride every stage of an enduro', 'enduros', 1, 200),
  A('enduro2', 'Racing', 'Enduro winner', 'Win an enduro', 'enduroWins', 1, 500),
  A('slalom1', 'Racing', 'Side by side', 'Win a dual slalom', 'slalomWins', 1, 300),
  A('slalom2', 'Racing', 'Gatekeeper', 'Win 10 dual slaloms', 'slalomWins', 10, 800),
  A('dash1', 'Racing', 'As the crow flies', 'Win a race to a spot', 'dashWins', 1, 300),
  A('dash2', 'Racing', 'Pathfinder', 'Win 10 races to a spot', 'dashWins', 10, 800),
  A('crew1', 'Together', 'Riding buddies', 'Ride with another rider nearby for a minute', 'rodeWith', 60, 200, 's'),
  A('group1', 'Together', 'Gate drop', 'Finish a group run', 'groupRuns', 1, 200),
  A('jam1', 'Tricks', 'Jam session', 'Score 1,500 in a trick jam', 'jamBest', 1500, 200),
  A('jam2', 'Tricks', 'Showstopper', 'Score 4,000 in a trick jam', 'jamBest', 4000, 600),
  A('show1', 'Tricks', 'Crowd pleaser', 'Score 60 in a slopestyle run', 'showBest', 60, 250),
  A('show2', 'Tricks', 'Gold run', 'Score 80 in a slopestyle run', 'showBest', 80, 700),
  A('showwin', 'Together', 'Top of the podium', 'Win a slopestyle contest against at least one rider', 'showWins', 1, 300),
  A('jamwin', 'Together', 'Best in show', 'Win a trick jam against at least one rider', 'jamWins', 1, 300),
  A('fox1', 'Together', 'Quick brown fox', 'Win a game of Foxtail', 'foxWins', 1, 300),
  A('night1', 'Together', 'One more round', 'Ride a game night to the end', 'nights', 1, 300),
  A('night2', 'Together', 'Life of the party', 'Win a game night', 'nightWins', 1, 500),
  A('hide1', 'Together', 'Not a trace', 'Stay hidden to the end of a game of hide and seek', 'hideWins', 1, 300),
  A('hide2', 'Together', 'Ready or not', 'Find everybody in a game of hide and seek', 'seekWins', 1, 300),
  A('fox2', 'Together', 'Hard to catch', 'Keep the tail for 60 seconds in one game of Foxtail', 'foxBest', 60, 500),
  A('relay1', 'Together', 'Safe hands', 'Bring a baton home with your team', 'relays', 1, 300),
  A('relay2', 'Together', 'Flying handover', 'Hand the baton on, or take it, at 30 km/h', 'handBest', 30 / 3.6, 500),
  A('groupwin', 'Together', 'Podium top step', 'Win a group run against at least one rider', 'groupWins', 1, 400),
  A('fire1', 'Together', 'Fireside', 'Sit round a campfire with a friend', 'fires', 1, 200),
  A('note1', 'Together', 'Trail guide', 'A friend says thanks for a trail note of yours', 'thanked', 1, 200),
  A('goals1', 'Together', 'Team player', 'Reach a crew goal', 'crewGoals', 1, 200),
  A('goals2', 'Together', 'One of the crew', 'Reach 15 crew goals', 'crewGoals', 15, 600),
  A('five1', 'Together', 'Up high', 'Give another rider a high five', 'fives', 1, 150),
  A('catch1', 'Together', 'Gotcha', 'Catch another rider on a pump track', 'pumpCatches', 1, 250),
  A('tow1', 'Together', 'Free ride', 'Ride 500 m in the slipstream of another rider', 'towed', 500, 150, 'm'),
  A('tow2', 'Together', 'Wheel sucker', 'Ride 10 km in the slipstream of other riders', 'towed', 10000, 500, 'm'),
  A('train1', 'Together', 'On the wheel', 'Ride 300 m in a train: close behind another rider, or one behind you', 'trainBest', 300, 150, 'm'),
  A('train2', 'Together', 'Long haul', 'Ride 2 km in one train', 'trainBest', 2000, 500, 'm'),
  A('train3', 'Together', 'Party train', 'Ride in a train of four', 'trainMost', 4, 400),
  A('train4', 'Together', 'In sync', 'Take 25 jumps together in a train', 'trainJumps', 25, 300),
];

// XP needed to reach level L: 0, 300, 900, 1800, 3000 ... (grows gently)
export const levelXp = (L) => 150 * L * (L - 1);
export function levelOf(xp) {
  let L = 1;
  while (xp >= levelXp(L + 1)) L++;
  return { level: L, into: xp - levelXp(L), need: levelXp(L + 1) - levelXp(L) };
}

const STATS = { goals: 0, goalTrails: 0, goalRuns: 0, seaFinals: 0, seaWins: 0, seaTitles: 0, masses: 0, massPassed: 0, massWins: 0, nights: 0, nightWins: 0, cups: 0, hides: 0, hideWins: 0, seekWins: 0, finds: 0, shows: 0, showBest: 0, showWins: 0, relays: 0, relayWins: 0, relayGold: 0, handBest: 0, drills: 0, noses: 0, pumpLaps: 0, pumpGold: 0, pumpBest: 0, pumpCatches: 0, dashes: 0, dashWins: 0, fires: 0, thanked: 0, sweeps: 0, dist: 0, vert: 0, air: 0, bigAir: 0, topSpeed: 0, runs: 0, perfects: 0, flips: 0, doubleFlips: 0, spins: 0, whips: 0, barspins: 0, tailwhips: 0, supermans: 0, nohanders: 0, bigManual: 0, bigLine: 0, ladders: 0, gaps: 0, drops: 0, hips: 0, walls: 0, lakes: 0, jamBest: 0, jamWins: 0, jams: 0, foxBest: 0, foxWins: 0, foxes: 0, fives: 0, crewGoals: 0, lifts: 0, expert: 0, cleanRuns: 0, bests: 0, rodeWith: 0, groupRuns: 0, groupWins: 0, cleared: 0, daily: 0, races: 0, racePodiums: 0, raceWins: 0, enduros: 0, enduroWins: 0, trains: 0, trainBest: 0, trainMost: 0, trainJumps: 0, trainPoints: 0, towed: 0, slaloms: 0, slalomWins: 0 };

// XP from the counts alone (the profile page computes a public rider's level the same way)
export function xpFrom({ stats = {}, trails = 0, places = 0, medals = {}, unlocked = [] }) {
  const s = { ...STATS, ...stats };
  let xp = s.dist / 100 + s.vert / 10 + s.air * 2 + s.runs * 40 + trails * 30 + places * 60 + s.perfects * 5 + (s.flips + s.spins + s.tailwhips) * 20 + (s.barspins + s.supermans + s.nohanders) * 10 + s.whips * 5 + s.lifts * 10 + s.trainPoints / 20 + s.goals * GOALS.XP;
  xp += (medals.bronze || 0) * 20 + (medals.silver || 0) * 40 + (medals.gold || 0) * 80;
  const done = new Set(unlocked);
  for (const a of ACH) if (done.has(a.id)) xp += a.xp;
  return Math.floor(xp);
}

// ---- saved bike setups and followed riders: both live in progress, so they sync with your account,
// and never show on your public card (tests/fits.accuracy.test.js) ----

const KINDS = () => Object.keys(GEAR_KINDS);
export const PRESET_N = 4;
// keep only real gear ids, each in its own kind
export function cleanFit(ids) {
  if (!ids || typeof ids !== 'object') return null;
  const out = {};
  for (const k of KINDS()) if ((GEAR[k] || []).some((g) => g.id === ids[k])) out[k] = ids[k];
  if (!Object.keys(out).length) return null;
  if (BIKE_IDS.includes(ids.bike)) out.bike = ids.bike;   // (and which bike it all hangs on: src/bikes.js)
  return out;
}
// slot by slot: the setup saved (or cleared, { ids: null, t }) last wins; no trailing empties
export function mergePresets(a, b) {
  const out = [];
  for (let i = 0; i < PRESET_N; i++) {
    const x = (a || [])[i], y = (b || [])[i];
    const w = !x ? y : !y ? x : (y.t || 0) > (x.t || 0) ? y : x;
    out.push(w && typeof w === 'object' ? { ids: cleanFit(w.ids), t: w.t || 0 } : null);
  }
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}

// riders you follow: newest entry per name (case-insensitive) wins; an unfollow is a dated marker
export const FOLLOW_MAX = 100;
const NAME = /^[A-Za-z0-9_ -]{3,16}$/;
export function mergeFollows(...lists) {
  const by = new Map();
  for (const L of lists) for (const f of L || []) {
    if (!f || !NAME.test(f.n || '')) continue;
    const k = f.n.toLowerCase(), cur = by.get(k);
    if (!cur || (f.t || 0) > (cur.t || 0)) by.set(k, { n: f.n, t: f.t || 0, ...(f.off ? { off: 1 } : {}) });
  }
  const all = [...by.values()].sort((x, y) => y.t - x.t);
  return [...all.filter((f) => !f.off).slice(0, FOLLOW_MAX), ...all.filter((f) => f.off).slice(0, FOLLOW_MAX)];
}
export const following = (follows) => (follows || []).filter((f) => !f.off).map((f) => f.n);
export const isFollowing = (follows, name) => { const k = String(name || '').toLowerCase(); return (follows || []).some((f) => !f.off && f.n.toLowerCase() === k); };
// returns the new list, or null if nothing changes (bad name, already so, or the list is full)
export function setFollow(follows, name, on, now) {
  if (!NAME.test(name || '') || on === isFollowing(follows, name)) return null;
  if (on && following(follows).length >= FOLLOW_MAX) return null;
  const t = Math.max(now, ...(follows || []).map((f) => (f.t || 0) + 1));
  return mergeFollows(follows, [{ n: name, t, ...(on ? {} : { off: 1 }) }]);
}

export class Progress {
  constructor(store = globalThis.localStorage, key = 'dirtline:progress') {
    this.store = store; this.key = key; this.dirty = false;
    let d = null;
    try { d = JSON.parse(store.getItem(key)); } catch { /* fresh */ }
    d = d && typeof d === 'object' ? d : {};
    this.stats = { ...STATS, ...(d.stats || {}) };
    this.trails = new Set(Array.isArray(d.trails) ? d.trails : []);
    this.places = new Set(Array.isArray(d.places) ? d.places : []);
    this.clearedAt = new Set(Array.isArray(d.clearedAt) ? d.clearedAt : []);
    this.unlocked = d.unlocked && typeof d.unlocked === 'object' ? d.unlocked : {};
    this.updated = d.updated || 0;
    this.dailyDone = d.dailyDone || null;
    // every day you finished the daily trail (UTC day keys), for the streak in the Garage
    this.dailyDays = new Set(Array.isArray(d.dailyDays) ? d.dailyDays : []);
    if (this.dailyDone) this.dailyDays.add(this.dailyDone);
    // your time, tries and medal on every daily (src/daily.js logDaily), for the Daily calendar
    this.dailyLog = cleanDailyLog(d.dailyLog);
    this.cups = cleanCups(d.cups);   // your times in the weekly cups (src/cup.js)
    this.season = cleanSeason(d.season);   // your race season (src/season.js), or null
    // best medal per trail: 1 bronze, 2 silver, 3 gold
    // saved bike setups and followed riders (src/fits.js merges them; stored raw here)
    this.presets = mergePresets(d.presets, null);
    this.follows = mergeFollows(d.follows);
    this.goals = cleanGoals(d.goals);   // the goals done on each trail (src/goals.js): { trail: bits }
    this.medals = {};
    if (d.medals && typeof d.medals === 'object') for (const [k, v] of Object.entries(d.medals)) if (v >= 1 && v <= 3) this.medals[k] = v | 0;
  }
  toJSON() {
    return { v: 1, dailyDone: this.dailyDone || null, dailyDays: [...this.dailyDays].sort().slice(-400), dailyLog: cleanDailyLog(this.dailyLog), cups: cleanCups(this.cups), ...(this.season && { season: this.season }), ...(Object.keys(this.goals).length && { goals: this.goals }), stats: this.stats, trails: [...this.trails].slice(-3000), places: [...this.places].slice(-500), clearedAt: [...this.clearedAt], medals: this.medals, unlocked: this.unlocked, presets: this.presets, follows: this.follows, updated: this.updated };
  }
  save(force = false) {
    if (!this.dirty && !force) return;
    this.updated = Date.now();
    try { this.store.setItem(this.key, JSON.stringify(this.toJSON())); this.dirty = false; } catch { /* storage full */ }
  }
  // Merge another copy (from an account) into this one: the larger of every count, the union of sets.
  merge(o) {
    if (!o || typeof o !== 'object') return [];
    for (const k of Object.keys(STATS)) if (Number.isFinite(o.stats && o.stats[k])) this.stats[k] = Math.max(this.stats[k], o.stats[k]);
    for (const t of o.trails || []) this.trails.add(t);
    for (const p of o.places || []) this.places.add(p);
    for (const c of o.clearedAt || []) this.clearedAt.add(c);
    for (const d of o.dailyDays || []) this.dailyDays.add(d);
    if (o.dailyLog) this.dailyLog = mergeDailyLog(this.dailyLog, o.dailyLog);
    if (o.cups) this.cups = mergeCups(this.cups, o.cups);
    if (o.season) this.season = mergeSeasons(this.season, o.season);
    if (o.dailyDone) { this.dailyDays.add(o.dailyDone); if (!this.dailyDone || o.dailyDone > this.dailyDone) this.dailyDone = o.dailyDone; }
    for (const [k, v] of Object.entries(o.medals || {})) if (v >= 1 && v <= 3 && v > (this.medals[k] || 0)) this.medals[k] = v | 0;
    for (const [k, v] of Object.entries(cleanGoals(o.goals))) this.goals[k] = (this.goals[k] || 0) | v;
    this.countGoals();
    for (const [id, at] of Object.entries(o.unlocked || {})) if (!this.unlocked[id]) this.unlocked[id] = at;
    this.presets = mergePresets(this.presets, o.presets);
    this.follows = mergeFollows(this.follows, o.follows);
    this.stats.trails = this.trails.size; this.stats.places = this.places.size;
    this.dirty = true;
    return this.check();
  }

  get xp() { return xpFrom({ stats: this.stats, trails: this.trails.size, places: this.places.size, medals: this.medalCounts(), unlocked: Object.keys(this.unlocked) }); }
  get level() { return levelOf(this.xp); }
  value(stat) {
    if (stat === 'trails') return this.trails.size;
    if (stat === 'places') return this.places.size;
    if (stat === 'medals' || stat === 'golds' || stat === 'silvers') { const min = stat === 'golds' ? 3 : stat === 'silvers' ? 2 : 1; let n = 0; for (const m of Object.values(this.medals)) if (m >= min) n++; return n; }
    return this.stats[stat] || 0;
  }
  medalOf(trailKey) { return this.medals[trailKey] || 0; }
  goalsOf(trailKey) { return this.goals[trailKey] || 0; }
  countGoals() { let n = 0, full = 0; for (const b of Object.values(this.goals)) { n += countOf(b); if (b === GOALS.ALL) full++; } const s = this.stats; s.goals = Math.max(s.goals, n); s.goalTrails = Math.max(s.goalTrails, full); }
  // a run that reached these (bits): which of them are new on that trail, and what it unlocked
  reached(trailKey, bits) {
    const had = this.goalsOf(trailKey), fresh = bits & ~had & GOALS.ALL; if (bits === GOALS.ALL) this.stats.goalRuns++; if (fresh) this.goals[trailKey] = had | fresh;
    this.countGoals(); this.dirty = true; return { fresh, all: had | fresh, list: this.check() };
  }
  // how many trails you hold each medal on (your best per trail)
  medalCounts() { const c = { gold: 0, silver: 0, bronze: 0 }; for (const m of Object.values(this.medals)) c[['', 'bronze', 'silver', 'gold'][m]]++; return c; }
  dailyFinished(day) { if (!day) return; this.dailyDone = day; this.dailyDays.add(day); this.dirty = true; }
  // a finished daily run: logged under its day; only a run on the day itself counts for the streak
  dailyRun(r) {
    const out = logDaily(this.dailyLog, r);
    if (out && !out.late) this.dailyFinished(r.day);
    if (out) this.dirty = true;
    return out;
  }

  // a stage of the weekly cup; won: what it unlocked
  cupRun(r) { const out = logCup(this.cups, r); if (!out) return null; this.stats.cups = Math.max(this.stats.cups, cupsRidden(this.cups)); this.dirty = true; return { ...out, won: this.check() }; }

  // a run of the season is in (src/season.js rode); title: that was the last one, and you won it all. What it unlocked
  seasonRun(got, title = false) { if (got.run === 'q' ? !got.out : false) this.stats.seaFinals++; if (got.run === 'f' && got.me && got.me.time > 0 && got.me.place === 1) this.stats.seaWins++; if (title) this.stats.seaTitles++; this.dirty = true; return this.check(); }

  // Returns newly unlocked achievements (and any level-ups as { level }).
  check() {
    const before = this._lvl || this.level.level, out = [];
    for (const a of ACH) if (!this.unlocked[a.id] && this.value(a.stat) >= a.goal) { this.unlocked[a.id] = Date.now(); this.dirty = true; out.push(a); }
    const L = this.level.level;
    if (this._lvl && L > before) for (let l = before + 1; l <= L; l++) out.push({ level: l });
    this._lvl = L;
    return out;
  }

  // ---- what happened on the bike ----
  ride(dt, { speed, dy, onLift, air }) {
    const s = this.stats;
    if (onLift) return;
    if (speed > 0.3 && speed < 40) s.dist += speed * dt;
    if (dy < 0 && dy > -6) s.vert -= dy;           // big jumps in y are teleports, not riding
    if (air) s.air += dt;
    if (speed < 40) s.topSpeed = Math.max(s.topSpeed, speed);
    this.dirty = true;
  }
  landed(ev) {
    const s = this.stats;
    s.bigAir = Math.max(s.bigAir, ev.airtime || 0);
    if (ev.quality === 'perfect') s.perfects++;
    if (ev.flips) { s.flips += ev.flips; if (ev.flips >= 2) s.doubleFlips++; }
    if (ev.spins) s.spins += ev.spins;
    s.barspins += ev.bars || 0; s.tailwhips += ev.tails || 0; if (ev.sup) s.supermans++; if (ev.noh) s.nohanders++;
    if (ev.whip) s.whips++; if (ev.gap) s.gaps++; if (ev.drop) s.drops++; if (ev.hip) s.hips++; if (ev.lake) s.lakes++; if (ev.link != null) s.bigLine = Math.max(s.bigLine, ev.link + 1);
    this.dirty = true;
    return this.check();
  }
  thanked(n) { this.stats.thanked += n; this.dirty = true; return this.check(); }
  fire() { this.stats.fires++; this.dirty = true; return this.check(); }
  crewGoal() { this.stats.crewGoals++; this.dirty = true; return this.check(); }
  five() { this.stats.fives++; this.dirty = true; return this.check(); }
  // over a ladder bridge from one end to the other (src/ladders.js Crossing)
  ladder() { this.stats.ladders++; this.dirty = true; return this.check(); }
  // a lap of a pump track without pedalling (src/pumptrack.js); true in best: your quickest yet
  lap(time) { const s = this.stats, v = paceOf(time), best = v > s.pumpBest; s.pumpLaps++; if (time <= PUMP.MEDALS[0]) s.pumpGold++; s.pumpBest = Math.max(s.pumpBest, v); this.dirty = true; return { best, list: this.check() }; }
  // off the planks of a wall ride (src/wallride.js)
  drilled() { this.stats.drills++; this.dirty = true; return this.check(); }
  nose(ev) { const s = this.stats; s.noses++; if (ev.link != null) s.bigLine = Math.max(s.bigLine, ev.link + 1); this.dirty = true; return this.check(); }
  wall(ev) { const s = this.stats; s.walls++; if (ev.link != null) s.bigLine = Math.max(s.bigLine, ev.link + 1); this.dirty = true; return this.check(); }
  // the front wheel is down again after a manual (src/manual.js)
  manual(ev) { const s = this.stats; s.bigManual = Math.max(s.bigManual, ev.time || 0); if (ev.link != null) s.bigLine = Math.max(s.bigLine, ev.link + 1); this.dirty = true; return this.check(); }
  lift() { this.stats.lifts++; this.dirty = true; return this.check(); }
  place(key) { if (!this.places.has(key)) { this.places.add(key); this.dirty = true; } return this.check(); }
  // a finished timed run. trailKey identifies the trail across visits; placeTrails = every named
  // bike trail key at this place (for "cleaned out").
  finished({ trailKey, diff, clean, best, placeKey, placeTrails = [], daily = false, medal = 0 }) {
    const s = this.stats;
    if (trailKey && medal > (this.medals[trailKey] || 0)) this.medals[trailKey] = medal;
    s.runs++;
    if (daily) s.daily++;
    if (trailKey) this.trails.add(trailKey);
    if (diff >= 3) s.expert++;
    if (clean) s.cleanRuns++;
    if (best) s.bests++;
    if (placeKey && placeTrails.length >= 5 && !this.clearedAt.has(placeKey) && placeTrails.every((k) => this.trails.has(k))) { this.clearedAt.add(placeKey); s.cleared++; }
    this.dirty = true;
    return this.check();
  }
  together(dt) { this.stats.rodeWith += dt; this.dirty = true; }
  // a race with a field of riders (src/field.js): your place, of how many
  raced(place, of, mass = false) { const s = this.stats; s.races++; if (of > 3 && place <= 3) s.racePodiums++; if (of > 1 && place === 1) s.raceWins++; if (mass) { s.masses++; s.massPassed = Math.max(s.massPassed, of - place); if (place === 1) s.massWins++; } this.dirty = true; return this.check(); }
  // a train that is over (src/train.js): was it your longest?
  trained(T) { const s = this.stats, best = s.trains > 0 && T.m > s.trainBest; s.trains++; s.trainBest = Math.max(s.trainBest, T.m); s.trainMost = Math.max(s.trainMost, T.most); s.trainJumps += T.jumps; s.trainPoints += T.points; this.dirty = true; return best; }
  // an enduro ridden to its end (src/enduro.js)
  enduro(place, of) { const s = this.stats; s.enduros++; if (of > 1 && place === 1) s.enduroWins++; this.dirty = true; return this.check(); }
  // a game of Foxtail you rode to the end: whole seconds with the tail
  night(won) { const s = this.stats; s.nights++; if (won) s.nightWins++; this.dirty = true; return this.check(); }
  fox(secs, won) { const s = this.stats; s.foxes++; s.foxBest = Math.max(s.foxBest, secs); if (won) s.foxWins++; this.dirty = true; return this.check(); }
  // a trick jam you rode to the end
  // faster than your best run in every part between the splits (src/splits.js)
  swept() { this.stats.sweeps++; this.dirty = true; return this.check(); }
  dash(won) { const s = this.stats; s.dashes++; if (won) s.dashWins++; this.dirty = true; return this.check(); }
  slalom(won) { const s = this.stats; s.slaloms++; if (won) s.slalomWins++; this.dirty = true; return this.check(); }
  // a game of hide and seek: never found; how many you found; found them all
  hid(kept, found, all) { const s = this.stats; s.hides++; s.finds += found; if (kept) s.hideWins++; if (all) s.seekWins++; this.dirty = true; return this.check(); }
  // a slopestyle run you rode (score: 0 to 100), and a contest that is over (src/slopestyle.js)
  judged(score) { const s = this.stats; s.shows++; s.showBest = Math.max(s.showBest, score); this.dirty = true; return this.check(); }
  show(won) { if (won) this.stats.showWins++; this.dirty = true; return this.check(); }
  jam(score, won) { const s = this.stats; s.jams++; s.jamBest = Math.max(s.jamBest, score); if (won) s.jamWins++; this.dirty = true; return this.check(); }
  // a relay your team rode to the end: home?, won against another team?, gold?, its fastest handover m/s
  relay(home, won, gold, hand) { const s = this.stats; if (home) s.relays++; if (won) s.relayWins++; if (home && gold) s.relayGold++; s.handBest = Math.max(s.handBest, Math.min(30, hand || 0)); this.dirty = true; return this.check(); }
  group(won) { this.stats.groupRuns++; if (won) this.stats.groupWins++; this.dirty = true; return this.check(); }

  // ---- gear ----
  has(kind, id) {
    const g = (GEAR[kind] || []).find((x) => x.id === id);
    if (!g) return false;
    if (g.free) return true;
    if (g.unlock) return !!this.unlocked[g.unlock];
    if (g.level) return this.level.level >= g.level;
    return false;
  }
  // what unlocks this item, in words
  how(kind, id) {
    const g = (GEAR[kind] || []).find((x) => x.id === id);
    if (!g || g.free) return '';
    if (g.unlock) { const a = ACH.find((x) => x.id === g.unlock); return a ? `${a.name}: ${a.desc}` : ''; }
    return `Reach rider level ${g.level}`;
  }
  // saved setups: { ids: {frame, jersey, helmet, rims}, t } in PRESET_N slots
  preset(i) { const p = this.presets[i]; return p && p.ids ? p : null; }
  savePreset(i, ids, now = Date.now()) {
    if (!(i >= 0 && i < PRESET_N)) return false;
    const fit = cleanFit(ids); if (!fit) return false;
    while (this.presets.length <= i) this.presets.push(null);
    this.presets[i] = { ids: fit, t: now }; this.dirty = true; return true;
  }
  clearPreset(i, now = Date.now()) { if (!this.preset(i)) return false; this.presets[i] = { ids: null, t: now }; this.dirty = true; return true; }
  // what wearing a setup does: the pieces you own go on, the rest are listed as locked
  presetPlan(i) {
    const p = this.preset(i), out = { put: [], locked: [] };
    if (!p) return out;
    for (const [k, id] of Object.entries(p.ids)) (k === 'bike' || this.has(k, id) ? out.put : out.locked).push([k, id]);
    return out;
  }
  matchPreset(ids) {
    for (let i = 0; i < PRESET_N; i++) { const p = this.preset(i); if (p && Object.entries(p.ids).every(([k, id]) => ids[k] === id)) return i; }
    return -1;
  }
  // follows
  following() { return following(this.follows); }
  isFollowing(name) { return isFollowing(this.follows, name); }
  follow(name, on = true, now = Date.now()) { const n = setFollow(this.follows, name, on, now); if (!n) return false; this.follows = n; this.dirty = true; return true; }
  gearFor(a) { const out = []; for (const [kind, list] of Object.entries(GEAR)) for (const g of list) if (g.unlock === a.id) out.push({ kind, ...g }); return out; }
  gearForLevel(L) { const out = []; for (const [kind, list] of Object.entries(GEAR)) for (const g of list) if (g.level === L) out.push({ kind, ...g }); return out; }
}
