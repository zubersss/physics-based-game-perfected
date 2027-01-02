// The controls: one large button for what the power does best, three small ones
// round it, and one that changes the power. He casts at whatever is in the
// middle of the view, so there is nothing to aim but the eyes: press, hold for
// more, and drag the same thumb to look about meanwhile. Touching the world
// itself works too, see thumbs.js.
import { POWERS } from '../powers/powers.js';
import { DECK } from '../powers/cast.js';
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
  gust: 'M3 9h11a3 3 0 1 0-3-3M3 13h16a3 3 0 1 1-3 3M3 17h7a2.300 2.300 0 1 1-2.300 2.300', river: 'M2 8c4-4 7 3 11 0s6-2 9 0M2 14c4-4 7 3 11 0s6-2 9 0M15 17l4 3-4 3', twister: 'M4 4h16M6 8h13M8 12h9M10 16h6M11 20h3', fly: 'M12 13V3M8 7l4-4 4 4M4 16c3-2 5 2 8 0s5 2 8 0M7 21c2-1.500 3 1.500 5 0s3 1.500 5 0',
  lightning: 'M3 6l6 3-2 3 7 1-2 3 9 4M9 9l5-4M14 13l5-3', strike: `${cloud}M12.500 10l-3 5.500h4L11 22`, storm: `${cloud}M8 16l-1.500 5M12.500 16 11 21M17 16l-1.500 5`, ball: 'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12M13 9l-3 3.500h4L11 15.500M12 1v2M12 21v2M1 12h2M21 12h2M4.500 4.500 6 6M18 18l1.500 1.500M4.500 19.500 6 18M18 6l1.500-1.500',
  stop: 'M9 5v14M15 5v14', back: 'M11 6l-6 6 6 6M19 6l-6 6 6 6', fast: 'M5 6l6 6-6 6M13 6l6 6-6 6', age: 'M12 21v-9M12 14c-5 0-7-3-7-8 5 0 7 3 7 8M12 11c0-4 2-7 7-7 0 5-2 8-7 8M8 21h8',
  bend: 'M2 18C7 18 6 6 12 6s5 12 10 12M12 13v8M9 18l3 3 3-3', jump: 'M3 12h11M10 7l5 5-5 5M20 4v16', cut: 'M3 20 21 4M5 14.500A7.800 7.800 0 0 1 15 4.800M19 9.500a7.800 7.800 0 0 1-10 9.700', endless: 'M12 12c-2-3-4-4.500-6-4.500a4.500 4.500 0 0 0 0 9c2 0 4-1.500 6-4.500s4-4.500 6-4.500a4.500 4.500 0 0 1 0 9c-2 0-4-1.500-6-4.500z',
  lighter: 'M12 14V3M7 8l5-5 5 5M5 18h.01M10 20h.01M15 18h.01M19 21h.01', heavier: 'M12 2v11M7 8l5 5 5-5M3 17h6l2 3 3-3h7', throw: 'M4 20C5 11 10 7 18 7M14 2.500 18.500 7 14 11.500', normal: 'M4 12h16M12 7v10M12 3v.01M12 21v.01',
  serpent: 'M3 19c4 2 7 0 6-4s-3-7 1-9 6 2 4 5 1 6 4 4 2-7 2-10M18 6l2-2 2 2', wave: 'M2 18C8 18 7 7 13 7c4 0 5.500 4 3.500 5.700-1.500 1.200-3.300 0-2.500-1.700M2 21.500h20', bubble: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M8 11a4.500 4.500 0 0 1 3-3.500', freeze: 'M12 2v20M3.300 7l17.400 10M20.700 7 3.300 17M9.500 3.500 12 6l2.500-2.500M9.500 20.500 12 18l2.500 2.500',
};
const svg = (box, body, w) => `<svg viewBox="0 0 ${box} ${box}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const draw = (id) => svg(48, SIGN[id], 2.6), deed = (id) => svg(24, `<path d="${DEED[id]}"/>`, 1.9);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const KEYS = ['KeyZ', 'KeyX', 'KeyC', 'KeyV'];

export class Controls {
  // game: { powers(), settings(), buzz(ms), turn(dx, dy) }
  constructor(root, card, mark, game) {
    this.root = root; this.card = card; this.mark = mark; this.blade = document.getElementById('edge'); this.can = false; this.game = game; this.was = {}; this.quiet = 0; this.held = -1;
    this.deeds = [0, 1, 2, 3].map((i) => { const b = el('button', { className: 'deed' }); b.dataset.i = i; return b; }); this.power = el('button', { id: 'power' }); this.power.setAttribute('aria-expanded', 'false'); root.append(...this.deeds, this.power);
    this.items = [...POWERS.map((p) => this.item(p.id, p.name)), this.item('settings', 'Settings')]; card.append(...this.items); this.show(prefs.power);
    this.deeds.forEach((b, i) => { this.touch(b, { down: (e, t) => { t.x = t.x0 = e.clientX; t.y = t.y0 = e.clientY; this.press(i); }, move: (e, t) => { if (this.own(i)) { const dx = e.clientX - t.x0, dy = e.clientY - t.y0; if (Math.hypot(dx, dy) > 16) game.powers()?.lay(dx, dy); return; } game.turn(e.clientX - t.x, e.clientY - t.y); t.x = e.clientX; t.y = e.clientY; }, up: () => this.lift(i) }); b.onclick = (e) => { if (e.detail === 0) { this.press(i); this.lift(i); } }; });
    this.power.addEventListener('pointerdown', (e) => { e.preventDefault(); this.wake(); this.toggle(); }); this.power.onclick = (e) => { if (e.detail === 0) this.toggle(); };
    addEventListener('keydown', (e) => { if (e.repeat || root.hidden) return; if (e.key === 'Escape') this.close(); const n = /^Digit([1-6])$/.exec(e.code)?.[1], k = KEYS.indexOf(e.code); if (n) this.pick(POWERS[n - 1].id); if (k >= 0) this.press(k); }); addEventListener('keyup', (e) => { const k = KEYS.indexOf(e.code); if (k >= 0) this.lift(k); });
    addEventListener('blur', () => { game.powers()?.unpress(); this.held = -1; for (const b of this.deeds) b.classList.remove('on'); });
  }
  // One finger on one control, for as long as it stays down.
  touch(node, { down, move, up }) {
    let t = null; const end = (e) => { if (t?.id !== e.pointerId) return; const was = t; t = null; up?.(e, was); };
    node.addEventListener('pointerdown', (e) => { e.preventDefault(); if (t || !this.game.powers()) return; t = { id: e.pointerId }; try { node.setPointerCapture(e.pointerId); } catch { /* the finger is gone already */ } this.close(); this.wake(); down(e, t); });
    node.addEventListener('pointermove', (e) => { if (t?.id === e.pointerId) { this.wake(); move?.(e, t); } }); node.addEventListener('pointerup', end); node.addEventListener('pointercancel', end); node.addEventListener('lostpointercapture', end); node.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  // Some moves take the sliding thumb for themselves, and some are only there where the land allows it.
  own(i) { return !!DECK[prefs.power].buttons[i]?.own; }
  press(i) { const q = DECK[prefs.power].buttons[i], P = this.game.powers(); if (!q || !P || this.game.able?.() === false || (q.needs && !P[q.needs])) return; if (this.held >= 0) this.deeds[this.held].classList.remove('on'); this.held = i; this.deeds[i].classList.add('on'); this.game.buzz(8); P.press(q.id); }
  lift(i) { if (this.held !== i) return; this.held = -1; this.deeds[i].classList.remove('on'); this.game.powers()?.unpress(); }
  wake() { this.quiet = 0; if (this.was.calm) { this.was.calm = false; this.root.classList.remove('calm'); } }

  // A power is taken as the finger lands; the settings open when it lifts, or that would press what is on their page.
  item(id, name) { const b = el('button', { innerHTML: `${draw(id)}<span>${name}</span>` }); b.dataset.id = id; const page = id === 'settings'; if (!page) b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.pick(id); }); b.onclick = (e) => { if (page || e.detail === 0) this.pick(id); }; return b; }
  toggle() { if (this.open) this.close(); else { this.open = true; this.card.hidden = false; this.power.setAttribute('aria-expanded', 'true'); for (const b of this.items) b.classList.toggle('on', b.dataset.id === prefs.power); } }
  close() { if (!this.open) return; this.open = false; this.power.setAttribute('aria-expanded', 'false'); this.card.hidden = true; }
  pick(id) { this.close(); this.wake(); if (id === 'settings') return this.game.settings(); prefs.power = id; savePrefs(); this.show(id); this.game.powers().choose(id); }
  // The same places for every power; only what is written on them changes.
  show(id) {
    const D = DECK[id], { name } = POWERS.find((p) => p.id === id); this.root.dataset.power = id; this.power.innerHTML = draw(id); this.power.setAttribute('aria-label', `${name}. Change the power`);
    this.deeds.forEach((b, i) => { const q = D.buttons[i]; b.hidden = !q || (!!q.needs && !this.can); b.classList.remove('lit', 'on'); if (b.hidden) return; b.innerHTML = `${deed(q.id)}<span>${q.say}</span>`; b.style.setProperty('--grow', `${q.grow ?? 0}s`); b.classList.toggle('grows', !!q.grow); }); this.was = {}; this.held = -1;
  }
  // Every frame: what is switched on is lit, and all of it steps back when it is not wanted.
  sync(dt) {
    const P = this.game.powers(); if (!P || this.root.hidden) return; if (this.can !== !!P.cutter) { this.can = !!P.cutter; this.show(prefs.power); } this.edge(P.edge); const { was } = this;
    DECK[prefs.power].buttons.forEach((q, i) => { const lit = !!q.lit?.(P); if (was[i] !== lit) { was[i] = lit; this.deeds[i].classList.toggle('lit', lit); if (q.lit) this.deeds[i].setAttribute('aria-pressed', lit); else this.deeds[i].removeAttribute('aria-pressed'); } });
    this.quiet = P.on ? 0 : this.quiet + dt; const calm = this.quiet > 5 && !this.open; if (was.calm !== calm) { was.calm = calm; this.root.classList.toggle('calm', calm); }
  }
  // The line the blade will follow, exactly where it will be. When the cut is made the line flares once and is gone.
  edge(B) {
    const e = this.blade, cut = B && B.cuts !== (this.cuts ?? 0), L = cut ? B.made : B?.line; if (cut) this.cuts = B.cuts; if (!L) { if (e.className === 'on') e.className = ''; return; } const W = innerWidth, H = innerHeight, x = (L.x1 - L.x0) * W, y = (L.y1 - L.y0) * H, l = Math.hypot(x, y), css = `left:${((L.x0 + L.x1) / 2 * W).toFixed(1)}px;top:${((L.y0 + L.y1) / 2 * H).toFixed(1)}px;width:${l.toFixed(1)}px;margin:-1px ${(-l / 2).toFixed(1)}px;rotate:${Math.atan2(y, x).toFixed(4)}rad`;
    if (this.edgeAt !== css) e.style.cssText = this.edgeAt = css; if (cut) { this.flare = performance.now() + 260; e.className = ''; void e.offsetWidth; e.className = 'go'; } else if (e.className !== 'on' && performance.now() > (this.flare ?? 0)) e.className = 'on';
  }
  // The mark stands at `at`, a place on the glass, or nowhere; `sure` when it has hold of someone or something.
  point(at, sure = false) { const { mark } = this; mark.hidden = !at; if (at) { mark.style.transform = `translate(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px)`; mark.classList.toggle('on', sure); } }
}
