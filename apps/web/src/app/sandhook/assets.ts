/**
 * Sandhook's models and pictures. A ride asks for what it needs; everything is
 * compressed on the graphics card too, and all of it is let go on leaving.
 */
import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { breathe } from "./air";
import { ground } from "./sand";

const MODEL = "/models/sandhook/";
const TEXTURE = "/textures/sandhook/";
const WORLD = 2048;

/** Baked maps on a standard material: colour with roughness, relief with the shade in its blue... kept apart so each packs well. */
export function skinMaterial(
  colour: THREE.Texture,
  relief: THREE.Texture,
  options: {
    double?: boolean;
    close?: THREE.Texture;
    tiles?: number;
    fine?: number;
    fur?: number;
  } = {},
) {
  const m = new THREE.MeshStandardMaterial({
    map: colour,
    roughness: 1,
    metalness: 0,
    side: options.double ? THREE.DoubleSide : THREE.FrontSide,
    vertexColors: true,
  });
  const own = {
    uRelief: { value: relief },
    uClose: { value: options.close ?? null },
    uTiles: { value: options.tiles ?? 1 },
    uFine: { value: options.fine ?? 0.55 },
    /** Turns the model's own numbers into metres, so hair is the same size on every animal. */
    uUnit: { value: 1 },
    uSheen: { value: options.fur ?? 0 },
  };
  // The finest wrinkles, too small for the baked picture, tile over it close by.
  if (options.close) m.defines = { ...m.defines, [options.fur ? "FUR" : "CLOSE"]: "" };
  m.userData.own = own;
  m.onBeforeCompile = (shader) => {
    breathe(shader);
    Object.assign(shader.uniforms, ground, own);
    if (options.fur) {
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nvarying vec3 vRest; varying vec3 vRestN; uniform float uUnit;",
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvRest = position * uUnit; vRestN = normal;",
        );
    }
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uUnder; uniform sampler2D uRelief; uniform sampler2D uClose; uniform float uTiles; uniform float uFine; uniform sampler2D uLandMap;\n#ifdef FUR\nvarying vec3 vRest; varying vec3 vRestN; uniform float uSheen; float hairs;\n#endif",
      )
      .replace(
        "#include <roughnessmap_fragment>",
        "float roughnessFactor = clamp(sampledDiffuseColor.a, 0.06, 1.0); diffuseColor.a = 1.0;",
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `
        vec4 rl = texture2D(uRelief, vMapUv);
        vec2 rn = vec2(rl.g, rl.a) * 2.0 - 1.0;
        #ifdef FUR
          rn *= 0.6;
        #endif
        #ifdef CLOSE
          vec4 cl = texture2D(uClose, vMapUv * uTiles);
          rn += (vec2(cl.g, cl.a) * 2.0 - 1.0) * uFine * (1.0 - smoothstep(9.0, 34.0, length(vViewPosition)));
          rn = clamp(rn, -0.92, 0.92);
        #endif
        {
          vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
          vec2 st0 = dFdx(vMapUv), st1 = dFdy(vMapUv);
          vec3 q1p = cross(q1, normal), q0p = cross(normal, q0);
          vec3 T = q1p * st0.x + q0p * st1.x;
          vec3 B = q1p * st0.y + q0p * st1.y;
          float det = max(dot(T, T), dot(B, B));
          float k = det == 0.0 ? 0.0 : inversesqrt(det);
          normal = normalize(T * rn.x * k - B * rn.y * k + normal * sqrt(max(0.05, 1.0 - dot(rn, rn))));
        }`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        #ifdef FUR
          {
            // Hair combed along the body, laid on from above and from the side.
            vec3 fn = abs(normalize(vRestN));
            float up = smoothstep(0.35, 0.75, fn.y / max(0.001, fn.y + fn.z));
            float near = 1.0 - smoothstep(16.0, 60.0, length(vViewPosition));
            hairs = mix(texture2D(uClose, vRest.xy * 0.42).r, texture2D(uClose, vRest.xz * 0.42).r, up);
            float locks = mix(texture2D(uClose, vRest.xy * 0.09).r, texture2D(uClose, vRest.xz * 0.09).r, up);
            hairs = mix(0.5, hairs, near) * 0.7 + locks * 0.3;
            diffuseColor.rgb *= 0.55 + 0.9 * hairs;
          }
        #endif`,
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `
        #ifdef FUR
          // Velvet: the tips catch the light round the edges.
          float edge = pow(1.0 - max(dot(normalize(vViewPosition), normal), 0.0), 2.6);
          outgoingLight += diffuseColor.rgb * edge * uSheen * (uGlow * 0.9 * landShade + uHaze * 0.5);
        #endif
        // Glowing sand lights whatever swims in it from below.
        if (uUnder > 0.0) {
          float below = 0.5 - 0.5 * inverseTransformDirection(normal, viewMatrix).y;
          outgoingLight += diffuseColor.rgb * vec3(0.12, 0.62, 0.7) * uUnder * below * below * 0.8;
        }
        #include <opaque_fragment>`,
      )
      .replace(
        "#include <lights_fragment_begin>",
        `float landShade = texture2D(uLandMap, (vAir.xz + uSun.xz * 3.0) / ${WORLD.toFixed(1)}).b;\n${THREE.ShaderChunk.lights_fragment_begin.replace(
          "getDirectionalLightInfo( directionalLight, directLight );",
          "getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= landShade;",
        )}`,
      );
  };
  return m;
}

