// Left thumb moves, right thumb looks. Nothing is drawn until a thumb lands,
// and the left ring appears wherever that is. Mouse and WASD work on a desk.
export class Thumbs {
  constructor(surface, stickEl) {
    this.move = { x: 0, y: 0 };
    this.look = { x: 0, y: 0 };
    this.enabled = true;
    this.stick = stickEl;
    this.knob = stickEl.firstElementChild;
    this.left = null; this.right = null;
    this.keys = new Set();

    surface.addEventListener('pointerdown', (e) => this.down(e));
    addEventListener('pointermove', (e) => this.drag(e));
    addEventListener('pointerup', (e) => this.up(e));
    addEventListener('pointercancel', (e) => this.up(e));
    addEventListener('keydown', (e) => this.keys.add(e.code));
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.release(); });
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  down(e) {
    if (!this.enabled) return;
    const isLeft = e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.45;
    if (isLeft && !this.left) {
      this.left = { id: e.pointerId, x: e.clientX, y: e.clientY };
      this.stick.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      this.stick.classList.add('on');
    } else if (!isLeft && !this.right) {
      this.right = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }
  }
  drag(e) {
    if (this.left?.id === e.pointerId) {
      const R = 56;
      let dx = e.clientX - this.left.x, dy = e.clientY - this.left.y;
      const len = Math.hypot(dx, dy);
      // The ring trails a thumb that slides past its edge.
      if (len > R) {
        this.left.x += dx * (1 - R / len); this.left.y += dy * (1 - R / len);
        dx *= R / len; dy *= R / len;
        this.stick.style.transform = `translate(${this.left.x}px, ${this.left.y}px)`;
      }
      this.move.x = dx / R; this.move.y = dy / R;
      this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    } else if (this.right?.id === e.pointerId) {
      this.look.x += e.clientX - this.right.x;
      this.look.y += e.clientY - this.right.y;
      this.right.x = e.clientX; this.right.y = e.clientY;
    }
  }
  up(e) {
    if (this.left?.id === e.pointerId) this.release();
    if (this.right?.id === e.pointerId) this.right = null;
  }
  release() {
    this.left = null; this.right = null;
    this.move.x = this.move.y = 0;
    this.stick.classList.remove('on');
    this.knob.style.transform = '';
  }
  // Movement with a small dead zone; look is returned once, then cleared.
  read() {
    let { x, y } = this.move;
    const k = this.keys;
    if (k.size) {
      x += (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      y += (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    }
    const len = Math.hypot(x, y);
    if (len < 0.12) x = y = 0; else if (len > 1) { x /= len; y /= len; }
    const look = { x: this.look.x, y: this.look.y };
    this.look.x = this.look.y = 0;
    return { x, y, look };
  }
}
