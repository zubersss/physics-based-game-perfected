# Green Magus

A physics sandbox for the phone browser. Target: Samsung S23 Ultra, Chrome, landscape, full screen.

**Now at stage 1 of 6:** an empty 250 x 250 m plot and a speed test. Each stage waits for approval before the next begins.

| Stage | What it delivers | State |
|---|---|---|
| 1 | Empty scene and phone speed test | ready to test |
| 2 | One still view that matches a painting | waiting for the paintings |
| 3 | The magus walking, running and casting | |
| 4 | Wind and water | |
| 5 | Villagers and animals | |
| 6 | The other powers, one at a time | |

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
| `src/world/emptyValley.js` | Sky, sun, haze and ground |
| `src/input/thumbs.js` | Left thumb moves, right thumb looks |
| `src/speedtest/` | Test loads, timing, results panel |
| `tools/` | Texture compression through Blender and KTX2, page checks |
| `docs/ASSETS.md` | Asset sites to allow, motion clips to download |

## How speed is measured

The quick test draws off-screen as fast as the graphics chip allows and counts finished frames, so the screen's refresh rate cannot hide the cost. The heat test plays at 30 fps for 15 minutes with a full frame's load (about 926,000 triangles, 194 draw calls) and once a minute checks how much speed heat has taken.

The boulders, leaves and grass in the test are measuring weights, not game art.
