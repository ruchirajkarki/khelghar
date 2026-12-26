/**
 * What people have built, the rocks, the people and their animals. Buildings
 * share one material: a stack of tiling surfaces picked by each vertex.
 */
import { dice, LAKES, PLACES, type Place, type Valley } from "@khelghar/skyherd";
import * as THREE from "three";
import type { First } from "./assets";
import { BUMP, withAir } from "./glsl";

type Parts = Map<string, THREE.BufferGeometry>;
type Stand = [x: number, z: number, turn: number, size?: number, sink?: number];

/** Where things stand. Turn 0 faces south, down the valley. */
const HOUSES: Record<string, Stand[]> = {
  house: [
    [1165, 1068, 0.4],
    [1196, 1112, -0.5],
    [1222, 1078, 0.9],
    [1150, 1106, 1.9],
    [1078, 2668, 0.2],
    [1108, 2712, 1.7],
    [1142, 2690, -0.4],
    [1082, 2738, 0.8],
    [1128, 2742, 2.7],
    [1128, 2478, 0.3],
    [395, 3000, 0.4],
    [465, 3005, -0.7],
    [390, 3062, 1.4],
    [470, 3064, 2.6],
    [1190, 3742, 0.6],
    [1232, 3770, -0.6],
    [1206, 3788, 1.9],
    [1330, 1880, 0.5],
  ],
  tall: [
    [1186, 1086, 0.1],
    [1100, 2686, 0.7],
    [1120, 2722, -1.1],
    [1064, 2706, 2.1],
    [430, 3000, 0.1],
    [452, 3088, 2.2],
    [1214, 3752, 0.2],
    [402, 3096, 0.9],
  ],
  barn: [
    [1212, 1130, 0.2],
    [1146, 2508, 1.1],
    [1150, 2760, 0.4],
    [1052, 2662, 1.4],
    [505, 3040, 1.3],
    [1176, 3772, 1.2],
    [830, 1120, 0.6],
    [742, 2660, 0.3],
  ],
  mill: [
    [352, 3020, 0.5],
    [500, 3022, -0.3],
    [398, 3148, 2.9],
    [1240, 1046, -0.5],
    [1010, 2716, 0.8],
  ],
};

const FENCES: Stand[] = [];
const HAY: Stand[] = [];
for (const [cx, cz] of [
  [1196, 1140],
  [1160, 2526],
  [1170, 2640],
  [1040, 2826],
  [1200, 3800],
  [826, 1140],
]) {
  for (let i = 0; i < 5; i++) FENCES.push([cx + i * 6.1, cz + (i % 2) * 0.4, 0]);
  for (let i = 0; i < 3; i++) FENCES.push([cx - 3, cz + 3.2 + i * 6.1, Math.PI / 2]);
  HAY.push([cx + 12, cz + 7, 0.3, 1], [cx + 17, cz + 9, 1.3, 0.8]);
}

/** One surface for everything built: layers by vertex, sun and shade of the valley. */
export function buildingMaterial(
  a: First,
  uniforms: object,
  glow: THREE.IUniform,
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  // uv is only passed on when there is a map; this one is never looked at.
  m.map = a.birdColour;
  withAir(
    m,
    { ...uniforms, uTiles: { value: a.tiles }, uReliefs: { value: a.reliefs }, uGlow2: glow },
    "skyherd-built",
    (s) => {
      s.fragmentShader = s.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nprecision highp sampler2DArray;\nuniform sampler2DArray uTiles, uReliefs;\nuniform float uGlow2;",
        )
        .replace("#include <map_pars_fragment>", `#include <map_pars_fragment>\n${BUMP}`)
        .replace(
          "#include <map_fragment>",
          /* glsl */ `float layer = floor(vColor.a * 16.);
vec3 tileC = texture(uTiles, vec3(vMapUv, layer)).rgb;
vec3 tileR = texture(uReliefs, vec3(vMapUv, layer)).rgb;
vec3 tint = vColor.rgb * vColor.rgb;
diffuseColor.rgb = tileC * tint * (layer > 10.5 && layer < 11.5 ? 1.25 : 1.5);
// Dust and damp gather low and on ledges.
diffuseColor.rgb *= .84 + .3 * texture2D(uGrain, vAt.xz / 19. + vAt.y / 27.).r;`,
        )
        .replace("#include <color_fragment>", "")
        .replace(
          "#include <roughnessmap_fragment>",
          "float roughnessFactor = mix(.55, 1., tileR.b);",
        )
        .replace(
          "#include <normal_fragment_maps>",
          "normal = bumped(normal, vMapUv, tileR.rg * 2. - 1.);",
        )
        .replace(
          "#include <emissivemap_fragment>",
          // Lamplight in the windows, once the mills are lit.
          "float pane = step(layer, 7.5) * step(6.5, layer) * step(dot(vColor.rgb, vec3(1.)), .55) * step(dot(vColor.rgb, vec3(1.)), 1.);\ntotalEmissiveRadiance += vec3(1., .55, .2) * pane * uGlow2 * (vAt.y > 380. && vAt.z > 2850. && vAt.x < 760. ? 1. : .12) * 1.8;",
        );
    },
  );
  return m;
}

