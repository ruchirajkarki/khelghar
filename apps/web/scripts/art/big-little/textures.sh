#!/usr/bin/env bash
# textures.sh <layers folder> <downloads> <public folder>: the surfaces as compressed texture arrays, and the skies.
# Needs ktx (Khronos KTX-Software) on the PATH and python with numpy and pillow as $PY.
set -euo pipefail
layers=$1; src=$2; out=$3/textures/big-little
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$out"
tmp=$(mktemp -d); trap 'rm -r "$tmp"' EXIT
"${PY:-python3}" "$here/skies.py" "$src" "$out"
for size in 512 1024; do
  "${PY:-python3}" "$here/split.py" "$layers" "$tmp" "$size"
  n=$(ls "$tmp"/c_*.png | wc -l)
  list() { for i in $(seq 0 $((n - 1))); do echo "$tmp/$1_$i.png"; done; }
  ktx create --format R8G8B8A8_SRGB --assign-tf srgb --layers "$n" --generate-mipmap --encode basis-lz --clevel 2 --qlevel "$([ "$size" = 512 ] && echo 170 || echo 120)" $(list c) "$out/colour-$size.ktx2"
  ktx create --format R8G8B8A8_UNORM --assign-tf linear --layers "$n" --generate-mipmap --encode basis-lz --clevel 2 --qlevel "$([ "$size" = 512 ] && echo 190 || echo 130)" $(list r) "$out/relief-$size.ktx2"
  rm "$tmp"/*.png
done
ls -l "$out"
