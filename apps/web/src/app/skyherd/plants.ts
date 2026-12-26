/** Trees, and the grass and flowers that come up under her as the ground turns green. */
import { dice, LENGTH, type Valley, WIDTH } from "@khelghar/skyherd";
import * as THREE from "three";
import type { First } from "./assets";
import { withAir } from "./glsl";

interface Tree {
  x: number;
  y: number;
  z: number;
  size: number;
  turn: number;
  tone: number;
}

const SITES = [
  [1180, 1090, 62],
  [1110, 2700, 60],
  [430, 3030, 125],
  [1130, 2490, 44],
  [1210, 3760, 62],
];

/** Rows of apple trees round Orchard Town. */
const ORCHARDS = [
  [1150, 2640, 5, 6],
  [1040, 2790, 5, 5],
  [1190, 2790, 4, 6],
];

const PARS = /* glsl */ `
uniform sampler2D uGreenV;
uniform float uSway;
varying float vLive;
varying float vChar;
float liveAt(vec2 xz) { return texture2D(uGreenV, xz / vec2(${WIDTH}., ${LENGTH}.)).r; }`;

export class Plants {
  readonly group = new THREE.Group();
  private kinds: {
    trees: Tree[];
    near: THREE.InstancedMesh;
    far: THREE.InstancedMesh | null;
    reach: number;
  }[] = [];
  private materials: THREE.Material[] = [];
  private tufts: THREE.Mesh[] = [];
  private eye = new THREE.Vector3(1e9, 0, 0);
  private carpetEye = { value: new THREE.Vector3() };
  private range: number;
  private nearBy: number;

  constructor(
    a: First,
    valley: Valley,
    uniforms: Record<string, THREE.IUniform>,
    how: { trees: number; near: number; far: number; grass: number },
  ) {
    this.range = how.far;
    this.nearBy = how.near;
    const own = {
      ...uniforms,
      uGreenV: uniforms.uGreen,
      uSway: { value: 1 },
    };
    const roll = dice(77);
    const wood = (x: number, z: number, ch: number) => {
      const i = Math.min(511, Math.max(0, Math.round(x / 4)));
      const j = Math.min(1023, Math.max(0, Math.round(z / 4)));
      return a.land[(j * 512 + i) * 4 + ch] / 255;
    };
    const pines: Tree[] = [];
    const broads: Tree[] = [];
    const bares: Tree[] = [];
    const bushes: Tree[] = [];
    const step = 17 / Math.sqrt(how.trees);
    for (let z = 20; z < LENGTH - 60; z += step)
      for (let x = 60; x < WIDTH - 60; x += step) {
        const px = x + (roll() - 0.5) * step * 0.95;
        const pz = z + (roll() - 0.5) * step * 0.95;
        const w = wood(px, pz, 0);
        const luck = roll();
        const size = 0.72 + roll() * 0.62;
        const turn = roll() * Math.PI * 2;
        const kind = roll();
        const tone = 0.8 + roll() * 0.4;
        const bank = wood(px, pz, 3);
        const field = wood(px, pz, 1);
        const y = valley.ground(px, pz);
        if (y < 20) continue;
        const low = y < 330;
        const t = { x: px, y, z: pz, size, turn, tone };
        if (luck < w * 0.62) {
          if (kind < (low ? 0.35 : 0.86)) pines.push(t);
          else broads.push(t);
        } else if (field < 0.2 && bank > 0.35 && bank < 0.86 && luck < 0.16) {
          (kind < 0.62 ? broads : bushes).push(t);
        } else if (field < 0.25 && luck < 0.045 && y < 620) {
          (kind < 0.3 ? bares : kind < 0.5 ? broads : bushes).push(t);
        }
      }
    for (const [cx, cz, nx, nz] of ORCHARDS)
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++) {
          const x = cx + (i - nx / 2) * 10.5 + roll();
          const z = cz + (j - nz / 2) * 9 + roll();
          broads.push({
            x,
            y: valley.ground(x, z),
            z,
            size: 0.62 + roll() * 0.12,
            turn: roll() * 6,
            tone: 1.1,
          });
        }
    const clear = (t: Tree) =>
      SITES.every(([x, z, r]) => Math.hypot(t.x - x, t.z - z) > r * 0.8 || t.size < 0.75);

