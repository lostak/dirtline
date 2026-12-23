// Taps the browser loses. Chrome makes no click of a tap that comes just after a drag on the view, nor of one made with
// a second finger while the first is on the stick. Both are normal here: look round, then Skip; steer, then Camera.
// So a finger that goes down and comes up on the same button is a tap: when the browser's own click has not come
// shortly after, we click, and if that click then turns up late (a slow frame) it is dropped.

export const TAP = { SLOP: 14, LONG: 500, WAIT: 90, LATE: 1500 };   // px a finger may wander, ms before a tap is a long press, ms to wait for the browser, ms its own click may still come
const BUTTONS = 'button, a[href], summary';

export class Taps {
  constructor(later = (f, ms) => setTimeout(f, ms), now = () => performance.now()) { this.later = later; this.now = now; this.down = new Map(); this.wait = null; this.done = null; }
  press(id, el, x, y, t) { this.done = null; if (el) this.down.set(id, { el, x, y, t }); }
  cancel(id) { this.down.delete(id); }
  // a finger up: click for the browser unless it does so itself
  lift(id, el, x, y, t) {
    const d = this.down.get(id); this.down.delete(id);
    if (!d || d.el !== el || Math.hypot(x - d.x, y - d.y) > TAP.SLOP || t - d.t > TAP.LONG) return false;
    const w = this.wait = { el };
    this.later(() => { if (this.wait !== w) return; this.wait = null; if (el.isConnected === false) return; this.done = { el, at: this.now() }; el.click(); }, TAP.WAIT);
    return true;
  }
  // a click by the browser itself; false: we already made this one
  click(el) {
    const d = this.done;
    if (d && d.el === el && this.now() - d.at < TAP.LATE) { this.done = null; return false; }
    if (this.wait && this.wait.el === el) this.wait = null;
    return true;
  }
}

export function keepTaps(doc) {
  const taps = new Taps(), of = (e) => (e.target.closest ? e.target.closest(BUTTONS) : null), finger = (f) => (e) => { if (e.pointerType === 'touch') f(e); };
  doc.addEventListener('pointerdown', finger((e) => taps.press(e.pointerId, of(e), e.clientX, e.clientY, e.timeStamp)), true);
  doc.addEventListener('pointerup', finger((e) => taps.lift(e.pointerId, of(e), e.clientX, e.clientY, e.timeStamp)), true);
  doc.addEventListener('pointercancel', finger((e) => taps.cancel(e.pointerId)), true);
  doc.addEventListener('click', (e) => { if (e.isTrusted && !taps.click(of(e))) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  return taps;
}
