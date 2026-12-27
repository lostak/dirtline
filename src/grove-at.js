// The featured parks with olive groves or vineyards beside the trails (data/groves/<id>.json, baked by scripts/bake-groves.mjs). Small, so that
// the ones without never load src/grove.js.
const GROVES_AT = new Set(['finale']);
export const grovesAt = (id) => GROVES_AT.has(id);
// an olive tree is a broadleaf tree of the woods grown another way (src/grove.js GROVE.SIZE of it): its leaves' tint (grey-green, silver from
// below), how much wider and lower it is than that, and how much of its trunk is in the ground
export const OLIVE = { TINT: [1.42, 1.32, 1.74], WIDE: 1.42, HIGH: 0.88, SUNK: 1.5 };
