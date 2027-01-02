// Procedural sound: wind, tyre roar and crunch, freewheel hub, brakes, suspension, chain slap, skids
// and landings (WebAudio, no files).
//
// Never let the game's noise outlive the game:
// - The looping beds (wind, tyre, crunch, skid, brake, squeal, hub) run on a lease. Every time
//   update() sets one, the audio thread is also told to fade it to silence LEASE seconds later.
//   update() runs every frame, so if frames stop (tab hidden, page frozen or hung, browser closing)
//   the loops fade out by themselves without needing the page's code to run again.
// - bindPage() suspends the AudioContext when the page is hidden, loses focus or is frozen, and
//   closes it when the page is unloaded.
import { brookGain, lavaGain, crackleGain, crackleLoop, cricketGain, cricketLoop } from './ambience.js';
import { WOODWORK } from './bridges.js';
import { rng } from './geo.js';
import { windLeft } from './slipstream.js';
import { humOf } from './emotor.js';
import { cadence } from './legs.js';
import { Space } from './space.js';
export const LEASE = 0.35;
const LOOPS = ['wind', 'tyre', 'crunch', 'skid', 'brake', 'squeal', 'hub', 'rain', 'boards', 'whine'];

// ---- the numbers behind the sounds (pure, tested) ----
export const WHEEL_R = 0.37;       // m, a 29" wheel with a 2.4" tyre
export const POE = 54;             // freewheel engagement points per wheel turn (a typical ratchet hub)
export const BUZZ_HZ = 30;         // above this the ticks blur into one buzz
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// freewheel clicks per second at a road speed (m/s): wheel turns per second × engagement points
export const hubRate = (speed) => (Math.max(0, speed) / (2 * Math.PI * WHEEL_R)) * POE;
// brake rotor hiss: grows with how hard you brake and how fast the rotor turns
export const brakeGain = (brake, speed) => Math.min(0.42, clamp(brake, 0, 1) * Math.max(0, speed) * 0.03);
// sintered pads squeal most at low speed, hard on the lever
export const squealGain = (brake, speed) => (brake > 0.55 && speed > 1.5 && speed < 9 ? (brake - 0.55) * 0.14 * Math.min(1, (speed - 1.5) / 2) : 0);
// off-trail crunch: rocks, roots and gravel under knobby tyres
export const crunchGain = (rough, speed, onTrail, loam = 0) => Math.min(0.4, (clamp(rough, 0, 1) * 0.8 + (onTrail ? 0 : 0.25)) * Math.min(1, speed / 9) * 0.45) * (1 - LOAM.HUSH * loam);
// planks (a bridge, a wooden jump): a hollow rattle, one knock a board (WOODWORK.STEP m apart) under each tyre, so its pitch is your
// speed; no grit, and less of the dirt's rumble
export const BOARDS = { HUSH: 0.6, LOUD: 0.2, FULL: 10 };
export const boardRate = (speed) => Math.max(0, speed) / WOODWORK.STEP;
export const boardGain = (speed) => BOARDS.LOUD * Math.min(1, Math.max(0, speed) / BOARDS.FULL);
// loam and needles in the woods (loam: 0..1, src/treadface.js): the grit goes quiet and the rumble drops to a soft, deep one
export const LOAM = { HUSH: 0.65, DEEP: 0.35 };
// snow (0..1): it creaks under the tyres, lower than grit, most of all beside the ridden line, and dulls the rumble as loam does
export const SNOWY = { CREAK: 0.15, LINE: 0.45, LOW: 0.6, DULL: 0.7 };
export const creakGain = (snow, speed, onTrail) => SNOWY.CREAK * clamp(snow, 0, 1) * Math.min(1, Math.max(0, speed) / 6) * (onTrail ? SNOWY.LINE : 1);
// chain slap clicks per second on rough ground (a clutch derailleur keeps it low)
export const slapRate = (rough, speed, suspV) => clamp(rough, 0, 1) * Math.min(1, speed / 6) * 5 + Math.min(4, Math.max(0, suspV) * 3);
// wind: quadratic with speed, airier and louder once the tyres leave the ground
export const windGain = (speed, air) => Math.min(air ? 0.6 : 0.5, speed * speed * (air ? 0.0013 : 0.0009));
// thunder: how loud beside the ride, its bands (Hz at the start, share, resonance), and the waves it rolls in: [s after it begins, how loud 0 .. 1, s it takes]
export const THUNDER = { LOUD: 0.95, BANDS: [[115, 1, 0.7], [360, 0.42, 0.5]], WAVE: 0.62 };
export function rollOf(seed, long, crack) {
  const r = rng(seed), out = [[0, 0.55 + 0.45 * crack, crack > 0.15 ? 0.015 : 0.22]]; let t = 0.12 + 0.2 * r();
  while (t < long) { const k = (1 - t / long) ** 1.3; out.push([t, k * (0.25 + 0.75 * r()), 0.07 + 0.12 * r()]); t += THUNDER.WAVE * (0.35 + 0.9 * r()); } return out;
}
// rain: a steady hiss under the ride, by how hard it rains (0..1)
export const rainGain = (rain) => 0.13 * Math.min(1, Math.max(0, rain));

