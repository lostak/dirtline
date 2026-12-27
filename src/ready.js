// Graphics programs are built before they are needed. A phone takes 20 to 200 ms for each one, and drawing with one that isn't built stops
// the picture until it is. three.js can build them beforehand (compile), the driver does it on the side (KHR_parallel_shader_compile), and a
// program says when it is done:
//  - the whole scene is built while the loading screen is still up (all),
//  - what isn't in the picture yet (a ghost, the stars, rain) follows while you ride, one in STEP frames, and the loading screen doesn't wait for it,
//  - whatever comes in later (a bridge, the first cars, a creek) waits out of sight until its program is there (look): a few frames at most.
// A program is also made for where it draws to: built for the screen, it is no use for the picture that src/post.js finishes. So everything here
// is told the target.

export const READY = { LOAD: 6000, HOLD: 1500, FRESH: 3, STEP: 4 };   // ms the loading screen waits at most; ms anything is kept out of sight; how many new kinds are started in one frame; one that isn't in the picture is started in so many

// what else a program depends on, besides the material: how the mesh is made
export const kindOf = (o) => { const g = o.geometry.attributes; return (o.isInstancedMesh ? 1 : 0) | (o.instanceColor ? 2 : 0) | (o.isSkinnedMesh ? 4 : 0) | (o.receiveShadow ? 8 : 0) | (o.morphTargetInfluences ? 16 : 0) | (g.color ? 32 : 0) | (g.uv1 ? 64 : 0) | (g.tangent ? 128 : 0) | (o.isPoints ? 256 : 0) | (o.isLine ? 512 : 0) | (g.normal ? 1024 : 0); };
const drawn = (o) => (o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.material && o.geometry;
// is it in the picture, or will it be at once (userData.soon)?
const shown = (o) => { if (o.userData && o.userData.soon) return true; for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
// is it still there?
const rooted = (o, scene) => { let q = o; while (q.parent) q = q.parent; return q === scene; };
const SEEN = Symbol('seen');
const each = (m, f) => { if (Array.isArray(m)) for (const x of m) f(x); else f(m); };

export class Ready {
  constructor(renderer, now = () => performance.now()) { this.r = renderer; this.now = now; this.known = new WeakMap(); this.held = []; this.later = []; this.frame = 0; this.late = 0; }
  // the first of its kind? (and from now on it isn't)
  fresh(o) {
    const w = o[SEEN]; if (w && w[0] === o.material && w[1] === o.geometry && w[2] === o.instanceColor) return false; o[SEEN] = [o.material, o.geometry, o.instanceColor];   // (asked of everything there is, every frame)
    let is = false; const k = kindOf(o); each(o.material, (m) => { let s = this.known.get(m); if (!s) this.known.set(m, (s = new Set())); if (!s.has(k)) { s.add(k); is = true; } }); return is;
  }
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
}
