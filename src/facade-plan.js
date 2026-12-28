// Which bay of a house's wall has which window. A plan is a grid of bays and storeys, settled ahead of time by wave function collapse
// (scripts/bake-plans.mjs: what may stand beside, over and under what), so a front looks designed: the stairs' small windows one over the other
// up to the roof, French doors where a balcony is and nowhere else, a stretch of only wall where a bathroom is, the other kind of window in groups.
// A wall takes one by its house's number, turned so that the plan's door lies over its own. The shader (src/buildings.js) reads the same plans from a
// layer of the windows' own texture, so houses cost what they did. Pure: no three.js (tests/facadeplan.accuracy.test.js).
export const PLAN = {
  W: 16, H: 8, DOOR: 8,    // bays, storeys, and the bay the door is in
  PLAIN: 0, OTHER: 1, STAIR: 2, FRENCH: 3, BLANK: 4,
  KINDS: [['front', 4], ['deck', 4], ['side', 5], ['small', 2]],   // how many of each, in this order; and after them NONE: all plain
  NONE: 15, DECKS: 5,      // storeys with a balcony, at most (src/house-dress.js; a hotel's go on up: src/hotel.js)
  HALF: 0.25,              // a stairwell's windows are on the landing: so much of a storey higher
};
// baked>
export const PLANS = [
  '00110000100001100011000010000110001100001000011000010000100001000001000010000100000100001000010000010000100001000001000010000100',
  '01001001010010010100100101001001010010010100100100001001010010000000100101001000000010010100100000001001010010000000100111001000',
  '00010101210101000000010121010000000001012101000000000101210100001000001121100000100000112110000010010010201001001001001020100100',
  '00000001210000000040000121000040000000012100000000000001210000000004000121000400010000012100000101000011211000010100001121100001',
  '00000000000000000030000333000030003000033300003000300013331000300030001333100030103000133310003010000010001000001000001000100000',
  '00000101010100003013010131010310301301013101031030130101310103103013010131010310301301013101031000100100000100100010010000010010',
  '00000000000000000000003333300000000000333330000000000033333000000000003333300000000000333330000000000000000000000000000000000000',
  '00100000000000100010300333003010001030033300301000103003330030100010300333003010001030033300301000100000000000100010100000001010',
  '04000400040400010000000004040400000004000000000400104040000000044010000004004000001404000014000404100004041000040010004000100004',
  '11111000100404001110140010000000111014000040000411101000004104001110140000410400011114004041000001111000000100404111100000010000',
  '14101000021101001410100002110001101010000211000110141000020004010010000402000401040400400200001104004000020000110000040002000001',
  '00110001400012004011000100001200001104010400120000110001400012004011000140401200401100410000120000110001000012000011100100001200',
  '00010201011000040401021001104010004102110110001004010211011000140001021101100014000112110110001404011211011000100001121101100410',
  '00000000001010100000000001100010000000000110001000000000011000100000010001100010000001000110001000000000011000100000000001100010',
  '00010100000010110011010000001011001101000000101100110101000000110001010100000011000101000000011000010100000001100001010000000100',
];
// <baked
const FROM = {}; PLAN.KINDS.reduce((n, [k, m]) => { FROM[k] = [n, m]; return n + m; }, 0);
// which plan wall i of a house has. n: its windows; door, deck: is the house's door in it, and are there balconies over that
export function planFor(seed, i, n, door, deck) { if (n < 1) return PLAN.NONE; const [a, m] = FROM[n < 3 && !deck ? 'small' : door ? (deck ? 'deck' : 'front') : 'side']; return a + (seed + i * 3) % m; }
// what is in bay c, storey j of a wall with that plan (over the sixth its storeys come round again: a tower's stacks go on up); door: the bay the door is in, or 255. free: may the ground floor be anything (not a shop's, nor a garage's)
export function bayOf(plan, seed, door, c, j, free = true) {
  if (plan >= PLANS.length || j < 0 || (j === 0 && !free)) return PLAN.PLAIN; const { W, DOOR } = PLAN, d = c - (door > 254 ? 0 : door), x = (((seed & 1 ? -d : d) + DOOR) % W + W) % W, y = j <= PLAN.DECKS ? j : 1 + (j - 1) % PLAN.DECKS;
  return +PLANS[plan][y * W + x];
}
// how far up (in storeys) a stairwell's window sits, on its landing; -1: under the roof there is no landing more, and no window; in a house of one storey there is
// no landing at all, and it is a small window like another
export const landing = (j, storeys) => (storeys < 2 ? 0 : j > storeys - 2 ? -1 : PLAN.HALF);
// into a layer of N x N dots, four bytes each, that begins at o: the first byte of the dot (x, plan * H + y)
export function planLayer(px, o, N) { PLANS.forEach((p, k) => { for (let i = 0; i < p.length; i++) px[o + ((k * PLAN.H + Math.floor(i / PLAN.W)) * N + i % PLAN.W) * 4] = +p[i]; }); }
