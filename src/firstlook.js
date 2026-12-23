// The first look at the land: until a ground tile's own photo is in, it wears its part of a coarse one that covers sixteen
// tiles at once (four to nine small pictures for all the ground you ride). So hills come in with their woods and meadows on
// them and get sharper, instead of standing there in one plain colour with a square edge.
import * as THREE from '../vendor/three.module.min.js';

export const LOOK = {
  // the photo's zoom. Not coarser: up to 11 the pictures are another satellite's, in other colours (Killington is green
  // there, and brown with snow from 12 on)
  ZOOM: 12,
  BACK: 26,        // when the backdrop's come: after the sharp photos round you (15, 25), before its own (40)
  SIZE: 256,       // px of one picture
};
// the picture tile (z, tx, ty) wears a part of: { z, x, y, at: [u, v], share }. Land coarser than the photo has one to itself
export function partOf(z, tx, ty) {
  if (z <= LOOK.ZOOM) return { z, x: tx, y: ty, at: [0, 0], share: 1 };
  const n = 2 ** (z - LOOK.ZOOM); return { z: LOOK.ZOOM, x: Math.floor(tx / n), y: Math.floor(ty / n), at: [(tx % n) / n, (ty % n) / n], share: 1 / n };
}

// load(z, x, y, wanted) -> Promise of a texture or null; wear(user, texture): the user's ground shows it from now on (and
// disposes of it when it takes another). A user: { z, tx, ty }, one per ground tile: `want` when the tile is first asked
// for, `stands` when its ground is there to wear something, `done` when its own photo is on or it is gone.
export class FirstLook {
  constructor(load, wear) { this.load = load; this.wear = wear; this.pics = new Map(); this.users = new Map(); }
  want(u) {
    if (!this.users.has(u)) this.users.set(u, { p: partOf(u.z, u.tx, u.ty), on: false, stands: false });
    const { p } = this.users.get(u), key = `${p.z}/${p.x}/${p.y}`; let pic = this.pics.get(key);
    if (!pic) {
      this.pics.set(key, (pic = { tex: null, users: new Set() })); const mine = pic;
      this.load(p.z, p.x, p.y, () => mine.users.size > 0).then((tex) => {
        if (!tex) { if (this.pics.get(key) === mine) this.pics.delete(key); for (const w of mine.users) { const s = this.users.get(w); if (s && s.again) { s.again = false; this.want(w); } } return; }
        if (!mine.users.size) { this.drop(tex); return; }
        mine.tex = tex; for (const w of mine.users) this.show(w, mine);
      });
    }
    pic.users.add(u); this.show(u, pic); return pic;
  }
  // its ground is there. (A picture that couldn't be had before any heights were in, because of snow, is asked for once more)
  stands(u) { const pic = this.want(u), s = this.users.get(u); s.stands = s.again = true; this.show(u, pic); }
  show(u, pic) {
    const s = this.users.get(u); if (!pic.tex || !s || !s.stands || s.on) return;
    s.on = true; const t = pic.tex.clone(); t.offset.set(...s.p.at); t.repeat.set(s.p.share, s.p.share); t.needsUpdate = true;
    this.wear(u, t);
  }
  done(u) {
    if (!this.users.delete(u)) return;
    for (const [key, pic] of this.pics) if (pic.users.delete(u) && !pic.users.size) { this.pics.delete(key); if (pic.tex) this.drop(pic.tex); }
  }
  drop(tex) { tex.dispose(); const b = tex.image; if (b && b.close) b.close(); }
  clear() { for (const u of [...this.users.keys()]) this.done(u); }
}
