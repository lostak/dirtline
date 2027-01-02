// Game controllers (the browser Gamepad API, "standard" mapping: Xbox / PlayStation / Switch Pro).
// Pure except Pad.poll() and Pad.rumble(), which take the navigator so tests can pass a fake.
//
//   Left stick   steer (and spin in the air) · up/down = nose down/up in the air
//   RT / R2      pedal (analog)            LT / L2   brake (analog)        B / ○  brake
//   A / ✕        hold to load, release to hop                                X / □  whip
//   RB / R1      sprint                    LB / L1   tuck
//   Y / △        camera                    View / Share   replay
export const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
export const STICK_DZ = 0.15;
export const TRIGGER_DZ = 0.06;

// radial-free axis dead zone, rescaled so the output still reaches ±1
export function deadzone(v, dz = STICK_DZ) {
  const a = Math.abs(v);
  if (!(a > dz)) return 0;
  return Math.sign(v) * Math.min(1, (a - dz) / (1 - dz));
}
// fine control near the centre, full lock at the edge (the same curve as the touch pad)
export const curve = (v) => Math.sign(v) * (v * v * 0.6 + Math.abs(v) * 0.4);
export const stick = (v) => curve(deadzone(v));
export const trigger = (v) => deadzone(v, TRIGGER_DZ);

const pressed = (b) => !!b && (typeof b === 'object' ? b.pressed || b.value > 0.5 : b > 0.5);
const value = (b) => (!b ? 0 : typeof b === 'object' ? b.value || (b.pressed ? 1 : 0) : b);

// one controller's state -> the game's input shape (+ the edge-triggered buttons)
export function readPad(gp) {
  const ax = gp.axes || [], bt = gp.buttons || [];
  const dpadX = (pressed(bt[BTN.RIGHT]) ? 1 : 0) - (pressed(bt[BTN.LEFT]) ? 1 : 0);
  const dpadY = (pressed(bt[BTN.UP]) ? 1 : 0) - (pressed(bt[BTN.DOWN]) ? 1 : 0);
  const sx = stick(ax[0] || 0), sy = 0 - stick(ax[1] || 0);    // stick up is -1 on the axis: make up positive
  return {
    steer: Math.abs(sx) >= Math.abs(dpadX) ? sx : dpadX,
    fwd: Math.abs(sy) >= Math.abs(dpadY) ? sy : dpadY,      // in the air: + = nose down
    pedal: trigger(value(bt[BTN.RT])),
    brake: Math.max(trigger(value(bt[BTN.LT])), pressed(bt[BTN.B]) ? 1 : 0),
    hop: pressed(bt[BTN.A]), trick: pressed(bt[BTN.X]), sprint: pressed(bt[BTN.RB]), tuck: pressed(bt[BTN.LB]),
    cam: pressed(bt[BTN.Y]), replay: pressed(bt[BTN.VIEW]),
  };
}

// Several sources at once (keyboard, touch, controller): for each axis the largest push wins,
// buttons are held if any source holds them.
export function merge(...srcs) {
  const out = { steer: 0, fwd: 0, pedal: 0, brake: 0, hop: false, trick: false, sprint: false, tuck: false, cam: false, replay: false };
  for (const s of srcs) {
    if (!s) continue;
    for (const k of ['steer', 'fwd', 'pedal', 'brake']) if (Math.abs(s[k] || 0) > Math.abs(out[k])) out[k] = s[k];
    for (const k of ['hop', 'trick', 'sprint', 'tuck', 'cam', 'replay']) out[k] = out[k] || !!s[k];
  }
  return out;
}

// Press-once buttons: true only on the frame a button goes down.
export class Edges {
  constructor() { this.was = {}; }
  down(name, now) { const fire = now && !this.was[name]; this.was[name] = !!now; return fire; }
}

// How hard to rumble for a physics event, or null. strong = low motor, weak = high motor, ms = length.
export function rumbleFor(ev) {
  if (!ev) return null;
  if (ev.type === 'crash') return { strong: 1, weak: 0.8, ms: 380 };
  if (ev.type === 'bottom') return { strong: 0.55, weak: 0.25, ms: 90 };
  if (ev.type === 'land') {
    const imp = ev.impact || 0;
    if (imp < 2.5) return null;
    const s = Math.min(1, (imp - 2.5) / 8);
    return { strong: +(0.15 + 0.85 * s).toFixed(3), weak: +(0.1 + 0.4 * s).toFixed(3), ms: Math.round(70 + 130 * s) };
  }
  if (ev.type === 'rub') return { strong: 0.12, weak: 0.35, ms: 70 };
  if (ev.type === 'launch' || ev.type === 'hop') return { strong: 0, weak: 0.18, ms: 40 };
  return null;
}
// phones buzz only for the big ones (a hard landing or a crash): their motor has one strength
export function phoneBuzz(ev) {
  const r = rumbleFor(ev);
  return r && r.strong >= 0.5 ? Math.round(r.ms * 0.6) : 0;
}

