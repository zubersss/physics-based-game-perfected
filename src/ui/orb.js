// The one button, and it is his hand. Tap it to change the power; press it and
// draw to cast. While a finger rests on it, a short list beside it says what
// each stroke does; it goes as soon as the finger moves. Nothing else is on the
// screen but the ring that shows where the magic will land.
import { POWERS } from '../powers/powers.js';
import { MOVES } from '../powers/spells.js';
import { prefs, savePrefs } from './settings.js';

const SIGN = {
  wind: '<path d="M5 18h23c7 0 7-10 1-10-4 0-5 3-4 5M5 25h33c8 0 8 12 1 12-4 0-6-3-5-6M5 32h17c6 0 6 9 1 9-3 0-5-2-4-5"/>',
  storm: '<path d="M27 5 13 26h10l-4 17 16-23H25z"/>',
  time: '<path d="M13 6h22M13 42h22M16 6c0 10 16 13 16 18S16 32 16 42M32 6c0 10-16 13-16 18s16 8 16 18M20 38h8"/>',
  space: '<path d="M24 24c0-3 4-3 4 0 0 5-8 5-8 0 0-8 13-8 13 0 0 11-18 11-18 0 0-14 23-14 23 0"/>',
  gravity: '<circle cx="24" cy="24" r="8"/><path d="M34 15c7-3 11-3 12 0 1 5-9 12-20 16S4 36 2 32c-1-3 3-7 9-11"/>',
  water: '<path d="M24 5c7 10 13 16 13 24a13 13 0 0 1-26 0C11 21 17 15 24 5zM18 30c0 4 3 7 7 7"/>',
  settings: '<path d="M6 13h20M36 13h6M6 24h6M22 24h20M6 35h22M38 35h4"/><circle cx="31" cy="13" r="5"/><circle cx="17" cy="24" r="5"/><circle cx="33" cy="35" r="5"/>',
};
const draw = (id) => `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SIGN[id]}</svg>`;

const STROKE = { up: 'M12 20V5M6 11l6-6 6 6', down: 'M12 4v15M6 13l6 6 6-6', left: 'M20 12H5M11 6l-6 6 6 6', right: 'M4 12h15M13 6l6 6-6 6', aside: 'M2 12h20M7 7l-5 5 5 5M17 7l5 5-5 5', circle: 'M19 8a8 8 0 1 0 1 6M20 3v6h-6', wiggle: 'M3 17l4-10 5 10 5-10 4 10', hold: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 11v2' };
const stroke = (how) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${STROKE[how]}"/></svg>`;
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

export class Orb {
  // game: { choose(id), settings() }; `mark` is the ring.
  constructor(orb, card, help, mark, game) {
    this.orb = orb; this.card = card; this.help = help; this.mark = mark; this.game = game; this.face = el('i'); orb.replaceChildren(this.face); this.items = POWERS.map((p) => this.item(p.id, p.name)); card.append(...this.items, this.item('settings', 'Settings')); this.show(prefs.power);
    orb.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.pressed(); } });
    addEventListener('keydown', (e) => { if (e.key === 'Escape') this.close(); const n = /^Digit([1-6])$/.exec(e.code)?.[1]; if (n && !this.orb.hidden) this.pick(POWERS[n - 1].id); });
  }
  item(id, name) { const b = el('button', { innerHTML: `${draw(id)}<span>${name}</span>` }); b.dataset.id = id; b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.pick(id); }); b.onclick = (e) => { if (e.detail === 0) this.pick(id); }; return b; }
  // Told by the thumbs: touched, tapped, followed, and which sign was read.
  pressed() { if (this.open) this.close(); else this.spread(); }
  touched(on) { this.orb.classList.toggle('held', on); if (!on) { this.face.style.transform = ''; this.quiet(); } else if (!this.open) { clearTimeout(this.wait); this.wait = setTimeout(() => this.words(), 130); } }
  follow(x, y) { const l = Math.hypot(x, y), k = Math.min(1, 30 / (l || 1)); this.face.style.transform = `translate(${x * k}px, ${y * k}px)`; if (l > 16) { this.quiet(); this.close(); } }
  said() { this.quiet(); this.close(); }
  // One short list beside his hand: the stroke, and what it does with this power.
  words() { const m = MOVES[prefs.power], sides = m.side ? [['aside', m.side]] : [['left', m.left], ['right', m.right]]; this.help.replaceChildren(...[['up', m.up], ['down', m.down], ...sides, ['circle', m.circle], ['wiggle', m.wiggle], ['hold', m.hold]].map(([how, w]) => el('span', { innerHTML: stroke(how) }, w.say))); this.help.hidden = false; }
  quiet() { clearTimeout(this.wait); this.help.hidden = true; }
  // The ring stands at `at`, a place on the glass, or nowhere.
  point(at, sure = false) { this.mark.hidden = !at; if (at) { this.mark.style.transform = `translate(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px)`; this.mark.classList.toggle('on', sure); } }
  spread() { this.quiet(); this.open = true; this.card.hidden = false; this.orb.setAttribute('aria-expanded', 'true'); for (const b of this.items) b.classList.toggle('on', b.dataset.id === prefs.power); }
  close() { if (!this.open) return; this.open = false; this.orb.setAttribute('aria-expanded', 'false'); this.card.hidden = true; }
  pick(id) { this.close(); this.quiet(); if (id === 'settings') return this.game.settings(); prefs.power = id; savePrefs(); this.show(id); this.game.choose(id); }
  show(id) { this.face.innerHTML = draw(id); this.orb.setAttribute('aria-label', `${POWERS.find((p) => p.id === id).name}. Tap to change the power, draw on it to cast`); }
}
