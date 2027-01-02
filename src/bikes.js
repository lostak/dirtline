// The four bikes, and how each of them rides. The trail bike is the measure of everything (all its numbers are 1): it
// climbs, corners and jumps well enough. The downhill bike has two hundred millimetres at both ends: it stays on the ground
// where others are bounced off it and forgives a landing, but it is a lot of bike to pedal, to hop and to turn round in the
// air. The dirt jumper has no shock at the back and a short fork: it pumps, pops and spins like nothing else and is hard work
// anywhere rough. The electric bike is a trail bike with nine kilos of motor and battery in it (motor: src/emotor.js): up is where
// it shines, and everywhere else you feel its weight. Pure: src/bike.js rides them, src/bikeparts.js builds them.
import { SPRING_SETS, TYRE_SETS, cleanSprings, cleanTyres, springs, treadOn } from './setup.js';
export const BIKES = {
  trail: {
    name: 'Trail bike', say: 'Good at everything, and the one to climb on.', front: 0.16, rear: 0.15,
    power: 1, top: 17, roll: 1, rough: 0, grip: 1, loose: 0, brake: 1, turn: 1, quick: 1, hop: 1, pump: 1, spin: 1, flip: 1, hard: 11,
  },
  dh: {
    name: 'Downhill bike', say: 'Ploughs through rocks and roots and forgives hard landings. Heavy to pedal and to spin.', front: 0.2, rear: 0.2,
    power: 0.78, top: 15, roll: 1.2, rough: -0.75, grip: 1.02, loose: 0.1, brake: 1.12, turn: 0.95, quick: 0.8, hop: 0.86, pump: 0.8, spin: 0.84, flip: 0.86, hard: 13.5,
  },
  jump: {
    name: 'Dirt jumper', say: 'Hops higher, spins faster and pumps harder. No shock at the back, so rough ground hurts.', front: 0.1, rear: 0,
    power: 1.06, top: 13.5, roll: 0.86, rough: 0.9, grip: 0.97, loose: -0.12, brake: 0.92, turn: 1.08, quick: 1.3, hop: 1.2, pump: 1.3, spin: 1.2, flip: 1.16, hard: 10,
  },
  electric: {
    name: 'Electric bike', say: 'Its motor pushes with you uphill, so you need no lift. Heavy in the air. The motor is off while a clock runs, so times stay fair.', front: 0.16, rear: 0.15, motor: true,
    power: 0.91, top: 16.5, roll: 1.06, rough: -0.15, grip: 1.01, loose: 0.02, brake: 0.95, turn: 0.96, quick: 0.84, hop: 0.82, pump: 0.82, spin: 0.84, flip: 0.86, hard: 11.5,
  },
};
export const BIKE_IDS = Object.keys(BIKES);
export const cleanBike = (id) => (Object.hasOwn(BIKES, String(id)) ? String(id) : 'trail');
export const bikeOf = (id) => BIKES[cleanBike(id)];
// what the surface makes of it: rough 0 (a smooth trail) .. 1 (a rock garden)
export const rollOf = (K, rough) => K.roll + K.rough * rough;
export const gripOf = (K, rough) => K.grip + K.loose * rough;
// the bars in the garage, 1 .. 10, out of the numbers above, so they cannot say anything that isn't so
const ten = (x, lo, hi) => Math.round(1 + 9 * Math.min(1, Math.max(0, (x - lo) / (hi - lo))));
// on a soaked woodland trail: what src/bike.js wetSurface leaves of the grip, and what the mud drags
const SOAKED = { grip: 0.82, roll: 1.35 }, DRY = { grip: 1, roll: 1 }, TRAIL = { onTrail: true, rough: 0.2 };
export const ratings = (id, { tyres = 'all', springs: sp = 'mid' } = {}) => {
  const K = springs(bikeOf(id), sp), T = treadOn(tyres, TRAIL, DRY, 0.35), M = treadOn(tyres, TRAIL, SOAKED, 0.35); return [
    ['Rough ground', ten(2 - rollOf(K, 1) + (K.front + K.rear), 0.3, 1.95)], ['Pedalling', ten(K.power - (rollOf(K, 0.15) * T[1] - 1) * 0.5, 0.72, 1.12)],
    ['Jumps and tricks', ten((K.hop + K.spin + K.flip) / 3, 0.8, 1.18)], ['Pumping', ten(K.pump, 0.72, 1.3)], ['Hard landings', ten(K.hard, 9.4, 13.5)], ['Climbing', K.motor ? 10 : ten(K.power - (rollOf(K, 0.5) * T[1] - 1) * 0.5, 0.8, 1.25)],
    ['Dry corners', ten(gripOf(K, 0.35) * T[0], 0.9, 1.07)], ['Mud and snow', ten(SOAKED.grip * M[0] * gripOf(K, 0.35), 0.7, 0.92)],
  ];
};
// the choice, as shown in the garage and in the Rider panel (all are everyone's from the start): tap one and you are on it
const choice = (what, of, on, attr) => `<h4>${what}</h4><div class="three" role="radiogroup" aria-label="${what}">${Object.keys(of).map((k) => `<button type="button" role="radio" aria-checked="${k === on}" data-setup="${attr}:${k}">${of[k].name}</button>`).join('')}</div><p>${of[on].say}</p>`;
export function bikeCards(id, { tyres, springs: sp } = {}) {
  tyres = cleanTyres(tyres); sp = cleanSprings(sp);
  const on = cleanBike(id), K = BIKES[on];
  return `<div class="bikes"><div role="radiogroup" aria-label="Which bike">${BIKE_IDS.map((k) => `<button type="button" role="radio" aria-checked="${k === on}" data-bike="${k}">${BIKES[k].name}</button>`).join('')}</div><p>${K.say}</p>${choice('Tyres', TYRE_SETS, tyres, 'tyres')}${choice('Springs', SPRING_SETS, sp, 'springs')}${ratings(on, { tyres, springs: sp }).map(([what, n]) => `<span><u>${what}</u><i role="img" aria-label="${n} of 10">${'<s class="on"></s>'.repeat(n)}${'<s></s>'.repeat(10 - n)}</i></span>`).join('')}</div>`;
}
