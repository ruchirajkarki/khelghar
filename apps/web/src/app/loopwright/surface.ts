/**
 * The one material nearly everything wears: scanned surfaces in a stack, each
 * vertex saying which layer it is made of, its tint, how open it is to the sky
 * and whether it glows. One material means scenery can be merged and drawn in
 * a handful of calls.
 */
import * as THREE from "three";

export interface SurfaceShared {
  uSurf: THREE.IUniform<THREE.Texture | null>;
  uRelief: THREE.IUniform<THREE.Texture | null>;
  /** How lit the lamps and windows are. */
  uLamps: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
}

export const shared = (): SurfaceShared => ({
  uSurf: { value: null },
  uRelief: { value: null },
  uLamps: { value: 0 },
  uTime: { value: 0 },
});

type Kind = "plain" | "ground" | "bend" | "leg";

const VERT_HEAD: Record<Kind, string> = {
  plain: "",
  ground: "",
  // One metre (or more) of track, bent between two frames.
  bend: /* glsl */ `
attribute vec3 iA; attribute vec3 iB; attribute vec3 iFa; attribute vec3 iFb;
attribute vec3 iUa; attribute vec3 iUb; attribute vec2 iInfo;
uniform vec2 uSkip; uniform float uCalm; uniform vec3 uCoat; uniform float uTime;
void bendTo(vec3 p, out vec3 at, out mat3 turn) {
  float t = -p.z;
  float L = distance(iA, iB);
  float t2 = t * t, t3 = t2 * t;
  vec3 c = (2.0*t3-3.0*t2+1.0)*iA + (t3-2.0*t2+t)*L*iFa + (3.0*t2-2.0*t3)*iB + (t3-t2)*L*iFb;
  vec3 f = normalize(mix(iFa, iFb, t));
  vec3 u = normalize(mix(iUa, iUb, t));
  u = normalize(u - f * dot(u, f));
  vec3 r = cross(f, u);
  // Pieces fly up from below and knock into place.
  float age = clamp((uTime - iInfo.x) / 0.34, 0.0, 1.0);
  float in1 = 1.0 - pow(1.0 - min(age * 1.35, 1.0), 3.0);
  float knock = sin(clamp((age - 0.74) / 0.26, 0.0, 1.0) * 3.1416) * 0.05;
  float side = fract(iInfo.y * 0.5) < 0.25 ? -1.0 : 1.0;
  float open = (1.0 - in1) * (1.0 - uCalm);
  float a = open * 1.5 * side;
  float ca = cos(a), sa = sin(a);
  vec3 u2 = u * ca + r * sa;
  vec3 r2 = r * ca - u * sa;
  c += (u * (-2.6) + r * side * 1.6) * open - u * knock * (1.0 - uCalm);
  float grow = mix(0.25, 1.0, in1);
  at = c + (r2 * p.x + u2 * p.y) * grow;
  turn = mat3(r2, u2, -f);
}`,
  leg: /* glsl */ `
attribute vec3 iA; attribute vec3 iB; attribute vec2 iInfo;
uniform float uCalm; uniform vec3 uCoat; uniform float uTime;
void legTo(vec3 p, out vec3 at, out mat3 turn) {
  vec3 d = iB - iA;
  float L = length(d);
  vec3 u = d / max(L, 0.001);
  vec3 s = normalize(abs(u.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : cross(u, vec3(0.0, 1.0, 0.0)));
  vec3 r = cross(u, s);
  float age = clamp((uTime - iInfo.x) / 0.4, 0.0, 1.0);
  float in1 = mix(1.0 - pow(1.0 - age, 3.0), 1.0, uCalm);
  at = iB - u * (1.0 - p.y) * L * in1 + (s * p.x + r * p.z) * step(0.001, age + uCalm);
  turn = mat3(s, u, r);
}`,
};

const HEAD = /* glsl */ `
attribute vec4 aTint; attribute vec4 aMat;
varying vec4 vTint; varying vec4 vMat; varying vec2 vTile; flat varying vec2 vLayer;
`;

const FRAG_HEAD = /* glsl */ `
uniform sampler2DArray uSurf; uniform sampler2DArray uRelief; uniform float uLamps;
varying vec4 vTint; varying vec4 vMat; varying vec2 vTile; flat varying vec2 vLayer;
`;

