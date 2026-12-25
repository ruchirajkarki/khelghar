/**
 * Simulated players. They see the fight a moment late, as people do, and act
 * only through the same stick and buttons. Used to tune the game, to prove
 * every fight can be won, and as the mind of the rival heart.
 */

import { placeFor } from "./body";
import { SIGNAL } from "./devices";
import type { Fight, Fighter, Input } from "./fight";
import { still } from "./fight";
import { flat, type Rng, rng, wrap } from "./math";

export interface Skill {
  /** Seconds between something starting and the hands answering. */
  react: number;
  /** How often a blow on its way is answered at all, 0 to 1. */
  notice: number;
  /** Of those, how often by a well-timed pulse rather than a dash. */
  parry: number;
  /** Swings when out of reach, 0 to 1. */
  mash: number;
  /** Stops to build a body: how many parts it wants before fighting. */
  want: number;
  /** Uses throws and pulls loose parts off the foe. */
  tricks: number;
  /** Slower thumbs: seconds between taps. */
  tap: number;
}

export const SKILLS = {
  beginner: { react: 0.42, notice: 0.28, parry: 0.03, mash: 0.6, want: 4, tricks: 0.08, tap: 0.4 },
  average: { react: 0.27, notice: 0.62, parry: 0.15, mash: 0.2, want: 7, tricks: 0.4, tap: 0.26 },
  expert: { react: 0.17, notice: 0.93, parry: 0.45, mash: 0.03, want: 9, tricks: 0.85, tap: 0.17 },
} satisfies Record<string, Skill>;
export type SkillId = keyof typeof SKILLS;

export class Pilot {
  private r: Rng;
  private tapWait = 0;
  private act: unknown = null;
  private seen = 0;
  private plan: "dash" | "pulse" | "none" = "none";
  private strafe = 1;
  private strafeT = 0;
  private hold = 0;
  private pullT = 0;

  constructor(
    public skill: Skill,
    seed = 1,
  ) {
    this.r = rng(seed);
  }

