/** Loads Swingback's models, surfaces and skies, and frees them again. */
import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";

const MODEL = "/models/swingback/";
const TEXTURE = "/textures/swingback/";

/** One material's worth of a prop: which surface it is made of, and its shape. */
export interface Part {
  surface: string;
  geometry: THREE.BufferGeometry;
}

/** Plain attributes in the model's own space. */
function unpack(mesh: THREE.Mesh, root: THREE.Object3D): THREE.BufferGeometry {
  const from = mesh.geometry;
  const to = new THREE.BufferGeometry();
  const n = from.attributes.position.count;
  const read = (name: string, size: number) => {
    const a = from.attributes[name];
    const out = new Float32Array(n * size);
    if (a)
      for (let i = 0; i < n; i++)
        for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(i, k);
    return new THREE.BufferAttribute(out, size);
  };
  to.setAttribute("position", read("position", 3));
  to.setAttribute("normal", read("normal", 3));
  to.setAttribute("uv", read("uv", 2));
  // Baked shade, how much of the second surface, how far the wind moves it.
  to.setAttribute("aLook", read("color", 3));
  if (from.index) to.setIndex(new THREE.BufferAttribute(Uint16Array.from(from.index.array), 1));
  root.updateWorldMatrix(true, true);
  to.applyMatrix4(root.matrixWorld.clone().invert().multiply(mesh.matrixWorld));
  to.computeBoundingSphere();
  return to;
}

export interface Skin {
  colour: THREE.Texture;
  relief: THREE.Texture;
  wet: THREE.Texture;
}

export class Assets {
  private ktx: KTX2Loader;
  private gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private files = new Map<string, Promise<GLTF>>();
  private maps = new Map<string, Promise<THREE.Texture>>();
  private parts = new Map<string, Part[]>();
  private props: GLTF | null = null;
  private gone = false;
  /** Bytes of texture handed to the graphics card. */
  bytes = 0;

  constructor(renderer: THREE.WebGLRenderer) {
    this.ktx = new KTX2Loader()
      .setTranscoderPath("/basis/")
      .detectSupport(renderer)
      .setWorkerLimit(2);
  }

  file(name: string): Promise<GLTF> {
    let f = this.files.get(name);
    if (!f) {
      f = this.gltf.loadAsync(`${MODEL}${name}.glb`);
      f.catch(() => this.files.delete(name));
      this.files.set(name, f);
    }
    return f;
  }

  private keep(name: string, load: () => Promise<THREE.Texture>): Promise<THREE.Texture> {
    let t = this.maps.get(name);
    if (!t) {
      t = load().then((x) => {
        this.bytes += weigh(x);
        if (this.gone) x.dispose();
        return x;
      });
      t.catch(() => this.maps.delete(name));
      this.maps.set(name, t);
    }
    return t;
  }

  texture(name: string): Promise<THREE.Texture> {
    return this.keep(name, async () => {
      const x = await this.ktx.loadAsync(`${TEXTURE}${name}.ktx2`);
      x.wrapS = x.wrapT = name.startsWith("surfaces")
        ? THREE.RepeatWrapping
        : THREE.ClampToEdgeWrapping;
      x.anisotropy = name.startsWith("surfaces") ? 4 : 2;
      return x;
    });
  }

  sky(name: string): Promise<THREE.Texture> {
    return this.keep(`sky_${name}`, async () => {
      const x = await new THREE.TextureLoader().loadAsync(`${TEXTURE}sky_${name}.webp`);
      x.colorSpace = THREE.SRGBColorSpace;
      x.wrapS = THREE.RepeatWrapping;
      x.generateMipmaps = false;
      x.minFilter = THREE.LinearFilter;
      return x;
    });
  }

  light(name: string): Promise<THREE.Texture> {
    return this.keep(`env_${name}`, async () => {
      const x = await new HDRLoader().loadAsync(`${TEXTURE}env_${name}.hdr`);
      x.mapping = THREE.EquirectangularReflectionMapping;
      return x;
    });
  }

  async skin(name: string): Promise<Skin> {
    const [colour, relief, wet] = await Promise.all([
      this.texture(`${name}-colour`),
      this.texture(`${name}-relief`),
      this.texture(`${name}-wet`),
    ]);
    return { colour, relief, wet };
  }

  async loadProps() {
    this.props = await this.file("props");
  }

  part(name: string): Part[] {
    let list = this.parts.get(name);
    if (!list) {
      const node = this.props?.scene.getObjectByName(name);
      if (!node) throw new Error(`No model called ${name}`);
      list = [];
      node.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh)
          list!.push({
            surface: (m.material as THREE.Material).name,
            geometry: unpack(m, node),
          });
      });
      this.parts.set(name, list);
    }
    return list;
  }

  drop(name: string) {
    void this.maps.get(name)?.then((t) => {
      this.bytes -= weigh(t);
      t.dispose();
    });
    this.maps.delete(name);
  }

  dispose() {
    this.gone = true;
    const quiet = () => {};
    for (const t of this.maps.values()) void t.then((x) => x.dispose(), quiet);
    for (const f of this.files.values())
      void f.then((x) => {
        x.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.geometry.dispose();
          for (const q of [m.material].flat()) q.dispose();
        });
      }, quiet);
    for (const l of this.parts.values()) for (const p of l) p.geometry.dispose();
    this.ktx.dispose();
  }
}

function weigh(t: THREE.Texture): number {
  let n = 0;
  for (const m of (t as THREE.CompressedTexture).mipmaps ?? [])
    n += (m as { data?: ArrayBufferView }).data?.byteLength ?? 0;
  if (!n) {
    const i = t.image as { width?: number; height?: number } | undefined;
    n = (i?.width ?? 0) * (i?.height ?? 0) * 4;
  }
  return n;
}
