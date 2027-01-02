// What the dead do to him: wounds, being held, thrown down and dragged at, breaking
// free, dying, and beginning again. Nothing is shown in numbers: the picture loses
// its colour, his heart and breath are heard, he slows. Only what he must know at
// that moment is written. The rules and their numbers are The Overlook's
// (src/dead/fate.js there); what he then feels and sees is done with what is here.
import { Recorded } from './recorded.js';
import { smooth } from './dead.js';

const KEEP = 'magus-lasted-', $ = (id) => document.getElementById(id), LYING = new Set(['my_fall_back', 'my_fall_face', 'my_struggle', 'my_lie']);
export const lasted = (t) => { const m = Math.floor(t / 60), s = Math.floor(t % 60), n = (v, w) => `${v} ${w}${v === 1 ? '' : 's'}`; return m ? n(m, 'minute') + (s ? ` ${n(s, 'second')}` : '') : n(s, 'second'); };

export class Fate {
  constructor({ stage, walker, powers, map, lib, horde, id, again }) {
    Object.assign(this, { stage, walker, powers, map, horde, again, me: true, key: KEEP + id, safe: false, told: 0, chest: [0, 0, 0], tips: new Set() }); this.rec = new Recorded(lib, 0); walker.me.pose.recorded = this.rec; this.act = null; this.best = 0; try { this.best = +localStorage.getItem(this.key) || 0; } catch { /* not kept on this phone */ }
    this.el = $('fate'); this.tell = $('tell'); this.card = $('fallen'); this.reset(); this.grace = 0; this.begin = () => { if (this.over && this.ready) { this.ready = false; this.again(); } }; this.card.onclick = this.begin; addEventListener('keydown', this.begin);
  }
  get busy() { return !!this.holder || !!this.act; }
  get pose() { return this.walker.me.pose; }
  // How fast he can still go, 0 to 1.
  get pace() { return (this.life < 0.45 ? 0.78 + 0.22 * Math.max(0, this.life) / 0.45 : 1) * (1 - 0.45 * this.dread); }
  // Whether his legs and hands are his own.
  get bound() { return this.over || this.kind === 'held' || this.kind === 'down' || this.kind === 'leg' || (this.act && this.act !== 'my_stagger'); }

