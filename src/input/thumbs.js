// Left thumb moves, right thumb looks. A quick tap on the world is the power's
// simplest blow, at that very place; a finger that rests there does what the
// power does best, and goes on pointing. The buttons are in ui/controls.js.
// Mouse and WASD work on a desk, with the right mouse button for the resting
// finger.
const REST = 0.24, SLIP = 13, now = () => performance.now() / 1000;

export class Thumbs {
  // cast: { tap(x, y), touch(x, y), steer(x, y), unpress() }
  constructor(surface, stickEl) {
    this.move = { x: 0, y: 0 }; this.look = { x: 0, y: 0 }; this.enabled = true; this.stick = stickEl; this.knob = stickEl.firstElementChild; this.left = this.right = this.hand = this.ink = null; this.keys = new Set(); this.cast = null; this.controls = null;
    surface.addEventListener('pointerdown', (e) => this.down(e)); addEventListener('pointermove', (e) => this.drag(e)); addEventListener('pointerup', (e) => this.up(e)); addEventListener('pointercancel', (e) => this.up(e, true));
    addEventListener('keydown', (e) => this.keys.add(e.code)); addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.release(); this.drop(); this.right = this.ink = null; }); surface.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  down(e) {
    if (!this.enabled) return; const mouse = e.pointerType === 'mouse', isLeft = !mouse && e.clientX < innerWidth * 0.45, t = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, at: now(), far: 0 }; this.controls?.close(); this.controls?.wake(); if (this.cast?.inks()) { this.ink ??= t; return; } if (mouse && e.button === 2) { this.take(t); return; }
    if (isLeft && !this.left) { this.left = t; this.stick.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; this.stick.classList.add('on'); }
    else if (!isLeft && !this.right && !this.hand) this.right = t; else if (!this.hand) this.cast?.tap(e.clientX, e.clientY);
  }
  // The finger that rested on the world now casts there.
  take(t) { this.hand = { id: t.id, x: t.x, y: t.y }; if (this.right?.id === t.id) this.right = null; this.cast?.touch(t.x, t.y); }
  drag(e) {
    if (this.ink?.id === e.pointerId) this.cast?.draw(this.ink.x0, this.ink.y0, e.clientX, e.clientY);      // the blade is out: this finger draws with it
    else if (this.hand?.id === e.pointerId) { const h = this.hand; h.x = e.clientX; h.y = e.clientY; this.cast?.steer(h.x, h.y); }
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
    if (this.ink?.id === e.pointerId) { const t = this.ink; this.ink = null; if (lost) this.cast?.undrawn(); else this.cast?.draw(t.x0, t.y0, e.clientX, e.clientY, true, now() - t.at < REST); }
    else if (this.hand?.id === e.pointerId) this.drop();
    else if (this.left?.id === e.pointerId) { const t = this.left; this.release(); if (!lost && t.far < 9 && now() - t.at < 0.21) this.cast?.tap(e.clientX, e.clientY); }
    else if (this.right?.id === e.pointerId) { const t = this.right; this.right = null; if (!lost && t.far <= SLIP) this.cast?.tap(t.x, t.y); }
  }
  // The casting finger is lifted.
  drop() { if (!this.hand) return; this.hand = null; this.cast?.unpress(); }
  release() { this.left = null; this.move.x = this.move.y = 0; this.stick.classList.remove('on'); this.knob.style.transform = ''; }
  // A thumb that holds a button turns the view with it.
  turn(dx, dy) { this.look.x += dx; this.look.y += dy; }
  // Movement with a small dead zone; look is returned once, then cleared.
  read() {
    const r = this.right; if (r && r.far <= SLIP && now() - r.at > REST) this.take(r); let { x, y } = this.move; const k = this.keys;
    if (k.size) { x += (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0); y += (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0); }
    const len = Math.hypot(x, y); if (len < 0.12) x = y = 0; else if (len > 1) { x /= len; y /= len; } const look = { x: this.look.x, y: this.look.y }; this.look.x = this.look.y = 0; return { x, y, look };
  }
}
