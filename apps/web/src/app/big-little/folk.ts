/**
 * The townspeople. They never matter to the rules: they only notice, or
 * decide not to. A giant's foot always finds an empty patch of ground, because
 * whoever was there has jumped.
 */
import { type Game, HUGE, NORMAL, streetY } from "@khelghar/big-little";
import type * as THREE from "three";
import type { Puppet } from "./pieces";
import { type Doing, poseGull, Walker } from "./puppets";
import type { WorldView } from "./world-view";

interface Spot {
  who: string;
  x: number;
  y: number;
  z: number;
  face: number;
  /** A stroll to and fro, or standing about. */
  to?: [number, number];
  idle: Doing;
}

const R = 1.2;
const PLACES: Record<string, Spot[]> = {
  whistle: [
    { who: "constable", x: -38, y: 1.32, z: 17.6, face: Math.PI, idle: "stand" },
    { who: "nan", x: -10, y: R, z: 28, face: 0.4, idle: "stand" },
    { who: "carter", x: 9.4, y: R, z: 7.4, face: 2.6, idle: "stand" },
    { who: "girl", x: 5, y: R, z: 21, face: -1.8, to: [-4, 22], idle: "stand" },
    { who: "baker", x: -5.2, y: R, z: 1.6, face: 0.2, idle: "wave" },
  ],
  bakery: [
    { who: "baker", x: -3.2, y: R, z: 2.4, face: 0.4, idle: "gasp" },
    { who: "constable", x: 9, y: R, z: 10.5, face: -1.4, idle: "write" },
    { who: "carter", x: 9.4, y: R, z: 7.4, face: 2.6, idle: "stand" },
    { who: "nan", x: 12, y: R, z: 24, face: -2, to: [12.4, 14], idle: "stand" },
  ],
  clock: [
    { who: "constable", x: 6, y: 6.2, z: -54, face: 0.3, idle: "write" },
    { who: "girl", x: -4, y: 6.2, z: -53, face: 2.7, idle: "wave" },
    { who: "carter", x: -3.8, y: streetY(-22) + 0.12, z: -22, face: 1.5, idle: "stand" },
    { who: "nan", x: 3.9, y: streetY(-12) + 0.12, z: -12, face: -1.5, idle: "stand" },
  ],
  harbour: [
    { who: "nan", x: -12.5, y: R, z: 27.2, face: 0.2, idle: "sit" },
    { who: "carter", x: -24, y: R, z: 28.4, face: 0, idle: "stand" },
    { who: "constable", x: 8, y: R, z: 27, face: 0.3, idle: "write" },
    { who: "girl", x: -28, y: 1, z: 34, face: 0.3, idle: "wave" },
  ],
  fair: [
    { who: "constable", x: 53.5, y: 1.6, z: 17.5, face: 1.8, idle: "write" },
    { who: "girl", x: 63.5, y: 1.6, z: 18.4, face: 0.9, idle: "cheer" },
    { who: "carter", x: 57.6, y: 1.6, z: 14.8, face: 0.2, idle: "stand" },
    { who: "nan", x: 62, y: 1.6, z: 33.9, face: Math.PI, idle: "stand" },
    { who: "baker", x: 14, y: R, z: 9.7, face: 0.3, idle: "wave" },
  ],
  ending: [
    { who: "nan", x: -3.4, y: R, z: 22.6, face: 0.4, idle: "cheer" },
    { who: "constable", x: 3.6, y: R, z: 23.6, face: 0.2, idle: "write" },
    { who: "baker", x: -5.2, y: R, z: 24.6, face: 0.7, idle: "wave" },
    { who: "carter", x: 4.8, y: R, z: 26.6, face: -0.4, idle: "cheer" },
    { who: "girl", x: -3.0, y: R, z: 27.0, face: 0.6, idle: "cheer" },
  ],
  model: [
    { who: "nan", x: -7, y: R, z: 26.4, face: 2.8, idle: "gasp" },
    { who: "baker", x: -4.8, y: R, z: 1.4, face: 0.3, idle: "gasp" },
    { who: "constable", x: 10.5, y: R, z: 9.8, face: -1.8, idle: "write" },
    { who: "carter", x: 9.4, y: R, z: 7.6, face: 2.9, idle: "stand" },
    { who: "girl", x: 11.6, y: R, z: 23.6, face: -2.4, idle: "cheer" },
  ],
};

interface Person extends Spot {
  walker: Walker;
  px: number;
  pz: number;
  vx: number;
  vz: number;
  hop: number;
  hv: number;
  saw: number;
  way: number;
  mood: Doing | null;
  moodFor: number;
}

export class Folk {
  private people: Person[] = [];
  private gulls: { p: Puppet; a: number; r: number; y: number; v: number; f: number }[] = [];
  private lastSize = 1;

