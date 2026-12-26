"""The painted lettering of Tidewick. Each board is one strip of the sign layer."""

import os

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.join(HERE, "../../../public/fonts")
# text, board, letters
SIGNS = [
    ("BAKERY", "#5a2a22", "#f0dcb0"), ("CHANDLER", "#1f3d4a", "#e8d9ac"), ("TEAS", "#7a9a8c", "#f7f0dc"), ("BOOKS", "#2f3a2c", "#e6d3a0"),
    ("FISHMONGER", "#dfe6e2", "#23566b"), ("POST OFFICE", "#8c1f1c", "#f4e3b8"), ("CLOCKS", "#23202a", "#d9b765"), ("NETS", "#31505c", "#efe6cc"),
    ("SMOKEHOUSE", "#2b2320", "#d99a55"), ("BOAT SHED", "#3b5f76", "#eee6d2"), ("THE BEETLE & BELL", "#24402f", "#e9c56a"), ("ROPE WORKS", "#6b5636", "#f3e6c4"),
    ("SAIL LOFT", "#e8e0cc", "#8c3a2a"), ("ICE HOUSE", "#cfdde2", "#2c4f66"), ("TIDEWICK", "#1c3447", "#f2e8cf"), ("POST", "#a3231f", "#f7e6c0"),
]


def draw(S):
    im = Image.new("RGB", (S, S), "#777")
    d = ImageDraw.Draw(im)
    h = S // 16
    path = "/tmp/rozha.ttf"
    if not os.path.exists(path):
        from fontTools.ttLib import TTFont

        f = TTFont(next(os.path.join(FONTS, f) for f in sorted(os.listdir(FONTS)) if "rozha" in f and "latin-4" in f))
        f.flavor = None
        f.save(path)
    for i, (text, back, ink) in enumerate(SIGNS):
        y = i * h
        d.rectangle([0, y, S, y + h], fill=back)
        d.rectangle([5, y + 4, S - 6, y + h - 5], outline=ink, width=2)
        font = ImageFont.truetype(path, int(h * 0.68))
        w = d.textlength(text, font=font)
        gap = min(h * 0.32, (S * 0.86 - w) / max(1, len(text)))
        x = (S - w - gap * (len(text) - 1)) / 2
        for ch in text:
            d.text((x, y + h * 0.5), ch, font=font, fill=ink, anchor="lm")
            x += d.textlength(ch, font=font) + gap
    return np.asarray(im, np.float32) / 255
