/**
 * What everything is made of. Solid things (hide, wood, bone, rock) share one
 * stack of tiling surfaces and mix two of them; leaves share one sheet;
 * creatures have their own skins. All feel the same air: haze lit by the sun,
 * wind, and the ripple that runs through the forest after each footfall.
 */
import * as THREE from "three";
import type { Skin } from "./assets";

const LAYERS = ["hide", "moss", "litter", "mud", "rock", "bark", "vine", "bone"];
/** How rough each surface is, driest first in the order above. */
const ROUGH = [0.82, 0.97, 0.95, 0.42, 0.85, 0.92, 0.9, 0.55];

export interface Air {
  uTime: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSunHaze: { value: THREE.Color };
  uHaze: { value: THREE.Color };
  /** Thickness, and how quickly it thins with height; the height it lies at. */
  uThick: { value: THREE.Vector3 };
  uWind: { value: THREE.Vector4 };
  /** Where the footfall's ripple is now (distance from the camera), and how strong. */
  uRipple: { value: THREE.Vector2 };
  /** The gibbon, so nothing hides it: position, and how wide to clear. */
  uApe: { value: THREE.Vector4 };
  uWet: { value: number };
}

export const newAir = (): Air => ({
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunHaze: { value: new THREE.Color(1, 0.8, 0.5) },
  uHaze: { value: new THREE.Color(0.6, 0.7, 0.75) },
  uThick: { value: new THREE.Vector3(0.008, 0.02, -10) },
  uWind: { value: new THREE.Vector4(0, 0, 0, 0.3) },
  uRipple: { value: new THREE.Vector2(-50, 0) },
  uApe: { value: new THREE.Vector4(0, 0, 0, 0) },
  uWet: { value: 0 },
});

const AIR = /* glsl */ `
uniform vec3 uSunDir; uniform vec3 uSunHaze; uniform vec3 uHaze; uniform vec3 uThick; uniform vec4 uApe; uniform float uWet;
varying vec3 vAt;
vec3 throughAir(vec3 c, vec3 at) {
  vec3 ray = at - cameraPosition;
  float far = length(ray);
  ray /= max(far, 1e-4);
  float low = exp(-max(0.0, (cameraPosition.y + at.y) * 0.5 - uThick.z) * uThick.y);
  float t = 1.0 - exp(-far * uThick.x * (0.35 + low));
  float sun = max(dot(ray, uSunDir), 0.0);
  vec3 haze = mix(uHaze, uSunHaze, pow(sun, 6.0) * 0.5 + sun * 0.06);
  return mix(c, haze, t);
}
void clearLens() {
  float open = 1.0 - smoothstep(1.5, 5.0, distance(vAt, cameraPosition));
  if (open > fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
}
// Clear a way between the eye and the gibbon, and off the lens.
void clearView() {
  vec3 d = vAt - cameraPosition;
  vec3 ape = uApe.xyz - cameraPosition;
  float to = length(ape);
  ape /= max(to, 1e-4);
  float along = dot(d, ape);
  float off = length(d - ape * along);
  float open = (1.0 - smoothstep(0.55, 1.0, off / (uApe.w * (0.35 + 0.65 * clamp(along / to, 0.0, 1.0))))) * (1.0 - smoothstep(to - 4.2, to - 2.6, along));
  open = max(open, 1.0 - smoothstep(1.2, 4.0, length(d)));
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (open > n) discard;
}
`;

const SWAY = /* glsl */ `
uniform float uTime; uniform vec4 uWind; uniform vec2 uRipple; varying vec3 vAt;
vec3 swayed(vec3 at, float k) {
  float a = uTime * (1.3 + uWind.w) + at.x * 0.35 + at.z * 0.31;
  vec3 o = vec3(sin(a), sin(a * 1.7 + 1.0) * 0.4, cos(a * 1.23)) * (0.09 + uWind.w * 0.28);
  o += uWind.xyz * (0.55 + 0.45 * sin(a * 2.3 + at.y));
  float r = distance(at.xz, cameraPosition.xz) - uRipple.x;
  o.y += uRipple.y * exp(-r * r * 0.012);
  return at + o * k;
}
`;

type Shader = THREE.WebGLProgramParametersWithUniforms;

function common(shader: Shader, air: Air, world: string, far?: number, from = 150) {
  Object.assign(shader.uniforms, air);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${SWAY}`)
    .replace("#include <project_vertex>", world);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${AIR}`)
    // Haze is laid on in linear light, before the picture is toned.
    .replace(
      "#include <opaque_fragment>",
      far === undefined
        ? "#include <opaque_fragment>\ngl_FragColor.rgb = throughAir(gl_FragColor.rgb, vAt);"
        : `#include <opaque_fragment>
if (distance(vAt, cameraPosition) < ${from.toFixed(1)}) discard;
gl_FragColor.rgb = throughAir(gl_FragColor.rgb, cameraPosition + (vAt - cameraPosition) * ${far.toFixed(3)});`,
    );
}

