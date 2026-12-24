# Assets

## Sites to allow

| Address | Why | Stage |
|---|---|---|
| `polyhaven.com`, `api.polyhaven.com`, `dl.polyhaven.org`, `cdn.polyhaven.com` | CC0 scanned rocks, bark, ground, plants and skies | 2 |
| `ambientcg.com` | CC0 scanned surfaces | 2 |
| `www.blender.org`, `download.blender.org` | Blender Studio's CC0 human base meshes | 3 |

ambientCG may pass downloads to a second address. If so it will be added here once seen.

Poly Haven's assets need no credit, but using its live API asks for a small "Powered by Poly Haven" line. It will go in the game's credits.

## Motion capture, needed for stage 3

Mixamo needs a free Adobe login, so these are downloaded by hand from mixamo.com.

Settings for every download: character **X Bot**, format **FBX Binary**, **30** frames per second, keyframe reduction **none**. For single clips also choose **Without Skin** and leave **In Place** off, because the real stride length is used to plant the feet.

### Packs (search the name, then download the whole pack)

| Pack | For |
|---|---|
| Pro Magic Pack | The magus: idle, walk, run, turns, casts, being hit |
| Male Locomotion Pack | Villagers |
| Female Locomotion Pack | Villagers |
| Farming Pack | Hamlet work: digging, planting, watering, wheelbarrow, carrying boxes |

### Single clips

| Clip | For | Name checked |
|---|---|---|
| Walking | Slow walk | yes |
| Jog Forward | Between walk and run | yes |
| Standing 180 Left Turn | Turning on the spot | yes |
| Jumping | Jump | yes |
| Falling | Lifted or thrown by a power | yes |
| Falling To Landing | Landing on the feet | yes |
| Pushed To Floor | Villager hit by a gust | yes |
| Standing Up | Getting back up | yes |
| Surprised | Villager sees magic | yes |
| Pointing | Villager points at it | yes |
| Cheering | Villager reaction | yes |
| Waving | Greeting | yes |
| Sitting Idle | Villager on a bench | yes |
| Leaning On A Wall | Villager resting | yes |
| Terrified | Villager fear | no, take the nearest match |
| Running To Turn | Sharp change of direction at a run | no, take the nearest match |

"Name checked" means the name appears in a public list of Mixamo clips. Mixamo itself could not be opened from the build machine, and pack names on the site may leave out the word "Pack".

Put the files in `assets/mocap/`, names unchanged. They are not committed, because this repository is public and Mixamo does not allow its clips to be passed on as loose files.

Mixamo has no animals. Motion for those will be settled before stage 5.
