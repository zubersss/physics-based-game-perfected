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
| Cloth | Poly Haven `velour_velvet`, `crepe_satin`, `rough_linen`, `poly_wool_herringbone`, `hessian_230`, `floral_jacquard`, `quatrefoil_jacquard_fabric`, `brown_leather` |
| Sky | Poly Haven `kloppenheim_06_puresky` |
| Shape of the hills | USGS elevation of the White River valley in Vermont, through the public Terrain Tiles set |

## People and animals

| Used for | From | Terms |
|---|---|---|
| Bodies, faces, hands, skins, hair | MakeHuman, from the `ara3d-data` package and the data folder of MPFB2 | CC0 |
| Deer, doe, rabbit | Snabisch, OpenGameArt | CC0 |
| Chicken | Čestmír Dammer and Snabisch, OpenGameArt | CC0 |
| Raven | Teh_Bucket, OpenGameArt | CC0 |
| Sounds | `fastmotion_sfx` package | CC0 |

The robes and clothes are cut and draped in Blender over the bodies.

## Movement

All human movement is motion capture from the Carnegie Mellon Graphics Lab, so **there is nothing for you to download**. It is free to use, also in something sold, as long as the captured data itself is not sold on. Its credit line is on the Settings page:

> The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

| In the game | Clip | | In the game | Clip |
|---|---|---|---|---|
| Standing | 77_02 | | Chopping | 79_01 |
| Walking | 07_01 | | Raking | 79_04 |
| Strolling | 07_04 | | Sitting | 13_04 |
| Jogging | 02_03 | | Resting | 82_05 |
| Running | 35_22 | | Talking | 19_08 |
| Throwing a spell | 13_28 | | Listening | 18_08 |
| Raising, calling | 14_26 | | Cowering | 79_73 |
| Circling arms | 13_26 | | Picking up | 80_08 |
| Sweeping | 13_23 | | Hammering | 62_07 |
| Hopping | 118_01 | | Reaching up | 13_20 |

To swap or add clips, put the `.bvh` files in `data/<subject>/<clip>.bvh`, name them in `CLIPS` in `tools/assets/moves.py`, and run it.

## Sites the build used

| Address | Why |
|---|---|
| `polyhaven.com`, `api.polyhaven.com`, `dl.polyhaven.org`, `cdn.polyhaven.com` | Scans |
| `ambientcg.com`, `acg-download.struffelproductions.com` | Scans; the second is where its files come from |
| `github.com`, `registry.npmjs.org` | Human bodies, motion capture, animals, sounds |
| `s3.amazonaws.com` | Elevation |

Playing the game needs none of them: everything is in the page.
