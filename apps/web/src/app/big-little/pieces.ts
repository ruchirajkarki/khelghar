/**
 * Loads what scripts/art/big-little/pack.mjs wrote: squeezed meshes, several to
 * a file, each with lighter versions of itself for the distance.
 */
import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

export interface Head {
  name: string;
  kind: "part" | "far" | "props" | "house" | "tiny" | "room" | "model";
  lod?: number;
  count: number;
  wide: 2 | 4;
  lo: [number, number, number];
  hi: [number, number, number];
  size: number;
  uv: [number, number];
  v: number[];
  i: [number, number][];
  /** name, parent, head xyz, tail xyz */
  rig?: [string, number, number, number, number, number, number, number][];
}

export interface Piece {
  head: Head;
  /** One geometry per level of detail, sharing the same points. */
  levels: THREE.BufferGeometry[];
}

const STRIDES = [8, 4, 4, 4, 4, 4, 4];

export async function loadPieces(url: string, signal?: AbortSignal): Promise<Piece[]> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const buf = await res.arrayBuffer();
  await MeshoptDecoder.ready;
  const n = new DataView(buf).getUint32(0, true);
  const heads = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Head[];
  let at = 4 + n;
  const take = (size: number) => {
    const part = new Uint8Array(buf, at, size);
    at += size;
    return part;
  };
  return heads.map((head) => {
    const { count } = head;
    const streams = head.v.map((size, k) => {
      const out = new Uint8Array(count * STRIDES[k]);
      MeshoptDecoder.decodeGltfBuffer(out, count, STRIDES[k], take(size), "ATTRIBUTES");
      return out;
    });
    // Places are stored as shares of the box they fit in.
    const packed = new Uint16Array(streams[0].buffer);
    const position = new Float32Array(count * 3);
    const step = head.size / 65535;
    for (let i = 0; i < count; i++)
      for (let k = 0; k < 3; k++) position[i * 3 + k] = head.lo[k] + packed[i * 4 + k] * step;
    const tex = new Uint16Array(streams[2].buffer);
    const uv = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      uv[i * 2] = (tex[i * 2] / 65535) * head.uv[0];
      uv[i * 2 + 1] = (tex[i * 2 + 1] / 65535) * head.uv[1];
    }
    const shared: Record<string, THREE.BufferAttribute> = {
      position: new THREE.BufferAttribute(position, 3),
      normal: new THREE.BufferAttribute(new Int8Array(streams[1].buffer), 4, true),
      uv: new THREE.BufferAttribute(uv, 2),
      aTint: new THREE.BufferAttribute(streams[3], 4, true),
      aKind: new THREE.BufferAttribute(streams[4], 4, false),
    };
    if (streams[5]) {
      shared.skinIndex = new THREE.BufferAttribute(streams[5], 4, false);
      shared.skinWeight = new THREE.BufferAttribute(streams[6], 4, true);
    }
    const box = new THREE.Box3(new THREE.Vector3(...head.lo), new THREE.Vector3(...head.hi));
    const ball = box.getBoundingSphere(new THREE.Sphere());
    const levels = head.i.map(([len, size]) => {
      const raw = new Uint8Array(len * head.wide);
      MeshoptDecoder.decodeGltfBuffer(raw, len, head.wide, take(size), "TRIANGLES");
      const g = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(shared)) g.setAttribute(k, a);
      g.setIndex(
        new THREE.BufferAttribute(
          head.wide === 4 ? new Uint32Array(raw.buffer) : new Uint16Array(raw.buffer),
          1,
        ),
      );
      g.boundingBox = box;
      g.boundingSphere = ball;
      return g;
    });
    return { head, levels };
  });
}

/** A body on bones. Bones lie along the world's axes at rest, so poses are plain turns. */
export interface Puppet {
  mesh: THREE.SkinnedMesh;
  root: THREE.Group;
  bones: Record<string, THREE.Bone>;
  rest: Record<string, THREE.Vector3>;
  tall: number;
}

export function makePuppet(piece: Piece, material: THREE.Material, level = 0): Puppet {
  const rig = piece.head.rig;
  if (!rig) throw new Error(`${piece.head.name} has no bones`);
  const list: THREE.Bone[] = [];
  const bones: Record<string, THREE.Bone> = {};
  const rest: Record<string, THREE.Vector3> = {};
  const root = new THREE.Group();
  for (const [name, parent, x, y, z] of rig) {
    const b = new THREE.Bone();
    b.name = name;
    if (parent >= 0) {
      const p = rig[parent];
      b.position.set(x - p[2], y - p[3], z - p[4]);
      list[parent].add(b);
    } else {
      b.position.set(x, y, z);
      root.add(b);
    }
    rest[name] = b.position.clone();
    list.push(b);
    bones[name] = b;
  }
  const mesh = new THREE.SkinnedMesh(piece.levels[Math.min(level, piece.levels.length - 1)], material);
  root.updateMatrixWorld(true);
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);
  mesh.bind(new THREE.Skeleton(list), new THREE.Matrix4());
  mesh.bindMode = THREE.DetachedBindMode;
  return { mesh, root, bones, rest, tall: piece.head.hi[1] };
}
