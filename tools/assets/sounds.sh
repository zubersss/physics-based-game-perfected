#!/bin/sh
# Picks the sounds the game uses from the CC0 pack `fastmotion_sfx` and packs
# them as small Opus files. Usage: sounds.sh <the pack's sounds folder>
cd "$(dirname "$0")/../.." || exit 1; mkdir -p public/sounds
while read -r to from; do ffmpeg -v error -y -i "$1/$from.flac" -ac 1 -ar 48000 -c:a libopus -b:a 56k "public/sounds/$to.ogg" </dev/null || echo "failed: $from"; done <<LIST
thunder1 cinematic-hits/cinematic-thunder-massive
thunder2 cinematic-hits/cinematic-thunder-big
slam1 cinematic-hits/cinematic-slam-massive
slam2 cinematic-hits/cinematic-slam-big
boom1 booms-and-bass/boom-hit-strong
boom2 booms-and-bass/boom-drop-medium
rumble booms-and-bass/bass-rumble-long
rumble2 booms-and-bass/bass-rumble-medium
sub booms-and-bass/bass-sub-drop-medium
gust1 whooshes/whoosh-slow-hard
gust2 whooshes/whoosh-medium-hard
gust3 whooshes/whoosh-slow-medium
swish1 swishes-and-zips/swish-medium
swish2 swishes-and-zips/swish-soft
suck reverse-whooshes/reverse-whoosh-long-strong
suck2 reverse-whooshes/reverse-whoosh-medium-soft
deep1 impacts/impact-deep-hard
deep2 impacts/impact-deep-firm
hit1 impacts/impact-heavy-hard
hit2 impacts/impact-heavy-firm
hit3 impacts/impact-medium-hard
hit4 impacts/impact-medium-firm
hit5 impacts/impact-light-hard
wood1 foley/foley-wood-touch
wood2 foley/foley-wood-slide
cloth foley/foley-fabric-slide
glass1 foley/foley-glass-touch
glass2 foley/foley-glass-slide
splash everyday-props/props-splash
drip everyday-props/props-drip
bubble pops/pop-large-bubble
shimmer1 shimmers/shimmer-long-soft
shimmer2 shimmers/shimmer-medium-sparkle
clock time/time-clock
rise risers-and-fallers/riser-2s-soft
fall risers-and-fallers/faller-2s-soft
tap interface/click-tap-soft
LIST
du -ch public/sounds/*.ogg | tail -1
