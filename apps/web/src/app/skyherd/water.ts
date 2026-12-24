/** The river, the lakes and the falls. Water comes when the clouds bring it, from the top down. */
import { CELL, COLS, LAKES, type LakeName, ROWS } from "@khelghar/skyherd";
import * as THREE from "three";
import type { River } from "./assets";
import { GROUND, LIGHT, SEAGLSL } from "./glsl";

const FRAG = (screen: boolean) => /* glsl */ `
precision highp float;
${LIGHT}
${GROUND}
${SEAGLSL}
uniform sampler2D uHeights;
uniform vec4 uSkim[4]; // where she touched the water: x, z, when, how hard
varying vec3 vAt;
varying vec3 vFlow; // how fast, how steep, across -1..1
float bed(vec2 xz) {
  vec2 q = xz / ${CELL.toFixed(1)};
  vec2 f = fract(q);
  ivec2 c = clamp(ivec2(floor(q)), ivec2(0), ivec2(${COLS - 2}, ${ROWS - 2}));
  return mix(mix(texelFetch(uHeights, c, 0).r, texelFetch(uHeights, c + ivec2(1, 0), 0).r, f.x),
             mix(texelFetch(uHeights, c + ivec2(0, 1), 0).r, texelFetch(uHeights, c + ivec2(1, 1), 0).r, f.x), f.y);
}
void main() {
  bool lake = vFlow.y < 0.;
  // The river's front edge, running down the valley.
  float front = uLand.y - vAt.z;
  if (!lake && front < 0.) discard;
  float away = length(vAt - cameraPosition);
  float deep = lake ? vAt.y - bed(vAt.xz) : (1. - vFlow.z * vFlow.z) * 2.2;
  if (deep < 0.) discard;
  float fall = lake ? 0. : clamp(vFlow.y, 0., 1.);
  vec2 run = lake ? vec2(uTime * .6, uTime * .35) : vec2(0., -uTime * (2.5 + fall * 13.));
  vec2 p = lake ? vAt.xz : vec2(vFlow.z * 9., vAt.z * (1. + fall * .2) + vAt.y * fall);
  vec4 a = texture2D(uGrain, (p + run) / 26.), b = texture2D(uGrain, (p * vec2(1.3, 1.1) - run * .7) / 11. + .4);
  vec2 slope = (a.rg - .5) * .34 + (b.rg - .5) * .22;
  slope += (texture2D(uGrain, (p + run * 1.4) / 90.).ba - .5) * .16;
  // Her wake: rings spreading from each touch.
  float froth = 0.;
  for (int i = 0; i < 4; i++) {
    float t = uTime - uSkim[i].z;
    if (t < 0. || t > 5. || uSkim[i].w <= 0.) continue;
    vec2 d = vAt.xz - uSkim[i].xy;
    float l = length(d), w = l - t * 7.;
    float amp = exp(-w * w * .25) * exp(-t * .9) * uSkim[i].w;
    slope += d / max(l, .1) * amp * sin(w * 2.4) * 1.1;
    froth += amp * .7;
  }
  float calm = 1. / (1. + away * .006);
  vec3 n = normalize(vec3(slope.x * calm, 1., slope.y * calm));
  vec3 v = normalize(vAt - cameraPosition);
  float fres = .02 + .98 * pow(1. - max(dot(-v, n), 0.), 5.);
  vec3 r = reflect(v, n);
  r.y = abs(r.y);
  vec3 sky = skyColour(r);
  // The flock, upside down.
  for (int i = 0; i < ${14}; i++) {
    vec4 c = uShade[i];
    if (c.w <= 0.) continue;
    vec3 q = c.xyz - vAt;
    float k = dot(q, r);
    if (k < 0.) continue;
    float d = length(q - r * k) / c.w;
    sky = mix(sky, uHorizon * .55 + uSunColour * .17, smoothstep(1.05, .45, d) * .85);
  }
  float sun = sunAt(vAt);
  vec3 bottom = mix(vec3(.115, .10, .062), vec3(.012, .052, .060), 1. - exp(-deep * .55));
  vec3 inside = bottom * (uSunColour * .30 * max(uSun.y, .1) * sun + skyLight(vec3(0., 1., 0.)) * .8);
  vec3 c = mix(inside, sky, fres);
  c += uSunColour * pow(max(dot(r, uSun), 0.), 420.) * 5. * sun;
  float white = lake ? smoothstep(.9, .1, deep + (b.b - .5) * .9) * .5
                     : smoothstep(.52, .8, a.b * .55 + b.a * .45 + fall * .85) * (.22 + fall) + smoothstep(.72, 1., abs(vFlow.z) + (b.r - .5) * .5) * .35;
  white = max(white, froth);
  if (!lake) white = max(white, smoothstep(26., 0., front));
  c = mix(c, (uSunColour * .20 * sun + skyLight(vec3(0., 1., 0.)) * .72) * .92, clamp(white, 0., .95));
  c += vec3(.4, .5, .6) * uFlash.w * fres * 1.5;
  c = throughAir(c, vAt);
  if (vAt.y < 0.) c = mix(c, seaAt(vAt), smoothstep(0., -50., vAt.y));
  float alpha = lake ? smoothstep(0., .35, deep) : smoothstep(1.02, .82, abs(vFlow.z)) * smoothstep(0., 6., front);
  gl_FragColor = vec4(c, alpha);
  ${screen ? "#include <tonemapping_fragment>\n  #include <colorspace_fragment>" : ""}
}`;

