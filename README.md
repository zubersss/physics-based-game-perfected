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

The autumn map is 10.24 km across: 11 hamlets, 71 houses, 36 streams, 156 cliffs. Only the half kilometre around you is in memory. Each map is its own folder under `public/maps/`, picked in Settings, one loaded at a time. The other maps are named there but not built.

## Playing

- **Left thumb** moves. Push further to run.
- **Right thumb** looks. A quick tap casts at that spot; press and hold for the stronger form, and slide to steer it.
- **The round button** opens the six powers and Settings. Hold it and slide to a power, or tap twice.

| Power | Tap | Hold |
|---|---|---|
| Wind | throw a gust | raise a whirlwind |
| Storm | strike with lightning | call the storm |
| Time | slow a place | turn time back: houses and trees rebuild |
| Space | step there | open a rift, which swallows things and drops them elsewhere |
| Gravity | grab and throw, or crush | make a place weightless |
| Water | throw a wave | freeze |

On a computer: W A S D, mouse, keys 1 to 6.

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
| `node tools/check.mjs quick`, `heat`, `webgl` | both speed tests run to the end, and the WebGL2 fallback works |
| `node tools/check.mjs eval .cache/check tools/checks/powers.js` | what each power promises: things fall, break, freeze, return |
| `node tools/check.mjs eval .cache/check tools/checks/counts.js` | draw calls and triangles all over the map |

`SHARE=0/3` in front runs a third of `quick`, `powers.js` or `counts.js`, so three can run side by side. They use a software graphics chip, so they say nothing about phone speed. Only the phone can.

## Where things are

| Path | What it does |
|---|---|
| `src/engine/stage.js` | Renderer, picture pipeline, brushwork, 30 fps pacing, the speed limits |
| `src/world/valley.js` | Puts a map together |
| `src/world/window.js`, `tile.js`, `tile.worker.js` | The moving window of ground around you, made in background threads |
| `src/world/light.js`, `hours.js`, `shadows.js` | Sun, baked light, haze, the hours of the day, shadows |
| `src/world/land.js`, `trees.js`, `grass.js`, `water.js`, `places.js` | Ground and stones, trees, ground cover, streams, houses and cliffs |
| `src/sim/` | Wind, grass, water, leaves and dust, on the graphics chip |
| `src/people/` | The magus, villagers and animals, and how they move |
| `src/powers/` | The six powers, how houses and trees break, rigid bodies |
| `src/input/thumbs.js`, `src/ui/` | Thumbs, the powers' fan, Settings |
| `src/speedtest/` | Timing on the real map, results panel |
| `tools/assets/` | Blender and KTX2 tools: cut, build, place, bake, pack |
| `docs/ASSETS.md` | Scans, bodies, movement and sounds used, and their licences |

## Speed

The quick test draws the first view off-screen as fast as the graphics chip allows and counts finished frames, so the screen's refresh rate cannot hide the cost. It then leaves out one part at a time to show what each costs, and times the processor while walking and while a house comes down. The heat test plays for 15 minutes at 30 fps, casting as it goes, and once a minute checks how much speed heat has taken.

If frames start to come late, the game draws a little more coarsely (from 70% of the lines down to 50% at most) and goes back when there is room.

### Counted in 480 views over the whole map

| | Highest | On a frame that redraws shadows | Limit |
|---|---|---|---|
| Draw calls | 118 | 145 | 200 |
| Triangles | about 596,000 | about 891,000 | 1,000,000 |

First load: about 130 MB of 150 MB.
