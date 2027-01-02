// Optional rules shared by the powers. The host still owns the clock,
// streaming, terrain, combat, spell controls and the only Rapier world.
import { Field } from './field.js';
import { Conduction } from './conduction.js';
import { Stasis } from './stasis.js';
import { Impacts } from './impacts.js';
import { Sheets, WET, SHEET } from './sheets.js';

const STEP = 0.1;
const clamp = t => Math.max(0, Math.min(1, t));

export function enabled(map, search = globalThis.location?.search) {
  return !!map.V?.atlas?.biomes && new URLSearchParams(search).get('physics') === 'magus';
}

export class MagusPhysics {
  constructor(powers, view = null) {
    this.p = powers;
    this.view = view;
    this.field = new Field(powers.map.land);
    this.river = {};
    this.charge = new Conduction(powers, (x, z) => this.conductor(x, z));
    powers.bodies.stasis = new Stasis();
    powers.bodies.impacts = new Impacts(powers);
    powers.bodies.sheets = new Sheets(this);
    this.reset();
  }

  reset() {
    this.charge.reset();
    this.p.bodies.sheets.reset();
    this.p.bodies.impacts.reset();
    this.p.bodies.stasis.reset();
    this.field.reset();
    this.active = this.time = this.history = this.reverse = this.stripe = 0;
    this.rewinding = false;
    this.view?.hide();
  }

  close() {
    this.reset();
    this.view?.dispose();
  }

  shift(dx, dz) {
    this.charge.shift(dx, dz);
    if (this.field.ready) this.view?.move(this.field);
  }

  // Wake on a relevant cast. Read terrain after streaming, never during
  // asset load. Idle unchanged maps don't need a grid update every tick.
  wake() {
    const { field, p } = this;
    if (!field.ready) {
      field.center(p.me.pos.x, p.me.pos.z);
      field.record();
    }
    this.active = 12;
    return field;
  }

  natural(x, z) {
    const { stream, land, ground } = this.p.map;
    const y = stream.surface(x, z);
    if (y !== null) return y;
    // A height alone isn't proof of a river. Water queries can reuse the
    // last nonempty bin's level. Check the distance to this channel first.
    const w = ground.atlas.water(x + land.ox, z + land.oz, this.river);
    return w.d < 9000 && w.d <= w.half && w.level > land.height(x, z) ? w.level : null;
  }

  pool(x, z) {
    const f = this.field, i = f.index(x, z);
    if (i < 0 || f.water[i] + f.ice[i] < WET) return null;
    return f.land.height(x, z) + f.water[i] + f.ice[i];
  }

  wet(x, z) {
    const pool = this.pool(x, z), river = this.natural(x, z);
    if (pool === null) return river;
    return river === null ? pool : Math.max(pool, river);
  }

  thawed(x, z) { return this.field.warm[this.field.index(x, z)] > 0; }

  frozen(x, z) {
    const f = this.field, i = f.index(x, z);
    if (f.ice[i] >= SHEET) return true;
    if (f.warm[i] > 0) return false;
    for (const a of this.p.frozen) {
      if (a.r > 0.8 && (x - a.x) ** 2 + (z - a.z) ** 2 < a.r ** 2) return true;
    }
    return false;
  }

  footing(x, z) {
    if (!this.frozen(x, z)) return null;
    const y = this.wet(x, z);
    return y === null ? null : y + 0.02;
  }

  conductor(x, z) {
    return this.frozen(x, z) ? null : this.wet(x, z);
  }

  // Water conjured by a cast is a source. Natural streams stay under the
  // existing stream solver and are never copied into the local grid.
  pour(x, z, radius, depth) {
    const f = this.wake();
    f.disc(x, z, radius, (i, w) => {
      f.water[i] += Math.min(Math.max(0, 0.55 - f.water[i] - f.ice[i]), depth * w);
    });
  }

  heat(x, z, radius, depth) {
    const f = this.wake();
    let melted = 0;
    f.disc(x, z, radius, (i, w) => {
      f.warm[i] = Math.max(f.warm[i], 1 + 6 * w);
      melted += f.melt(i, depth * w);
    });
    return melted;
  }

  strike(x, z, power) {
    const hadIce = this.frozen(x, z);
    const melted = this.heat(x, z, 1.7 + power, 0.35 * power);
    if (hadIce || melted > 0.02) {
      this.p.hiss(x, this.field.land.height(x, z), z, Math.min(2, 1 + melted));
      this.p.map.wind.paint(x, z, 2, { wet: 1, swept: 1, frost: -1 });
    }
  }

  // A new freeze can overrule an older hot spot. An existing field cannot
  // instantly refreeze a channel that was just cut or melted through it.
  chill(x, z, radius, fresh = false) {
    const f = this.wake();
    f.disc(x, z, radius, i => {
      if (fresh) f.warm[i] = 0;
      if (f.warm[i] > 0) return;
      f.sealed[i] = 1;
      if (f.water[i] > 0) f.freeze(i, f.water[i]);
    });
  }

  wind(x, z, dx, dz, strength) {
    const f = this.wake();
    const alongX = Math.abs(dx) >= Math.abs(dz);
    const u = alongX ? Math.sign(dx) : 0, v = alongX ? 0 : Math.sign(dz);
    if (!u && !v) return;
    let moved = 0;
    f.disc(x, z, 2.6, (i, w) => {
      moved += f.drift(i, u, v, w * 0.055 * strength * (1 - f.packing[i]));
    }, u + v > 0);
    if (moved > 0.025) this.p.map.wind.paint(x, z, 1.3, { swept: 0.65 });
  }

