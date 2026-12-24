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

// First-person walk over the valley floor. Stage 3 replaces it with the magus.
export class Walker {
  constructor(camera, map) {
    this.camera = camera; this.map = map; this.start = map.home; this.height = map.land.height; this.ground = 0;
    this.yaw = 0; this.pitch = 0.02; this.tYaw = 0; this.tPitch = 0.02;
    this.vx = 0; this.vz = 0; this.stride = 0;
    camera.rotation.order = 'YXZ';
    this.home();
  }
  home() {
    const h = this.start, p = this.map.here(h.x, h.z);
    this.camera.position.set(p.x, h.y, p.z); this.ground = h.y - 1.62;
    this.yaw = this.tYaw = h.yaw; this.pitch = this.tPitch = h.pitch; this.vx = this.vz = 0; this.apply(0);
  }
  update(dt, input) {
    this.tYaw -= input.look.x * 0.0042;
    this.tPitch = Math.max(-1.1, Math.min(1.1, this.tPitch - input.look.y * 0.0036));
    const ease = 1 - Math.exp(-dt * 18);
    this.yaw += (this.tYaw - this.yaw) * ease;
    this.pitch += (this.tPitch - this.pitch) * ease;
    const push = Math.hypot(input.x, input.y);
    const speed = push < 0.6 ? push / 0.6 * 1.6 : 1.6 + (push - 0.6) / 0.4 * 4.2;   // walk, then run
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const nx = push ? input.x / push : 0, ny = push ? input.y / push : 0;
    const wx = (c * nx + s * ny) * speed, wz = (-s * nx + c * ny) * speed;
    const grip = 1 - Math.exp(-dt * (push ? 7 : 10));
    this.vx += (wx - this.vx) * grip; this.vz += (wz - this.vz) * grip;
    const p = this.camera.position, m = this.map.V.layout.size / 2 - 40, w = this.map.where(p);
    p.x += Math.max(-m, Math.min(m, w.x + this.vx * dt)) - w.x; p.z += Math.max(-m, Math.min(m, w.z + this.vz * dt)) - w.z;
    this.ground += (this.height(p.x, p.z) - this.ground) * (1 - Math.exp(-dt * 12));
    this.apply(Math.hypot(this.vx, this.vz) * dt);
  }
  apply(dist) {
    this.stride += dist * 2.1;
    this.camera.position.y = this.ground + 1.62 + Math.sin(this.stride * 2) * 0.018;
    this.camera.rotation.set(this.pitch, this.yaw, 0);
    this.camera.updateMatrixWorld();
  }
}