/** Make a material read the shared surfaces. */
export function surfaceMaterial(
  u: SurfaceShared,
  kind: Kind = "plain",
  relief = true,
  extra: Record<string, THREE.IUniform> = {},
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 });
  m.defines = {
    ...m.defines,
    ...(relief ? { WITH_RELIEF: "" } : {}),
    ...(kind === "ground" ? { GROUND: "" } : {}),
  };
  m.customProgramCacheKey = () => `surface-${kind}-${relief}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, extra);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\n${HEAD}${VERT_HEAD[kind]}`)
      .replace(
        "#include <beginnormal_vertex>",
        kind === "plain" || kind === "ground"
          ? "#include <beginnormal_vertex>"
          : `vec3 atSpot; mat3 turnBy; ${kind === "bend" ? "bendTo" : "legTo"}(position, atSpot, turnBy);
             vec3 objectNormal = normalize(turnBy * normal);`,
      )
      .replace(
        "#include <begin_vertex>",
        `${
          kind === "bend"
            ? `vec3 transformed = atSpot;
               if (iInfo.y >= uSkip.x && iInfo.y < uSkip.y) transformed = vec3(0.0, -9999.0, 0.0);`
            : kind === "leg"
              ? "vec3 transformed = atSpot;"
              : "vec3 transformed = vec3(position);"
        }
        vTint = aTint; vMat = aMat; vTile = uv; vLayer = aMat.xy;
        ${kind === "leg" ? "vTile.y *= distance(iA, iB);" : ""}
        ${kind === "bend" || kind === "leg" ? "vTint.rgb = mix(vTint.rgb, vTint.rgb * uCoat, step(0.7, aTint.r));" : ""}`,
      );
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAG_HEAD}`)
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        #ifdef GROUND
          // Two surfaces, mixed where one is higher than the other.
          vec4 ga = texture(uSurf, vec3(vTile, floor(vLayer.x + 0.5)));
          vec4 gb = texture(uSurf, vec3(vTile * 0.83 + 0.31, floor(vLayer.y + 0.5)));
          float ha = dot(ga.rgb, vec3(0.6)), hb = dot(gb.rgb, vec3(0.6));
          float m2 = vMat.z / 255.0;
          float k = clamp((m2 - 0.5) * 2.6 + 0.5 + (hb - ha) * 1.6 * (1.0 - abs(2.0 * m2 - 1.0)), 0.0, 1.0);
          vec4 skin = mix(ga, gb, k);
          // Break up the repeat with a much larger look at the same picture.
          vec4 wide = texture(uSurf, vec3(vTile * 0.071, floor(vLayer.x + 0.5)));
          skin.rgb *= 0.55 + 0.45 * dot(wide.rgb, vec3(1.0)) / 0.66;
          float metalHere = 0.0; float glow = 0.0;
        #else
          vec4 skin = texture(uSurf, vec3(vTile, floor(vLayer.x + 0.5)));
          float metalHere = vMat.y / 255.0; float glow = vMat.z / 50.0;
        #endif
        vec3 tint = vTint.rgb * vTint.rgb * (0.305306 * vTint.rgb + 0.682171) + 0.012522878 * vTint.rgb;
        diffuseColor.rgb = tint * skin.rgb / 0.22;`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        "float roughnessFactor = clamp(skin.a, 0.05, 1.0);",
      )
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = metalHere;")
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `
        #ifdef WITH_RELIEF
          vec4 rel = texture(uRelief, vec3(vTile, floor(vLayer.x + 0.5)));
          #ifdef GROUND
            rel = mix(rel, texture(uRelief, vec3(vTile * 0.83 + 0.31, floor(vLayer.y + 0.5))), k);
          #endif
          vec2 bump = vec2(rel.g, rel.a) * 2.0 - 1.0;
          vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
          vec2 s0 = dFdx(vTile), s1 = dFdy(vTile);
          vec3 c1 = cross(q1, normal), c0 = cross(normal, q0);
          vec3 tg = c1 * s0.x + c0 * s1.x, bt = c1 * s0.y + c0 * s1.y;
          float dt = max(dot(tg, tg), dot(bt, bt));
          float sc = dt == 0.0 ? 0.0 : inversesqrt(dt);
          normal = normalize(tg * (bump.x * sc) + bt * (bump.y * sc) + normal);
        #endif`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        "totalEmissiveRadiance += diffuseColor.rgb * glow * uLamps * 3.2; diffuseColor.rgb *= 1.0 - 0.8 * step(0.01, glow) * min(uLamps, 1.0);",
      )
      .replace(
        "#include <aomap_fragment>",
        /* glsl */ `
        float open = vTint.a;
        reflectedLight.indirectDiffuse *= open;
        reflectedLight.indirectSpecular *= open;
        reflectedLight.directDiffuse *= 0.55 + 0.45 * open;`,
      );
  };
  return m;
}

/** The same bends for the shadow the rails throw. */
export function shadowMaterial(
  u: SurfaceShared,
  kind: "bend" | "leg",
  extra: Record<string, THREE.IUniform>,
): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.customProgramCacheKey = () => `surface-shadow-${kind}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, extra);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\n${VERT_HEAD[kind]}`)
      .replace(
        "#include <begin_vertex>",
        `vec3 atSpot; mat3 turnBy; ${kind === "bend" ? "bendTo" : "legTo"}(position, atSpot, turnBy);
         vec3 transformed = atSpot;`,
      );
  };
  return m;
}
