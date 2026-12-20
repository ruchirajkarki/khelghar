"use client";

import { CIRCLE, type Control, GLIDE, groundAt, type Score, SPEED } from "@khelghar/paragliding";
/**
 * The flying screen, for solo and online: the sky (SkyView), the numbers a
 * pilot needs (height, climb, distance, whether you can glide to the field),
 * and the controls. Hold Circle to turn (climb in rising air), hold Speed bar
 * to go faster and lose height, let go to glide.
 *
 * Keys: Up / W / Space = circle, Down / S / Shift = speed bar.
 * Touch: hold the left half of the sky to circle, the right half for speed.
 */
import { useEffect, useRef, useState } from "react";
import { useGameStage } from "@/components/game-stage";
import { useTheme } from "@/components/theme/theme-provider";
import { playSound } from "@/lib/sound";
import { SOUNDS } from "./look";
import type { FlightSession } from "./session";
import { SkyView } from "./sky-view";
import { Vario } from "./vario";

interface Hud {
  alt: number;
  agl: number;
  vario: number;
  toGo: number;
  arrival: number;
  seconds: number;
  birds: number;
  cloud: boolean;
  control: Control;
  launched: boolean;
  score: Score | null;
}

const CIRCLE_KEYS = new Set(["ArrowUp", "KeyW", "Space"]);
const SPEED_KEYS = new Set(["ArrowDown", "KeyS", "ShiftLeft", "ShiftRight"]);

