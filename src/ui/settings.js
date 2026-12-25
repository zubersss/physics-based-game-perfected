// The settings page: which map, what hour, how strong the buzz and the sound,
// and the speed test. Reached from the powers' card.
import { MAPS } from '../maps.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const NAMES = [[5, 'Night'], [6.2, 'Dawn'], [9.5, 'Morning'], [11, 'Late morning'], [13.5, 'Noon'], [17, 'Afternoon'], [19.3, 'Sunset'], [20.5, 'Dusk'], [24, 'Night']];
export const hourName = (t) => NAMES.find(([to]) => t < to)[1];
const clock = (t) => `${Math.floor(t)}:${String(Math.floor((t % 1) * 60 / 5) * 5).padStart(2, '0')}`;

const KEEP = 'magus-settings';
export const prefs = { map: 'autumn', hour: 15.5, sound: 0.8, buzz: true, power: 'wind', ...(() => { try { return JSON.parse(localStorage.getItem(KEEP) ?? '{}'); } catch { return {}; } })() };
export const savePrefs = () => { try { localStorage.setItem(KEEP, JSON.stringify(prefs)); } catch { /* storage may be off */ } };

const CREDITS = [
  ['Rocks, bark, ground, cloth, props and sky', 'Poly Haven and ambientCG, CC0. Powered by Poly Haven.'],
  ['Movement', 'The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.'],
  ['People', 'MakeHuman body, skins and hair, CC0.'],
  ['Animals', 'Deer and rabbit by Snabisch, chicken by \u010cestm\u00edr Dammer and Snabisch, raven by Teh_Bucket, from OpenGameArt, CC0.'],
  ['Shape of the hills', 'USGS elevation data.'], ['Drawing and physics', 'three.js and Rapier.'],
];
const credits = () => el('details', { className: 'credits' }, el('summary', { textContent: 'Credits' }), ...CREDITS.map(([a, b]) => el('p', {}, el('b', { textContent: a }), ` ${b}`)));

export class Settings {
  // game: { current(), change(id), hour(t), sound(v), test() }
  constructor(game) {
    this.game = game; this.page = document.getElementById('settings'); this.body = document.getElementById('settings-body'); document.getElementById('settings-close').onclick = () => this.close();
  }
  open() { this.draw(); this.page.hidden = false; this.game.pause(true); }
  close() { this.page.hidden = true; this.game.pause(false); }
  draw() {
    const { game } = this, maps = el('div', { className: 'maps', role: 'radiogroup' }); maps.setAttribute('aria-label', 'Map');
    for (const m of MAPS) {
      const on = m.id === game.current(), b = el('button', { className: 'map', disabled: !m.ready }, el('b', { textContent: m.name }), el('span', { textContent: m.ready ? (on ? 'You are here' : m.note) : 'Not built yet' })); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', on);
      b.onclick = async () => { if (m.id === game.current()) return this.close(); this.close(); await game.change(m.id); }; maps.append(b);
    }
    const t = el('input', { type: 'range', min: 0, max: 23.9, step: 0.1, value: game.hourNow(), id: 'hour' }), label = el('output', { htmlFor: 'hour' }), say = () => { label.textContent = `${hourName(+t.value)}, ${clock(+t.value)}`; }; say(); t.oninput = () => { say(); game.hour(+t.value); };
    const s = el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: prefs.sound, id: 'loud' }); s.oninput = () => { prefs.sound = +s.value; savePrefs(); game.sound(prefs.sound); };
    const z = el('input', { type: 'checkbox', checked: prefs.buzz, id: 'buzz' }); z.onchange = () => { prefs.buzz = z.checked; savePrefs(); game.buzz(z.checked); if (z.checked) navigator.vibrate?.(30); };
    const row = (id, name, control, extra = '') => el('div', { className: 'row' }, el('label', { htmlFor: id, textContent: name }), control, extra);
    const test = el('button', { className: 'plain', textContent: 'Speed test' }); test.onclick = () => { this.page.hidden = true; game.test(); };
    this.body.replaceChildren(el('h2', { textContent: 'Map' }), maps, row('hour', 'Time of day', t, label), row('loud', 'Sound', s), row('buzz', 'Vibration', z), test, credits());
  }
}
