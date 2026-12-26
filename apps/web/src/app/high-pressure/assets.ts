/** Models, surfaces, skies and flipbooks for High Pressure, loaded once a visit. */
import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import type { Part } from "./bag";
import { LAYERS } from "./surfaces";

const MODEL = "/models/high-pressure/";
const TEXTURE = "/textures/high-pressure/";

export interface Being {
  part: Part;
  bones: { name: string; parent: number; at: THREE.Vector3 }[];
}

const read = (g: THREE.BufferGeometry, name: string, size: number): Float32Array => {
  const a = g.attributes[name];
  const n = g.attributes.position.count;
  const out = new Float32Array(n * size);
  if (!a) return out;
  for (let i = 0; i < n; i++)
    for (let k = 0; k < size; k++) out[i * size + k] = k < a.itemSize ? a.getComponent(i, k) : 0;
  return out;
};

function unpack(mesh: THREE.Mesh, still: boolean): Part {
  const g = mesh.geometry;
  const position = read(g, "position", 3);
  const normal = read(g, "normal", 3);
  if (still) {
    // Undo the compressor's scaling.
    mesh.updateWorldMatrix(true, false);
    const v = new THREE.Vector3();
    const nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    for (let i = 0; i < position.length; i += 3) {
      v.fromArray(position, i).applyMatrix4(mesh.matrixWorld).toArray(position, i);
      v.fromArray(normal, i).applyMatrix3(nm).normalize().toArray(normal, i);
    }
  }
  const surf = read(g, "uv1", 2);
  for (let i = 0; i < surf.length; i++) surf[i] = Math.round(surf[i]);
  const col = read(g, "color", 4);
  return {
    position,
    normal,
    uv: read(g, "uv", 2),
    col,
    surf,
    index: Uint32Array.from(g.index!.array),
  };
}

/** The compressor hangs each mesh, nameless, under the node that has its name. */
const named = (o: THREE.Object3D) => o.parent?.name || o.name;

export class Assets {
  private ktx: KTX2Loader;
  private gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private flat = new THREE.TextureLoader();
  private kit = new Map<string, Part>();
  private people = new Map<string, Being>();
  private textures = new Map<string, Promise<THREE.Texture>>();
  private gone = false;
  /** Bytes of texture on the graphics card. */
  bytes = 0;
  /** Stands in for the relief of every surface until it arrives. */
  readonly plain: THREE.DataArrayTexture;

  constructor(private renderer: THREE.WebGLRenderer) {
    const d = new Uint8Array(LAYERS.length * 4);
    for (let i = 0; i < d.length; i += 4) d.set([128, 128, 185, 255], i);
    this.plain = new THREE.DataArrayTexture(d, 1, 1, LAYERS.length);
    this.plain.needsUpdate = true;
    this.ktx = new KTX2Loader()
      .setTranscoderPath("/basis/")
      .detectSupport(renderer)
      .setWorkerLimit(2);
  }

  private keep(name: string, make: () => Promise<THREE.Texture>) {
    let t = this.textures.get(name);
    if (!t) {
      t = make().then((x) => {
        if (this.gone) x.dispose();
        return x;
      });
      t.catch(() => this.textures.delete(name));
      this.textures.set(name, t);
    }
    return t;
  }

