# Green Magus physics experiment

This branch layers spell interactions on the game's existing Three.js and Rapier world. The kingdom opts in only when the URL includes `physics=magus`. No changes to the kingdom data, assets, controls or save format are required.

## Run from the repository root

```sh
npm ci
node --test src/magus-physics/tests/*.test.js
npm run build
npm run dev
```

Use the dev server's game URL with `?map=kingdom&physics=magus`. Use `?map=kingdom` for the original behavior. Both runs need the normal game assets in `public/`. The unit and integration tests use small terrain and house fixtures and work without these assets.

## Interactions to try

1. Stop time, kick a loose beam several times and release it toward a standing tree. Check for one launch and a break in the direction of the blow. Try the same angle on a charred trunk.
2. Strike one post of a house repeatedly with a boulder. Watch that post and its supported pieces. Compare a glancing blow with a square hit. Stray nearby objects should leave the house intact.
3. Burst water onto a slope in the snow. A fallen trunk can block the runoff. Lift it with gravity, then freeze the pool. Check that walking on local ice works after the frost spell ends in the cold.
4. Strike ice with lightning. Check the steam and the path through liquid, then use frost to interrupt the path. Try Spatial Cut across a sheet on the ground. Only the intersected strip should open.
5. Drop the same boulder onto thin and thick local ice from the same height. A hard strike can open one cell and let the boulder through. Drop wood into liquid and compare how quickly it rises.
6. Move snow with wind, compress it with gravity, melt it near a fire, then rewind a small area. Cross a streaming boundary and return. Travel or restart and verify that old debris forces and surface effects are gone.

## Integration boundaries

- `engine.js` connects spells to the simulation. `field.js` keeps a 96 by 96 metre patch in world coordinates, a cache of up to 128 recently changed tiles, and a circular history of 24 samples. History covers about six seconds of active simulation. Unloaded tiles are paused and cache eviction discards their changes.
- `surface.js` exchanges liquid across adjacent cells at 10 Hz. Heat and frost convert snow, water and ice in water-equivalent depths. Casts add water. The large river system keeps its own simulation. Local barriers affect local runoff. This is a height field with closed edges, so caves, spray, sub-cell channels and a permanent kingdom-wide flood are outside its scope.
- `view.js` draws the changed surface in one transparent mesh. It shares the game's spell materials and lighting. `conduction.js` follows wet connected paths and limits hits to once per target per pulse.
- `sheets.js` uses up to 128 one-metre Rapier collision tiles under nearby props on local ice. Impact resistance rises with ice thickness. Released water can refreeze. Liquid uses a size-based buoyancy estimate and a short splash displaces water into open neighbours. Large objects use their centres for coverage, and crowded scenes may exhaust the tile budget. Native rivers retain the original buoyancy and currents.
- `stasis.js` stores motion for loose Rapier props. `impacts.js` reads fixed-step contacts and sends a bounded number of hits to the original tree and structural collapse code. Large terrain pieces stay with the existing cutter. A ground cut opens ice by converting it to water. Ice fragments are not separate rigid bodies.
- Glue lives in `src/powers/{powers,bodies,blade,storm,weave}.js` and `src/people/{magus,horde}.js`. Keep map generation, placement and art changes on the map branch. Recheck both branches before integrating.

## Device checks before enabling by default

Compare identical routes and casts with the flag off and on. Record frame times and memory during a dense village collapse, a winter storm, a long traversal and a restart on an actual phone. Check both rendering backends where available. The automated fixtures cannot measure performance on an iPhone or prove that every streamed asset renders correctly.
