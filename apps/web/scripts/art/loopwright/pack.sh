#!/usr/bin/env bash
# Squeeze Half a Coaster's models and pictures into what the game loads.
#   pack.sh <raw models> <maps> <public folder>
# Needs ktx (Khronos KTX-Software) on the PATH, npx, and this repo installed.
set -euo pipefail
raw=$1
maps=$2
here=$(cd "$(dirname "$0")" && pwd)
m=$3/models/loopwright
t=$3/textures/loopwright
mkdir -p "$m" "$t"
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT
pack() { ${GLTFPACK:-npx --yes gltfpack@1} "$@" -kn -km -kv -cc -vpf -vtf -vn 8 -vc 8 >/dev/null; }

if [[ " ${PARTS:-models people textures} " == *" models "* ]]; then
  for f in town factory canyon storm clouds launchpad common; do
    # Three weights of everything: near, middling and far.
    pack -i "$raw/$f.glb" -o "$m/$f.glb"
    pack -i "$raw/$f.glb" -o "$m/$f-mid.glb" -si 0.4 -se 0.02
    [ $f = common ] || pack -i "$raw/$f.glb" -o "$m/$f-far.glb" -si 0.1 -sa -se 0.1
  done
  pack -i "$raw/cab.glb" -o "$m/cab.glb" -si 0.8 -se 0.01
fi
LZ="--generate-mipmap --encode basis-lz --clevel 3"
if [[ " ${PARTS:-models people textures} " == *" people "* ]]; then
  for p in nan kid teen clerk singer sailor; do
    ${GLTFPACK:-npx --yes gltfpack@1} -i "$raw/people/$p.glb" -o "$m/$p.glb" -kn -km -ke -kv -cc -vpf -vtf -vn 8 -si 0.62 >/dev/null
    node "$here/shrink.mjs" "$raw/people/${p}_c.png" "$tmp/c.png" 512
    node "$here/shrink.mjs" "$raw/people/${p}_n.png" "$tmp/n.png" 512
    ktx create --format R8G8B8A8_SRGB --assign-tf srgb $LZ --qlevel 200 "$tmp/c.png" "$t/$p-colour.ktx2"
    ktx create --format R8G8B8A8_UNORM --assign-tf linear $LZ --qlevel 200 "$tmp/n.png" "$t/$p-relief.ktx2"
  done
fi
if [[ " ${PARTS:-models people textures} " == *" textures "* ]]; then
  for size in 256 512; do
    c=() n=()
    for i in $(seq -w 0 23); do
      node "$here/shrink.mjs" "$maps/c_$i.png" "$tmp/c$i.png" $size
      node "$here/shrink.mjs" "$maps/n_$i.png" "$tmp/n$i.png" $size
      c+=("$tmp/c$i.png") n+=("$tmp/n$i.png")
    done
    ktx create --format R8G8B8A8_SRGB --assign-tf srgb --layers 24 $LZ --qlevel 160 "${c[@]}" "$t/surfaces-$size-colour.ktx2"
    ktx create --format R8G8B8A8_UNORM --assign-tf linear --layers 24 $LZ --qlevel 170 "${n[@]}" "$t/surfaces-$size-relief.ktx2"
  done
  cp "$maps"/sky-*.webp "$t/"
  node "$here/shrink.mjs" "$maps/clouds.png" "$t/clouds.webp" 1024
fi
ls -l "$m" "$t"
