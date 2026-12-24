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
  squeeze() { npx --yes gltfpack@1 -i "$raw/$1.glb" -o "$m/$1.glb" -kn -km -ke -cc -vp 14 -vt 12 -vn 9 -vc 8 -si "$2" >/dev/null; }
  squeeze machine 0.75
  squeeze crew 0.45
  squeeze digger 0.7
  squeeze worm 0.45
  squeeze works 0.7
  squeeze grown 0.7
fi
if [[ $what == *ground* ]]; then
  # Big colour only: at arm's length the small relief under it is enough.
  ktx create --format R8G8B8A8_SRGB --assign-tf srgb --layers 18 $LZ --qlevel 150 "$ground"/512_*_a.png "$t/ground-512-colour.ktx2"
  ktx create --format R8G8B8A8_UNORM --assign-tf linear --layers 18 $LZ --qlevel 170 "$ground"/512_*_b.png "$t/ground-512-relief.ktx2"
  ktx create --format R8G8B8A8_SRGB --assign-tf srgb --layers 18 $LZ --qlevel 60 "$ground"/1024_*_a.png "$t/ground-1024-colour.ktx2"
fi
if [[ $what == *sheets* ]]; then
  for s in machine crew beasts works; do
    node "$here/slopes.mjs" "$raw/${s}_normal.png" "$tmp/n.png"
    ktx create --format R8G8B8_SRGB --assign-tf srgb $LZ --qlevel 190 "$raw/${s}_colour.png" "$t/$s-colour.ktx2"
    ktx create --format R8G8B8A8_UNORM --assign-tf linear $LZ --qlevel 210 "$tmp/n.png" "$t/$s-normal.ktx2"
    ktx create --format R8G8B8_UNORM --assign-tf linear $LZ --qlevel 150 "$raw/${s}_orm.png" "$t/$s-orm.ktx2"
  done
fi
ls -l "$m" "$t"
