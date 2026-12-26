/** The bird on screen: a skeleton moved by how she flies, never by canned clips. */
import type { Bird } from "@khelghar/skyherd";
import * as THREE from "three";
import type { First } from "./assets";
import { BUMP, withAir } from "./glsl";

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);

export class BirdView {
  readonly root: THREE.Object3D;
  private bones = new Map<string, { bone: THREE.Object3D; rest: THREE.Quaternion }>();
  private beat = 0;
  /** 0..1: how big each beat is, how folded, how flared. */
  private flap = 0;
  private fold = 0;
  private flare = 0;
  private clapT = 9;
  private look = 0;
  private lift = 0;
  private sway = 0;
  private swayV = 0;
  private lastSwing = 0;
  private time = 0;
  readonly material: THREE.MeshStandardMaterial;
  readonly tips = [new THREE.Vector3(), new THREE.Vector3()];
  /** Set when a wing comes down hard, for the sound. */
  downstroke = false;
  strength = 0;

  constructor(a: First, uniforms: object) {
    this.root = a.birdRoot;
    this.root.rotation.order = "YXZ";
    this.root.traverse((o) => {
      if (o.name) this.bones.set(o.name, { bone: o, rest: o.quaternion.clone() });
    });
    const m = new THREE.MeshStandardMaterial({ map: a.birdColour, side: THREE.DoubleSide });
    this.material = m;
    withAir(m, { ...uniforms, uRelief: { value: a.birdRelief } }, "skyherd-bird", (s) => {
      s.fragmentShader = s.fragmentShader
        .replace(
          "#include <map_pars_fragment>",
          `#include <map_pars_fragment>\nuniform sampler2D uRelief;\n${BUMP}`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          "vec3 rel = texture2D(uRelief, vMapUv).rgb; float roughnessFactor = rel.b;",
        )
        .replace(
          "#include <normal_fragment_maps>",
          "normal = bumped(normal, vMapUv, rel.rg * 2. - 1.);",
        )
        // Light through the thin of the feathers.
        .replace(
          "#include <lights_fragment_end>",
          "#include <lights_fragment_end>\nreflectedLight.directDiffuse += diffuseColor.rgb * uSunColour * .16 * max(dot(-inverseTransformDirection(normal, viewMatrix), uSun), 0.);",
        );
    });
    a.bird.material = m;
    a.bird.frustumCulled = false;
    a.bird.castShadow = true;
    a.bird.receiveShadow = true;
  }

  private turn(name: string, x: number, y: number, z: number) {
    const b = this.bones.get(name.replace(".", ""));
    if (!b) return;
    e.set(x, y, z, "YXZ");
    b.bone.quaternion.copy(b.rest).multiply(q.setFromEuler(e));
  }

  clap() {
    this.clapT = 0;
  }

