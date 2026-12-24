#!/usr/bin/env bash
# Squeeze Tin Tide's models and textures into what the game loads.
#   pack.sh <folder of raw .glb and .png> <public folder> [name ...]
# Needs ktx (Khronos KTX-Software) on the PATH, and npx.
set -euo pipefail
raw=$1
out=$2
shift 2
m=$out/models/tub-war
t=$out/textures/tub-war
mkdir -p "$m" "$t"
[ $# -gt 0 ] || set -- $(cd "$raw" && ls *.glb | sed 's/\.glb$//')
for n in "$@"; do
  # Names stay: the game finds parts and bones by them.
  npx --yes gltfpack@1 -i "$raw/$n.glb" -o "$m/$n.glb" -kn -km -ke -kv -cc -vp 14 -vtf -vn 10 >/dev/null
  for f in "$raw/$n"_color.png "$raw/${n}shell_color.png"; do
    [ -f "$f" ] || continue
    b=$(basename "$f" _color.png)
    LZ="--generate-mipmap --encode basis-lz --clevel 2"
    ktx create --format R8G8B8_SRGB --assign-tf srgb $LZ --qlevel 190 "$raw/${b}_color.png" "$t/${b}_color.ktx2"
    ktx create --format R8G8B8_UNORM --assign-tf linear $LZ --qlevel 130 "$raw/${b}_orm.png" "$t/${b}_orm.ktx2"
    ktx create --format R8G8B8_UNORM --assign-tf linear $LZ --qlevel 230 "$raw/${b}_normal.png" "$t/${b}_normal.ktx2"
  done
done
du -sh "$m" "$t"
