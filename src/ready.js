// Graphics programs are built before they are needed. A phone takes 20 to 200 ms for each one, and drawing with one that isn't built stops
// the picture until it is. three.js can build them beforehand (compile), the driver does it on the side (KHR_parallel_shader_compile), and a
// program says when it is done:
//  - the whole scene is built while the loading screen is still up (all),
//  - what isn't in the picture yet (a ghost, the stars, rain) follows while you ride, one in STEP frames, and the loading screen doesn't wait for it,
//  - whatever comes in later (a bridge, the first cars, a creek) waits out of sight until its program is there (look): a few frames at most,
//  - a change in the graphics settings that wants all of them made again (shadows, edge smoothing, Low to High) is made beside the picture you
//    ride in, which stays as it was until the new one is whole (Swap). In one go it stopped the page for seconds, on Windows for half a minute.
// A program is also made for where it draws to: built for the screen, it is no use for the picture that src/post.js finishes. So everything here
// is told the target.

export const READY = { LOAD: 6000, HOLD: 1500, FRESH: 3, STEP: 4, BESIDE: 2, DRAWN: 2, SPARE: 6, GIVEUP: 60000 };   // ms the loading screen waits at most; ms anything is kept out of sight; how many new kinds are started in one frame; one that isn't in the picture is started in so many;
// BESIDE: how many kinds of another picture are started in a frame, DRAWN: how many are tried out in it, at most, SPARE: ms after which that is enough for one frame; GIVEUP: ms after which it is taken as it is

