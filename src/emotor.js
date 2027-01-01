// The electric bike's motor. It turns the cranks with the rider and never without them: as much again and more as they give, up to
// what a strong mid-drive motor has (Bosch Performance Line CX, 2025: 600 W at its best, 85 Nm, 340 % on top of the rider's own, tested
// by ebike-mtb.com), in a gear low enough for a steep climb, and only as fast as the law of the land lets it: 32 km/h (20 mph) in North
// America, 25 km/h nearly everywhere else. Above that it is a heavy bike, and while a clock runs it is off: times and games
// are won by legs. Pure: src/bike.js pushes with it, src/main.js shows it and src/sound.js lets it hum.
export const MOTOR = {
  WATT: 600, NM: 85, SUPPORT: 3.4, GEAR: 32 / 52,   // W at the chainring at most; Nm at the cranks; times what the rider gives; the lowest gear, teeth in front to teeth behind
  LAW: [32 / 3.6, 25 / 3.6], FADE: 0.9,             // m/s it helps up to in North America and elsewhere, and over how much it fades out before that
  WH: 800, EFF: 0.78,                               // what the battery holds; how much of it gets to the chain
  RISE: 0.16, RUN_ON: 0.3,                          // s until it has hold, and until it lets go once the feet stop
  REAR: 0.62,                                       // the share of the weight on the wheel it drives, on a climb
  HUM: [70, 0.05],                                  // Hz of its gears for each rad/s the cranks turn; how loud at full power
  LOW: 0.2,                                         // from there on the display is orange
};
// how fast it may help, m/s
export const lawAt = (lat, lon) => MOTOR.LAW[lat > 14 && lon > -170 && lon < -50 ? 0 : 1];
// what it gives at the rear wheel, N: pedal: the rider's own watts; u: m/s
export function pull(u, own, cut, r) {
  const v = Math.max(0, u), P = Math.min(MOTOR.WATT, MOTOR.SUPPORT * own) * Math.min(1, Math.max(0, (cut - v) / MOTOR.FADE));
  return Math.min(P / Math.max(v, 0.3), P / MOTOR.WATT * MOTOR.NM / MOTOR.GEAR / r);
}
// one step of it. b: the bike { cell: 0 .. 1 of the battery, drive: N it gives now, cut, motor: may it }; own: W the rider gives; u: m/s;
// hold: N the rear tyre can still take. -> N
export function stepMotor(b, own, u, r, hold, dt) {
  const want = b.motor && b.cell > 0 && own > 0 ? Math.min(pull(u, own, b.cut, r), Math.max(0, hold)) : 0;
  b.drive += (want - b.drive) * Math.min(1, dt / (want > b.drive ? MOTOR.RISE : MOTOR.RUN_ON)); if (b.drive < 0.5 && !want) b.drive = 0;
  b.drive = Math.min(b.drive, Math.max(0, hold), MOTOR.WATT / Math.max(u, 0.3));
  b.cell = Math.max(0, b.cell - b.drive * Math.max(0, u) * dt / (MOTOR.EFF * MOTOR.WH * 3600)); return b.drive;
}
// how it sounds: a fine whine that goes up with the cadence. drive: N, v: m/s, cad: rad/s -> [Hz, gain]
export const humOf = (drive, v, cad) => [MOTOR.HUM[0] * cad, MOTOR.HUM[1] * Math.sqrt(Math.min(1, (drive || 0) * Math.max(v, 1) / MOTOR.WATT))];
// what the display says: { cell: whole percent, never 0 before it is, low, load: 0 .. 1 of its power, off: why it does not help or '' }
export const shownAs = (b, u) => ({ cell: Math.ceil(b.cell * 100 - 1e-9), low: b.cell <= MOTOR.LOW, load: Math.min(1, b.drive * Math.max(0, u) / MOTOR.WATT), off: !b.motor ? 'off' : b.cell <= 0 ? 'empty' : '' });
// On foot up a steep climb the prompt offers this bike, and where the climb is over and you stand, the one you came on. Never while a clock runs (src/main.js asks only then)
export const OFFER = { AFTER: 3.5, STEEP: 0.07, WALK: 1.5, OVER: 0.02 };   // s of pushing it up; rad of slope that is a climb; m/s at most; rad from where on it is over
export class ClimbOffer {
  constructor() { this.t = 0; this.was = null; this.top = 0; }
  // every frame. pitch: rad, up +. electric: is that the bike under you -> 'up', 'back' or ''
  step(dt, { pitch, speed, pedal, electric }) {
    if (!electric) { this.was = null; const on = pedal && speed < OFFER.WALK && pitch > OFFER.STEEP; this.t = on ? Math.min(OFFER.AFTER + 2, this.t + dt) : Math.max(0, this.t - dt); return this.t >= OFFER.AFTER ? 'up' : ''; }
    this.t = 0; return this.was && speed < OFFER.WALK && !pedal && pitch < OFFER.OVER ? 'back' : '';
  }
  took(from) { this.was = from; this.t = 0; }
}
