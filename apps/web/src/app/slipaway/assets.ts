/**
 * Models and textures. Your own tank and the hall come first; the rest of the
 * building follows while you play.
 */
import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import type { Maps } from "./surface";

const MODEL = "/models/slipaway/";
const TEXTURE = "/textures/slipaway/";

export class Assets {
  private ktx: KTX2Loader;
  private gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private files = new Map<string, Promise<GLTF>>();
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

  model(name: string): Promise<GLTF> {
    let f = this.files.get(name);
    if (!f) {
      f = this.gltf.loadAsync(`${MODEL}${name}.glb`).then((g) => {
        g.scene.traverse((o) => {
          const geo = (o as THREE.Mesh).geometry;
          if (!geo) return;
          // Our own names for our own numbers.
          for (const [from, to] of [
            ["color", "tint"],
            ["color_1", "lit"],
          ]) {
            if (!geo.attributes[from]) continue;
            geo.setAttribute(to, geo.attributes[from]);
            geo.deleteAttribute(from);
          }
        });
        return g;
      });
      f.catch(() => this.files.delete(name));
      this.files.set(name, f);
    }
    return f;
  }

  /** The first mesh of each material in a model, by the material's name. */
  async parts(name: string): Promise<Map<string, THREE.Mesh>> {
    const { scene } = await this.model(name);
    const out = new Map<string, THREE.Mesh>();
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) out.set((m.material as THREE.Material).name, m);
    });
    return out;
  }

  texture(name: string): Promise<THREE.Texture> {
    let t = this.textures.get(name);
    if (!t) {
      t = this.ktx.loadAsync(`${TEXTURE}${name}.ktx2`).then((x) => {
        x.wrapS = x.wrapT = THREE.RepeatWrapping;
        x.anisotropy = name.startsWith("surfaces") ? 4 : 1;
        this.keep(x);
        return x;
      });
      t.catch(() => this.textures.delete(name));
      this.textures.set(name, t);
    }
    return t;
  }

  picture(name: string, colour: boolean): Promise<THREE.Texture> {
    let t = this.textures.get(name);
    if (!t) {
      t = new THREE.TextureLoader().loadAsync(`${TEXTURE}${name}.webp`).then((x) => {
        x.flipY = false;
        x.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        this.keep(x);
        return x;
      });
      t.catch(() => this.textures.delete(name));
      this.textures.set(name, t);
    }
    return t;
  }

  async skin(name: string): Promise<Maps> {
    const [colour, relief] = await Promise.all([
      this.texture(`${name}-colour`),
      this.texture(`${name}-relief`),
    ]);
    return { colour, relief };
  }

  private keep(t: THREE.Texture) {
    if (this.gone) t.dispose();
    else this.bytes += weigh(t);
  }

  drop(name: string) {
    void this.textures.get(name)?.then((t) => {
      this.bytes -= weigh(t);
      t.dispose();
    });
    this.textures.delete(name);
  }

  dispose() {
    this.gone = true;
    const quiet = () => {};
    for (const t of this.textures.values()) void t.then((x) => x.dispose(), quiet);
    for (const f of this.files.values())
      void f.then(
        (x) =>
          x.scene.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            m.geometry.dispose();
            for (const q of [m.material].flat()) q.dispose();
          }),
        quiet,
      );
    this.ktx.dispose();
  }
}

function weigh(t: THREE.Texture): number {
  const maps = (t as THREE.CompressedTexture).mipmaps ?? [];
  if (maps.length > 1)
    return maps.reduce((n, m) => n + ((m as { data?: ArrayBufferView }).data?.byteLength ?? 0), 0);
  const i = t.image as { width?: number; height?: number } | null;
  return Math.round((i?.width ?? 0) * (i?.height ?? 0) * 4 * 1.33);
}
