// Breath in the cold: where snow lies, a rider's breath hangs in front of their chin for a moment, slowly at rest and
// quickly at speed. Yours and that of friends close by, worked out on every phone for itself. The rhythm is pure (tested).
export const BREATH = {
  REST: 3.4, HARD: 1.5, FAST: 11,   // s from one breath to the next standing still, and flat out (at FAST m/s)
  OUT: 0.38, PUFFS: 8,              // the share of it breathing out, and the puffs that makes
  FAR: 45, COLD: 0.5,               // m: nobody sees it further off; how much snow has to lie
  CHIN: [-0.09, 0.17], AWAY: 0.9, ALONG: 0.55,   // m below and before the middle of the head; m/s out of the mouth; the share of the rider's own speed it keeps
};
// how it looks, for src/fx.js Dust: small, pale, rising
export const STEAM = { color: '#f4f8ff', grav: -0.22, life: 0.8, up: 0.15, size: 0.55, tight: 0.05, pure: true };
export const breathEvery = (speed) => BREATH.REST + (BREATH.HARD - BREATH.REST) * Math.min(1, Math.max(0, speed) / BREATH.FAST);
// u.breath: how far through a breath they are, 0 .. 1. Answers how many puffs come out in these dt seconds
export function breathe(u, speed, dt) {
  const a = u.breath || 0, b = a + Math.min(dt, 0.5) / breathEvery(speed), n = (v) => Math.floor(v) * BREATH.PUFFS + Math.min(BREATH.PUFFS, Math.floor((v % 1) / BREATH.OUT * BREATH.PUFFS));
  u.breath = b % 1; return n(b) - n(a);
}
// a rider's breath into `air` (a Dust). at: the middle of the head { x, y, z }, only asked for when there is a puff
export function steam(air, u, at, yaw, speed, dt, snow) {
  if (!(snow > BREATH.COLD)) return 0;
  const n = breathe(u, speed, dt); if (!n) return 0;
  const p = at(), fx = -Math.sin(yaw), fz = -Math.cos(yaw), v = speed * BREATH.ALONG + BREATH.AWAY;
  air.emit(p.x + fx * BREATH.CHIN[1], p.y + BREATH.CHIN[0] - 0.1, p.z + fz * BREATH.CHIN[1], n, 0.12, 1, 1.9, fx * v, fz * v); air.alive = 1.5;
  return n;
}
