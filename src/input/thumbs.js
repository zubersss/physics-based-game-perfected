// Left thumb moves, right thumb looks and casts. A quick touch throws the
// power at whatever is under it; a touch that stays put keeps the power going
// until it lifts, and drags its aim along. Nothing is drawn until a thumb
// lands, and the left ring appears wherever that is. Mouse and WASD work on a desk.
const REST = 0.2, SLIP = 13, ROOM = 70;

export class Thumbs {
  constructor(surface, stickEl) {
    this.move = { x: 0, y: 0 }; this.look = { x: 0, y: 0 }; this.enabled = true; this.stick = stickEl; this.knob = stickEl.firstElementChild; this.left = null; this.right = null; this.keys = new Set();
    // cast: { tap(x, y), begin(x, y), steer(x, y), end() }
    this.cast = null;
    surface.addEventListener('pointerdown', (e) => this.down(e));
    addEventListener('pointermove', (e) => this.drag(e)); addEventListener('pointerup', (e) => this.up(e)); addEventListener('pointercancel', (e) => this.up(e, true));
    addEventListener('keydown', (e) => this.keys.add(e.code)); addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.release(); this.lift(true); }); surface.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  down(e) {
    if (!this.enabled) return; const isLeft = e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.45, t = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, at: performance.now(), far: 0 };
    if (isLeft && !this.left) { this.left = t; this.stick.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; this.stick.classList.add('on'); }
    else if (!isLeft && !this.right) this.right = t;
  }
  drag(e) {
    if (this.left?.id === e.pointerId) {
      const R = 56, t = this.left; let dx = e.clientX - t.x, dy = e.clientY - t.y; t.far = Math.max(t.far, Math.hypot(e.clientX - t.x0, e.clientY - t.y0)); const len = Math.hypot(dx, dy);
      // The ring trails a thumb that slides past its edge.
      if (len > R) { t.x += dx * (1 - R / len); t.y += dy * (1 - R / len); dx *= R / len; dy *= R / len; this.stick.style.transform = `translate(${t.x}px, ${t.y}px)`; }
      this.move.x = dx / R; this.move.y = dy / R; this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    } else if (this.right?.id === e.pointerId) {
      const t = this.right, was = t.far; t.far = Math.max(t.far, Math.hypot(e.clientX - t.x0, e.clientY - t.y0));
      if (t.on) this.cast?.steer(e.clientX, e.clientY); else if (t.far > SLIP) { this.look.x += e.clientX - (was > SLIP ? t.x : t.x0); this.look.y += e.clientY - (was > SLIP ? t.y : t.y0); }
      t.x = e.clientX; t.y = e.clientY;
    }
  }
  up(e, lost = false) {
    if (this.left?.id === e.pointerId) { const t = this.left; this.release(); if (!lost && t.far < 9 && performance.now() - t.at < 210) this.cast?.tap(e.clientX, e.clientY); }
    else if (this.right?.id === e.pointerId) this.lift(lost);
  }
  lift(lost = false) { const t = this.right; this.right = null; if (!t) return; if (t.on) this.cast?.end(); else if (!lost && t.far <= SLIP) this.cast?.tap(t.x, t.y); }
  release() { this.left = null; this.move.x = this.move.y = 0; this.stick.classList.remove('on'); this.knob.style.transform = ''; }
  // Movement with a small dead zone; look is returned once, then cleared.
  read(dt = 1 / 30) {
    const r = this.right; if (r && !r.on && r.far <= SLIP && performance.now() - r.at > REST * 1000) { r.on = true; this.cast?.begin(r.x, r.y); }
    // While a power is held, a thumb pushed well away from where it landed turns the view.
    if (r?.on) { const dx = r.x - r.x0, dy = r.y - r.y0, l = Math.hypot(dx, dy); if (l > ROOM) { const k = (l - ROOM) / l * dt * 5; this.look.x += dx * k; this.look.y += dy * k * 0.6; } }
    let { x, y } = this.move; const k = this.keys;
    if (k.size) { x += (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0); y += (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0); }
    const len = Math.hypot(x, y); if (len < 0.12) x = y = 0; else if (len > 1) { x /= len; y /= len; } const look = { x: this.look.x, y: this.look.y }; this.look.x = this.look.y = 0; return { x, y, look };
  }
}
