/**
 * Words and marks laid over the ride, moved straight on the page each frame so
 * React doesn't have to. Everything here also has a shape or a word, never
 * only a colour or a sound.
 */
import { ahead, type Ride, type RideEvent } from "@khelghar/sandhook";
import { Vector3 } from "three";
import type { Controls } from "./controls";
import type { View } from "./view";

const NS = "http://www.w3.org/2000/svg";
const ROUND = 2 * Math.PI * 34;

function div(parent: HTMLElement, css: string, text = "") {
  const d = document.createElement("div");
  d.style.cssText = `position:absolute;pointer-events:none;${css}`;
  d.textContent = text;
  parent.appendChild(d);
  return d;
}

/** A round mark with one or two arcs that fill. */
class Dial {
  readonly el: HTMLElement;
  readonly word: HTMLElement;
  private outer: SVGCircleElement;
  private inner: SVGCircleElement;

  constructor(parent: HTMLElement) {
    this.el = div(
      parent,
      "left:0;top:0;width:88px;height:88px;margin:-44px 0 0 -44px;opacity:0;transition:opacity .12s;will-change:transform",
    );
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 88 88");
    svg.style.cssText =
      "width:88px;height:88px;display:block;transform:rotate(-90deg);filter:drop-shadow(0 1px 2px rgba(20,8,0,.75))";
    const ring = (r: number, w: number, c: string) => {
      const k = document.createElementNS(NS, "circle");
      k.setAttribute("cx", "44");
      k.setAttribute("cy", "44");
      k.setAttribute("r", String(r));
      k.setAttribute("fill", "none");
      k.setAttribute("stroke", c);
      k.setAttribute("stroke-width", String(w));
      svg.appendChild(k);
      return k;
    };
    ring(34, 7, "rgba(30,14,4,.5)");
    this.outer = ring(34, 5, "#fff3da");
    this.inner = ring(25, 3.5, "#ffc46b");
    for (const k of [this.outer, this.inner]) k.setAttribute("stroke-dasharray", "0 999");
    this.el.appendChild(svg);
    this.word = div(
      this.el,
      "left:50%;top:92px;transform:translateX(-50%);white-space:nowrap;font-weight:700;font-size:17px;color:#fff6e4;text-shadow:0 1px 3px rgba(20,8,0,.95),0 0 14px rgba(20,8,0,.6)",
    );
  }

  set(x: number, y: number, outer: number, inner: number, word: string, tone = "#fff3da") {
    this.el.style.opacity = "1";
    this.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    this.outer.setAttribute(
      "stroke-dasharray",
      `${(Math.max(0, Math.min(1, outer)) * ROUND).toFixed(1)} 999`,
    );
    this.outer.setAttribute("stroke", tone);
    this.inner.setAttribute(
      "stroke-dasharray",
      `${(Math.max(0, Math.min(1, inner)) * 2 * Math.PI * 25).toFixed(1)} 999`,
    );
    if (this.word.textContent !== word) this.word.textContent = word;
  }

  hide() {
    this.el.style.opacity = "0";
  }
}

/** Shown a few times each, then never again. */
export type Hint =
  | "lean"
  | "throw"
  | "rope"
  | "vault"
  | "cling"
  | "heave"
  | "glory"
  | "call"
  | "dive"
  | "leap"
  | "herd"
  | "charge"
  | "shuffle"
  | "raider"
  | "tow"
  | "tire"
  | "spin";