    const leafy = (key: string, grows: boolean, bare = false) => {
      const m = new THREE.MeshStandardMaterial({
        map: a.leaves,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.82,
        vertexColors: true,
      });
      withAir(m, own, `skyherd-${key}`, (s) => {
        s.vertexShader = s.vertexShader
          .replace("#include <common>", `#include <common>\n${PARS}\nuniform float uTime;`)
          .replace(
            "#include <begin_vertex>",
            /* glsl */ `vec3 transformed = position;
vec3 root = instanceMatrix[3].xyz;
vec4 life = texture2D(uGreenV, root.xz / vec2(${WIDTH}., ${LENGTH}.));
vLive = smoothstep(.18, .62, life.r + (fract(root.x * .37 + root.z * .53) - .5) * .3);
vChar = life.g;
transformed *= ${bare ? "1. - .97 * vLive" : grows ? ".45 + .55 * vLive" : ".86 + .14 * vLive"};
float sway = color.a * uSway;
transformed.x += sin(uTime * 1.3 + root.x * .05 + position.y * .4) * .10 * sway + sin(uTime * 4.1 + position.x * 3. + root.z) * .03 * sway;
transformed.z += cos(uTime * 1.1 + root.z * .05 + position.y * .3) * .08 * sway;`,
          );
        s.fragmentShader = s.fragmentShader
          .replace("#include <common>", "#include <common>\nvarying float vLive, vChar;")
          .replace(
            "#include <color_fragment>",
            /* glsl */ `diffuseColor.rgb *= vColor.rgb;
float leaf = smoothstep(.02, .10, diffuseColor.g - diffuseColor.b * 1.35);
vec3 dead = vec3(dot(diffuseColor.rgb, vec3(.5, .4, .1))) * ${key === "pine" || key === "pine-far" ? "vec3(1.15, .98, .62)" : "vec3(1.45, 1.02, .58)"};
diffuseColor.rgb = mix(diffuseColor.rgb, mix(dead, diffuseColor.rgb * vec3(.92, 1.12, .78), vLive), leaf);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018, .016, .015), smoothstep(.25, .75, vChar) * .93);`,
          )
          .replace(
            "#include <lights_fragment_end>",
            // Leaves glow with the sun behind them.
            "#include <lights_fragment_end>\nreflectedLight.directDiffuse += diffuseColor.rgb * uSunColour * .13 * pow(max(dot(normalize(vAt - cameraPosition), uSun), 0.), 3.);",
          );
      });
      this.materials.push(m);
      return m;
    };
    const geo = (n: string) => {
      const g = a.plants.get(n);
      if (!g) throw new Error(`no plant ${n}`);
      return g;
    };
    const set = (
      trees: Tree[],
      near: string,
      far: string | null,
      reach: number,
      grows: boolean,
      bare = false,
    ) => {
      const list = trees.filter(clear);
      const make = (name: string, most: number, shadow: boolean) => {
        const m = new THREE.InstancedMesh(
          geo(name),
          leafy(name, grows, bare),
          Math.max(1, Math.min(most, list.length)),
        );
        m.count = 0;
        m.frustumCulled = false;
        m.castShadow = shadow;
        this.group.add(m);
        return m;
      };
      this.kinds.push({
        trees: list,
        near: make(near, how.near > 100 ? 340 : 160, true),
        far: far ? make(far, 3600, false) : null,
        reach,
      });
    };
    set(pines, "pine", "pine-far", 1, false);
    set(broads, "broad", "broad-far", 1, true);
    set(bares, "bare", null, 1.7, false, true);
    set(bushes, "bush", null, 1.6, true);

