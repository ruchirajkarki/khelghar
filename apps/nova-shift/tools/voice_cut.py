"""Cuts the voice recordings into one sound for each line.

    python3 tools/voice_cut.py <folder>        (needs ffmpeg)

The folder holds lines.json from tools/voice.py, and for each recording <name>.mp3 with <name>.json,
its word times: a list of {"text", "start", "end"}, or an object with that list under "words". A script
recorded in parts has them as <name>a, <name>b and so on. Every line is found by its words, so a pause
in the middle of one does no harm. Lines called x.1 and x.2 become one sound, x.
"""

import difflib
import json
import re
import subprocess
import sys
from pathlib import Path

FOLDER = Path(sys.argv[1])
OUT = Path(__file__).parent.parent / "audio" / "voice"
BEFORE, AFTER = 0.09, 0.22
JOIN = 0.35


def plain(text):
    return [w for w in re.sub(r"[^a-z0-9 ]", "", re.sub(r"[-—]", " ", text.lower().replace("’", "'"))).split() if w]


def times(path):
    """Every word that was said, bare, with when it starts and ends."""
    said = json.loads(path.read_text())
    said = said["words"] if isinstance(said, dict) else said
    return [(w, s["start"], s["end"]) for s in said for w in plain(s.get("text") or s.get("word") or "")]


def places(lines, said):
    """When each line starts and ends, or None where too little of it was heard."""
    script = [(w, n) for n, line in enumerate(lines) for w in plain(line["text"])]
    same = difflib.SequenceMatcher(None, [w for w, _ in script], [w for w, _, _ in said], autojunk=False)
    heard = [[] for _ in lines]
    for block in same.get_matching_blocks():
        for i in range(block.size):
            heard[script[block.a + i][1]].append(block.b + i)
    out = []
    for n, line in enumerate(lines):
        if len(heard[n]) < 0.6 * len(plain(line["text"])):
            out.append(None)
            continue
        first, last = heard[n][0], heard[n][-1]
        # Never into the words next door.
        low = (said[first - 1][2] + said[first][1]) / 2 if first else 0
        high = (said[last][2] + said[last + 1][1]) / 2 if last + 1 < len(said) else said[last][2] + AFTER
        out.append((max(low, said[first][1] - BEFORE), min(high, said[last][2] + AFTER)))
    return out


def write(name, cuts):
    """Joins the cuts, evens out how loud they are, and packs them small."""
    inputs, chain, labels = [], [], []
    for i, (sound, start, end) in enumerate(cuts):
        inputs += ["-ss", f"{start:.3f}", "-t", f"{end - start:.3f}", "-i", str(sound)]
        rest = f",apad=pad_dur={JOIN}" if i + 1 < len(cuts) else ""
        fade = f"afade=t=in:d=0.02,afade=t=out:st={end - start - 0.06:.3f}:d=0.06"
        chain.append(f"[{i}:a]aformat=channel_layouts=mono,{fade}{rest}[p{i}]")
        labels.append(f"[p{i}]")
    chain.append(f"{''.join(labels)}concat=n={len(cuts)}:v=0:a=1,loudnorm=I=-18:TP=-2,aresample=32000[out]")
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-y", *inputs, "-filter_complex", ";".join(chain), "-map", "[out]",
         "-c:a", "libvorbis", "-q:a", "0", str(OUT / f"{name}.ogg")],
        check=True,
    )


OUT.mkdir(parents=True, exist_ok=True)
found, missing = {}, []
for script in json.loads((FOLDER / "lines.json").read_text()):
    parts = sorted(p for p in FOLDER.glob("*.mp3") if re.fullmatch(re.escape(script["name"]) + "[a-z]?", p.stem))
    left = script["lines"]
    for sound in parts:
        for line, at in zip(left, places(left, times(sound.with_suffix(".json")))):
            if at:
                found[line["file"]] = (sound, *at)
    missing += [line["file"] for line in left if line["file"] not in found]

names = {}
for file in sorted(found):
    names.setdefault(re.sub(r"\.\d+$", "", file), []).append(found[file])
for name, cuts in names.items():
    write(name, cuts)
size = sum(p.stat().st_size for p in OUT.glob("*.ogg"))
print(f"{len(names)} sounds, {size // 1024} KB")
if missing:
    print("not found:", ", ".join(missing))
