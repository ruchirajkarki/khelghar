/**
 * All the junk in one or two draw calls, however much of it there is: on
 * bodies, on the ground, in the air. Each piece can be tinted, scorched, red
 * hot, or lit up by the heart it belongs to.
 */
import type { PieceId, Quat, V3 } from "@khelghar/scrapheart";
import * as THREE from "three";
import type { MapKind } from "./assets";

export interface Look {
  /** 0 to 1: lamps and screens shine. */
  glow: number;
  /** 0 to 1: red hot. */
  heat: number;
  /** 0 to 1: scorched and scraped. */
  worn: number;
}

/** Shared by everything cut from an atlas. Alpha holds paint that takes a tint (half) and lamps (full). */
export function atlasMaterial(maps: Record<MapKind, THREE.Texture>, batched: boolean) {
  const m = new THREE.MeshStandardMaterial({
    map: maps.colour,
    normalMap: maps.normal,
    aoMap: maps.orm,
    roughnessMap: maps.orm,
    metalnessMap: maps.orm,
    roughness: 1,
    metalness: 1,
    envMapIntensity: 1,
  });
  const uniforms = { uGlow: { value: 1 }, uLight: { value: new THREE.Color(1, 1, 1) } };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uGlow;\nuniform vec3 uLight;\nfloat gLamp;\nfloat gHeat;\nfloat gWorn;",
      )
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        vec4 skin = texture2D( map, vMapUv );
        float paint = smoothstep( 0.15, 0.4, skin.a ) * ( 1.0 - smoothstep( 0.55, 0.8, skin.a ) );
        gLamp = smoothstep( 0.72, 0.95, skin.a );
        ${
          batched
            ? /* glsl */ `
        float pack = vColor.a + 0.001;
        float glow = fract( pack ) / 0.9;
        gHeat = mod( floor( pack ), 32.0 ) / 31.0;
        gWorn = floor( pack / 32.0 ) / 31.0;
        diffuseColor.rgb *= skin.rgb * mix( vec3( 1.0 ), vColor.rgb, paint );`
            : /* glsl */ `
        float glow = uGlow;
        gHeat = 0.0;
        gWorn = 0.0;
        diffuseColor.rgb *= skin.rgb;`
        }
        float lum = dot( skin.rgb, vec3( 0.3, 0.6, 0.1 ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.05, 0.035, 0.028 ) + lum * 0.12, gWorn * ( 0.35 + 0.4 * ( 1.0 - lum ) ) );
        gLamp *= glow;`,
      )
      .replace("#include <color_fragment>", "")
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `
        totalEmissiveRadiance += ${batched ? "skin.rgb * 2.6" : "uLight * ( 0.35 + lum ) * 3.6"} * gLamp;
        totalEmissiveRadiance += vec3( 1.0, 0.2, 0.03 ) * gHeat * gHeat * ( 0.55 + 1.6 * lum );`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.92, gWorn * 0.7 );",
      );
  };
  m.customProgramCacheKey = () => `scrap-${batched}`;
  return m;
}

/** Paint for things that come in any colour, like doors and drums. */
const PAINTS = [
  [0.62, 0.12, 0.08],
  [0.13, 0.3, 0.46],
  [0.72, 0.6, 0.36],
  [0.17, 0.36, 0.25],
  [0.75, 0.4, 0.1],
  [0.7, 0.7, 0.68],
  [0.35, 0.16, 0.2],
  [0.24, 0.45, 0.48],
].map((c) => c.map((v) => v * 1.25));

const matrix = new THREE.Matrix4();
const pos = new THREE.Vector3();
const rot = new THREE.Quaternion();
const size = new THREE.Vector3();
const paint = new THREE.Vector4();

export class JunkBatch {
  mesh: THREE.BatchedMesh;
  private ids = new Map<string, number>();
  private used = 0;
  private was = 0;
  private max: number;

  constructor(
    sets: { suffix: string; models: Map<string, THREE.BufferGeometry> }[],
    material: THREE.Material,
    max: number,
  ) {
    let v = 0;
    let n = 0;
    for (const s of sets) {
      for (const g of s.models.values()) {
        v += g.attributes.position.count;
        n += g.index!.count;
      }
    }
    this.max = max;
    this.mesh = new THREE.BatchedMesh(max, v, n, material);
    this.mesh.sortObjects = false;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    for (const s of sets)
      for (const [id, g] of s.models) this.ids.set(id + s.suffix, this.mesh.addGeometry(g));
    const first = this.ids.values().next().value!;
    for (let i = 0; i < max; i++) {
      this.mesh.addInstance(first);
      this.mesh.setVisibleAt(i, false);
      this.mesh.setColorAt(i, paint.set(1, 1, 1, 0));
    }
  }

  begin() {
    this.used = 0;
  }

  has(name: string) {
    return this.ids.has(name);
  }

  put(name: string, p: V3, q: Quat, look: Look, tint: number, sx = 1, sy = 1, sz = 1) {
    const g = this.ids.get(name);
    if (g === undefined || this.used >= this.max) return;
    const i = this.used++;
    this.mesh.setGeometryIdAt(i, g);
    this.mesh.setMatrixAt(
      i,
      matrix.compose(pos.set(p.x, p.y, p.z), rot.set(q.x, q.y, q.z, q.w), size.set(sx, sy, sz)),
    );
    const c = PAINTS[tint % PAINTS.length];
    const pack =
      Math.min(0.89, look.glow * 0.9) +
      Math.round(look.heat * 31) +
      32 * Math.round(look.worn * 31);
    this.mesh.setColorAt(i, paint.set(c[0], c[1], c[2], pack));
    if (i >= this.was) this.mesh.setVisibleAt(i, true);
  }

  end() {
    for (let i = this.used; i < this.was; i++) this.mesh.setVisibleAt(i, false);
    this.was = this.used;
  }

  dispose() {
    this.mesh.dispose();
  }
}

export type AnyPiece = PieceId | "sinew" | "joint" | "heart";
