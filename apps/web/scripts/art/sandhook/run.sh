#!/usr/bin/env bash
# Runs one of the art scripts with what it needs: run.sh beasts.py <raw folder> moller --draft
cd "$(dirname "$0")"
export NUMBA_NUM_THREADS=2 OMP_NUM_THREADS=1
exec nice -n 10 uv run -q --with numpy --with scipy --with scikit-image --with xatlas --with fast-simplification --with pillow --with numba --with soundfile python -u "$@"
