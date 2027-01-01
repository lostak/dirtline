// How you set your bike up for the day: which tyres are on it and how firm its springs are. Each choice gives and takes, so none is the one to
// have: what rolls fast lets go sooner, what bites into mud drags on a dry trail, what floats over roots gives nothing back off a lip.
// Everyone has all of them from the start. Pure: src/bike.js rides them, src/bikeparts.js cuts the knobs, src/bikes.js shows them under your bike.
export const TYRE_SETS = {
  fast: { name: 'Fast', say: 'Low knobs: they roll easily on hard, dry ground, and let go sooner in the loose and the wet.' },
  all: { name: 'All-round', say: 'Hold on in most things.' },
  mud: { name: 'Mud', say: 'Tall spikes with room between: they hold in mud and snow, and drag and squirm on hard ground.' },
};
export const SPRING_SETS = {
  soft: { name: 'Soft', say: 'The wheels follow every root and stone. Wallows off a lip and bottoms out sooner.', stiff: 0.8, rough: -0.14, loose: 0.05, hop: 0.95, pump: 0.92, hard: 0.95, quick: 0.95 },
  mid: { name: 'Standard', say: 'The springs as they come.' },
  firm: { name: 'Firm', say: 'Pumps, pops and takes big landings. Rattles you over roots and stones.', stiff: 1.28, rough: 0.16, loose: -0.05, hop: 1.05, pump: 1.08, hard: 1.06, quick: 1.06 },
};
const clean = (of, first) => (id) => (Object.hasOwn(of, String(id)) ? String(id) : first);
export const cleanTyres = clean(TYRE_SETS, 'all'), cleanSprings = clean(SPRING_SETS, 'mid');

// What a tyre makes of the ground under it: [a factor for its grip, one for what it costs to roll].
// s: world.surface's answer; wet: wetSurface's answer there (src/bike.js: the share of grip and the drag that water or snow leave); rough 0 .. 1
//   HARD: on dry ground; PAVED: on asphalt, concrete and planks; ROUGH: and so much more on the roughest; BACK: the share of what the wet took that
//   the tyre gets back (below 0: loses on top), on soil, mud and snow only: no knob bites into a wet root, a slab or a road
export const TREAD = { mud: { HARD: [0.97, 1.2], PAVED: [0.93, 1.32], ROUGH: 0, BACK: [0.55, 0.45] }, fast: { HARD: [0.965, 0.82], PAVED: [1.015, 0.74], ROUGH: -0.04, BACK: [-0.45, 0] } };
const ONE = [1, 1];
export function treadOn(id, s, wet, rough) {
  const T = TREAD[id]; if (!T) return ONE; const hard = s.paved || s.wall, [g, r] = hard ? T.PAVED : T.HARD; if (hard) return [g, r];
  const lost = 1 - wet.grip, drag = wet.roll - 1, soft = Math.min(1, Math.max(lost, 0) / 0.18), bites = s.onTrail ? 1 - Math.max(0, (s.rough || 0) - 0.2) / 0.8 : 1;   // (soft: how far it is mud or snow rather than dry dirt)
  return [(g + (1 - g) * (T.BACK[0] > 0 ? soft * bites : 0) + T.ROUGH * rough) * (wet.grip + lost * T.BACK[0] * bites) / wet.grip, (r + (1 - r) * (r > 1 ? soft * bites : 0)) * (wet.roll - drag * T.BACK[1]) / wet.roll];
}
// a bike's numbers (K of src/bikes.js) with those springs in it, once for each
const sprung = new Map();
export function springs(K, id) {
  const S = SPRING_SETS[id]; if (!S || !S.stiff) return K; let m = sprung.get(K); if (!m) sprung.set(K, m = {});
  return (m[id] ||= { ...K, stiff: S.stiff, rough: K.rough + S.rough, loose: K.loose + S.loose, hop: K.hop * S.hop, pump: K.pump * S.pump, hard: K.hard * S.hard, quick: K.quick * S.quick });
}

// Tyres for the day: where the ground is soaked or snowed in and you have none for it, or spikes on a dry day, the prompt offers the others. Said once, and not again until the weather turns
export const DAY = { WET: 0.55, SNOW: 0.5, DRY: 0.1, AFTER: 6, SHOW: 14 };   // how wet, how much snow; s of riding before it says so, and of standing that it is offered
export const tyresFor = (wet, snow) => (snow >= DAY.SNOW ? 'snow' : wet >= DAY.WET ? 'wet' : wet <= DAY.DRY && snow <= DAY.DRY ? 'dry' : '');
export class TyreOffer {
  constructor() { this.day = ''; this.t = 0; this.no = false; }
  // every frame you ride freely -> 'mud', 'all' or ''
  step(dt, { wet, snow, tyres, moving }) {
    const day = tyresFor(wet, snow); if (day !== this.day) { this.day = day; this.t = 0; this.no = false; }
    const want = day === 'dry' ? (tyres === 'mud' ? 'all' : '') : day && tyres !== 'mud' ? 'mud' : ''; if (!want || this.no) return '';
    if (this.t < DAY.AFTER ? moving : !moving) this.t += dt;   // (ridden on it first; then it waits for you to stand)
    if (this.t > DAY.AFTER + DAY.SHOW) this.no = true; return this.t >= DAY.AFTER && !this.no ? want : '';
  }
  words(want) { return want === 'all' ? { text: 'Dry trails today', do: 'Take the spikes off' } : { text: this.day === 'snow' ? 'Snow on the trails' : 'Wet trails today', do: 'Put mud tyres on' }; }
}
