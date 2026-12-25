// The one panel: start a test, read the result, hand it over.
import { LIMITS } from '../engine/stage.js';
import { Stopped, NAMES, cutShort } from './tests.js';
import { RUNGS } from '../engine/detail.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const ms = (x) => `${x < 10 ? x.toFixed(1) : Math.round(x)} ms`;
const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs, text) => { const e = document.createElementNS(SVG, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; };

export class Panel {
  constructor({ test, pacer, keepAwake, resume }) {
    Object.assign(this, { test, pacer, keepAwake, resume });
    this.results = [];
    try { this.results = JSON.parse(localStorage.getItem('magus-runs') ?? '[]'); } catch { /* storage may be off */ }
    const cut = cutShort(); if (cut) this.keep(cut);
    $('panel-close').onclick = () => this.close();
    $('run-stop').onclick = () => this.abort?.abort();
  }

  open() { $('panel').hidden = false; $('hands').hidden = true; this.draw(); }
  close() { $('panel').hidden = true; $('hands').hidden = false; }

  draw() {
    const body = $('panel-body');
    body.replaceChildren();
    const pick = (kind, title, note) => {
      const b = el('button', { className: 'pick' }, el('b', { textContent: title }), el('span', { textContent: note }));
      b.onclick = () => this.run(kind);
      return b;
    };
    body.append(el('div', { className: 'picks' },
      pick('quick', 'Quick test', 'About 2 minutes. Shows what each part of the valley costs.'),
      pick('heat', 'Heat test', '15 minutes. Shows whether 30 fps holds when hot.'),
      pick('room', 'Memory test', 'About a minute. The page may close itself: just open it again.')));
    if (/; wv\)/.test(navigator.userAgent)) body.append(el('p', { className: 'hint', textContent: 'You are inside the Claude app. For a fair result, paste this page\u2019s link into Chrome.' }));
    if (this.failed) body.append(el('p', { className: 'fail', textContent: this.failed }));
    const last = (k) => this.results.findLast((r) => r.kind === k && r.stage === 7);
    const q = last('quick'), h = last('heat'), m = last('room');
    if (q || h || m) body.append(this.handover());
    if (m) body.append(roomCard(m));
    if (h) body.append(heatCard(h));
    if (q && !globalThis.__testTimes?.share) body.append(quickCard(q));
    if (!q && !h && !m) body.append(el('p', { className: 'hint', textContent: 'Unplug the charger, close other apps and set brightness to about half. Run the quick test first.' }));
  }

  handover() {
    const box = el('div', { className: 'handover' });
    const note = el('span', { textContent: this.saved ? 'Saved. Claude can read it.' : 'Copy the numbers and paste them into the chat.' });
    const b = el('button', { textContent: 'Copy results' });
    const text = () => JSON.stringify(['quick', 'heat', 'room'].map((k) => this.results.findLast((r) => r.kind === k && r.stage === 7)).filter(Boolean));
    b.onclick = async () => {
      try { await navigator.clipboard.writeText(text()); note.textContent = 'Copied. Paste it into the chat.'; }
      catch {
        const t = el('textarea', { id: 'copy-text', readOnly: true, value: text() });
        box.append(t); t.select();
        note.textContent = 'Hold the text below and choose Copy.';
      }
    };
    box.append(b, note);
    return box;
  }

  async keep(run) {
    const i = this.results.findIndex((r) => r.at === run.at && r.kind === run.kind);
    if (i < 0) this.results.push(run); else this.results[i] = run;
    this.results = this.results.slice(-6);
    try { localStorage.setItem('magus-runs', JSON.stringify(this.results)); } catch { /* fine */ }
    try {
      // When hosted as a Claude page, results also go to its own private store.
      const db = await Promise.race([globalThis.claude?.use?.('db'), new Promise((r) => setTimeout(r, 8000, null))]);
      if (!db) return;
      await db.doc(`runs/${run.kind}-${run.at.replace(/\D/g, '').slice(0, 14)}`).set(JSON.parse(JSON.stringify(run)));
      this.saved = true;
    } catch (e) { console.warn('Result not stored:', e?.message ?? e); }
  }

  async run(kind) {
    this.failed = null; this.saved = false;
    $('panel').hidden = true; $('running').hidden = false;
    this.pacer.stop();
    this.abort = new AbortController(); this.busy = true;
    const awake = await this.keepAwake();
    const isHeat = kind === 'heat';
    $('run-note').textContent = isHeat && !awake ? 'Tap the screen every few minutes to keep it awake' : '';
    const onStep = (name, share, left) => {
      if (name) $('run-name').textContent = name;
      if (left != null) { const s = Math.ceil(left / 1000); $('run-name').textContent = `Heat test: ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} left`; }
      $('run-fill').style.width = `${(share * 100).toFixed(1)}%`;
    };
    try {
      onStep('Getting ready', 0);
      const run = await this.test[kind]({ onStep, signal: this.abort.signal, pacer: this.pacer, onSample: (r) => this.keep(structuredClone(r)) });
      await this.keep(run);
    } catch (e) {
      if (!(e instanceof Stopped)) { console.error(e); this.failed = `The test stopped with an error: ${e?.message ?? e}. Please copy this line into the chat.`; }
    } finally {
      this.busy = false; awake?.release?.();
      $('running').hidden = true;
      this.resume();
      this.open();
    }
  }
}

