/**
 * The water you see. The rules work out its height on a grid; here that grid
 * is a small texture that lifts a smooth sheet, bends what's under it, mirrors
 * the room, and throws moving light on everything below the surface.
 */
import { CELL, floor, inside, PLACES, type PlaceId, type Water } from "@khelghar/tub-war";
import * as THREE from "three";

export interface Tint {
  /** What the water swallows first, per unit of depth; and what it glows with. */
  absorb: [number, number, number];
  glow: number;
  /** How much the deep part shines back. */
  murk: number;
}

const COMMON = /* glsl */ `
uniform sampler2D uSea;
uniform vec4 uMap; // x0, z0, 1/width, 1/length
uniform vec2 uCells;
uniform float uTime;
vec2 seaUv(vec2 p) { return (p - uMap.xy) * uMap.zw; }
vec4 seaAt(vec2 p) {
  // Four soft taps make a smooth curve through the grid.
  vec2 uv = seaUv(p) * uCells - 0.5;
  vec2 i = floor(uv), f = uv - i;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3;
  vec2 pa = (i - 0.5 + w1 / a) / uCells, pb = (i + 1.5 + w3 / b) / uCells;
  return (textureLod(uSea, vec2(pa.x, pa.y), 0.0) * a.x + textureLod(uSea, vec2(pb.x, pa.y), 0.0) * b.x) * a.y
    + (textureLod(uSea, vec2(pa.x, pb.y), 0.0) * a.x + textureLod(uSea, vec2(pb.x, pb.y), 0.0) * b.x) * b.y;
}
`;