/** World position with instancing and sway; shadows read worldPosition too. */
const placed = (sway: string) => /* glsl */ `
vec4 wp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  wp = instanceMatrix * wp;
#endif
wp = modelMatrix * wp;
wp.xyz = swayed(wp.xyz, ${sway});
vAt = wp.xyz;
vec4 mvPosition = viewMatrix * wp;
gl_Position = projectionMatrix * mvPosition;
`;
const SHADOW_SWAY = (sway: string) => /* glsl */ `
#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || NUM_SPOT_LIGHT_COORDS > 0
  vec4 worldPosition = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    worldPosition = instanceMatrix * worldPosition;
  #endif
  worldPosition = modelMatrix * worldPosition;
  worldPosition.xyz = swayed(worldPosition.xyz, ${sway});
#endif
`;

const RELIEF = /* glsl */ `
vec3 bumped(vec3 n, vec3 eye, vec2 uv, vec2 xy) {
  vec3 q0 = dFdx(eye), q1 = dFdy(eye);
  vec2 s0 = dFdx(uv), s1 = dFdy(uv);
  vec3 a = cross(q1, n), b = cross(n, q0);
  vec3 t = b * s0.x + a * s1.x, k = b * s0.y + a * s1.y;
  float m = max(dot(t, t), dot(k, k));
  float s = m == 0.0 ? 0.0 : inversesqrt(m);
  return normalize(t * (xy.x * s) + k * (-xy.y * s) + n * sqrt(max(1.0 - dot(xy, xy), 0.05)));
}
`;

export interface Stack {
  colour: { value: THREE.Texture };
  relief: { value: THREE.Texture };
}

export function solid(
  surface: string,
  stack: Stack,
  air: Air,
  relief: boolean,
  o: {
    tint?: THREE.ColorRepresentation;
    clear?: boolean | "lens";
    double?: boolean;
    lift?: number;
  } = {},
): THREE.MeshStandardMaterial {
  const [a, b] = surface.split(".").map((x) => LAYERS.indexOf(x));
  const second = b === undefined ? a : b;
  const m = new THREE.MeshStandardMaterial({
    color: o.tint ?? 0xffffff,
    side: o.double ? THREE.DoubleSide : THREE.FrontSide,
  });
  m.onBeforeCompile = (shader) => {
    common(shader, air, placed("aLook.z"));
    shader.uniforms.uColour = stack.colour;
    shader.uniforms.uRelief = stack.relief;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec3 aLook; varying vec2 vUvs; varying vec3 vLook;",
      )
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvUvs = uv; vLook = aLook;")
      .replace("#include <worldpos_vertex>", SHADOW_SWAY("aLook.z"));
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
precision highp sampler2DArray;
uniform sampler2DArray uColour; uniform sampler2DArray uRelief; varying vec2 vUvs; varying vec3 vLook; float mixed;
${RELIEF}`,
      )
      .replace(
        "#include <map_fragment>",
        `${o.clear === false ? "" : o.clear === "lens" ? "clearLens();" : "clearView();"}
vec4 ca = texture(uColour, vec3(vUvs, ${a}.0));
vec4 cb = texture(uColour, vec3(vUvs * 1.37, ${second}.0));
mixed = clamp((vLook.y * 1.7 - 0.35 + (cb.a - ca.a) * 0.7) * 2.2, 0.0, 1.0);
diffuseColor.rgb *= mix(ca.rgb, cb.rgb, mixed) * vLook.x * vLook.x * ${(o.lift ?? 1.25).toFixed(2)};
diffuseColor.rgb *= mix(1.0, 0.55, uWet);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `float roughnessFactor = mix(${ROUGH[a].toFixed(2)}, ${ROUGH[second].toFixed(2)}, mixed);
roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.38, uWet);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        relief
          ? `vec4 ra = texture(uRelief, vec3(vUvs, ${a}.0)); vec4 rb = texture(uRelief, vec3(vUvs * 1.37, ${second}.0));
normal = bumped(normal, -vViewPosition, vUvs, (mix(vec2(ra.r, ra.a), vec2(rb.r, rb.a), mixed) * 2.0 - 1.0) * 1.25);`
          : "",
      );
  };
  m.customProgramCacheKey = () => `solid ${a} ${second} ${relief} ${o.clear} ${o.lift}`;
  return m;
}

/** Leaves: cut out, lit through from behind, moved by everything. */
export function leafy(
  sheet: THREE.Texture,
  air: Air,
  tint: THREE.ColorRepresentation = 0xffffff,
  far?: number,
) {
  const m = new THREE.MeshStandardMaterial({
    map: sheet,
    color: tint,
    side: THREE.DoubleSide,
    alphaTest: 0.38,
    roughness: 0.9,
    envMapIntensity: 0.75,
  });
  m.onBeforeCompile = (shader) => {
    common(shader, air, placed("aLook.z"), far, 215);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aLook; varying vec3 vLook;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvLook = aLook;")
      .replace("#include <worldpos_vertex>", SHADOW_SWAY("aLook.z"));
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLook;")
      .replace(
        "#include <map_fragment>",
        "clearView();\n#include <map_fragment>\ndiffuseColor.rgb *= vLook.x * mix(1.0, 0.7, uWet);",
      )
      // Both faces take the light the bunch would.
      .replace(
        "#include <normal_fragment_begin>",
        "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;",
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
  float through = pow(max(dot(-normalize(vViewPosition), directionalLights[0].direction), 0.0), 3.0) * 0.9 + 0.12;
  reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.15, 1.2, 0.5) * directionalLights[0].color * through * 0.22 * vLook.x;
#endif`,
      );
  };
  m.customProgramCacheKey = () => `leafy ${far}`;
  return m;
}