  // --- what is done to him ------------------------------------------------------------------
  play(name, { rate = 1, over = 0.2, stay = false, at = 0 } = {}) { const { rec } = this; if (rec.k < 0.02) rec.clip = null; rec.play(name, { rate, over, at, again: true }); this.act = name; this.stay = stay; }
  stop() { this.act = null; }
  hurt(k, dx, dz, how) {
    const { walker, powers, sound } = this; if (this.over || this.safe || (this.grace > 0 && !this.holder)) return; this.life -= k; this.cap = Math.max(0.35, this.cap - k * 0.22); this.calm = 0; this.flash = Math.min(1, this.flash + 0.35 + k * 2.4); if (!this.holder) { walker.vel.x += dx * k * 16; walker.vel.z += dz * k * 16; } walker.jolt(0.6 + k * 4, dx, 0.3, dz); this.stage.sound?.shake(how === 'bite' || how === 'leg' ? 22 : [30, 20, 60]); sound.hurt(how, this.life);
    if (this.life <= 0) return this.die(dx, dz, how); if (!this.holder) this.grace = 0.45; if (how === 'slam' && !this.act) { powers.leave(); walker.face = Math.atan2(-dx, -dz); this.play('my_stagger', { rate: 1.35, over: 0.12 }); }
  }
  hold(b) { if (this.busy || this.over || this.safe || this.grace > 0 || this.walker.lift > 0.5) return false; this.take(b, 'held'); this.walker.face = Math.atan2(b.x - this.walker.pos.x, b.z - this.walker.pos.z); this.play('my_held', { stay: true, over: 0.25 }); return true; }
  fell(b, dx, dz) { if (this.holder || this.over || this.safe || this.down || this.walker.lift > 0.5) return false; this.take(b, 'down'); this.down = true; this.walker.face = Math.atan2(-dx, -dz); this.away = Math.atan2(dx, dz); this.play('my_fall_back', { rate: 1.5, over: 0.14, stay: true }); this.grace = 0; this.hurt(0.10, dx, dz, 'fall'); return true; }
  snatch(b) { if (this.busy || this.over || this.safe || this.walker.lift > 0.5) return false; this.take(b, 'leg'); this.hurt(0.05, 0, 0, 'leg'); return true; }
  take(b, kind) { this.holder = b; this.kind = kind; this.powers.leave(); this.struggle = this.t = this.beat = 0; if (this.told < 4) { this.told++; this.line(kind === 'leg' ? 'It has your leg. Sweep your right thumb to tear free' : kind === 'down' ? 'Sweep your right thumb to throw it off' : 'Sweep your right thumb to break free'); } }
  // He fights: a sweep of the thumb.
  fight(k) { if (!this.holder) return; this.struggle += k / (this.kind === 'down' ? 1500 : 1150); this.sway = Math.min(1, this.sway + k / 260); if ((this.beat += k) > 160) { this.beat = 0; this.stage.sound?.shake(9); this.sound.strain(); } if (this.struggle >= 1) this.free(true); }
  free(won) {
    const { holder: b, walker: { pos } } = this; if (!b) return; this.holder = null; this.struggle = 0; this.hush(); const a = Math.atan2(b.x - pos.x, b.z - pos.z), s = Math.sin(a), c = Math.cos(a);
    if (won) { this.grace = this.kind === 'down' ? 2.5 : 1.7; if (!b.off && b.state !== 'reel' && b.state !== 'broken') { b.blow = null; b.shove(s * 5.2, 2.4, c * 5.2); } if (!this.over) this.powers.blow({ x: pos.x, z: pos.z }, { sky: false, x: pos.x + s * 6, y: pos.y + 1, z: pos.z + c * 6 }, 0.45, { far: 9 }); this.stage.sound?.play(['gust1', 'gust2'], { gain: 0.8 }); this.stage.sound?.shake([20, 20, 40]); } else if (['hold', 'maul', 'snatch'].includes(b.state)) { b.blow = null; b.set('hunt'); }
    if (this.over) return; if (this.kind === 'down') { this.play('my_rise_back', { rate: 2.1, over: 0.3, at: 0.08 }); this.getting = 0.9; } else if (this.kind === 'held') { if (won) this.play('my_stagger', { rate: 1.7 }); else this.stop(); } this.kind = null;
  }
  // A wraith has seen him.
  howl(d) { const k = smooth(20, 5, d); this.dread = Math.max(this.dread, k); this.flash = Math.min(1, this.flash + 0.3 * k); this.walker.tremble = Math.max(this.walker.tremble, 0.6 * k); this.powers.leave(); this.stage.sound?.shake([40, 30, 40, 30, 80]); }
  die(dx, dz, how) {
    if (this.over) return; const was = this.kind, { walker } = this; this.over = true; this.t = 0; this.life = 0; this.hush(); this.powers.leave(); this.sound.die(); this.stage.sound?.shake([80, 60, 160]); document.body.classList.add('fallen'); if (this.holder && was !== 'down') { const b = this.holder; this.holder = null; b.blow = null; b.set('hunt'); }
    if (was === 'down') this.play('my_lie', { rate: 0.35, stay: true, over: 0.8 }); else { if (dx || dz) walker.face = Math.atan2(-dx, -dz); this.play(how !== 'slam' && Math.random() < 0.5 ? 'my_fall_face' : 'my_fall_back', { rate: 1.05, stay: true }); this.down = true; }
  }

  // --- what he is told ----------------------------------------------------------------------------
  line(text) { clearTimeout(this.hushing); this.tell.textContent = text; this.tell.classList.add('on'); }
  hush() { this.tell.classList.remove('on'); }
  // A line that shows for a few seconds, and never again.
  tip(text, key) { if (this.holder || this.over || this.tips.has(key)) return; this.tips.add(key); this.line(text); this.hushing = setTimeout(() => { if (!this.holder) this.hush(); }, 6500); }
  reset() {
    Object.assign(this, { life: 1, cap: 1, over: false, holder: null, kind: null, down: false, away: 0, sway: 0, time: 0, grace: 4, calm: 9, dread: 0, struggle: 0, flash: 0, ready: false, cold: 0, dip: 0, getting: 0, t: 0, beat: 0 }); this.rec.k = 0; this.rec.plant = 1; this.rec.clip = null; this.act = null; this.card.hidden = true; this.el.classList.remove('dark'); document.body.classList.remove('fallen'); this.hush(); this.stage.hurt.value = this.stage.flash.value = 0;
  }
  get sound() { return this.horde.voices; }

