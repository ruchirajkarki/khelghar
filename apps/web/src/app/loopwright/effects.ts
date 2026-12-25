/** Sky, sea, cloud, smoke, sparks and rain. */
import * as THREE from "three";
import type { Look } from "./looks";

const FOG = /* glsl */ `
uniform vec3 uHaze; uniform float uThick;
vec3 hazed(vec3 c, float d) { return mix(uHaze, c, exp(-d * d * uThick * uThick)); }`;

const SKY = /* glsl */ `
uniform sampler2D uSky; uniform vec3 uSkyTint; uniform float uSkyTurn; uniform vec3 uHaze;
vec3 skyAt(vec3 d, float blur) {
  float u = atan(d.x, -d.z) / 6.2831853 + uSkyTurn;
  float el = degrees(asin(clamp(d.y, -1.0, 1.0)));
  float v = clamp((el + 4.2) / 94.2, 0.002, 0.998);
  vec3 c = textureLod(uSky, vec2(fract(u), v), blur).rgb;
  c = c * c * (0.305306 * c + 0.682171) + 0.012522878 * c;
  c *= uSkyTint;
  return mix(uHaze, c, smoothstep(-1.0, 9.0, el));
}`;

export class Air {
  readonly uniforms = {
    uSky: { value: null as THREE.Texture | null },
    uSkyTint: { value: new THREE.Color(1, 1, 1) },
    uSkyTurn: { value: 0 },
    uHaze: { value: new THREE.Color() },
    uThick: { value: 0.002 },
    uTime: { value: 0 },
    uSun: { value: new THREE.Color() },
    uSunTo: { value: new THREE.Vector3(0, 1, 0) },
    uFlash: { value: 0 },
  };
  readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private envScene = new THREE.Scene();
  private envDome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private target: THREE.WebGLRenderTarget | null = null;

