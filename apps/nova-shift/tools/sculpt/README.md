# The sculpted look

What stands in `art/real` is made here, with Blender as a Python package (`pip install bpy scikit-image`) and nothing
from outside. Run them in this order from any empty folder with an `out` folder in it:

| Script | Makes |
| --- | --- |
| `canyon.py 2048 72 out/canyon.png` | The Flat's canyon, lit the slow way (about 12 minutes) |
| `around.py 512 48 out/around.png` | The same canyon all the way round, for what shines |
| `stones.py 1024 24` | The kit of cut stones: `out/stones.glb` and its pictures |
| `nova.py` (`nova.py preview` for a quick look) | Nova, his bones and his skin |
| `king.py` | The Folded King's three collars |
| `pack.py nova stone king canyon around` | Packs the pictures into `art/real`. Copy the `.glb` files there by hand |

Colour carries a fourth value: glow for Nova, metal for the King. The `-lines` pictures hold the surface's lean in red
and green and its shade in blue. `shaders/real.gdshaderinc` lights all of it in one pass.