  // What the thumbs ask for, as far as he can still do it; and the right one's sweep, when he is held.
  input(q) { if (this.holder && !this.over) this.fight(Math.hypot(q.look.x, q.look.y)); if (!this.bound) return q; return { ...q, x: 0, y: 0, look: this.holder && !this.over ? { x: q.look.x * 0.25, y: q.look.y * 0.25 } : q.look }; }
  // Before he moves: what his body does of itself.
  move(dt) {
    const { rec, walker } = this, { pos } = walker; walker.hurtPace = this.pace; if (this.act) { rec.k = Math.min(1, rec.k + dt * 9); rec.step(dt); const s = Math.sin(walker.face), c = Math.cos(walker.face), L = this.pose.B.leg * rec.k; pos.x += (s * rec.ahead + c * rec.side) * L; pos.z += (c * rec.ahead - s * rec.side) * L; if (rec.done && !this.stay) this.act = null; } else if (rec.k > 0) rec.k = Math.max(0, rec.k - dt * 5); else return;
    const lies = LYING.has(rec.clip?.name) || (rec.clip?.name === 'my_rise_back' && rec.part < 0.5); rec.plant += ((lies ? 0 : 1) - rec.plant) * Math.min(1, dt * 7); rec.settle(walker.ground, pos.x, pos.z, lies, dt);
  }
  update(dt) {
    const { walker, stage, map, pose, rec } = this, { pos } = walker, { chest } = this, i = pose.B.at.chest * 3; if (!this.over) this.time += dt; this.grace = Math.max(0, this.grace - dt); this.calm += dt; this.dread = Math.max(0, this.dread - dt * 0.45); this.flash *= Math.exp(-dt * 2.2); this.sway *= Math.exp(-dt * 5); chest[0] = pose.p[i]; chest[1] = pose.p[i + 1]; chest[2] = pose.p[i + 2];
    if (this.holder) { this.struggle = Math.max(0, this.struggle - dt * 0.10); this.t += dt; if (this.kind === 'down' && this.t > 0.8 && this.act === 'my_fall_back') this.play('my_struggle', { stay: true, over: 0.3 }); if (this.kind === 'leg') { walker.vel.x = walker.vel.z = 0; if (Math.hypot(this.holder.x - pos.x, this.holder.z - pos.z) > 2.2) this.free(false); } else rec.rate = this.act === 'my_fall_back' ? 1.5 : 0.9 + this.sway * 1.6; } if (this.getting > 0 && !this.holder && (this.getting -= dt) <= 0) this.down = false;
    // The rivers of the winter country take their share of whoever stays in them.
    const deep = map.land.level(pos.x, pos.z) - pos.y > 0.5 && walker.lift < 0.3 && map.land.winter(pos.x, pos.z) > 0.5; this.dip = deep ? this.dip + dt : 0; if (this.dip > 14 && !this.over && (this.cold += dt) > 1) { this.cold = 0; this.life -= 0.022; this.calm = 0; if (this.life <= 0) this.die(0, 0, 'cold'); }
    if (!this.over && this.calm > 7 && this.life < this.cap) this.life = Math.min(this.cap, this.life + dt * 0.016); if (!this.over && this.calm > 30) this.cap = Math.min(1, this.cap + dt * 0.002);
    const low = smooth(0.75, 0.1, this.life), beat = 0.5 + 0.5 * Math.sin(this.time * (4.5 + 3 * low)), speed = Math.hypot(walker.vel.x, walker.vel.z); stage.hurt.value += ((this.over ? 1 : low * (0.86 + 0.14 * beat)) - stage.hurt.value) * Math.min(1, dt * 3); stage.flash.value = Math.min(1, this.flash + this.dread * 0.3); this.sound.heart(this.over ? 0 : Math.max(low, this.holder ? 0.75 : 0), dt); this.sound.breath(this.over ? 0 : Math.max(low * 0.9, this.holder ? 0.9 : 0, speed > 3.4 && this.calm < 12 ? 0.55 : 0), dt);
    if (this.over) { this.t += dt; if (this.t > 2.4) this.el.classList.add('dark'); if (this.t > 4.2 && this.card.hidden) this.tally(); }
  }
  tally() {
    const { best, time, card } = this, top = time >= best, [h, p, s] = card.children; h.textContent = `You lasted ${lasted(time)}`; p.textContent = top && best > 0 ? `Longer than ever before. It was ${lasted(best)}.` : best > 0 ? `Your longest is ${lasted(best)}.` : ''; s.textContent = 'Touch to begin again'; if (top) { this.best = time; try { localStorage.setItem(this.key, String(Math.round(time))); } catch { /* not kept */ } } card.hidden = false; this.ready = true;
  }
  close() { removeEventListener('keydown', this.begin); this.reset(); this.pose.recorded = null; this.walker.hurtPace = 1; }
}