export interface Animal {
  mesh: THREE.InstancedMesh;
  all: {
    x: number;
    z: number;
    yaw: number;
    phase: number;
    size: number;
    walk: number;
    home: [number, number];
    r: number;
    place: string;
  }[];
}

export class Scenery {
  readonly group = new THREE.Group();
  readonly material: THREE.MeshStandardMaterial;
  readonly folkMaterial: THREE.MeshStandardMaterial;
  readonly glow = { value: 0 };
  private meshes: THREE.InstancedMesh[] = [];
  private rotors: { mesh: THREE.InstancedMesh; at: THREE.Matrix4[] } | null = null;
  private lamps: THREE.Mesh[] = [];
  readonly animals: Animal[] = [];
  private bells: THREE.InstancedMesh | null = null;
  private bellAt: {
    x: number;
    y: number;
    z: number;
    turn: number;
    swing: number;
    rung: boolean;
  }[] = [];
  readonly snow: THREE.Mesh;
  private awake = new Set<string>();
  private spin = 0;
  private lampMaterial: THREE.MeshBasicMaterial;

  constructor(
    a: First,
    private props: Parts,
    folk: Parts,
    private valley: Valley,
    uniforms: object,
    bells: readonly { x: number; y: number; z: number }[],
    crowd: number,
  ) {
    this.material = buildingMaterial(a, uniforms, this.glow);
    const roll = dice(31);
    const many = (name: string, list: Stand[], sink = 0.25) => {
      const g = this.part(name);
      const m = new THREE.InstancedMesh(g, this.material, list.length);
      for (const [i, [x, z, turn, size = 1, down = sink]] of list.entries()) {
        const y = this.valley.ground(x, z) - down;
        m.setMatrixAt(
          i,
          new THREE.Matrix4().compose(
            v.set(x, y, z),
            q.setFromAxisAngle(Y, turn),
            s.setScalar(size),
          ),
        );
      }
      m.castShadow = m.receiveShadow = true;
      m.computeBoundingSphere();
      this.meshes.push(m);
      this.group.add(m);
      return m;
    };
    for (const [name, list] of Object.entries(HOUSES))
      many(name, list, name === "mill" ? 0.6 : 0.35);
    many("fence", FENCES, 0);
    many("hay", HAY, 0.1);
    // Mill sails, each turning with its own mill.
    const rotor = new THREE.InstancedMesh(this.part("rotor"), this.material, HOUSES.mill.length);
    rotor.castShadow = true;
    rotor.frustumCulled = false;
    this.group.add(rotor);
    this.meshes.push(rotor);
    this.rotors = {
      mesh: rotor,
      at: HOUSES.mill.map(([x, z, turn]) =>
        new THREE.Matrix4()
          .compose(
            v.set(x, this.valley.ground(x, z) - 0.6, z),
            q.setFromAxisAngle(Y, turn),
            s.setScalar(1),
          )
          .multiply(new THREE.Matrix4().makeTranslation(0, 11.35, 3.5)),
      ),
    };
    // Boulders: more on steep ground and in the gorge.
    const rocks: Stand[][] = [[], [], []];
    for (let i = 0; i < 2600 && rocks[0].length < 190; i++) {
      const x = 120 + roll() * 1800;
      const z = 60 + roll() * 3900;
      const n = this.valley.normal(x, z, { x: 0, y: 0, z: 0 });
      const y = this.valley.ground(x, z);
      if (y < 40 || LAKES.some((l) => Math.hypot((x - l.x) / l.rx, (z - l.z) / l.rz) < 0.9))
        continue;
      const near = Math.abs(x - 1020) < 420 ? 1 : 0.4;
      if (
        roll() >
        ((n.y < 0.86 && n.y > 0.6 ? 0.55 : 0.07) + (z > 1900 && z < 2460 ? 0.3 : 0)) * near
      )
        continue;
      const size = 0.7 + roll() ** 3 * 5.5;
      rocks[Math.floor(roll() * 3)].push([x, z, roll() * 6, size, -size * 0.1]);
    }
    for (const [i, r] of rocks.entries()) if (r.length) many(`rock${i}`, r);
    // Big rock: the arch over the gorge, needles, and the roost.
    many("arch", [[1003, 2128, 0.62, 1, 0]], 0);
    many(
      "needle",
      [
        [1128, 2262, 0.5, 0.8, 0],
        [905, 2040, 1.9, 1.05, 6],
        [1215, 2380, 3.0, 0.7, 2],
        [1330, 700, 1, 0.8, 4],
        [640, 1840, 2, 0.9, 4],
      ],
      0,
    );
    many("roost", [[1000, 112, Math.PI, 1, -18]], 0);

    // Bells in their frames.
    if (bells.length) {
      const frame = new THREE.InstancedMesh(this.part("frame"), this.material, bells.length);
      const bell = new THREE.InstancedMesh(this.part("bell"), this.material, bells.length);
      for (const [i, b] of bells.entries()) {
        const turn = roll() * 0.8 - 0.4 + (Math.abs(b.x - 1000) < 120 ? 0 : 1.2);
        frame.setMatrixAt(
          i,
          new THREE.Matrix4().compose(
            v.set(b.x, b.y - 0.4, b.z),
            q.setFromAxisAngle(Y, turn),
            s.setScalar(1),
          ),
        );
        this.bellAt.push({ x: b.x, y: b.y + 3.6, z: b.z, turn, swing: 0, rung: false });
      }
      for (const m of [frame, bell]) {
        m.castShadow = true;
        m.frustumCulled = false;
        this.group.add(m);
        this.meshes.push(m);
      }
      this.bells = bell;
    }
    this.snow = new THREE.Mesh(this.part("snowbridge"), this.material);
    this.snow.position.set(1600, 694, 2705);
    this.snow.visible = false;
    this.snow.receiveShadow = true;
    this.group.add(this.snow);

    this.lampMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color(9, 4.6, 1.5),
      transparent: false,
    });

    // People and animals: they come out as each place wakes.
    this.folkMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    withAir(this.folkMaterial, uniforms, "skyherd-folk", (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute vec4 aLife; // phase, walking, waving, size\nuniform float uTime;",
        )
        .replace(
          "#include <begin_vertex>",
          /* glsl */ `vec3 transformed = position;
float part = floor(color.a * 5. + .5);
float go = aLife.y;
float t = uTime * mix(1.2, 7.5, go) + aLife.x;
if (part == 1. || part == 2.) {
  // Legs swing from the hip.
  float hip = position.y < .85 && position.z < -.05 ? 0. : 0.;
  float a = sin(t + (part == 1. ? 0. : 3.1416) + step(0., position.z) * .6) * .55 * go;
  float top = aLife.w;
  float dy = position.y - top;
  transformed.z += -dy * sin(a) * step(position.y, top);
  transformed.y += (1. - cos(a)) * -dy * step(position.y, top);
} else if (part == 3.) {
  float a = sin(uTime * 6. + aLife.x) * .5 * aLife.z - (1. - aLife.z) * 2.5;
  vec2 o = position.xy - vec2(.2, 1.36);
  transformed.xy = vec2(.2, 1.36) + vec2(o.x * cos(a) - o.y * sin(a), o.x * sin(a) + o.y * cos(a));
} else if (part == 4. && aLife.z < .01) {
  // Heads go down to graze.
  float a = -(.5 + .5 * sin(uTime * .35 + aLife.x * 3.)) * .95 * (1. - go);
  vec2 o = position.yz - vec2(aLife.w + .1, -.38);
  transformed.yz = vec2(aLife.w + .1, -.38) + vec2(o.x * cos(a) - o.y * sin(-a), o.x * sin(-a) + o.y * cos(a));
}
transformed.y += abs(sin(t)) * .05 * go;`,
        );
      sh.fragmentShader = sh.fragmentShader.replace(
        "#include <color_fragment>",
        "diffuseColor.rgb *= vColor.rgb * vColor.rgb;",
      );
    });
    const herds: [string, number, number, [string, number, number, number][]][] = [
      [
        "goat",
        0.72,
        0.0,
        [
          ["tarn", 930, 560, 60],
          ["steps", 960, 1160, 80],
          ["farm", 1080, 2520, 40],
          ["mirror", 760, 1720, 60],
          ["delta", 1110, 3800, 60],
          ["orchard", 960, 2860, 70],
        ],
      ],
      [
        "deer",
        0.98,
        0.0,
        [
          ["pass", 1560, 2650, 50],
          ["pines", 1270, 1660, 70],
          ["gorge", 1010, 1960, 24],
          ["pan", 1240, 3380, 60],
        ],
      ],
      [
        "man",
        0.82,
        1,
        [
          ["steps", 1180, 1100, 24],
          ["orchard", 1104, 2700, 30],
          ["farm", 1134, 2496, 14],
          ["mills", 430, 3040, 34],
          ["delta", 1206, 3764, 20],
        ],
      ],
      [
        "woman",
        0.0,
        1,
        [
          ["steps", 1176, 1088, 24],
          ["orchard", 1096, 2718, 30],
          ["farm", 1120, 2492, 14],
          ["mills", 440, 3026, 34],
          ["delta", 1214, 3778, 20],
        ],
      ],
    ];
    for (const [name, hip, waves, spots] of herds) {
      const g = folk.get(name);
      if (!g) continue;
      const list: Animal["all"] = [];
      for (const [place, x, z, r] of spots) {
        const n = Math.round((waves ? 7 : 11) * crowd);
        for (let i = 0; i < n; i++) {
          const a_ = roll() * 6.28;
          const d = Math.sqrt(roll()) * r;
          list.push({
            x: x + Math.cos(a_) * d,
            z: z + Math.sin(a_) * d,
            yaw: roll() * 6.28,
            phase: roll() * 6.28,
            size: (waves ? 1.0 : 0.95) + roll() * 0.25 + (i === 0 ? 0.1 : 0),
            walk: 0,
            home: [x, z],
            r,
            place,
          });
        }
      }
      const geo = g.clone();
      const life = new Float32Array(list.length * 4);
      list.forEach((o, i) => {
        life.set([o.phase, 0, waves, hip], i * 4);
      });
      geo.setAttribute(
        "aLife",
        new THREE.InstancedBufferAttribute(life, 4).setUsage(THREE.DynamicDrawUsage),
      );
      const m = new THREE.InstancedMesh(geo, this.folkMaterial, list.length);
      m.frustumCulled = false;
      m.castShadow = true;
      m.count = 0;
      this.group.add(m);
      this.meshes.push(m);
      this.animals.push({ mesh: m, all: list });
    }
  }

  part(name: string): THREE.BufferGeometry {
    const g = this.props.get(name);
    if (!g) throw new Error(`no prop ${name}`);
    return g;
  }

  /** Masts for a night flight, with their lamps. */
  masts(rods: readonly { x: number; z: number }[]) {
    const g = this.part("mast");
    const m = new THREE.InstancedMesh(g, this.material, Math.max(1, rods.length));
    m.count = rods.length;
    for (const [i, r] of rods.entries()) {
      const y = this.valley.ground(r.x, r.z) - 0.3;
      m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(r.x, y, r.z));
      const l = new THREE.Mesh(this.part("lamp"), this.material);
      l.position.set(r.x, y, r.z);
      this.group.add(l);
      this.lamps.push(l);
    }
    m.castShadow = true;
    m.frustumCulled = false;
    this.group.add(m);
    this.meshes.push(m);
  }

  light(i: number) {
    const l = this.lamps[i];
    if (l) l.material = this.lampMaterial;
  }

  /** Which places are alive: their people and animals come out. */
  wake(places: Iterable<string>) {
    for (const p of places) this.awake.add(p);
  }

  static near(x: number, z: number): Place | null {
    let best: Place | null = null;
    let d = 1e9;
    for (const p of Object.values(PLACES)) {
      const k = Math.hypot(p.x - x, p.z - z);
      if (k < d) {
        d = k;
        best = p;
      }
    }
    return best;
  }

  ring(i: number, quiet: boolean) {
    const b = this.bellAt[i];
    if (!b) return;
    b.rung = true;
    if (!quiet) b.swing = 1;
  }

  update(dt: number, time: number, wind: number, eye: THREE.Vector3) {
    this.spin += dt * (0.35 + wind);
    if (this.rotors) {
      for (const [i, a] of this.rotors.at.entries())
        this.rotors.mesh.setMatrixAt(
          i,
          m4.copy(a).multiply(r4.makeRotationZ(this.spin * (i % 2 ? 1 : 0.86) + i)),
        );
      this.rotors.mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.bells) {
      for (const [i, b] of this.bellAt.entries()) {
        b.swing *= Math.exp(-dt * 0.55);
        const a = Math.sin(time * 5.2) * b.swing * 0.9 + Math.sin(time * 0.9 + i) * 0.05;
        m4.compose(
          v.set(b.x, b.y, b.z),
          q.setFromEuler(e.set(a, b.turn, 0, "YXZ")),
          s.setScalar(1),
        );
        this.bells.setMatrixAt(i, m4);
      }
      this.bells.instanceMatrix.needsUpdate = true;
    }
    for (const a of this.animals) {
      let n = 0;
      const life = a.mesh.geometry.attributes.aLife as THREE.InstancedBufferAttribute;
      for (const o of a.all) {
        if (!this.awake.has(o.place)) continue;
        const d = Math.hypot(o.x - eye.x, o.z - eye.z);
        if (d > 420) continue;
        const people = life.array[n * 4 + 2] > 0.5;
        // Amble, stop, amble on; run a little from wings close by.
        const w = Math.sin(time * 0.11 + o.phase * 5) > (people ? 0.75 : 0.35) ? 1 : 0;
        o.walk += (w - o.walk) * Math.min(1, dt * 2);
        if (o.walk > 0.02) {
          const out = Math.hypot(o.x - o.home[0], o.z - o.home[1]) > o.r;
          const to = out
            ? Math.atan2(o.home[0] - o.x, -(o.home[1] - o.z))
            : o.yaw + Math.sin(time * 0.3 + o.phase) * dt * 0.6;
          let t = to - o.yaw;
          t -= Math.round(t / 6.2832) * 6.2832;
          o.yaw += t * Math.min(1, dt * 1.5);
          o.x += Math.sin(o.yaw) * o.walk * 1.1 * dt;
          o.z -= Math.cos(o.yaw) * o.walk * 1.1 * dt;
        } else if (people && d < 160) {
          let t = Math.atan2(eye.x - o.x, -(eye.z - o.z)) - o.yaw;
          t -= Math.round(t / 6.2832) * 6.2832;
          o.yaw += t * Math.min(1, dt * 2);
        }
        m4.compose(
          v.set(o.x, this.valley.ground(o.x, o.z), o.z),
          q.setFromAxisAngle(Y, -o.yaw),
          s.setScalar(o.size),
        );
        a.mesh.setMatrixAt(n, m4);
        life.array[n * 4] = o.phase;
        life.array[n * 4 + 1] = o.walk;
        n++;
      }
      a.mesh.count = n;
      a.mesh.visible = n > 0;
      a.mesh.instanceMatrix.needsUpdate = true;
      life.needsUpdate = true;
    }
  }

  dispose() {
    for (const m of this.meshes) m.dispose();
    for (const a of this.animals) a.mesh.geometry.dispose();
    this.material.dispose();
    this.folkMaterial.dispose();
    this.lampMaterial.dispose();
  }
}

const v = new THREE.Vector3();
const s = new THREE.Vector3();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const m4 = new THREE.Matrix4();
const r4 = new THREE.Matrix4();
const Y = new THREE.Vector3(0, 1, 0);
