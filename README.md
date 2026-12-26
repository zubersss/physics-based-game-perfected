# Green Magus

A physics sandbox for the phone browser. You are a green-robed magus who commands wind, storm, time, space, gravity and water. Target: Samsung S23 Ultra, Chrome, landscape, full screen.

| Stage | What it delivers | State |
|---|---|---|
| 1 | Empty scene and phone speed test | done |
| 2 | One still view that matches a painting | built, waiting to be judged |
| 3 | The magus walking, running and casting | built, waiting to be judged |
| 4 | Wind and water | built, waiting to be judged |
| 5 | Villagers and animals | built, waiting to be judged |
| 6 | The powers | built, waiting to be judged |

**Not timed on the phone since stage 2.** The last phone run was before the 10 km map, the people and the powers.

The autumn map is 10.24 km across: a walled city (Aldermoor), three towns, 11 hamlets, 36 streams, 156 cliffs. Only the half kilometre around you is in memory. Each map is its own folder under `public/maps/`, picked in Settings, one loaded at a time. The other maps are named there but not built. Settings also has a list of places to go to.

## The people and the animals

People belong to a household and a trade, and fill their day themselves. In the morning they fetch water, sweep and feed the hens; by day they hammer, saw, chop, dig, rake, knead, sew, keep a stall or shop at one; at sunset there is a fiddle and dancing; at night they go in. Couples meet, walk hand in hand, kiss and sometimes quarrel. Children play tag and trail after the magus. Come close and you hear a line of what they say. Break something and they run; put it right and they thank you.

Deer live in herds that feed, drink, lie down and keep one head up. Stags spar and call, fawns stay by their mothers. Rabbits play, hens lead chicks and come to corn, ravens sit on roofs and squabble. They are wary first and run when you come too near.

## Playing

- **Left thumb** moves. Push further to run.
- **Right thumb** looks: drag anywhere on the right.
- **Four buttons** in the corner are what the chosen power can do. Look at something and press; hold for more, and drag the same thumb to look about meanwhile. The small dot in the view opens into brackets when it has hold of someone or something. The chip above the buttons changes the power and opens Settings.
- **On the world itself**: a quick tap is the simplest blow of each power, at that very place. A finger that rests there does what the power does best and goes on pointing.

| Power | Buttons | A tap |
|---|---|---|
| Wind | **Gust**: gather a gale, let it go. **River**: a road of air that carries leaves, barrels, people and you. **Twister**: goes where you look, then wanders. **Fly**: climb where you look | a gust |
| Storm | **Lightning**: from the hands, held it burns on and leaps to whoever is near. **Strike**: out of the sky, walks where you look. **Storm**: the weather. **Ball**: roll it up, steer it, throw it | a bolt |
| Time | **Stop**: everything but you. **Back**: people walk back the way they came, what is broken mends, the sun returns. **Fast**: the hours race. **Age**: a tree withers, a house falls to ruin, the living grow young | a slow place |
| Space | **Bend**: the land folds and what you look at comes to you; let go and you are there, or the person or animal is beside you. **Jump**: at once wherever you look, however far. **Endless**: a few steps of ground that never end, for whoever is shut in | a jump |
| Gravity | **Lighter** and **Heavier**: a place whose weight is yours, from everything loose floating to bare trees, kneeling people and cracked ground. **Throw**: lift something, throw it. **Release**: as it was | a crushing blow |
| Water | **Serpent**: a living stream that winds round what you look at. **Wave**: hold it back to make it higher. **Bubble**: lifts someone and floats where you look. **Freeze**: ice grows where you look | a ball of water |

On a computer: W A S D, mouse, keys 1 to 6 for the powers, Z X C V for the buttons, right mouse button for the resting finger.

## Run it

```
npm install
npm run dev        # open the address it prints; phones need https for WebGPU
npm run build      # finished page in dist/
```

## Checks

After `npm run build`:

| Command | What it shows |
|---|---|
| `node tools/check.mjs scene` | the page starts, both thumbs work, pictures in `.cache/` |
| `node tools/check.mjs quick`, `heat`, `room`, `webgl` | the three tests run to the end, and the WebGL2 fallback works |
| `node tools/checks/touch.mjs` | real fingers on every control, alone and together |
| `node tools/check.mjs eval .cache/check tools/checks/moves.js` | every button has a movement of its own, shows within a tenth of a second and leaves nothing running |
| `node tools/check.mjs eval .cache/check tools/checks/powers.js` | what each power promises: the land folds and brings you there, weight comes and goes, time stops and runs back, things fall, break, freeze, return |
| `node tools/check.mjs eval .cache/check tools/checks/towns.js` | every kind of town building breaks when struck and comes back whole |
| `node tools/check.mjs eval .cache/check tools/checks/people.js` | people take up every trade, court, talk, flee and sleep; herds and hens live their day |
| `node tools/check.mjs eval .cache/check tools/checks/counts.js` | draw calls and triangles all over the map, on each step |

