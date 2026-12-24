/** The giant's eye, set in its brow: it finds you, and follows. */
import type { Course } from "@khelghar/swingback";
import { vec } from "@khelghar/swingback";
import * as THREE from "three";
import { wave } from "./world";

const R = 5.4;

export class GiantEye {
  private group = new THREE.Group();
  private ball: THREE.Mesh<THREE.SphereGeometry, THREE.MeshPhysicalMaterial>;
  private lids: THREE.Mesh[] = [];
  private made: THREE.BufferGeometry[] = [];
  open = 0.12;
  private want = 0.12;
  private blink = 3;
  readonly s: number;

  constructor(course: Course, hide: THREE.Material, parent: THREE.Object3D, tint = "#c98b2f") {
    const at = course.moments.find((m) => m.what === "eye");
    this.s = (at?.s ?? 0) + 27;
    const p = vec();
    // Low in the brow, opposite the first wall.
    course.path.place(p, this.s, -11.5, 0);
    this.group.position.set(p.x, course.path.lineAt(this.s) - 1, p.z);
    course.path.right(p, this.s);
    const a = course.path.yawAt(this.s);
    // Faces across the way, and back toward whoever is coming.
    this.group.rotation.y = -a + Math.PI / 2 - 0.5 + Math.PI;
    this.group.rotation.y = Math.atan2(
      p.x * 0.82 - Math.sin(a) * 0.57,
      p.z * 0.82 + Math.cos(a) * 0.57,
    );

    const m = new THREE.MeshPhysicalMaterial({
      roughness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
    });
    m.onBeforeCompile = (s) => {
      s.uniforms.uIris = { value: new THREE.Color(tint) };
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vO;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvO = normalize(position);");
      s.fragmentShader = s.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
varying vec3 vO; uniform vec3 uIris;
float e21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float en(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(e21(i), e21(i + vec2(1, 0)), f.x), mix(e21(i + vec2(0, 1)), e21(i + vec2(1, 1)), f.x), f.y); }`,
        )
        .replace(
          "#include <map_fragment>",
          `float r = acos(clamp(vO.z, -1.0, 1.0));
float a = atan(vO.y, vO.x);
// A wide, level pupil, like a goat's or a whale's.
vec2 q = vO.xy; float pupil = length(q * vec2(1.0, 2.1));
float fibre = en(vec2(a * 22.0, r * 5.0)) * 0.6 + en(vec2(a * 61.0, r * 11.0)) * 0.4;
float rings = en(vec2(r * 26.0, a * 1.5));
vec3 iris = mix(uIris * 0.25, uIris * 1.5, fibre * 0.75 + rings * 0.3);
iris = mix(iris, vec3(0.75, 0.42, 0.1), smoothstep(0.32, 0.2, r) * 0.5);
iris *= mix(1.0, 0.18, smoothstep(0.62, 0.8, r));
vec3 white = mix(vec3(0.42, 0.33, 0.26), vec3(0.32, 0.12, 0.09), smoothstep(0.62, 0.8, en(vec2(a * 9.0, r * 14.0))));
vec3 c = mix(iris, white, smoothstep(0.78, 0.86, r));
c = mix(vec3(0.004), c, smoothstep(0.19, 0.225, pupil));
diffuseColor.rgb = c;`,
        );
    };
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(R, 56, 40), m);
    this.group.add(this.ball);
    // Lids: folded hide sliding over the ball.
    for (const top of [1, -1]) {
      const g = this.shell(top);
      const l = new THREE.Mesh(g, hide);
      l.receiveShadow = l.castShadow = true;
      this.lids.push(l);
      this.group.add(l);
    }
    // The socket's rings of wrinkles.
    const socket = new THREE.Mesh(this.socket(), hide);
    socket.receiveShadow = true;
    this.group.add(socket);
    parent.add(this.group);
  }

  private finish(at: number[], uv: number[], cols: number, rows: number) {
    const g = new THREE.BufferGeometry();
    const index: number[] = [];
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++) {
        const a = i * (cols + 1) + j;
        index.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1);
      }
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute(
      "aLook",
      new THREE.Float32BufferAttribute(
        new Float32Array(at.length).map((_, i) => (i % 3 === 0 ? 1 : 0)),
        3,
      ),
    );
    g.setIndex(index);
    g.computeVertexNormals();
    this.made.push(g);
    return g;
  }

  private shell(top: number) {
    const at: number[] = [];
    const uv: number[] = [];
    const cols = 40;
    const rows = 14;
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j <= cols; j++) {
        // From the lid's edge (i = 0, level with the eye) back over the ball.
        const e = (i / rows) * 1.75;
        const a = (j / cols) * Math.PI;
        const fold =
          0.13 * Math.sin(e * 15 + Math.sin(a * 2) * 1.2) * Math.min(1, e * 3) +
          (i === 0 ? 0.0 : 0.22) +
          0.12 * wave(a * 5, e * 5, 6);
        const r = R + 0.14 + fold;
        const x = Math.cos(a);
        const y = Math.sin(a) * Math.sin(e);
        const z = Math.sin(a) * Math.cos(e);
        at.push(x * r * 1.0, y * r * top, z * r);
        uv.push((j / cols) * 3.2 * (top > 0 ? 1 : -1), e * 1.1);
      }
    return this.finish(at, uv, cols, rows);
  }

  private socket() {
    const at: number[] = [];
    const uv: number[] = [];
    const cols = 48;
    const rows = 16;
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j <= cols; j++) {
        const a = -(j / cols) * Math.PI * 2;
        const k = i / rows;
        const r = R * (0.92 + k * 1.6);
        const w = 1 + 0.22 * Math.cos(a * 2) * k;
        const z =
          1.9 -
          k * k * 6.5 +
          Math.sin(k * 21 + wave(a * 2, 1, 5)) * 0.42 * (1 - k * 0.6) +
          wave(a * 3, k * 4, 8) * 0.5 * k;
        at.push(Math.cos(a) * r * w * 1.12, Math.sin(a) * r * 0.86, z);
        uv.push((j / cols) * 8, k * 2.2);
      }
    return this.finish(at, uv, cols, rows);
  }

  update(ape: THREE.Vector3, along: number, dt: number) {
    const near = Math.abs(along - this.s);
    this.group.visible = near < 130;
    if (!this.group.visible) return;
    // Opens as you come by.
    this.want = near < 46 ? 0.95 : 0.14;
    this.blink -= dt;
    if (this.blink < 0 && near < 46) {
      this.want = 0;
      if (this.blink < -0.28) this.blink = 3.5 + Math.random() * 3;
    }
    this.open +=
      (this.want - this.open) * (1 - Math.exp(-dt * (this.want < 0.1 && near < 46 ? 14 : 2.2)));
    const o = this.open;
    this.lids[0].rotation.x = -0.05 - o * 0.72;
    this.lids[1].rotation.x = 0.05 + o * 0.42;
    v.copy(ape);
    this.group.worldToLocal(v);
    v.z = Math.max(v.z, 6);
    m.lookAt(v, zero, up);
    q.setFromRotationMatrix(m);
    this.ball.quaternion.slerp(q, 1 - Math.exp(-dt * 5));
  }

  dispose() {
    for (const g of this.made) g.dispose();
    this.ball.geometry.dispose();
    this.ball.material.dispose();
    this.group.removeFromParent();
  }
}
const v = new THREE.Vector3();
const zero = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
