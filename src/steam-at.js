// The featured parks with steam vents, hot springs and geysers beside the trails (data/steam/<id>.json, baked by scripts/bake-steam.mjs).
// Small, so that the ones without never load src/steam.js.
const STEAM_AT = new Set(['rotorua']);
export const steamAt = (id) => STEAM_AT.has(id);
