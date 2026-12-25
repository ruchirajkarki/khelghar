/** Models and textures: a plain set first, so play starts soon, then the big ground textures. */
import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";

const MODEL = "/models/burrowbound/";
const TEXTURE = "/textures/burrowbound/";
export type Sheet = "machine" | "crew" | "beasts" | "works";

export class Assets {
  private readonly ktx: KTX2Loader;
  private readonly gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private readonly files = new Map<string, Promise<GLTF>>();
  private readonly maps = new Map<string, Promise<THREE.Texture>>();
  private readonly sheets = new Map<string, Promise<THREE.MeshStandardMaterial>>();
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
      f = this.gltf.loadAsync(`${MODEL}${name}.glb`);
      f.catch(() => this.files.delete(name));
      this.files.set(name, f);
    }
    return f;
  }

  texture(name: string): Promise<THREE.Texture> {
    let t = this.maps.get(name);
    if (!t) {
      t = this.ktx.loadAsync(`${TEXTURE}${name}.ktx2`).then((x) => {
        if (name.startsWith("ground")) {
          x.wrapS = THREE.RepeatWrapping;
          x.wrapT = THREE.RepeatWrapping;
          x.anisotropy = 4;
        }
        this.bytes += weigh(x);
        if (this.gone) x.dispose();
        return x;
      });
      t.catch(() => this.maps.delete(name));
      this.maps.set(name, t);
    }
    return t;
  }
  /** Let go of a texture that something better has replaced. */
  drop(name: string) {
    void this.maps.get(name)?.then((t) => {
      this.bytes -= weigh(t);
      t.dispose();
    });
    this.maps.delete(name);
  }

  /** The worn-metal sheet a model was baked with. */
  sheet(name: Sheet, fine = false): Promise<THREE.MeshStandardMaterial> {
    const file = fine ? `${name}-fine` : name;
    let s = this.sheets.get(name);
    if (!s) {
      s = Promise.all([
        this.texture(`${file}-colour`),
        this.texture(`${file}-normal`),
        this.texture(`${file}-orm`),
      ]).then(([map, normalMap, orm]) => {
        const m = new THREE.MeshStandardMaterial({
          map,
          normalMap,
          aoMap: orm,
          roughnessMap: orm,
          metalnessMap: orm,
          roughness: 1,
          metalness: 1,
          aoMapIntensity: 1,
        });
        m.name = name;
        // Slope is kept as (x, x, x, y) so the two don't smudge each other when packed.
        m.onBeforeCompile = (sh) => {
          sh.fragmentShader = sh.fragmentShader.replace(
            "#include <normal_fragment_maps>",
            `vec4 slope = texture2D( normalMap, vNormalMapUv );
vec3 mapN = vec3( slope.g * 2.0 - 1.0, slope.a * 2.0 - 1.0, 0.0 );
mapN.z = sqrt( max( 0.05, 1.0 - dot( mapN.xy, mapN.xy ) ) );
normal = normalize( tbn * mapN );`,
          );
        };
        m.customProgramCacheKey = () => "burrow-sheet";
        return m;
      });
      s.catch(() => this.sheets.delete(name));
      this.sheets.set(name, s);
    }
    return s;
  }

  dispose() {
    this.gone = true;
    const quiet = () => {};
    for (const t of this.maps.values()) void t.then((x) => x.dispose(), quiet);
    for (const s of this.sheets.values()) void s.then((x) => x.dispose(), quiet);
    for (const f of this.files.values())
      void f.then((g) => {
        g.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.geometry.dispose();
          for (const q of [m.material].flat()) q.dispose();
        });
      }, quiet);
    this.ktx.dispose();
  }
}

function weigh(t: THREE.Texture): number {
  let n = 0;
  for (const m of (t as THREE.CompressedTexture).mipmaps ?? [])
    n += (m as { data?: ArrayBufferView }).data?.byteLength ?? 0;
  return n;
}

/** Colours for the lit parts of baked models, by the name Blender gave them. */
const GLOW: Record<string, [number, number]> = {
  lamp: [0xffdca0, 5],
  tail: [0xff2a08, 3],
  amber: [0xff8a1a, 3],
  visor: [0xffb060, 0.9],
  warm: [0xffa95a, 2.2],
  hot: [0xff5a14, 3.2],
  soul: [0xffb45e, 2.6],
  clear: [0xdff4ff, 0.7],
  lantern: [0xa8ff60, 2.4],
  glass: [0x9fb4b4, 0],
};
const glows = new Map<string, THREE.MeshStandardMaterial>();
export function glow(name: string): THREE.MeshStandardMaterial {
  const key = name.replace(/^glow_/, "").replace(/\.\d+$/, "");
  let m = glows.get(key);
  if (!m) {
    const [c, k] = GLOW[key] ?? [0xffffff, 1];
    m = new THREE.MeshStandardMaterial({
      color: key === "clear" ? 0xffffff : 0x201408,
      emissive: c,
      emissiveIntensity: k,
      roughness: 0.25,
    });
    m.name = key;
    if (key === "glass") {
      m.color.set(0x8fa3a0);
      m.transparent = true;
      m.opacity = 0.2;
      m.roughness = 0.05;
      m.emissiveIntensity = 0;
      m.depthWrite = false;
    }
    glows.set(key, m);
  }
  return m;
}

/** Put the game's materials on a loaded model. */
export function dress(root: THREE.Object3D, sheet: THREE.Material): THREE.Object3D {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const old = m.material as THREE.Material;
    m.material = old.name.startsWith("glow_") ? glow(old.name) : sheet;
    m.castShadow = m.material === sheet;
    m.receiveShadow = false;
  });
  return root;
}
