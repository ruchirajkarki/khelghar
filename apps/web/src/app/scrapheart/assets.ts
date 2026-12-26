/**
 * Scrapheart's models and textures. Small atlases and the first place come
 * first, so the fight starts early; the sharper atlases replace them while
 * you play.
 */
import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";

const MODEL = "/models/scrapheart/";
const TEXTURE = "/textures/scrapheart/";

/** junk = everything you can wear, special = the foes' own parts, scenery = the places, heaps = the piles. */
export type Atlas = "junk" | "special" | "scenery" | "heaps";
export type MapKind = "colour" | "normal" | "orm";

/** Plain floats in the model's own space, so many pieces can share one draw call. */
function unpack(mesh: THREE.Mesh): THREE.BufferGeometry {
  const from = mesh.geometry;
  const to = new THREE.BufferGeometry();
  const { count } = from.attributes.position;
  for (const [name, size] of [
    ["position", 3],
    ["normal", 3],
    ["uv", 2],
  ] as const) {
    const a = from.attributes[name];
    const out = new Float32Array(count * size);
    for (let i = 0; i < count; i++)
      for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(i, k);
    to.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  const index = from.index
    ? Uint32Array.from(from.index.array)
    : Uint32Array.from({ length: count }, (_, i) => i);
  to.setIndex(new THREE.BufferAttribute(index, 1));
  mesh.updateWorldMatrix(true, false);
  to.applyMatrix4(mesh.matrixWorld);
  return to;
}

export class Assets {
  private ktx: KTX2Loader;
  private gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private models = new Map<string, Promise<Map<string, THREE.BufferGeometry>>>();
  private textures = new Map<string, Promise<THREE.Texture>>();
  private gone = false;
  /** Bytes of texture on the graphics card. */
  bytes = 0;

  constructor(renderer: THREE.WebGLRenderer) {
    this.ktx = new KTX2Loader()
      .setTranscoderPath("/basis/")
      .detectSupport(renderer)
      .setWorkerLimit(2);
  }

  /** Every model in a file, by name. */
  model(file: string): Promise<Map<string, THREE.BufferGeometry>> {
    let m = this.models.get(file);
    if (!m) {
      m = this.gltf.loadAsync(`${MODEL}${file}.glb`).then(({ scene }) => {
        const out = new Map<string, THREE.BufferGeometry>();
        scene.updateMatrixWorld(true);
        scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          // The packer puts each piece's name on the node above; the loader calls the mesh itself "mesh_3".
          let n: THREE.Object3D | null = mesh.parent;
          while (n && !n.name) n = n.parent;
          out.set(n?.name ?? "", unpack(mesh));
          mesh.geometry.dispose();
        });
        return out;
      });
      m.catch(() => this.models.delete(file));
      this.models.set(file, m);
    }
    return m;
  }

  texture(name: string, repeat = false): Promise<THREE.Texture> {
    let t = this.textures.get(name);
    if (!t) {
      t = this.ktx.loadAsync(`${TEXTURE}${name}.ktx2`).then((x) => {
        if (repeat) x.wrapS = x.wrapT = THREE.RepeatWrapping;
        x.anisotropy = 4;
        this.bytes += weigh(x);
        if (this.gone) x.dispose();
        return x;
      });
      // A failed download can be tried again.
      t.catch(() => this.textures.delete(name));
      this.textures.set(name, t);
    }
    return t;
  }

  /** Colour, relief and surface of one atlas, small or full size. */
  async maps(atlas: Atlas, fine: boolean): Promise<Record<MapKind, THREE.Texture>> {
    const end = fine && atlas !== "heaps" ? "" : "-s";
    const [colour, normal, orm] = await Promise.all(
      (["colour", "normal", "orm"] as const).map((k) =>
        this.texture(`${atlas}-${k}${atlas === "heaps" ? "" : end}`),
      ),
    );
    return { colour, normal, orm };
  }

  drop(name: string) {
    const t = this.textures.get(name);
    this.textures.delete(name);
    void t?.then((x) => {
      this.bytes -= weigh(x);
      x.dispose();
    });
  }

  async sky(name: string): Promise<{ light: THREE.DataTexture; dome: THREE.Texture }> {
    const [light, dome] = await Promise.all([
      new HDRLoader().loadAsync(`${TEXTURE}light-${name}.hdr`),
      new THREE.TextureLoader().loadAsync(`${TEXTURE}sky-${name}.webp`),
    ]);
    light.mapping = THREE.EquirectangularReflectionMapping;
    dome.colorSpace = THREE.SRGBColorSpace;
    return { light, dome };
  }

  dispose() {
    this.gone = true;
    for (const t of this.textures.values()) void t.then((x) => x.dispose()).catch(() => {});
    for (const m of this.models.values()) {
      void m
        .then((x) => {
          for (const g of x.values()) g.dispose();
        })
        .catch(() => {});
    }
    this.ktx.dispose();
  }
}

export function weigh(t: THREE.Texture): number {
  let n = 0;
  for (const m of (t as THREE.CompressedTexture).mipmaps ?? [])
    n += (m as { data?: ArrayBufferView }).data?.byteLength ?? 0;
  return n;
}
