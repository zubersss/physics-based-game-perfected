// Rapier simulates loose objects in local, pace-scaled seconds. Store momentum
// in ordinary game seconds while time is stopped or ice pins a body in place.
// Large cut terrain has its own solver and never enters this collection.
const LAUNCH_LIMIT = 42; // metres per second
const SPIN_LIMIT = 18;   // radians per second

function scale(v, k) {
  v.x *= k;
  v.y *= k;
  v.z *= k;
  return v;
}

function limit(v, max) {
  const speed = Math.hypot(v.x, v.y, v.z);
  if (!Number.isFinite(speed)) v.x = v.y = v.z = 0;
  else if (speed > max) scale(v, max / speed);
}

class Momentum {
  constructor(t, fixedType) {
    const b = t.body;
    this.type = b.bodyType();
    this.sleeping = b.isSleeping();
    this.thrownFor = 0;
    const rate = t.pace > 0 ? t.pace : 1;
    this.linear = scale(b.linvel(), 1 / rate);
    this.angular = scale(b.angvel(), 1 / rate);
    // Fixed colliders remain solid. Moving ice and time overlap in one hold,
    // so changing which field applies cannot recapture an already-zero speed.
    b.setBodyType(fixedType, false);
    t.vx = t.vy = t.vz = 0;
    t.moved = false;
  }

  kick(x, y, z, spin) {
    this.sleeping = false;
    const v = this.linear;
    v.x += x;
    v.y += y;
    v.z += z;
    if (spin) {
      this.angular.x += (Math.random() - 0.5) * spin;
      this.angular.y += (Math.random() - 0.5) * spin;
      this.angular.z += (Math.random() - 0.5) * spin;
    }
  }

  // Continuous effects steer the queued speed, like Bodies.steer. A throw
  // (gain 1) replaces the old speed, while subsequent kicks still stack.
  steer(x, y, z, gain, calm) {
    this.sleeping = false;
    const v = this.linear;
    v.x += (x - v.x) * gain;
    v.y += (y - v.y) * gain;
    v.z += (z - v.z) * gain;
    if (calm) scale(this.angular, 1 - calm);
  }

  release(t, pace, powers, cancel = false) {
    const { linear, angular } = this;
    // Cap the final sum, so equal and opposite large impulses still cancel.
    limit(linear, cancel ? 0 : LAUNCH_LIMIT);
    limit(angular, cancel ? 0 : SPIN_LIMIT);
    t.body.setBodyType(this.type, true);
    // Keep hit detection from interpreting the release itself as a collision.
    t.vx = linear.x;
    t.vy = linear.y;
    t.vz = linear.z;
    t.pace = pace;
    t.body.setLinvel(scale(linear, pace), true);
    t.body.setAngvel(scale(angular, pace), true);
    if (this.sleeping) t.body.sleep();
    else t.still = 0;
    if (cancel) t.hurled = 0;
    else if (this.thrownFor) t.hurled = powers.t + this.thrownFor;
  }
}

export class Stasis {
  // Keys are game objects rather than Rapier handles, which may be reused.
  held = new Map();

  sync(t, pace, powers, fixedType) {
    let stored = this.held.get(t);
    // Gravity's hand can pick up a stopped object. Letting go re-arms it.
    if (pace <= 0 || (powers?.stopped && powers.held?.t !== t)) {
      if (!stored) {
        stored = new Momentum(t, fixedType);
        this.held.set(t, stored);
      }
      if (t.hurled > powers?.t) stored.thrownFor = Math.max(stored.thrownFor, t.hurled - powers.t);
      return stored;
    }
    if (stored) {
      this.held.delete(t);
      stored.release(t, pace, powers);
    }
    return null;
  }

  // Travel and respawn must never fire a queue from the previous scene.
  reset() {
    for (const [t, stored] of this.held) stored.release(t, 1, null, true);
    this.held.clear();
  }
}
