// Keys of your own, and their names the way your keyboard prints them. The game goes by the usual keys throughout (main.js asks for 'KeyJ' when it
// means pump or trick); this stands at the door and says which of them you meant. Whatever tells you to press a key is said with yours (src/controls.js).
// A key is a place on the keyboard, not a letter: the W of an English one is where a French one has its Z, so that is what a rider in France reads.
import { takenBy } from './keys.js';
import { MAKES } from './padmenu.js';
// [id, the usual key, what it does]. A replay, the garage and the map go by the same ones: F takes a photo there, R films
export const ACTIONS = [
  ['pedal', 'KeyW', 'Pedal'], ['brake', 'KeyS', 'Brake'], ['left', 'KeyA', 'Steer left'], ['right', 'KeyD', 'Steer right'], ['hop', 'Space', 'Hop'], ['trick', 'KeyJ', 'Pump and tricks'],
  ['sprint', 'ShiftLeft', 'Sprint'], ['tuck', 'KeyF', 'Tuck · photo in a replay'], ['again', 'KeyZ', 'Once more'], ['restart', 'KeyR', 'Restart run · film a replay'], ['onward', 'KeyO', 'Next trail, after a run'], ['lift', 'KeyE', 'Ride the lift'],
  ['cam', 'KeyC', 'Camera'], ['replay', 'KeyV', 'Replay'], ['trails', 'KeyT', 'Trails and lifts'], ['map', 'KeyM', 'Trail map'], ['riders', 'KeyP', 'Riders'], ['me', 'KeyB', 'Rider progress'],
  ['hand', 'KeyG', 'Hand up'], ['mark', 'KeyX', 'Mark a jump'], ['ball', 'KeyQ', 'Snowball'], ['mute', 'KeyN', 'Microphone'],
];
const USUAL = new Map(ACTIONS.map(([id, code]) => [id, code])), ID = new Map(ACTIONS.map(([id, code]) => [code, id]));
// keys with a meaning of their own in the game, whatever you choose
const FIXED = [[/^Escape$/, 'always leads back'], [/^Arrow/, 'always steers, pedals and brakes'], [/^Digit[1-6]$/, 'is for the quick chat'], [/^F\d+$/, 'is for the browser and the frame rate'], [/^(Enter|NumpadEnter)$/, 'presses the button that is lit'], [/^(Page|Home|End)/, 'scrolls']];
const FREE = /^(Key[A-Z]|Space|ShiftLeft|Digit[7-90]|Numpad(\d|Add|Subtract|Multiply|Divide|Decimal)|Comma|Period|Semicolon|Backslash|IntlBackslash|BracketLeft|BracketRight|Minus|Equal)$/;
// why a key cannot be had, or null when it can
export const whyNot = (code) => takenBy(code) || (FIXED.find(([r]) => r.test(code)) || [])[1] || (FREE.test(code) ? null : 'means something to the browser');

// names: how a key is called where there is nothing better to go by
const PLAIN = { Space: 'Space', ShiftLeft: 'Left Shift', Comma: ',', Period: '.', Semicolon: ';', Backslash: '\\', IntlBackslash: '<', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .' };
const plain = (c) => PLAIN[c] || c.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
const PRINTS = /^(Key|Comma|Period|Semicolon|Backslash|IntlBackslash|Bracket|Minus|Equal)/, LATIN = /^[!-~à-öø-ÿ]$/;   // (a Greek or Russian board has the Latin letters on it as well)

// with a controller in your hands: what does the same there ('' where a menu does)
const ON_PAD = { KeyW: 'RT', KeyS: 'LT', KeyA: '←', KeyD: '→', Space: 'A', KeyJ: 'X', ShiftLeft: 'RB', KeyF: 'LB', KeyC: 'Y', KeyV: 'VIEW', KeyT: 'MENU', KeyE: 'D-pad ↑', KeyZ: 'D-pad ↓', KeyG: 'D-pad ←', KeyR: 'D-pad →', KeyX: 'L stick', KeyQ: 'R stick' };

export class OwnKeys {
  // saved: { id: code } of the ones that are not the usual
  constructor(saved = {}) { this.pad = ''; this.layout = new Map(); this.set(saved); }
  set(saved) {
    this.own = new Map(); const held = new Set();
    for (const [id, usual] of USUAL) { const c = saved && saved[id]; if (typeof c === 'string' && c !== usual && !whyNot(c) && !held.has(c)) { this.own.set(id, c); held.add(c); } }
    // (a list that was tampered with, or an old one: no key may do two things, so one that is wanted twice goes back)
    for (let again = true; again;) { again = false; const seen = new Map(); for (const [id] of USUAL) { const c = this.of(id); if (seen.has(c)) { this.own.delete(this.own.has(id) ? id : seen.get(c)); again = true; break; } seen.set(c, id); } }
    this.index();
  }
  index() { this.means = new Map([...USUAL].map(([id, usual]) => [this.of(id), usual])); }
  of(id) { return this.own.get(id) || USUAL.get(id); }
  get changed() { return this.own.size > 0; }
  save() { return Object.fromEntries(this.own); }
  // the usual key that pressing this one stands for; '' for one that was given away and has nothing to do now
  game(code) { return this.means.get(code) || (ID.has(code) ? '' : code); }
  // -> { why } when it cannot be had, else { swapped: the id that took the old key instead, or null }
  bind(id, code) {
    const why = whyNot(code); if (why) return { why }; const was = this.of(id); if (was === code) return { swapped: null };
    const other = ACTIONS.map((a) => a[0]).find((o) => o !== id && this.of(o) === code) || null, put = (i, c) => (c === USUAL.get(i) ? this.own.delete(i) : this.own.set(i, c));
    put(id, code); if (other) put(other, was); this.index(); return { swapped: other };
  }
  reset() { this.own.clear(); this.index(); }
  // what the keyboard prints there. usual: a name as the game's texts have it ('J', 'Left Shift'): yours for it
  name(code) { const p = PRINTS.test(code) && this.layout.get(code); return p || plain(code); }
  // (pad: the make of the controller that is in use, '' without one: src/padmenu.js MAKES)
  button(name) { return (MAKES[this.pad] || MAKES.xbox)[name] || name; }
  label(usual) { if (usual.startsWith('pad ')) return this.button(usual.slice(4)); const c = usual === 'Space' ? usual : usual === 'Left Shift' || usual === 'Shift' ? 'ShiftLeft' : /^[A-Z]$/.test(usual) ? 'Key' + usual : ''; const id = ID.get(c); if (id && this.pad) return ON_PAD[c] ? this.button(ON_PAD[c]) : ''; return id ? this.name(this.of(id)) : usual; }
  // the layout: from the browser where it tells (Chrome, Edge), and from each key as it is pressed. -> true when a name changed
  learn(code, key) {
    if (!PRINTS.test(code) || typeof key !== 'string' || !LATIN.test(key)) return false; const k = key === 'ß' ? key : key.toUpperCase(); if (this.name(code) === k) return false;
    this.layout.set(code, k); return true;
  }
  async ask(nav = globalThis.navigator) { try { const m = await nav.keyboard.getLayoutMap(); let n = 0; for (const [c, k] of m) if (this.learn(c, k)) n++; return n > 0; } catch { return false; } }   // (not in a frame of another site, nor in Firefox and Safari)
}
export const mine = new OwnKeys();