// bird calls (src/birds.js decides when): louder near (inverse distance from REF m), the air dulls far calls
export const CALL = {
  hawk: { vol: 0.15, len: 2.1 },      // a red-tail's scream: a hoarse 'kee-eeer' falling ~3.3 to 2 kHz over 2 s
  raven: { vol: 0.13, len: 0.3 },     // a raven's croak: a rough 'kraa' round 400 Hz, one to three of them
  finch: { vol: 0.06, len: 0.05 },    // flight chirps: quick 5 kHz down-sweeps, three to five
  bell: { vol: 0.07, len: 0.5 },      // a cowbell: a dull clonk of beaten iron, its overtones not in tune
  bleat: { vol: 0.07, len: 0.75 },    // a sheep's 'baa': a low, nasal note that shakes nine times a second
  hidden: { vol: 0.24, len: 0.7 },    // the bell of somebody who hides from you (src/hideseek.js): it has to carry
  cheer: { vol: 0.1, len: 1.7 },      // somebody by the trail: a cowbell shaken hard, and a whoop over it
  bark: { vol: 0.11, len: 0.13 },     // a dog: short, rough and falling; n: how big it is, and how often
  REF: 25,
};
export const callGain = (kind, d) => (CALL[kind] ? CALL[kind].vol * Math.min(1, CALL.REF / Math.max(1, d)) : 0);
export const callCut = (d) => Math.max(1800, 14000 * Math.exp(-Math.max(0, d) / 380));
// other riders' bikes: full loudness within REF m, falling with distance to nothing at FAR; the nearest MAX are heard
// tall spikes hum deeper and louder than low knobs (src/setup.js): [gain, pitch]
export const KNOB_HUM = { all: [1, 1], fast: [0.78, 1.15], mud: [1.3, 0.82] };
export const FRIENDS = { MAX: 2, REF: 5, FAR: 60, TYRE: 0.42, HUB: 0.05, COAST: 5 };   // COAST: m/s over which they mostly freewheel
export const friendGain = (d) => (d >= FRIENDS.FAR ? 0 : Math.min(1, FRIENDS.REF / Math.max(1, d)) * Math.min(1, (FRIENDS.FAR - d) / 20));
export const friendTyre = (r) => (r.air || r.crashed ? 0 : Math.min(1, (r.speed || 0) / 12 + Math.min(1, r.skid || 0) * 0.5) * FRIENDS.TYRE * friendGain(r.d));
export const friendHub = (r) => (r.crashed || !(r.speed > FRIENDS.COAST) ? 0 : FRIENDS.HUB * friendGain(r.d));
// a train: a roar one hears far off, and the wheels' clatter close up
export const TRAIN_HEARD = { FAR: 420, REF: 22, ROAR: 0.42, CLATTER: 0.2 };
export const trainGain = (n) => { if (!n || n.d >= TRAIN_HEARD.FAR) return { roar: 0, clatter: 0 }; const f = Math.min(1, (TRAIN_HEARD.FAR - n.d) / 120), k = Math.min(1, TRAIN_HEARD.REF / Math.max(1, n.d)); return { roar: TRAIN_HEARD.ROAR * k ** 0.8 * f, clatter: TRAIN_HEARD.CLATTER * k * k * f }; };
// how it blows for a crossing: two long, a short and a long one in America, two notes elsewhere: [from, to (s), Hz ...]
export const HORN = { west: [[0, 1.5], [1.9, 3.3], [3.7, 4.1], [4.5, 6.6]], chord: [311, 370, 415, 494, 622], two: [[0, 0.7, 370], [0.75, 1.5, 311]] };
// a car going by: tyres by its speed, an engine you hear only close up
export const CARS_HEARD = { FAR: 90, REF: 7, ROAD: 0.34, HUM: 0.16 };
export const carGain = (c) => { if (!c || c.d >= CARS_HEARD.FAR) return { road: 0, hum: 0 }; const k = Math.min(1, CARS_HEARD.REF / Math.max(1, c.d)) * Math.min(1, (CARS_HEARD.FAR - c.d) / 30); return { road: CARS_HEARD.ROAD * k * Math.min(1, c.v / 14), hum: CARS_HEARD.HUM * k * (0.45 + 0.55 * Math.min(1, c.pull || 0)) }; };
// what a rider's tricks sound like now, from how they stood a frame ago: { play: names, now }
export const HANDS_OFF = 0.35;
export function trickSounds(was, y) {
  const o = y && y.spin, now = { spin: o || null, kind: o ? o.kind : null, out: !!y && Math.max(y.sup, y.noh) > HANDS_OFF }, play = [], w = was || { spin: null, out: false };
  if (!y) return { play, now };                                      // (in a heap: nothing is caught)
  if (w.spin && w.spin !== o) play.push(`caught ${w.kind}`);
  if (o && w.spin !== o) play.push(o.kind);
  if (now.out !== w.out) play.push(now.out ? 'out' : 'back');
  return { play, now };
}

