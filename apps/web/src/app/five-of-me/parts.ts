/**
 * Turns the Blender models into batches the game can draw cheaply: every part
 * becomes one geometry with its colours, metal and glow stored per corner, so
 * the whole tower uses a single material and each kind of part is one draw.
 */
import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Finish } from "./look";

const MODELS = "/models/five-of-me/";

/** A part as it came from the file: pieces by material name. */
type Raw = { geometry: THREE.BufferGeometry; finish: string }[];
export type Kit = Map<string, Raw>;

export async function loadKit(): Promise<Kit> {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const kit: Kit = new Map();
  for (const file of await Promise.all(
    ["me", "tower"].map((f) => loader.loadAsync(`${MODELS}${f}.glb`)),
  )) {
    file.scene.updateMatrixWorld(true);
    file.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      // gltfpack hangs the (squeezed) mesh under the named node.
      let named: THREE.Object3D = o;
      while (named.parent && named.parent !== file.scene) named = named.parent;
      const toPart = named.matrixWorld.clone().invert().multiply(o.matrixWorld);
      const geometry = unpack(o.geometry as THREE.BufferGeometry).applyMatrix4(toPart);
      const raw = kit.get(named.name) ?? [];
      raw.push({ geometry, finish: (o.material as THREE.Material).name });
      kit.set(named.name, raw);
      (o.geometry as THREE.BufferGeometry).dispose();
    });
  }
  return kit;
}

/** Compressed corners as plain numbers, so parts can be moved and joined. */
function unpack(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  const plain = (name: string, size: number) => {
    const from = g.getAttribute(name);
    const to = new Float32Array(from.count * size);
    for (let i = 0; i < from.count; i++)
      for (let k = 0; k < size; k++) to[i * size + k] = from.getComponent(i, k);
    out.setAttribute(name, new THREE.BufferAttribute(to, size));
  };
  plain("position", 3);
  plain("normal", 3);
  if (g.getAttribute("color")) plain("color", 3);
  if (g.index) out.setIndex(Array.from(g.index.array));
  return out;
}

/** Paint a part: each piece gets its finish, darkened by the baked shade. */
export function dress(kit: Kit, name: string, finishes: Record<string, Finish>) {
  const raw = kit.get(name);
  if (!raw) throw new Error(`Five of Me: no model called ${name}`);
  const pieces = raw.map(({ geometry, finish }) => {
    const f = finishes[finish] ?? { color: "#ff00ff" };
    const g = geometry.clone();
    const n = g.getAttribute("position").count;
    const shade = g.getAttribute("color");
    const base = new THREE.Color(f.color);
    const color = new Float32Array(n * 3);
    const look = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const s = shade ? shade.getX(i) : 1;
      color.set([base.r * s, base.g * s, base.b * s], i * 3);
      look.set([f.metal ?? 0, f.rough ?? 0.8, f.glow ?? 0, f.tint ? 1 : 0], i * 4);
    }
    g.setAttribute("color", new THREE.BufferAttribute(color, 3));
    g.setAttribute("aLook", new THREE.BufferAttribute(look, 4));
    return g;
  });
  const joined = mergeGeometries(pieces);
  for (const p of pieces) p.dispose();
  return joined;
}

/** A plain box in the same format, for walls and beams. */
export function slabOf(
  size: [number, number, number],
  at: [number, number, number],
  color: string,
  rough = 0.95,
) {
  const g = new THREE.BoxGeometry(...size).translate(...at);
  g.deleteAttribute("uv");
  const n = g.getAttribute("position").count;
  const c = new THREE.Color(color);
  g.setAttribute(
    "color",
    new THREE.BufferAttribute(
      new Float32Array(n * 3).map((_, i) => [c.r, c.g, c.b][i % 3]),
      3,
    ),
  );
  g.setAttribute(
    "aLook",
    new THREE.BufferAttribute(
      new Float32Array(n * 4).map((_, i) => [0, rough, 0, 0][i % 4]),
      4,
    ),
  );
  return g;
}

/** The flat outline of a house with a pitched roof, for the town outside. */
export function gable(x: number, wide: number, tall: number, z: number, color: string) {
  const g = new THREE.BufferGeometry();
  const roof = tall + wide * 0.38;
  const corners = [
    [x, -1],
    [x + wide, -1],
    [x + wide, tall],
    [x + wide / 2, roof],
    [x, tall],
  ];
  const c = new THREE.Color(color);
  const fill = (size: number, value: number[]) =>
    new THREE.BufferAttribute(new Float32Array(corners.flatMap(() => value)), size);
  g.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(corners.flatMap(([a, b]) => [a, b, z])), 3),
  );
  g.setAttribute("normal", fill(3, [0, 0, 1]));
  g.setAttribute("color", fill(3, [c.r, c.g, c.b]));
  g.setAttribute("aLook", fill(4, [0, 1, 0.25, 0]));
  g.setIndex([0, 1, 2, 0, 2, 4, 4, 2, 3]);
  return g;
}

/** A small glowing bead, for the arc of a throw. */
export function bead(color: string) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  g.deleteAttribute("uv");
  const n = g.getAttribute("position").count;
  const c = new THREE.Color(color);
  const colors = new Float32Array(n * 3);
  const look = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    colors.set([c.r, c.g, c.b], i * 3);
    look.set([0, 1, 1.2, 0], i * 4);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.setAttribute("aLook", new THREE.BufferAttribute(look, 4));
  return g;
}

/** Multiply a geometry's colours, to sink it into the dark. */
export function dim(g: THREE.BufferGeometry, by: number) {
  const c = g.getAttribute("color");
  for (let i = 0; i < c.array.length; i++) (c.array as Float32Array)[i] *= by;
  return g;
}

/** The one material: metal, roughness, glow and tint come from the corners. */
export function makeMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec4 aLook;
        attribute vec3 aTint;
        varying vec3 vLook;`,
      )
      .replace(
        "#include <color_vertex>",
        `#include <color_vertex>
        vLook = aLook.xyz;
        vColor.rgb *= mix(vec3(1.0), aTint, aLook.w);`,
      );
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLook;")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = vLook.y;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vLook.x;")
      .replace(
        "#include <emissivemap_fragment>",
        "totalEmissiveRadiance += diffuseColor.rgb * vLook.z;",
      );
  };
  return m;
}

const SCRATCH = new THREE.Object3D();
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0);

/** Many copies of one part in one draw. Refill it every frame with begin, put, end. */
export class Batch {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private tints: THREE.InstancedBufferAttribute;

  constructor(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    readonly max: number,
    shadows = true,
  ) {
    this.mesh = new THREE.InstancedMesh(geometry, material, max);
    this.tints = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
    geometry.setAttribute("aTint", this.tints);
    this.mesh.castShadow = shadows;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    for (let i = 0; i < max; i++) this.mesh.setMatrixAt(i, NOWHERE);
  }

  begin() {
    this.n = 0;
  }

  put(m: THREE.Matrix4, tint?: THREE.Color) {
    if (this.n >= this.max) return;
    this.mesh.setMatrixAt(this.n, m);
    if (tint) this.tints.setXYZ(this.n, tint.r, tint.g, tint.b);
    this.n++;
  }

  /** Put one at a place, turned about z (the axis that faces you). */
  at(x: number, y: number, z = 0, turn = 0, sx = 1, sy = 1, sz = 1) {
    SCRATCH.position.set(x, y, z);
    SCRATCH.rotation.set(0, 0, turn);
    SCRATCH.scale.set(sx, sy, sz);
    SCRATCH.updateMatrix();
    this.put(SCRATCH.matrix);
  }

  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.tints.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}
