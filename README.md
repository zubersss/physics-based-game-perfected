# Green Magus

A physics sandbox for the phone browser. Target: Samsung S23 Ultra, Chrome, landscape, full screen.

**Now at stage 2 of 6:** one still view of the autumn valley, laid out from a painting, waiting for approval. Each stage waits for approval before the next begins.

| Stage | What it delivers | State |
|---|---|---|
| 1 | Empty scene and phone speed test | first run failed when hot; savings made since |
| 2 | One still view that matches a painting | ready to be judged; not yet timed on the phone |
| 3 | The magus walking, running and casting | |
| 4 | Wind and water | |
| 5 | Villagers and animals | |
| 6 | The other powers, one at a time | |

Still to come in this valley: the hamlet of five houses, the cliff and the hero tree. Baked light exists for the painting's afternoon only; morning, noon, sunset and night follow once nothing more will be moved.

## Run it

```
npm install
npm run dev        # open the address it prints; phones need https for WebGPU
npm run build      # finished page in dist/
```

`npm run build && node tools/check.mjs scene` opens the page in Chromium with a software graphics chip and checks that it works. The other modes are `quick`, `heat` and `webgl`. It says nothing about phone speed; only the phone can.

## Where things are

| Path | What it does |
|---|---|
| `src/engine/stage.js` | Renderer, picture pipeline, 30 fps pacing, the speed limits |
| `src/world/valley.js` | Puts the valley together |
| `src/world/light.js` | Sun, baked light, haze, and the one surface model everything shares |
| `src/world/land.js`, `trees.js`, `grass.js`, `water.js` | Ground and stones, trees near and far, ground cover, the stream |
| `src/world/shadows.js` | All tree shadows in about a dozen draw calls |
| `src/world/scatter.js` | Fills in ground cover around the eye |
| `src/input/thumbs.js` | Left thumb moves, right thumb looks |
| `src/speedtest/` | Timing on the real valley, results panel |
| `tools/assets/` | Blender and KTX2 tools: cut, build, place, bake, pack |
| `tools/check.mjs` | Page checks |
| `public/valley/` | What those tools made |
| `docs/ASSETS.md` | Scans used and their licences, motion clips |

## How speed is measured

The quick test draws the painting's view off-screen as fast as the graphics chip allows and counts finished frames, so the screen's refresh rate cannot hide the cost. It then leaves out one part at a time to show what each costs. The heat test strolls through the valley at 30 fps for 15 minutes and once a minute checks how much speed heat has taken.

If frames start to come late, the game draws a little more coarsely (from 70% of the lines down to 50% at most) and goes back when there is room.

### Counted from 440 views across the plot

| | Highest | On a frame that redraws shadows | Limit |
|---|---|---|---|
| Draw calls | 143 | 173 | 200 |
| Triangles | 604,012 | 914,352 | 1,000,000 |

Download: about 52 MB of 150 MB.

### First run on the S23 Ultra, 24 December 2026

Inside the Claude app, charging, before the savings below.

| | Cool | Hot, from minute 4 | Limit |
|---|---|---|---|
| Full load, graphics | 23.6 ms at 648 lines | 35.7 ms | 24 ms |
| Speed | 30 fps | 25 fps | 30 fps |
| Processor, typical frame | 6 to 9 ms | about 10 ms | 8 ms |

The phone draws about 1.5 times slower once hot, so a frame has to cost about **16 ms on a cool phone** to stay inside 24 ms after 15 minutes. That is the working budget.

The test then used stand-in shapes, not the valley. Savings made since: the picture is capped at 2 million pixels, colour and motion buffers take half the memory, leaf positions are worked out once, and still objects are recorded once and replayed. Their effect on the phone has not been measured yet.

