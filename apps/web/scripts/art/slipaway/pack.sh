#!/usr/bin/env bash
# Squeeze Slipaway's models and textures into what the game loads.
#   pack.sh <folder of raw .glb and .png> <finished rooms folder> <public folder>
# Needs ktx (Khronos KTX-Software) on the PATH, and npx.
set -euo pipefail
raw=$1
rooms=$2
out=$3
here=$(cd "$(dirname "$0")" && pwd)
m=$out/models/slipaway
t=$out/textures/slipaway
mkdir -p "$m" "$t"
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT
pack() { npx --yes gltfpack@1 -i "$1" -o "$2" -kn -km -kv -cc -vp 14 -vtf -vn 9 -vc 8 "${@:3}" >/dev/null; }

for f in guard cleaner penguin crab sealion whaleshark gull; do pack "$raw/$f.glb" "$m/$f.glb"; done
# These are measured in the shaders, so their places stay plain numbers.
for f in small moving; do pack "$raw/$f.glb" "$m/$f.glb" -vpf; done
pack "$raw/octopus.glb" "$m/octopus.glb" -vpf -si 0.36
pack "$raw/octopus.glb" "$m/octopus-low.glb" -vpf -si 0.26
# Shoals of small fish, and the Great Tank seen through the hall's window.
pack "$raw/small.glb" "$m/shoal.glb" -vpf -si 0.3 -sa
pack "$rooms/tank.glb" "$m/tank-far.glb" -vp 16 -si 0.22 -sa
pack "$raw/guard.glb" "$m/guard-low.glb" -si 0.45
# Thin out what nobody will miss: at most half a centimetre in a thousand.
for f in "$rooms"/*.glb; do pack "$f" "$m/$(basename "$f")" -vp 16 -si 0.7 -se 0.002; done
cp "$rooms"/*.webp "$t/"

cut() { node "$here/cut.mjs" "$@"; }
LZ="--generate-mipmap --encode basis-lz --clevel 3"
for s in 512 1024; do
  a=() b=()
  for i in $(seq 0 15); do
    cut colour "$raw/surf_$i" "$tmp/a$i.png" "$s"
    cut relief "$raw/surf_$i" "$tmp/b$i.png" "$s"
    a+=("$tmp/a$i.png") b+=("$tmp/b$i.png")
  done
  ktx create --format R8G8B8A8_SRGB --assign-tf srgb --layers 16 $LZ --qlevel $([ "$s" = 512 ] && echo 128 || echo 48) "${a[@]}" "$t/surfaces-$s-colour.ktx2"
  ktx create --format R8G8B8A8_UNORM --assign-tf linear --layers 16 $LZ --qlevel $([ "$s" = 512 ] && echo 160 || echo 64) "${b[@]}" "$t/surfaces-$s-relief.ktx2"
done
one() { # name, size
  cut colour "$raw/$1" "$tmp/a.png" "$2"
  cut relief "$raw/$1" "$tmp/b.png" "$2"
  ktx create --format R8G8B8A8_SRGB --assign-tf srgb $LZ --qlevel 200 "$tmp/a.png" "$t/$1-colour.ktx2"
  ktx create --format R8G8B8A8_UNORM --assign-tf linear $LZ --qlevel 220 "$tmp/b.png" "$t/$1-relief.ktx2"
}
one octopus 1024
one guard 1024
one cleaner 1024
one penguin 512
one crab 512
one sealion 512
one whaleshark 1024
one gull 256
one small 512
node "$here/cut.mjs" picture "$raw/signs.png" "$t/signs.webp" 1024
du -ch "$m" "$t" | tail -1