// The trail in your hands: what the ground does to the bike this moment, or null (in the air there is nothing to feel, and that is how you know).
// strong: the blows its springs take; weak: the grain of the ground, a tyre that slides, boards; left: the brake lever, which chatters when the wheel locks
// (only controllers with motors in their triggers have that). b: the bike (src/bike.js), wood: on boards
export const TRAIL = { LEAST: 1, BLOW: [0.38, 1.9], STRONG: 0.5, GRAIN: 0.26, FAST: 14, SLIDE: 0.4, WOOD: 0.16, LEVER: [0.1, 0.6], EVERY: 90, LONG: 120, JUMP: 0.18, FAINT: 0.035, IDLE: 10000, TICK: [0.5, 170, 7, 11] };
const c01 = (v) => (v > 0 ? Math.min(1, v) : 0);
export function trailFeel(b, wood = false) {
  const T = TRAIL, v = b.speed || 0; if (!b.grounded || b.crashed || v < T.LEAST) return null;
  const blow = c01((Math.max(Math.abs(b.suspVF || 0), Math.abs(b.suspVR || 0)) - T.BLOW[0]) / (T.BLOW[1] - T.BLOW[0])), slide = c01(b.skid) * Math.min(1, v / 6), on = c01(b.brakeOn);
  return { blow, strong: T.STRONG * blow, weak: c01(T.GRAIN * (wood ? 0 : c01(b.rough)) * Math.min(1, v / T.FAST) + T.SLIDE * slide + (wood ? T.WOOD : 0)), left: on * (T.LEVER[0] * Math.min(1, v / T.FAST) + T.LEVER[1] * slide) };
}

export class Pad {
  constructor(nav = typeof navigator !== 'undefined' ? navigator : null) { this.nav = nav; this.edges = new Edges(); this.index = -1; this.used = -Infinity; this.busy = this.sent = this.ticked = -Infinity; this.most = null; this.last = 0; }
  // Once a frame, now in ms: f from trailFeel, or null. What was strongest since the last time is played every EVERY ms, a sudden blow at once; a landing
  // is never cut short by it, nor does a controller lying on the table buzz. Without one, a phone ticks at the blows. -> what was played: 'pad', 'phone' or null
  trail(f, now, phone = null) {
    const T = TRAIL; if (!f) { this.most = null; this.last = 0; return null; }
    if (now - this.used > T.IDLE) { if (!phone || f.blow < T.TICK[0] || now - this.ticked < T.TICK[1] || now < this.busy) return null; this.ticked = now; try { phone(Math.round(T.TICK[2] + T.TICK[3] * f.blow)); } catch { return null; } return 'phone'; }
    const m = this.most ||= { strong: 0, weak: 0, left: 0 }; for (const k in m) m[k] = Math.max(m[k], f[k]);
    if (now < this.busy || now - this.sent < T.EVERY && m.strong < this.last + T.JUMP) return null;
    this.most = null; this.last = m.strong; if (Math.max(m.strong, m.weak, m.left) < T.FAINT) return null;
    const gp = this.current(), act = gp && gp.vibrationActuator; if (!act || !act.playEffect) return null; this.sent = now;
    const r = (v) => Math.round(v * 1000) / 1000, o = { duration: T.LONG, strongMagnitude: r(m.strong), weakMagnitude: r(m.weak) }, kind = act.effects && [...act.effects].includes('trigger-rumble') ? 'trigger-rumble' : 'dual-rumble';
    if (kind === 'trigger-rumble') { o.leftTrigger = r(m.left); o.rightTrigger = 0; }
    try { const p = act.playEffect(kind, o); if (p && p.catch) p.catch(() => {}); } catch { return null; } return 'pad';
  }
  // the controller in use: the first connected standard-mapped pad (any pad if none is standard)
  current() {
    let list = [];
    try { list = this.nav && this.nav.getGamepads ? [...this.nav.getGamepads()].filter(Boolean) : []; } catch { /* blocked by permissions policy */ }
    const gp = list.find((g) => g.connected !== false && g.mapping === 'standard') || list.find((g) => g.connected !== false);
    this.index = gp ? gp.index : -1;
    return gp || null;
  }
  // -> { ...readPad, camPress, replayPress } or null without a controller
  poll() {
    const gp = this.current();
    if (!gp) { this.edges.down('cam', false); this.edges.down('replay', false); return null; }
    const s = readPad(gp); if (s.hop || s.trick || s.sprint || s.tuck || s.cam || s.replay || s.steer || s.fwd || s.pedal || s.brake) this.used = typeof performance !== 'undefined' ? performance.now() : 0;
    s.camPress = this.edges.down('cam', s.cam);
    s.replayPress = this.edges.down('replay', s.replay);
    return s;
  }
  rumble(r, now = typeof performance !== 'undefined' ? performance.now() : 0) {
    if (!r) return false; this.busy = now + r.ms;
    const gp = this.current(), act = gp && gp.vibrationActuator;
    if (!act || !act.playEffect) return false;
    try { const p = act.playEffect('dual-rumble', { duration: r.ms, strongMagnitude: r.strong, weakMagnitude: r.weak }); if (p && p.catch) p.catch(() => {}); } catch { return false; }
    return true;
  }
}
