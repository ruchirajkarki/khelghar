/**
 * Models and pictures (built by scripts/art/loopwright). A place's own things
 * load as it is opened; the train, its riders and the surfaces stay.
 */
import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";

const MODEL = "/models/loopwright/";
const PICTURE = "/textures/loopwright/";
export type Weight = "" | "-mid" | "-far";
export type ModelSet = Map<string, THREE.BufferGeometry>;

export interface Rider3D {
  mesh: THREE.SkinnedMesh;
  root: THREE.Object3D;
  colour: THREE.Texture;
  relief: THREE.Texture;
}

/** Give a model the attributes the shared surface shader reads. */
function dress(mesh: THREE.Mesh): THREE.BufferGeometry {
  const from = mesh.geometry;
  const g = new THREE.BufferGeometry();
  g.setIndex(from.index);
  const p = from.attributes.position;
  g.setAttribute("position", p);
  g.setAttribute("normal", from.attributes.normal);
  g.setAttribute("uv", from.attributes.uv);
  g.setAttribute("aTint", from.attributes.color);
  const two = from.attributes.uv1;
  const mat = new Uint8Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    // Which surface plus half of how metal it is, then how bright it glows; see kit.py.
    const x = two.getX(i);
    const layer = Math.floor(x + 0.001);
    mat[i * 4] = layer;
    mat[i * 4 + 1] = Math.round(Math.min(1, (x - layer) * 2) * 255);
    mat[i * 4 + 2] = Math.round(Math.min(5, two.getY(i)) * 50);
  }
  g.setAttribute("aMat", new THREE.BufferAttribute(mat, 4));
  mesh.updateWorldMatrix(true, false);
  g.applyMatrix4(mesh.matrixWorld);
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

export class Assets {
  private ktx: KTX2Loader;
  private gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private sets = new Map<string, Promise<ModelSet>>();
  private pictures = new Map<string, Promise<THREE.Texture>>();
  private riders = new Map<string, Promise<Rider3D>>();
  private gone = false;

  constructor(renderer: THREE.WebGLRenderer) {
    this.ktx = new KTX2Loader()
      .setTranscoderPath("/basis/")
      .detectSupport(renderer)
      .setWorkerLimit(2);
  }

  private keep<T>(map: Map<string, Promise<T>>, key: string, make: () => Promise<T>): Promise<T> {
    let p = map.get(key);
    if (!p) {
      p = make();
      map.set(key, p);
      // A failed download can be tried again.
      p.catch(() => map.delete(key));
    }
    return p;
  }

  /** Every model in one file, by name. */
  models(name: string, weight: Weight = ""): Promise<ModelSet> {
    return this.keep(this.sets, name + weight, async () => {
      const { scene } = await this.gltf.loadAsync(`${MODEL}${name}${weight}.glb`);
      const out: ModelSet = new Map();
      for (const node of scene.children) {
        node.traverse((o) => {
          if ((o as THREE.Mesh).isMesh && !out.has(node.name)) {
            out.set(node.name, dress(o as THREE.Mesh));
          }
        });
      }
      return out;
    });
  }

  /** Forget a place's models. Anything still showing them must be gone first. */
  dropModels(keep: (key: string) => boolean) {
    for (const [key, p] of this.sets) {
      if (keep(key)) continue;
      this.sets.delete(key);
      void p.then((set) => {
        for (const g of set.values()) g.dispose();
      });
    }
  }

  private ktxFile(name: string, wrap: boolean): Promise<THREE.Texture> {
    return this.keep(this.pictures, name, async () => {
      const t = await this.ktx.loadAsync(`${PICTURE}${name}.ktx2`);
      if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = wrap ? 4 : 2;
      if (this.gone) t.dispose();
      return t;
    });
  }

  async surfaces(size: 256 | 512): Promise<{ colour: THREE.Texture; relief: THREE.Texture }> {
    const [colour, relief] = await Promise.all([
      this.ktxFile(`surfaces-${size}-colour`, true),
      this.ktxFile(`surfaces-${size}-relief`, true),
    ]);
    return { colour, relief };
  }

  image(name: string): Promise<THREE.Texture> {
    return this.keep(this.pictures, name, async () => {
      // Kept as data: the fourth channel of the clouds must not be multiplied in.
      const bitmap = await new THREE.ImageBitmapLoader()
        .setOptions({
          imageOrientation: "flipY",
          premultiplyAlpha: "none",
          colorSpaceConversion: "none",
        })
        .loadAsync(`${PICTURE}${name}.webp`);
      const t = new THREE.Texture(bitmap);
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.needsUpdate = true;
      if (this.gone) t.dispose();
      return t;
    });
  }

  dropPicture(name: string) {
    const p = this.pictures.get(name);
    if (!p) return;
    this.pictures.delete(name);
    void p.then((t) => t.dispose());
  }

  rider(name: string): Promise<Rider3D> {
    return this.keep(this.riders, name, async () => {
      const [gltf, colour, relief] = await Promise.all([
        this.gltf.loadAsync(`${MODEL}${name}.glb`) as Promise<GLTF>,
        this.ktxFile(`${name}-colour`, false),
        this.ktxFile(`${name}-relief`, false),
      ]);
      let mesh: THREE.SkinnedMesh | undefined;
      gltf.scene.traverse((o) => {
        if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh;
      });
      if (!mesh) throw new Error(`${name} has no body`);
      return { mesh, root: gltf.scene, colour, relief };
    });
  }

  dispose() {
    this.gone = true;
    this.dropModels(() => false);
    const drop = (p: Promise<{ dispose(): void }>) =>
      void p.then((x) => x.dispose()).catch(() => {});
    for (const p of this.pictures.values()) drop(p);
    for (const p of this.riders.values()) {
      void p
        .then((r) => {
          r.mesh.geometry.dispose();
          r.mesh.skeleton.dispose();
          for (const m of [r.mesh.material].flat()) m.dispose();
        })
        .catch(() => {});
    }
    this.ktx.dispose();
  }
}
