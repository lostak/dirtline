// is this trail (its id) one that somebody drew (src/drawn.js)?
export const isDrawn = (id) => /^way\/drawn-/.test(id);
