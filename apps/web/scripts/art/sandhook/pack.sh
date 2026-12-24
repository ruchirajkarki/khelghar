#!/usr/bin/env bash
# Squeezes Sandhook's models and pictures into what the game loads.
#   pack.sh <raw folder> <public folder> [names...]
# Needs npx, ktx (nix-shell -p ktx-tools) and the art scripts' Python (see run.sh).
set -euo pipefail
raw=$1 out=$2
shift 2
here=$(cd "$(dirname "$0")" && pwd)
m=$out/models/sandhook t=$out/textures/sandhook
mkdir -p "$m" "$t"
tmp=$(mktemp -d)
trap 'rm -r "$tmp"' EXIT
all="moller kesh tarrow grindle wen sleeper rider raider gear stone camp ripple grain hide"
squeeze="-kn -km -ke -kv -cc -vp 14 -vtf -vn 10 -vc 8"

pic() { # kind, in, out, size
  "$here/run.sh" "$here/cut.py" "$@"
}
LZ="--generate-mipmap --encode basis-lz --clevel 3"
colour() { ktx create --format R8G8B8A8_SRGB --assign-tf srgb $LZ --qlevel "$3" "$1" "$2"; }
relief() { ktx create --format R8G8B8A8_UNORM --assign-tf linear $LZ --qlevel "$3" "$1" "$2"; }

for n in ${*:-$all}; do
  case $n in
  ripple | hide) relief "$raw/$n.png" "$t/$n.ktx2" 220 ;;
  grain) ktx create --format R8G8B8_UNORM --assign-tf linear $LZ --qlevel 128 "$raw/$n.png" "$t/$n.ktx2" ;;
  *)
    npx --yes gltfpack@1 -i "$raw/$n.glb" -o "$m/$n.glb" $squeeze >/dev/null
    size=2048
    case $n in rider | raider | camp | sleeper) size=1024 ;; esac
    pic colour "$raw/$n" "$tmp/a.png" $size
    pic relief "$raw/$n" "$tmp/b.png" $size
    colour "$tmp/a.png" "$t/$n-colour.ktx2" 170
    relief "$tmp/b.png" "$t/$n-relief.ktx2" 190
    # Half as big, for small phones.
    pic colour "$raw/$n" "$tmp/a.png" $((size / 2))
    pic relief "$raw/$n" "$tmp/b.png" $((size / 2))
    colour "$tmp/a.png" "$t/$n-colour-low.ktx2" 170
    relief "$tmp/b.png" "$t/$n-relief-low.ktx2" 190
    ;;
  esac
  # Lighter bodies for the herd and for small phones.
  case $n in tarrow | moller | kesh | grindle | wen)
    npx --yes gltfpack@1 -i "$raw/$n.glb" -o "$m/$n-far.glb" $squeeze -si 0.36 -sa >/dev/null ;;
  esac
done
ls -l "$m" "$t"