const HINTS: Record<Hint, [touch: string, keys: string]> = {
  lean: ["Hold and slide to lean", "A and D lean, hold Space to crouch"],
  throw: ["Hold to throw the hook", "Hold Space to throw the hook"],
  rope: ["Keep holding. Swing wide to whip past", "Keep holding Space. Swing wide with A and D"],
  tire: ["Lean against the rope to tire it", "Lean against the rope to tire it"],
  vault: ["Let go to jump across", "Let go of Space to jump across"],
  cling: ["Hold on when it bucks. Let go to run", "Hold Space when it bucks. Let go to run"],
  shuffle: ["Hold and slide to edge round", "A and D to edge round"],
  heave: [
    "Hold and drag down to pull. Ease off when it clenches",
    "Hold Space to pull, S to haul. Ease off when it clenches",
  ],
  glory: ["Hold. Let go at the top of the leap", "Hold Space. Let go at the top of the leap"],
  call: ["Hold to call", "Hold Space to call"],
  dive: ["Hold to dive under the rock", "Hold Space to dive under the rock"],
  leap: ["Hold to gather, let go to leap", "Hold Space to gather, let go to leap"],
  herd: [
    "Slide to hop across. Hold to lie flat under cables",
    "A and D hop across. Hold Space under cables",
  ],
  charge: ["Hold to charge the patched wall", "Hold Space to charge the patched wall"],
  raider: ["Hook their mast, then lean away", "Hook their mast, then lean away"],
  tow: [
    "Slide to line up with the iron, then hold",
    "A and D line up with the iron, then hold Space",
  ],
  spin: ["In the air, slide to spin", "In the air, A and D spin"],
};

export class Hud {
  private el: HTMLElement;
  private ring: Dial;
  private work: Dial;
  private strain: Dial;
  private hint: HTMLElement;
  private pop: HTMLElement;
  private popFor = 0;
  private edge: HTMLElement;
  private breath: HTMLElement;
  private breathBar: HTMLElement;
  private breathWord: HTMLElement;
  private hand: HTMLElement;
  private at = { x: 0, y: 0 };
  private showing: Hint | null = null;
  private until = 0;
  private seen: Map<Hint, number>;
  onSeen: ((h: Hint) => void) | null = null;
  private reduced: boolean;

  constructor(parent: HTMLElement, seen: readonly string[], reduced: boolean) {
    this.reduced = reduced;
    this.seen = new Map(seen.map((s) => [s as Hint, 9]));
    this.el = div(parent, "inset:0;overflow:hidden;font-family:inherit");
    this.ring = new Dial(this.el);
    this.strain = new Dial(this.el);
    this.work = new Dial(this.el);
    this.hint = div(
      this.el,
      "left:50%;top:calc(env(safe-area-inset-top,0px) + 112px);transform:translateX(-50%);max-width:min(86%,460px);text-align:center;font-weight:700;font-size:19px;line-height:1.25;color:#fff6e4;text-shadow:0 1px 3px rgba(20,8,0,.95),0 0 18px rgba(20,8,0,.75);opacity:0;transition:opacity .25s;text-wrap:balance",
    );
    this.pop = div(
      this.el,
      "left:50%;top:31%;transform:translateX(-50%);text-align:center;font-weight:700;font-size:20px;color:#fff6e4;text-shadow:0 1px 3px rgba(20,8,0,.95),0 0 18px rgba(20,8,0,.75);opacity:0;transition:opacity .2s;white-space:nowrap",
    );
    this.edge = div(
      this.el,
      "left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;opacity:0;transition:opacity .2s",
    );
    this.edge.innerHTML =
      '<svg viewBox="0 0 34 34" style="width:34px;height:34px;filter:drop-shadow(0 1px 2px rgba(20,8,0,.8))"><path d="M7 5 L29 17 L7 29 L13 17 Z" fill="#fff3da" stroke="rgba(40,18,4,.6)"/></svg>';
    this.breath = div(
      this.el,
      "left:50%;top:calc(env(safe-area-inset-top,0px) + 58px);transform:translateX(-50%);width:min(44%,190px);opacity:0;transition:opacity .3s;text-align:center;color:#fff6e4;font-size:13px;font-weight:600;text-shadow:0 1px 3px rgba(20,8,0,.95)",
    );
    const bar = document.createElement("div");
    bar.style.cssText =
      "height:5px;border-radius:3px;background:rgba(30,14,4,.55);overflow:hidden;box-shadow:0 0 0 1px rgba(255,243,218,.35)";
    this.breathBar = document.createElement("div");
    this.breathBar.style.cssText =
      "height:100%;width:100%;background:#fff3da;transform-origin:left";
    bar.appendChild(this.breathBar);
    this.breathWord = document.createElement("div");
    this.breathWord.style.cssText = "margin-top:3px";
    this.breath.append(bar, this.breathWord);
    this.hand = div(
      this.el,
      "left:0;top:0;width:58px;height:58px;margin:-29px 0 0 -29px;border-radius:50%;border:2.5px solid rgba(255,243,218,.85);background:rgba(255,243,218,.14);opacity:0;box-shadow:0 0 0 1px rgba(40,18,4,.35)",
    );
  }

