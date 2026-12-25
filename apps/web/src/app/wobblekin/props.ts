/** The Blender props (scripts/art/wobblekin-models.py), unpacked for instancing. */
import { BufferAttribute, type BufferGeometry, type Mesh } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const URL = "/models/wobblekin/props.glb";
export type Props = ReadonlyMap<string, BufferGeometry>;

let loading: Promise<Props> | null = null;

/** Loads once a visit; a failed download can be tried again. */
export function loadProps(): Promise<Props> {
  loading ??= read().catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

async function read(): Promise<Props> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(URL);
  gltf.scene.updateMatrixWorld(true);
  const out = new Map<string, BufferGeometry>();
  gltf.scene.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    // The packer hangs each mesh under a node that carries its name.
    const name = mesh.parent?.name || mesh.name;
    const g = mesh.geometry.clone();
    // The file packs numbers small; instancing needs plain ones in metres.
    for (const key of ["position", "normal", "color"]) {
      const a = g.getAttribute(key);
      if (!a) continue;
      const flat = new Float32Array(a.count * 3);
      for (let i = 0; i < a.count; i++) {
        flat[i * 3] = a.getX(i);
        flat[i * 3 + 1] = a.getY(i);
        flat[i * 3 + 2] = a.getZ(i);
      }
      g.setAttribute(key, new BufferAttribute(flat, 3));
    }
    g.applyMatrix4(mesh.matrixWorld);
    g.computeBoundingSphere();
    out.set(name, g);
    mesh.geometry.dispose();
  });
  return out;
}