/** A creature's own skin, or the hair on it. tint colours what its map marks as coat. */
export function skinned(
  skin: Skin,
  air: Air,
  o: { tint?: THREE.ColorRepresentation; fur?: boolean; relief?: boolean; far?: number } = {},
) {
  const m = new THREE.MeshStandardMaterial({
    map: skin.colour,
    side: o.fur ? THREE.DoubleSide : THREE.FrontSide,
  });
  const tint = { value: new THREE.Color(o.tint ?? 0xffffff) };
  m.userData.tint = tint;
  m.onBeforeCompile = (shader) => {
    common(
      shader,
      air,
      `vec4 mvPosition = vec4(transformed, 1.0);
vAt = (modelMatrix * mvPosition).xyz; mvPosition = modelViewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;`,
      o.far,
    );
    shader.uniforms.uTint = tint;
    shader.uniforms.uSkinRelief = { value: skin.relief };
    shader.uniforms.uSkinWet = { value: skin.wet };
    if (o.fur) {
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute vec4 color; varying float vTip;",
        )
        .replace("#include <uv_vertex>", "#include <uv_vertex>\nvTip = color.r;");
    }
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform vec3 uTint; uniform sampler2D uSkinRelief; uniform sampler2D uSkinWet; ${o.fur ? "varying float vTip;" : ""}
${RELIEF}`,
      )
      .replace(
        "#include <map_fragment>",
        `vec4 skin = texture2D(map, vMapUv);
diffuseColor.rgb *= skin.rgb * mix(vec3(1.0), uTint, skin.a) ${o.fur ? "* (0.62 + 0.5 * vTip * vTip)" : ""};`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        o.fur
          ? "float roughnessFactor = 0.78;"
          : "float roughnessFactor = max(texture2D(uSkinWet, vMapUv).g, 0.06);",
      )
      .replace(
        "#include <normal_fragment_begin>",
        o.fur
          ? "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;"
          : "#include <normal_fragment_begin>",
      )
      .replace(
        "#include <normal_fragment_maps>",
        o.fur || o.relief === false
          ? ""
          : `vec4 r = texture2D(uSkinRelief, vMapUv);
normal = bumped(normal, -vViewPosition, vMapUv, vec2(r.r, r.a) * 2.0 - 1.0);`,
      )
      .replace(
        "#include <lights_fragment_end>",
        // Sun caught in the edge of the coat.
        `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
  float rim = pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 3.0) * max(dot(-normalize(vViewPosition), directionalLights[0].direction) * 0.5 + 0.5, 0.0);
  reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * rim * ${o.fur ? "0.1" : "0.06"} * skin.a;
#endif`,
      );
  };
  m.customProgramCacheKey = () => `skin ${o.fur} ${o.relief} ${o.far}`;
  return m;
}

/** Smooth ripe things: figs, sun figs, mushroom caps. */
export function ripe(kind: "fig" | "sun" | "glow", air: Air) {
  const m = new THREE.MeshPhysicalMaterial(
    kind === "fig"
      ? { color: 0x8c2f3d, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.4 }
      : kind === "sun"
        ? {
            color: 0xe8a21c,
            roughness: 0.3,
            clearcoat: 0.6,
            emissive: 0xb85c00,
            emissiveIntensity: 0.55,
          }
        : { color: 0x5b4c40, roughness: 0.5, emissive: 0x18c79c, emissiveIntensity: 1 },
  );
  m.onBeforeCompile = (shader) => {
    common(shader, air, placed("0.0"));
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec3 aLook; varying vec3 vLook; varying vec2 vUvs;",
      )
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvLook = aLook; vUvs = uv;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLook; varying vec2 vUvs;")
      .replace(
        "#include <map_fragment>",
        kind === "glow"
          ? "diffuseColor.rgb *= vLook.x; float gill = vLook.y;"
          : `float freckle = fract(sin(dot(floor(vUvs * vec2(38.0, 26.0)), vec2(12.98, 78.2))) * 43758.5);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${kind === "fig" ? "vec3(0.45, 0.5, 0.42)" : "vec3(1.1, 0.7, 0.3)"}, smoothstep(0.35, 0.95, vUvs.y));
diffuseColor.rgb *= vLook.x * (0.9 + 0.3 * step(0.86, freckle)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.38, 0.12), smoothstep(0.2, 0.0, vUvs.y));`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        kind === "glow" ? "totalEmissiveRadiance *= (0.12 + gill * gill * 1.9);" : "",
      );
  };
  m.customProgramCacheKey = () => kind;
  return m;
}
