import { mine } from './ownkeys.js';
// What the game tells you to press, said the way your device works: keys and mouse at a keyboard, the pad, the round
// buttons and your fingers on a phone. Bradley, Dec 25 2026: "time over time I see things on mobile being like use w to
// move forwards", and "Just adjust it, don't stop it, and make it applicable to mobile". So every tip exists in both ways,
// and none is left out on a phone. RULE: a new tip, toast, help line or loading line that names a control goes in here with
// both wordings; tests/controls.accuracy.test.js reads this file and the sources, tests/browser/phone.smoke.mjs the screens.

// A key is written {J}, by its usual name: what is said is the one you have for it, as your keyboard prints it (src/ownkeys.js).
export const keyed = (t) => String(t).replace(/\{([^}]+)\}/g, (_, k) => mine.label(k));
// the same in a line that is drawn with its keys: <kbd>J</kbd>
export const keyedHTML = (t) => String(t).replace(/<kbd>([^<]+)<\/kbd>/g, (_, k) => `<kbd data-key="${k}">${safe(mine.label(k))}</kbd>`);
// with a controller in use: the phone's words, whose buttons do the same, with its names for them; or words of its own, the third
const onPad = (t) => t.replace(/\bHOP\b/g, '{pad A}').replace(/\b(PUMP|TRICK)\b/g, '{pad X}').replace(/\bBRAKE\b/g, '{pad LT}').replace(/\bTUCK\b/g, '{pad LB}').replace(/(?<!\{)\b([Pp])ad\b(?! [A-Z])/g, (_, p) => (p === 'P' ? 'Left stick' : 'left stick')).replace(/\b([Tt])ap\b/g, (_, t) => (t === 'T' ? 'Press' : 'press'));
const inWords = (s, touch) => keyed(mine.pad && (s[2] || !/drag|pinch|finger|draw|phone/i.test(s[1])) ? s[2] ?? onPad(s[1]) : s[touch ? 1 : 0]);   // (what only a mouse or a finger can do is said for those)
// the tricks and the tutorial: { key, touch, pad? }, drawn with their keys
export const worded = (o, touch) => (mine.pad ? keyed(o.pad ?? onPad(o.touch)) : touch ? o.touch : keyedHTML(o.key));
// [keyboard and mouse, phone, controller where that needs words of its own]
const SAY = {
  pick: ['Pick a featured park, any ski area pin, or zoom in anywhere and click to ride the trails there.', 'Pick a featured park, any ski area pin, or pinch in anywhere and tap to ride the trails there.', 'Pick a featured park or any ski area pin. The right stick turns the globe, {pad LT} and {pad RT} zoom, {pad X} takes the place under the cross.'],
  nearNone: ['No mapped bike parks within 400 km. Zoom in anywhere near you and click the map to ride the trails there.', 'No mapped bike parks within 400 km. Pinch in anywhere near you and tap the map to ride the trails there.', 'No mapped bike parks within 400 km. Bring any place under the cross with the right stick and press {pad X} to ride the trails there.'],
  runOff: ['Run off. Press {R} to start it again.', 'Run off. Start it again from Trails.', 'Run off. Hold the D-pad right to start it again.'],
  offCourse: ['The run timer stopped. Press {R} to try again.', 'The run timer stopped. Pick it in Trails to try again.', 'The run timer stopped. Hold the D-pad right to try again.'],
  mapNorth: ['Drag to rotate the map, click to face north', 'Drag to turn the map, tap to face north'],
  noRoom: ['No room to stand there. Click somewhere more open.', 'No room to stand there. Tap somewhere more open.', 'No room to stand there. Pick somewhere more open.'],
  liftTop: ['Top of the lift. Press {T} for the trails from here.', 'Top of the lift. Tap the mountain button for the trails from here.', 'Top of the lift. {pad MENU} has the trails from here.'],
  replayLook: ['Drag to look around · scroll to zoom', 'Drag to look around · pinch to zoom'],
  trailMap: ['Click anywhere to go there. Drag to move, scroll to zoom.', 'Tap anywhere to go there. Drag to move, pinch to zoom.', 'The right stick moves the map, {pad LT} and {pad RT} zoom, {pad X} picks the spot in the middle.'],
  trailMapPast: ['That is past the edge of the riding area. Click inside the dashed line.', 'That is past the edge of the riding area. Tap inside the dashed line.', 'That is past the edge of the riding area. Pick a spot inside the dashed line.'],
  drawHow: ['Hold the mouse button and draw a line down the mountain. The right button moves the map, scroll to zoom.', 'Draw a line down the mountain with one finger. Two fingers move the map and zoom.'],
  drawPiece: ['Click the line to put it there. Drag one to move it, click it to take it off.', 'Tap the line to put it there. Drag one to move it, tap it to take it off.'],
  drawMore: ['Drag on from either end to make it longer.', 'Draw on from either end to make it longer.'],
  voiceOn: ['Voice is on. Press {N} or click the microphone to mute.', 'Voice is on. Tap the microphone to mute.'],
  garage: ['{W}{A}{S}{D} walk · drag to look · click kit to fit it · PgUp/PgDn next wall', 'Flick for the next wall · drag to spin your bike · tap kit to try it on', 'Left stick from one thing to the next · {pad A} picks it'],
  garageShot: ['Drag to orbit · scroll to zoom', 'Drag to orbit · pinch to zoom'],
  shopWall: ['click a wall to shop it', 'tap a wall to shop it', 'pick a wall to shop it'],
  fitIt: ['Click to fit it', 'Tap to fit it', 'Press {pad A} to fit it'],
  lockedGear: ['Locked gear unlocks with achievements and rider levels. Click a locked one to see how.', 'Locked gear unlocks with achievements and rider levels. Tap a locked one to see how.', 'Locked gear unlocks with achievements and rider levels. Pick a locked one to see how.'],
  tiltOn: ['Steering by tilt is for phones.', 'Turn your phone like handlebars to steer.'],
  tiltNone: ['Steering by tilt is for phones.', 'This phone does not say how it is held here. Allow motion access for the browser and try again.'],
  frameRate: ['FPS, 1% low, CPU time and draw calls (F3)', 'FPS, 1% low, CPU time and draw calls'],
};
export const SAID_IDS = Object.keys(SAY);
export const say = (id, touch) => { const s = SAY[id]; if (!s) throw new Error(`controls.js has no "${id}"`); return inWords(s, touch); };

// the line on the loading screen: one of these, each in both ways
const BOTH = (t) => [t, t];
export const TIPS = [
  ['Pump the suspension: hold {Space} as you roll up a jump lip and let go at the top for extra pop.', 'Pump the suspension: hold HOP as you roll up a jump lip and let go at the top for extra pop.'],
  ['Match the landing: in the air, {W} tips the nose down and {S} lifts it.', 'Match the landing: in the air, pad up tips the nose down and pad down lifts it.'],
  BOTH('Bike trails carry more speed than grass. Stay on the dirt.'),
  ['Ride a lift with {E} when you are at the bottom station.', 'Ride a lift from its bottom station: roll up and tap Ride lift.', 'Ride a lift from its bottom station: roll up and press the D-pad up.'],
  ['Whip with {J} in the air, but straighten out before you touch down.', 'Whip with TRICK in the air, but straighten out before you touch down.'],
  ['Tap {J} in the air for a barspin, with {A} or {D} held for a tailwhip. All the tricks are in the Rider panel.', 'Tap TRICK in the air for a barspin, with the pad to one side for a tailwhip. All the tricks are in the Rider panel.'],
  ['Manual: hold {J} and pull back with {S} to lift the front wheel, then keep it balanced. Jumps and manuals in one go count for more.', 'Manual: hold PUMP and pull the pad down to lift the front wheel, then keep it balanced. Jumps and manuals in one go count for more.'],
  BOTH('Brake hard with the bars turned to slide the rear round a tight corner.'),
  BOTH('Ripples before a tight corner are braking bumps: brake before them, or keep to the smooth edge of the trail.'),
  ['Time lost on a trail? The card after a timed run shows where and why, and Practise takes you back to just that place.', 'Time lost on a trail? The card after a timed run shows where and why, and Practise takes you back to just that place.'],
  ['Nose pivot round a hairpin: slow down, hold {S} with {A} or {D}, then hold {Space}. The back wheel comes up and the bike swings round.', 'Nose pivot round a hairpin: slow down, pad down and to one side, then hold HOP. The back wheel comes up and the bike swings round.'],
  ['Pump for free speed: hold {J} as you drop into a dip or a berm, let go as the ground rises. Berms hold far more speed than flat turns.', 'Pump for free speed: hold PUMP as you drop into a dip or a berm, let go as the ground rises. Berms hold far more speed than flat turns.'],
  BOTH('Ride close behind somebody: there is less wind in their slipstream, so you go faster. Pull out and pass.'),
  BOTH('Trees hurt. Shortcuts through the forest end in the dirt.'),
];
export const tip = (i, touch) => inWords(TIPS[i % TIPS.length], touch);

// Settings > Controls. [what you press, what it does]; a part in [square brackets] is drawn as a key.
export const KEY_ROWS = [
  ['{W} / ↑', 'Pedal · in the air: nose down (let go of it first)'],
  ['{S} / ↓', 'Brake (with {A}/{D}: slide the rear round) · in the air: nose up'],
  ['{A} {D} / ← →', 'Steer · in the air: spin'],
  ['{Space}', 'Hold to load, release to hop (time it on jump lips) · slow, with [{S}] and [{A}] or [{D}]: a nose pivot, round a hairpin on the front wheel'],
  ['{J}', 'On the ground: pump (hold into dips and compressions, let go over bumps) · in the air: whip (let go before you land) · with [{S}]: a manual, front wheel up, balanced with [{S}] and [{W}]'],
  ['{Left Shift}', 'Sprint · [{F}] tuck'],   // (not the right one, and no Ctrl: src/keys.js TAKEN)
  ['{E}', 'Ride the lift'],
  ['{T}', 'Trails and lifts · [{M}] trail map (click a point to teleport there) · [{P}] riders · [{B}] rider progress · [{R}] restart run'],
  ['{C}', 'Camera · [Esc] map · [F3] frame rate'],
  ['{N}', 'Mute or unmute your microphone (private crews, once voice is on)'],
  ['{G}', 'Put a hand up: side by side with a friend who does the same, that is a high five'],
  ['{Q}', 'Throw a snowball, where snow lies: at whoever rides near you, or straight ahead'],
  ['{X}', 'Mark the jump ahead (or where you stand) for the riders with you · on the trail map: hold a spot'],
  ['Draw a trail', 'On the trail map: hold the mouse button and draw a line down the hill, then ride it or send it to a friend. The right button moves the map'],
  ['1 – 6', 'Quick chat to riders nearby: Follow me · Wait up · Race you down? · Nice line! · Lift? · Watch this'],
  ['{Z}', 'After a jump or a crash: once more, from a few seconds before it'],
  ['{O}', 'On the card after a run: on to the next trail · [{R}] the same one again'],
  ['{V}', 'Replay the last 30 s (or your run, from its result) · in a replay: [{Space}] pause, [← →] skip, [{C}] camera, [{F}] photo, [{R}] film it: a video of your best trick or your run, tall or wide, with sound. Friends who rode near you are in it: pick a name to follow that rider'],
];
export const TOUCH_ROWS = [
  ['Pad up', 'Pedal, all the way up to sprint · in the air: nose down (let go of it first)'],
  ['Pad down', 'Brake (with the pad to one side: slide the rear round) · in the air: nose up'],
  ['Pad left / right', 'Steer · in the air: spin'],
  ['Tilt', 'Steer by turning the phone like handlebars: switch it on in Settings'],
  ['HOP', 'Hold to load, let go to hop (time it on jump lips) · slow, with the pad down and to one side: a nose pivot, round a hairpin on the front wheel'],
  ['PUMP', 'On the ground: hold into dips and compressions, let go over bumps · with the pad down: a manual, front wheel up, balanced with the pad'],
  ['TRICK', 'The same button in the air: tap for a barspin, hold for a whip (let go before you land)'],
  ['BRAKE', 'Brake without letting go of the steering'],
  ['TUCK', 'Hold to tuck for speed'],
  ['Again', 'Comes up after a jump or a crash: once more, from a few seconds before it'],
  ['Ride lift', 'Comes up at a lift\'s bottom station · on the way up, drag the view to look around'],
  ['Small map', 'Tap it for the trail map, then a point to teleport there · hold a spot to mark it for friends'],
  ['Draw a trail', 'On the trail map: draw a line down the hill with one finger, then ride it or send it to a friend. Two fingers move the map'],
  ['Buttons at the top', 'Trails and lifts (start a run again from there) · rider progress · riders · camera · replay and photo · share · settings · back to the map. While you ride they fold behind the three dots'],
  ['Speech bubble', 'There while friends are near: quick chat, a hand up for a high five, or mark the jump ahead'],
  ['Snowball', 'There where snow lies and somebody rides near: tap to throw one at them'],
  ['Microphone', 'Mute or unmute (private crews, once voice is on)'],
  ['In a replay', 'Drag to look around, pinch to zoom, slide the bar to skip. Friends who rode near you are in it: tap a name to follow that rider'],
];
// a controller: always listed at a keyboard, on a phone once one is connected to it
export const PAD_ROWS = [
  ['{pad RT} / {pad LT}', 'Pedal and brake, as hard as you pull · [{pad B}] brakes too'],
  ['Left stick', 'Steer · in the air: spin, nose up and down'],
  ['{pad A}', 'Hold to load, let go to hop'],
  ['{pad X}', 'On the ground: pump, with the left stick down a manual · in the air: tap for a barspin, hold for a whip'],
  ['{pad RB} / {pad LB}', 'Sprint · tuck'],
  ['{pad Y} / {pad VIEW}', 'Camera · replay (in it: [{pad A}] pause, D-pad skip, [{pad X}] photo, [{pad MENU}] film)'],
  ['Right stick', 'Look round, and behind you · on a map: move it'],
  ['D-pad', 'Up: ride the lift, or whatever else is offered · down: once more · left: a hand up · right, held: restart the run'],
  ['{pad MENU}', 'Trails, map, riders, progress and settings: [{pad LB}] and [{pad RB}] go from one to the next · with a result on the screen: its buttons'],
  ['In a menu', 'D-pad or left stick from button to button, [{pad A}] presses it, [{pad B}] goes back · on a map: [{pad X}] picks the spot in the middle, [{pad LT}] and [{pad RT}] zoom'],
  ['Stick presses', 'Left: mark the jump ahead for friends · right: throw a snowball'],
];
// voice: false where there is none (src/portal.js)
export const helpRows = (touch, pad = !touch, { voice = true } = {}) => [...(touch ? TOUCH_ROWS : KEY_ROWS).filter((r) => voice || !/voice is on/.test(r[1])), ...(pad ? PAD_ROWS : [])];
const safe = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const said = (t) => safe(t).replace(/\[([^\]]+)\]/g, '<kbd>$1</kbd>').replace(/\{([^}]+)\}/g, (_, k) => safe(mine.label(k)));   // (the keys last: yours can be a bracket)
export const helpHTML = (touch, pad, site) => helpRows(touch, pad, site).map(([k, v]) => `<kbd>${said(k)}</kbd><span>${said(v)}</span>`).join('');

// a button's title names its key at the end, "Camera (C)": a phone has no such key
export const HOTKEY = / \((?:[A-Z]|Esc|Space|Shift|Enter|F\d+)\)/g;
export const titled = (t, touch) => String(t).replace(HOTKEY, (m) => { const k = !touch || mine.pad ? mine.label(m.slice(2, -1)) : ''; return k ? ` (${k})` : ''; });

// Everything that is written into index.html, said for this device: before anything shows, and again when you have changed a key.
export function dress(doc, touch) {
  for (const e of doc.querySelectorAll('[data-say]')) e.textContent = say(e.dataset.say, touch);
  for (const e of doc.querySelectorAll('[title]')) { const t = (e.dataset.title ??= e.title.match(HOTKEY) ? e.title : ''); if (t) e.title = titled(t, touch); }
  for (const e of doc.querySelectorAll('button kbd,kbd[data-key]')) { const k = mine.label(e.dataset.key ??= e.textContent); e.textContent = k; e.hidden = !k; }
}