  /** One of the two arrays of surfaces: "colour" or "relief", at a size. */
  surfaces(kind: "colour" | "relief", size: 256 | 512): Promise<THREE.Texture> {
    return this.keep(`${kind}-${size}`, async () => {
      const t = await this.ktx.loadAsync(`${TEXTURE}${kind}-${size}.ktx2`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
      // The shader does its own colour sums on linear light.
      t.colorSpace = kind === "colour" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      for (const m of (t as THREE.CompressedTexture).mipmaps ?? [])
        this.bytes += (m as { data?: ArrayBufferView }).data?.byteLength ?? 0;
      return t;
    });
  }

  picture(name: string, o: { srgb?: boolean; wrap?: boolean; mips?: boolean } = {}) {
    return this.keep(name, async () => {
      const t = await this.flat.loadAsync(`${TEXTURE}${name}.webp`);
      t.colorSpace = o.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      if (o.wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.generateMipmaps = o.mips !== false;
      t.minFilter = o.mips !== false ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      const i = t.image as { width: number; height: number };
      this.bytes += i.width * i.height * 4 * (o.mips !== false ? 1.33 : 1);
      return t;
    });
  }

  /** Let go of every sky but this one: they are the biggest pictures there are. */
  onlySky(keep: string) {
    for (const [name, t] of this.textures) {
      if (!name.startsWith("sky-") || name === keep) continue;
      this.textures.delete(name);
      void t.then((x) => {
        const i = x.image as { width: number; height: number };
        this.bytes -= i.width * i.height * 4 * 1.33;
        x.dispose();
      });
    }
  }

  private async file(name: string): Promise<GLTF> {
    return this.gltf.loadAsync(`${MODEL}${name}.glb`);
  }

  async loadKit(low: boolean) {
    if (this.kit.size > 0) return;
    const g = await this.file(low ? "kit-low" : "kit");
    g.scene.updateMatrixWorld(true);
    const nodes = [...g.scene.children];
    for (const node of nodes) {
      node.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        // The loader tidies names: "front:door" comes back as "frontdoor".
        this.kit.set(node.name, unpack(m, true));
        m.geometry.dispose();
      });
    }
  }

  part(name: string): Part {
    const p = this.kit.get(name) ?? this.kit.get(name.replace(/[:.]/g, ""));
    if (!p) throw new Error(`No model called ${name}`);
    return p;
  }

  has(name: string) {
    return this.kit.has(name) || this.kit.has(name.replace(/[:.]/g, ""));
  }

  async loadPeople(low: boolean) {
    if (this.people.size > 0) return;
    const g = await this.file(low ? "people-low" : "people");
    g.scene.updateMatrixWorld(true);
    g.scene.traverse((o) => {
      const s = o as THREE.SkinnedMesh;
      if (s.isSkinnedMesh) {
        const bones = s.skeleton.bones;
        const at = bones.map((b) => b.getWorldPosition(new THREE.Vector3()));
        const part = unpack(s, false);
        // The compressor hides its scaling in the skeleton; at rest every bone undoes it alike.
        const m = bones[0].matrixWorld.clone().multiply(s.skeleton.boneInverses[0]);
        const nm = new THREE.Matrix3().getNormalMatrix(m);
        const v = new THREE.Vector3();
        for (let i = 0; i < part.position.length; i += 3) {
          v.fromArray(part.position, i).applyMatrix4(m).toArray(part.position, i);
          v.fromArray(part.normal, i).applyMatrix3(nm).normalize().toArray(part.normal, i);
        }
        const si = s.geometry.attributes.skinIndex;
        const sw = read(s.geometry, "skinWeight", 4);
        const index = new Uint8Array(si.count * 4);
        for (let i = 0; i < si.count; i++) {
          for (let k = 0; k < 4; k++) index[i * 4 + k] = si.getComponent(i, k);
          const t = sw[i * 4] + sw[i * 4 + 1] + sw[i * 4 + 2] + sw[i * 4 + 3] || 1;
          for (let k = 0; k < 4; k++) sw[i * 4 + k] /= t;
        }
        part.skin = { index, weight: sw };
        this.people.set(named(s), {
          part,
          bones: bones.map((b, i) => ({
            name: b.name,
            parent: bones.indexOf(b.parent as THREE.Bone),
            at: at[i],
          })),
        });
      } else if ((o as THREE.Mesh).isMesh) this.kit.set(named(o), unpack(o as THREE.Mesh, true));
    });
  }

  being(name: string): Being {
    const b = this.people.get(name);
    if (!b) throw new Error(`Nobody called ${name}`);
    return b;
  }

  dispose() {
    this.gone = true;
    this.plain.dispose();
    for (const t of this.textures.values())
      void t.then(
        (x) => x.dispose(),
        () => {},
      );
    this.ktx.dispose();
  }
}