`SHARE=0/3` in front runs a third of `quick`, `powers.js`, `moves.js`, `people.js`, `towns.js` or `counts.js`, so three can run side by side. They use a software graphics chip, so they say nothing about phone speed. Only the phone can.

## Where things are

| Path | What it does |
|---|---|
| `src/engine/stage.js` | Renderer, picture pipeline, pacing |
| `src/engine/steady.js` | Rebuilds the full picture from smaller ones, clean in motion and in smoke |
| `src/engine/glow.js` | The glow round bright things, in compute shaders |
| `src/engine/rows.js` | Sends only the changed lines of a sheet to the graphics chip |
| `src/engine/detail.js` | How much is drawn: the ladder, and what moves the game up and down it |
| `src/world/finer.js` | Sharper surfaces, fetched while you play |
| `src/world/valley.js` | Puts a map together |
| `src/world/window.js`, `tile.js`, `tile.worker.js` | The moving window of ground around you, made in background threads |
| `src/world/light.js`, `hours.js`, `shadows.js` | Sun, baked light, haze, the hours of the day, shadows |
| `src/world/land.js`, `trees.js`, `grass.js`, `water.js`, `places.js` | Ground and stones, trees, ground cover, streams, houses and cliffs |
| `src/sim/` | Wind, grass, water, leaves and dust, on the graphics chip |
| `src/people/magus.js`, `people.js`, `pose.js` | The magus, and how bodies move and are drawn |
| `src/people/town.js`, `person.js`, `paths.js`, `folk.js`, `words.js` | Where there is work and company, what a person does with a day, how they find the way, what they say |
| `src/people/wild.js`, `animals.js` | What animals do with theirs |
| `src/powers/` | One file for each of the six powers, `cast.js` how a press becomes a cast and what he looks at, `show.js` what magic looks like, `plates.js` cracked and endless ground, `powers.js` how the world answers; how houses and trees break, rigid bodies |
| `src/world/bend.js` | The fold in the land: every surface goes through it on its way to the glass |
| `src/input/thumbs.js`, `src/ui/` | Thumbs, the buttons, Settings |
| `src/speedtest/` | Timing on the real map, results panel |
| `tools/assets/` | Blender and KTX2 tools: cut, build, place, bake, pack |
| `docs/ASSETS.md` | Scans, bodies, movement and sounds used, and their licences |

## Speed

There are no fixed caps on triangles, draw calls, picture size or download. One thing must hold: every frame is ready in time (30 a second, or 60 if chosen in Settings), also after 15 minutes when the phone is hot.

`src/engine/detail.js` is a ladder of 18 rungs in three steps: plain, rich and richest. The game starts on the rung the phone held last time. While the graphics chip and the processor have time to spare it climbs: more points drawn, fine trees, houses and stones farther out, denser grass, sharper shadows and reflections, light shafts, more people about. When either runs short it steps down again.

The picture is drawn smaller than the screen and rebuilt from one frame to the next. `src/engine/steady.js` follows every point with its own motion, starts new ones soft instead of speckled, and gives smoke, dust and shadows that change in place to all points at once. No film grain is added.

Nothing is made ready in the middle of play. While the map loads, every spell, every kind of debris and a broken house are drawn once out of sight (`Powers.rehearse`, `Stage.prepare`), so the first blow does not stall. Heavy work is shared out: one tree is cut in a frame, houses come apart within a time budget, and one kind of thing is looked round for at a time.

The surfaces start small, so the game starts soon. `src/world/finer.js` then fetches sheets twice as sharp (four times for loose things and the sky) while you play. No page can ask a phone how much picture memory it has, so before each sheet it writes down which one it is trying. If the phone closes the page, the next start stops before that sheet.

Settings has three tests. The quick test draws the first view off-screen on several rungs and counts finished frames, so the screen's refresh rate cannot hide the cost. It then leaves out one part at a time to show what each costs, and times the processor while walking and while a house comes down. The heat test plays for 15 minutes, casting as it goes, and once a minute checks how much speed heat has taken. The memory test fills picture memory until the phone says no; if it closes the page, the result is there on the next start.

### Counted all over the map, with everyone out of doors

| Step | Draw calls | Triangles | Triangles in a middling view |
|---|---|---|---|
| Plain | up to 130, 164 on a frame that redraws shadows | up to 1.0 million, 1.2 with shadows | 450,000 |
| Rich | up to 138, 171 | up to 1.2 million, 1.4 | 620,000 |
| Richest | up to 166, 201 | up to 1.5 million, 1.8 | 860,000 |

Counted in 720 views; the most are in the towns' squares, with up to 142 people about.

First load: 163 MB. Sharper surfaces fetched while playing: 355 MB. No test on a real phone has yet shown how far one can climb.