  private teach(h: Hint, ride: Ride) {
    if (this.showing === h) {
      this.until = ride.time + 1.2;
      return;
    }
    const n = this.seen.get(h) ?? 0;
    if (n >= 3 || (this.showing && ride.time < this.until - 0.9)) return;
    this.showing = h;
    this.until = ride.time + 3;
    this.seen.set(h, n + 1);
    if (n + 1 >= 3) this.onSeen?.(h);
  }

  say(text: string, seconds = 1.5) {
    this.pop.textContent = text;
    this.pop.style.opacity = "1";
    this.popFor = seconds;
  }

  react(e: RideEvent, ride: Ride) {
    switch (e.type) {
      case "trick":
        this.say(`${e.name[0].toUpperCase()}${e.name.slice(1)}, ${e.points}`);
        break;
      case "flag":
        if (e.run > 1) this.say(`${e.run} flags in a row`, 1);
        break;
      case "snap":
        this.say("The rope snapped");
        break;
      case "cut":
        this.say("They cut your rope");
        break;
      case "miss":
        this.say("Missed you", 1);
        break;
      case "winded":
        if (e.beast === 0) this.say("It's tiring. Go in", 1.8);
        break;
      case "spike":
        this.say(
          e.left
            ? e.left === 1
              ? "One more to go"
              : `Out. ${e.left} to go`
            : "That's the last one",
          2.2,
        );
        break;
      case "thrown":
        this.say("Thrown off", 1.2);
        break;
      case "slip":
        this.say("Your hands slipped", 1.2);
        break;
      case "capsize":
        this.say("Over they go", 1.8);
        break;
      case "great":
        this.say(e.n < 5 ? `${e.n} of 5` : "Something is waking", 2.4);
        break;
      case "wake":
        this.say("Ride", 1.6);
        break;
      case "hit":
        this.say(e.kind === "gap" ? "Too late. Again" : "Ouch", 1.2);
        break;
      case "glory":
        this.say(e.quality > 0.75 ? "Perfect" : e.quality > 0.3 ? "Free" : "Free", 2);
        break;
      case "raider":
        this.say("Raiders", 1.6);
        this.teach("raider", ride);
        break;
    }
  }

  private place(view: View, p: { x: number; y: number; z: number }, w: number, h: number): boolean {
    if (!view.onScreen(p, this.at)) return false;
    this.at.x *= w;
    this.at.y *= h;
    return this.at.x > -60 && this.at.x < w + 60 && this.at.y > -60 && this.at.y < h + 60;
  }

