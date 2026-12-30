// Words a game portal wants kept off the screen (CrazyGames: "chat moderation is required", its terms ask for a word
// filter on names): the names other players bring, and any text that comes with them. Off on the game's own site and in the app; main.js
// turns it on for a portal build. Pure.
// The lists are turned by 13 letters, only so that nobody has to read them here. STRONG counts wherever it stands in a word, WEAK only as a
// whole word (so "Class", "Cockpit" and "Dickens" stay as they are).
const turn = (s) => s.replace(/[a-z]/g, (c) => String.fromCharCode((c.charCodeAt(0) - 84) % 26 + 97));
const STRONG = turn('shpx fuvg phag ovgpu avttre avttn snttbg juber nffubyr qvpxurnq obyybpx pbpxfhpx zbgures wvmm qvyqb cravf intvan cbea uvgyre anmv encvfg crqbcuvy cnrqbcuvy ergneq genaal').split(' ');
const WEAK = new Set(turn('jnax jnaxre gjng gjngf xvxr fcvp puvax ovgpurf fyhg fyhgf onfgneq onfgneqf snt nff nefr pbpx qvpx phz gvg gvgf cvff cevpx chffl encr frk nany nahf ubr xxx pbba tbbx cnxv qlxr xlf spx shx shd fug ogpu avt avtt').split(' '));
const FINE = /scunthorpe|penistone|retardant|shiitake|pushit|therapist|karpenisi|shita|shitsu|shitt[ae]ka/g;   // whole words that hold one of STRONG
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i' };

const plain = (s) => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const letters = (s) => (/[a-z]/i.test(s) ? s : '').toLowerCase().replace(/[0134578@$!]/g, (c) => LEET[c] || c);
const once = (s) => s.replace(/(.)\1+/g, '$1'), twice = (s) => s.replace(/(.)\1{2,}/g, '$1$1');   // fuuuck
/** Whether a name or a line of text holds a word that should not be shown */
export function rude(s) {
  const t = plain(s), words = t.replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9@$!]+/).flatMap((w) => [w, w.replace(/\d+$/, '')]).map(letters);
  if (words.some((w) => WEAK.has(w) || WEAK.has(w.replace(/[^a-z]/g, '')))) return true;
  const spelled = t.split(/\s+/).every((w) => w.length <= 2) ? t.replace(/\s+/g, '') : t;   // f u c k
  return spelled.split(/\s+/).some((w) => {
    const a = twice(letters(w).replace(/[^a-z]/g, '')).replace(FINE, ' '), b = once(a);
    return STRONG.some((x) => a.includes(x) || (once(x) === x && b.includes(x)));
  });
}

/** The same text with such words cut down to their first letter ("S*** Abyss"): a trail's name on the map stays one you can find again */
export const toned = (s) => (rude(s) ? String(s).split(/(\s+)/).map((w) => (rude(w) ? `${w.replace(/^[^A-Za-z]+/, '')[0] || ''}***` : w)).join('') : s);

let on = false;
export const filterWords = (yes) => { on = !!yes; };
export const filtering = () => on;
/** Somebody's name as it may be shown: their own, or `other` if it holds such a word */
export const cleanName = (name, other = 'Player') => (on && rude(name) ? other : name);
/** A name out of the map's data, as it may be shown */
export const cleanMap = (name) => (on && name && !/\bdyke\b/i.test(name) ? toned(name) : name);
/** What came in from another player (a list of them, or a message): names and lines of text cleaned, all else as it is. The same object when nothing had to change */
const SHOWN = new Set(['name', 'by', 'text']);
export function cleanIn(m, other = 'Player', deep = 0) {
  if (!on || !m || typeof m !== 'object' || deep > 5 || ArrayBuffer.isView(m) || m instanceof ArrayBuffer) return m;
  let out = m;
  for (const k of Object.keys(m)) {
    const v = m[k]; let w = v;
    if (typeof v === 'string') { if (SHOWN.has(k) && rude(v)) w = k === 'text' ? '***' : other; } else if (v && typeof v === 'object') w = cleanIn(v, other, deep + 1);
    if (w !== v) { if (out === m) out = Array.isArray(m) ? [...m] : { ...m }; out[k] = w; }
  }
  return out;
}
