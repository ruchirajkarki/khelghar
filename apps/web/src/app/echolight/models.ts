/** The models from apps/web/scripts/art/echolight-models.py, ready to merge or instance. */
import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export type Models = (name: string) => THREE.BufferGeometry;

/** Plain floats in the model's own space: position, normal and baked shade. */
function unpack(node: THREE.Object3D): THREE.BufferGeometry {
  let mesh: THREE.Mesh | undefined;
  node.traverse((o) => {
    if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
  });
  if (!mesh) throw new Error(`${node.name} has no mesh`);
  const from = mesh.geometry;
  const to = new THREE.BufferGeometry();
  const { count } = from.attributes.position;
  const read = (name: string, size: number) => {
    const a = from.attributes[name];
    const out = new Float32Array(count * size);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < size; k++) out[i * size + k] = a ? a.getComponent(i, k) : 1;
    }
    return new THREE.BufferAttribute(out, size);
  };
  to.setAttribute("position", read("position", 3));
  to.setAttribute("normal", read("normal", 3));
  to.setAttribute("aShade", read("color", 1));
  const index = from.index
    ? Uint32Array.from(from.index.array)
    : Uint32Array.from({ length: count }, (_, i) => i);
  to.setIndex(new THREE.BufferAttribute(index, 1));
  node.updateWorldMatrix(true, true);
  // Undo the compressor's scaling, but keep the model's own origin.
  to.applyMatrix4(node.matrixWorld.clone().invert().multiply(mesh.matrixWorld));
  return to;
}

export async function loadModels(url: string): Promise<Models> {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  const ready = new Map<string, THREE.BufferGeometry>();
  return (name) => {
    let g = ready.get(name);
    if (!g) {
      const node = gltf.scene.getObjectByName(name);
      if (!node) throw new Error(`No model called ${name}`);
      g = unpack(node);
      ready.set(name, g);
    }
    return g;
  };
}
