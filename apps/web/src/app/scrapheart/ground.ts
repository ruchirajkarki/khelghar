/** Floors, sky, the sea, molten iron and moving belts: the parts of a place that aren't models. */
import * as THREE from "three";
import type { Mood } from "./layouts";

/** Scanned ground, laid twice at different sizes so it never looks tiled, with puddles where it's wet. */
export function groundMaterial(colour: THREE.Texture, normal: THREE.Texture, mood: Mood) {
  const m = new THREE.MeshStandardMaterial({
    map: colour,
    normalMap: normal,
    color: mood.groundTint,
    roughness: 1,
    metalness: mood.ground === "plate" ? 0.55 : 0,
  });
  m.normalScale.set(1.1, 1.1);
  const shift = { value: 0 };
  m.userData.shift = shift;
  m.onBeforeCompile = (s) => {
    s.uniforms.uWet = { value: mood.wet };
    s.uniforms.uTile = { value: 1 / mood.tile };
    s.uniforms.uShift = shift;
    s.vertexShader = s.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec2 vFloor;\nuniform float uShift;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvFloor = ( modelMatrix * vec4( position, 1.0 ) ).xz + vec2( 0.0, uShift );",
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec2 vFloor;\nuniform float uWet;\nuniform float uTile;\nfloat gPool;",
      )
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        vec2 g1 = vFloor * uTile;
        vec2 g2 = mat2( 0.8, 0.6, -0.6, 0.8 ) * vFloor * uTile * 0.23;
        vec3 near = texture2D( map, g1 ).rgb;
        vec3 wide = texture2D( map, g2 ).rgb;
        float w = dot( wide, vec3( 0.33 ) );
        float patchy = texture2D( map, vFloor * uTile * 0.045 + 0.3 ).g;
        vec3 earth = near * ( 0.55 + 1.15 * w / max( 0.12, patchy * 0.5 + 0.18 ) * 0.62 );
        gPool = smoothstep( 1.0 - uWet * 0.85, 1.12 - uWet * 0.85, 1.0 - patchy * 1.1 + ( 0.5 - w ) * 0.5 );
        diffuseColor.rgb *= mix( earth, earth * 0.42, gPool );`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        "float roughnessFactor = mix( 0.93, 0.07, gPool );",
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `
        vec3 bump = texture2D( normalMap, g1 ).xyz * 2.0 - 1.0;
        bump.xy *= normalScale * ( 1.0 - gPool * 0.93 );
        normal = normalize( ( viewMatrix * vec4( normalize( vec3( bump.x, bump.z, -bump.y ) ), 0.0 ) ).xyz );`,
      );
  };
  m.customProgramCacheKey = () => "scrap-ground";
  return m;
}

/** Soft dark spots under things when there are no real shadows. */
export function blobTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const f = g.createRadialGradient(32, 32, 4, 32, 32, 31);
  f.addColorStop(0, "rgba(0,0,0,0.75)");
  f.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = f;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function beltMaterial(speed: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#1c1b1c";
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${90 + Math.random() * 60},${80 + Math.random() * 40},${70},${Math.random() * 0.12})`;
    g.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 6, 1);
  }
  g.strokeStyle = "#343133";
  g.lineWidth = 7;
  for (let k = -1; k < 3; k++) {
    g.beginPath();
    g.moveTo(k * 64, 0);
    g.lineTo(k * 64 + 34 * Math.sign(speed), 64);
    g.lineTo(k * 64, 128);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.75 });
}