  constructor() {
    const make = (env: boolean) =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        uniforms: this.uniforms,
        vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);${env ? "" : " gl_Position.z = gl_Position.w * 0.99999;"} }`,
        fragmentShader: `varying vec3 vDir; ${SKY} uniform float uFlash;
          void main() {
            vec3 d = normalize(vDir);
            vec3 c = skyAt(d, 0.0);
            ${env ? "c = mix(uHaze * vec3(0.42, 0.4, 0.37), c, smoothstep(-0.12, 0.04, d.y));" : ""}
            gl_FragColor = vec4(c + uFlash * vec3(0.5, 0.55, 0.65) * smoothstep(-0.1, 0.6, d.y), 1.0);
            ${env ? "" : "#include <tonemapping_fragment>\n#include <colorspace_fragment>"}
          }`,
      });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 20), make(false));
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.envDome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), make(true));
    this.envScene.add(this.envDome);
  }

  /** Dress for a place, and make the light its sky gives. */
  set(look: Look, sky: THREE.Texture, renderer: THREE.WebGLRenderer): THREE.Texture {
    const u = this.uniforms;
    sky.wrapS = THREE.RepeatWrapping;
    sky.colorSpace = THREE.NoColorSpace;
    u.uSky.value = sky;
    u.uSkyTint.value.set(look.sky);
    // Heading of the sun, clockwise from -z.
    const h = (look.sunAt * Math.PI) / 180;
    u.uSkyTurn.value = look.sunU - look.sunAt / 360;
    u.uHaze.value.set(look.haze);
    u.uThick.value = look.thick;
    u.uSun.value.set(look.sun).multiplyScalar(look.sunPower);
    const up = (look.sunUp * Math.PI) / 180;
    u.uSunTo.value.set(Math.sin(h) * Math.cos(up), Math.sin(up), -Math.cos(h) * Math.cos(up));
    const pm = new THREE.PMREMGenerator(renderer);
    const next = pm.fromScene(this.envScene, 0.02, 1, 100);
    pm.dispose();
    this.target?.dispose();
    this.target = next;
    return next.texture;
  }

  dispose() {
    this.dome.geometry.dispose();
    this.dome.material.dispose();
    this.envDome.geometry.dispose();
    this.envDome.material.dispose();
    this.target?.dispose();
  }
}

/** Small ripples that tile: the slopes of many little waves. */
function ripples(): THREE.DataTexture {
  const n = 256;
  const h = new Float32Array(n * n);
  const waves = Array.from({ length: 44 }, (_, i) => {
    const a = i * 2.399963;
    const k = 2 + ((i * 7) % 23);
    return {
      x: Math.round(Math.cos(a) * k),
      y: Math.round(Math.sin(a) * k),
      p: i * 1.7,
      w: 1 / (1 + k),
    };
  });
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (const w of waves) {
        const q = Math.sin(((i * w.x + j * w.y) / n) * Math.PI * 2 + w.p);
        s += w.w * (1 - Math.abs(q)) * 1.6;
      }
      h[j * n + i] = s;
    }
  const d = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const dx = h[j * n + ((i + 1) % n)] - h[j * n + ((i + n - 1) % n)];
      const dy = h[((j + 1) % n) * n + i] - h[((j + n - 1) % n) * n + i];
      const k = (j * n + i) * 4;
      d[k] = 128 + Math.max(-127, Math.min(127, dx * 260));
      d[k + 1] = 128 + Math.max(-127, Math.min(127, dy * 260));
      d[k + 2] = Math.max(0, Math.min(255, h[j * n + i] * 70));
      d[k + 3] = 255;
    }
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** The sea, or the tops of the clouds. A sheet that follows the camera, finer near it. */
export class Sea {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private tex = ripples();
  private uniforms;

  constructor(air: Air) {
    const n = 68;
    const pos = new Float32Array((n + 1) * (n + 1) * 3);
    const curve = (t: number) => Math.sign(t) * (Math.abs(t) * 90 + Math.abs(t) ** 5 * 1500);
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) {
        const k = (j * (n + 1) + i) * 3;
        pos[k] = curve((i / n) * 2 - 1);
        pos[k + 2] = curve((j / n) * 2 - 1);
      }
    const idx = new Uint16Array(n * n * 6);
    for (let j = 0, q = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i;
        const b = a + n + 1;
        idx.set([a, b, a + 1, a + 1, b, b + 1], q);
        q += 6;
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.uniforms = {
      ...air.uniforms,
      uRip: { value: this.tex },
      uRough: { value: 0 },
      uDeep: { value: new THREE.Color("#0c3140") },
      uShoal: { value: new THREE.Color("#2f8c8c") },
      uCloud: { value: 0 },
      uLevel: { value: 0 },
    };
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: /* glsl */ `
          uniform float uTime, uRough, uCloud, uLevel;
          varying vec3 vPos; varying float vHigh; varying vec3 vN;
          vec3 wave(vec2 p, vec2 dir, float len, float amp, float sp, inout vec3 n) {
            float k = 6.2831853 / len;
            float f = k * dot(dir, p) - uTime * sp * k;
            float c = cos(f), s = sin(f);
            n.xz -= dir * k * amp * c;
            return vec3(-dir.x * amp * 0.8 * c * 0.0, amp * (s + 0.25 * sin(2.0 * f)), 0.0);
          }
          void main() {
            vec4 w = modelMatrix * vec4(position, 1.0);
            vec2 p = w.xz; vec3 n = vec3(0.0, 1.0, 0.0); vec3 o = vec3(0.0);
            if (uCloud > 0.5) {
              float a = sin(p.x * 0.021 + uTime * 0.05) * sin(p.y * 0.017) + 0.6 * sin(p.x * 0.047 + p.y * 0.039) + 0.35 * sin(p.x * 0.11 - p.y * 0.083);
              o.y = a * 3.2 - 3.0;
              n = normalize(vec3(-cos(p.x * 0.021) * 0.12 - cos(p.x * 0.047 + p.y * 0.039) * 0.12, 1.0, -cos(p.y * 0.017) * 0.12 - cos(p.x * 0.047 + p.y * 0.039) * 0.1));
            } else {
              o += wave(p, normalize(vec2(0.8, 0.6)), 34.0, 0.10 + uRough * 0.95, 6.0, n);
              o += wave(p, normalize(vec2(-0.35, 0.94)), 21.0, 0.06 + uRough * 0.55, 5.0, n);
              o += wave(p, normalize(vec2(0.98, -0.2)), 12.0, 0.03 + uRough * 0.22, 3.8, n);
              o.y -= uRough * 1.0;
            }
            w.xyz += o; vHigh = o.y; vPos = w.xyz; vN = n;
            gl_Position = projectionMatrix * viewMatrix * w;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D uRip; uniform float uTime, uRough, uCloud; uniform vec3 uDeep, uShoal, uSun, uSunTo; uniform float uFlash;
          varying vec3 vPos; varying float vHigh; varying vec3 vN;
          ${FOG} ${SKY.replace("uniform vec3 uHaze;", "")}
          void main() {
            vec3 v = vPos - cameraPosition; float d = length(v); v /= d;
            vec4 a = texture2D(uRip, vPos.xz * 0.043 + uTime * vec2(0.013, 0.009));
            vec4 b = texture2D(uRip, vPos.zx * 0.011 - uTime * vec2(0.006, 0.004));
            vec4 e = texture2D(uRip, vPos.xz * 0.16 + uTime * vec2(-0.03, 0.021));
            vec3 c;
            if (uCloud > 0.5) {
              vec3 n = normalize(vN + vec3((a.xy + b.xy * 1.6 - 1.3) * 0.9, 0.0).xzy);
              float l = 0.5 + 0.5 * dot(n, uSunTo);
              c = mix(vec3(0.36, 0.38, 0.56), vec3(0.95, 0.72, 0.6), smoothstep(0.25, 0.85, l)) + 0.22 * pow(l, 6.0) * vec3(1.0, 0.75, 0.5);
              c *= 0.82 + 0.3 * a.z;
            } else {
              float fade = exp(-d * 0.006);
              vec2 s = (a.xy + b.xy - 1.0) * 1.25 + (e.xy - 0.5) * 0.9 * fade;
              vec3 n = normalize(vN * vec3(1.0, 1.0, 1.0) + vec3(s.x, 0.0, s.y) * (0.45 + uRough * 0.5) * mix(0.35, 1.0, fade));
              float fr = 0.02 + 0.98 * pow(1.0 - max(dot(-v, n), 0.0), 5.0);
              vec3 r = reflect(v, n); r.y = abs(r.y) + 0.02;
              vec3 sky = skyAt(normalize(r), 3.0);
              float up = clamp(vHigh * 0.5 + 0.5, 0.0, 1.0);
              vec3 body = mix(uDeep, uShoal, 0.25 + 0.5 * up * (0.4 + uRough)) * (0.35 + 0.65 * uSunTo.y);
              c = mix(body, sky, fr);
              float spec = pow(max(dot(r, uSunTo), 0.0), mix(380.0, 70.0, uRough));
              c += uSun * spec * mix(0.9, 0.16, uRough);
              // Foam on the backs of big waves, torn by the ripples.
              float foam = smoothstep(0.62, 1.15, vHigh * uRough * 0.62 + (a.z + e.z) * 0.42);
              c = mix(c, vec3(0.72, 0.78, 0.8) * (0.35 + 0.65 * uSunTo.y), foam * 0.8 * uRough);
              c += uFlash * 0.25;
            }
            gl_FragColor = vec4(hazed(c, d), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
  }

  set(level: number, rough: number, cloud: boolean, night: boolean) {
    this.mesh.position.y = level;
    this.uniforms.uRough.value = rough;
    this.uniforms.uCloud.value = cloud ? 1 : 0;
    this.uniforms.uDeep.value.set(rough ? "#10252c" : night ? "#05121c" : "#0a3646");
    this.uniforms.uShoal.value.set(rough ? "#3f5f60" : night ? "#12303c" : "#2c8f8c");
  }

  follow(eye: THREE.Vector3) {
    // In whole steps, so the sheet doesn't swim.
    this.mesh.position.x = Math.round(eye.x / 4) * 4;
    this.mesh.position.z = Math.round(eye.z / 4) * 4;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.tex.dispose();
  }
}

interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  grow: number;
  age: number;
  life: number;
  alpha: number;
  tile: number;
  roll: number;
  spin: number;
  r: number;
  g: number;
  b: number;
  /** Lit from below, as by an engine or a fire. */
  hot: number;
  fixed: boolean;
}

