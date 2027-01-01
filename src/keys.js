// Standard desktop shortcuts next to the game keys (Bradley, Dec 18 2026: "standard hotkeys and
// right-click Cut/Copy/Paste in every app"). Pure: main.js wires it to the window.
// - Typing in a text field never fires a game key; Ctrl/Cmd/Alt combos are left to the browser
//   (copy, cut, paste, select all, undo, redo, right-click menu all work natively).
// - Esc closes dialogs (also from inside a field), Enter in a single-line field presses its button,
//   Ctrl+F jumps to the area search (or the trail filter while riding), F5 / Ctrl+R refresh the page's data without a reload.

// Keys the browser or Windows keeps for itself, so the game gives them nothing to do (Bradley, Jan 1 2027: "make sure they are actually usable and not
// overridden"). tests/keys.test.js reads every key the game listens to out of its source and holds it against this
export const TAKEN = [
  [/^Control/, 'together with the key that pedals it closes the tab, with others it opens one, and no page can stop that'],
  [/^Alt/, 'opens the browser\'s menu, and with the arrows it leaves the page'],
  [/^(Meta|OS)/, 'the Windows key'],
  [/^ShiftRight$/, 'held for eight seconds Windows asks about Filter Keys, in the middle of a sprint'],
  [/^(Tab|CapsLock|NumLock|ScrollLock|PrintScreen|Insert|Backquote|ContextMenu)$/, 'moves the focus, or means something everywhere else'],
  [/^F(1|4|6|7|8|9|10|11|12)$/, 'the browser\'s help, address bar, menu, full screen and tools'],
];
export const takenBy = (code) => (TAKEN.find(([r]) => r.test(code)) || [])[1] || null;
const SHIFT = new Set(['ShiftLeft', 'ShiftRight']);
const TEXT_TYPES = new Set(['', 'text', 'search', 'email', 'url', 'tel', 'password', 'number']);

export function isTextField(el) {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = (el.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  return TEXT_TYPES.has(String(el.type || '').toLowerCase());
}

export function isEditing(el) {
  if (!el) return false;
  const tag = (el.tagName || '').toUpperCase();
  return isTextField(el) || tag === 'INPUT';
}

// What a keydown should do. ctx = { view: 'globe' | 'play', modal: bool }.
// Returns { act, prevent } where act is one of:
//   'close'   Esc: close the open dialog (blur the field first)
//   'search'  Ctrl+F: focus the park/city search
//   'refresh' F5 / Ctrl+R: refresh data in place
//   'submit'  Enter in a single-line field: press the button next to it
//   'text'    a key for the text field / browser: do nothing
//   'held'    a key held with Ctrl/Cmd/Alt: counts for steering/pedalling, fires no action
//   'game'    hand the key to the game
export function route(e, ctx = {}) {
  const mod = !!(e.ctrlKey || e.metaKey);
  const k = e.code || '';
  const key = e.key || '';
  if (key === 'F5' || k === 'F5' || (mod && !e.shiftKey && (k === 'KeyR' || key.toLowerCase() === 'r'))) return { act: 'refresh', prevent: true };
  if (mod && (k === 'KeyF' || key.toLowerCase() === 'f')) {
    return { act: 'search', prevent: true };
  }
  if (key === 'Escape' || k === 'Escape') return { act: 'close', prevent: false, field: isEditing(e.target) };
  if (isEditing(e.target)) {
    const tag = (e.target.tagName || '').toUpperCase();
    if ((key === 'Enter' || k === 'Enter' || k === 'NumpadEnter') && tag === 'INPUT' && isTextField(e.target) && !mod && !e.shiftKey) return { act: 'submit', prevent: true };
    return { act: 'text', prevent: false };
  }
  // keys held with Ctrl/Cmd/Alt still steer the bike (a hand that rests on one of them loses nothing), but one-shot game actions
  // never fire with them (Ctrl+C is copy, not the camera). Shift is a game key like any other
  if (SHIFT.has(k) && !mod && !e.altKey) return { act: 'game', prevent: false };
  if (mod || e.altKey) return { act: 'held', prevent: false };
  return { act: 'game', prevent: false };
}

// Enter in a field: submit its form, else press the button right after it (Crew code -> Join crew).
// A field with no button of its own (trail filter, rider name) just keeps its live value.
export function submitFor(input) {
  if (!input || input.readOnly) return false;
  if (input.form) { if (input.form.requestSubmit) input.form.requestSubmit(); else input.form.submit(); return true; }
  const btn = input.nextElementSibling;
  if (btn && String(btn.tagName).toUpperCase() === 'BUTTON' && !btn.disabled) { btn.click(); return true; }
  return false;
}

// Right-click: keep the browser's Cut/Copy/Paste menu on text fields and selected text, block it on the 3D view while riding.
// selectedText = text selected inside the clicked element ('' when none).
export function allowMenu(target, selectedText, riding) {
  if (!riding) return true;
  if (isEditing(target)) return true;
  return !!(selectedText && String(selectedText).trim());
}
