"""The home page's thumbnail and the picture of the giant under the map, straight from the models.

  python thumb.py <raw folder> <public folder>
"""

import os
import subprocess
import sys
import tempfile

from PIL import Image

RAW, PUBLIC = sys.argv[1:3]
OUT = f"{PUBLIC}/art/swingback"
os.makedirs(OUT, exist_ok=True)
here = os.path.dirname(os.path.abspath(__file__))
tmp = tempfile.mkdtemp()


def shot(name, model, view, w, h, only="", pose="", **env):
    p = f"{tmp}/{name}.png"
    e = {**os.environ, "CLEAR": "1", "W": str(w), "H": str(h), **env}
    subprocess.run([sys.executable, f"{here}/look.py", f"{RAW}/{model}.glb", RAW, p, view, only, pose], env=e, check=True)
    return Image.open(p)


g = shot("giant", "giant", "78,7,2.05", 2700, 1300)
b = g.getbbox()
g = g.crop((b[0] - 20, b[1] - 20, b[2] + 20, b[3] + 20))
g.resize((1000, round(g.height * 1000 / g.width)), Image.LANCZOS).save(f"{OUT}/giant.webp", quality=82)

pose = "arm.r=-80,0,10;fore.r=-8,0,0;arm.l=12,0,-65;fore.l=-20,0,-40;thigh.r=0,0,75;shin.r=0,0,-75;thigh.l=0,0,30;shin.l=0,0,-80;head=0,-28,8;hips=0,0,10;foot.r=0,0,-30;foot.l=0,0,-40;grip.r=70,0,0;tips.r=80,0,0"
ape = shot("ape", "gibbon", "28,-4,1.3,0.1,0.95,0", 1300, 1300, pose=pose, TINT="0.86,0.66,0.4")
bough = shot("bough", "props", "80,8,1.9", 1500, 700, only="bough_a")
page = Image.new("RGBA", (1420, 1065), (0, 0, 0, 0))
a = ape.getbbox()
ape = ape.crop(a)
bough = bough.crop(bough.getbbox())
bough = bough.resize((1420, round(bough.height * 1420 / bough.width)), Image.LANCZOS)
page.alpha_composite(bough, (0, 0))
hand = 330 - a[0] % 1
ape = ape.resize((round(ape.width * 0.86), round(ape.height * 0.86)), Image.LANCZOS)
page.alpha_composite(ape.crop((0, 0, ape.width, 1065 - 215)), (560, 215))
page.crop((330, 130, 1330, 880)).resize((320, 240), Image.LANCZOS).save(f"{OUT}/thumb.webp", quality=88)
page.save(f"{tmp}/page.png")
print(f"{tmp}/page.png")
