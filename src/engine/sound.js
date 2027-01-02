// What the valley sounds like. Wind, leaves, running water and rain are made
// on the spot from shaped noise, so they follow what the wind and the stream
// are really doing. Blows are short recordings, layered and never twice the same.
const FILES = ['thunder1', 'thunder2', 'slam1', 'slam2', 'boom1', 'boom2', 'rumble', 'rumble2', 'sub', 'gust1', 'gust2', 'gust3', 'swish1', 'swish2', 'suck', 'suck2', 'deep1', 'deep2', 'hit1', 'hit2', 'hit3', 'hit4', 'hit5', 'wood1', 'wood2', 'cloth', 'glass1', 'glass2', 'splash', 'drip', 'bubble', 'shimmer1', 'shimmer2', 'clock', 'rise', 'fall', 'tap'];
const pick = (a) => a[Math.floor(Math.random() * a.length)], clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export class Sound {
  constructor(base = 'sounds/') { this.base = base; this.loud = 0.8; this.clips = {}; this.ear = { x: 0, y: 0, z: 0, yaw: 0 }; this.live = 0; this.buzz = true; this.next = 0; this.banks = new Set(); }
  // Browsers allow sound only after a touch, so this waits for one.
  start() {
    if (this.ctx) { this.ctx.resume(); return; } const Ctx = globalThis.AudioContext ?? globalThis.webkitAudioContext; if (!Ctx) return; const c = this.ctx = new Ctx({ latencyHint: 'interactive' });
    this.out = c.createGain(); this.out.gain.value = this.loud; const press = c.createDynamicsCompressor(); press.threshold.value = -14; press.ratio.value = 5; press.release.value = 0.18; this.out.connect(press).connect(c.destination); this.speed = 1;
    const n = c.sampleRate * 5, make = (f) => { const b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); f(d); for (let i = 0, m = c.sampleRate * 0.3 | 0; i < m; i++) { const t = i / m; d[i] = d[i] * t + d[n - m + i] * (1 - t); } return b; };       // joined without a click
    this.white = make((d) => { for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; }); this.brown = make((d) => { let v = 0; for (let i = 0; i < n; i++) { v = (v + (Math.random() * 2 - 1) * 0.06) / 1.004; d[i] = v * 1.7; } });
    const bed = (buffer, filters, rate = 1) => { const s = c.createBufferSource(); s.buffer = buffer; s.loop = true; s.playbackRate.value = rate; let node = s; const f = filters.map(([type, freq, q = 0.7]) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = freq; b.Q.value = q; node.connect(b); node = b; return b; }), g = c.createGain(), p = c.createStereoPanner(); g.gain.value = 0; node.connect(g).connect(p).connect(this.out); s.start(0, Math.random() * 4); return { g, f, p }; };
    this.beds = { wind: bed(this.brown, [['bandpass', 420, 0.5]]), howl: bed(this.white, [['bandpass', 620, 7], ['bandpass', 640, 5]], 0.8), leaves: bed(this.white, [['highpass', 2600], ['lowpass', 7600]], 0.7), brook: bed(this.white, [['bandpass', 1150, 0.7], ['lowpass', 3200]], 0.6), brook2: bed(this.brown, [['bandpass', 380, 0.9]], 1.4), fall: bed(this.white, [['lowpass', 1500], ['highpass', 120]], 0.8), rain: bed(this.white, [['highpass', 1500], ['lowpass', 9000]]), hum: bed(this.brown, [['lowpass', 130]], 0.6) };
    for (const f of FILES) fetch(`${this.base}${f}.ogg`).then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b)).then((b) => { this.clips[f] = b; }).catch(() => {}); for (const b of this.banks) this.fetch(b);
  }
  // Many short recordings in one file, each called `bank/name`; only for the maps that need them.
  bank(name) { if (this.banks.has(name)) return; this.banks.add(name); if (this.ctx) this.fetch(name); }
  async fetch(name) { try { const [spots, b] = await Promise.all([fetch(`${this.base}${name}.json`).then((r) => r.json()), fetch(`${this.base}${name}.ogg`).then((r) => r.arrayBuffer()).then((b) => this.ctx.decodeAudioData(b))]); for (const k in spots) this.clips[`${name}/${k}`] = spots[k].map(([from, long]) => ({ of: b, from, long })); } catch { /* then they are silent */ } }
  set volume(v) { this.loud = v; if (this.out) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  hear(camera, yaw) { this.ear.x = camera.position.x; this.ear.y = camera.position.y; this.ear.z = camera.position.z; this.ear.yaw = yaw; }
  // How loud and from which side something at a place is heard.
  from(at, reach = 14) { if (!at) return [1, 0, 0]; const e = this.ear, dx = at.x - e.x, dy = (at.y ?? e.y) - e.y, dz = at.z - e.z, d = Math.hypot(dx, dy, dz), side = (dx * Math.cos(e.yaw) - dz * Math.sin(e.yaw)) / Math.max(d, 1); return [1 / (1 + (d / reach) ** 1.6), clamp(side, -0.85, 0.85), d]; }
  // One blow. `at` places it; pitch and strength differ a little every time.
  play(name, { at = null, gain = 1, rate = 1, reach = 14, delay = 0 } = {}) {
    let b = this.clips[Array.isArray(name) ? pick(name) : name]; if (Array.isArray(b)) b = pick(b); if (!b || !this.ctx || this.live > 26 || !this.loud) return null; const c = this.ctx, [k, side, d] = this.from(at, reach); if (gain * k < 0.012) return null;
    const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(), dull = c.createBiquadFilter(); dull.type = 'lowpass'; dull.frequency.value = 18000 / (1 + d / 22); s.buffer = b.of ?? b; s.playbackRate.value = rate * (0.92 + Math.random() * 0.16) * this.speed; g.gain.value = gain * k * (0.85 + Math.random() * 0.3); p.pan.value = side; s.connect(dull).connect(g).connect(p).connect(this.out);
    if (b.of) s.start(c.currentTime + delay + d / 343, b.from, b.long); else s.start(c.currentTime + delay + d / 343); this.live++; s.onended = () => { this.live--; g.disconnect(); }; return { stop: (t = 0.3) => { g.gain.setTargetAtTime(0, c.currentTime, t / 3); s.stop(c.currentTime + t * 2); }, gain: g.gain };
  }
  // A run of tiny cracks: wood fibres, grit, or ice.
  crackle(kind, power = 1, at = null) {
    if (!this.ctx || this.live > 26 || !this.loud) return; const c = this.ctx, [k, side, d] = this.from(at, 16), v = { wood: [900, 2600, 26, 0.5], stone: [300, 1200, 20, 0.7], ice: [2600, 6800, 24, 0.55], leaf: [2600, 6000, 14, 0.25], fire: [700, 3800, 12, 0.6] }[kind], n = Math.round(v[2] * clamp(power, 0.3, 1.5)), long = v[3] * (0.6 + power * 0.6), t0 = c.currentTime + d / 343, g = c.createGain(), p = c.createStereoPanner(); p.pan.value = side; g.gain.value = 1; g.connect(p).connect(this.out);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), e = c.createGain(); s.buffer = this.white; s.loop = true; f.type = 'bandpass'; f.Q.value = kind === 'ice' ? 6 : 1.6; e.gain.value = 0; s.connect(f).connect(e).connect(g);
    for (let i = 0; i < n; i++) { const t = t0 + long * (i / n) ** 1.7 + Math.random() * 0.02, a = k * power * 0.55 * (1 - i / n) ** 1.2 * (0.3 + Math.random()); f.frequency.setValueAtTime(v[0] + Math.random() * (v[1] - v[0]), t); e.gain.setValueAtTime(a, t); e.gain.exponentialRampToValueAtTime(Math.max(1e-4, a * 0.02), t + 0.012 + Math.random() * 0.02); }
    s.start(t0, Math.random() * 4); s.stop(t0 + long + 0.2); this.live++; s.onended = () => { this.live--; g.disconnect(); };
  }
  step(where, power, at) {
    if (!this.ctx) return; const g = 0.10 + power * 0.13; if (where === 'water') this.play(['drip', 'splash'], { at, gain: g * 0.9, rate: 1.2 }); else if (where === 'leaves') this.crackle('leaf', 0.35 + power * 0.4, at); else this.crackle('leaf', 0.16 + power * 0.18, at); if (where !== 'water') this.play('hit5', { at, gain: g * (where === 'stone' ? 0.8 : 0.32), rate: where === 'stone' ? 1.1 : 0.55 });
  }
  // The standing sounds, set from what is going on around the ear.
  air({ wind = 0, gust = 0, brook = 99, brookAt = null, fall = 99, fallAt = null, rain = 0, hum = 0 }) {
    if (!this.ctx) return; const t = this.ctx.currentTime, set = (b, v, side = 0) => { b.g.gain.setTargetAtTime(v, t, 0.12); if (side !== null) b.p.pan.setTargetAtTime(side, t, 0.2); }, B = this.beds, v = wind + gust, near = (d, r) => 1 / (1 + (d / r) ** 1.8), side = (at) => (at ? this.from(at)[1] * 0.7 : 0);
    set(B.wind, clamp(v * 0.045, 0, 0.75)); B.wind.f[0].frequency.setTargetAtTime(300 + v * 42, t, 0.2); set(B.howl, clamp((v - 5) * 0.03, 0, 0.35)); B.howl.f.forEach((f, i) => f.frequency.setTargetAtTime(420 + v * 34 + i * 35, t, 0.25)); set(B.leaves, clamp(0.006 + v * v * 0.0011, 0, 0.17));
    const b = near(brook, 5.5); set(B.brook, b * 0.075, side(brookAt)); set(B.brook2, b * 0.26, side(brookAt)); B.brook.f[0].frequency.setTargetAtTime(1050 + Math.sin(t * 2.3) * 160 + Math.sin(t * 5.9) * 120, t, 0.08); const w = near(fall, 9); set(B.fall, fall < 90 ? w * 0.34 : 0, side(fallAt)); set(B.rain, rain * 0.15); set(B.hum, hum * 0.8);
    if (b > 0.2 && t > this.next) { this.next = t + 0.05 + Math.random() * 0.5 / b; const o = this.ctx.createOscillator(), g = this.ctx.createGain(), f = 380 + Math.random() * 900; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * (1.3 + Math.random() * 0.5), t + 0.06); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(b * 0.02 * Math.random(), t + 0.01); g.gain.exponentialRampToValueAtTime(1e-4, t + 0.09); o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.1); }
  }
  // Everything slows and deepens when time does.
  slow(k) { if (!this.ctx) return; this.speed = 0.45 + 0.55 * k; }
  shake(ms) { if (this.buzz) navigator.vibrate?.(ms); }
}
