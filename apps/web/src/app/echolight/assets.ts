/**
 * Echolight's models and textures. What the first cave needs comes first; the
 * bigger rock textures and the deeper caves' creatures follow while you play.
 */
import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";

export type Models = (name: string) => THREE.BufferGeometry;
export type Creature = "bat" | "bat-far" | "pup" | "moth" | "snag" | "eel" | "stalker";

export interface Maps {
  colour: THREE.Texture;
  relief: THREE.Texture;
  wet: THREE.Texture;
}

const MODEL = "/models/echolight/";
const TEXTURE = "/textures/echolight/";
const FILE: Record<Creature, string> = {
  bat: "bat",
  "bat-far": "bat-far",
  pup: "bat",
  moth: "moth",
  snag: "serpents",
  eel: "serpents",
  stalker: "stalker",
};

/** Plain floats in the model's own space, so parts can be merged into the cave. */
function unpack(node: THREE.Object3D): THREE.BufferGeometry {
  let mesh: THREE.Mesh | undefined;
  node.traverse((o) => {
    if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
  });
  if (!mesh) throw new Error(`${node.name} has no mesh`);
  const from = mesh.geometry;
  const to = new THREE.BufferGeometry();
  const { count } = from.attributes.position;
  const read = (name: string, size: number, pick = (i: number) => i) => {
    const a = from.attributes[name];
    const out = new Float32Array(count * size);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < size; k++) out[i * size + k] = a ? a.getComponent(i, pick(k)) : 0;
    }
    return new THREE.BufferAttribute(out, size);
  };
  to.setAttribute("position", read("position", 3));
  to.setAttribute("normal", read("normal", 3));
  if (from.attributes.uv) to.setAttribute("uv", read("uv", 2));
  // Baked shade, then how thin it is.
  to.setAttribute(
    "aShade",
    read("color", 2, (k) => k * 3),
  );
  if (from.index) to.setIndex(new THREE.BufferAttribute(Uint32Array.from(from.index.array), 1));
  node.updateWorldMatrix(true, true);
  // Undo the compressor's scaling, but keep the model's own origin.
  to.applyMatrix4(node.matrixWorld.clone().invert().multiply(mesh.matrixWorld));
  return to;
}

export class Assets {
  private ktx: KTX2Loader;
  private gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private files = new Map<string, Promise<GLTF>>();
  private maps = new Map<string, Promise<THREE.Texture>>();
  private parts = new Map<string, THREE.BufferGeometry>();
  private props: GLTF | null = null;
  private gone = false;

  constructor(renderer: THREE.WebGLRenderer) {
    this.ktx = new KTX2Loader()
      .setTranscoderPath("/basis/")
      .detectSupport(renderer)
      .setWorkerLimit(2);
  }

  private file(name: string): Promise<GLTF> {
    let f = this.files.get(name);
    if (!f) {
      f = this.gltf.loadAsync(`${MODEL}${name}.glb`);
      this.files.set(name, f);
    }
    return f;
  }

  texture(name: string): Promise<THREE.Texture> {
    let t = this.maps.get(name);
    if (!t) {
      t = this.ktx.loadAsync(`${TEXTURE}${name}.ktx2`).then((x) => {
        x.wrapS = x.wrapT = THREE.RepeatWrapping;
        x.anisotropy = name.startsWith("rock") ? 4 : 1;
        this.bytes += this.weigh(x);
        if (this.gone) x.dispose();
        return x;
      });
      // A failed download can be tried again.
      t.catch(() => this.maps.delete(name));
      this.maps.set(name, t);
    }
    return t;
  }

  async skin(name: string): Promise<Maps> {
    const of = name === "bat-far" ? "bat" : name;
    const [colour, relief, wet] = await Promise.all([
      this.texture(`${of}-colour`),
      this.texture(`${of}-relief`),
      this.texture(`${of}-wet`),
    ]);
    return { colour, relief, wet };
  }

  /** Everything that stands still. Load once before asking for parts. */
  async loadProps(plain: boolean) {
    this.props = await this.file(plain ? "props-low" : "props");
  }

  readonly part: Models = (name) => {
    let g = this.parts.get(name);
    if (!g) {
      const node = this.props?.scene.getObjectByName(name);
      if (!node) throw new Error(`No model called ${name}`);
      g = unpack(node);
      this.parts.set(name, g);
    }
    return g;
  };

  /** The skinned mesh of a creature, to be cloned for each one alive. */
  async creature(name: Creature): Promise<THREE.SkinnedMesh> {
    const { scene } = await this.file(FILE[name]);
    const want = name === "bat-far" ? "bat" : name;
    let found: THREE.SkinnedMesh | undefined;
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      // The loader drops the colon in "bat:arm.r", so bones start with their owner's name.
      if (m.isSkinnedMesh && m.skeleton.bones[0].name.startsWith(want)) found = m;
    });
    if (!found) throw new Error(`No creature called ${name}`);
    return found;
  }

  /** Bytes of texture on the graphics card. */
  bytes = 0;

  private weigh(t: THREE.Texture): number {
    let n = 0;
    for (const m of (t as THREE.CompressedTexture).mipmaps ?? [])
      n += (m as { data?: ArrayBufferView }).data?.byteLength ?? 0;
    return n;
  }

  /** Swap out a texture that won't be needed again. */
  drop(name: string) {
    void this.maps.get(name)?.then((t) => {
      this.bytes -= this.weigh(t);
      t.dispose();
    });
    this.maps.delete(name);
  }

  dispose() {
    this.gone = true;
    for (const t of this.maps.values())
      void t.then(
        (x) => x.dispose(),
        () => {},
      );
    for (const f of this.files.values()) {
      void f.then(
        (x) =>
          x.scene.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            m.geometry.dispose();
            for (const q of [m.material].flat()) q.dispose();
          }),
        () => {},
      );
    }
    for (const g of this.parts.values()) g.dispose();
    this.ktx.dispose();
  }
}
