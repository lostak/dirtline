// A group of things that stand where they were put: tiles of trees, the far forest. three.js works out anew where every object is each
// frame, and a park has over a thousand of them, half of them tree blocks that aren't even drawn. This group does it when something has been
// added, or when what it is in has moved. Whoever moves a thing inside it says so: group.fresh = true.
import * as THREE from '../vendor/three.module.min.js';

export class Still extends THREE.Group {
  constructor() { super(); this.isStill = true; this.fresh = true; this.under = new Float64Array(16); this.matrixAutoUpdate = false; }
  add(...a) { super.add(...a); this.fresh = true; return this; }
  updateMatrixWorld() {
    const P = this.parent && this.parent.matrixWorld.elements, U = this.under; let same = !this.fresh && !this.matrixWorldNeedsUpdate;
    if (P) for (let i = 0; i < 16; i++) if (U[i] !== P[i]) { U[i] = P[i]; same = false; }
    if (same) return; this.fresh = false; super.updateMatrixWorld(true);
  }
}
