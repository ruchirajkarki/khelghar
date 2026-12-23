/** Reads the pop-ups made by scripts/art/foldlands-models.py and sets up the card they're made of. */

import * as THREE from "three";

export type ModelName =
  | "mountain"
  | "peak"
  | "hill"
  | "tree"
  | "blossom"
  | "pine"
  | "bush"
  | "flowers"
  | "sheep"
  | "windmill"
  | "stones"
  | "bare"
  | "cottage"
  | "lighthouse"
  | "cabin"
  | "rock"
  | "thicket"
  | "lantern"
  | "jetty"
  | "boat"
  | "letter"
  | "courier"
  | "gardener"
  | "keeper"
  | "leg"
  | "pencil"
  | "inkpot"
  | "envelopes"
  | "dividers";

export type Models = Record<ModelName, THREE.BufferGeometry>;

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

export async function loadModels(signal: AbortSignal): Promise<Models> {
  const response = await fetch("/models/foldlands.bin", { signal });
  if (!response.ok) throw new Error(`models: ${response.status}`);
  const data = await response.arrayBuffer();
  const length = new DataView(data).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, length))) as Record<
    string,
    { at: number; verts: number; tris: number; size: number }
  >;
  const toLinear = Uint16Array.from({ length: 256 }, (_, i) => Math.round(linear(i / 255) * 65535));
  const out: Partial<Models> = {};
  for (const [name, { at, verts, tris, size }] of Object.entries(head)) {
    let from = 4 + length + at;
    const raw = new Int16Array(data, from, verts * 3);
    from += Math.ceil((verts * 6) / 4) * 4;
    const paint = new Uint8Array(data, from, verts * 4);
    from += verts * 4;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(
        Float32Array.from(raw, (v) => (v / 32767) * size),
        3,
      ),
    );
    geometry.setAttribute(
      "color",
      new THREE.BufferAttribute(
        Uint16Array.from(paint, (v, i) => (i % 4 === 3 ? v * 257 : toLinear[v])),
        4,
        true,
      ),
    );
    geometry.setIndex(
      new THREE.BufferAttribute(new Uint16Array(data.slice(from, from + tris * 6)), 1),
    );
    out[name as ModelName] = geometry;
  }
  return out as Models;
}

/** Card with flat facets. Windows and lamps (alpha 0 in the colours) glow by each copy's `aLit`. */
export function cardMaterial(instanced: boolean): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\n${instanced ? "attribute float aLit;" : ""}\nvarying float vLit;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>\nvLit = ${instanced ? "aLit" : "1.0"};`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vLit;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float window = 1.0 - vColor.a;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.035, 0.06), window * (1.0 - vLit));
        totalEmissiveRadiance += vColor.rgb * window * vLit * 0.9;`,
      );
  };
  material.customProgramCacheKey = () => `foldlands-card-${instanced}`;
  return material;
}
