// The clock that things which move by themselves go by: water, clouds, cars, trains, people on foot. It is the real one, except while a film
// is being made (src/filming.js): a picture of a film takes as long as it takes, and each is a fixed step after the one before, so there
// these stand still between pictures and a film shows them at their own pace on any machine.
// What measures how long work takes stays on performance.now() itself.
export const clock = {
  held: null,
  // from now on it only moves when told to
  hold() { this.held = { now: performance.now(), date: Date.now() }; },
  step(s) { if (this.held) { this.held.now += s * 1000; this.held.date += s * 1000; } },
  free() { this.held = null; },
  now() { return this.held ? this.held.now : performance.now(); },
  date() { return this.held ? this.held.date : Date.now(); },
};