export class Sound {
  constructor() { this.ctx = null; this.on = true; this.level = 0.9; this.asleep = false; this.tick = 0; this.slapT = 0; this.thunkCool = 0; this.oneShots = 0; this.oneShotT = 0; this.mates = []; }
  // a friend is talking (src/net/voice.js): the ride goes quieter under their voice, and comes back when they stop
  duck(on) {
    const v = on ? 0.4 : 0.9; if (v === this.level) return; this.level = v;
    if (this.master && this.on && !this.asleep) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, on ? 0.06 : 0.35);
  }
  wake(on = this.on) {
    this.on = on;
    if (typeof document !== 'undefined' && document.hidden) return;
    this.asleep = false;
    if (!on) { if (this.master) this.master.gain.value = 0; this.idle(); this.suspend(); return; }
    if (this.ctx) { this.resumeCtx(); this.master.gain.value = this.level; return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.build(new AC());
  }
  // every loop there is, silent, on a sound card (or on paper, for a film: src/ears.js)
  build(c) {
    this.ctx = c;
    this.master = c.createGain(); this.master.gain.value = this.level; this.master.connect(c.destination);
    const noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = noise.getChannelData(0);
    let b = 0; for (let i = 0; i < d.length; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 6 + (Math.random() * 2 - 1) * 0.15; }
    // white-ish grit for gravel, rotor hiss and tyre slaps
    const grit = c.createBuffer(1, c.sampleRate, c.sampleRate), e = grit.getChannelData(0);
    for (let i = 0; i < e.length; i++) { const r = Math.random(); e[i] = (Math.random() * 2 - 1) * (r < 0.04 ? 1 : 0.18); }
    const src = (buf, filterType, f, q) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const fl = c.createBiquadFilter(); fl.type = filterType; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(this.master); s.start(); return { fl, g }; };
    const tone = (type, f, filterType, ff, q) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; const fl = c.createBiquadFilter(); fl.type = filterType; fl.frequency.value = ff; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; o.connect(fl).connect(g).connect(this.master); o.start(); return { o, fl, g }; };
    this.wind = src(noise, 'bandpass', 500, 0.6);
    this.tyre = src(noise, 'lowpass', 220, 0.8);
    this.crunch = src(grit, 'bandpass', 2600, 0.9);
    this.skid = src(noise, 'bandpass', 1800, 3);
    this.brake = src(grit, 'bandpass', 4200, 4);
    this.squeal = tone('sine', 2900, 'bandpass', 2900, 8);
    this.hub = tone('square', 120, 'highpass', 1800, 0.7);   // ratchet buzz: a square wave's upper harmonics
    this.rain = src(grit, 'bandpass', 3200, 0.35);
    this.boards = tone('sawtooth', 50, 'bandpass', 330, 1.1);   // (a phone's speaker has nothing below 200 Hz: it is heard by its overtones)
    this.whine = tone('triangle', 500, 'bandpass', 900, 0.8);   // the electric bike's motor (src/emotor.js)
    this.noiseBuf = noise; this.gritBuf = grit; this.mates = []; this.creek = this.chirps = this.motor = this.train = this.room = this.magma = null; this.rung = 0;
  }
  // where the ride sounds (src/space.js heardAt). Built at the first wall or wood there is
  space(s) { if (!this.live() || !this.room && !(s.loud > 0.01 || s.ring > 0.01) || !this.ctx.createConvolver || !this.ctx.createDelay) return; (this.room ||= new Space(this.ctx, this.master)).set(s); }
  // one more bike to listen to: tyres and freewheel, placed left or right. Built when somebody first rides near
  mate() {
    const c = this.ctx, pan = c.createStereoPanner ? c.createStereoPanner() : c.createGain(), n = c.createBufferSource(), nf = c.createBiquadFilter(), ng = c.createGain(), o = c.createOscillator(), of = c.createBiquadFilter(), og = c.createGain();
    n.buffer = this.noiseBuf; n.loop = true; nf.type = 'bandpass'; nf.frequency.value = 400; nf.Q.value = 0.5; ng.gain.value = 0; n.connect(nf).connect(ng).connect(pan); n.start(0, this.mates.length * 0.7);
    o.type = 'square'; o.frequency.value = 200; of.type = 'highpass'; of.frequency.value = 1800; of.Q.value = 0.7; og.gain.value = 0; o.connect(of).connect(og).connect(pan); o.start();
    pan.connect(this.master); return { id: null, pan, tyre: ng, tone: nf, hub: og, buzz: o };
  }
  // riders: nearest first, { id, d (m), pan (-1 left .. 1 right), speed, air, crashed, skid }. Every frame: each loop is on the same
  // lease as your own bike's. A rider keeps their voice while they are near, so nobody's bike jumps across to another's side
  friends(riders) {
    if (!this.live()) return;
    const near = riders.filter((r) => r.d < FRIENDS.FAR).slice(0, FRIENDS.MAX), t = this.ctx.currentTime;
    for (const m of this.mates) if (m.id != null && !near.some((r) => r.id === m.id)) m.id = null;   // (its lease runs out by itself)
    for (const r of near) {
      let m = this.mates.find((x) => x.id === r.id) || this.mates.find((x) => x.id == null);
      if (!m) { if (this.mates.length >= FRIENDS.MAX) continue; this.mates.push(m = this.mate()); }
      const fresh = m.id !== r.id; m.id = r.id; const p = clamp(r.pan || 0, -1, 1) * 0.85;
      if (m.pan.pan) { if (fresh) m.pan.pan.value = p; else m.pan.pan.setTargetAtTime(p, t, 0.06); }
      m.tone.frequency.setTargetAtTime(300 + (r.speed || 0) * 26 + Math.min(1, r.skid || 0) * 900, t, 0.08); m.buzz.frequency.setTargetAtTime(Math.max(BUZZ_HZ, hubRate(r.speed || 0)), t, 0.08);
      this.hold(m.tyre.gain, friendTyre(r)); this.hold(m.hub.gain, friendHub(r));
    }
  }
  // The car that goes by nearest to you: its tyres on the road, brighter the faster, and under it the engine. c: { d (m), pan, v (m/s), pull: 0..1 } or null
  car(c) {
    if (!this.live() || (!c && !this.motor)) return; const x = this.ctx, t = x.currentTime;
    if (!this.motor) {
      const out = x.createStereoPanner ? x.createStereoPanner() : x.createGain(), n = x.createBufferSource(), nf = x.createBiquadFilter(), ng = x.createGain(), o = x.createOscillator(), of = x.createBiquadFilter(), og = x.createGain();
      n.buffer = this.noiseBuf; n.loop = true; nf.type = 'bandpass'; nf.Q.value = 0.4; ng.gain.value = 0; n.connect(nf).connect(ng).connect(out); n.start(0, 0.5); o.type = 'sawtooth'; o.frequency.value = 45; of.type = 'lowpass'; of.frequency.value = 170; og.gain.value = 0; o.connect(of).connect(og).connect(out); o.start(); out.connect(this.master); this.motor = { out, road: ng, tone: nf, hum: og, engine: o };
    }
    const { out, road, tone, hum, engine } = this.motor, g = carGain(c); if (c) { if (out.pan) out.pan.setTargetAtTime(clamp(c.pan || 0, -1, 1) * 0.85, t, 0.08); tone.frequency.setTargetAtTime(420 + c.v * 38, t, 0.1); engine.frequency.setTargetAtTime(34 + (c.v % 6.5) * 5 + c.v * 1.1, t, 0.12); }
    this.hold(road.gain, g.road); this.hold(hum.gain, g.hum);
  }
  // The train nearest to you. n: { d (m), pan, v (m/s) } or null. Built when the first one is near
  rails(n) {
    if (!this.live() || (!n && !this.train)) return; const x = this.ctx, t = x.currentTime;
    if (!this.train) {
      const out = x.createStereoPanner ? x.createStereoPanner() : x.createGain(), band = (buf, f, q, off, type) => { const s = x.createBufferSource(), l = x.createBiquadFilter(), g = x.createGain(); s.buffer = buf; s.loop = true; l.type = type; l.frequency.value = f; l.Q.value = q; g.gain.value = 0; s.connect(l).connect(g).connect(out); s.start(0, off); return g; };
      const roar = band(this.noiseBuf, 260, 0.5, 0.9, 'bandpass'), beat = x.createGain(), clatter = band(this.gritBuf, 1500, 0.9, 0.2, 'bandpass'), o = x.createOscillator(); beat.gain.value = 0; o.type = 'square'; o.frequency.value = 3; o.connect(beat).connect(clatter.gain); o.start(); out.connect(this.master); this.train = { out, roar, clatter, beat, joints: o };
    }
    const { out, roar, clatter, beat, joints } = this.train, g = trainGain(n); if (n) { if (out.pan) out.pan.setTargetAtTime(clamp(n.pan || 0, -1, 1) * 0.8, t, 0.1); joints.frequency.setTargetAtTime(n.v / 6, t, 0.2); }
    this.hold(roar.gain, g.roar); this.hold(clatter.gain, g.clatter); this.hold(beat.gain, g.clatter * 0.8);
  }
  // d: m to the crossing it blows for; west: five horns at once, as in America
  horn(d = 100, pan = 0, west = true) {
    if (!this.shot()) return; const c = this.ctx, t = c.currentTime, g = c.createGain(), l = c.createBiquadFilter(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(), v = 0.2 * Math.min(1, 70 / Math.max(1, d)) ** 0.7 * Math.max(0, 1 - d / 1000); if (p.pan) p.pan.value = clamp(pan, -1, 1) * 0.7;
    l.type = 'lowpass'; l.frequency.value = callCut(d) * 0.3; l.connect(g).connect(p).connect(this.master); const tones = west ? HORN.chord.map((f) => [0, 7, f]) : HORN.two; g.gain.setValueAtTime(west ? 0 : v, t); if (west) for (const [a, b] of HORN.west) { g.gain.setTargetAtTime(v, t + a, 0.05); g.gain.setTargetAtTime(0, t + b, 0.12); }
    for (const [a, b, f] of tones) { const o = c.createOscillator(), q = c.createGain(); o.type = 'sawtooth'; o.frequency.value = f; q.gain.value = west ? 0.3 : 0.8; o.connect(q).connect(l); o.start(t + a); o.stop(t + b); }
  }
  // thunder (src/storm.js thunderOf): loud 0 .. 1, long s, crack 0 .. 1 how near; pan; seed: the same roll for everybody. It rolls in waves, each
  // lower and softer than the one before; close by it begins with a crack. Part of it lies where a phone's speaker still has something to give
  thunder({ loud, long, crack, pan = 0, seed = 1 }) {
    if (!this.shot()) return; const c = this.ctx, t = c.currentTime, out = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); if (p.pan) p.pan.value = clamp(pan, -1, 1) * 0.5; out.gain.value = THUNDER.LOUD * loud; out.connect(p).connect(this.master);
    for (const [f, k, q] of THUNDER.BANDS) {
      const s = c.createBufferSource(), l = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseBuf; s.loop = true; l.type = 'lowpass'; l.Q.value = q; l.frequency.setValueAtTime(f * (1 + crack), t); l.frequency.exponentialRampToValueAtTime(f * 0.45, t + long);
      g.gain.setValueAtTime(0, t); for (const [at, v, soft] of rollOf(seed, long, crack)) g.gain.setTargetAtTime(v * k, t + at, soft); g.gain.setTargetAtTime(0, t + long, 0.35); s.connect(l).connect(g).connect(out); s.start(t, (seed % 97) / 97); s.stop(t + long + 2);
    }
    if (crack > 0.15) { this.burst(0.34 * crack * loud, 2300, 0.5, 0.28); this.burst(0.3 * crack * loud, 900, 0.6, 0.5); }
  }
  // the bell of a crossing whose lamps are on, struck once a call: { d, pan } or null
  bell(b) {
    if (!b || !this.live()) return; const c = this.ctx, t = c.currentTime; if (t < (this.rung || 0) || !this.shot()) return; this.rung = t + 0.42; const g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); if (p.pan) p.pan.value = clamp(b.pan || 0, -1, 1) * 0.8; g.gain.setValueAtTime(0.09 * Math.min(1, 9 / Math.max(1, b.d)), t); g.gain.exponentialRampToValueAtTime(0.0004, t + 0.6); g.connect(p).connect(this.master);
    for (const f of [1180, 2790]) { const o = c.createOscillator(); o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + 0.62); }
  }
  // two notes at once, short: somebody would like to get by
  hoot(d = 5, pan = 0) {
    if (!this.shot()) return; const c = this.ctx, t = c.currentTime, g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(), v = 0.13 * Math.min(1, 8 / Math.max(1, d)); if (p.pan) p.pan.value = clamp(pan, -1, 1) * 0.8;
    g.gain.setValueAtTime(0, t); for (const [a, b] of [[0, 0.13], [0.22, 0.5]]) { g.gain.setTargetAtTime(v, t + a, 0.008); g.gain.setTargetAtTime(0, t + b, 0.02); } g.connect(p).connect(this.master);
    [415, 523].forEach((f) => { const o = c.createOscillator(), l = c.createBiquadFilter(); o.type = 'square'; o.frequency.value = f; l.type = 'lowpass'; l.frequency.value = 1900; o.connect(l).connect(g); o.start(t); o.stop(t + 0.7); });
  }
  // The creek near you: a murmur (a low band of noise that gurgles) and, where it drops, a brighter rush over it, from its own side.
  // b: { loud, rush, pan } (src/ambience.js) or null. Every frame, like the rest; built when the first one is near
  brook(b) {
    if (!this.live() || (!b && !this.creek)) return;
    const c = this.ctx, t = c.currentTime;
    if (!this.creek) {
      const out = c.createStereoPanner ? c.createStereoPanner() : c.createGain(), band = (buf, f, q, off) => { const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl).connect(g).connect(out); s.start(0, off); return { fl, g }; };
      this.creek = { out, low: band(this.noiseBuf, 520, 0.8, 0.3), high: band(this.noiseBuf, 2300, 0.5, 1.1) }; out.connect(this.master);
      // it gurgles: three slow wobbles that never line up, on the murmur's pitch
      for (const [f, by] of [[1.37, 90], [3.1, 70], [7.3, 45]]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.value = by; o.connect(g).connect(this.creek.low.fl.frequency); o.start(); }
    }
    const { out, low, high } = this.creek, v = b ? brookGain(b.loud) : 0;
    if (b && out.pan) out.pan.setTargetAtTime(clamp(b.pan || 0, -1, 1) * 0.8, t, 0.15);
    this.hold(low.g.gain, v); this.hold(high.g.gain, b ? v * (0.25 + 1.1 * b.rush) : 0);
  }
  // crickets in the grass after dark. dark: 0..1. Built the first time it is
  crickets(dark) {
    if (!this.live()) return; const v = cricketGain(dark, this.rainLevel || 0); if (!v && !this.chirps) return;
    if (!this.chirps) {
      const c = this.ctx, d = cricketLoop(c.sampleRate), buf = c.createBuffer(1, d.length, c.sampleRate), s = c.createBufferSource(), g = c.createGain(); buf.getChannelData(0).set(d);
      s.buffer = buf; s.loop = true; g.gain.value = 0; s.connect(g).connect(this.master); s.start(); this.chirps = g;
    }
    this.hold(this.chirps.gain, v);
  }
  // a lake of lava: a deep rumble that comes and goes, and the thick gulps of what wells up in it. b: { loud, pan } (src/ash.js lavaHeard) or null
  lava(b) {
    if (!this.live() || !b && !this.magma) return; const c = this.ctx, t = c.currentTime;
    if (!this.magma) {
      const out = c.createStereoPanner ? c.createStereoPanner() : c.createGain(), band = (type, f, q, off) => { const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseBuf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl).connect(g).connect(out); s.start(0, off); return { fl, g }; };
      this.magma = { out, deep: band('lowpass', 95, 0.9, 0.2), gulp: band('bandpass', 210, 7, 0.9) }; out.connect(this.master);
      for (const [f, by] of [[0.83, 70], [2.3, 55], [5.1, 30]]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.value = by; o.connect(g).connect(this.magma.gulp.fl.frequency); o.start(); }
    }
    const { out, deep, gulp } = this.magma, v = b ? lavaGain(b.loud) : 0; if (b && out.pan) out.pan.setTargetAtTime(clamp(b.pan, -1, 1) * 0.7, t, 0.15);
    this.hold(deep.g.gain, v); this.hold(gulp.g.gain, v * (b ? 0.35 + 0.65 * b.loud : 0));
  }
  // a campfire near you, from its own side. b: { loud, pan } (src/campfire.js) or null
  crackle(b) {
    if (!this.live() || !b && !this.hearth) return; const c = this.ctx;
    if (!this.hearth) {
      const d = crackleLoop(c.sampleRate), buf = c.createBuffer(1, d.length, c.sampleRate), s = c.createBufferSource(), g = c.createGain(), out = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); buf.getChannelData(0).set(d);
      s.buffer = buf; s.loop = true; g.gain.value = 0; s.connect(g).connect(out).connect(this.master); s.start(); this.hearth = { g, out };
    }
    if (b && this.hearth.out.pan) this.hearth.out.pan.setTargetAtTime(clamp(b.pan, -1, 1) * 0.7, c.currentTime, 0.15); this.hold(this.hearth.g.gain, b ? crackleGain(b.loud) : 0);
  }
  // two soft notes: a friend said something
  ping() {
    if (!this.shot()) return;
    const c = this.ctx;
    [784, 1047].forEach((f, i) => { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.08; o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.22); o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.25); });
  }
  live() { return !!this.ctx && this.on && !this.asleep && this.ctx.state === 'running'; }
  // Set a loop's level and renew its lease: it fades to silence unless set again within LEASE seconds.
  hold(p, val) {
    const t = this.ctx.currentTime;
    p.cancelScheduledValues(t);
    p.setTargetAtTime(val, t, 0.08);
    p.setTargetAtTime(0, t + LEASE, 0.06);               // dead man's switch, run by the audio thread
  }
  idle() { if (!this.ctx) return; for (const k of LOOPS) this.hold(this[k].g.gain, 0); for (const m of this.mates) { this.hold(m.tyre.gain, 0); this.hold(m.hub.gain, 0); } if (this.creek) { this.hold(this.creek.low.g.gain, 0); this.hold(this.creek.high.g.gain, 0); } if (this.magma) { this.hold(this.magma.deep.g.gain, 0); this.hold(this.magma.gulp.g.gain, 0); } if (this.chirps) this.hold(this.chirps.gain, 0); if (this.motor) { this.hold(this.motor.road.gain, 0); this.hold(this.motor.hum.gain, 0); } if (this.train) for (const k of ['roar', 'clatter', 'beat']) this.hold(this.train[k].gain, 0); }

  // ---- page lifecycle ----
  suspend() { const c = this.ctx; if (c && c.state === 'running' && c.suspend) c.suspend().catch(() => {}); }
  resumeCtx() { const c = this.ctx; if (c && this.on && !this.asleep && c.state === 'suspended' && c.resume) c.resume().catch(() => {}); }
  sleep() { this.asleep = true; this.idle(); this.suspend(); }
  rouse() { this.asleep = false; this.resumeCtx(); }
  shut() {
    this.asleep = true; this.idle();
    const c = this.ctx; this.ctx = null; this.master = null; this.mates = []; this.creek = this.chirps = this.motor = this.train = this.room = this.magma = null; this.rung = 0;
    if (c && c.state !== 'closed' && c.close) c.close().catch(() => {});
  }
  bindPage(win = window, doc = win.document) {
    const visible = () => !doc.hidden && (!doc.hasFocus || doc.hasFocus());
    doc.addEventListener('visibilitychange', () => { if (doc.hidden) this.sleep(); else if (visible()) this.rouse(); });
    win.addEventListener('blur', () => this.sleep());
    win.addEventListener('focus', () => { if (!doc.hidden) this.rouse(); });
    doc.addEventListener('freeze', () => this.sleep());
    win.addEventListener('pagehide', (e) => { if (e && e.persisted) this.sleep(); else this.shut(); });
    win.addEventListener('beforeunload', () => this.sleep());
    win.addEventListener('pageshow', (e) => { if (e && e.persisted && visible()) this.rouse(); });
    if (doc.hidden) this.asleep = true;
    return this;
  }
  // your own hands and feet over a jump (src/style.js): the swish of what goes round, the clack of catching it, the flap of a
  // jersey stretched out, the hands back on the grips
  tricks(y) {
    const go = trickSounds(this.trick, y); this.trick = go.now; for (const k of go.play) {
      if (k === 'bars') { this.sweep(0.16, 900, 2600, 0.36); this.burst(0.05, 5200, 4, 0.2); }
      if (k === 'tail') { this.sweep(0.2, 420, 1500, 0.52); this.burst(0.04, 3600, 3, 0.34); }
      if (k === 'caught bars') { this.burst(0.3, 1500, 1.4, 0.045); this.thunk(0.25); }
      if (k === 'caught tail') { this.burst(0.34, 950, 1.2, 0.06); this.thunk(0.55); }
      if (k === 'out') { this.sweep(0.12, 700, 420, 0.4); }
      if (k === 'back') { this.burst(0.2, 1300, 1.2, 0.05); this.thunk(0.2); }
    }
  }
  // air being cut: a band of noise that swells and slides from one pitch to another
  sweep(vol, from, to, len) {
    if (!this.shot()) return;
    const c = this.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    s.buffer = this.noiseBuf; fl.type = 'bandpass'; fl.Q.value = 1.1; fl.frequency.setValueAtTime(from, t); fl.frequency.exponentialRampToValueAtTime(to, t + len * 0.55); fl.frequency.exponentialRampToValueAtTime(from, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + len * 0.45); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(fl).connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + len + 0.02);
  }
  // b: the bike; pedal: legs turning the cranks; brake: the lever (0..1) when the bike doesn't report it
  update(dt, b, pedal, brake = 0) {
    if (!this.live()) return;
    const t = this.ctx.currentTime, v = b.speed || 0, ground = b.grounded && !b.crashed, air = !b.grounded && !b.crashed;
    const set = (p, val) => p.setTargetAtTime(val, t, 0.08);
    const wood = ground && !!this.planks, rough = wood ? 0 : b.rough || 0, snow = wood ? 0 : this.snow || 0, loam = Math.max(this.loam || 0, SNOWY.DULL * snow), br = b.brakeOn != null ? b.brakeOn : brake;
    this.oneShotT += dt; if (this.oneShotT > 0.25) { this.oneShotT = 0; this.oneShots = 0; }
    if (b.sty) this.tricks(b.crashed ? null : b.sty);
    // wind
    this.hold(this.wind.g.gain, windGain(v, air) * windLeft(b.tow));   // (quieter behind another rider)
    set(this.wind.fl.frequency, (air ? 520 : 300) + v * (air ? 55 : 40));
    // rain (main sets rainLevel from the weather)
    this.hold(this.rain.g.gain, rainGain(this.rainLevel || 0));
    // tyres: a dirt rumble on the trail, a hollow roar off it, plus grit when it's rough
    const hum = KNOB_HUM[b.tyres] || KNOB_HUM.all;
    this.hold(this.tyre.g.gain, ground ? hum[0] * Math.min(0.55, v * 0.045) * (b.onTrail ? 0.7 : 1.1) * (1 + rough * 0.3) * (wood ? 1 - BOARDS.HUSH : 1) : 0);
    set(this.tyre.fl.frequency, ((b.onTrail ? 160 + v * 10 : 300 + v * 22) + rough * 120) * (1 - LOAM.DEEP * loam) * hum[1]);
    this.hold(this.crunch.g.gain, ground && !wood ? crunchGain(rough, v, b.onTrail, loam) + creakGain(snow, v, b.onTrail) : 0);
    this.hold(this.boards.g.gain, wood ? boardGain(v) : 0); if (wood) set(this.boards.o.frequency, boardRate(v));
    set(this.crunch.fl.frequency, (1900 + v * 60 + rough * 900) * (1 - (1 - SNOWY.LOW) * snow));
    this.hold(this.skid.g.gain, ground ? b.skid * Math.min(1, v / 6) * 0.35 : 0);
    // brakes
    this.hold(this.brake.g.gain, ground ? brakeGain(br, v) : 0);
    set(this.brake.fl.frequency, 3400 + v * 70);
    this.hold(this.squeal.g.gain, ground ? squealGain(br, v) : 0);
    { const [hz, g] = humOf(ground ? b.drive : 0, v, cadence(v)); this.hold(this.whine.g.gain, g); if (g > 0) set(this.whine.o.frequency, hz); }
    // freewheel: clicks at walking pace, a buzz once they blur together; silent while pedalling
    const rate = !pedal && !b.crashed ? hubRate(v) : 0;
    this.hubHz = rate;
    if (rate >= BUZZ_HZ) {
      set(this.hub.o.frequency, rate);
      this.hold(this.hub.g.gain, Math.min(0.07, 0.03 + rate * 0.00012));
      this.tick = 0;
    } else {
      this.hold(this.hub.g.gain, 0);
      if (rate > 0.5) {
        this.tick += dt * rate;
        if (this.tick >= 1) { this.tick -= Math.floor(this.tick); this.click(0.05); }
      } else this.tick = 0;
    }
    // suspension and drivetrain on rough ground
    if (ground) {
      const sv = Math.max(b.suspVF || 0, b.suspVR || 0);
      this.thunkCool -= dt;
      if (sv > 0.7 && this.thunkCool <= 0) { this.thunk(Math.min(1, sv / 2.5)); this.thunkCool = 0.12; }
      this.slapT += dt * slapRate(rough, v, sv);
      if (this.slapT >= 1) { this.slapT = 0; this.chainSlap(0.03 + Math.random() * 0.03); }
    } else this.slapT = 0;
  }
  // one-shots are rate limited: at most 12 per quarter second, whatever the frame rate
  shot() { if (!this.live() || this.oneShots >= 12) return false; this.oneShots++; return true; }
  click(vol) {
    if (!this.shot()) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'square'; o.frequency.value = 3200; g.gain.setValueAtTime(vol, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.015);
    o.connect(g).connect(this.master); o.start(c.currentTime); o.stop(c.currentTime + 0.02);
  }
  // a burst of the grit buffer through a filter: tyre slaps, chain slap, gravel
  burst(vol, f, q, len, type = 'bandpass') {
    if (!this.shot()) return;
    const c = this.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    s.buffer = this.gritBuf; fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(fl).connect(g).connect(this.master); s.start(t, Math.random() * 0.8); s.stop(t + len + 0.02);
  }
  chainSlap(vol = 0.04) { this.burst(vol, 5200, 6, 0.03); }
  // the fork or shock working hard: a soft, damped low knock
  thunk(power = 0.5) {
    if (!this.shot()) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
    o.type = 'sine'; o.frequency.setValueAtTime(85 + power * 30, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.09);
    g.gain.setValueAtTime(0.05 + power * 0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.14);
  }
  // hitting the end of the travel: a hard knock plus a metallic clack
  clunk(power = 1) {
    if (!this.live()) return;
    this.thunk(Math.min(1, 0.6 + power * 0.4));
    this.burst(0.12 + power * 0.1, 900, 2.5, 0.06);
  }
  // the end of a see-saw's plank coming down on the dirt: hollow wood, and the thump under it
  plank(k = 1) { if (k < 0.04) return; this.burst(0.34 * k, 310, 2.2, 0.13); this.burst(0.16 * k, 820, 3, 0.05); this.burst(0.3 * k, 120, 0.8, 0.16, 'lowpass'); }
  thud(power = 1) {
    if (!this.shot()) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(110, c.currentTime); o.frequency.exponentialRampToValueAtTime(40, c.currentTime + 0.18);
    g.gain.setValueAtTime(Math.min(0.9, 0.25 + power * 0.08), c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.25);
    o.connect(g).connect(this.master); o.start(c.currentTime); o.stop(c.currentTime + 0.3);
  }
  // the tyres slapping the dirt on a landing (the thud itself comes from thud())
  slap(impact = 3) { this.burst(Math.min(0.5, 0.08 + impact * 0.035), 1400 + impact * 60, 1.2, 0.09 + Math.min(0.08, impact * 0.008)); }
  // two gloves meeting
  clap() { this.burst(0.5, 1900, 0.9, 0.05); this.burst(0.22, 700, 0.8, 0.09, 'lowpass'); }
  // wheels through a puddle: a slap of water and the hiss of what falls back
  splash(k = 0.5) { this.burst(0.05 + 0.16 * k, 620 + 260 * Math.random(), 0.8, 0.16, 'lowpass'); this.burst(0.02 + 0.05 * k, 3400 + 900 * Math.random(), 0.9, 0.24); }
  // a split: one short pip for the line, one higher if you are up, lower if you are down
  split(good = true) {
    if (!this.live()) return; const c = this.ctx;
    [990, good ? 1480 : 620].forEach((f, i) => { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.13; o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 0.008); g.gain.setValueAtTime(0.05, t + 0.07); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.12); o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.14); });
  }
  // into an air bag: a deep soft thump, and the air that goes out of its seams
  flop(power = 5) {
    if (!this.shot()) return; const c = this.ctx, t = c.currentTime, k = Math.min(1, 0.35 + power * 0.06), o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(74, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.3); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.7 * k, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.42); o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.45);
    const n = Math.floor(c.sampleRate * 0.9), b = this.puff ||= c.createBuffer(1, n, c.sampleRate); if (!this.puffed) { const d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; this.puffed = true; } const s = c.createBufferSource(), f = c.createBiquadFilter(), h = c.createGain(); s.buffer = b; f.type = 'bandpass'; f.Q.value = 0.6; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(260, t + 0.8); h.gain.setValueAtTime(0.0001, t); h.gain.linearRampToValueAtTime(0.16 * k, t + 0.06); h.gain.exponentialRampToValueAtTime(0.001, t + 0.85); s.connect(f).connect(h).connect(this.master); s.start(t); s.stop(t + 0.9);
  }
  chime(good = true) {
    if (!this.live()) return;
    const c = this.ctx;
    (good ? [660, 880, 1320] : [300, 220]).forEach((f, i) => {
      const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.09;
      o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.4);
    });
  }
  // a bird calling d metres away, pan -1 (left) .. 1 (right); n: repeats (raven croaks, finch chirps). false if not played
  call(kind, d, pan = 0, n = 1) {
    if (!CALL[kind] || !this.shot()) return false;
    const c = this.ctx, t = c.currentTime, vol = callGain(kind, d), out = c.createGain(), air = c.createBiquadFilter();
    out.gain.value = 1; air.type = 'lowpass'; air.frequency.value = callCut(d); air.Q.value = 0.5;
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); out.connect(p).connect(air); } else out.connect(air);
    air.connect(this.master);
    const tone = (type, f0, f1, at, len, bp, q, v) => {
      const o = c.createOscillator(), fl = c.createBiquadFilter(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + len);
      fl.type = 'bandpass'; fl.frequency.value = bp; fl.Q.value = q;
      g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(v, at + Math.min(0.12, len * 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      o.connect(fl).connect(g).connect(out); o.start(at); o.stop(at + len + 0.02);
    };
    const rasp = (at, len, f, v) => {
      const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.gritBuf; fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = 3;
      g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(v, at + Math.min(0.1, len * 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      s.connect(fl).connect(g).connect(out); s.start(at, Math.random() * 0.5); s.stop(at + len + 0.02);
    };
    let end = t;
    if (kind === 'hawk') {
      const L = CALL.hawk.len; tone('sawtooth', 3300, 2000, t, L, 2600, 1.4, vol); rasp(t, L, 2800, vol * 0.5); end = t + L;
    } else if (kind === 'raven') {
      for (let i = 0; i < Math.max(1, Math.min(3, n)); i++) { const at = t + i * 0.55, L = CALL.raven.len; tone('sawtooth', 430, 330, at, L, 1100, 1.8, vol); rasp(at, L, 900, vol * 0.6); end = at + L; }
    } else if (kind === 'bell' || kind === 'hidden') {
      // each cow's own bell (n), struck a little harder or softer
      const f = [430, 505, 560, 640, 720][((n % 5) + 5) % 5], L = CALL[kind].len, hit = vol * (0.6 + 0.4 * Math.random());
      for (const [k, v, l] of [[1, 1, 1], [1.52, 0.6, 0.7], [2.71, 0.35, 0.4]]) tone('triangle', f * k, f * k * 0.995, t, L * l, f * k, 1, hit * v); rasp(t, 0.03, 2400, hit * 0.4); end = t + L;
    } else if (kind === 'cheer') {
      const L = CALL.cheer.len, f = [610, 700, 790][n % 3], hits = 11, v = 1 + (n % 7) * 0.09;
      for (let i = 0; i < hits; i++) { const at = t + (i + 0.2 * Math.random()) * L / hits, hit = vol * (i % 2 ? 0.45 : 0.7) * (1 - 0.5 * i / hits); tone('triangle', f, f * 0.996, at, 0.22, f, 1, hit); tone('triangle', f * 1.52, f * 1.51, at, 0.14, f * 1.52, 1, hit * 0.6); }
      // 'wooo': up, held, and down again, a voice's two overtones
      for (const [bp, q, k] of [[520 * v, 3, 1], [1050 * v, 4, 0.4]]) { tone('sawtooth', 260 * v, 470 * v, t + 0.05, 0.32, bp, q, vol * k); tone('sawtooth', 470 * v, 330 * v, t + 0.3, 0.75, bp, q, vol * k); } end = t + L;
    } else if (kind === 'bark') {
      const L = CALL.bark.len, k = 1.5 - 0.17 * (n % 5); for (let i = 0; i < 2 + (n % 3 === 0); i++) { const at = t + i * 0.27 + (i > 1 ? 0.12 : 0); tone('sawtooth', 620 * k, 270 * k, at, L, 780 * k, 1.6, vol); rasp(at, L * 0.8, 1300 * k, vol * 0.7); end = at + L; }
    } else if (kind === 'bleat') {
      const L = CALL.bleat.len, k = 1 + (n % 5) * 0.07, beats = 6; for (let i = 0; i < beats; i++) tone('sawtooth', 330 * k * (1 - i * 0.012), 300 * k * (1 - i * 0.012), t + i * L / beats, L / beats * 0.95, 950, 2.2, vol * (i ? 1 - i * 0.1 : 0.7)); end = t + L;
    } else {
      for (let i = 0; i < Math.max(3, Math.min(5, n)); i++) { const at = t + i * 0.11, L = CALL.finch.len; tone('sine', 5200, 3800, at, L, 4500, 0.8, vol); end = at + L; }
    }
    return end - t;
  }
  // the extra layers for a physics event (main.js plays the base thud itself)
  event(ev) {
    if (!this.live()) return;
    if (ev.type === 'land') this.slap(ev.impact || 0);
    else if (ev.type === 'bottom') this.clunk(Math.min(1, (ev.speed || 0) / 3));
    else if (ev.type === 'rub') this.burst(0.13, 850, 0.7, 0.14);   // jersey on jersey
    else if (ev.type === 'crash') { this.slap(8); this.burst(0.25, 700, 1, 0.35, 'lowpass'); }
  }
}
