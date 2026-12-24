#!/usr/bin/env bash
# Squeeze High Pressure's models and textures into what the game loads.
#   pack.sh <raw folder> <public folder> [models|surfaces|fx ...]
# Needs ktx (Khronos KTX-Software) on the PATH, npx and uv.
set -euo pipefail
raw=$1
out=$2
shift 2
what=${*:-models surfaces fx}
here=$(cd "$(dirname "$0")" && pwd)
m=$out/models/high-pressure
t=$out/textures/high-pressure
mkdir -p "$m" "$t"
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT

for w in $what; do
  case $w in
    models)
      # Names stay: the game finds models and bones by them.
      pack() { npx --yes gltfpack@1 -i "$1" -o "$2" -kn -km -ke -kv -cc -vtf -vp 14 -vn 8 -vc 8 "${@:3}" >/dev/null; }
      pack "$raw/kit.glb" "$m/kit.glb"
      pack "$raw/kit.glb" "$m/kit-low.glb" -si 0.5
      pack "$raw/people.glb" "$m/people.glb"
      pack "$raw/people.glb" "$m/people-low.glb" -si 0.42
      ;;
    surfaces)
      for size in 512 256; do
        c=() r=()
        for i in $(seq -w 0 23); do
          uv run -q --with pillow python - "$raw/surf" "$tmp" "$i" "$size" <<'P'
import sys
from PIL import Image
src, to, i, size = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
for k in ("colour", "relief"):
    im = Image.open(f"{src}/{k}_{i}.png")
    # Colour and height are averaged apart, so nothing bleeds.
    Image.merge("RGBA", [c.resize((size, size), Image.LANCZOS) for c in im.split()]).save(f"{to}/{k}{i}.png")
P
          c+=("$tmp/colour$i.png")
          r+=("$tmp/relief$i.png")
        done
        ktx create --format R8G8B8A8_SRGB --assign-tf srgb --layers 24 --generate-mipmap --encode basis-lz --clevel 2 --qlevel 120 "${c[@]}" "$t/colour-$size.ktx2"
        [ "$size" = 512 ] && ktx create --format R8G8B8A8_UNORM --assign-tf linear --layers 24 --generate-mipmap --encode basis-lz --clevel 2 --qlevel 160 "${r[@]}" "$t/relief-$size.ktx2"
        true
      done
      ;;
    fx) uv run -q --with numpy --with pillow python "$here/fxpack.py" "$raw/fx" "$t" ;;
  esac
done
ls -l "$m" "$t"
