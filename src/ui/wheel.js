// The one button. It shows the power you hold; press it and all six fan out
// round your thumb, with the settings tucked inside. Slide onto one and let
// go, or tap it.
import { POWERS } from '../powers/powers.js';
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

export class Wheel {
  // game: { choose(id), settings() }
  constructor(orb, fan, tip, game) {
    this.orb = orb; this.fan = fan; this.tip = tip; this.game = game; this.items = [...POWERS.map((p, i) => this.item(p.id, p.name, i * 18, 1)), this.item('settings', 'Settings', 45, 0.52)]; this.show(prefs.power);
    orb.addEventListener('pointerdown', (e) => { orb.setPointerCapture?.(e.pointerId); this.sliding = !this.open; this.moved = false; if (this.open) this.close(); else this.spread(); });
    orb.addEventListener('pointermove', (e) => { if (!this.sliding) return; const b = this.under(e); if (b) this.moved = true; for (const o of this.items) o.classList.toggle('near', o === b); });
    orb.addEventListener('pointerup', (e) => { if (!this.sliding) return; this.sliding = false; const b = this.under(e); for (const o of this.items) o.classList.remove('near'); if (b) this.pick(b.dataset.id); else if (this.moved) this.close(); });
    orb.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (this.open) this.close(); else this.spread(); } });
    fan.addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (b) this.pick(b.dataset.id); else this.close(); }); addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.open) this.close(); const n = /^Digit([1-6])$/.exec(e.code)?.[1]; if (n && !this.orb.hidden) this.pick(POWERS[n - 1].id); });
  }
  item(id, name, deg, far) { const b = document.createElement('button'), a = deg * Math.PI / 180; b.dataset.id = id; b.innerHTML = `${draw(id)}<span>${name}</span>`; b.style.setProperty('--x', (-Math.cos(a) * far).toFixed(4)); b.style.setProperty('--y', (-Math.sin(a) * far).toFixed(4)); b.onclick = (e) => { if (e.detail === 0) this.pick(id); }; this.fan.append(b); return b; }
  under(e) { return document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#fan button') ?? null; }
  spread() { this.open = true; this.fan.hidden = false; this.orb.setAttribute('aria-expanded', 'true'); for (const b of this.items) b.classList.toggle('on', b.dataset.id === prefs.power); requestAnimationFrame(() => this.fan.classList.add('out')); }
  close() { this.open = false; this.orb.setAttribute('aria-expanded', 'false'); this.fan.classList.remove('out'); this.fan.hidden = true; }
  pick(id) { this.close(); if (id === 'settings') { this.tip.hidden = true; return this.game.settings(); } prefs.power = id; savePrefs(); this.show(id); this.game.choose(id); this.hint(id); }
  show(id) { this.orb.innerHTML = draw(id); this.orb.setAttribute('aria-label', `Powers. ${POWERS.find((p) => p.id === id).name} is chosen`); }
  // What the thumb does with this power, said the first few times only.
  hint(id = prefs.power) { const seen = prefs.seen ??= {}; if ((seen[id] ?? 0) >= 2) return; seen[id] = (seen[id] ?? 0) + 1; savePrefs(); const p = POWERS.find((q) => q.id === id); this.tip.replaceChildren(...[p.tap, p.hold].map((t) => Object.assign(document.createElement('span'), { textContent: t }))); this.tip.hidden = false; clearTimeout(this.timer); this.timer = setTimeout(() => { this.tip.hidden = true; }, 5200); }
}
