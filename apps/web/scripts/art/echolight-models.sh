#!/usr/bin/env bash
# Build Echolight's models: model them in Blender, then compress them.
# Needs Blender 5 (set BLENDER if it isn't on the PATH) and npx.
set -euo pipefail
cd "$(dirname "$0")/../.."
raw=$(mktemp -d)
trap 'rm -r "$raw"' EXIT
"${BLENDER:-blender}" -b --factory-startup -P scripts/art/echolight-models.py -- "$raw/echolight.glb" | grep -E "MODEL|SAVED|Error|line"
mkdir -p public/models
# Keep the names: the game finds parts by them.
npx --yes gltfpack@1 -i "$raw/echolight.glb" -o public/models/echolight.glb -kn -cc -vp 14 -vn 10
ls -l public/models/echolight.glb
