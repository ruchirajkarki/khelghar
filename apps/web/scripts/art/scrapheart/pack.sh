#!/usr/bin/env bash
# Squeeze Scrapheart's models and pictures into what the game loads.
#   pack.sh <folder of baked .png and .glb> <folder of Poly Haven scans> <folder of .hdr skies> <apps/web/public> [part]
# Needs ktx (Khronos KTX-Software) on the PATH, and npx. part: a b c heaps ground sky models (default all).
set -euo pipefail
raw=$1 tex=$2 hdr=$3 out=$4 only=${5:-all}
here=$(cd "$(dirname "$0")" && pwd)
m=$out/models/scrapheart
t=$out/textures/scrapheart
mkdir -p "$m" "$t"
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT
LZ="--generate-mipmap --encode basis-lz --clevel 2"
want() { [ "$only" = all ] || [ "$only" = "$1" ]; }

atlas() { # baked name, public name, sizes...
  for s in "${@:3}"; do
    e=$([ "$s" -lt 2048 ] && [ "$2" != heaps ] && echo -s || true)
    node "$here/resize.mjs" colour "$raw/$1" "$tmp/c.png" "$s"
    node "$here/resize.mjs" normal "$raw/$1" "$tmp/n.png" "$s"
    node "$here/resize.mjs" orm "$raw/$1" "$tmp/o.png" "$s"
    ktx create --format R8G8B8A8_SRGB --assign-tf srgb $LZ --qlevel 150 "$tmp/c.png" "$t/$2-colour$e.ktx2"
    ktx create --format R8G8B8_UNORM --assign-tf linear $LZ --qlevel 210 "$tmp/n.png" "$t/$2-normal$e.ktx2"
    ktx create --format R8G8B8_UNORM --assign-tf linear $LZ --qlevel 90 "$tmp/o.png" "$t/$2-orm$e.ktx2"
  done
}
if want a; then
  node "$here/resize.mjs" quarters "$raw" "$raw/a" a
  atlas a junk 2048 1024
fi
if want b; then
  node "$here/resize.mjs" quarters "$raw" "$raw/b" b
  atlas b special 2048 1024
fi
if want c; then
  node "$here/resize.mjs" quarters "$raw" "$raw/c" c
  atlas c scenery 2048 1024
fi
if want heaps; then
  node "$here/resize.mjs" stack "$raw" "$raw/heaps"
  atlas heaps heaps 1024
fi
if want ground; then
  while read -r name from; do
    node "$here/resize.mjs" plain "$tex/${from}_c.jpg" "$tmp/c.png" 1024
    node "$here/resize.mjs" plain "$tex/${from}_n.jpg" "$tmp/n.png" 512
    ktx create --format R8G8B8_SRGB --assign-tf srgb $LZ --qlevel 110 "$tmp/c.png" "$t/ground-$name-c.ktx2"
    ktx create --format R8G8B8_UNORM --assign-tf linear $LZ --qlevel 160 "$tmp/n.png" "$t/ground-$name-n.ktx2"
  done <<LIST
mud brown_mud_rocks_01
concrete concrete_floor_damaged_01
hangar hangar_concrete_floor
planks weathered_planks
sand damp_beach_sand
plate metal_plate_02
cobbles cobblestone_floor_08
LIST
fi
if want sky; then
  while read -r name from; do
    node "$here/resize.mjs" sky "$hdr/$from.hdr" "$t/sky-$name.webp" "$t/light-$name.hdr"
  done <<LIST
dawn kloppenheim_06_puresky
noon kloofendal_48d_partly_cloudy_puresky
dusk belfast_sunset_puresky
night qwantani_moonrise_puresky
grey aristea_wreck_puresky
foundry burnt_warehouse
storm wasteland_clouds_puresky
LIST
fi
if want models; then
  # -kv keeps the texture coordinates, which gltfpack drops from a model with no pictures of its own;
  # -vtf keeps them as plain numbers, because their scale would be lost too.
  squeeze() { npx --yes gltfpack@1 -i "$1" -o "$2" -kn -km -ke -kv -cc -vp 14 -vtf -vn 8 "${@:3}" >/dev/null; }
  squeeze "$raw/a.glb" "$m/junk.glb"
  squeeze "$raw/a.glb" "$m/junk-low.glb" -si 0.4 -slb
  squeeze "$raw/b.glb" "$m/special.glb"
  squeeze "$raw/c.glb" "$m/scenery.glb"
  squeeze "$raw/heaps.glb" "$m/heaps.glb" -si 0.8 -slb
fi
ls -l "$m" "$t"
