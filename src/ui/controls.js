// The controls, all in one corner under the right thumb. A pad that steers the
// magic, a slider that lifts it, four small buttons for what to do with it, and
// one that changes the power. They are the same for every power and stay where
// they are. Touching the world itself still works too: see thumbs.js.
import { POWERS } from '../powers/powers.js';
import { DECK } from '../powers/lead.js';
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
const cloud = 'M7 12.500a4 4 0 0 1 0-8 5 5 0 0 1 9.500 1 3.500 3.500 0 0 1 .5 7';
const DEED = {
  push: 'M12 17V4M6 10l6-6 6 6M5 21h14', pull: 'M12 3v13M6 10l6 6 6-6M5 21h14', gale: 'M3 9h11a3 3 0 1 0-3-3M3 13h16a3 3 0 1 1-3 3M3 17h7a2.300 2.300 0 1 1-2.300 2.300', fly: 'M12 13V3M8 7l4-4 4 4M4 16c3-2 5 2 8 0s5 2 8 0M7 21c2-1.500 3 1.500 5 0s3 1.500 5 0',
  bolt: 'M13 2 6 13h5l-2 9 9-12h-6z', many: 'M8 2 4 9h3l-1 6 5-8H8zM18 7l-5 8h3l-1 7 6-10h-4z', sky: `${cloud}M12.500 10l-3 5.500h4L11 22`, storm: `${cloud}M8 16l-1.500 5M12.500 16 11 21M17 16l-1.500 5`,
  stop: 'M9 5v14M15 5v14', back: 'M11 6l-6 6 6 6M19 6l-6 6 6 6', fast: 'M5 6l6 6-6 6M13 6l6 6-6 6', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22M5 5l1.700 1.700M17.300 17.300 19 19M5 19l1.700-1.700M17.300 6.700 19 5',
  step: 'M3 12h11M10 7l5 5-5 5M20 4v16', bring: 'M21 12H10M14 7l-5 5 5 5M4 4v16', gates: 'M7 4c2 0 3.500 3.600 3.500 8S9 20 7 20s-3.500-3.600-3.500-8S5 4 7 4zM17 4c2 0 3.500 3.600 3.500 8S19 20 17 20s-3.500-3.600-3.500-8S15 4 17 4z', shatter: 'M12 2l2 7 7-3-5 6 5 5-7-1-2 6-2-6-7 2 4-6-4-5 7 2z',
  slam: 'M12 2v12M7 9l5 5 5-5M4 19h16M8 22h8', throw: 'M4 20C5 11 10 7 18 7M14 2.500 18.500 7 14 11.500', spin: 'M19 8a8 8 0 1 0 1 6M20 3v6h-6', quake: 'M2 13h4l2.500-7 4 13 3-9 2 3H22',
  pour: 'M5 3h14l-2 7H7zM9 14v3M12 14v7M15 14v3', freeze: 'M12 2v20M3.300 7l17.400 10M20.700 7 3.300 17M9.500 3.500 12 6l2.500-2.500M9.500 20.500 12 18l2.500 2.500', wave: 'M2 18C8 18 7 7 13 7c4 0 5.500 4 3.500 5.700-1.500 1.200-3.300 0-2.500-1.700M2 21.500h20',
};
const svg = (box, body, w) => `<svg viewBox="0 0 ${box} ${box}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const draw = (id) => svg(48, SIGN[id], 2.6), deed = (id) => svg(24, `<path d="${DEED[id]}"/>`, 1.9);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const REACH = 42, DEAD = 7, KEYS = ['KeyZ', 'KeyX', 'KeyC', 'KeyV'];

export class Controls {
  // game: { powers(), settings(), buzz(ms) }
  constructor(root, card, mark, game) {
    this.root = root; this.card = card; this.mark = mark; this.game = game; this.was = {}; this.quiet = 0;
    this.pad = el('div', { id: 'pad', innerHTML: `${svg(100, '<path d="M43 13l7-6 7 6M43 87l7 6 7-6M13 43l-6 7 6 7M87 43l6 7-6 7"/>', 3.2)}<i></i>` }); this.pad.setAttribute('role', 'application'); this.knob = this.pad.lastElementChild;
    this.rail = el('div', { id: 'rail', innerHTML: '<b></b><i></i>' }); [this.word, this.peg] = this.rail.children; this.rail.setAttribute('role', 'slider'); this.rail.setAttribute('aria-valuemin', 0); this.rail.setAttribute('aria-valuemax', 100); this.rail.tabIndex = 0;
    this.deeds = [0, 1, 2, 3].map((i) => { const b = el('button', { className: 'deed' }); b.dataset.i = i; return b; }); this.power = el('button', { id: 'power' }); this.power.setAttribute('aria-expanded', 'false'); root.append(this.pad, this.rail, ...this.deeds, this.power);
    this.items = [...POWERS.map((p) => this.item(p.id, p.name)), this.item('settings', 'Settings')]; card.append(...this.items); this.show(prefs.power);
    const P = () => game.powers();
    this.touch(this.pad, { down: (e, t) => { const r = this.pad.getBoundingClientRect(); t.cx = r.x + r.width / 2; t.cy = r.y + r.height / 2; t.was = !!P().charge; t.at = performance.now(); t.far = 0; P().hold(true); this.lean(t, e); }, move: (e, t) => this.lean(t, e), up: (e, t) => { this.knob.style.transform = ''; P().hold(false); if (t.far < 16 && performance.now() - t.at < 260) P().tapped(t.was); } });
    const set = (e) => { const r = this.rail.getBoundingClientRect(); P().raise(1 - (e.clientY - r.y - 15) / (r.height - 30)); }; this.touch(this.rail, { down: set, move: set }); this.rail.addEventListener('keydown', (e) => { const d = { ArrowUp: 0.05, ArrowDown: -0.05 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); P().raise(P().level + d); } });
    this.deeds.forEach((b, i) => { this.touch(b, { down: (e, t) => { t.x = e.clientX; t.y = e.clientY; this.press(i); }, move: (e, t) => P().bend(e.clientX - t.x, e.clientY - t.y), up: () => this.lift(i) }); b.onclick = (e) => { if (e.detail === 0) { this.press(i); this.lift(i); } }; });
    this.power.addEventListener('pointerdown', (e) => { e.preventDefault(); this.wake(); this.toggle(); }); this.power.onclick = (e) => { if (e.detail === 0) this.toggle(); };
    addEventListener('keydown', (e) => { if (e.repeat || root.hidden) return; if (e.key === 'Escape') this.close(); const n = /^Digit([1-6])$/.exec(e.code)?.[1], k = KEYS.indexOf(e.code); if (n) this.pick(POWERS[n - 1].id); if (k >= 0) this.press(k); }); addEventListener('keyup', (e) => { const k = KEYS.indexOf(e.code); if (k >= 0) this.lift(k); });
    addEventListener('blur', () => { P()?.hold(false); P()?.unpress(); this.knob.style.transform = ''; for (const b of this.deeds) b.classList.remove('on'); });
  }
  // One finger on one control, for as long as it stays down.
  touch(node, { down, move, up }) {
    let t = null; const end = (e) => { if (t?.id !== e.pointerId) return; const was = t; t = null; node.classList.remove('on'); up?.(e, was); };
    node.addEventListener('pointerdown', (e) => { e.preventDefault(); if (t || !this.game.powers()) return; t = { id: e.pointerId }; try { node.setPointerCapture(e.pointerId); } catch { /* the finger is gone already */ } if (node !== this.power) this.close(); node.classList.add('on'); this.wake(); down(e, t); });
    node.addEventListener('pointermove', (e) => { if (t?.id === e.pointerId) { this.wake(); move?.(e, t); } }); node.addEventListener('pointerup', end); node.addEventListener('pointercancel', end); node.addEventListener('lostpointercapture', end); node.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  lean(t, e) { const dx = e.clientX - t.cx, dy = e.clientY - t.cy, l = Math.hypot(dx, dy); t.far = Math.max(t.far, l); const k = l < DEAD ? 0 : Math.min(1, (l - DEAD) / (REACH - DEAD)) / l; this.game.powers().lean(dx * k, dy * k); const m = l > REACH ? REACH / l : 1; this.knob.style.transform = `translate(${dx * m}px, ${dy * m}px)`; }
  press(i) { this.deeds[i].classList.add('on'); this.game.buzz(8); this.game.powers().press(DECK[prefs.power].buttons[i].id); }
  lift(i) { this.deeds[i].classList.remove('on'); this.game.powers().unpress(); }
  wake() { this.quiet = 0; if (this.was.calm) { this.was.calm = false; this.root.classList.remove('calm'); } }

  // A power is taken as the finger lands; the settings open when it lifts, or that would press what is on their page.
  item(id, name) { const b = el('button', { innerHTML: `${draw(id)}<span>${name}</span>` }); b.dataset.id = id; const page = id === 'settings'; if (!page) b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.pick(id); }); b.onclick = (e) => { if (page || e.detail === 0) this.pick(id); }; return b; }
  toggle() { if (this.open) this.close(); else { this.open = true; this.card.hidden = false; this.power.setAttribute('aria-expanded', 'true'); for (const b of this.items) b.classList.toggle('on', b.dataset.id === prefs.power); } }
  close() { if (!this.open) return; this.open = false; this.power.setAttribute('aria-expanded', 'false'); this.card.hidden = true; }
  pick(id) { this.close(); this.wake(); if (id === 'settings') return this.game.settings(); prefs.power = id; savePrefs(); this.show(id); this.game.powers().choose(id); }
  // The same places for every power; only what is written on them changes.
  show(id) { const D = DECK[id], { name } = POWERS.find((p) => p.id === id); this.power.innerHTML = `${draw(id)}<span>${name}</span>`; this.power.setAttribute('aria-label', `${name}. Change the power`); this.word.textContent = D.rail.say; this.rail.setAttribute('aria-label', D.rail.say); this.pad.setAttribute('aria-label', `Steer the ${name.toLowerCase()}`); this.deeds.forEach((b, i) => { const q = D.buttons[i]; b.innerHTML = `${deed(q.id)}<span>${q.say}</span>`; b.classList.remove('lit'); }); this.was = {}; }
  // Every frame: the slider stands where the magic is, and what is switched on is lit.
  sync(dt) {
    const P = this.game.powers(); if (!P || this.root.hidden) return; const { was } = this, level = Math.round(P.level * 100), led = !!P.charge; if (was.level !== level) { was.level = level; this.peg.style.bottom = `${3 + level * 0.01 * (this.rail.clientHeight - 30)}px`; this.rail.setAttribute('aria-valuenow', level); } if (was.led !== led) { was.led = led; this.root.classList.toggle('led', led); }
    DECK[prefs.power].buttons.forEach((q, i) => { const lit = !!q.lit?.(P); if (was[i] !== lit) { was[i] = lit; this.deeds[i].classList.toggle('lit', lit); if (q.lit) this.deeds[i].setAttribute('aria-pressed', lit); else this.deeds[i].removeAttribute('aria-pressed'); } });
    this.quiet += dt; const calm = this.quiet > 5 && !led && !this.open; if (was.calm !== calm) { was.calm = calm; this.root.classList.toggle('calm', calm); }
  }
  // The ring stands at `at`, a place on the glass, or nowhere.
  point(at, sure = false) { this.mark.hidden = !at; if (at) { this.mark.style.transform = `translate(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px)`; this.mark.classList.toggle('on', sure); } }
}
