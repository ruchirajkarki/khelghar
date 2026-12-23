#!/usr/bin/env bash
# Squeeze Echolight's models and textures into what the game loads.
#   pack.sh <folder of raw .glb and .png> <public folder>
# Needs ktx (Khronos KTX-Software) on the PATH, and npx.
set -euo pipefail
raw=$1
out=$2
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$out/models/echolight" "$out/textures/echolight"
m=$out/models/echolight
t=$out/textures/echolight
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT

for f in bat serpents stalker moth props; do
  # Names stay: the game finds bones and parts by them.
  npx --yes gltfpack@1 -i "$raw/$f.glb" -o "$m/$f.glb" -kn -km -ke -kv -cc -vp 14 -vtf -vn 10 -vc 8 >/dev/null
done
# Plainer props for small phones.
npx --yes gltfpack@1 -i "$raw/props.glb" -o "$m/props-low.glb" -kn -km -ke -kv -cc -vp 14 -vtf -vn 10 -vc 8 -si 0.45 >/dev/null
# Lighter bats for the pups far off and the colony.
npx --yes gltfpack@1 -i "$raw/bat.glb" -o "$m/bat-far.glb" -kn -km -ke -kv -cc -vp 12 -vtf -vn 8 -si 0.22 -sa >/dev/null

cut() { node "$here/resize.mjs" "$@"; }
LZ="--generate-mipmap --encode basis-lz --clevel 3"

# The rock: colour with height, and relief. Six layers each.
layers() { # name, size, colour quality, relief quality
  local c=() r=()
  for i in 0 1 2 3 4 5; do
    cut colour "$raw/rock_$i" "$tmp/a$i.png" "$2"
    cut relief "$raw/rock_$i" "$tmp/b$i.png" "$2"
    c+=("$tmp/a$i.png")
    r+=("$tmp/b$i.png")
  done
  ktx create --format R8G8B8A8_SRGB --assign-tf srgb --layers 6 $LZ --qlevel "$3" "${c[@]}" "$t/$1-colour.ktx2"
  ktx create --format R8G8B8A8_UNORM --assign-tf linear --layers 6 $LZ --qlevel "$4" "${r[@]}" "$t/$1-relief.ktx2"
}

# A creature: colour with thinness, relief, and a small map of how wet it is.
one() { # name, size, wet size
  cut colour-shaded "$raw/$1" "$tmp/a.png" "$2"
  cut relief "$raw/$1" "$tmp/b.png" "$2"
  cut wet "$raw/$1" "$tmp/w.png" "$3"
  ktx create --format R8G8B8A8_SRGB --assign-tf srgb $LZ --qlevel 200 "$tmp/a.png" "$t/$1-colour.ktx2"
  ktx create --format R8G8B8A8_UNORM --assign-tf linear $LZ --qlevel 230 "$tmp/b.png" "$t/$1-relief.ktx2"
  ktx create --format R8G8B8A8_UNORM --assign-tf linear $LZ --qlevel 128 "$tmp/w.png" "$t/$1-wet.ktx2"
}

layers rock-512 512 150 200
layers rock-1024 1024 150 200
one bat 1024 256
one pup 512 128
one stalker 512 128
one snag 512 128
one eel 512 128
one moth 256 64
one props 512 128
ls -l "$m" "$t"
