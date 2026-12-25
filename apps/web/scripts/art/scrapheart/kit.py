"""Shared building blocks for Scrapheart's models: a small mesh builder that works in the
game's axes (x right, y up, z out), and painted, rusted, worn materials that can be baked."""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

TEX = os.environ.get("SCRAP_TEX", "tex")
PI = math.pi


def move(x=0, y=0, z=0):
    return Matrix.Translation((x, y, z))


def turn(axis, deg):
    return Matrix.Rotation(math.radians(deg), 4, axis.upper())


def scale(x, y=None, z=None):
    return Matrix.Diagonal((x, x if y is None else y, x if z is None else z, 1))


class Build:
    """Collects faces in the game's axes and turns them into one Blender mesh."""

    def __init__(self, name):
        self.name = name
        self.v = []
        self.f = []
        self.m = []
        self.mats = []
        self.stack = [Matrix.Identity(4)]

    # -- frames
    def at(self, *ms):
        b = self

        class Frame:
            def __enter__(s):
                m = b.stack[-1]
                for x in ms:
                    m = m @ x
                b.stack.append(m)

            def __exit__(s, *a):
                b.stack.pop()

        return Frame()

    def _mat(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def add(self, verts, faces, mat):
        o = len(self.v)
        t = self.stack[-1]
        flip = t.determinant() < 0
        k = self._mat(mat)
        for p in verts:
            self.v.append(t @ Vector(p))
        for f in faces:
            self.f.append([o + i for i in (reversed(f) if flip else f)])
            self.m.append(k)

    # -- shapes
    def box(self, c, s, mat, taper=(1, 1), rot=None):
        """taper scales the top's x and z."""
        x, y, z = (q / 2 for q in s)
        tx, tz = taper
        vs = [(-x, -y, -z), (x, -y, -z), (x, -y, z), (-x, -y, z),
              (-x * tx, y, -z * tz), (x * tx, y, -z * tz), (x * tx, y, z * tz), (-x * tx, y, z * tz)]
        fs = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
        with self.at(move(*c), *(rot or [])):
            self.add(vs, fs, mat)

    def soft(self, c, s, mat, r=0.05, n=2, rot=None):
        """A box with rounded upright edges and softened top and bottom."""
        x, y, z = (q / 2 for q in s)
        r = min(r, x * 0.98, z * 0.98)
        ring = []
        for cx, cz, a0 in ((x - r, z - r, 0), (-x + r, z - r, 90), (-x + r, -z + r, 180), (x - r, -z + r, 270)):
            for i in range(n + 1):
                a = math.radians(a0 + 90 * i / n)
                ring.append((cx + r * math.cos(a), cz + r * math.sin(a)))
        e = min(r * 0.5, y * 0.3)
        lv = [(-y, 1 - e / max(x, z)), (-y + e, 1), (y - e, 1), (y, 1 - e / max(x, z))]
        k = len(ring)
        vs = [(px * sc, h, pz * sc) for h, sc in lv for px, pz in ring]
        fs = [tuple(range(k)), tuple(reversed(range(3 * k, 4 * k)))]
        for a in range(3):
            for i in range(k):
                j = (i + 1) % k
                fs.append((a * k + i, (a + 1) * k + i, (a + 1) * k + j, a * k + j))
        with self.at(move(*c), *(rot or [])):
            self.add(vs, fs, mat)

    def lathe(self, prof, mat, seg=14, c=(0, 0, 0), rot=None, sx=1, sz=1, cap=True):
        """Turn a profile of (radius, height) round the y axis."""
        vs, fs = [], []
        for r, h in prof:
            for i in range(seg):
                a = 2 * PI * i / seg
                vs.append((max(r, 1e-4) * math.cos(a) * sx, h, max(r, 1e-4) * math.sin(a) * sz))
        for k in range(len(prof) - 1):
            for i in range(seg):
                j = (i + 1) % seg
                fs.append((k * seg + i, (k + 1) * seg + i, (k + 1) * seg + j, k * seg + j))
        if cap:
            if prof[0][0] > 1e-3:
                fs.append(tuple(range(seg)))
            if prof[-1][0] > 1e-3:
                o = (len(prof) - 1) * seg
                fs.append(tuple(reversed(range(o, o + seg))))
        with self.at(move(*c), *(rot or [])):
            self.add(vs, fs, mat)

    def cyl(self, a, b, r, mat, seg=10, r2=None, cap=True):
        a, b = Vector(a), Vector(b)
        d = b - a
        q = Vector((0, 1, 0)).rotation_difference(d.normalized()).to_matrix().to_4x4()
        with self.at(move(*a), q):
            self.lathe([(r, 0), (r if r2 is None else r2, d.length)], mat, seg, cap=cap)

    def disc(self, c, r, t, mat, seg=20, axis="z", dome=0.0):
        """A round plate facing +z (or another axis)."""
        rot = {"z": [turn("x", 90)], "y": [], "x": [turn("z", -90)]}[axis]
        prof = [(r, -t / 2), (r, t / 2)]
        if dome:
            prof += [(r * 0.7, t / 2 + dome * 0.6), (r * 0.3, t / 2 + dome * 0.95)]
        self.lathe(prof, mat, seg, c, rot)

    def tube(self, pts, r, mat, seg=6, closed=False, r2=None):
        """A pipe through points. r can be a list, one for each point."""
        P = [Vector(p) for p in pts]
        n = len(P)
        up = None
        vs, fs = [], []
        for i, p in enumerate(P):
            if closed:
                d = (P[(i + 1) % n] - P[i - 1]).normalized()
            else:
                d = (P[min(n - 1, i + 1)] - P[max(0, i - 1)]).normalized()
            if up is None:
                up = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
            u = (up - d * up.dot(d)).normalized()
            up = u
            w = d.cross(u)
            rr = r[i] if isinstance(r, (list, tuple)) else r if r2 is None else r + (r2 - r) * i / max(1, n - 1)
            for k in range(seg):
                a = 2 * PI * k / seg
                vs.append(p + u * (rr * math.cos(a)) + w * (rr * math.sin(a)))
        m = n if closed else n - 1
        for i in range(m):
            for k in range(seg):
                a, b = i * seg + k, i * seg + (k + 1) % seg
                c, d = ((i + 1) % n) * seg + (k + 1) % seg, ((i + 1) % n) * seg + k
                fs.append((a, b, c, d))
        if not closed:
            fs.append(tuple(reversed(range(seg))))
            fs.append(tuple(range((n - 1) * seg, n * seg)))
        self.add(vs, fs, mat)

    def torus(self, c, R, r, mat, seg=20, ring=8, axis="z", arc=360, squash=1.0):
        rot = {"z": [], "y": [turn("x", 90)], "x": [turn("y", 90)]}[axis]
        n = seg
        pts = [(R * math.cos(math.radians(arc * i / n)), R * math.sin(math.radians(arc * i / n)), 0)
               for i in range(n if arc >= 360 else n + 1)]
        with self.at(move(*c), *rot, scale(1, 1, squash)):
            self.tube(pts, r, mat, ring, closed=arc >= 360)

    def ball(self, c, r, mat, seg=12, rows=7, s=(1, 1, 1), rot=None):
        prof = [(math.sin(PI * i / rows) * r, -math.cos(PI * i / rows) * r) for i in range(rows + 1)]
        with self.at(move(*c), *(rot or []), scale(*s)):
            self.lathe(prof, mat, seg, cap=False)

    def plate(self, pts, t, mat, c=(0, 0, 0), rot=None, bulge=0.0, inset=0.0):
        """An outline in x, y (anticlockwise) given thickness along z; it can bulge outwards."""
        k = len(pts)
        cx = sum(p[0] for p in pts) / k
        cy = sum(p[1] for p in pts) / k
        vs = [(x, y, -t / 2) for x, y in pts] + [(x, y, t / 2) for x, y in pts]
        fs = [tuple(reversed(range(k)))]
        fs += [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)]
        if bulge or inset:
            q = inset or 0.25
            vs += [(x + (cx - x) * q, y + (cy - y) * q, t / 2 + bulge) for x, y in pts]
            fs += [(k + i, k + (i + 1) % k, 2 * k + (i + 1) % k, 2 * k + i) for i in range(k)]
            fs.append(tuple(range(2 * k, 3 * k)))
        else:
            fs.append(tuple(range(k, 2 * k)))
        with self.at(move(*c), *(rot or [])):
            self.add(vs, fs, mat)

    def bend(self, pts, w, t, mat, axis="x"):
        """A strip of width w along x, following points in (y, z)."""
        P = [Vector((0, p[0], p[1])) for p in pts]
        vs, fs = [], []
        n = len(P)
        for i, p in enumerate(P):
            d = (P[min(n - 1, i + 1)] - P[max(0, i - 1)]).normalized()
            nrm = Vector((1, 0, 0)).cross(d)
            for s in (-1, 1):
                for o in (0, 1):
                    q = p + nrm * (t * o)
                    vs.append((s * w / 2, q.y, q.z))
        for i in range(n - 1):
            a, b = i * 4, (i + 1) * 4
            fs += [(a, a + 2, b + 2, b), (a + 1, b + 1, b + 3, a + 3), (a, b, b + 1, a + 1), (a + 2, a + 3, b + 3, b + 2)]
        fs += [(0, 1, 3, 2), ((n - 1) * 4, (n - 1) * 4 + 2, (n - 1) * 4 + 3, (n - 1) * 4 + 1)]
        self.add(vs, fs, mat)

    def bolts(self, pts, r, mat, axis="z", h=None):
        for p in pts:
            rot = {"z": [turn("x", 90)], "y": [], "x": [turn("z", -90)]}[axis]
            self.lathe([(r, 0), (r * 0.85, h or r * 0.8)], mat, 6, p, rot)

    def spring(self, c, R, h, turns, r, mat, seg=5, per=9):
        n = int(turns * per)
        self.tube([(c[0] + R * math.cos(2 * PI * i / per), c[1] - h / 2 + h * i / n, c[2] + R * math.sin(2 * PI * i / per))
                   for i in range(n + 1)], r, mat, seg)

    # -- out
    def finish(self, size=None, dent=0.0, seed=0, sharp=38, centre=True):
        """Make the object, fitted exactly to `size`, with a little damage."""
        bm = bmesh.new()
        vs = [bm.verts.new(p) for p in self.v]
        bm.verts.ensure_lookup_table()
        for f, m in zip(self.f, self.m):
            try:
                face = bm.faces.new([vs[i] for i in f])
                face.material_index = m
            except ValueError:
                pass
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-4)
        if dent:
            from mathutils import noise
            for v in bm.verts:
                n = noise.noise_vector(v.co * 2.7 + Vector((seed * 3.1, seed, 0)))
                v.co += n * dent
        if size and bm.verts:
            lo = Vector([min(v.co[i] for v in bm.verts) for i in range(3)])
            hi = Vector([max(v.co[i] for v in bm.verts) for i in range(3)])
            mid = (lo + hi) / 2
            k = Vector([size[i] / max(1e-4, hi[i] - lo[i]) for i in range(3)])
            if max(k) / min(k) > 1.45:
                print(f"NOTE {self.name}: built {[round(hi[i]-lo[i],2) for i in range(3)]} wanted {size}")
            for v in bm.verts:
                v.co = Vector([(v.co[i] - mid[i]) * k[i] for i in range(3)])
        # To Blender's axes.
        for v in bm.verts:
            v.co = Vector((v.co.x, -v.co.z, v.co.y))
        for e in bm.edges:
            e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0) < math.radians(sharp)
        for f in bm.faces:
            f.smooth = True
        me = bpy.data.meshes.new(self.name)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        bm.to_mesh(me)
        bm.free()
        for m in self.mats:
            me.materials.append(material(m))
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