export class Water {
  readonly group = new THREE.Group();
  readonly skims = Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, -99, 0));
  private readonly material: THREE.ShaderMaterial;
  private lakes = new Map<LakeName, THREE.Mesh>();
  private full = new Map<LakeName, number>();
  private next = 0;
  private lastX = 0;
  private lastZ = 0;

  constructor(river: River, uniforms: object, screen: boolean) {
    this.material = new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uSkim: { value: this.skims } },
      vertexShader: `attribute vec3 aFlow; varying vec3 vAt, vFlow;
void main() { vec4 w = modelMatrix * vec4(position, 1.); vAt = w.xyz; vFlow = aFlow; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: FRAG(screen),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const pos: number[] = [];
    const flow: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < river.length; i++) {
      const [x, z, y, half] = river[i];
      const a = river[Math.max(0, i - 1)];
      const b = river[Math.min(river.length - 1, i + 1)];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l = Math.hypot(dx, dz) || 1;
      const steep = Math.min(1, Math.max(0, ((a[2] - b[2]) / l) * 1.6));
      for (const s of [-1, -0.5, 0, 0.5, 1]) {
        pos.push(x - (dz / l) * half * s, y, z + (dx / l) * half * s);
        flow.push(1, steep, s);
      }
      if (i)
        for (let k = 0; k < 4; k++) {
          const p = (i - 1) * 5 + k;
          idx.push(p, p + 5, p + 1, p + 1, p + 5, p + 6);
        }
    }
    this.group.add(new THREE.Mesh(this.sheet(pos, flow, idx), this.material));
    for (const l of LAKES) {
      const p: number[] = [0, 0, 0];
      const f: number[] = [0, -1, 0];
      const ix: number[] = [];
      const N = 48;
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        p.push(Math.cos(a) * l.rx * 1.32, 0, Math.sin(a) * l.rz * 1.32);
        f.push(0, -1, 0);
        if (i) ix.push(0, i + 1, i);
      }
      const m = new THREE.Mesh(this.sheet(p, f, ix), this.material);
      m.position.set(l.x, l.level, l.z);
      this.lakes.set(l.name, m);
      this.full.set(l.name, 0);
      this.group.add(m);
    }
    for (const m of this.group.children) {
      (m as THREE.Mesh).renderOrder = 40;
    }
  }

  private sheet(p: number[], f: number[], i: number[]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("aFlow", new THREE.Float32BufferAttribute(f, 3));
    g.setIndex(i);
    return g;
  }

  /** Lakes rise as they fill. */
  update(dry: ReadonlySet<LakeName>, dt: number, now = false) {
    for (const l of LAKES) {
      const to = dry.has(l.name) ? 0 : 1;
      let f = this.full.get(l.name) ?? 0;
      f = now ? to : f + Math.sign(to - f) * Math.min(Math.abs(to - f), dt / 7);
      this.full.set(l.name, f);
      const m = this.lakes.get(l.name) as THREE.Mesh;
      m.visible = f > 0.01;
      m.position.y = l.level - (1 - f) * 11;
    }
  }

  skim(x: number, z: number, time: number, hard: number) {
    if (Math.hypot(x - this.lastX, z - this.lastZ) < 9) return;
    this.lastX = x;
    this.lastZ = z;
    this.skims[this.next].set(x, z, time, hard);
    this.next = (this.next + 1) % 4;
  }

  dispose() {
    for (const m of this.group.children) (m as THREE.Mesh).geometry.dispose();
    this.material.dispose();
  }
}
