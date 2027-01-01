// What is open, as classes on the body, for the rules that move one thing because another is up. A rule such as body:has(#result:not(.hide)) says
// the same, but with one of them the browser works out the styles of the whole page again at every change of it: each new number on the clock.
export const SHOWN = {
  'is-result': [['#result', (e) => !e.classList.contains('hide')]],
  'is-hud': [['#hud', (e) => !e.classList.contains('hide')]],
  'is-panel': [['.panel', (e) => !e.classList.contains('hide')]],
  'is-pop': [['#notePop', (e) => !e.classList.contains('hide')], ['#chatPop', (e) => !e.classList.contains('hide')]],
  'is-best': [['#pop', (e) => e.classList.contains('best') && e.classList.contains('on')]],
};
// keeps them right from now on: what changes is seen before the next picture is drawn
export function watchShown(doc = document, Watch = globalThis.MutationObserver) {
  const all = Object.entries(SHOWN).map(([name, L]) => ({ name, L: L.flatMap(([q, on]) => [...doc.querySelectorAll(q)].map((e) => ({ e, on }))), now: null }));
  const look = () => { for (const a of all) { const now = a.L.some(({ e, on }) => on(e)); if (now !== a.now) doc.body.classList.toggle(a.name, a.now = now); } }; look();
  const w = new Watch(look); for (const e of new Set(all.flatMap((a) => a.L.map((o) => o.e)))) w.observe(e, { attributes: true, attributeFilter: ['class'] }); return w;
}
