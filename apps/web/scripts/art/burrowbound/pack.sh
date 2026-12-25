#!/usr/bin/env bash
# Squeeze Knockdeep's models and textures into what the game loads.
#   pack.sh <folder of raw .glb and .png> <folder of ground .png> <public folder> [ground|models|sheets]
# Needs ktx (Khronos KTX-Software) on the PATH, and npx.
set -euo pipefail
raw=$1
ground=$2
out=$3
what=${4:-ground models sheets}
here=$(cd "$(dirname "$0")" && pwd)
m=$out/models/burrowbound
t=$out/textures/burrowbound
mkdir -p "$m" "$t"
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT
LZ="--generate-mipmap --encode basis-lz --clevel 2"

if [[ $what == *models* ]]; then
  # Names stay: the game finds parts and bones by them.
  squeeze() { npx --yes gltfpack@1 -i "$raw/$1.glb" -o "$m/$1.glb" -kn -km -ke -kv -cc -vp 14 -vtf -vn 9 -vc 8 -si "$2" ${3:-} >/dev/null; }
  squeeze machine 0.75
  squeeze crew 0.45
  squeeze digger 0.7
  squeeze worm 0.45
  squeeze works 0.7
  squeeze grown 0.75 -slb
fi
if [[ $what == *ground* ]]; then
  # Big colour only: at arm's length the small relief under it is enough.
  ktx create --format R8G8B8A8_SRGB --assign-tf srgb --layers 18 $LZ --qlevel 110 "$ground"/512_*_a.png "$t/ground-512-colour.ktx2"
  ktx create --format R8G8B8A8_UNORM --assign-tf linear --layers 18 $LZ --qlevel 130 "$ground"/512_*_b.png "$t/ground-512-relief.ktx2"
  ktx create --format R8G8B8A8_SRGB --assign-tf srgb --layers 18 $LZ --qlevel 60 "$ground"/1024_*_a.png "$t/ground-1024-colour.ktx2"
fi
if [[ $what == *sheets* ]]; then
  sheet() { # name, size, name in the game
    node "$here/sheet.mjs" "$raw/$1_colour.png" "$tmp/c.png" "$2"
    node "$here/sheet.mjs" "$raw/$1_normal.png" "$tmp/n.png" "$2" slopes
    node "$here/sheet.mjs" "$raw/$1_orm.png" "$tmp/o.png" "$2"
    ktx create --format R8G8B8_SRGB --assign-tf srgb $LZ --qlevel 170 "$tmp/c.png" "$t/$3-colour.ktx2"
    ktx create --format R8G8B8A8_UNORM --assign-tf linear $LZ --qlevel 190 "$tmp/n.png" "$t/$3-normal.ktx2"
    ktx create --format R8G8B8_UNORM --assign-tf linear $LZ --qlevel 128 "$tmp/o.png" "$t/$3-orm.ktx2"
  }
  sheet machine 1024 machine
  sheet machine 2048 machine-fine
  sheet crew 1024 crew
  sheet beasts 1024 beasts
  sheet works 1024 works
fi
ls -l "$m" "$t"