// what else a program depends on, besides the material: how the mesh is made
export const kindOf = (o) => { const g = o.geometry.attributes; return (o.isInstancedMesh ? 1 : 0) | (o.instanceColor ? 2 : 0) | (o.isSkinnedMesh ? 4 : 0) | (o.receiveShadow ? 8 : 0) | (o.morphTargetInfluences ? 16 : 0) | (g.color ? 32 : 0) | (g.uv1 ? 64 : 0) | (g.tangent ? 128 : 0) | (o.isPoints ? 256 : 0) | (o.isLine ? 512 : 0) | (g.normal ? 1024 : 0); };
const drawn = (o) => (o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.material && o.geometry;
// is it in the picture, or will it be at once (userData.soon)?
const shown = (o) => { if (o.userData && o.userData.soon) return true; for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
// is it still there?
const rooted = (o, scene) => { let q = o; while (q.parent) q = q.parent; return q === scene; };
const SEEN = Symbol('seen');
const each = (m, f) => { if (Array.isArray(m)) for (const x of m) f(x); else f(m); };
const firstOf = (known, o) => { let is = false; const k = kindOf(o); each(o.material, (m) => { let s = known.get(m); if (!s) known.set(m, (s = new Set())); if (!s.has(k)) { s.add(k); is = true; } }); return is; };

export class Ready {
  constructor(renderer, now = () => performance.now()) { this.r = renderer; this.now = now; this.known = new WeakMap(); this.held = []; this.later = []; this.frame = this.far = 0; this.late = 0; }
  // the first of its kind? (and from now on it isn't)
  fresh(o) {
    const w = o[SEEN]; if (w && w[0] === o.material && w[1] === o.geometry && w[2] === o.instanceColor && w[3] === this.known) return false; o[SEEN] = [o.material, o.geometry, o.instanceColor, this.known];   // (asked of everything there is, every frame)
    return firstOf(this.known, o);
  }
  // another picture from now on: nothing is known of it, or what a Swap has built. rest: what isn't in it yet, to follow while you ride
  renew(known = new WeakMap(), rest = []) { this.known = known; this.later = rest; }
  // starts the programs of these meshes, as the scene lights them. three.js wants something it can go through
  start(list, scene, camera, target) {
    const r = this.r, was = r.getRenderTarget(); r.setRenderTarget(target);
    try { r.compile({ traverse: (f) => list.forEach(f), traverseVisible() {} }, camera, scene); } finally { r.setRenderTarget(was); }
  }
  built(o) { let ok = true; each(o.material, (m) => { const p = this.r.properties.get(m).currentProgram; if (p && !p.isReady()) ok = false; }); return ok; }
  // everything in these scenes ([[scene, camera, target], ...]); done when all of it is built, or after LOAD ms. said(share): how far it is
  async all(passes, said = () => {}) {
    const list = [], t0 = this.now(); this.later = [];
    for (const [scene, camera, target] of passes) { const L = []; scene.traverse((o) => { if (!drawn(o)) return; if (!shown(o)) this.later.push([o, scene, camera, target]); else if (this.fresh(o)) L.push(o); }); this.start(L, scene, camera, target); list.push(...L); }
    for (;;) { const left = list.filter((o) => !this.built(o)).length; said(1 - left / Math.max(1, list.length)); if (!left || this.now() - t0 > READY.LOAD) return left; await new Promise((ok) => setTimeout(ok, 8)); }
  }
  // Each frame, before it is drawn: newcomers wait out of sight. must(o): what may not be missing (the ground under you)
  look(scene, camera, target, must = () => false) {
    const now = this.now(), list = [];
    if (this.held.length) this.held = this.held.filter((h) => { if (h.go && !this.built(h.o) && now - h.t < READY.HOLD) return true; if (h.go) { h.o.layers.mask = h.mask; return false; } return true; });
    const go = (o) => { if (!o.visible) return; if (o.layers.mask && drawn(o) && this.fresh(o) && !must(o)) { this.held.push({ o, mask: o.layers.mask, t: now, go: false }); o.layers.mask = 0; } for (const c of o.children) go(c); }; go(scene);
    for (const h of this.held) if (!h.go) { h.go = true; h.t = now; list.push(h.o); if (list.length >= READY.FRESH) break; }
    if (list.length) { this.start(list, scene, camera, target); this.late += list.length; }
    // a quiet frame: the next one of those that aren't in the picture. (Should it come into it meanwhile, it waits like any newcomer)
    else if (this.later.length && ++this.frame % READY.STEP === 0) while (this.later.length) {
      const [o, ...on] = this.later.shift(); if (!o.layers.mask || !rooted(o, on[0]) || !this.fresh(o)) continue;   // (no mask: it waits already, and what it had is written down there)
      this.held.push({ o, mask: o.layers.mask, t: now, go: true }); o.layers.mask = 0; this.start([o], ...on); break;
    }
  }
  // The far view has no time to wait out of sight (a hole in the mountains): what comes into it is started before it is turned on, one in STEP
  // frames, and what is in the picture already at once. Each frame, like look
  ahead(scene, camera, target) {
    const list = []; let turn = ++this.far % READY.STEP === 0;
    scene.traverse((o) => { if (drawn(o) && (shown(o) || turn) && this.fresh(o)) { if (!shown(o)) turn = false; list.push(o); } });
    if (list.length) { this.start(list, scene, camera, target); this.late += list.length; }
  }
}
// three.js asks each new program whether it has gone wrong: four questions that the page waits for the graphics driver with, while it has a picture
// to draw. Only asked where somebody reads the answer: on a developer's own machine and in the browser checks
export const asksWhy = (nav, loc) => !!(nav && nav.webdriver) || !!loc && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(loc.hostname || '');

// Another picture of the same scenes (shadows on, into the post pass, four looks a pixel ...) made ready beside the one that is drawn. as(f) runs f with
// the renderer set for the new one; passes(): [[scene, camera, target], ...]. step(), once a frame before the drawing, starts a few programs, and draws one
// thing of each kind whose program is built into the new target, a pixel of it: some drivers finish their work only then. True: nothing is missing any more.
export const TRY = 30;                                             // the layer that such a trial is drawn in: nothing else is in it
export class Swap {
  // shades: the new one has a shadow map and this one has none: what throws a shadow is tried out in it too
  constructor(ready, as, passes, shades = false) { this.ready = ready; this.as = as; this.passes = passes; this.shades = shades; this.known = new WeakMap(); this.todo = []; this.going = []; this.t0 = ready.now(); this.kinds = 0; }
  // what is in the picture now and has no program for the new one (more may have come in since the last look)
  scan() {
    this.rest = [];
    for (const [scene, camera, target] of this.passes()) scene.traverse((o) => { if (o.isLight) { o.layers.enable(TRY); return; } if (!drawn(o)) return; if (!shown(o)) this.rest.push([o, scene, camera, target]); else if (firstOf(this.known, o)) this.todo.push([o, scene, camera, target]); });
    return this.todo.length;
  }
  step() {
    const { ready } = this; if (!this.todo.length && !this.going.length && !this.scan()) return true; if (ready.now() - this.t0 > READY.GIVEUP) return true;
    const isUp = (g) => g.programs.every((p) => !p || p.isReady()), some = this.todo.splice(0, READY.BESIDE), up = []; while (up.length < READY.DRAWN && this.going.length && isUp(this.going[0])) up.push(this.going.shift());
    if (!some.length && !up.length) return false;
    this.as(() => {
      for (const [o, scene, camera, target] of some) { ready.start([o], scene, camera, target); const programs = []; each(o.material, (m) => programs.push(ready.r.properties.get(m).currentProgram)); this.going.push({ o, scene, camera, target, programs }); this.kinds++; }
      // (a browser that builds none on the side does it here: one a frame then)
      const t = ready.now(); while (up.length) { this.draw(up.shift()); if (ready.now() - t > READY.SPARE) break; } this.going.unshift(...up);
    });
    return false;
  }
  // one thing alone, a pixel of it, as the new picture will have it
  draw({ o, scene, camera, target }) {
    if (!rooted(o, scene) || o.userData.untried) return; const r = this.ready.r, was = r.getRenderTarget(), mask = o.layers.mask, cam = camera.layers.mask, cull = o.frustumCulled, auto = scene.matrixWorldAutoUpdate, sun = r.shadowMap.autoUpdate;
    o.layers.set(TRY); camera.layers.set(TRY); o.frustumCulled = false; scene.matrixWorldAutoUpdate = false; r.shadowMap.autoUpdate = sun && this.shades && o.castShadow; if (target) { target.scissorTest = true; target.scissor.set(0, 0, 1, 1); } r.setRenderTarget(target); if (!target) { r.setScissor(0, 0, 1, 1); r.setScissorTest(true); }
    try { r.render(scene, camera); } finally {
      o.layers.mask = mask; camera.layers.mask = cam; o.frustumCulled = cull; scene.matrixWorldAutoUpdate = auto; r.shadowMap.autoUpdate = sun; if (target) { target.scissorTest = false; target.scissor.set(0, 0, target.width, target.height); } else r.setScissorTest(false); r.setRenderTarget(was);
    }
  }
  // the new picture is the one that is drawn from now on
  done() { this.ready.renew(this.known, this.rest || []); }
}
