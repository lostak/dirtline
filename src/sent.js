// The first n items of instanced attributes are new: only those go to the graphics chip. What is laid out round the rider has room for
// all of it, and a third of that is in view: sent whole, the grass alone was 3 MB a frame.
export function sent(n, ...attrs) {
  if (n > 0) for (const a of attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }   // (none: a length of 0 would mean all of it)
}
