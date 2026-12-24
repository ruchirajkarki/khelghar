/** Piles up triangles for the surface shader and turns them into geometry. */
import * as THREE from "three";
import { GLOW, KEEP, PAINT } from "./surfaces";

export interface Part {
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  /** Half square root of the paint, then shade. */
  col: Float32Array;
  surf: Float32Array;
  index: Uint32Array;
  skin?: { index: Uint8Array; weight: Float32Array };
}

const coat = (v: number) => Math.min(1, Math.sqrt(Math.max(0, v)) / 2);

export class Bag {
  p: number[] = [];
  n: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  surf: number[] = [];
  idx: number[] = [];

  get size() {
    return this.p.length / 3;
  }

  vertex(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    c: readonly number[],
    shade: number,
    layer: number,
    code: number,
  ) {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.uv.push(u, v);
    this.col.push(coat(c[0]), coat(c[1]), coat(c[2]), shade);
    this.surf.push(layer, code);
    return this.size - 1;
  }

  tri(a: number, b: number, c: number) {
    this.idx.push(a, b, c);
  }

  /** A model from the kit, moved into place. Paint goes on for good. */
  model(part: Part, m: THREE.Matrix4, tint?: readonly number[], code = 0, dark = false) {
    const base = this.size;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3();
    const flip = m.determinant() < 0;
    const count = part.position.length / 3;
    for (let i = 0; i < count; i++) {
      v.fromArray(part.position, i * 3).applyMatrix4(m);
      this.p.push(v.x, v.y, v.z);
      v.fromArray(part.normal, i * 3)
        .applyMatrix3(nm)
        .normalize();
      this.n.push(v.x, v.y, v.z);
      this.uv.push(part.uv[i * 2], part.uv[i * 2 + 1]);
      let c = part.surf[i * 2 + 1];
      const k = i * 4;
      let r = part.col[k];
      let g = part.col[k + 1];
      let b = part.col[k + 2];
      if (c & PAINT) {
        if (tint) {
          r *= Math.sqrt(tint[0]);
          g *= Math.sqrt(tint[1]);
          b *= Math.sqrt(tint[2]);
        }
        c &= ~PAINT;
      }
      // Nobody home: the panes go dark.
      if (dark && c & GLOW) {
        c &= ~GLOW;
        r = 0.1;
        g = 0.12;
        b = 0.15;
      }
      this.col.push(r, g, b, part.col[k + 3]);
      this.surf.push(part.surf[i * 2], c | code);
    }
    const t = part.index;
    for (let i = 0; i < t.length; i += 3) {
      if (flip) this.idx.push(base + t[i], base + t[i + 2], base + t[i + 1]);
      else this.idx.push(base + t[i], base + t[i + 1], base + t[i + 2]);
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = pack({
      position: Float32Array.from(this.p),
      normal: Float32Array.from(this.n),
      uv: Float32Array.from(this.uv),
      col: Float32Array.from(this.col),
      surf: Float32Array.from(this.surf),
      index: Uint32Array.from(this.idx),
    });
    return g;
  }
}

/** Small numbers for the graphics card. */
export function pack(p: Part): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const n = p.position.length / 3;
  g.setAttribute("position", new THREE.BufferAttribute(p.position, 3));
  const nor = new Int8Array(n * 4);
  const col = new Uint8Array(n * 4);
  const surf = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) nor[i * 4 + k] = Math.round(p.normal[i * 3 + k] * 127);
    for (let k = 0; k < 4; k++) col[i * 4 + k] = Math.round(Math.min(1, p.col[i * 4 + k]) * 255);
    surf[i * 4] = p.surf[i * 2];
    surf[i * 4 + 1] = p.surf[i * 2 + 1];
  }
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 4, true));
  g.setAttribute("uv", new THREE.BufferAttribute(p.uv, 2));
  g.setAttribute("aCol", new THREE.BufferAttribute(col, 4, true));
  g.setAttribute("aSurf", new THREE.BufferAttribute(surf, 4, false));
  if (p.skin) {
    g.setAttribute("skinIndex", new THREE.BufferAttribute(p.skin.index, 4, false));
    g.setAttribute("skinWeight", new THREE.BufferAttribute(p.skin.weight, 4));
  }
  g.setIndex(new THREE.BufferAttribute(n < 65536 ? Uint16Array.from(p.index) : p.index, 1));
  return g;
}

export { GLOW, KEEP };