export function FlightScreen({
  session,
  onLanded,
  extra,
}: {
  session: FlightSession;
  onLanded?: (score: Score) => void;
  /** Shown under the sky after you land (waiting for others, buttons). */
  extra?: React.ReactNode;
}) {
  const { theme, soundOn } = useTheme();
  const { full } = useGameStage();
  const holder = useRef<HTMLDivElement>(null);
  const view = useRef<SkyView | null>(null);
  const sessionRef = useRef(session);
  const [hud, setHud] = useState<Hud | null>(null);
  const press = useRef({
    circleKeys: new Set<string>(),
    speedKeys: new Set<string>(),
    circleTouch: 0,
    speedTouch: 0,
  });
  const [buttons, setButtons] = useState<Control>(GLIDE);
  const soundRef = useRef(soundOn);
  const landedRef = useRef(onLanded);

  useEffect(() => {
    sessionRef.current = session;
    soundRef.current = soundOn;
    landedRef.current = onLanded;
  });

  // The canvas.
  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const v = new SkyView(theme, () => sessionRef.current);
    view.current = v;
    void v.mount(el);
    return () => {
      v.destroy();
      view.current = null;
    };
    // The view follows theme changes through setTheme below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => view.current?.setTheme(theme), [theme]);

  // The physics clock, sounds and the numbers.
  useEffect(() => {
    let raf = 0;
    const vario = new Vario();
    let lastHit = -1;
    let wasInCloud = false;
    let launched = false;
    let reported = false;
    let lastHud = 0;
    const loop = () => {
      const s = sessionRef.current;
      const p = press.current;
      const circle = p.circleKeys.size > 0 || p.circleTouch > 0;
      const speed = p.speedKeys.size > 0 || p.speedTouch > 0;
      s.held = circle ? CIRCLE : speed ? SPEED : GLIDE;
      const now = performance.now();
      s.frame(now);
      const me = s.me;
      const sound = soundRef.current;
      if (!launched && s.clock >= 0) {
        launched = true;
        if (sound) playSound(SOUNDS.launch);
      }
      if (launched && !me.landed) vario.update(me.vario, sound);
      if (me.lastHitStep !== lastHit) {
        if (me.lastHitStep > 0 && sound) playSound(SOUNDS.bird);
        lastHit = me.lastHitStep;
      }
      if (me.inCloud && !wasInCloud && sound) playSound(SOUNDS.cloud);
      wasInCloud = me.inCloud;
      if (me.landed && !reported) {
        reported = true;
        const score = s.myScore()!;
        if (sound) playSound(me.landing!.kind === "lake" ? SOUNDS.splash : SOUNDS.land);
        landedRef.current?.(score);
      }
      if (now - lastHud > 100) {
        lastHud = now;
        setHud({
          alt: me.y,
          agl: me.y - groundAt(s.sky, me.x),
          vario: me.vario,
          toGo: s.sky.targetX - me.x,
          arrival: me.arrivalHeight(),
          seconds: me.t,
          birds: me.birdsHit,
          cloud: me.inCloud,
          control: me.control,
          launched: s.clock >= 0,
          score: me.landed ? s.myScore() : null,
        });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Keyboard.
  useEffect(() => {
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (typing(e)) return;
      if (CIRCLE_KEYS.has(e.code)) press.current.circleKeys.add(e.code);
      else if (SPEED_KEYS.has(e.code)) press.current.speedKeys.add(e.code);
      else return;
      e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      press.current.circleKeys.delete(e.code);
      press.current.speedKeys.delete(e.code);
    };
    const blur = () => {
      press.current.circleKeys.clear();
      press.current.speedKeys.clear();
      press.current.circleTouch = 0;
      press.current.speedTouch = 0;
      setButtons(GLIDE);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  // Touch or mouse on the sky: left half circles, right half speed bar.
  const pointers = useRef(new Map<number, Control>());
  const recount = () => {
    let c = 0;
    let s = 0;
    for (const v of pointers.current.values()) {
      if (v === CIRCLE) c++;
      else s++;
    }
    press.current.circleTouch = c;
    press.current.speedTouch = s;
    setButtons(c ? CIRCLE : s ? SPEED : GLIDE);
  };
  const onDown = (e: React.PointerEvent<HTMLElement>, control?: Control) => {
    const r = e.currentTarget.getBoundingClientRect();
    const c = control ?? (e.clientX - r.left < r.width / 2 ? CIRCLE : SPEED);
    pointers.current.set(e.pointerId, c);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    recount();
  };
  const onUp = (e: React.PointerEvent<HTMLElement>) => {
    pointers.current.delete(e.pointerId);
    recount();
  };

  const h = hud;
  const reach =
    h && h.toGo > 0
      ? h.arrival >= 40
        ? { text: `Field in reach: arrive ${Math.round(h.arrival)} m high`, tone: "text-accent" }
        : h.arrival >= 0
          ? { text: "Just in reach of the field", tone: "text-fg" }
          : {
              text: `Need ${Math.round(-h.arrival)} m more height: find a thermal`,
              tone: "text-danger",
            }
      : null;

  return (
    <div className={full ? "flex min-h-0 flex-1 flex-col gap-3" : "space-y-3"}>
      <div
        className={
          full
            ? "relative flex min-h-[56dvh] flex-1 flex-col overflow-hidden rounded-md ring-1 ring-line lg:min-h-[260px]"
            : "relative overflow-hidden rounded-md ring-1 ring-line"
        }
      >
        <div
          ref={holder}
          className={
            full
              ? "min-h-[56dvh] w-full flex-1 select-none lg:min-h-[260px]"
              : "h-[62vh] min-h-[340px] w-full select-none sm:h-[520px]"
          }
          onPointerDown={(e) => onDown(e)}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onContextMenu={(e) => e.preventDefault()}
          role="application"
          aria-label="Paragliding sky. Hold the left half or the Up key to circle, the right half or the Down key for the speed bar."
        />
        {h && (
          <div className="pointer-events-none absolute inset-x-3 top-12 flex flex-wrap gap-2 text-xs font-semibold sm:text-sm">
            <Gauge
              label="Height"
              value={`${Math.round(h.alt)} m`}
              sub={`${Math.max(0, Math.round(h.agl))} m above ground`}
            />
            <Gauge
              label="Climb"
              value={`${h.vario >= 0 ? "+" : ""}${h.vario.toFixed(1)} m/s`}
              tone={h.vario > 0.2 ? "text-accent" : h.vario < -2.5 ? "text-danger" : undefined}
            />
            <Gauge
              label="To target"
              value={h.toGo > 0 ? `${(h.toGo / 1000).toFixed(2)} km` : "Over the field"}
            />
            {h.birds > 0 && <Gauge label="Birds hit" value={String(h.birds)} tone="text-danger" />}
          </div>
        )}
        {h?.cloud && (
          <p className="pointer-events-none absolute inset-x-0 top-1/2 text-center text-lg font-bold text-black/70">
            In the cloud! Speed bar or glide out.
          </p>
        )}
        {h?.score && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 text-center">
            <p className="inline-block rounded-[5px] bg-black/55 px-4 py-2 font-semibold text-white">
              {landingLine(h.score)} · {h.score.total} points
            </p>
          </div>
        )}
      </div>

      {reach && !h?.score && (
        <p className={`text-center text-sm font-semibold ${reach.tone}`}>{reach.text}</p>
      )}

      {!h?.score && (
        <div className="grid grid-cols-2 gap-3">
          <HoldButton
            label="Circle"
            hint="Climb in rising air · ↑ or Space"
            active={buttons === CIRCLE || h?.control === CIRCLE}
            onDown={(e) => onDown(e, CIRCLE)}
            onUp={onUp}
          />
          <HoldButton
            label="Speed bar"
            hint="Faster, lose height · ↓ or Shift"
            active={buttons === SPEED || h?.control === SPEED}
            onDown={(e) => onDown(e, SPEED)}
            onUp={onUp}
          />
        </div>
      )}
      {extra}
    </div>
  );
}

function Gauge({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: string;
}) {
  return (
    <div className="rounded-[5px] bg-surface/85 px-3 py-1.5 ring-1 ring-line backdrop-blur">
      <p className="text-[10px] uppercase tracking-wider text-muted">{label}</p>
      <p className={`tabular-nums ${tone ?? "text-fg"}`}>{value}</p>
      {sub && <p className="text-[10px] font-normal text-muted">{sub}</p>}
    </div>
  );
}

function HoldButton({
  label,
  hint,
  active,
  onDown,
  onUp,
}: {
  label: string;
  hint: string;
  active: boolean;
  onDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onUp: (e: React.PointerEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      className={`select-none rounded-md px-4 py-4 text-center ring-1 transition ${
        active ? "bg-accent text-accent-fg ring-accent" : "bg-surface text-fg ring-line"
      }`}
      style={{ touchAction: "none" }}
      onPointerDown={onDown}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={onUp}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="block text-lg font-bold">{label}</span>
      <span className={`block text-xs ${active ? "text-accent-fg/80" : "text-muted"}`}>{hint}</span>
    </button>
  );
}

export function landingLine(s: Score): string {
  if (s.kind === "field") {
    const m = Math.abs(s.metresFromTarget);
    return m < 3
      ? "Right on the target!"
      : `Landed ${m} m ${s.metresFromTarget < 0 ? "short of" : "past"} the target`;
  }
  if (s.kind === "lake") return "Splash! Into Phewa Lake";
  if (s.kind === "timeout") return "Out of time";
  return "Landed short of the field";
}
