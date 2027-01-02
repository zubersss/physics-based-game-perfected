# The kingdom: where the work stands

For whoever goes on with this, a person or a program. The brief is the two texts *Start_Here* and *Claude_Final*; the plan of the land is `assets/kingdom/Green_Magus_World.json`. The game must stay playable after every step. What is written under "checked" has been run; everything else is said to be unchecked.

Everything so far was seen and run in a browser without a graphics card (software WebGPU). **Nothing has been run on an iPhone or any other phone, and no speed is claimed.**

## The plan

| Stage | What | State |
|---|---|---|
| A | The cut on its own ground; the kingdom's land, biomes, towns; The Overlook at true size | works; The Overlook still lacks its houses, water, animals, weather and sound |
| B | Walk from The Overlook through Bellwick to Rookhold's south gate: snow line, the dead, refugees, guards, first green leaves | nearly: see "Next" |
| C | Eastern bridge, Cinderwood and the Pall, the last defence | the dead are there; the Pall is not painted yet, the defence not begun |
| D | All three mountains, the cut on trees, houses and people, saves, hidden places, phones | the mountains' crowns can be cut; the rest not begun |

## Sources

| What | Commit |
|---|---|
| This game before the work (the comparison build) | `fd82d08` |
| Verdigris (`phsyicsbased` in the donor repository), never changed | `ff96eb0` |
| The Overlook (`snowworld` in the donor repository), never changed | `34a4f12` |

The original autumn valley is its own map as before (`public/maps/autumn`). The kingdom is a second one (`public/maps/kingdom`), picked in Settings or with `?map=kingdom`. Nothing of one is kept under the other's name.

## How to see it

`npm install`, `npm run dev`, then open the page with `?map=kingdom`. Space has a fourth button, Cut (key V). The dead, the guards and the travellers are only on this map.

## What works, and how it was checked

| What | Where | Checked with |
|---|---|---|
| The Verdigris cut: plane, what comes off, its weight, its slide, rest, and time turned back | `src/cut/`, `src/powers/blade.js` | `tools/checks/cut.mjs` compares with recordings of the original's own code: all the same. `cut-live.js`, `cut-crowns.js` in the running game: all three crowns come off and come back |
| The land of both original games at true size | `tools/maps/ground.py`, `src/world/load.js` | `tools/checks/same-land.mjs`: 36 tiles all the same |
| The original valley is as it was | | `check.mjs scene` and `tools/checks/autumn.py` against pictures of `fd82d08` |
| Towns: Rookhold with 2,216 buildings, Bellwick and five villages | `tools/maps/towns.py` | looked at |
| Split Crown after its picture | `tools/maps/{portrait,likeness,split_crown}.py` | compared picture with picture; what still differs is below |
| The dead: hear, come, seize, throw down; every power acts on them; loss and beginning again | `src/people/{horde,dead,fate}.js` | `tools/checks/dead.js`, all parts |
| Travellers on Kingsway, West road and East trade road: families with a handcart, the hurt held up, people running. They run from the dead, may leave the cart, and go round a fallen tree | `src/people/road.js`, `src/world/cart.js` | `tools/checks/road.js`, parts walk, hurt, flee, tree, gate, far |
| Guards at the gates, the roadblocks and the eastern bridge; the dead come at the roadblocks by themselves | `src/people/road.js` | `tools/checks/road.js`, parts guards, raid |

## Where it differs from the originals

**The cut.** The fine layer of cut ground is 0.5 m, the donor's 0.39 m. Pieces under 13 m obey the law for large bodies too. There is no healing by itself in the kingdom; Time Back takes back the last cut. The plain tap with Space is still Jump, so the donor's tap-cut works only while the Cut button is held. Trees, stones, houses and people are not yet cut by the plane. Blink, thousand cuts and the folded pocket have no place yet.

**The dead.** As many as the country asks for (up to 26, most at Cinderwood) instead of at most ten. By day in the green and the winter country they are mostly asleep. They go for villagers and guards too, who fall, lie and get up again; nobody dies and children are never touched. No ambush from the river.

**Split Crown.** The fine cracks, ledges and ice on the side you see from its viewpoint come out of the reference picture itself, laid on rock that can be cut. Still different: the summit's cap is darker, small firs on the left skyline and the wooded valley are missing, two thin trees are bushes, no winding road on the right shoulder. The sky is The Overlook's own. Crow's Tooth and White Watch have no picture to be measured by.

**The Overlook.** Missing so far: its houses, far hills, river water, footprints, sun flecks, animals, smoke, sound.

**Things on the map that the plan does not name:** 566 houses along Rookhold's streets, trees in yards, a spring for the autumn stream and one for The Overlook's river, roadblocks on the three roads. The cathedral is this game's own church at its own size.

## Next

1. Fell a tree of each country with the same cast; break a house; walk the whole route from The Overlook to the gate and time it.
2. The Overlook's houses, water, animals, sound.
3. The Pall: its ground, air, light; Cinderwood in ruins.
4. Water in the lakes. The last defence. The cut on everything that is not land.

## How to check

One kingdom game at a time: two do not fit into 15 GB of memory.

```
npm run build
node tools/checks/same-land.mjs
node tools/checks/cut.mjs
ARGS=walk,hurt MAP=kingdom node tools/check.mjs eval .cache/road tools/checks/road.js walk
ARGS=hunt      MAP=kingdom node tools/check.mjs eval .cache/dead tools/checks/dead.js hunt
ARGS=split_crown MAP=kingdom node tools/check.mjs eval .cache/crowns tools/checks/cut-crowns.js split_crown
```