// --- results ---------------------------------------------------------------

function bars(rows, limit, top) {
  const box = el('div', { className: 'bars' });
  box.style.setProperty('--limit', `${limit / top * 100}%`);
  box.append(el('div', { className: 'bar head' }, el('span'), el('div', { className: 'track' }, el('em', { textContent: `limit ${limit} ms` })), el('span')));
  for (const [name, value, tip] of rows) {
    const fill = el('i');
    fill.style.width = `${Math.min(100, value / top * 100)}%`;
    box.append(el('div', { className: 'bar', title: tip ?? '' }, el('span', { textContent: name }), el('div', { className: 'track' }, fill), el('b', { textContent: ms(value) + (value > limit ? ', over' : '') })));
  }
  return box;
}

const niceTop = (vals, limit) => { const m = Math.max(limit * 1.25, ...vals); return m > limit * 3 ? limit * 3 : m; };

function quickCard(r) {
  const card = el('article');
  const fits = r.full.filter((f) => f.ms <= LIMITS.frameMs).sort((a, b) => b.rung - a.rung)[0], least = [...r.full].sort((a, b) => a.rung - b.rung)[0];
  const head = !r.phone.webgpu ? 'WebGPU did not start, so this ran on the older WebGL 2 fallback'
    : fits ? `Your phone can draw it ${NAMES[fits.step].toLowerCase()}, at ${fits.lines} lines`
    : `Too slow yet: ${ms(least.ms)} a frame at ${least.lines} lines`;
  card.append(el('h2', { textContent: head }),
    el('p', { textContent: `${r.phone.gpu ?? 'Unknown graphics chip'}. Picture ${r.phone.screen.output.join(' × ')}. Textures ${r.phone.textures.format ?? 'failed to load'}.` }));
  const f = r.full.map((x) => [`${NAMES[x.step]}, ${x.lines} lines`, x.ms, `${x.tris.toLocaleString('en')} triangles, ${x.draws} draw calls, processor ${x.cpu} ms`]);
  card.append(el('h3', { textContent: 'The whole view, one frame' }), bars(f, LIMITS.frameMs, niceTop(f.map((x) => x[1]), LIMITS.frameMs)));
  const c = Object.values(r.cases).filter((x) => x.ms).map((x) => [x.name, x.ms, `${x.tris.toLocaleString('en')} triangles, ${x.draws} draw calls, processor ${x.cpu} ms`]);
  card.append(el('h3', { textContent: 'Leaving one thing out, one frame' }), bars(c, LIMITS.frameMs, niceTop(c.map((x) => x[1]), LIMITS.frameMs)));
  if (r.walk) { const w = [['Walking about', r.walk.ms, `slowest 5%: ${r.walk.worst} ms`], ...(r.havoc ? [['A house coming down', r.havoc.ms, `slowest 5%: ${r.havoc.worst} ms`]] : []), ['Sending a frame', r.cases.all.cpu]]; card.append(el('h3', { textContent: 'Processor time per frame' }), bars(w, LIMITS.frameMs, niceTop(w.map((x) => x[1]), LIMITS.frameMs))); }
  return card;
}

function roomCard(r) {
  const card = el('article'); card.append(el('h2', { textContent: r.ended === 'no WebGPU' ? 'No memory test without WebGPU' : `Room for ${r.held.toLocaleString('en')} MB more` }), el('p', { textContent: r.ended === 'all' ? 'The test ends there. Your phone may hold still more.' : r.ended === 'the phone closed the page' ? 'At the next step the phone closed the page.' : r.ended === 'stopped' ? 'Stopped early.' : 'At the next step the phone refused.' })); return card;
}

