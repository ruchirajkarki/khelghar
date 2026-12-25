#!/usr/bin/env bash
# Squeeze Swingback's models and textures into what the game loads.
#   pack.sh <folder of raw files> <public folder> [models|surfaces|leaves|creatures|skies ...]
# Needs ktx (Khronos KTX-Software) on the PATH, and npx.
set -euo pipefail
raw=$1
out=$2
shift 2
here=$(cd "$(dirname "$0")" && pwd)
m=$out/models/swingback
t=$out/textures/swingback
mkdir -p "$m" "$t"
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT
LZ="--generate-mipmap --encode basis-lz --clevel 3"
cut() { node "$here/resize.mjs" "$@"; }

models() {
  for f in gibbon gibbon-far bird giant props; do
    # Names stay: the game finds bones and parts by them.
    npx --yes gltfpack@1 -i "$raw/$f.glb" -o "$m/$f.glb" -kn -km -ke -kv -cc -vp 14 -vtf -vn 10 -vc 8 >/dev/null
  done
}
surfaces() {
  for size in 512 1024; do
    local c=() r=()
    for i in 0 1 2 3 4 5 6 7; do
      cut colour-shaded "$raw/layer_$i" "$tmp/a$i.png" $size
      cut relief "$raw/layer_$i" "$tmp/b$i.png" $size
      c+=("$tmp/a$i.png")
      r+=("$tmp/b$i.png")
    done
    ktx create --format R8G8B8A8_SRGB --assign-tf srgb --layers 8 $LZ --qlevel 130 "${c[@]}" "$t/surfaces-$size-colour.ktx2"
    ktx create --format R8G8B8A8_UNORM --assign-tf linear --layers 8 $LZ --qlevel 160 "${r[@]}" "$t/surfaces-$size-relief.ktx2"
  done
}
leaves() {
  cut colour "$raw/leaves" "$tmp/l.png" 1024
  ktx create --format R8G8B8A8_SRGB --assign-tf srgb $LZ --qlevel 200 "$tmp/l.png" "$t/leaves.ktx2"
}
creatures() {
  while read -r name size; do
    cut colour-shaded "$raw/$name" "$tmp/a.png" "$size"
    cut relief "$raw/$name" "$tmp/b.png" "$size"
    cut wet "$raw/$name" "$tmp/w.png" $((size / 4))
    ktx create --format R8G8B8A8_SRGB --assign-tf srgb $LZ --qlevel 190 "$tmp/a.png" "$t/$name-colour.ktx2"
    ktx create --format R8G8B8A8_UNORM --assign-tf linear $LZ --qlevel 200 "$tmp/b.png" "$t/$name-relief.ktx2"
    ktx create --format R8G8B8A8_UNORM --assign-tf linear $LZ --qlevel 160 "$tmp/w.png" "$t/$name-wet.ktx2"
  done <<<"gibbon 1024
bird 1024
giant 1024"
}
skies() {
  cp "$raw"/env_*.hdr "$t/"
  node "$here/webp.mjs" "$raw" "$t"
}
for w in "${@:-models surfaces leaves creatures skies}"; do for f in $w; do $f; done; done
ls -l "$m" "$t"