  // Spatial Cut supplies the actual intersections with land, in kingdom
  // coordinates. Do not extend the stroke across gaps, behind the camera
  // or into a parallel, unrelated patch of water.
  cut(hit) {
    if (!hit?.land?.length) return;
    const { field: f } = this;
    if (!f.ready && !this.p.frozen.length) return;
    let prev = null, opened = 0;
    for (const ray of hit.land) {
      if (!ray.p) { prev = null; continue; }
      const x = ray.p.x - f.land.ox, z = ray.p.z - f.land.oz;
      const d = prev && prev.i === ray.i - 1 ? Math.hypot(prev.x - x, prev.z - z) : 0;
      const n = d < 4 ? Math.max(1, Math.ceil(d * 2)) : 1;
      for (let k = 0; k < n; k++) {
        const a = k ? x + (prev.x - x) * k / n : x, b = k ? z + (prev.z - z) * k / n : z;
        if (this.frozen(a, b)) {
          this.heat(a, b, 0.95, 2);
          if (opened++ < 6) this.p.map.wind.paint(a, b, 0.85, { wet: 1, frost: -1 });
        }
      }
      prev = { x, z, i: ray.i };
    }
    if (opened) this.p.stage.sound?.play(['glass1', 'glass2'], { gain: 0.6 });
    this.active = 12;
  }

  tick() {
    const { field: f, p } = this;
    const { width, ground, water, ice, packing, natural, warm, pressure } = f;
    // Refresh one band each tick so a newly carved hillside drains downhill.
    const start = this.stripe * width * 8;
    for (let i = start; i < start + width * 8; i++) {
      ground[i] = f.land.height(f.left + i % width, f.top + Math.floor(i / width));
    }
    this.stripe = (this.stripe + 1) % (f.height / 8);
    f.sealed.fill(0);
    pressure.fill(0);
    for (const a of p.frozen) if (a.live) this.chill(a.x, a.z, a.r);
    for (const fire of p.blazes) {
      if (!fire.out && fire.y < f.land.height(fire.x, fire.z) + 6) this.heat(fire.x, fire.z, 2.7, 0.007);
    }
    for (const tree of p.timber.fires) {
      if (tree.fire > 0.03 && tree.fire < 1) this.heat(tree.x, tree.z, 2, 0.005);
    }
    const g = p.light;
    if (g && Math.abs(g.level) > 0.01) {
      f.disc(g.x, g.z, g.r, (i, w) => {
        // A heavy patch squeezes water out and packs snow, a light one
        // draws water in. Compaction changes height, never material mass.
        pressure[i] = 0.48 * g.level * w;
        if (g.level > 0 && f.snow[i] > 0) packing[i] = clamp(packing[i] + 0.09 * g.level * w);
      });
    }
    let changing = false;
    for (let i = 0; i < water.length; i++) {
      if (warm[i] > 0) {
        warm[i] = Math.max(0, warm[i] - STEP);
        changing = true;
      } else if (natural[i] > 0.025 && (water[i] >= WET || (water[i] > 0 && ice[i] > 0))) {
        // Once a sheet seals the cell, finish the last film underneath it.
        f.freeze(i, natural[i] * 0.018);
        changing = true;
      } else if (natural[i] <= 0.025 && ice[i] > 0 && !f.sealed[i]) {
        f.melt(i, 0.002);
        changing = true;
      }
      f.bed[i] = ground[i] - natural[i] - f.snow[i] * packing[i] * 0.65;
    }
    // Resting debris blocks flow, but cannot stop the ice beneath it thawing.
    p.bodies.impacts.obstacles(f);
    const motion = f.step(STEP);
    // Deep warm-country ice can take longer than one cast's idle timeout.
    if (changing || motion > 0.0005) this.active = Math.max(this.active, 1);
    this.history += STEP;
    if (this.history >= 0.25) { this.history -= 0.25; f.record(); }
  }

  update(dt) {
    const { p, field: f } = this;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const home = p.me.pos;
    let dirty = f.ready && f.center(home.x, home.z);
    if (dirty) this.active = Math.max(this.active, 1);
    if (p.reeling) {
      if (!this.rewinding) {
        this.charge.reset();
        p.bodies.stasis.reset();
        p.bodies.impacts.reset();
        this.rewinding = true;
        this.reverse = 0.1;
      }
      this.reverse += dt;
      const area = p.rolled;
      if (area && this.reverse >= 0.1) {
        dirty = f.rewind(area.x, area.z, area.r) || dirty;
        if (dirty) this.active = 12;
        this.reverse %= 0.1;
      }
    } else if (!p.stopped) {
      this.rewinding = false;
      const elapsed = Math.min(0.3, dt * p.flow);
      if (this.active > 0 || p.frozen.length || p.blazes.length || p.timber.fires.size || p.light) {
        if (!f.ready) this.wake();
        this.time = Math.min(0.3, this.time + elapsed);
        while (this.time >= STEP - 1e-9) {
          this.time -= STEP;
          this.active = Math.max(0, this.active - STEP);
          this.tick();
          dirty = true;
        }
      }
      this.charge.update(elapsed);
    }
    if (dirty) this.view?.draw(f);
  }
}