  think(g: Fight, me: Fighter, dt: number): Input {
    const out = still();
    const o = g.other(me);
    const s = this.skill;
    const r = this.r;
    this.tapWait -= dt;
    this.strafeT -= dt;
    if (this.strafeT <= 0) {
      this.strafe = r() < 0.5 ? -1 : 1;
      this.strafeT = 0.7 + r() * 1.4;
    }
    if (me.heart <= 0) return out;
    const dx = o.p.x - me.p.x;
    const dz = o.p.z - me.p.z;
    const d = Math.hypot(dx, dz) || 1;
    const gap = g.gap(me, o);
    const ux = dx / d;
    const uz = dz / d;
    const go = (x: number, z: number) => {
      const l = Math.hypot(x, z) || 1;
      out.x = x / l;
      out.z = z / l;
    };

    // Letting go of a thrown arm.
    if (this.hold > 0) {
      this.hold -= dt;
      out.swing = this.hold > 0;
      go(ux, uz);
      return out;
    }

    // Is something coming?
    if (o.act !== this.act) {
      this.act = o.act;
      this.seen = 0;
      this.plan = r() < s.notice ? (r() < s.parry ? "pulse" : "dash") : "none";
    } else this.seen += dt;
    const a = o.act;
    if (a && this.seen > s.react && this.plan !== "none") {
      const m = a.move;
      const left = a.phase === "wind" ? m.wind - a.t : 0;
      const reach =
        m.arc === 0 ? 9 : Math.max(m.range, m.ring ? m.ring.max * 0.7 : 0) + me.d.radius;
      const danger = d < reach + 0.6 && (a.phase === "wind" || (a.phase === "hit" && m.arc === 0));
      const facing = Math.abs(wrap(Math.atan2(-dx, -dz) - o.yaw)) < Math.max(m.arc, 0.5) + 0.35;
      if (danger && facing && left < 0.18) {
        if (this.plan === "pulse" && me.pulseWait <= 0 && gap < 3) {
          out.magnet = !me.magnetWas;
          if (me.magnetWas) this.plan = "none";
          return out;
        }
        if (me.dashWait <= 0) {
          // Across the blow and slightly past it.
          go(-uz * this.strafe + ux * 0.2, ux * this.strafe + uz * 0.2);
          out.dash = !me.dashWas;
          this.plan = "none";
          return out;
        }
      }
    }
    for (const w of g.rings) {
      if (w.team === me.team || w.hit.includes(me.idx) || r() > s.notice) continue;
      const away = Math.hypot(me.p.x - w.x, me.p.z - w.z) - w.r;
      if (away > 0 && away < w.v * 0.14 && away + w.r < w.max && me.dashWait <= 0) {
        go(w.x - me.p.x, w.z - me.p.z);
        out.dash = !me.dashWas;
        return out;
      }
    }
    const shot = g.shots.find((q) => q.team !== me.team && flat(q.p, me.p) < 2.4 && q.p.y < 2.5);
    if (shot && r() < s.notice * 0.25) {
      if (me.pulseWait <= 0 && r() < 0.5) out.magnet = !me.magnetWas;
      else if (me.dashWait <= 0) {
        go(-shot.v.z, shot.v.x);
        out.dash = !me.dashWas;
      }
      if (out.dash) return out;
    }
    const sig = g.devices.signal;
    if (g.place.signals && sig.live && me.d.height > SIGNAL.low && r() < s.notice * 0.5) {
      const away = me.p.z - sig.z;
      if (away > 0 && away < SIGNAL.speed * 0.12 && me.dashWait <= 0) {
        go(1, 0);
        out.dash = !me.dashWas;
        return out;
      }
    }

    // Off the hot channel, out from under the press.
    const pour = g.place.pour;
    const p = g.devices.pour;
    if (
      pour &&
      Math.abs(me.p.x - pour.x) < pour.hx + 0.6 &&
      (p.flow > 0 || p.t > 12.6) &&
      r() < s.notice
    ) {
      go(me.p.x >= pour.x ? 1 : -1, 0);
      return out;
    }
    const press = g.place.press;
    if (
      press &&
      g.devices.press.warn > 0.2 &&
      g.devices.press.shut <= 0 &&
      Math.abs(me.p.x - press.x) < press.hx + 0.3 &&
      Math.abs(me.p.z - press.z) < press.hz + 0.3
    ) {
      go(0, 1);
      return out;
    }

    // Build: pull while there's junk worth having and nobody's on top of us.
    const useful = g.loose.some(
      (l) =>
        l.shy <= 0 &&
        l.pulled < 0 &&
        flat(l.p, me.p) < 6.8 &&
        placeFor(me.parts, me.plan, l.id)?.out === null,
    );
    const weak = o.parts.some((q) => q.hp < q.max * 0.34) && gap < 2.8;
    const armed = me.parts.some((q) => q.slot === "armR" || q.slot === "armL");
    const need = me.parts.length < 3 || !armed ? 1 : me.parts.length < s.want ? 0.45 : 0;
    const clear = gap > 3 || o.stun > 0.4 || o.floor > 0.4 || (a?.phase === "rest" && gap > 1.6);
    if (this.pullT > 0) {
      this.pullT -= dt;
      const threat = a && a.phase !== "rest" && this.seen > s.react && gap < 2.5;
      if (!threat && (useful || weak)) {
        out.magnet = true;
        // Edge away while drawing it in.
        if (gap < 4) go(-ux, -uz);
        else go(-uz * this.strafe, ux * this.strafe);
        out.x *= 0.8;
        out.z *= 0.8;
        return out;
      }
      this.pullT = 0;
    }
    if (weak && r() < s.tricks * 0.05 * (o.act ? 0.4 : 1)) {
      this.pullT = 0.75;
    } else if (useful && need > 0 && (clear || (need === 1 && r() < 0.06)) && r() < 0.25) {
      this.pullT = need === 1 ? 1.4 : 0.8;
    }
    if (!useful && need === 1) {
      // Go and find something.
      let best = 1e9;
      let tx = 0;
      let tz = 0;
      for (const l of g.loose) {
        if (!placeFor(me.parts, me.plan, l.id)) continue;
        const c = flat(l.p, me.p) + Math.max(0, 5 - flat(l.p, o.p)) * 1.5;
        if (c < best) {
          best = c;
          tx = l.p.x - me.p.x;
          tz = l.p.z - me.p.z;
        }
      }
      if (best < 1e8 && armed === false) {
        go(tx, tz);
        return out;
      }
    }

    // Nothing to hit with and somebody close: keep away.
    if (me.parts.length === 0 && gap < 4 && o.parts.length > 0) {
      go(
        -ux - uz * this.strafe * 0.8 - me.p.x * 0.06,
        -uz + ux * this.strafe * 0.8 - me.p.z * 0.06,
      );
      return out;
    }

    // Fight.
    const [move] = g.swing(me);
    const reach = move.arc === 0 ? 1.6 : move.range + 0.7 - me.d.radius;
    if (gap < reach || r() < s.mash * 0.02) {
      if (this.tapWait <= 0) {
        this.tapWait = s.tap * (0.8 + r() * 0.5);
        out.swing = !me.swingWas;
      }
      // Stay to one side of it.
      go(-uz * this.strafe * 0.5 + ux * 0.4, ux * this.strafe * 0.5 + uz * 0.4);
      out.x *= 0.6;
      out.z *= 0.6;
    } else {
      const arm =
        me.parts.find((q) => q.slot === "armR") ?? me.parts.find((q) => q.slot === "armL");
      if (
        arm &&
        gap > 2.5 &&
        gap < 8 &&
        (arm.hp < arm.max * 0.3 || me.parts.length > 5) &&
        r() < s.tricks * 0.012
      )
        this.hold = 0.55;
      if (this.hold > 0) out.swing = true;
      // Round behind a thing that's armoured in front.
      const round = o.plan === "quad" ? 0.75 : 0.25;
      go(ux - uz * this.strafe * round, uz + ux * this.strafe * round);
      if (g.place.crane && g.devices.crane.wait <= 0 && s.tricks > 0.3) {
        const c = g.place.crane;
        const cx = c.x - me.p.x;
        const cz = c.z - me.p.z;
        if (Math.hypot(cx, cz) > 0.5) go(cx, cz);
        else go(0, 0);
      }
    }
    return out;
  }
}
