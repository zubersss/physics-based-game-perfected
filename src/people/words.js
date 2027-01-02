// What people say. A line or two, over the head of whoever is speaking, when
// you are close enough to hear.
const SAY = {
  greet: ['Good day to you.', 'Morning, neighbour.', 'There you are.', 'Well met.', 'How is the family?', 'You look well.'],
  chat: ['Frost by the week’s end, I say.', 'The maples never burned so bright.', 'My brother walked in from Hazelford.', 'Did you hear the owls last night?', 'The brook is low for the season.', 'They want nine pence for a goose now.', 'I dreamt of the sea again.', 'Your girl has grown a hand taller.', 'Someone left the gate open. Again.', 'Good apples this year.', 'The miller says it will hold dry.', 'I mended that roof twice. Twice!', 'She said yes, you know.', 'There were deer in the lane at dawn.'],
  reply: ['Is that so?', 'You don’t say.', 'I told them the same.', 'Ha! True enough.', 'Best not think on it.', 'We shall see.', 'My thoughts exactly.', 'Never in my life.'],
  love: ['I looked for you at the well.', 'Walk a little further with me.', 'Your hands are cold.', 'Stay until the lamps are lit.', 'I would know your step anywhere.', 'Marry me when the leaves are down.', 'You have a leaf in your hair.', 'Say it again.'],
  sell: ['Apples! Sweet and sound!', 'Fresh this morning!', 'Come, feel the weight of it.', 'Two for a penny, three for a smile.', 'Best cloth this side of Aldermoor!', 'Honey! Heather honey!'],
  buy: ['How much for these?', 'You said four last week.', 'I’ll take the basket.', 'Fair enough.', 'Are they this year’s?'],
  play: ['You’re it!', 'Can’t catch me!', 'Not fair!', 'Again! Again!', 'I’m a hawk!', 'Wait for me!'],
  work: ['This one’s stubborn.', 'Nearly there.', 'My back, my back.', 'One more, then supper.', 'Hold still, you.'],
  magus: ['The green one! Look!', 'Good day, Magus.', 'Will you make it rain, Magus?', 'My gran says you are older than the oak.', 'Mind the thatch this time, if you please.', 'Bless you for the wind on washing day.', 'Do the leaves! Do the leaves!'],
  awe: ['Did you see that?', 'Oh…', 'By the old oak!', 'Stand back, all of you!', 'He did that with his hands!'],
  fright: ['Run!', 'Get inside!', 'Mercy!', 'Take the children!', 'Not the house!'],
  road: ['Is it far to Rookhold?', 'Keep walking. Don’t look back.', 'They came out of the woods.', 'Mother wouldn’t leave the house.', 'Stay close to me.', 'They will let us in. They must.', 'I left the door open. Why did I leave it open?', 'My feet are done.'],
  usher: ['Inside, all of you!', 'Keep to the lane!', 'Straight on to the market!', 'Move along, don’t stop here!', 'Leave the cart if you must!'], guard: ['Hold the line!', 'Stay behind me!', 'Here they come!', 'Down with you!'],
  fire: ['Fire! Bring water!', 'To the well! Quick!', 'The thatch is burning!', 'Buckets! Buckets!'], saved: ['It’s out! It’s out!', 'That was the last of it.', 'We saved the roof!'],
  after: ['Is everyone whole?', 'I thought the sky was coming down.', 'My knees are still shaking.', 'Somebody should have words with him.', 'Never seen the like.'],
  loss: ['Forty years that stood.', 'My mother was born in that room.', 'Everything we had…'],
  mend: ['It’s… it’s back. All of it!', 'As if it had never happened!', 'Bless you, Magus!'],
  music: ['That’s the one my father played!', 'Once more round!', 'Clap, clap!'], supper: ['Come and eat while it’s hot.', 'Pass the bread.', 'Turnip again.'], night: ['Bank the fire.', 'Lamps out soon.', 'Sleep well.'],
};

export class Words {
  constructor(stage, map) { this.stage = stage; this.map = map; this.said = new Map(); this.quiet = 0; this.live = []; const root = this.root = document.createElement('div'); root.id = 'words'; root.setAttribute('aria-hidden', 'true'); document.body.append(root); }
  // Nothing solid between the eye and the head.
  open(p) { const { solids } = this.map, c = this.stage.camera.position, h = p.it.pose, i = h.B.at.head * 3; for (let k = 1; k < 9; k++) { const t = k / 9; if (solids.hit(c.x + (h.p[i] - c.x) * t, c.y + (h.p[i + 1] - c.y) * t, c.z + (h.p[i + 2] - c.z) * t, 0.05, true)) return false; } return true; }
  // A line on some matter, not the one that was last said about it.
  line(topic) { const all = SAY[topic]; if (!all) return null; let i = Math.floor(Math.random() * all.length); if (i === this.said.get(topic)) i = (i + 1) % all.length; this.said.set(topic, i); return all[i]; }
  say(p, topic, reach = 9) {
    if (this.quiet > 0 || this.live.length > 1 || p.it?.hidden || this.live.some((s) => s.p === p)) return false; const c = this.stage.camera.position; if (Math.hypot(p.x - c.x, p.z - c.z) > reach + 3 || !this.open(p)) return false; const text = this.line(topic); if (!text) return false;
    const el = document.createElement('p'); el.textContent = text; this.root.append(el); this.live.push({ p, el, t: 0, long: 1.6 + text.length * 0.055, reach }); this.quiet = 0.9; return true;
  }
  update(dt, frustum) {
    this.quiet -= dt; const { camera, canvas } = this.stage, w = canvas.clientWidth, h = canvas.clientHeight; for (const s of [...this.live]) {
      s.t += dt; const { p, el } = s, d = Math.hypot(p.x - camera.position.x, p.z - camera.position.z), gone = s.t > s.long || p.it.gone || p.it.hidden || d > s.reach + 5; if (gone) { el.remove(); this.live.splice(this.live.indexOf(s), 1); continue; }
      const head = p.it.pose, i = head.B.at.head * 3, v = this.at ??= camera.position.clone(); v.set(head.p[i], head.p[i + 1] + 0.36, head.p[i + 2]).project(camera); const seen = v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1.1 && frustum.intersectsSphere(p.it.ball), k = Math.min(1, s.t / 0.18, (s.long - s.t) / 0.3); el.style.opacity = seen ? k : 0; el.style.transform = `translate(${((v.x + 1) / 2 * w).toFixed(1)}px, ${((1 - v.y) / 2 * h).toFixed(1)}px) translate(-50%, -100%)`;
    }
  }
  clear() { for (const s of this.live) s.el.remove(); this.live = []; }
  close() { this.clear(); this.root.remove(); }
}
