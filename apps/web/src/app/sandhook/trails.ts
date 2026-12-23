/**
 * What gets written in the sand: the board's line, the furrow a beast ploughs,
 * the mound that runs ahead of one swimming underneath. A square map that
 * follows you about, wrapping round on itself, so nothing is ever copied.
 * Red is height in metres, green how freshly the sand was turned over.
 */
import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DynamicDrawUsage,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NearestFilter,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  SrcAlphaFactor,
  UnsignedByteType,
  type WebGLRenderer,
  WebGLRenderTarget,
  ZeroFactor,
} from "three";

/** Metres across. */
export const SPAN = 160;
const MOST = 220;

export class Trails {
  readonly target: WebGLRenderTarget;
  private scene = new Scene();
  private camera = new OrthographicCamera(0, SPAN, SPAN, 0, -1, 1);
  private geo = new BufferGeometry();
  private at = new Float32Array(MOST * 4 * 2);
  /** Across (-1..1), centre height, edge height, how churned. */
  private how = new Float32Array(MOST * 4 * 4);
  private n = 0;
  private material: ShaderMaterial;
  private wipe: ShaderMaterial;
  private mesh: Mesh;
  private cx = Number.NaN;
  private cz = Number.NaN;
  private since = 0;

  constructor(renderer: WebGLRenderer, side: number) {
    const float =
      renderer.extensions.has("EXT_color_buffer_float") ||
      renderer.extensions.has("EXT_color_buffer_half_float");
    this.target = new WebGLRenderTarget(side, side, {
      type: float ? HalfFloatType : UnsignedByteType,
      format: RGBAFormat,
      depthBuffer: false,
      magFilter: float || !float ? LinearFilter : NearestFilter,
      minFilter: LinearFilter,
      wrapS: RepeatWrapping,
      wrapT: RepeatWrapping,
      generateMipmaps: false,
    });
    this.geo.setAttribute("position", new BufferAttribute(new Float32Array(MOST * 4 * 3), 3));
    const at = new BufferAttribute(this.at, 2);
    const how = new BufferAttribute(this.how, 4);
    at.setUsage(DynamicDrawUsage);
    how.setUsage(DynamicDrawUsage);
    this.geo.setAttribute("aAt", at);
    this.geo.setAttribute("aHow", how);
    const index: number[] = [];
    for (let i = 0; i < MOST; i++)
      index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    this.geo.setIndex(index);
    this.material = new ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      side: 2,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: SrcAlphaFactor,
      blendDst: OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `attribute vec2 aAt; attribute vec4 aHow; varying vec4 vHow;
        void main(){ vHow = aHow; gl_Position = projectionMatrix * viewMatrix * vec4(aAt, 0.0, 1.0); }`,
      // A rounded trough with a rim thrown up either side; or a mound, if the middle is up.
      fragmentShader: /* glsl */ `varying vec4 vHow;
        void main(){ float a = abs(vHow.x); float mid = 1.0 - smoothstep(0.0, 0.62, a);
          float rim = smoothstep(0.42, 0.7, a) * (1.0 - smoothstep(0.7, 1.0, a));
          float h = vHow.y * mid + vHow.z * rim;
          gl_FragColor = vec4(h, vHow.w, 0.0, (1.0 - smoothstep(0.78, 1.0, a)) * min(1.0, abs(vHow.y) * 40.0)); }`,
    });
    this.wipe = new ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      side: 2,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: ZeroFactor,
      blendDst: SrcAlphaFactor,
      uniforms: { uKeep: { value: 0 } },
      vertexShader: this.material.vertexShader,
      fragmentShader: /* glsl */ `uniform float uKeep; varying vec4 vHow; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, uKeep); }`,
    });
    this.mesh = new Mesh(this.geo, this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    void OneFactor;
  }

  /** A strip from (x0,z0) to (x1,z1), `half` wide to each side of its middle. */
  stamp(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    half: number,
    mid: number,
    rim: number,
    churn: number,
    tilt = 0,
  ) {
    let dx = x1 - x0;
    let dz = z1 - z0;
    const l = Math.hypot(dx, dz);
    if (l < 1e-4 || l > 40) return;
    dx /= l;
    dz /= l;
    const nx = -dz * half;
    const nz = dx * half;
    const ox = Math.floor((x0 + x1) / 2 / SPAN) * SPAN;
    const oz = Math.floor((z0 + z1) / 2 / SPAN) * SPAN;
    const cx = (x0 + x1) / 2 - ox;
    const cz = (z0 + z1) / 2 - oz;
    const reach = half + l;
    // Once more on the far side if it hangs over an edge of the map.
    for (let i = cx + reach > SPAN ? -1 : 0; i <= (cx - reach < 0 ? 1 : 0); i++) {
      for (let j = cz + reach > SPAN ? -1 : 0; j <= (cz - reach < 0 ? 1 : 0); j++) {
        if (this.n >= MOST) return;
        const a = i * SPAN - ox;
        const b = j * SPAN - oz;
        const k = this.n * 8;
        // A little long, so strips join.
        const ex = dx * 0.12;
        const ez = dz * 0.12;
        this.at.set(
          [
            x0 - nx - ex + a,
            z0 - nz - ez + b,
            x0 + nx - ex + a,
            z0 + nz - ez + b,
            x1 - nx + ex + a,
            z1 - nz + ez + b,
            x1 + nx + ex + a,
            z1 + nz + ez + b,
          ],
          k,
        );
        const lo = rim * (1 - tilt);
        const hi = rim * (1 + tilt);
        this.how.set(
          [-1, mid, lo, churn, 1, mid, hi, churn, -1, mid, lo, churn, 1, mid, hi, churn],
          this.n * 16,
        );
        this.n++;
      }
    }
  }

  /** Move the map to be round (x, z), write the new marks, and let old ones soften. */
  step(renderer: WebGLRenderer, x: number, z: number, dt: number) {
    const was = renderer.getRenderTarget();
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.target);
    const cell = 2;
    const nx = Math.round(x / cell) * cell;
    const nz = Math.round(z / cell) * cell;
    if (
      Number.isNaN(this.cx) ||
      Math.abs(nx - this.cx) > SPAN / 2 ||
      Math.abs(nz - this.cz) > SPAN / 2
    ) {
      renderer.setClearColor(0, 0);
      renderer.clear(true, false, false);
    } else {
      // Rub out the strips that have just come round.
      if (nx !== this.cx)
        this.rub(
          renderer,
          Math.min(nx, this.cx) + SPAN / 2,
          Math.max(nx, this.cx) + SPAN / 2,
          nz - SPAN / 2,
          nz + SPAN / 2,
          0,
        );
      if (nz !== this.cz)
        this.rub(
          renderer,
          nx - SPAN / 2,
          nx + SPAN / 2,
          Math.min(nz, this.cz) + SPAN / 2,
          Math.max(nz, this.cz) + SPAN / 2,
          0,
        );
    }
    this.cx = nx;
    this.cz = nz;
    this.since += dt;
    if (this.since > 0.5) {
      this.since = 0;
      this.rub(renderer, 0, SPAN, 0, SPAN, 0.988);
    }
    if (this.n) this.flush(renderer, this.material);
    renderer.setRenderTarget(was);
    renderer.autoClear = auto;
  }

  private rub(
    renderer: WebGLRenderer,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    keep: number,
  ) {
    const kept = this.n;
    const at = this.at.slice(0, 64);
    // Borrow the front of the buffer for up to four pieces.
    let n = 0;
    const ox = Math.floor(x0 / SPAN) * SPAN;
    const oz = Math.floor(z0 / SPAN) * SPAN;
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 2; j++) {
        const a = -ox - i * SPAN;
        const b = -oz - j * SPAN;
        this.at.set([x0 + a, z0 + b, x1 + a, z0 + b, x0 + a, z1 + b, x1 + a, z1 + b], n * 8);
        n++;
      }
    }
    this.n = n;
    this.wipe.uniforms.uKeep.value = keep;
    this.flush(renderer, this.wipe);
    this.at.set(at);
    this.n = kept;
  }

  private flush(renderer: WebGLRenderer, material: ShaderMaterial) {
    (this.geo.attributes.aAt as BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aHow as BufferAttribute).needsUpdate = true;
    this.geo.setDrawRange(0, this.n * 6);
    this.mesh.material = material;
    renderer.render(this.scene, this.camera);
    this.n = 0;
  }

  /** The context was lost: start clean. */
  forget() {
    this.cx = Number.NaN;
  }

  dispose() {
    this.target.dispose();
    this.geo.dispose();
    this.material.dispose();
    this.wipe.dispose();
  }
}