# ---- Materials ---------------------------------------------------------------------------

_cache = {}


class Graph:
    """A few words for wiring shader nodes."""

    def __init__(self, tree):
        self.t = tree

    def node(self, kind, **kw):
        n = self.t.nodes.new(kind)
        for k, v in kw.items():
            setattr(n, k, v)
        return n

    def put(self, sock, val):
        if hasattr(val, "is_output"):
            self.t.links.new(val, sock)
        elif isinstance(val, (tuple, list)) and len(val) == 3 and sock.type == "RGBA":
            sock.default_value = (*val, 1)
        else:
            sock.default_value = val

    def math(self, op, a, b=0.0, c=None):
        n = self.node("ShaderNodeMath", operation=op)
        self.put(n.inputs[0], a)
        self.put(n.inputs[1], b)
        if c is not None:
            self.put(n.inputs[2], c)
        return n.outputs[0]

    def mix(self, f, a, b, kind="MIX"):
        n = self.node("ShaderNodeMix", data_type="RGBA", blend_type=kind)
        self.put(n.inputs[0], f)
        self.put(n.inputs[6], a)
        self.put(n.inputs[7], b)
        return n.outputs[2]

    def lerp(self, f, a, b):
        n = self.node("ShaderNodeMix", data_type="FLOAT")
        self.put(n.inputs[0], f)
        self.put(n.inputs[2], a)
        self.put(n.inputs[3], b)
        return n.outputs[0]

    def step(self, x, lo, hi):
        n = self.node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        self.put(n.inputs[0], x)
        self.put(n.inputs[1], lo)
        self.put(n.inputs[2], hi)
        return n.outputs[0]

    def coord(self, sx=1.0, sy=None, sz=None):
        c = self.node("ShaderNodeTexCoord")
        m = self.node("ShaderNodeMapping")
        self.t.links.new(c.outputs["Object"], m.inputs[0])
        m.inputs["Scale"].default_value = (sx, sx if sy is None else sy, sx if sz is None else sz)
        return m.outputs[0]

    def noise(self, s, detail=4, vec=None, rough=0.55):
        n = self.node("ShaderNodeTexNoise")
        self.put(n.inputs["Vector"], vec or self.coord())
        n.inputs["Scale"].default_value = s
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough
        return n.outputs[0]

    def scan(self, name, which, size=1.0):
        """A scanned texture laid on from three sides. `size` is metres across."""
        n = self.node("ShaderNodeTexImage", projection="BOX", projection_blend=0.25)
        f = os.path.join(TEX, f"{name}_{which}.jpg")
        n.image = bpy.data.images.load(f, check_existing=True)
        if which != "c":
            n.image.colorspace_settings.name = "Non-Color"
        self.t.links.new(self.coord(1 / size), n.inputs[0])
        return n.outputs[0]

    def bright(self, c):
        n = self.node("ShaderNodeRGBToBW")
        self.put(n.inputs[0], c)
        return n.outputs[0]

    def split(self, c):
        n = self.node("ShaderNodeSeparateColor")
        self.put(n.inputs[0], c)
        return n.outputs

    def edge(self, r=0.02):
        """1 where the surface turns a corner."""
        b = self.node("ShaderNodeBevel", samples=4)
        b.inputs[0].default_value = r
        g = self.node("ShaderNodeNewGeometry")
        d = self.node("ShaderNodeVectorMath", operation="DOT_PRODUCT")
        self.t.links.new(b.outputs[0], d.inputs[0])
        self.t.links.new(g.outputs["Normal"], d.inputs[1])
        return self.step(self.math("SUBTRACT", 1.0, d.outputs["Value"]), 0.01, 0.16)

    def cavity(self, d=0.12):
        a = self.node("ShaderNodeAmbientOcclusion", samples=4)
        a.inputs["Distance"].default_value = d
        return self.math("SUBTRACT", 1.0, a.outputs["AO"])

    def bump(self, h, strength=0.4, dist=0.01, normal=None):
        b = self.node("ShaderNodeBump")
        b.inputs["Strength"].default_value = strength
        b.inputs["Distance"].default_value = dist
        self.put(b.inputs["Height"], h)
        if normal is not None:
            self.put(b.inputs["Normal"], normal)
        return b.outputs[0]

    def round(self, r):
        b = self.node("ShaderNodeBevel", samples=4)
        b.inputs[0].default_value = r
        return b.outputs[0]


