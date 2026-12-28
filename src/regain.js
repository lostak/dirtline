// When the browser takes the graphics away (its graphics process crashed or ran out of memory). After a first crash Chrome gives them back
// within a second or two (webglcontextrestored). After a second one within two minutes it refuses 3D to the whole site for up to two minutes,
// and tells nobody when that is over: a page that only waits stays white for good (Kickline on Bradley's Pixel 10, Dec 28 2026; here just the
// same). So the ride holds still, a note says what is going on, and the page asks again every few seconds and then opens the same spot anew.
export const REGAIN = { GRACE: 3000, EVERY: 4000, BLOCK: 130000, ROW: 180000, KEPT: 600000 };
// ms: for the browser's own way back; between asks; until its refusal must be over; losses that count as in a row; how long the spot is remembered

export function hasGL(doc = globalThis.document) {
  try { const gl = doc.createElement('canvas').getContext('webgl2'); if (!gl || gl.isContextLost()) return false; gl.getExtension('WEBGL_lose_context')?.loseContext(); return true; } catch { return false; }
}

// phone: whose graphics stopped; again: they stop again and again; start: there were none when the page opened
export const BUILDING = { title: 'Getting the picture back', text: 'Almost there.', button: null };   // the browser gave them back, the programs are made again
export function words({ phone = false, waited = 0, again = false, start = false } = {}) {
  const whose = phone ? 'phone' : 'computer';
  if (again) return { title: 'The graphics keep stopping', text: `Your ${whose}'s graphics stopped three times in a few minutes. Close your other tabs and apps, then try again.`, button: 'Try again' };
  if (waited > REGAIN.BLOCK) return { title: 'Still no picture', text: 'Your browser gives Dirtline no 3D graphics. Close the browser completely, open it again and come back.', button: 'Try again' };
  return start ? { title: 'Waiting for the graphics', text: 'Your browser gives Dirtline no 3D graphics right now. Dirtline opens by itself, in two minutes at most.', button: null }
    : { title: 'Getting the picture back', text: `Your ${whose}'s graphics stopped for a moment. This is not your connection. Dirtline opens this spot again by itself, in two minutes at most.`, button: null };
}

// Waits for the graphics. show(words) draws the note (null: takes it away), reload() opens the page anew; back() ends the wait when the browser
// gave them back by itself. A page nobody looks at doesn't ask: browsers keep the graphics from those.
export function regain({ show, reload, phone = false, again = false, start = false, ask = hasGL, hidden = () => globalThis.document?.hidden, later = setTimeout, stop = clearTimeout }) {
  let waited = 0, t = 0, over = false, shown = '';
  const say = () => { const w = words({ phone, waited, again, start }); if (w.title !== shown) { shown = w.title; show(w); } };
  const turn = (ms) => {
    t = later(() => {
      if (over) return; if (hidden()) { turn(REGAIN.EVERY); return; }
      waited += ms; say(); if (again) return;
      if (ask()) { over = true; reload(); } else turn(REGAIN.EVERY);
    }, ms);
  };
  if (start) say();
  turn(start ? REGAIN.EVERY : REGAIN.GRACE);
  return { back() { over = true; stop(t); show(null); }, get over() { return over; } };
}

// the losses in a row, this one with them: the third ends the opening anew
export function lossesOf(prev, now = Date.now()) {
  const list = (Array.isArray(prev) ? prev : []).filter((t) => Number.isFinite(t) && t <= now && now - t < REGAIN.ROW).concat(now); return { list, again: list.length >= 3 };
}
// where you stood, for the page that opens anew: only for the very same link, and only for a while. lower: the graphics it goes on with, if they are other ones
export function standOf(kept, search, now = Date.now()) {
  if (!kept || kept.search !== search || !(now - kept.t >= 0 && now - kept.t < REGAIN.KEPT)) return null;
  const { x, z, yaw } = kept.at || {}; return [x, z, yaw].every(Number.isFinite) ? { at: { x, z, yaw }, lower: kept.lower || null } : null;
}
// The graphics a phone goes on with after the browser refused it any (never after a single loss, never on a computer, nor in place of a mix of the player's own): one step down, on Auto as
// what Auto may pick at most. null: as they are
export function lowerOf(settings, now, phone, stepDown) {
  const to = stepDown(now); if (!phone || to === now || settings.quality === 'custom') return null;
  return settings.quality === 'auto' ? { autoCap: to } : { quality: to };
}

// The Pixel 10's graphics chip (PowerVR): its driver is known to crash while it takes down graphics programs, which is what happens when the last
// material that uses one goes. There they are all kept, and the next ride finds them ready.
export const shyGPU = (name) => /powervr|imagination|\bimg\b/i.test(String(name || ''));
// (one that was never drawn with is gone before a frame could keep it: the driver isn't told)
export function neverDelete(gl) { gl.deleteProgram = () => {}; }
// Called every frame with renderer.info.programs. One user more than there is: three.js never takes the program down, and hands the same one out again
export function keepPrograms(list) {
  let n = 0; if (list) for (let i = list.length - 1; i >= 0 && !list[i].dlKept; i--) { list[i].dlKept = true; list[i].usedTimes++; n++; } return n;
}