    // The carpet: patches that wrap round her as she flies, rooted by the shader.
    for (const [name, share, span, kind] of [
      ["tuft", 1, 78, 0],
      ["flowers", 0.34, 70, 1],
      ["reeds", 0.28, 90, 2],
      ["crop", 0.5, 74, 3],
    ] as const) {
      const n = Math.round(how.grass * share);
      if (!n) continue;
      const src = geo(name);
      const g = new THREE.InstancedBufferGeometry();
      g.index = src.index;
      for (const k of ["position", "normal", "uv", "color"]) g.setAttribute(k, src.attributes[k]);
      const at = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        at[i * 4] = roll() * span * 2;
        at[i * 4 + 1] = roll() * span * 2;
        at[i * 4 + 2] = roll() * 6.28;
        at[i * 4 + 3] = 0.7 + roll() * 0.7;
      }
      g.setAttribute("aAt", new THREE.InstancedBufferAttribute(at, 4));
      g.instanceCount = n;
      const m = new THREE.MeshStandardMaterial({
        map: a.leaves,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
        roughness: 0.9,
        vertexColors: true,
      });
      withAir(m, { ...own, uCarpet: this.carpetEye }, `skyherd-carpet-${kind}`, (s) => {
        s.vertexShader = s.vertexShader
          .replace(
            "#include <common>",
            /* glsl */ `#include <common>
${PARS}
uniform float uTime;
uniform vec3 uCarpet;
uniform highp sampler2D uHeights;
uniform sampler2D uMap, uSlopes;
attribute vec4 aAt;
float tall(ivec2 c) { return texelFetch(uHeights, clamp(c, ivec2(0), ivec2(512, 1024)), 0).r; }`,
          )
          .replace(
            "#include <begin_vertex>",
            /* glsl */ `
float span = ${span.toFixed(1)};
vec2 spot = mod(aAt.xy - uCarpet.xz, span * 2.) + uCarpet.xz - span;
vec2 hq = spot / 4.; vec2 hf = fract(hq); ivec2 hc = ivec2(floor(hq));
float hy = mix(mix(tall(hc), tall(hc + ivec2(1, 0)), hf.x), mix(tall(hc + ivec2(0, 1)), tall(hc + ivec2(1, 1)), hf.x), hf.y);
vec4 lm = texture2D(uMap, spot / vec2(${WIDTH}., ${LENGTH}.));
vec4 sm = texture2D(uSlopes, (hq + .5) / vec2(513., 1025.));
float flatness = smoothstep(.42, .22, length(sm.rg * 2. - 1.));
float live = smoothstep(.34, .7, liveAt(spot) + (fract(aAt.z * 7.) - .5) * .25);
vLive = live; vChar = 0.;
float grows = live * flatness * smoothstep(span, span * .62, length(spot - uCarpet.xz)) * smoothstep(60., 20., uCarpet.y - hy - 8.);
${
  kind === 0
    ? "grows *= step(lm.g, .4) * step(lm.a, .84);"
    : kind === 1
      ? "grows *= step(lm.g, .4) * step(lm.a, .8) * step(.42, fract(sin(dot(floor(spot / 19.), vec2(12.9, 78.2))) * 4375.));"
      : kind === 2
        ? "grows *= step(.66, lm.a) * step(lm.a, .85);"
        : "grows *= step(.45, lm.g);"
}
grows *= smoothstep(690., 640., hy);
float ca = cos(aAt.z), sa = sin(aAt.z);
vec3 lp = position * aAt.w * grows;
vec3 transformed = vec3(lp.x * ca - lp.z * sa, lp.y, lp.x * sa + lp.z * ca);
float bend = color.a * position.y;
transformed.x += (sin(uTime * 1.9 + spot.x * .11 + spot.y * .07) * .16 + sin(uTime * 5.3 + aAt.z * 9.) * .04) * bend * grows;
// It lies down under her wings.
vec2 off = spot - uCarpet.xz; float gust = exp(-dot(off, off) / 90.) * smoothstep(16., 4., uCarpet.y - hy);
transformed.xz += normalize(off + .01) * gust * bend * .9; transformed.y *= 1. - gust * .5;
transformed += vec3(spot.x, hy, spot.y);`,
          );
        s.fragmentShader = s.fragmentShader
          .replace("#include <common>", "#include <common>\nvarying float vLive, vChar;")
          .replace(
            "#include <color_fragment>",
            "diffuseColor.rgb *= vColor.rgb * mix(.8, 1.25, texture2D(uGrain, vAt.xz / 41.).r);",
          )
          // Grass is lit as the ground is, not as cards.
          .replace(
            "#include <normal_fragment_maps>",
            "normal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);",
          );
      });
      this.materials.push(m);
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false;
      this.tufts.push(mesh);
      this.group.add(mesh);
    }
  }

  update(eye: THREE.Vector3, bird: THREE.Vector3) {
    this.carpetEye.value.copy(bird);
    if (this.eye.distanceTo(eye) < 14) return;
    this.eye.copy(eye);
    for (const k of this.kinds) {
      let n = 0;
      let f = 0;
      const near = this.nearBy * k.reach;
      for (const t of k.trees) {
        const d = Math.hypot(t.x - eye.x, t.z - eye.z);
        if (d > this.range) continue;
        if (d < near && n < k.near.instanceMatrix.count) {
          place(t);
          k.near.setMatrixAt(n++, m4);
        } else if (k.far && f < k.far.instanceMatrix.count) {
          place(t);
          k.far.setMatrixAt(f++, m4);
        }
      }
      k.near.count = n;
      k.near.instanceMatrix.clearUpdateRanges();
      k.near.instanceMatrix.addUpdateRange(0, n * 16);
      k.near.instanceMatrix.needsUpdate = true;
      if (k.far) {
        k.far.count = f;
        k.far.instanceMatrix.clearUpdateRanges();
        k.far.instanceMatrix.addUpdateRange(0, f * 16);
        k.far.instanceMatrix.needsUpdate = true;
      }
    }
  }

  dispose() {
    for (const k of this.kinds) {
      k.near.dispose();
      k.far?.dispose();
    }
    for (const t of this.tufts) t.geometry.dispose();
    for (const m of this.materials) m.dispose();
  }
}

const m4 = new THREE.Matrix4();
const qt = new THREE.Quaternion();
const up = new THREE.Vector3(0, 1, 0);
const pos = new THREE.Vector3();
const scl = new THREE.Vector3();
function place(t: Tree) {
  m4.compose(
    pos.set(t.x, t.y, t.z),
    qt.setFromAxisAngle(up, t.turn),
    scl.set(t.size * t.tone ** 0.3, t.size, t.size * t.tone ** 0.3),
  );
}
