/** Sparks, dust, smoke, glows and the filings that stream along the magnet's pull. One pool, two draw calls. */
import type { V3 } from "@khelghar/scrapheart";
import * as THREE from "three";

interface Mote {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  span: number;
  size: number;
  grow: number;
  r: number;
  g: number;
  b: number;
  a: number;
  drag: number;
  fall: number;
  /** Stretched along its flight. */
  streak: number;
  turn: number;
  bounce: boolean;
}

const VERT = /* glsl */ `
  attribute vec4 aAt;
  attribute vec4 aTint;
  attribute vec4 aGo;
  varying vec2 vUv2;
  varying vec4 vTint;
  varying float vSeed;
  #include <fog_pars_vertex>
  void main() {
    vUv2 = uv;
    vTint = aTint;
    vSeed = aGo.w;
    vec4 mvPosition = viewMatrix * vec4( aAt.xyz, 1.0 );
    vec3 go = ( viewMatrix * vec4( aGo.xyz, 0.0 ) ).xyz;
    float l = length( go.xy );
    vec2 corner = position.xy * aAt.w;
    if ( l > 0.0001 ) {
      vec2 d = go.xy / l;
      corner = vec2( corner.x * d.y + corner.y * d.x * ( 1.0 + l / aAt.w ), -corner.x * d.x + corner.y * d.y * ( 1.0 + l / aAt.w ) );
    } else {
      float c = cos( aGo.w ), s = sin( aGo.w );
      corner = mat2( c, s, -s, c ) * corner;
    }
    mvPosition.xy += corner;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const FRAG = (soft: boolean) => /* glsl */ `
  varying vec2 vUv2;
  varying vec4 vTint;
  varying float vSeed;
  uniform sampler2D uPuff;
  #include <fog_pars_fragment>
  void main() {
    vec2 p = vUv2 * 2.0 - 1.0;
    float d = dot( p, p );
    if ( d > 1.0 ) discard;
    ${
      soft
        ? "float n = texture2D( uPuff, vUv2 * 0.5 + fract( vSeed * vec2( 0.37, 0.71 ) ) ).r; float a = ( 1.0 - d ) * smoothstep( 0.18, 0.75, n + 0.35 * ( 1.0 - d ) );"
        : "float a = exp( -d * 5.5 ) - 0.004;"
    }
    gl_FragColor = vec4( vTint.rgb, vTint.a * a );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

function puff() {
  // Billowing noise, a few octaves deep.
  const n = 128;
  const data = new Uint8Array(n * n);
  const grids = [4, 8, 16, 32].map((k) => ({
    k,
    v: Float32Array.from({ length: k * k }, () => Math.random()),
  }));
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let s = 0;
      let w = 0.55;
      for (const { k, v } of grids) {
        const u = (x / n) * k;
        const t = (y / n) * k;
        const i = Math.floor(u);
        const j = Math.floor(t);
        const fx = (u - i) ** 2 * (3 - 2 * (u - i));
        const fy = (t - j) ** 2 * (3 - 2 * (t - j));
        const at = (a: number, b: number) => v[((b + k) % k) * k + ((a + k) % k)];
        s +=
          w *
          ((at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) +
            (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy);
        w *= 0.5;
      }
      data[y * n + x] = Math.min(255, s * 262);
    }
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

class Cloud {
  mesh: THREE.Mesh;
  motes: Mote[] = [];
  private at: THREE.InstancedBufferAttribute;
  private tint: THREE.InstancedBufferAttribute;
  private go: THREE.InstancedBufferAttribute;
  private geo = new THREE.InstancedBufferGeometry();
  private next = 0;

  constructor(
    public max: number,
    soft: boolean,
    tex: THREE.Texture,
  ) {
    const q = new THREE.PlaneGeometry(2, 2);
    this.geo.index = q.index;
    this.geo.setAttribute("position", q.attributes.position);
    this.geo.setAttribute("uv", q.attributes.uv);
    const make = () =>
      new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(
        THREE.DynamicDrawUsage,
      ) as THREE.InstancedBufferAttribute;
    this.at = make();
    this.tint = make();
    this.go = make();
    this.geo.setAttribute("aAt", this.at);
    this.geo.setAttribute("aTint", this.tint);
    this.geo.setAttribute("aGo", this.go);
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uPuff: { value: null } }]),
      vertexShader: VERT,
      fragmentShader: FRAG(soft),
      transparent: true,
      depthWrite: false,
      fog: soft,
      blending: soft ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    mat.uniforms.uPuff.value = tex;
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = soft ? 5 : 6;
    for (let i = 0; i < max; i++)
      this.motes.push({
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        span: 1,
        size: 0,
        grow: 0,
        r: 1,
        g: 1,
        b: 1,
        a: 1,
        drag: 0,
        fall: 0,
        streak: 0,
        turn: 0,
        bounce: false,
      });
  }

  /** The oldest mote, wiped, to be filled in. */
  take(): Mote {
    const m = this.motes[this.next];
    this.next = (this.next + 1) % this.max;
    m.grow = m.drag = m.fall = m.streak = 0;
    m.vx = m.vy = m.vz = 0;
    m.bounce = false;
    m.a = 1;
    m.turn = Math.random() * 6.28;
    return m;
  }

  update(dt: number) {
    let n = 0;
    const at = this.at.array as Float32Array;
    const tint = this.tint.array as Float32Array;
    const go = this.go.array as Float32Array;
    for (const m of this.motes) {
      if (m.life <= 0) continue;
      m.life -= dt;
      if (m.life <= 0) continue;
      const k = Math.exp(-m.drag * dt);
      m.vx *= k;
      m.vy = m.vy * k - m.fall * dt;
      m.vz *= k;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.z += m.vz * dt;
      if (m.bounce && m.y < 0.03 && m.vy < 0) {
        m.y = 0.03;
        m.vy *= -0.4;
        m.vx *= 0.6;
        m.vz *= 0.6;
      }
      const t = m.life / m.span;
      const i = n * 4;
      at[i] = m.x;
      at[i + 1] = m.y;
      at[i + 2] = m.z;
      at[i + 3] = m.size + m.grow * (1 - t);
      tint[i] = m.r;
      tint[i + 1] = m.g;
      tint[i + 2] = m.b;
      tint[i + 3] = m.a * (m.streak ? Math.min(1, t * 2) : t < 0.85 ? t / 0.85 : (1 - t) / 0.15);
      go[i] = m.vx * m.streak;
      go[i + 1] = m.vy * m.streak;
      go[i + 2] = m.vz * m.streak;
      go[i + 3] = m.turn;
      n++;
    }
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    if (!n) return;
    for (const a of [this.at, this.tint, this.go]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * 4);
      a.needsUpdate = true;
    }
  }

  dispose() {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class Effects {
  group = new THREE.Group();
  private bright: Cloud;
  private soft: Cloud;
  private tex = puff();
  private rings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  /** What colour the ground throws up. */
  dirt: [number, number, number] = [0.4, 0.35, 0.3];

  constructor(sparks: number, dust: number) {
    this.bright = new Cloud(sparks, false, this.tex);
    this.soft = new Cloud(dust, true, this.tex);
    this.group.add(this.bright.mesh, this.soft.mesh);
    const g = new THREE.RingGeometry(0.86, 1, 64, 1).rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd9a0,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0,
      });
      const mesh = new THREE.Mesh(g, mat);
      mesh.visible = false;
      mesh.position.y = 0.05;
      this.rings.push({ mesh, mat });
      this.group.add(mesh);
    }
  }

  sparks(p: V3, n: number, power: number, c: [number, number, number] = [1, 0.62, 0.22]) {
    for (let i = 0; i < n; i++) {
      const m = this.bright.take();
      const a = Math.random() * 6.28;
      const v = rnd(2, 9) * power;
      m.x = p.x;
      m.y = p.y;
      m.z = p.z;
      m.vx = Math.cos(a) * v;
      m.vz = Math.sin(a) * v;
      m.vy = rnd(-1, 6) * power;
      m.span = m.life = rnd(0.18, 0.6);
      m.size = rnd(0.018, 0.04);
      m.streak = 0.035;
      m.fall = 16;
      m.bounce = true;
      m.r = c[0] * 3;
      m.g = c[1] * 3;
      m.b = c[2] * 3;
    }
  }

  flash(p: V3, size: number, c: [number, number, number], span = 0.13) {
    const m = this.bright.take();
    m.x = p.x;
    m.y = p.y;
    m.z = p.z;
    m.span = m.life = span;
    m.size = size;
    m.grow = size * 0.4;
    m.r = c[0] * 1.6;
    m.g = c[1] * 1.6;
    m.b = c[2] * 1.6;
  }

  dust(
    x: number,
    y: number,
    z: number,
    n: number,
    size: number,
    speed: number,
    a = 0.5,
    c = this.dirt,
  ) {
    for (let i = 0; i < n; i++) {
      const m = this.soft.take();
      const t = Math.random() * 6.28;
      m.x = x + Math.cos(t) * size * 0.3;
      m.y = y + size * 0.25;
      m.z = z + Math.sin(t) * size * 0.3;
      m.vx = Math.cos(t) * speed * rnd(0.5, 1.2);
      m.vz = Math.sin(t) * speed * rnd(0.5, 1.2);
      m.vy = rnd(0.2, 1) * speed * 0.35;
      m.drag = 3.2;
      m.span = m.life = rnd(0.5, 1.1);
      m.size = size * rnd(0.4, 0.8);
      m.grow = size * 1.1;
      const k = rnd(0.85, 1.1);
      m.r = c[0] * k;
      m.g = c[1] * k;
      m.b = c[2] * k;
      m.a = a;
    }
  }

  smoke(
    p: V3,
    size: number,
    a: number,
    c: [number, number, number] = [0.08, 0.075, 0.07],
    up = 1.2,
  ) {
    const m = this.soft.take();
    m.x = p.x;
    m.y = p.y;
    m.z = p.z;
    m.vx = rnd(-0.3, 0.3);
    m.vz = rnd(-0.3, 0.3);
    m.vy = up * rnd(0.7, 1.3);
    m.drag = 0.7;
    m.span = m.life = rnd(0.8, 1.6);
    m.size = size * 0.4;
    m.grow = size;
    [m.r, m.g, m.b] = c;
    m.a = a;
  }

  /** A filing on its way from a piece to the heart, along a bowed line. */
  filing(from: V3, to: V3, c: readonly number[], bow: number) {
    const m = this.bright.take();
    const t = Math.random();
    const s = Math.sin(t * Math.PI);
    m.x = from.x + (to.x - from.x) * t + rnd(-1, 1) * bow * s;
    m.y = from.y + (to.y - from.y) * t + Math.abs(rnd(-0.3, 1)) * bow * s;
    m.z = from.z + (to.z - from.z) * t + rnd(-1, 1) * bow * s;
    m.vx = (to.x - from.x) * 3;
    m.vy = (to.y - from.y) * 3;
    m.vz = (to.z - from.z) * 3;
    m.span = m.life = rnd(0.08, 0.18);
    m.size = 0.02;
    m.streak = 0.03;
    m.r = c[0] * 1.6;
    m.g = c[1] * 1.6;
    m.b = c[2] * 1.6;
  }

  ember(p: V3, c: [number, number, number] = [1, 0.4, 0.1]) {
    const m = this.bright.take();
    m.x = p.x;
    m.y = p.y;
    m.z = p.z;
    m.vx = rnd(-0.5, 0.5);
    m.vy = rnd(0.6, 2.2);
    m.vz = rnd(-0.5, 0.5);
    m.drag = 0.6;
    m.span = m.life = rnd(0.6, 1.6);
    m.size = rnd(0.02, 0.045);
    m.r = c[0] * 2.4;
    m.g = c[1] * 2.4;
    m.b = c[2] * 2.4;
  }

  /** Shock rings on the ground: where they are now. */
  ring(i: number, x: number, z: number, r: number, k: number, c: readonly number[]) {
    const q = this.rings[i];
    if (!q) return;
    q.mesh.visible = k > 0.01;
    q.mesh.position.set(x, 0.06, z);
    q.mesh.scale.set(r, 1, r);
    q.mat.opacity = k;
    q.mat.color.setRGB(c[0], c[1], c[2]);
    if (k > 0.1) {
      for (let n = 0; n < 2; n++) {
        const a = Math.random() * 6.28;
        this.dust(x + Math.cos(a) * r, 0, z + Math.sin(a) * r, 1, 0.45, 0.8, 0.35);
      }
    }
  }
  noRing(from: number) {
    for (let i = from; i < this.rings.length; i++) this.rings[i].mesh.visible = false;
  }

  update(dt: number) {
    this.bright.update(dt);
    this.soft.update(dt);
  }

  dispose() {
    this.bright.dispose();
    this.soft.dispose();
    this.tex.dispose();
    this.rings[0].mesh.geometry.dispose();
    for (const r of this.rings) r.mat.dispose();
  }
}
