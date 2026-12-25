#!/usr/bin/env bash
# Runs one of the art scripts with what it needs: run.sh beasts.py <raw folder> moller --draft
# Set SANDHOOK_VENV to a folder to keep the packages between runs.
cd "$(dirname "$0")"
export NUMBA_NUM_THREADS="${NUMBA_NUM_THREADS:-4}" OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 NUMBA_CACHE_DIR="${TMPDIR:-/tmp}/sandhook-numba"
venv="${SANDHOOK_VENV:-${TMPDIR:-/tmp}/sandhook-venv}"
if [ ! -x "$venv/bin/python" ]; then
  uv venv -q "$venv"
  uv pip install -q --python "$venv/bin/python" numpy scipy scikit-image xatlas fast-simplification pillow numba soundfile
fi
exec nice -n 10 "$venv/bin/python" -u "$@"
