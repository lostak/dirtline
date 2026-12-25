// Who is under the helmet: skin, hair, shorts, goggle lens, socks and what is printed on the jersey. Everybody picks theirs in the
// garage (src/garage.js); the riders of a race and the ones met on a trail have one from their number. It is six digits, one for
// each part, so a friend's phone needs nothing more. '' or anything it can't read is the first of each.

const S = (name, color) => ({ name, color });
export const YOU = {
  skin: { name: 'Skin', all: [S('Tan', '#bc937a'), S('Fair', '#e6bda2'), S('Light', '#d4a47f'), S('Brown', '#93613f'), S('Deep', '#663f29'), S('Dark', '#432a1e')] },
  hair: { name: 'Hair', all: [S('Short', null), S('Long, black', '#17130f'), S('Long, brown', '#4a2e1c'), S('Long, blond', '#c49a57'), S('Long, red', '#8f3a18'), S('Long, silver', '#a9a9ab')] },
  print: { name: 'Jersey print', all: [S('Chevrons'), S('Hoops'), S('Sash'), S('Halves'), S('Plain'), S('Fade')] },
  shorts: { name: 'Shorts', all: [S('Charcoal', '#2f343d'), S('Olive', '#474d33'), S('Sand', '#7d6a4e'), S('Navy', '#22375c'), S('Brick', '#6e2b26'), S('Stone', '#767a80')] },
  lens: { name: 'Goggles', all: [S('Amber', '#ff9f1c'), S('Ice', '#4fb4ff'), S('Fire', '#ff3d2e'), S('Smoke', '#2b2f36'), S('Green', '#35d08a'), S('Violet', '#a06bff')] },
  socks: { name: 'Socks', all: [S('White', '#cccccb'), S('Black', '#1f2126'), S('Red', '#b8322a'), S('Blue', '#2d5fb8'), S('Yellow', '#d9ad2b'), S('Green', '#3c8a58')] },
};
export const PARTS = Object.keys(YOU);
// '204115' or anything at all -> { skin: 2, hair: 0, print: 4, ... }
export const person = (code) => { const c = typeof code === 'string' ? code : ''; return Object.fromEntries(PARTS.map((k, i) => { const n = c.charCodeAt(i) - 48; return [k, n >= 0 && n < YOU[k].all.length ? n : 0]; })); };
export const codeOf = (p) => PARTS.map((k) => p[k]).join('');
export const cleanYou = (code) => codeOf(person(code));
export const withPart = (code, part, n) => (YOU[part] && YOU[part].all[n] ? codeOf({ ...person(code), [part]: n }) : cleanYou(code));
export const draw = (rnd = Math.random) => codeOf(Object.fromEntries(PARTS.map((k) => { const n = YOU[k].all.length; return [k, k === 'hair' && rnd() < 0.5 ? 0 : Math.min(n - 1, Math.floor(rnd() * n))]; })));
// a rider's number -> theirs, on every phone
export function numbered(n) { let a = (n * 2654435761 + 97) >>> 0; return draw(() => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }); }
