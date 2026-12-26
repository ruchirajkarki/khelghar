/**
 * How a picture is put together. The world is drawn first, with its depth; the
 * clouds are marched over that at a fraction of the size; then both are laid
 * together with the grade and the wet on the lens. The low level skips all of
 * this and draws straight to the screen.
 */
import * as THREE from "three";

const LAY = /* glsl */ `
uniform sampler2D uWorld, uClouds, uGrain;
uniform vec4 uLens; // wet, inside, flash, vignette
uniform vec2 uPart;
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 uv = vUv;
  // Drops running back over the lens after a cloud.
  if (uLens.x > .01) {
    vec2 g = uv * vec2(9., 9. * uPart.y / uPart.x) + vec2(0., uTime * .35);
    vec2 c = floor(g), f = fract(g) - .5;
    float r = fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5);
    vec2 o = f - (vec2(r, fract(r * 57.)) - .5) * .6;
    o.y *= .7;
    float d = smoothstep(.16 * r + .03, 0., length(o)) * step(.55, r) * uLens.x;
    uv -= o * d * .35;
  }
  vec3 c = texture2D(uWorld, uv).rgb;
  // Four taps, half a step apart, hide the coarse grain of the clouds.
  vec2 s = uPart * .55;
  vec4 k = (texture2D(uClouds, uv + vec2(s.x, s.y * .4)) + texture2D(uClouds, uv + vec2(-s.x, -s.y * .4))
          + texture2D(uClouds, uv + vec2(-s.x * .4, s.y)) + texture2D(uClouds, uv + vec2(s.x * .4, -s.y))) * .25;
  c = c * (1. - k.a) + k.rgb;
  vec2 v = (vUv - .5) * vec2(1., .9);
  c *= 1. - uLens.w * smoothstep(.25, .9, dot(v, v) * 1.7);
  c += uLens.z;
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5) - .5) / 255.;
}`;

export class Frame {
  readonly world: THREE.WebGLRenderTarget;
  readonly clouds: THREE.WebGLRenderTarget;
  readonly lens = { value: new THREE.Vector4(0, 0, 0, 0.34) };
  private readonly quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly flat = new THREE.Scene();
  private readonly eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly part = { value: new THREE.Vector2() };
  private readonly time = { value: 0 };

  constructor(
    grain: THREE.Texture,
    /** Cloud pixels per picture pixel, along one side. */
    private share: number,
    samples: number,
  ) {
    const how = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    };
    this.world = new THREE.WebGLRenderTarget(4, 4, { ...how, samples });
    this.world.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.clouds = new THREE.WebGLRenderTarget(4, 4, { ...how, depthBuffer: false });
    this.quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: {
          uWorld: { value: this.world.texture },
          uClouds: { value: this.clouds.texture },
          uGrain: { value: grain },
          uLens: this.lens,
          uPart: this.part,
          uTime: this.time,
        },
        vertexShader:
          "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
        fragmentShader: LAY,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.quad.frustumCulled = false;
    this.flat.add(this.quad);
  }

  size(w: number, h: number) {
    this.world.setSize(w, h);
    const cw = Math.max(2, Math.round(w * this.share));
    const ch = Math.max(2, Math.round(h * this.share));
    this.clouds.setSize(cw, ch);
    this.part.value.set(1 / cw, 1 / ch);
  }

  draw(
    r: THREE.WebGLRenderer,
    scene: THREE.Scene,
    sky: THREE.Scene,
    cam: THREE.Camera,
    time: number,
  ) {
    this.time.value = time % 100;
    r.setRenderTarget(this.world);
    r.clear();
    r.render(scene, cam);
    r.setRenderTarget(this.clouds);
    r.setClearColor(0, 0);
    r.clear();
    r.render(sky, cam);
    r.setRenderTarget(null);
    r.render(this.flat, this.eye);
  }

  dispose() {
    this.world.depthTexture?.dispose();
    this.world.dispose();
    this.clouds.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}
