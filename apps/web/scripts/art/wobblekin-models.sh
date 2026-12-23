#!/usr/bin/env bash
# Build Wobblekin's island props: model them in Blender, then compress them.
# Needs Blender 5 (set BLENDER if it isn't on the PATH) and npx.
set -euo pipefail
cd "$(dirname "$0")/../.."
raw=$(mktemp -d)
trap 'rm -r "$raw"' EXIT
"${BLENDER:-blender}" -b --factory-startup -P scripts/art/wobblekin-models.py -- "$raw" | grep -E "SAVED|Error|error|line "
mkdir -p public/models/wobblekin
# Keep the names: the game finds each prop by its name.
npx --yes gltfpack@1 -i "$raw/props.glb" -o public/models/wobblekin/props.glb -kn -km -cc -vp 13 -vn 8 -vc 8
ls -l public/models/wobblekin
