// What there is to do, alone or with whoever rides here: the tiles of the Riders panel, in three tabs. Each says in one line what it is, and, when it
// can't be had right now, why not (a phone shows no tooltips, and a grey button alone tells nobody what it waits for). Pure but for Doings.
export const TABS = [['race', 'Race'], ['play', 'Play'], ['put', 'Set up']];
// id, tab, name, one line, the long version, its picture (24 x 24, drawn with a line)
export const DOINGS = [
  ['crewGroupGo', 'race', 'Group run', 'One gate for everybody', 'The gate drops for everybody at the same moment, and the result card has the table', 'M4 21V5h16v16M4 10h16M8 5v5M12 5v5M16 5v5M9 21l3-5 3 5'],
  ['crewFair', 'race', 'Fair start', 'Slowest drops first, you meet at the finish', 'Who takes longest down this trail drops first, the others as much later as they are faster: you meet at the finish, and the first one over the line wins', 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 2M9.5 2h5M18.5 5.5l1.5 1.5'],
  ['crewDash', 'race', 'Race to a spot', 'Any line you like, first there wins', 'Somewhere on the mountain is the finish. No course: any line you like, and the first one there wins. Put a mark on the map to choose the spot. With friends, or against a time to beat', 'M12 21.5s7-6.7 7-12a7 7 0 1 0-14 0c0 5.3 7 12 7 12zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'],
  ['crewSlalom', 'race', 'Dual slalom', 'Side by side through the gates', 'Side by side through the gates, down an open slope near you. Two runs, courses swapped, lowest total wins. With friends, or against the game\'s rider', 'M6 3v18M6 4l5 2.5L6 9M18 3v18M18 12l-5 2.5 5 2.5'],
  ['crewEnduro', 'race', 'Enduro', 'Three trails, lowest total wins', 'Three trails, one after the other: the lowest total time wins', 'M3 8l3-4 3 4zM9.5 14l3-4 3 4zM15 20l3-4 3 4zM7 11l2 2M13.5 17l2 2'],
  ['crewRelay', 'race', 'Relay', 'One baton, a leg for each of you', 'One trail in legs: the baton goes from rider to rider while both are rolling. Two or three ride as one team against the medals, four or more as two teams', 'M4.5 16.5l12-12 3 3-12 12zM8 13l3 3M13 8l3 3'],
  ['crewNight', 'play', 'Game night', 'Five games in a row, one table of points', 'Five games one after the other, called for you: points for every place, one table, and a winner at the end. About twenty minutes, for two to eight riders', 'M19.5 14.5A8.5 8.5 0 1 1 9.5 4.5a7 7 0 0 0 10 10zM17 2.5l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z'],
  ['crewFox', 'play', 'Foxtail', 'Keep the tail the longest', 'One rider wears the fox\'s tail. Ride up close and it is yours. Whoever keeps it longest in two minutes wins', 'M4 4l4.5 3h7L20 4v8l-8 9-8-9zM9 12v.01M15 12v.01M11 17h2'],
  ['crewHide', 'play', 'Hide and seek', 'Only a bell gives you away', 'One rider shuts their eyes for forty seconds while the others ride off and hide. No names, nothing on the map: only a bell now and then. Who is found helps to look', 'M6.5 17c1-1.5 1-3 1-6a4.5 4.5 0 0 1 9 0c0 3 0 4.5 1 6zM10 20a2 2 0 0 0 4 0M12 3.5v3'],
  ['crewBike', 'play', 'B-I-K-E', 'Match the trick or take a letter', 'One lands a trick, the others match it or take a letter', 'M4 7h16v10H4zM8 7v10M12 7v10M16 7v10'],
  ['crewJam', 'play', 'Trick jam', 'Your best three tricks in 90 s', '90 seconds, your best three tricks count. With friends, or against your own best', 'M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2-5.6-3-5.6 3 1.2-6.2L3 9.5l6.3-.8z'],
  ['crewShow', 'play', 'Slopestyle', 'Seven jumps, scored out of 100', 'Seven big jumps down the nearest open slope, a trick off each, and judges who score it out of 100. Two runs, the better one counts. With friends, or against your own best', 'M2 20c6 0 7.5-4.5 8.5-11h2v11zM16 20l6-7v7zM15 6c1.5-1.5 3-1.5 4.5 0'],
  ['crewBag', 'put', 'Air bag', 'Try any trick, land soft', 'A kicker and a soft landing on the nearest open slope: try any trick, falls don\'t hurt. On your own, or for everybody who rides with you', 'M3 14c0-3 1.5-4 4-4h10c2.5 0 4 1 4 4v2c0 3-1.5 4-4 4H7c-2.5 0-4-1-4-4zM9 10v10M15 10v10M12 2v5M9.5 4.5L12 7l2.5-2.5'],
  ['crewPump', 'put', 'Pump track', 'Laps without pedalling', 'A loop of rollers and banked turns on the nearest flat ground: laps without a turn of the pedals. On your own, or chase each other round it', 'M7 8a4 4 0 0 0 0 8c4.5 0 5.5-8 10-8a4 4 0 0 1 0 8c-4.5 0-5.5-8-10-8z'],
  ['crewFire', 'put', 'Campfire', 'Your friends see where to meet', 'Somewhere to meet: it burns for ten minutes, and your friends see where', 'M12 2.5c1 4 5 5.5 5 9.5a5 5 0 0 1-10 0c0-2 1-3 2-4 .5 1.5 1.2 2 2 2 0-3-.5-5 1-7.5zM5 21.5l14-3M5 18.5l14 3'],
  ['crewPhoto', 'put', 'Group photo', 'The same picture for all of you', 'Three, two, one: everybody near you gets the same picture of you all', 'M4 8h4l1.5-2.5h5L16 8h4v11H4zM12 16.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  ['crewNote', 'put', 'Trail note', 'A sign for who comes after you', 'A small sign beside the trail for the friends who come after you, today or another day', 'M5 4h14v9H5zM12 13v8.5M8 7.5h8M8 10h5'],
];
const BY = new Map(DOINGS.map((d) => [d[0], d])), esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const tabOf = (id) => BY.get(id)[1];
export function doingsHtml() {
  return `<div class="dotabs" role="tablist" aria-label="Things to do">${TABS.map(([k, t]) => `<button role="tab" data-tab="${k}" aria-controls="do-${k}">${t}</button>`).join('')}</div>${TABS.map(([k, t]) => `<div class="dolist" id="do-${k}" role="tabpanel" aria-label="${t}">${DOINGS.filter((d) => d[1] === k).map(([id, , name, line, long, pic]) => `<button class="do" id="${id}" title="${esc(long)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${pic}"/></svg><span><b>${esc(name)}</b><small>${esc(line)}</small><em class="hide"></em></span></button>`).join('')}</div>`).join('')}`;
}
// Why a game can't be called right now, or null. o: { joined, alone: nobody to ride with, crew: a private one, route: a trail near by, other: the name of a game that is on, night: you are in a game night }
const NEEDS = { crewGroupGo: 'route', crewFair: 'route', crewEnduro: 'route', crewRelay: 'both', crewNight: 'friend', crewFox: 'friend', crewHide: 'friend', crewBike: 'friend', crewPhoto: 'crew', crewNote: 'crew1' }, GAMES = new Set(['crewDash', 'crewSlalom', 'crewRelay', 'crewNight', 'crewFox', 'crewHide', 'crewBike', 'crewJam', 'crewShow']);
export function whyNot(id, o) {
  const n = NEEDS[id]; if (GAMES.has(id) && o.night && id !== 'crewNight') return 'After the game night'; if (GAMES.has(id) && o.other) return `After the ${o.other}`;
  if (!o.joined && n && n !== 'crew1') return 'Connecting…'; if ((n === 'crew' || n === 'crew1') && !o.crew) return 'In a private crew'; if ((n === 'friend' || n === 'both' || n === 'crew') && o.alone) return 'With a friend near you'; if ((n === 'route' || n === 'both') && !o.route) return 'Ride near a trail first'; return null;
}

export class Doings {
  constructor(el) { this.el = el; el.innerHTML = doingsHtml(); this.sig = new Map(); this.show('race'); el.firstChild.onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) { this.picked = true; this.show(b.dataset.tab); } }; }
  // the tab to begin with, until somebody picks one
  begin(tab) { if (!this.picked) this.show(tab); }
  show(tab) { if (tab === this.tab) return; this.tab = tab; for (const b of this.el.firstChild.children) { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); } for (const [k] of TABS) this.el.querySelector(`#do-${k}`).classList.toggle('hide', k !== tab); }
  // one tile as it stands. live: something you are in or can join. off: why it can't be had, or null
  face(id, { name = BY.get(id)[2], line = BY.get(id)[3], live = false, off = null } = {}) {
    const sig = `${name}|${line}|${live}|${off}`; if (this.sig.get(id) === sig) return; this.sig.set(id, sig); const b = this.el.querySelector(`#${id}`); b.disabled = !!off; b.classList.toggle('live', live); b.querySelector('b').textContent = name; b.querySelector('small').textContent = line; const e = b.querySelector('em'); e.textContent = off || ''; e.classList.toggle('hide', !off);
  }
}
