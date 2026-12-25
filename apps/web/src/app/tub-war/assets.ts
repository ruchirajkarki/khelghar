/**
 * Tin Tide's models and textures. The bath and the first ships come first;
 * each other place loads when it's about to be played, and is let go after.
 */
import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";

const MODEL = "/models/tub-war/";
const TEXTURE = "/textures/tub-war/";

export class Assets {
  private readonly ktx: KTX2Loader;
  private readonly gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private readonly models = new Map<string, Promise<THREE.Group>>();
  private readonly textures = new Map<string, Promise<THREE.Texture>>();
  private readonly weights = new Map<string, number>();
  private gone = false;
  /** Called with every texture's name as it arrives. */
  loaded = 0;
  wanted = 0;

  constructor(renderer: THREE.WebGLRenderer) {
    this.ktx = new KTX2Loader()
      .setTranscoderPath("/basis/")
      .detectSupport(renderer)
      .setWorkerLimit(2);
  }

  private keep<T>(map: Map<string, Promise<T>>, name: string, load: () => Promise<T>): Promise<T> {
    let p = map.get(name);
    if (!p) {
      this.wanted++;
      p = load().then((x) => {
        this.loaded++;
        return x;
      });
      // A failed download can be tried again.
      p.catch(() => {
        this.wanted--;
        map.delete(name);
      });
      map.set(name, p);
    }
    return p;
  }

  model(name: string): Promise<THREE.Group> {
    return this.keep(this.models, name, async () => {
      const { scene } = await this.gltf.loadAsync(`${MODEL}${name}.glb`);
      return scene;
    });
  }

  texture(name: string, colour = false): Promise<THREE.Texture> {
    return this.keep(this.textures, name, async () => {
      const t = await this.ktx.loadAsync(`${TEXTURE}${name}.ktx2`);
      t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      this.weigh(name, t);
      return t;
    });
  }

  picture(file: string, colour = true): Promise<THREE.Texture> {
    return this.keep(this.textures, file, async () => {
      const t = await new THREE.TextureLoader().loadAsync(`${TEXTURE}${file}`);
      t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      const { width, height } = t.image as HTMLImageElement;
      this.weights.set(file, width * height * 4 * 1.33);
      if (this.gone) t.dispose();
      return t;
    });
  }

  /** The light of a place, as a small bright picture all round. */
  light(name: string): Promise<THREE.Texture> {
    return this.keep(this.textures, `${name}.hdr`, async () => {
      const t = await new HDRLoader().loadAsync(`${TEXTURE}${name}.hdr`);
      t.mapping = THREE.EquirectangularReflectionMapping;
      return t;
    });
  }

  private weigh(name: string, t: THREE.Texture) {
    let n = 0;
    for (const m of (t as THREE.CompressedTexture).mipmaps ?? [])
      n += (m as { data?: ArrayBufferView }).data?.byteLength ?? 0;
    this.weights.set(name, n);
    if (this.gone) t.dispose();
  }

  /** Bytes of texture held for the graphics card. */
  get bytes() {
    let n = 0;
    for (const w of this.weights.values()) n += w;
    return n;
  }

  /** Let go of what won't be needed soon. */
  drop(names: string[]) {
    for (const n of names)
      for (const [key, p] of this.textures) {
        if (key !== n && !key.startsWith(`${n}_`) && !key.startsWith(`${n}.`)) continue;
        void p.then(
          (t) => t.dispose(),
          () => {},
        );
        this.textures.delete(key);
        this.weights.delete(key);
      }
  }

  dispose() {
    this.gone = true;
    for (const p of this.textures.values())
      void p.then(
        (t) => t.dispose(),
        () => {},
      );
    for (const p of this.models.values())
      void p.then(
        (g) =>
          g.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) m.geometry.dispose();
          }),
        () => {},
      );
    this.ktx.dispose();
  }
}
