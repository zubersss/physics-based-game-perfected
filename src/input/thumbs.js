// Left thumb moves, right thumb looks. Magic is drawn with a finger: on the
// round button, which is his hand, or straight on a thing by touching it and
// staying a moment. Either way the strokes are read by `Signs`. A quick tap on
// the world is the power's simplest blow. Mouse and WASD work on a desk, with
// the right mouse button for the hand.
import { Signs } from './signs.js';

const REST = 0.17, SLIP = 13, ROOM = 95, now = () => performance.now() / 1000;

export class Thumbs {
  // cast: { tap(x, y), touch(x, y, aided), sign(kind, data), steer(x, y), leave(vx, vy), also(x, y) }
  constructor(surface, stickEl, pad = null) {
    this.move = { x: 0, y: 0 }; this.look = { x: 0, y: 0 }; this.enabled = true; this.stick = stickEl; this.knob = stickEl.firstElementChild; this.pad = pad; this.left = this.right = this.hand = null; this.keys = new Set(); this.cast = null; this.button = null;
    const say = (kind, data) => { this.button?.said(kind, data); this.cast?.sign(kind, data); };
    this.signs = new Signs({ tap: () => { const h = this.hand; if (h?.pad) this.button?.pressed(); else if (h) { this.cast?.leave(); this.cast?.tap(h.x, h.y); } }, hold: () => say('hold'), slide: (way, x, y) => say('slide', { way, x, y }), wiggle: (n) => say('wiggle', { n }), circle: (turn) => say('circle', { turn }), lift: (vx, vy) => this.cast?.leave(vx, vy) });
    surface.addEventListener('pointerdown', (e) => this.down(e)); pad?.addEventListener('pointerdown', (e) => { e.preventDefault(); this.press(e); });
    addEventListener('pointermove', (e) => { for (const q of e.getCoalescedEvents?.() ?? []) if (this.hand?.id === e.pointerId) this.trail(q); this.drag(e); }); addEventListener('pointerup', (e) => this.up(e)); addEventListener('pointercancel', (e) => this.up(e, true));
    addEventListener('keydown', (e) => this.keys.add(e.code)); addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.release(); this.drop(); this.right = null; }); for (const s of [surface, pad]) s?.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  // A finger on the button: the magic goes to the middle of the view, or to the likeliest thing near it.
  press(e) { if (!this.enabled || this.hand) return; this.hand = { id: e.pointerId, pad: true, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY }; this.signs.down(e.clientX, e.clientY, now()); this.button?.touched(true); this.cast?.touch(innerWidth / 2, innerHeight * 0.46, true); }
  down(e) {
    if (!this.enabled) return; const mouse = e.pointerType === 'mouse', isLeft = !mouse && e.clientX < innerWidth * 0.45, t = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, at: now(), far: 0 }; this.button?.close(); if (mouse && e.button === 2) { this.take(t, true); return; }
    if (isLeft && !this.left) { this.left = t; this.stick.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; this.stick.classList.add('on'); }
    else if (this.hand) this.cast?.also(e.clientX, e.clientY); else if (!isLeft && !this.right) this.right = t; else if (this.right) this.cast?.tap(e.clientX, e.clientY);
  }
  // The finger that rested on the world now draws there.
  take(t) { this.hand = { id: t.id, pad: false, x0: t.x, y0: t.y, x: t.x, y: t.y }; if (this.right?.id === t.id) this.right = null; this.signs.down(t.x, t.y, now()); this.cast?.touch(t.x, t.y, false); }
  trail(e) { this.signs.move(e.clientX, e.clientY, now()); }
  drag(e) {
    if (this.hand?.id === e.pointerId) { const h = this.hand; h.x = e.clientX; h.y = e.clientY; this.cast?.steer(h.x, h.y); this.signs.move(h.x, h.y, now()); if (h.pad) this.button?.follow(h.x - h.x0, h.y - h.y0); }
    else if (this.left?.id === e.pointerId) {
      const R = 56, t = this.left; let dx = e.clientX - t.x, dy = e.clientY - t.y; t.far = Math.max(t.far, Math.hypot(e.clientX - t.x0, e.clientY - t.y0)); const len = Math.hypot(dx, dy);
      // The ring trails a thumb that slides past its edge.
      if (len > R) { t.x += dx * (1 - R / len); t.y += dy * (1 - R / len); dx *= R / len; dy *= R / len; this.stick.style.transform = `translate(${t.x}px, ${t.y}px)`; }
      this.move.x = dx / R; this.move.y = dy / R; this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    } else if (this.right?.id === e.pointerId) {
      const t = this.right, was = t.far; t.far = Math.max(t.far, Math.hypot(e.clientX - t.x0, e.clientY - t.y0)); if (t.far > SLIP) { this.look.x += e.clientX - (was > SLIP ? t.x : t.x0); this.look.y += e.clientY - (was > SLIP ? t.y : t.y0); } t.x = e.clientX; t.y = e.clientY;
    }
  }
  up(e, lost = false) {
    if (this.hand?.id === e.pointerId) this.drop(e, lost);
    else if (this.left?.id === e.pointerId) { const t = this.left; this.release(); if (!lost && t.far < 9 && now() - t.at < 0.21) this.cast?.tap(e.clientX, e.clientY); }
    else if (this.right?.id === e.pointerId) { const t = this.right; this.right = null; if (!lost && t.far <= SLIP) this.cast?.tap(t.x, t.y); }
  }
  // The drawing finger is lifted.
  drop(e = null, lost = true) { const h = this.hand; if (!h) return; this.signs.up(e?.clientX ?? h.x, e?.clientY ?? h.y, now(), lost); this.hand = null; if (h.pad) this.button?.touched(false); this.cast?.leave(); }
  release() { this.left = null; this.move.x = this.move.y = 0; this.stick.classList.remove('on'); this.knob.style.transform = ''; }
  // Movement with a small dead zone; look is returned once, then cleared.
  read(dt = 1 / 30) {
    const t = now(), r = this.right; if (r && r.far <= SLIP && t - r.at > REST) this.take(r); this.signs.tick(t);
    // While a power is being led, a thumb pushed well away from where it landed turns the view.
    const h = this.hand; if (h && this.signs.said === 'hold') { const dx = h.x - h.x0, dy = h.y - h.y0, l = Math.hypot(dx, dy); if (l > ROOM) { const k = (l - ROOM) / l * dt * 5; this.look.x += dx * k; this.look.y += dy * k * 0.6; } }
    let { x, y } = this.move; const k = this.keys;
    if (k.size) { x += (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0); y += (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0); }
    const len = Math.hypot(x, y); if (len < 0.12) x = y = 0; else if (len > 1) { x /= len; y /= len; } const look = { x: this.look.x, y: this.look.y }; this.look.x = this.look.y = 0; return { x, y, look };
  }
}
