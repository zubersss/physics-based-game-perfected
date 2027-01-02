// The maps you can play on. Each is a folder of its own under maps/, more than
// ten kilometres across, and only the chosen one is ever loaded. One may borrow
// the shapes and pictures of another: `kit` and `sheets` say from where.
// Those that are `hidden` are for building the game, not for players: they are in
// no list and open only with ?map=<id> behind the address.
const KIT = { kit: 'maps/autumn/', sheets: { ground_c: 'maps/kingdom/', ground_n: 'maps/kingdom/' } };
export const MAPS = [
  { id: 'autumn', name: 'Autumn valley', note: '10.2 km across. Eleven hamlets, 86 km of streams.', dir: 'maps/autumn/', ready: true },
  { id: 'kingdom', name: 'The kingdom', note: 'Five miles square. Autumn, the winter of the Overlook and the Pall, all in one.', dir: 'maps/kingdom/', ...KIT, ready: true },
  { id: 'snow', name: 'Snow woods' },
  { id: 'canyon', name: 'Red canyon' },
  { id: 'coast', name: 'Sea coast' },
  { id: 'jungle', name: 'Jungle falls' },
  { id: 'swamp', name: 'Swamp' },
  { id: 'trial', name: 'Trial rock', dir: 'maps/trial/', ...KIT, ready: true, hidden: true },
];
export const START = 'autumn';