/** A model's mesh by name, with plain numbers so copies can be merged or instanced. */
export function plain(node: THREE.Object3D): THREE.BufferGeometry {
  let mesh: THREE.Mesh | undefined;
  node.traverse((o) => {
    if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
  });
  if (!mesh) throw new Error(`${node.name} has no mesh`);
  const from = mesh.geometry;
  const to = new THREE.BufferGeometry();
  for (const [name, size] of [
    ["position", 3],
    ["normal", 3],
    ["uv", 2],
    ["color", 3],
  ] as const) {
    const a = from.attributes[name];
    if (!a) continue;
    const out = new Float32Array(a.count * size);
    for (let i = 0; i < a.count; i++)
      for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(i, k);
    to.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  if (from.index) to.setIndex(new THREE.BufferAttribute(Uint32Array.from(from.index.array), 1));
  // The compressor squeezes positions, and keeps uvs in a texture transform; undo the first here.
  node.updateWorldMatrix(true, true);
  to.applyMatrix4(mesh.matrixWorld);
  to.computeBoundingSphere();
  return to;
}

export class Assets {
  private ktx: KTX2Loader;
  private gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private files = new Map<string, Promise<GLTF>>();
  private maps = new Map<string, Promise<THREE.Texture>>();
  private gone = false;
  /** Bytes of texture on the graphics card, and bytes fetched. */
  bytes = 0;

  /** Start on small pictures and swap in the full ones: worth it only for someone's first minute here. */
  hurry = false;
  /** Half-size pictures, for small phones. */
  small = false;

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
      // A failed download can be tried again.
      f.catch(() => this.files.delete(name));
      this.files.set(name, f);
    }
    return f;
  }

  texture(name: string): Promise<THREE.Texture> {
    let t = this.maps.get(name);
    if (!t) {
      t = this.ktx.loadAsync(`${TEXTURE}${name}.ktx2`).then((x) => {
        x.wrapS = x.wrapT = THREE.RepeatWrapping;
        x.anisotropy = 4;
        this.bytes += weigh(x);
        if (this.gone) x.dispose();
        return x;
      });
      t.catch(() => this.maps.delete(name));
      this.maps.set(name, t);
    }
    return t;
  }

  /** tiles: how often the fine wrinkles repeat across this picture; none if left out. */
  async skin(
    name: string,
    options: { double?: boolean; tiles?: number; fine?: number; fur?: number } = {},
  ) {
    const [a, b, close] = await Promise.all([
      this.texture(`${name}-colour${this.small || this.hurry ? "-low" : ""}`),
      this.texture(`${name}-relief`),
      options.fur
        ? this.texture("fur")
        : options.tiles && !this.small
          ? this.texture("hide")
          : undefined,
    ]);
    const m = skinMaterial(a, b, { ...options, close });
    // Good enough to start on; the full picture takes its place when it arrives.
    if (this.hurry && !this.small) {
      this.texture(`${name}-colour`).then(
        (full) => {
          m.map = full;
          this.drop(`${name}-colour-low`);
        },
        () => {},
      );
    }
    return m;
  }

  /** Let one picture go. */
  private drop(name: string) {
    this.maps
      .get(name)
      ?.then((t) => {
        this.bytes -= weigh(t);
        t.dispose();
      })
      .catch(() => {});
    this.maps.delete(name);
  }

  dispose() {
    this.gone = true;
    for (const t of this.maps.values()) t.then((x) => x.dispose()).catch(() => {});
    for (const f of this.files.values())
      f.then((g) =>
        g.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          m.geometry.dispose();
          for (const x of [m.material].flat()) x.dispose();
        }),
      ).catch(() => {});
    this.ktx.dispose();
  }
}

export function weigh(t: THREE.Texture): number {
  let n = 0;
  for (const m of (t as THREE.CompressedTexture).mipmaps ?? [])
    n += (m as { data?: ArrayBufferView }).data?.byteLength ?? 0;
  return n;
}
