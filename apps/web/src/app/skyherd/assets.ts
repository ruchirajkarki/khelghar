/** Fetching what the game is made of, unpacking it, and letting it all go again. */
import { readHeights } from "@khelghar/skyherd";
import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const AT = "/models/skyherd/";

async function bytes(name: string): Promise<Uint8Array> {
  const r = await fetch(AT + name);
  if (!r.ok || !r.body) throw new Error(`${name}: ${r.status}`);
  const s = r.body.pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** A picture's bytes as they were saved. */
async function pixels(name: string, width?: number): Promise<Pixels> {
  const r = await fetch(AT + name);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  const bmp = await createImageBitmap(await r.blob(), {
    premultiplyAlpha: "none",
    colorSpaceConversion: "none",
  });
  const w = width ?? bmp.width;
  const h = Math.round((bmp.height * w) / bmp.width);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("no canvas");
  g.imageSmoothingQuality = "high";
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const d = g.getImageData(0, 0, w, h);
  c.width = c.height = 0;
  return { data: d.data, width: w, height: h };
}

/** Layers saved one under another, as a stack the shader can pick from. */
async function stack(name: string, size: number, colour: boolean): Promise<THREE.DataArrayTexture> {
  const p = await pixels(name, size);
  const t = new THREE.DataArrayTexture(new Uint8Array(p.data.buffer), size, size, p.height / size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

async function picture(name: string, colour: boolean): Promise<THREE.Texture> {
  const t = await new THREE.TextureLoader().loadAsync(AT + name);
  t.flipY = false;
  t.anisotropy = 4;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export type River = [x: number, z: number, y: number, half: number][];

export interface First {
  heights: Float32Array;
  river: River;
  /** wood, fields, open sky, river: 512 x 1024, four bytes each */
  land: Uint8Array<ArrayBuffer>;
  noise: THREE.Data3DTexture;
  tiles: THREE.DataArrayTexture;
  reliefs: THREE.DataArrayTexture;
  puffs: THREE.DataTexture;
  bird: THREE.SkinnedMesh;
  birdRoot: THREE.Object3D;
  birdColour: THREE.Texture;
  birdRelief: THREE.Texture;
  leaves: THREE.Texture;
  plants: Map<string, THREE.BufferGeometry>;
}

/**
 * The packer stretches each file's uv over the whole of 14 bits, and says how far only
 * on materials with a picture of their own, which these don't have. So: where uv 0 lies,
 * and how much 1 is, worked back from what bird.py and props.py lay out.
 */
const PACKED = 65535 / 16383;
const SPREAD = {
  bird: [0, 0, 0.9981, 0.9998],
  plants: [0.0025, 0.0025, 0.995, 0.495],
  props: [-8.996, -8.996, 19.443, 32.477],
} as const;

function spread(geo: THREE.BufferGeometry, file: keyof typeof SPREAD) {
  const a = geo.attributes.uv;
  const [x, y, w, h] = SPREAD[file];
  const f = new Float32Array(a.count * 2);
  for (let i = 0; i < a.count; i++) {
    f[i * 2] = x + a.getX(i) * PACKED * w;
    f[i * 2 + 1] = y + a.getY(i) * PACKED * h;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(f, 2));
}

function parts(g: GLTF, file?: keyof typeof SPREAD): Map<string, THREE.BufferGeometry> {
  const out = new Map<string, THREE.BufferGeometry>();
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    // The packer hangs its scaling on a child without a name, which the loader then
    // calls mesh_0, mesh_1...: the part's own name is on a node above it.
    let n: THREE.Object3D | null = m.parent;
    while (n && !n.name) n = n.parent;
    const geo = m.geometry;
    // Whole floats again, with the packer's scale undone.
    for (const k of ["position", "normal", "uv", "color"]) {
      const a = geo.attributes[k];
      if (!a) continue;
      const f = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++)
        for (let j = 0; j < a.itemSize; j++) f[i * a.itemSize + j] = a.getComponent(i, j);
      geo.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
    }
    geo.applyMatrix4(m.matrixWorld);
    if (file) spread(geo, file);
    out.set(n?.name ?? m.name, geo);
  });
  return out;
}

/** Everything the game loads. `first` is enough to fly; `rest` follows. */
export class Assets {
  private gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private held: { dispose(): void }[] = [];
  private gone = false;

  private keep<T extends { dispose(): void }>(x: T): T {
    if (this.gone) x.dispose();
    this.held.push(x);
    return x;
  }

  async first(tile: number, sharp: boolean, step: (done: number) => void): Promise<First> {
    let n = 0;
    const all = 12;
    const t = <T>(p: Promise<T>) =>
      p.then((x) => {
        step(++n / all);
        return x;
      });
    const [heights, river, landPx, noiseRaw, tiles, reliefs, puffPx, bird, bc, br, leaves, plants] =
      await Promise.all([
        t(bytes("valley.bin").then(readHeights)),
        t(fetch(`${AT}river.json`).then((r) => r.json() as Promise<River>)),
        t(pixels("ground.webp")),
        t(bytes("noise.bin")),
        t(stack("tiles-colour.webp", tile, true)),
        t(stack("tiles-relief.webp", tile, false)),
        t(pixels("puffs.webp")),
        t(this.gltf.loadAsync(`${AT}bird.glb`)),
        t(picture(sharp ? "bird-colour-2k.webp" : "bird-colour.webp", true)),
        t(picture(sharp ? "bird-relief-2k.webp" : "bird-relief.webp", false)),
        t(picture("leaves.webp", true)),
        t(this.gltf.loadAsync(`${AT}plants.glb`)),
      ]);
    // Two halves side by side hold six channels; four are used.
    const land = new Uint8Array(512 * 1024 * 4);
    for (let j = 0; j < 1024; j++)
      for (let i = 0; i < 512; i++) {
        const k = (j * 512 + i) * 4;
        const a = (j * 1024 + i) * 4;
        land[k] = landPx.data[a];
        land[k + 1] = landPx.data[a + 1];
        land[k + 2] = landPx.data[a + 2];
        land[k + 3] = landPx.data[a + 512 * 4];
      }
    const N = 48;
    const cells = N ** 3;
    const two = new Uint8Array(cells * 2);
    for (let i = 0; i < cells; i++) {
      two[i * 2] = noiseRaw[i];
      two[i * 2 + 1] = noiseRaw[i + cells];
    }
    const noise = new THREE.Data3DTexture(two, N, N, N);
    noise.format = THREE.RGFormat;
    noise.minFilter = noise.magFilter = THREE.LinearFilter;
    noise.wrapS = noise.wrapT = noise.wrapR = THREE.RepeatWrapping;
    noise.unpackAlignment = 1;
    noise.needsUpdate = true;
    // Puffs: thickness and light from the right; light from above and from the front.
    const pw = puffPx.width / 2;
    const ph = puffPx.height;
    const pd = new Uint8Array(pw * ph * 4);
    for (let j = 0; j < ph; j++)
      for (let i = 0; i < pw; i++) {
        const k = (j * pw + i) * 4;
        const a = (j * pw * 2 + i) * 4;
        pd[k] = puffPx.data[a];
        pd[k + 1] = puffPx.data[a + 1];
        pd[k + 2] = puffPx.data[a + 2];
        pd[k + 3] = puffPx.data[a + pw * 4];
      }
    const puffs = new THREE.DataTexture(pd, pw, ph);
    puffs.minFilter = THREE.LinearMipmapLinearFilter;
    puffs.magFilter = THREE.LinearFilter;
    puffs.generateMipmaps = true;
    puffs.needsUpdate = true;
    let skin: THREE.SkinnedMesh | null = null;
    bird.scene.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) skin = o as THREE.SkinnedMesh;
    });
    if (!skin) throw new Error("no bird");
    for (const x of [tiles, reliefs, noise, puffs, bc, br, leaves]) this.keep(x);
    this.keep((skin as THREE.SkinnedMesh).geometry);
    spread((skin as THREE.SkinnedMesh).geometry, "bird");
    const pl = parts(plants, "plants");
    for (const g of pl.values()) this.keep(g);
    return {
      heights,
      river,
      land,
      noise,
      tiles,
      reliefs,
      puffs,
      bird: skin,
      birdRoot: bird.scene,
      birdColour: bc,
      birdRelief: br,
      leaves,
      plants: pl,
    };
  }

  async rest() {
    const [props, folk] = await Promise.all([
      this.gltf.loadAsync(`${AT}props.glb`).then((g) => parts(g, "props")),
      this.gltf.loadAsync(`${AT}folk.glb`).then((g) => parts(g)),
    ]);
    for (const g of [...props.values(), ...folk.values()]) this.keep(g);
    return { props, folk };
  }

  dispose() {
    this.gone = true;
    for (const x of this.held) x.dispose();
  }
}