/** Iron that has just been poured: bright veins between cooling skin. */
export function moltenMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uFlow: { value: 0 }, uWarn: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vAt;
      varying vec2 vUv2;
      void main() {
        vAt = ( modelMatrix * vec4( position, 1.0 ) ).xz;
        vUv2 = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uFlow, uWarn;
      varying vec2 vAt;
      varying vec2 vUv2;
      float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5 ); }
      float noise( vec2 p ) {
        vec2 i = floor( p ), f = fract( p );
        f = f * f * ( 3.0 - 2.0 * f );
        return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y );
      }
      void main() {
        vec2 p = vAt * vec2( 1.3, 0.7 ) - vec2( 0.0, uTime * 1.6 );
        float n = noise( p ) * 0.6 + noise( p * 2.7 + 4.0 ) * 0.3 + noise( p * 6.0 ) * 0.1;
        float side = 1.0 - smoothstep( 0.34, 0.5, abs( vUv2.x - 0.5 ) + ( n - 0.5 ) * 0.12 );
        float front = smoothstep( 0.0, 0.05, uFlow * 1.15 - ( 1.0 - vUv2.y ) );
        float vein = 1.0 - smoothstep( 0.0, 0.17, abs( n - 0.5 ) );
        vec3 hot = mix( vec3( 1.0, 0.22, 0.02 ), vec3( 1.0, 0.78, 0.28 ), vein ) * ( 1.1 + vein );
        hot *= 1.0 - 0.55 * smoothstep( 0.55, 0.75, n );
        float glow = uWarn * ( 0.35 + 0.25 * sin( uTime * 14.0 ) ) * side;
        float a = max( side * front, glow * 0.7 );
        vec3 c = mix( vec3( 1.0, 0.25, 0.05 ), hot, front );
        gl_FragColor = vec4( c * 1.35, a );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Grey water with a broken white edge where it runs up the sand. */
export function seaMaterial() {
  const m = new THREE.MeshStandardMaterial({
    color: 0x33474c,
    roughness: 0.12,
    metalness: 0,
    transparent: true,
  });
  const u = { uTime: { value: 0 }, uEdge: { value: 20 } };
  m.userData.uniforms = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSea;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvSea = ( modelMatrix * vec4( position, 1.0 ) ).xyz;",
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        varying vec3 vSea;
        uniform float uTime, uEdge;
        float h2( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5 ); }
        float n2( vec2 p ) {
          vec2 i = floor( p ), f = fract( p );
          f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( h2( i ), h2( i + vec2( 1, 0 ) ), f.x ), mix( h2( i + vec2( 0, 1 ) ), h2( i + vec2( 1, 1 ) ), f.x ), f.y );
        }
        float swell( vec2 p ) { return n2( p * 0.5 + uTime * vec2( 0.2, -0.5 ) ) + 0.5 * n2( p * 1.4 - uTime * vec2( 0.4, 0.7 ) ) + 0.22 * n2( p * 3.6 + uTime ); }`,
      )
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        float in_ = vSea.z - uEdge - ( n2( vec2( vSea.x * 0.7, uTime * 0.3 ) ) - 0.5 ) * 2.2;
        float lace = n2( vSea.xz * 2.6 + uTime * 0.4 ) * 0.6 + n2( vSea.xz * 6.5 - uTime * 0.6 ) * 0.4;
        float foam = smoothstep( 0.45, 0.62, lace + 0.55 * exp( -max( 0.0, in_ ) * 0.9 ) ) * exp( -max( 0.0, in_ ) * 0.28 );
        foam = max( foam, 1.0 - smoothstep( 0.0, 0.35, abs( in_ - 0.15 ) ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.86, 0.9, 0.9 ), foam );
        diffuseColor.a = smoothstep( 0.0, 0.2, in_ ) * mix( 0.55, 0.93, smoothstep( 0.0, 6.0, in_ ) );
        diffuseColor.a = max( diffuseColor.a, foam * smoothstep( -0.1, 0.1, in_ ) );`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `
        float e = 0.12;
        float s0 = swell( vSea.xz );
        vec3 wn = normalize( vec3( s0 - swell( vSea.xz + vec2( e, 0.0 ) ), e * 3.2, s0 - swell( vSea.xz + vec2( 0.0, e ) ) ) );
        normal = normalize( ( viewMatrix * vec4( wn, 0.0 ) ).xyz );`,
      );
  };
  m.customProgramCacheKey = () => "scrap-sea";
  return m;
}