/** Clouds, smoke, steam and spray: soft pictures that face you, far ones first. */
export class Puffs {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private list: Puff[] = [];
  private data: Float32Array;
  private buffer: THREE.InstancedInterleavedBuffer;
  private uniforms;
  room: number;

  constructor(air: Air, sheet: THREE.Texture, room: number) {
    this.room = room;
    this.data = new Float32Array(400 * 12);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, 12);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3),
    );
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("iPos", new THREE.InterleavedBufferAttribute(this.buffer, 4, 0));
    g.setAttribute("iCol", new THREE.InterleavedBufferAttribute(this.buffer, 4, 4));
    g.setAttribute("iInfo", new THREE.InterleavedBufferAttribute(this.buffer, 4, 8));
    g.instanceCount = 0;
    sheet.colorSpace = THREE.NoColorSpace;
    this.uniforms = {
      ...air.uniforms,
      uSheet: { value: sheet },
      uAmbient: { value: new THREE.Color() },
    };
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: this.uniforms,
        vertexShader: /* glsl */ `
          attribute vec4 iPos, iCol, iInfo;
          varying vec2 vUv; varying vec4 vCol; varying float vHot, vDist, vSide;
          uniform vec3 uSunTo;
          void main() {
            vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0);
            float c = cos(iInfo.y), s = sin(iInfo.y);
            vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * iPos.w;
            mv.xy += p;
            vec2 tile = vec2(mod(iInfo.x, 4.0), 1.0 - floor(iInfo.x / 4.0));
            vUv = (tile + 0.004 + (position.xy * 0.5 + 0.5) * 0.992) / vec2(4.0, 2.0);
            vCol = iCol; vHot = iInfo.z; vDist = -mv.z;
            vSide = (viewMatrix * vec4(uSunTo, 0.0)).x;
            // Melt away as you fly into one.
            vCol.a *= smoothstep(iPos.w * 0.15 + 0.8, iPos.w * 1.1 + 3.0, vDist);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D uSheet; uniform vec3 uSun, uAmbient; uniform float uFlash;
          varying vec2 vUv; varying vec4 vCol; varying float vHot, vDist, vSide;
          ${FOG}
          void main() {
            vec4 t = texture2D(uSheet, vUv);
            float a = t.a * vCol.a;
            if (a < 0.004) discard;
            float lit = mix(t.r, t.g, clamp(vSide * 0.7 + 0.5, 0.0, 1.0));
            vec3 c = vCol.rgb * (uSun * 0.3 * lit * lit + uAmbient * (0.55 + 0.45 * t.b) + uFlash * 0.4);
            c += vec3(2.6, 1.15, 0.35) * vHot * (0.35 + t.b);
            gl_FragColor = vec4(hazed(c, vDist), a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  light(c: THREE.Color) {
    this.uniforms.uAmbient.value.copy(c);
  }

  clear() {
    this.list.length = 0;
  }

  add(p: Partial<Puff> & { x: number; y: number; z: number; size: number }) {
    if (this.list.length >= this.room) {
      const k = this.list.findIndex((q) => !q.fixed);
      if (k < 0) return;
      this.list.splice(k, 1);
    }
    this.list.push({
      vx: 0,
      vy: 0,
      vz: 0,
      grow: 0,
      age: 0,
      life: 1e9,
      alpha: 1,
      tile: 6,
      roll: 0,
      spin: 0,
      r: 1,
      g: 1,
      b: 1,
      hot: 0,
      fixed: false,
      ...p,
    });
  }

  update(eye: THREE.Vector3, dt: number, sight: number) {
    const near: { p: Puff; d: number }[] = [];
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if (!p.fixed) {
        p.age += dt;
        if (p.age > p.life) {
          this.list.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.size += p.grow * dt;
        p.roll += p.spin * dt;
      }
      const d = (p.x - eye.x) ** 2 + (p.y - eye.y) ** 2 + (p.z - eye.z) ** 2;
      if (d < sight * sight) near.push({ p, d });
    }
    near.sort((a, b) => b.d - a.d);
    const n = Math.min(400, near.length);
    for (let i = 0; i < n; i++) {
      const { p } = near[i];
      const t = p.fixed ? 0.5 : p.age / p.life;
      const a = p.fixed ? p.alpha : p.alpha * Math.min(1, t * 8) * (1 - t) ** 0.7;
      this.data.set(
        [p.x, p.y, p.z, p.size, p.r, p.g, p.b, a, p.tile, p.roll, p.hot * (1 - t), 0],
        i * 12,
      );
    }
    this.mesh.geometry.instanceCount = n;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, n * 12);
    this.buffer.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** Sparks, drops, paper and fireworks: little bright bits that fall by themselves on the graphics card. */
export class Sparks {
  readonly mesh: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private next = 0;
  private room = 1200;
  private from = new Float32Array(this.room * 4);
  private go = new Float32Array(this.room * 4);
  private col = new Float32Array(this.room * 4);
  private changed = false;
  private uniforms;

  constructor(air: Air) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.room * 3), 3));
    g.setAttribute(
      "aFrom",
      new THREE.BufferAttribute(this.from, 4).setUsage(THREE.DynamicDrawUsage),
    );
    g.setAttribute("aGo", new THREE.BufferAttribute(this.go, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aCol", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.from.fill(-99);
    this.uniforms = { ...air.uniforms, uScale: { value: 400 } };
    this.mesh = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: this.uniforms,
        vertexShader: /* glsl */ `
          attribute vec4 aFrom, aGo, aCol; uniform float uTime, uScale; varying vec4 vCol;
          void main() {
            float t = uTime - aFrom.w; float life = abs(aGo.w);
            float k = t / life;
            float drag = aGo.w < 0.0 ? 1.7 : 0.35;
            vec3 p = aFrom.xyz + aGo.xyz * (1.0 - exp(-drag * t)) / drag + vec3(0.0, aGo.w < 0.0 ? -1.6 : -4.4, 0.0) * t * t;
            vec4 mv = viewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            float on = step(0.0, t) * step(k, 1.0);
            gl_PointSize = on * clamp(aCol.w * uScale / max(-mv.z, 0.5), 1.5, 40.0) * (1.0 - 0.6 * k);
            vCol = vec4(aCol.rgb, on * (1.0 - k * k) * (0.75 + 0.25 * sin(t * 60.0 + aFrom.x * 9.0)));
            if (on < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          varying vec4 vCol;
          void main() {
            vec2 q = gl_PointCoord - 0.5; float r = dot(q, q) * 4.0;
            float a = exp(-r * 3.5) * vCol.a;
            if (r > 1.0) discard;
            gl_FragColor = vec4(vCol.rgb * a * 1.6, a);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
  }

  /** slow: they hang in the air, like fireworks. */
  add(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    r: number,
    g: number,
    b: number,
    slow = false,
    delay = 0,
  ) {
    const i = this.next;
    this.next = (this.next + 1) % this.room;
    this.from.set([x, y, z, this.uniforms.uTime.value + delay], i * 4);
    this.go.set([vx, vy, vz, slow ? -life : life], i * 4);
    this.col.set([r, g, b, size], i * 4);
    this.changed = true;
  }

  update(height: number, fov: number) {
    this.uniforms.uScale.value = height / (2 * Math.tan((fov * Math.PI) / 360));
    if (!this.changed) return;
    this.changed = false;
    for (const k of ["aFrom", "aGo", "aCol"]) this.mesh.geometry.attributes[k].needsUpdate = true;
  }

  clear() {
    this.from.fill(-99);
    this.changed = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** Rain in the storm, wrapped round the camera and slanted by your speed. */
export class Rain {
  readonly mesh: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private uniforms;
  constructor(air: Air, n = 900) {
    const p = new Float32Array(n * 6);
    const e = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const q = [Math.random(), Math.random(), Math.random()];
      p.set([...q, ...q], i * 6);
      e.set([0, 1], i * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("aEnd", new THREE.BufferAttribute(e, 1));
    this.uniforms = { ...air.uniforms, uFly: { value: new THREE.Vector3() } };
    this.mesh = new THREE.LineSegments(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: this.uniforms,
        vertexShader: /* glsl */ `
          attribute float aEnd; uniform float uTime; uniform vec3 uFly; varying float vA;
          void main() {
            vec3 box = vec3(36.0, 24.0, 36.0);
            vec3 fall = vec3(7.0, -24.0, 3.0);
            vec3 p = mod(position * box + fall * uTime - cameraPosition, box) - box * 0.5;
            vec3 streak = (fall - uFly) * 0.03;
            p += streak * aEnd;
            float d = length(p);
            vA = (1.0 - aEnd) * 0.5 * smoothstep(18.0, 6.0, d) * smoothstep(0.6, 2.0, d);
            gl_Position = projectionMatrix * viewMatrix * vec4(p + cameraPosition, 1.0);
          }`,
        fragmentShader:
          "varying float vA; void main() { gl_FragColor = vec4(0.62, 0.7, 0.78, vA); }",
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.visible = false;
  }
  fly(v: THREE.Vector3) {
    this.uniforms.uFly.value.copy(v);
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