  constructor(view: WorldView, stage: THREE.Group, chapter: string) {
    for (const s of PLACES[chapter] ?? PLACES.whistle) {
      const p = view.puppet(s.who, 0);
      if (!p) continue;
      stage.add(p.root);
      this.people.push({
        ...s,
        walker: new Walker(p),
        px: s.x,
        pz: s.z,
        vx: 0,
        vz: 0,
        hop: 0,
        hv: 0,
        saw: 0,
        way: 1,
        mood: null,
        moodFor: 0,
      });
    }
    if (chapter !== "fair")
      for (let i = 0; i < 4; i++) {
        const p = view.puppet("gull", 1);
        if (!p) break;
        stage.add(p.root);
        this.gulls.push({
          p,
          a: i * 1.9,
          r: 14 + i * 7,
          y: 17 + i * 3.1,
          v: 0.2 + 0.05 * i,
          f: i * 0.3,
        });
      }
  }

  update(g: Game, dt: number, t: number) {
    const h = g.hero;
    const outdoors = g.space !== "duck" && h.y < 19;
    const grew = h.size === HUGE && this.lastSize !== HUGE;
    this.lastSize = h.size;
    for (const q of this.people) {
      const { root } = q.walker.puppet;
      const dx = h.x - q.px;
      const dz = h.z - q.pz;
      const d = Math.hypot(dx, dz) || 1e-6;
      root.visible = outdoors && d < 75 && g.space !== "model";
      if (!root.visible) continue;
      q.moodFor -= dt;
      if (q.moodFor <= 0) q.mood = null;
      let want: Doing = q.idle;
      let face = q.face;
      let speed = 0;
      const rival = g.duel && !g.duel.beaten ? g.duel : null;
      const foot = h.size === HUGE ? h.r + 1.1 : 0;
      const rd = rival ? Math.hypot(rival.x - q.px, rival.z - q.pz) : 99;
      // Out from under. Nobody is ever trodden on.
      const shove = (fx: number, fz: number, r: number) => {
        const ex = q.px - fx;
        const ez = q.pz - fz;
        const e = Math.hypot(ex, ez) || 1e-6;
        if (e < r) {
          q.vx = (ex / e) * 6;
          q.vz = (ez / e) * 6;
          if (q.hop <= 0) q.hv = 3.4;
        }
      };
      if (foot) shove(h.x, h.z, foot + 0.6);
      if (rival) shove(rival.x, rival.z, rival.wide + 0.9);
      if (h.size === HUGE && d < 26) {
        if (q.who === "constable") {
          // He looks straight at her, and then he writes down something else.
          want = grew || q.saw < 0.9 ? "gasp" : "write";
          q.saw += dt;
          face = q.saw < 0.9 ? Math.atan2(dx, dz) : q.face;
          q.walker.look = 0;
        } else {
          want = d < 11 ? "duck" : q.who === "girl" ? "wave" : "gasp";
          face = Math.atan2(dx, dz);
        }
      } else {
        q.saw = 0;
        if (rival && rd < 16) {
          want = q.who === "constable" ? "write" : rd < 5 ? "duck" : "gasp";
          face = Math.atan2(rival.x - q.px, rival.z - q.pz);
        } else if (h.size === NORMAL && d < 5) {
          want = q.idle === "sit" ? "sit" : "wave";
          face = Math.atan2(dx, dz);
        } else if (q.to) {
          // A stroll.
          const [ax, az] = q.way > 0 ? q.to : [q.x, q.z];
          const ex = ax - q.px;
          const ez = az - q.pz;
          const e = Math.hypot(ex, ez);
          if (e < 0.3) q.way = -q.way;
          else {
            want = "run";
            speed = 0.32;
            face = Math.atan2(ex, ez);
            q.px += (ex / e) * 1.15 * dt;
            q.pz += (ez / e) * 1.15 * dt;
          }
        }
      }
      q.px += q.vx * dt;
      q.pz += q.vz * dt;
      q.vx *= Math.exp(-dt * 4);
      q.vz *= Math.exp(-dt * 4);
      q.hv -= 11 * dt;
      q.hop = Math.max(0, q.hop + q.hv * dt);
      if (q.hop <= 0) q.hv = Math.max(0, q.hv);
      const da = Math.atan2(Math.sin(face - root.rotation.y), Math.cos(face - root.rotation.y));
      root.rotation.y += da * Math.min(1, dt * 5);
      root.position.set(q.px, q.y + q.hop + (want === "sit" ? -0.22 : 0), q.pz);
      const phase = want === "run" ? (q.walker.phase + dt * 0.95) % 1 : undefined;
      q.walker.update(
        q.hop > 0.05 ? "rise" : (q.mood ?? want),
        dt,
        t + q.x,
        speed || 0.35,
        phase,
        1,
      );
    }
    for (const b of this.gulls) {
      b.p.root.visible = outdoors && g.space === "town";
      if (!b.p.root.visible) continue;
      b.a += b.v * dt;
      b.f = (b.f + dt * (Math.sin(b.a * 3) > 0.2 ? 1.5 : 0.25)) % 1;
      b.p.root.position.set(
        4 + Math.cos(b.a) * b.r * 1.7,
        b.y + Math.sin(b.a * 2.3) * 1.6,
        26 + Math.sin(b.a) * b.r,
      );
      b.p.root.rotation.set(0, -b.a, -0.25, "YXZ");
      b.p.root.scale.setScalar(1.2);
      poseGull(b.p, b.f, 1, t);
    }
  }
}