  update(ride: Ride, view: View, hands: Controls, dt: number) {
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    const { rope, mode, me } = ride;
    const beast = ride.beast;
    if (this.popFor > 0) {
      this.popFor -= dt;
      if (this.popFor <= 0) this.pop.style.opacity = "0";
    }

    // What the hook would catch, and the jump across.
    let ring = false;
    if (mode === "board" && ride.after < 0) {
      if (ride.target && !ride.hooked) {
        const p = ride.ringOf(ring_, ride.target);
        if (this.place(view, p, w, h)) {
          const beat = this.reduced ? 0.75 : 0.6 + 0.4 * Math.abs(Math.sin(ride.time * 5));
          this.ring.set(this.at.x, this.at.y, 1, beat, "Hold");
          ring = true;
        }
        this.teach(ride.target.kind === "raider" ? "raider" : "throw", ride);
      } else if (ride.canVault) {
        const b = ride.beasts[ride.hooked?.i ?? 0];
        const p = b.skin(ring_, ride.f, b.shape.length * 0.7, me.z > b.pos.z ? 0.6 : -0.6, 0.6);
        if (this.place(view, p, w, h)) {
          this.ring.set(this.at.x, this.at.y, 1, 1, "Let go");
          ring = true;
        }
        this.teach("vault", ride);
      } else if (ride.hooked && rope.held) this.teach(ride.time % 9 > 5 ? "tire" : "rope", ride);
      else if (ride.time < 5) this.teach("lean", ride);
      else if (!ride.board.grounded && ride.board.air > 0.35) this.teach("spin", ride);
      if (ride.canCall && this.place(view, me, w, h)) {
        this.ring.set(this.at.x, this.at.y - 40, 1, ride.calling / 0.45, "Hold to call");
        ring = true;
        this.teach("call", ride);
      }
    }
    if (!ring) this.ring.hide();

    // The rope, as it sings.
    if (mode === "board" && ride.hooked && rope.strain > 0.12 && this.place(view, me, w, h)) {
      this.strain.set(
        this.at.x + 58,
        this.at.y - 52,
        rope.strain,
        0,
        rope.strain > 0.55 ? "Let go!" : "Singing",
        rope.strain > 0.55 ? "#ff8a5c" : "#ffd08a",
      );
    } else this.strain.hide();

    // Work on a back.
    let work = false;
    if (
      (mode === "back" || mode === "heave" || mode === "glory" || mode === "mount") &&
      this.place(view, me, w, h)
    ) {
      const x = Math.min(w - 60, Math.max(60, this.at.x));
      const y = Math.min(h - 150, Math.max(130, this.at.y - 132));
      if (mode === "back") {
        const t = ride.trick;
        if (t.phase !== "rest") {
          const word =
            t.kind === "roll"
              ? t.side > 0
                ? "Lean left"
                : "Lean right"
              : t.kind === "arc" && t.phase === "act" && beast && beast.vel.y > 3
                ? "Run"
                : "Hold on";
          const whole = (beast?.shape.tell ?? 1) * (ride.gentle ? 1.5 : 1);
          this.work.set(
            x,
            y,
            t.phase === "tell" ? t.t / whole : 1,
            ride.arms,
            word,
            t.phase === "act" ? "#ff9d66" : "#fff3da",
          );
          work = true;
          this.teach("cling", ride);
        } else if (ride.blocked > 0.1) this.teach("shuffle", ride);
        else if (ride.canVault) {
          this.work.set(x, y, 1, 1, "Let go to hop");
          work = true;
        }
      } else if (mode === "heave") {
        this.work.set(
          x,
          y,
          ride.out,
          ride.arms,
          ride.stun > 0 ? "Slipped" : ride.soft ? "Pull" : "Ease off",
          ride.soft ? "#fff3da" : "#ff8a5c",
        );
        work = true;
        this.teach("heave", ride);
      } else if (mode === "glory") {
        this.teach("glory", ride);
        if (beast?.flying && ride.clock > 2.4) {
          this.work.set(
            x,
            y,
            Math.max(0, 1 - Math.abs(beast.vel.y - 1) / 14),
            0,
            beast.vel.y < 4 ? "Now" : "Wait",
          );
          work = true;
        }
      } else if (ride.great) {
        const g = ride.great;
        const off = Math.atan2(Math.sin(g.want - g.round), Math.cos(g.want - g.round));
        const lined = Math.abs(off) < 0.42;
        this.work.set(
          x,
          y,
          ride.out,
          g.arms,
          g.stun > 0
            ? "Slipped"
            : !lined
              ? off > 0
                ? "Slide right"
                : "Slide left"
              : g.soft
                ? "Pull"
                : "Ease off",
          g.soft ? "#fff3da" : "#ff8a5c",
        );
        work = true;
        this.teach("tow", ride);
      } else {
        const z = ahead(ride);
        const m = ride.mount;
        const id = ride.quest.friend;
        if (id === "moller") {
          this.teach("dive", ride);
          if (z && z.x - me.x < 46 && z.x > me.x) {
            this.work.set(x, y, 1 - (z.x - me.x) / 46, m.air, "Dive");
            work = true;
          }
        } else if (id === "kesh") {
          this.teach("leap", ride);
          if (z && beast) {
            const left = z.x - beast.pos.x;
            if (left < 70 && !beast.flying) {
              this.work.set(
                x,
                y,
                m.charge,
                Math.max(0, 1 - left / 70),
                left < 17 ? "Leap" : "Gather",
              );
              work = true;
            }
          }
        } else if (id === "tarrow") {
          this.teach("herd", ride);
          if (z && z.x - me.x < 60 && z.x > me.x) {
            const danger = z.kind === "cable" || z.at === m.lane;
            this.work.set(
              x,
              y,
              1 - (z.x - me.x) / 60,
              0,
              z.kind === "cable" ? "Lie flat" : danger ? "Hop" : "Stay",
              danger ? "#ff9d66" : "#fff3da",
            );
            work = true;
          }
        } else if (id === "grindle") {
          this.teach("charge", ride);
          if (z && z.x - me.x < 80 && z.x > me.x) {
            this.work.set(x, y, m.charge, m.air, m.charge > 0.55 ? "Through!" : "Charge");
            work = true;
          }
        }
      }
    }
    if (!work) this.work.hide();

    // How much fight it has left.
    const hunting =
      ride.quest.kind === "hunt" &&
      beast &&
      beast.mood !== "free" &&
      ride.after < 0 &&
      (mode === "board" || mode === "thrown");
    this.breath.style.opacity = hunting ? "1" : "0";
    if (hunting && beast) {
      this.breathBar.style.transform = `scaleX(${Math.max(0, beast.puff).toFixed(3)})`;
      const word = beast.puff > 0.5 ? "Too strong to climb" : "Tired: climb on";
      if (this.breathWord.textContent !== word) this.breathWord.textContent = word;
    }

    // An arrow when it's out of sight.
    const goal = hunting
      ? beast?.pos
      : ride.great && !ride.great.waking && mode === "board"
        ? ride.great.irons[ride.great.n]?.at
        : null;
    if (goal) {
      const seen = view.onScreen(goal, this.at);
      if (seen && this.at.x > 0.04 && this.at.x < 0.96 && this.at.y > 0 && this.at.y < 1)
        this.edge.style.opacity = "0";
      else {
        const dx = goal.x - me.x;
        const dz = goal.z - me.z;
        view.camera.getWorldDirection(way);
        const turn = Math.atan2(dz, dx) - Math.atan2(way.z, way.x);
        const s = Math.sin(turn) >= 0 ? 1 : -1;
        this.edge.style.opacity = "0.95";
        this.edge.style.transform = `translate(${s > 0 ? w - 28 : 28}px,${h * 0.42}px) rotate(${s > 0 ? 0 : 180}deg)`;
      }
    } else this.edge.style.opacity = "0";

    // Teaching words, and a ghost of the thumb the first time.
    if (this.showing && ride.time > this.until) this.showing = null;
    if (this.showing) {
      const t =
        HINTS[this.showing][hands.touched || matchMedia("(pointer: coarse)").matches ? 0 : 1];
      if (this.hint.textContent !== t) this.hint.textContent = t;
      this.hint.style.opacity = "1";
    } else this.hint.style.opacity = "0";
    const ghost = this.showing === "lean" && !hands.hold;
    if (ghost) {
      this.hand.style.opacity = "0.9";
      this.hand.style.transform = `translate(${w / 2 + (this.reduced ? 0 : Math.sin(ride.time * 2.4) * 52)}px,${h * 0.7}px)`;
    } else if (hands.thumb && hands.touched) {
      const r = this.el.getBoundingClientRect();
      this.hand.style.opacity = "0.5";
      this.hand.style.transform = `translate(${hands.thumb.x - r.left}px,${hands.thumb.y - r.top}px)`;
    } else this.hand.style.opacity = "0";
  }

  show(on: boolean) {
    this.el.style.visibility = on ? "visible" : "hidden";
  }

  dispose() {
    this.el.remove();
  }
}

const ring_ = { x: 0, y: 0, z: 0 };
const way = new Vector3();