  /** `x, y, z` is where she is between steps. */
  update(b: Bird, x: number, y: number, z: number, dt: number, still: boolean) {
    this.time += dt;
    this.clapT += dt;
    const k = ease(dt, 0.12);
    const climbing = clamp(b.pitch * 1.6, 0, 1);
    const slow = clamp((19 - b.speed) / 7, 0, 1);
    // She beats when asked to, when climbing and when slow; otherwise she rides.
    const want =
      b.tuck > 0.3
        ? 0
        : clamp(
            b.effort * 1.0 +
              climbing * 0.75 +
              slow * 0.55 +
              (Math.sin(this.time * 0.7) > 0.72 ? 0.35 : 0),
            0,
            1,
          );
    this.flap += (want - this.flap) * ease(dt, 0.22);
    this.fold += (Math.max(b.tuck, b.dazed > 0.4 ? 0.55 : 0) - this.fold) * k;
    this.flare += (slow * 0.8 * (1 - b.tuck) - this.flare) * ease(dt, 0.25);
    const rate = 1.55 + b.effort * 1.35 + climbing * 0.5 + slow * 0.4;
    const before = this.beat;
    if (this.flap > 0.03) this.beat += dt * rate;
    else this.beat += (Math.round(this.beat) - this.beat) * ease(dt, 0.4);
    const p = this.beat % 1;
    this.downstroke = this.flap > 0.2 && before % 1 < 0.08 && p >= 0.08;
    this.strength = this.flap;

    // Quick down, slower up, the outer wing trailing the inner.
    const wave = (t: number) => {
      const u = ((t % 1) + 1) % 1;
      return u < 0.42 ? Math.cos((u / 0.42) * Math.PI) : -Math.cos(((u - 0.42) / 0.58) * Math.PI);
    };
    const A = this.flap;
    const up = wave(p) * A;
    const mid = wave(p - 0.09) * A;
    const out = wave(p - 0.17) * A;
    const rising = p > 0.42 ? Math.sin(((p - 0.42) / 0.58) * Math.PI) * A : 0;
    const f = this.fold;
    const gust = Math.sin(this.time * 3.1) * 0.012 + Math.sin(this.time * 7.7) * 0.008;
    // The clap: up together, then thrown forward.
    const c = this.clapT;
    const cu = c < 0.55 ? Math.sin((c / 0.55) * Math.PI) * (c < 0.2 ? 1 : 1) : 0;
    const throwIt = c < 0.2 ? c / 0.2 : c < 0.5 ? 1 - (c - 0.2) / 0.3 : 0;
    for (const s of [1, -1]) {
      const n = s > 0 ? ".r" : ".l";
      const lean = clamp(-b.bank * s, -1, 1);
      const rise = 0.13 + up * 0.62 + this.flare * 0.12 + gust - f * 0.22 + lean * 0.05 + cu * 0.85;
      // Folded: the arm goes back along the body, the hand further still.
      this.turn(
        `arm${n}`,
        -0.05 - rising * 0.14 + this.flare * 0.3,
        -s * (f * 0.62 + rising * 0.16 - this.flare * 0.1 - throwIt * 0.42),
        s * (rise * (1 - f * 0.5)),
      );
      this.turn(
        `fore${n}`,
        -rising * 0.12,
        s * (f * 0.7 + rising * 0.3 - throwIt * 0.25),
        s * (-0.1 + mid * 0.16 - up * 0.1 + f * 0.05 + cu * 0.15),
      );
      this.turn(
        `hand${n}`,
        -rising * 0.18 + lean * 0.1,
        -s * (f * 1.35 + rising * 0.62 + (1 - f) * 0.02),
        s * (-0.05 + out * 0.34 - mid * 0.06 - rising * 0.22 + gust * 2),
      );
      this.turn(
        `tip${n}`,
        0,
        -s * (f * 0.22 + rising * 0.22),
        s * (0.07 + this.flare * 0.1 - out * 0.3 * (out < 0 ? 1.1 : 0.5) + b.effort * 0.04),
      );
      const down = this.flare * 0.7 + (b.clear < 7 ? 0.35 : 0);
      this.turn(`leg${n}`, -down * 0.9 + 0.1, 0, 0);
      this.turn(`foot${n}`, down * 0.8, 0, 0);
    }
    this.turn(
      "tail",
      -b.pitch * 0.1 - this.flare * 0.42 + up * 0.05 + this.fold * 0.03,
      0,
      b.bank * 0.35,
    );
    this.look += (clamp(b.swing * 0.42, -0.6, 0.6) - this.look) * ease(dt, 0.16);
    this.lift += (b.pitch - this.lift) * ease(dt, 0.2);
    // The body heaves with each beat; the head stays level.
    const heave = up * 0.055;
    this.turn(
      "neck",
      -0.03 + heave * 0.7 - this.lift * 0.1 + f * 0.13,
      -this.look * 0.55,
      b.bank * 0.22,
    );
    this.turn("head", 0.05 + heave * 0.6 - this.lift * 0.12, -this.look * 0.65, b.bank * 0.42);

    // The shepherd: leans into the turn, crouches in a stoop, looks about.
    this.swayV += ((b.swing - this.lastSwing) * 2.2 - this.sway * 38 - this.swayV * 7) * dt;
    this.sway += this.swayV * dt;
    this.lastSwing = b.swing;
    const fast = clamp((b.speed - 20) / 45, 0, 1);
    this.turn("seat", -heave * 0.6 - 0.06, 0, b.bank * 0.1);
    this.turn(
      "chest",
      -0.1 - fast * 0.34 - f * 0.28 + this.flare * 0.12 + this.lift * 0.22,
      0,
      b.bank * 0.22 + this.sway * 0.5,
    );
    this.turn(
      "hood",
      0.12 + fast * 0.3 + f * 0.24,
      -this.look * 0.7 + Math.sin(this.time * 0.43) * 0.14,
      -this.sway * 0.4,
    );
    const t = this.time * (5 + fast * 9);
    const amp = 0.05 + fast * 0.1;
    this.turn(
      "cape",
      0.1 + fast * 0.42 + f * 0.2 + Math.sin(t) * amp * 0.6,
      0,
      -this.sway * 1.4 + Math.sin(t * 0.7) * amp * 0.5,
    );
    this.turn(
      "hem",
      fast * 0.18 + Math.sin(t - 1.1) * amp * 1.6,
      0,
      -this.sway * 1.8 + Math.sin(t * 0.7 - 1) * amp,
    );
    this.turn(
      "scarf",
      -0.15 + fast * 0.22 + Math.sin(t * 1.3) * amp * 2,
      Math.sin(t * 0.9) * amp * 2 - this.sway,
      0,
    );
    this.turn("scarf2", Math.sin(t * 1.3 - 1.4) * amp * 4, Math.sin(t * 0.9 - 1.3) * amp * 4, 0);

    const spin = b.dazed > 0 && !still ? Math.sin(b.dazed * 14) * 0.25 : 0;
    this.root.position.set(x, y + 0.2 - heave * (still ? 0.6 : 2.6), z);
    this.root.rotation.set(b.pitch * 0.94 + this.flare * 0.24, -b.yaw + spin, -b.bank);
    this.root.updateMatrixWorld(true);
    for (const [i, n] of ["tipr", "tipl"].entries()) {
      const o = this.bones.get(n)?.bone;
      if (o) this.tips[i].set(i ? -1.1 : 1.1, 0, 0.7).applyMatrix4(o.matrixWorld);
    }
  }

  dispose() {
    this.material.dispose();
  }
}

const e = new THREE.Euler();
const q = new THREE.Quaternion();