const VERTEX = /* glsl */ `
${COMMON}
uniform float uOpen;
varying vec3 vPos;
varying vec3 vN;
varying vec4 vSea;
void main() {
  vec3 p = position;
  vec4 s = seaAt(p.xz);
  float e = ${(CELL * 0.75).toFixed(3)};
  float hx = seaAt(p.xz + vec2(e, 0.0)).r - seaAt(p.xz - vec2(e, 0.0)).r;
  float hz = seaAt(p.xz + vec2(0.0, e)).r - seaAt(p.xz - vec2(0.0, e)).r;
  vN = normalize(vec3(-hx, 2.0 * e, -hz));
  if (uOpen > 0.5) {
    // Lie flat where the worked-out water gives way to the far sea, so no seam shows.
    float near = smoothstep(uMap.y + 0.8, uMap.y + 5.0, p.z);
    s.rg *= near;
    vN = normalize(mix(vec3(0.0, 1.0, 0.0), vN, near));
  }
  p.y = s.r;
  // Crests lean the way they fall.
  p.xz += vN.xz * -0.12 * smoothstep(0.1, 1.0, s.r);
  vPos = p;
  vSea = s;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <packing>
uniform sampler2D uSea;
uniform sampler2D uBelow;
uniform sampler2D uBelowDepth;
uniform sampler2D uRoom;
uniform sampler2D uRipple;
uniform sampler2D uFoam;
uniform vec2 uSize;
uniform vec4 uShape; // half width, half length, corner, post
uniform float uOpen;
uniform vec3 uSun;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uAbsorb;
uniform vec3 uGlow;
uniform float uMurk;
uniform float uTime;
uniform float uTurn;
uniform float uRoomLight;
uniform float uNear;
uniform float uFar;
varying vec3 vPos;
varying vec3 vN;
varying vec4 vSea;

float eyeDepth(vec2 uv) {
  return -perspectiveDepthToViewZ(texture2D(uBelowDepth, uv).x, uNear, uFar);
}
vec3 room(vec3 d, float blur) {
  float u = atan(d.z, d.x) * RECIPROCAL_PI2 + 0.5 + uTurn;
  return textureLod(uRoom, vec2(u, asin(clamp(d.y, -1.0, 1.0)) * RECIPROCAL_PI + 0.5), blur).rgb * uRoomLight;
}

void main() {
  // The rim, drawn exactly however coarse the grid.
  if (uOpen < 0.5) {
    vec2 q = abs(vPos.xz) - (uShape.xy - uShape.z);
    float d = uShape.z - (length(max(q, 0.0)) + min(max(q.x, q.y), 0.0));
    if (uShape.w > 0.0) d = min(d, length(vPos.xz) - uShape.w);
    if (d < -0.12) discard;
  }
  float deep = vSea.b;
  if (deep < 0.015) discard;

  vec3 view = cameraPosition - vPos;
  float far = length(view);
  view /= far;
  vec2 flow = vPos.xz * 0.16;
  vec2 r1 = texture2D(uRipple, flow + vec2(uTime * 0.012, uTime * 0.019)).rg - 0.5;
  vec2 r2 = texture2D(uRipple, flow.yx * 2.3 + vec2(-uTime * 0.021, uTime * 0.013)).rg - 0.5;
  float busy = smoothstep(0.0, 0.7, length(vN.xz) * 1.6) + 0.35;
  vec3 n = normalize(vN + vec3(r1.x + r2.x * 0.7, 0.0, r1.y + r2.y * 0.7) * 0.42 * busy / (1.0 + far * 0.035));
  if (!gl_FrontFacing) n = -n;
  float facing = max(dot(n, view), 0.02);
  float mirror = 0.02 + 0.98 * pow(1.0 - facing, 5.0);

  // What lies under the water, bent by it.
  vec2 uv = gl_FragCoord.xy / uSize;
  float here = eyeDepth(uv);
  float mine = -(viewMatrix * vec4(vPos, 1.0)).z;
  float thick = max(here - mine, 0.0);
  // Mostly the big shape of the wave: tiny ripples would tear the edges of things.
  vec2 lean = mix(vN.xz, n.xz, 0.3);
  vec2 bend = (viewMatrix * vec4(lean.x, 0.0, lean.y, 0.0)).xy * 0.11 * min(thick, 2.5) / (1.0 + mine * 0.09);
  float there = eyeDepth(uv + bend);
  // Never bend in something that stands in front of the water.
  if (there > mine) { uv += bend; thick = there - mine; }
  float ray = thick * far / mine;
  vec3 through = exp(-uAbsorb * min(ray, 14.0));
  vec3 below = texture2D(uBelow, uv).rgb;
  float lit = 0.35 + 0.65 * max(dot(n, uSun), 0.0);
  vec3 body = uGlow * (uSunColor * lit * 0.32 + uAmbient);
  vec3 c = below * through + body * (1.0 - through) * uMurk;
  // Light through the thin top of a wave.
  float back = pow(max(dot(view, -normalize(uSun + n * 0.35)), 0.0), 3.0);
  float crest = smoothstep(0.15, 1.3, vPos.y) * (1.0 - n.y * 0.55);
  c += uGlow * uSunColor * crest * (0.18 + back * 0.9);

  vec3 bounce = reflect(-view, n);
  bounce.y = abs(bounce.y);
  c = mix(c, room(bounce, 1.0 + 2.0 * busy), mirror);
  vec3 h = normalize(view + uSun);
  float spark = pow(max(dot(n, h), 0.0), 420.0) * 26.0 + pow(max(dot(n, h), 0.0), 60.0) * 0.55;
  c += uSunColor * spark * (0.04 + mirror);

  // Foam: thick where a wave has just broken, lacy as it goes.
  float lace = texture2D(uFoam, vPos.xz * 0.21 + n.xz * 0.05).r;
  float fine = texture2D(uFoam, vPos.xz * 0.67 - vec2(uTime * 0.004)).r;
  float amount = vSea.g * 1.15 + (1.0 - smoothstep(0.0, 0.16, thick)) * 0.32 * smoothstep(0.02, 0.2, deep);
  float foam = smoothstep(1.2 - amount * 1.05, 1.5 - amount * 0.8, lace * 0.72 + fine * 0.42) * smoothstep(0.02, 0.2, amount);
  vec3 white = vec3(0.93, 0.96, 0.97) * (uAmbient * 1.15 + uSunColor * 0.34 * (0.4 + 0.6 * max(dot(n, uSun), 0.0))) * (0.8 + 0.25 * fine);
  c = mix(c, white, clamp(foam, 0.0, 0.94));
  float edge = uOpen > 0.5 ? smoothstep(0.015, 0.09, deep) : 1.0;
  gl_FragColor = vec4(c, edge);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class Sea {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly heights: THREE.DataTexture;
  private readonly data: Uint16Array;
  private readonly shared: Record<string, THREE.IUniform>;
  private readonly u: Record<string, THREE.IUniform>;

  constructor(
    private readonly water: Water,
    place: PlaceId,
    dense: number,
    maps: { ripple: THREE.Texture; foam: THREE.Texture; room: THREE.Texture },
    tint: Tint,
  ) {
    const { nx, nz } = water;
    this.data = new Uint16Array(nx * nz * 4);
    this.heights = new THREE.DataTexture(
      this.data,
      nx,
      nz,
      THREE.RGBAFormat,
      THREE.HalfFloatType,
      THREE.UVMapping,
      THREE.ClampToEdgeWrapping,
      THREE.ClampToEdgeWrapping,
      THREE.LinearFilter,
      THREE.LinearFilter,
    );
    this.shared = {
      uSea: { value: this.heights },
      uMap: { value: new THREE.Vector4(water.x0, water.z0, 1 / (nx * CELL), 1 / (nz * CELL)) },
      uCells: { value: new THREE.Vector2(nx, nz) },
      uTime: { value: 0 },
      uRipple: { value: maps.ripple },
    };
    const p = PLACES[place];
    this.u = {
      ...this.shared,
      uFoam: { value: maps.foam },
      uRoom: { value: maps.room },
      uBelow: { value: null },
      uBelowDepth: { value: null },
      uSize: { value: new THREE.Vector2(1, 1) },
      uShape: { value: new THREE.Vector4(p.hx, p.hz, p.corner, p.post ?? 0) },
      uOpen: { value: place === "sea" ? 1 : 0 },
      uSun: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color(1, 1, 1) },
      uAmbient: { value: new THREE.Color(0.5, 0.5, 0.5) },
      uAbsorb: { value: new THREE.Vector3(...tint.absorb) },
      uGlow: { value: new THREE.Color(tint.glow) },
      uMurk: { value: tint.murk },
      uTurn: { value: 0 },
      uRoomLight: { value: 1 },
      uNear: { value: 0.1 },
      uFar: { value: 100 },
    };
    this.mesh = new THREE.Mesh(
      sheet(water, place, dense),
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: this.u,
        transparent: true,
        depthWrite: true,
        side: THREE.DoubleSide,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.update(0);
  }

  set below(t: THREE.WebGLRenderTarget) {
    this.u.uBelow.value = t.texture;
    this.u.uBelowDepth.value = t.depthTexture;
    this.u.uSize.value.set(t.width, t.height);
  }

  light(o: {
    sun: THREE.Vector3;
    color: THREE.Color;
    ambient: THREE.Color;
    turn: number;
    room: number;
    near: number;
    far: number;
  }) {
    this.u.uSun.value.copy(o.sun);
    this.u.uSunColor.value.copy(o.color);
    this.u.uAmbient.value.copy(o.ambient);
    this.u.uTurn.value = o.turn;
    this.u.uRoomLight.value = o.room;
    this.u.uNear.value = o.near;
    this.u.uFar.value = o.far;
  }

  update(time: number) {
    const { water, data } = this;
    water.fillWalls();
    const half = THREE.DataUtils.toHalfFloat;
    const { h, bed, foam, wall } = water;
    for (let c = 0; c < water.n; c++) {
      data[c * 4] = half(h[c] + bed[c]);
      data[c * 4 + 1] = half(foam[c]);
      data[c * 4 + 2] = half(wall[c] ? 1 : h[c]);
    }
    this.heights.needsUpdate = true;
    this.shared.uTime.value = time;
  }

  /**
   * Teach a material about the water over it: rippling light on whatever is
   * under the surface, and a dark wet line just above it.
   */
  soak(
    m: THREE.MeshStandardMaterial,
    sun: THREE.Vector3,
    strength = 1,
  ): THREE.MeshStandardMaterial {
    const { shared } = this;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared, {
        uSunDir: { value: sun },
        uShine: { value: strength },
      });
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWet;")
        .replace(
          "#include <project_vertex>",
          `#include <project_vertex>
          vec4 wetAt = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
          wetAt = instanceMatrix * wetAt;
          #endif
          vWet = (modelMatrix * wetAt).xyz;`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          ${COMMON}
          uniform sampler2D uRipple;
          uniform vec3 uSunDir;
          uniform float uShine;
          varying vec3 vWet;`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          float seaTop = texture2D(uSea, seaUv(vWet.xz)).r;
          float dry = smoothstep(0.02, 0.34, vWet.y - seaTop + (texture2D(uRipple, vWet.xz * 0.4 + vWet.y * 0.3).r - 0.5) * 0.22);
          roughnessFactor = mix(min(roughnessFactor, 0.16), roughnessFactor, dry);
          diffuseColor.rgb *= mix(0.72, 1.0, dry);`,
        )
        .replace(
          "#include <lights_fragment_end>",
          `#include <lights_fragment_end>
          float under = seaTop - vWet.y;
          if (under > 0.0) {
            vec2 at = vWet.xz + uSunDir.xz / max(uSunDir.y, 0.35) * under;
            float e = ${CELL.toFixed(2)};
            float mid = texture2D(uSea, seaUv(at)).r;
            float curve = texture2D(uSea, seaUv(at + vec2(e, 0.0))).r + texture2D(uSea, seaUv(at - vec2(e, 0.0))).r
              + texture2D(uSea, seaUv(at + vec2(0.0, e))).r + texture2D(uSea, seaUv(at - vec2(0.0, e))).r - 4.0 * mid;
            // Round crests gather light, hollows spread it.
            float focus = clamp(1.0 - curve * 2.2 * min(under, 2.0), 0.35, 2.4);
            vec2 q = at * 0.17;
            float web = min(texture2D(uRipple, q + vec2(uTime * 0.017, uTime * 0.011)).b, texture2D(uRipple, q * 1.13 - vec2(uTime * 0.013, -uTime * 0.016)).b);
            float light = mix(1.0, focus * (0.62 + 2.4 * web), smoothstep(0.0, 0.5, under) * uShine);
            reflectedLight.directDiffuse *= light;
            reflectedLight.indirectDiffuse *= mix(1.0, 0.82 + 0.36 * light * 0.5, uShine);
            reflectedLight.directSpecular *= 0.15;
          }`,
        );
    };
    m.customProgramCacheKey = () => "soaked";
    return m;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.heights.dispose();
  }
}

/** A flat sheet over the water, only where there can be some. */
function sheet(water: Water, place: PlaceId, dense: number): THREE.BufferGeometry {
  const p = PLACES[place];
  const step = CELL / dense;
  const xs = Array.from({ length: water.nx * dense + 1 }, (_, i) => water.x0 + i * step);
  const zs = Array.from({ length: water.nz * dense + 1 }, (_, k) => water.z0 + k * step);
  if (place === "sea") {
    // Out to the horizon: past the grid the sheet carries on at the level of its edge.
    xs.unshift(-150, -70, -34, -18);
    xs.push(18, 34, 70, 150);
    zs.unshift(-150, -95, -60, -40, -28);
  }
  const nx = xs.length - 1;
  const nz = zs.length - 1;
  const ids = new Int32Array((nx + 1) * (nz + 1)).fill(-1);
  const pos: number[] = [];
  const index: number[] = [];
  const vertex = (i: number, k: number) => {
    const c = k * (nx + 1) + i;
    if (ids[c] < 0) {
      ids[c] = pos.length / 3;
      pos.push(xs[i], 0, zs[k]);
    }
    return ids[c];
  };
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const x = (xs[i] + xs[i + 1]) / 2;
      const z = (zs[k] + zs[k + 1]) / 2;
      if (place === "sea" ? z > p.hz - 1.6 || floor(p, x, z) > 0.8 : inside(p, x, z) < -step * 1.2)
        continue;
      const a = vertex(i, k);
      const b = vertex(i + 1, k);
      const c = vertex(i, k + 1);
      const d = vertex(i + 1, k + 1);
      index.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
}
