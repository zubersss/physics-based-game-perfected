# Assets

Everything seen in the game starts from a scan, a sculpted body or a captured movement. Raw downloads sit in `assets/raw/`, which is not committed.

## Scans

All CC0 except the elevation data, which is public domain.

| Used for | From |
|---|---|
| Tree and shrub wood | Poly Haven `tree_small_02`, `jacaranda_tree`, `searsia_lucida`, `searsia_burchellii`, bark `bark_brown_02` |
| Splinters in broken trunks | Poly Haven `bark_debris_01` |
| Leaves | ambientCG `LeafSet007`, `LeafSet021`, `LeafSet027`, `LeafSet028` |
| Stones | Poly Haven `rock_moss_set_01`, `rock_moss_set_02` |
| Cliffs | Poly Haven `namaqualand_cliff_01`, `namaqualand_cliff_02` |
| Ground | ambientCG `Grass004`, `Moss002`; Poly Haven `leaves_forest_ground`, `brown_mud_leaves_01`, `ganges_river_pebbles` |
| Grass and weeds | Poly Haven `grass_medium_01`, `grass_medium_02`, `celandine_01`, `shrub_01`, `weed_plant_02`, `dandelion_01`, `nettle_plant`, `fern_02` |
| Houses, towns and the bridge | Poly Haven surfaces `beam_wall_01`, `worn_mossy_plasterwall`, `reed_roof_03`, `roof_slates_02`, `clay_roof_tiles_02`, `medieval_blocks_02`, `hessian_230`, `cobblestone_floor_04`; objects `large_castle_door`, `modular_wooden_pier`, `modular_fort_01`, `rock_moss_set_01` |
| Things about the hamlets | Poly Haven `wooden_barrels_01`, `wooden_bucket_01`, `wicker_basket_01`, `wicker_basket_02`, `wooden_crate_02`, `wooden_ladder`, `wooden_lantern_01`, `spinning_wheel_01`, `wooden_stool_01`, `wooden_table_02`, `tree_stump_01`, `wooden_axe`, `wooden_broom`, `jug_01`, `stone_fire_pit`, `dead_tree_trunk_02`, `painted_wooden_bench`, `horse_statue_01`, `ceramic_vase_01`, `food_apple_01`, `wine_barrel_01` |
| Tools in their hands | Poly Haven `wooden_hammer_01`, `handsaw_wood`, `rusted_spade_01`, `Ukulele_01` (played as a small fiddle), `wooden_bowl_02`; the axe, broom, bucket and baskets are those above |
| Cloth | Poly Haven `velour_velvet`, `crepe_satin`, `rough_linen`, `poly_wool_herringbone`, `hessian_230`, `floral_jacquard`, `quatrefoil_jacquard_fabric`, `brown_leather` |
| Sky | Poly Haven `kloppenheim_06_puresky` |
| Shape of the hills | USGS elevation of the White River valley in Vermont, through the public Terrain Tiles set |

The sheets the game starts with are made from the 1K scans. `python tools/assets/finer.py` fetches the same scans at 2K and 4K (the sky at 8K), and `python tools/assets/textures.py <ktx> <kind> fine` writes only the extra levels, to `public/maps/autumn/fine/` and `public/people/fine/`. The game lays them on top while you play.

## People and animals

| Used for | From | Terms |
|---|---|---|
| Bodies, faces, hands, skins, hair | MakeHuman, from the `ara3d-data` package and the data folder of MPFB2 | CC0 |
| Deer, doe, rabbit | Snabisch, OpenGameArt | CC0 |
| Chicken | Čestmír Dammer and Snabisch, OpenGameArt | CC0 |
| Raven | Teh_Bucket, OpenGameArt | CC0 |
| Sounds | `fastmotion_sfx` package | CC0 |
| Voices and blows of the dead, his heart and breath (`public/sounds/dead.ogg`) | The Overlook (`snowworld`), made by its own `tools/sound/make.py`; put together by `tools/maps/voices.mjs` | Our own |
| Steps of the dead in snow, in the same file | FSD50K clips 187381, 231852, 262699, 379212, 422630 | CC0 |

The robes and clothes are cut and draped in Blender over the bodies. The animals came with a run, a look and little else; their walking, lying down, washing, sparring, scratching and pecking are posed on their own skeletons in `tools/assets/gaits.py`.

## Movement

All human movement is motion capture from the Carnegie Mellon Graphics Lab, so **there is nothing for you to download**. It is free to use, also in something sold, as long as the captured data itself is not sold on. Its credit line is on the Settings page:

> The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

| For | Clips |
|---|---|
| Getting about | idle `77_02`, stroll `12_02`, walk `08_02`, jog `16_36`, run `16_46`, hop `118_01` |
| Work and rest, alone | throw `13_28`, raise `14_26`, circle `13_26`, call `14_26`, sweep `13_23`, chop `79_01`, rake `80_34`, sit `13_04`, rest `82_05`, talk `19_08`, listen `18_08`, cower `79_73`, pick `80_08`, hammer `62_07`, reach `13_20`, dig `79_04`, saw `62_03`, knead `79_14`, stir `79_13`, slice `79_10`, sew `79_05`, scrub `79_44`, weed `80_09`, strew `80_20`, fiddle `80_36`, drum `79_18`, hawk `80_14`, deal `79_16`, pay `80_06`, eat `79_42`, drink `79_33`, yawn `113_23`, laugh `79_70`, cheer `79_69`, weep `79_72`, bow `113_02`, curtsey `113_03`, wave `143_25`, wings `143_36`, peep `143_33`, caper `113_04`, ape `28_15` |
| Two at once, taken from a pair captured together or fitted to each other | dance `60_12`, jig `93_04`, hold `22_05`, kiss `22_04`, ring `20_09`, bench `18_12`, quarrel `18_10` |
| The magus' spells | push `80_21`, haul `80_12`, fan `79_92`, wheel `15_08`, crawl `79_02`, brace `81_10`, dart `55_22`, cast `120_03`, smite `56_08`, lash `124_07`, crown `13_27`, staccato `120_04`, beam `54_16`, hoist `120_04`, slam `120_04`, hew `02_07`, orbit `55_03`, pound `80_71`, hover `56_03`, hurl `124_01`, pitch `124_13`, well `120_04`, pour `120_04`, tide `120_04`, jabs `143_23`, clutch `55_23`, halt `13_27`, still `12_04`, bow `79_86`, usher `13_27`, clock `14_25`, flutter `54_24`, stride `120_04`, reel `62_21`, whisk `05_12`, tear `80_72`, weave `55_03`, burst `13_27` |

The movements of the dead and his falls, struggles and rising (`public/people/dead.bin`) are The Overlook's, from the same database (subjects 19, 30, 54, 55, 77, 80, 90, 91, 104, 105, 120, 128, 137, 139, 140 and others; the full list with times is in `tools/motion/acts.py` there). `tools/maps/motion.mjs` puts them onto the bodies used here.

To swap or add clips, put the `.bvh` files in `data/<subject>/<clip>.bvh`, name them in `CLIPS` in `tools/assets/moves.py`, and run it.

## Sites the build used

| Address | Why |
|---|---|
| `polyhaven.com`, `api.polyhaven.com`, `dl.polyhaven.org`, `cdn.polyhaven.com` | Scans |
| `ambientcg.com`, `acg-download.struffelproductions.com` | Scans; the second is where its files come from |
| `github.com`, `registry.npmjs.org` | Human bodies, motion capture, animals, sounds |
| `s3.amazonaws.com` | Elevation |

Playing the game needs none of them: everything is in the page.
