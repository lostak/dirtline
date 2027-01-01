// The four bikes, and how each of them rides. The trail bike is the measure of everything (all its numbers are 1): it
// climbs, corners and jumps well enough. The downhill bike has two hundred millimetres at both ends: it stays on the ground
// where others are bounced off it and forgives a landing, but it is a lot of bike to pedal, to hop and to turn round in the
// air. The dirt jumper has no shock at the back and a short fork: it pumps, pops and spins like nothing else and is hard work
// anywhere rough. The electric bike is a trail bike with nine kilos of motor and battery in it (motor: src/emotor.js): up is where
// it shines, and everywhere else you feel its weight. Pure: src/bike.js rides them, src/bikeparts.js builds them.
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
// the bars in the garage, 1 .. 5, out of the numbers above, so they cannot say anything that isn't so
const five = (x, lo, hi) => Math.round(1 + 4 * Math.min(1, Math.max(0, (x - lo) / (hi - lo))));
export const ratings = (id) => {
  const K = bikeOf(id); return [
    ['Rough ground', five(2 - rollOf(K, 1) + (K.front + K.rear), 0.3, 1.95)], ['Pedalling', five(K.power - (rollOf(K, 0.15) - 1) * 0.5, 0.72, 1.12)],
    ['Jumps and tricks', five((K.hop + K.spin + K.flip) / 3, 0.8, 1.18)], ['Pumping', five(K.pump, 0.72, 1.3)], ['Hard landings', five(K.hard, 9.4, 13.5)], ['Climbing', K.motor ? 5 : five(K.power - (rollOf(K, 0.5) - 1) * 0.5, 0.8, 1.25)],
  ];
};
// the choice, as shown in the garage and in the Rider panel (all are everyone's from the start): tap one and you are on it
export function bikeCards(id) {
  const on = cleanBike(id), K = BIKES[on];
  return `<div class="bikes"><div role="radiogroup" aria-label="Which bike">${BIKE_IDS.map((k) => `<button type="button" role="radio" aria-checked="${k === on}" data-bike="${k}">${BIKES[k].name}</button>`).join('')}</div><p>${K.say}</p>${ratings(on).map(([what, n]) => `<span><u>${what}</u><i role="img" aria-label="${n} of 5">${'<s class="on"></s>'.repeat(n)}${'<s></s>'.repeat(5 - n)}</i></span>`).join('')}</div>`;
}
