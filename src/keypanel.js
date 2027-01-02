// Settings, Controls, Your keys: everything you do with a key, and a button to give it another one. Press the button, then the key. What a key does
// already changes places with it, so nothing is ever left without one, and a key the browser or Windows keeps for itself is refused with the reason.
import { ACTIONS } from './ownkeys.js';
const WHAT = Object.fromEntries(ACTIONS.map(([id, , what]) => [id, what.split(' · ')[0].toLowerCase()]));
const cap = (t) => t[0].toUpperCase() + t.slice(1);
export class KeyPanel {
  // keys: OwnKeys; changed(): keep and tell
  constructor(root, keys, changed) {
    this.root = root; this.keys = keys; this.changed = changed; this.wait = null; this.says = ''; this.no = false;
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.all) { keys.reset(); this.tell('All keys are the usual ones again.'); this.wait = null; changed(); return; }
      this.wait = this.wait === b.dataset.id ? null : b.dataset.id; this.tell(this.wait ? `Press the key for: ${WHAT[this.wait]}. Esc leaves it as it is.` : ''); this.draw();
    });
    // before anything else hears it: the key you press here is a choice and no command
    addEventListener('keydown', (e) => { if (this.wait && !this.root.classList.contains('hide') && this.root.offsetParent) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) this.take(e); } }, true);
    addEventListener('keyup', (e) => { if (e.code === this.taken) { this.taken = null; e.preventDefault(); e.stopImmediatePropagation(); } }, true);   // (letting go of Space would press the button again)
  }
  tell(t, no = false) { this.says = t; this.no = no; }
  take(e) {
    const id = this.wait, k = this.keys; this.taken = e.code; if (!e.shiftKey || e.code === 'ShiftLeft') k.learn(e.code, e.key);
    if (e.code === 'Escape') { this.wait = null; this.tell(''); this.draw(); return; }
    const r = k.bind(id, e.code); if (r.why) { this.tell(`${k.name(e.code)} ${r.why}. Press another one.`, true); this.draw(); return; }
    this.wait = null; this.tell(r.swapped ? `${cap(WHAT[id])} is ${k.name(k.of(id))} now, and ${WHAT[r.swapped]} took ${k.name(k.of(r.swapped))}.` : `${cap(WHAT[id])} is ${k.name(k.of(id))} now.`); this.changed();
  }
  draw() {
    if (this.root.classList.contains('hide')) { this.wait = null; this.says = ''; return; } const at = this.root.contains(document.activeElement) && document.activeElement.dataset.id, el = (t, o = {}) => Object.assign(document.createElement(t), o);
    const p = el('p', { textContent: this.says || 'Press a button, then the key you want. The arrows, Esc and 1 to 6 stay what they are.', className: this.no ? 'no' : '' }); p.setAttribute('role', 'status');
    this.root.replaceChildren(p, ...ACTIONS.map(([id, usual, what]) => { const r = el('div', { className: 'kp' }), b = el('button', { type: 'button', textContent: this.wait === id ? 'Press a key' : this.keys.name(this.keys.of(id)), className: `${this.keys.of(id) !== usual ? 'own' : ''}${this.wait === id ? ' on' : ''}` }); b.dataset.id = id; b.setAttribute('aria-label', `${what}: ${this.keys.name(this.keys.of(id))}. Change`); r.append(el('span', { textContent: what }), b); return r; }));
    if (this.keys.changed) { const b = el('button', { type: 'button', className: 'btn sm', textContent: 'Back to the usual keys' }); b.dataset.all = '1'; b.style.marginTop = '10px'; this.root.append(b); }
    if (at) { const b = this.root.querySelector(`[data-id="${at}"]`); if (b) b.focus({ preventScroll: true }); }
  }
}