def material(spec):
    """spec: (kind, colour or None, options...) as hashable tuples. Returns a cached material."""
    if spec in _cache:
        return _cache[spec]
    kind, col, opts = spec
    o = dict(opts)
    m = bpy.data.materials.new(f"{kind}-{len(_cache)}")
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    g = Graph(t)
    wear = o.get("wear", 0.45)
    bev = o.get("round", 0.012)
    rust = lambda: g.scan("rusty_metal_02" if o.get("pale") else "rust_coarse_01", "c", 1.1)
    out = {"tint": 0.0, "normal": None}
    big = g.noise(2.2, 5)
    fine = g.noise(26, 6)
    if kind == "paint":
        e = g.edge(0.022)
        spots = g.math("ADD", g.math("MULTIPLY", big, 0.75), g.math("MULTIPLY", fine, 0.42))
        lvl = g.math("ADD", spots, g.math("MULTIPLY", e, 0.34))
        lvl = g.math("ADD", lvl, g.math("MULTIPLY", g.cavity(0.1), 0.16))
        hi = 0.87 - wear * 0.42
        bare = g.step(lvl, hi - 0.03, hi)
        rusty = g.step(lvl, hi - 0.005, hi + 0.035)
        streak = g.step(g.noise(3.0, 3, g.coord(9, 9, 0.9)), 0.52, 0.78)
        base = g.mix(g.step(big, 0.3, 0.75), tuple(c * 0.86 for c in col), tuple(min(1, c * 1.08) for c in col))
        base = g.mix(g.math("MULTIPLY", streak, 0.35 + wear * 0.35), base, (0.16, 0.085, 0.045))
        grime = g.step(g.cavity(0.22), 0.1, 0.75)
        base = g.mix(g.math("MULTIPLY", grime, 0.6), base, (0.045, 0.036, 0.03))
        c = g.mix(bare, base, (0.33, 0.32, 0.31))
        c = g.mix(rusty, c, g.mix(0.35, rust(), (0.2, 0.075, 0.03)))
        out["colour"] = c
        out["rough"] = g.lerp(rusty, g.lerp(bare, g.math("ADD", o.get("rough", 0.34), g.math("MULTIPLY", grime, 0.35)), 0.42), 0.88)
        out["metal"] = g.lerp(rusty, g.lerp(bare, 0.0, 0.85), 0.1)
        if o.get("tint"):
            out["tint"] = g.math("MULTIPLY", g.math("SUBTRACT", 1.0, bare), 0.45)
        h = g.math("ADD", g.math("MULTIPLY", bare, -0.7), g.math("MULTIPLY", g.math("MULTIPLY", fine, rusty), 0.8))
        h = g.math("ADD", h, g.math("MULTIPLY", g.noise(5, 2), o.get("dents", 1.0) * 1.2))
        out["normal"] = g.bump(h, 0.55, 0.012, g.round(bev))
    elif kind == "rust":
        s = rust()
        c = g.mix(g.step(big, 0.35, 0.7), g.mix(0.55, s, (0.08, 0.04, 0.025), "MULTIPLY"), s)
        e = g.edge(0.02)
        c = g.mix(g.math("MULTIPLY", e, 0.5), c, (0.32, 0.27, 0.23))
        c = g.mix(g.math("MULTIPLY", g.step(g.cavity(0.2), 0.1, 0.8), 0.6), c, (0.03, 0.02, 0.015))
        out.update(colour=c, rough=g.lerp(e, 0.86, 0.5), metal=g.lerp(e, 0.15, 0.75))
        out["normal"] = g.bump(g.math("ADD", g.bright(s), g.math("MULTIPLY", fine, 0.7)), 0.6, 0.012, g.round(bev))
    elif kind in ("steel", "iron", "chrome", "copper", "bronze"):
        look = {
            "steel": ((0.42, 0.42, 0.43), 0.34, 1.0, 0.42),
            "iron": ((0.095, 0.09, 0.088), 0.55, 0.75, 0.5),
            "chrome": ((0.72, 0.73, 0.75), 0.11, 1.0, 0.25),
            "copper": ((0.62, 0.27, 0.14), 0.32, 1.0, 0.4),
            "bronze": ((0.42, 0.27, 0.1), 0.36, 1.0, 0.4),
        }[kind]
        b0 = col or look[0]
        w = o.get("wear", look[3])
        e = g.edge(0.02)
        cav = g.step(g.cavity(0.18), 0.08, 0.75)
        spots = g.math("ADD", g.math("MULTIPLY", big, 0.7), g.math("MULTIPLY", fine, 0.45))
        spots = g.math("ADD", spots, g.math("MULTIPLY", cav, 0.25))
        bad = g.step(spots, 0.97 - w * 0.5, 1.08 - w * 0.5)
        tarnish = (0.09, 0.2, 0.16) if kind in ("copper", "bronze") else None
        base = g.mix(g.step(g.noise(9, 4), 0.35, 0.7), tuple(c * 0.72 for c in b0), b0)
        base = g.mix(g.math("MULTIPLY", e, 0.6), base, tuple(min(1, c * 1.5 + 0.05) for c in b0))
        c = g.mix(bad, base, tarnish or rust())
        c = g.mix(g.math("MULTIPLY", cav, 0.65), c, (0.03, 0.024, 0.02))
        r = g.math("ADD", look[1], g.math("MULTIPLY", g.noise(14, 5), 0.22))
        out.update(colour=c, rough=g.lerp(bad, r, 0.82), metal=g.lerp(bad, look[2], 0.12))
        h = g.math("ADD", g.math("MULTIPLY", fine, 0.5), g.math("MULTIPLY", bad, 0.5))
        out["normal"] = g.bump(h, 0.35 if kind != "chrome" else 0.12, 0.01, g.round(bev))
    elif kind == "rubber":
        c0 = col or (0.028, 0.027, 0.028)
        dust = g.step(g.math("ADD", big, g.math("MULTIPLY", g.edge(0.02), 0.3)), 0.45, 0.85)
        c = g.mix(g.math("MULTIPLY", dust, 0.5), c0, (0.2, 0.17, 0.14) if not col else tuple(x * 0.55 + 0.06 for x in col))
        out.update(colour=c, rough=g.lerp(dust, 0.62, 0.92), metal=0.0)
        out["normal"] = g.bump(fine, 0.25, 0.008, g.round(bev))
    elif kind == "plastic":
        dust = g.step(g.math("ADD", big, g.math("MULTIPLY", g.cavity(0.15), 0.4)), 0.5, 0.95)
        c = g.mix(g.step(big, 0.3, 0.8), tuple(x * 0.8 for x in col), col)
        c = g.mix(g.math("MULTIPLY", dust, 0.55), c, (0.12, 0.1, 0.08))
        out.update(colour=c, rough=g.lerp(dust, o.get("rough", 0.38), 0.8), metal=0.0)
        out["tint"] = 0.45 if o.get("tint") else 0.0
        out["normal"] = g.bump(fine, 0.2, 0.006, g.round(bev))
    elif kind == "wood":
        name = o.get("scan", "weathered_planks")
        s = g.scan(name, "c", o.get("size", 1.2))
        c = g.mix(1.0, s, col, "MULTIPLY") if col else s
        if o.get("paint"):
            chip = g.step(g.math("ADD", g.math("ADD", g.math("MULTIPLY", big, 0.7), g.math("MULTIPLY", fine, 0.4)), g.math("MULTIPLY", g.edge(0.025), 0.3)), 0.84 - wear * 0.4, 0.88 - wear * 0.4)
            c = g.mix(chip, g.mix(0.25, o["paint"], s, "MULTIPLY"), s)
            rgh = g.lerp(chip, 0.45, 0.85)
        else:
            rgh = o.get("rough", 0.78)
        c = g.mix(g.math("MULTIPLY", g.step(g.cavity(0.2), 0.1, 0.8), 0.65), c, (0.025, 0.018, 0.012))
        out.update(colour=c, rough=g.math("ADD", rgh, g.math("MULTIPLY", g.noise(11, 4), 0.12)), metal=0.0)
        out["normal"] = g.bump(g.bright(s), 0.45, 0.01, g.round(bev))
    elif kind == "glass":
        c = g.mix(g.step(g.math("ADD", big, g.math("MULTIPLY", g.cavity(0.2), 0.7)), 0.45, 0.95), col or (0.02, 0.03, 0.035), (0.13, 0.12, 0.1))
        out.update(colour=c, rough=g.lerp(g.step(big, 0.45, 0.8), 0.06, 0.4), metal=0.0)
        out["normal"] = g.round(bev)
    elif kind == "light":
        # Shines when it's on something alive.
        out.update(colour=g.mix(g.step(big, 0.4, 0.8), col, tuple(x * 0.8 for x in col)), rough=0.25, metal=0.0, tint=1.0)
        out["normal"] = g.round(bev)
    elif kind == "scan":
        # Brick, tile, plaster, corrugated iron and so on, straight from the scan.
        s = g.scan(o["scan"], "c", o.get("size", 1.5))
        arm = g.split(g.scan(o["scan"], "a", o.get("size", 1.5)))
        c = g.mix(1.0, s, col, "MULTIPLY") if col else s
        c = g.mix(g.math("MULTIPLY", g.step(g.cavity(0.5), 0.1, 0.9), 0.6), c, (0.03, 0.025, 0.02))
        streak = g.step(g.noise(1.4, 3, g.coord(3, 3, 0.4)), 0.55, 0.85)
        c = g.mix(g.math("MULTIPLY", streak, 0.4), c, (0.05, 0.042, 0.035))
        out.update(colour=c, rough=arm[1], metal=arm[2])
        out["normal"] = g.bump(g.bright(s), 0.8, 0.03, g.round(bev))
    else:
        raise ValueError(kind)
    m["_"] = 1
    m_out = g.node("ShaderNodeOutputMaterial")
    em = g.node("ShaderNodeEmission")
    bsdf = g.node("ShaderNodeBsdfPrincipled")
    g.put(bsdf.inputs["Base Color"], out["colour"])
    g.put(bsdf.inputs["Roughness"], out["rough"])
    g.put(bsdf.inputs["Metallic"], out["metal"])
    if out["normal"] is not None:
        g.put(bsdf.inputs["Normal"], out["normal"])
    # Data passes go out through an emission.
    comb = g.node("ShaderNodeCombineColor")
    ao = g.node("ShaderNodeAmbientOcclusion", samples=6)
    ao.inputs["Distance"].default_value = o.get("ao", 0.5)
    g.put(comb.inputs[0], ao.outputs["AO"])
    g.put(comb.inputs[1], out["rough"])
    g.put(comb.inputs[2], out["metal"])
    tint = g.node("ShaderNodeCombineColor")
    for i in range(3):
        g.put(tint.inputs[i], out["tint"])
    col_mix = g.mix(0.0, out["colour"], (0, 0, 0))
    img = g.node("ShaderNodeTexImage")
    img.name = "bake"
    m["col"] = tuple(col or {"rust": (0.2, 0.09, 0.04), "steel": (0.4, 0.4, 0.42), "iron": (0.1, 0.1, 0.1), "chrome": (0.7, 0.72, 0.75), "copper": (0.6, 0.27, 0.14), "bronze": (0.42, 0.27, 0.1), "rubber": (0.03, 0.03, 0.03), "wood": (0.3, 0.2, 0.12), "glass": (0.03, 0.05, 0.06), "scan": (0.4, 0.2, 0.14)}.get(kind, (0.3, 0.3, 0.3)))
    _cache[spec] = m
    _ends[m.name] = (em, bsdf, m_out, {"colour": col_mix, "orm": comb.outputs[0], "tint": tint.outputs[0]}, img)
    return m


_ends = {}


def use(which, image=None):
    """Point every material at one output: 'look' to render, or a pass to bake."""
    for name, (em, bsdf, out, ends, img) in _ends.items():
        t = bpy.data.materials[name].node_tree
        if which in ends:
            t.links.new(ends[which], em.inputs[0])
            t.links.new(em.outputs[0], out.inputs[0])
        else:
            t.links.new(bsdf.outputs[0], out.inputs[0])
        if image:
            img.image = image
            t.nodes.active = img


def M(kind, col=None, **o):
    return (kind, col, tuple(sorted(o.items())))