function heatCard(r) {
  const card = el('article'), v = r.verdict;
  const mins = r.samples.at(-1)?.min ?? 0;
  card.append(el('h2', { textContent: v?.holds ? `Held 30 fps for ${Math.round(mins)} minutes` : `After ${mins.toFixed(0)} minutes: ${v?.fps ?? '?'} fps, ${ms(v?.hot ?? 0)} a frame` }));
  if (r.finished === false) card.append(el('p', { textContent: 'Stopped early.' }));
  if (r.hidden) card.append(el('p', { textContent: 'The screen went dark or another app was opened during this run, so treat it as a rough guide.' }));
  if (r.batteryStart?.charging) card.append(el('p', { textContent: 'The phone was charging, which adds heat.' }));
  const tile = (l, x) => el('div', {}, el('span', { textContent: l }), el('b', { textContent: x }));
  card.append(el('div', { className: 'tiles' }, tile('Speed at the end', `${v.fps} fps`), tile('Late frames at the end', `${v.late}%`), tile('Slower when hot', `${Math.max(0, Math.round((v.slowdown - 1) * 100))}%`), tile('Detail at the end', `${NAMES[RUNGS[Math.round(v.rung)][0]]}, ${RUNGS[Math.round(v.rung)][1]} million points`)));
  card.append(el('h3', { textContent: `Cost of one frame at ${r.lines} lines, by minute` }), heatChart(r));
  return card;
}

function heatChart(r) {
  const W = 640, H = 190, L = 40, R = 92, T = 12, B = 26;
  const P = r.probes, top = Math.ceil(Math.max(LIMITS.frameMs * 1.25, ...P.map((p) => p.ms)) / 10) * 10, end = Math.max(1, P.at(-1).min);
  const x = (m) => L + m / end * (W - L - R), y = (v) => H - B - v / top * (H - T - B);
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'line', role: 'img', 'aria-label': `Frame cost went from ${P[0].ms} to ${P.at(-1).ms} milliseconds` });
  for (let v = 0; v <= top; v += 10) s.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, v));
  const stepMin = end > 6 ? 5 : 1;
  for (let m = 0; m <= end + 0.01; m += stepMin) s.append(svg('text', { x: x(m), y: H - 6, 'text-anchor': 'middle' }, m === 0 ? '0 min' : m));
  s.append(svg('line', { x1: L, x2: W - R, y1: y(LIMITS.frameMs), y2: y(LIMITS.frameMs), class: 'limit' }), svg('text', { x: W - R + 8, y: y(LIMITS.frameMs) + 4 }, `limit ${LIMITS.frameMs} ms`));
  s.append(svg('path', { d: P.map((p, i) => `${i ? 'L' : 'M'}${x(p.min).toFixed(1)} ${y(p.ms).toFixed(1)}`).join(''), class: 'data' }));
  const last = P.at(-1);
  s.append(svg('circle', { cx: x(last.min), cy: y(last.ms), r: 5, class: 'dot' }));
  if (Math.abs(y(last.ms) - y(LIMITS.frameMs)) > 14) s.append(svg('text', { x: x(last.min) + 11, y: y(last.ms) + 4, class: 'end' }, ms(last.ms)));
  // Tap or hover anywhere on the chart to read the nearest minute.
  const tip = svg('text', { x: L + 6, y: T + 6, class: 'end' }, ''), rule = svg('line', { y1: T, y2: H - B, class: 'rule', visibility: 'hidden' });
  s.append(rule, tip);
  s.addEventListener('pointermove', (e) => {
    const b = s.getBoundingClientRect(), m = ((e.clientX - b.left) / b.width * W - L) / (W - L - R) * end;
    const p = P.reduce((a, q) => Math.abs(q.min - m) < Math.abs(a.min - m) ? q : a);
    rule.setAttribute('x1', x(p.min)); rule.setAttribute('x2', x(p.min)); rule.setAttribute('visibility', 'visible');
    tip.textContent = `minute ${p.min.toFixed(0)}: ${ms(p.ms)}`;
  });
  s.addEventListener('pointerleave', () => { rule.setAttribute('visibility', 'hidden'); tip.textContent = ''; });
  return s;
}
