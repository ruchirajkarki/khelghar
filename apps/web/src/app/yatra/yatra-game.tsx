"use client";

import {
  type Action,
  act,
  basketSize,
  canBuild,
  costText,
  friendshipLabel,
  getRegion,
  homeScore,
  homeTitle,
  isYatraState,
  MAX_HOME_SCORE,
  newGame,
  nextStep,
  nodeLeft,
  type Obstacle,
  obstacles,
  PART_INFO,
  PARTS,
  type Part,
  RESOURCE_INFO,
  RESOURCES,
  type Target,
  targetAt,
  VILLAGERS,
  walk,
  type YatraEvent,
  type YatraState,
} from "@khelghar/yatra";
import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useGameStage } from "@/components/game-stage";
import { useTheme } from "@/components/theme/theme-provider";
import { countVisit } from "@/lib/count-play";
import { clearSave, createSaver, loadSave } from "@/lib/game-save";
import { playSound } from "@/lib/sound";
import { yatraLook } from "./look";
import type { WorldView } from "./world-view";

const GAME = "yatra";
const SPEED = 4.4;
const WORK_MS = 650;

type Panel =
  | { kind: "intro" }
  | { kind: "talk"; villager: string; lines: string[]; page: number; thanked?: string }
  | { kind: "spot"; label: string; href: string }
  | { kind: "build"; atHome: boolean }
  | { kind: "journal" }
  | null;

export function YatraGame() {
  const { theme, soundOn } = useTheme();
  const { full } = useGameStage();
  const [game, setGame] = useState<YatraState | null>(null);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [touch, setTouch] = useState(false);
  const [noWebgl, setNoWebgl] = useState(false);

  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<WorldView | null>(null);
  const gameRef = useRef<YatraState | null>(null);
  const panelRef = useRef<Panel>(null);
  const posRef = useRef({ x: 0, z: 0, facing: 0 });
  const keys = useRef(new Set<string>());
  const stick = useRef({ x: 0, y: 0 });
  const workUntil = useRef(0);
  const targetRef = useRef<Target | null>(null);
  const obsRef = useRef<Obstacle[]>([]);
  const lastSync = useRef(0);
  const saverRef = useRef<ReturnType<typeof createSaver<YatraState>> | null>(null);
  const soundRef = useRef(soundOn);
  const themeRef = useRef(theme);
  const actRef = useRef<() => void>(() => {});

  const region = useMemo(() => getRegion(game?.region ?? "bandipur"), [game?.region]);

  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);
  useEffect(() => {
    themeRef.current = theme;
    viewRef.current?.setLook(yatraLook(theme));
  }, [theme]);
  useEffect(() => {
    panelRef.current = panel;
  }, [panel]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTouch(window.matchMedia("(pointer: coarse)").matches);
  }, []);

  const showToast = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast((t) => (t === text ? null : t)), 2400);
  }, []);

  const commit = useCallback((next: YatraState) => {
    const prev = gameRef.current;
    gameRef.current = next;
    setGame(next);
    saverRef.current?.save(next);
    if (!prev || prev.home !== next.home) {
      obsRef.current = obstacles(getRegion(next.region), next.home);
      viewRef.current?.setHome(next.home);
    }
  }, []);

  const sound = useCallback((kind: "place" | "move" | "win" | "capture", vol = 0.4) => {
    if (soundRef.current) playSound(themeRef.current.sounds[kind], vol);
  }, []);

  /** Run an action from where the player stands now. */
  const run = useCallback(
    (action: Action): YatraEvent[] | null => {
      const g = gameRef.current;
      if (!g) return null;
      const now = Date.now();
      const moved = act(g, { type: "move", pose: { ...posRef.current } }, now);
      const r = act(moved.ok ? moved.state : g, action, now);
      if (!r.ok) {
        showToast(r.error);
        return null;
      }
      countVisit("yatra");
      commit(r.state);
      return r.events;
    },
    [commit, showToast],
  );

  // ---- load the save ----
  useEffect(() => {
    let cancelled = false;
    void loadSave(GAME, isYatraState).then(({ save, signedIn: si }) => {
      if (cancelled) return;
      setSignedIn(si);
      saverRef.current = createSaver<YatraState>(GAME, { signedIn: si });
      const g = save?.data ?? newGame(Date.now());
      posRef.current = { ...g.player };
      gameRef.current = g;
      obsRef.current = obstacles(getRegion(g.region), g.home);
      setGame(g);
      if (!save) setPanel({ kind: "intro" });
      else if (Date.now() - save.savedAt > 6 * 3_600_000)
        showToast(`Welcome back to ${getRegion(g.region).name}.`);
      setLoading(false);
    });
    return () => {
      cancelled = true;
      saverRef.current?.dispose();
    };
  }, [showToast]);

  // ---- the 3D view ----
  const ready = !loading && game !== null;
  useEffect(() => {
    if (!ready || !hostRef.current) return;
    let view: WorldView | null = null;
    let disposed = false;
    let ro: ResizeObserver | null = null;
    void import("./world-view").then(({ WorldView }) => {
      if (disposed || !hostRef.current || !gameRef.current) return;
      const g = gameRef.current;
      view = new WorldView(hostRef.current, getRegion(g.region), yatraLook(themeRef.current));
      if (!view.ok) {
        setNoWebgl(true);
        return;
      }
      view.yaw = 0;
      view.setHome(g.home);
      viewRef.current = view;
      ro = new ResizeObserver(() => view?.resize());
      ro.observe(hostRef.current);
    });
    return () => {
      disposed = true;
      ro?.disconnect();
      view?.dispose();
      viewRef.current = null;
    };
  }, [ready]);

  // ---- the loop: input, walking, what's in reach, drawing ----
  useEffect(() => {
    if (!ready) return;
    let raf = 0;
    let last = performance.now();
    let fillTick = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const g = gameRef.current;
      const view = viewRef.current;
      if (g && view) {
        const R = getRegion(g.region);
        const k = keys.current;
        let ix = stick.current.x,
          iy = stick.current.y;
        if (k.has("a") || k.has("arrowleft")) ix -= 1;
        if (k.has("d") || k.has("arrowright")) ix += 1;
        if (k.has("w") || k.has("arrowup")) iy -= 1;
        if (k.has("s") || k.has("arrowdown")) iy += 1;
        if (k.has("q")) view.rotate(dt * 1.8);
        if (k.has("e")) view.rotate(-dt * 1.8);
        const len = Math.hypot(ix, iy);
        const busy = panelRef.current !== null || performance.now() < workUntil.current;
        let moving = false;
        if (len > 0.08 && !busy) {
          const n = Math.min(1, len);
          ix = (ix / len) * n;
          iy = (iy / len) * n;
          // Screen up = away from the camera.
          const yaw = view.yaw;
          const dx = (ix * Math.cos(yaw) + iy * Math.sin(yaw)) * SPEED * dt;
          const dz = (-ix * Math.sin(yaw) + iy * Math.cos(yaw)) * SPEED * dt;
          const p = walk(R, obsRef.current, posRef.current, dx, dz);
          if (Math.hypot(p.x - posRef.current.x, p.z - posRef.current.z) > 1e-4) {
            moving = true;
            countVisit("yatra");
            posRef.current = { x: p.x, z: p.z, facing: Math.atan2(dx, dz) };
          }
        }
        // What's in reach.
        const at = { ...g, player: posRef.current };
        const t = targetAt(at, R, Date.now());
        const prev = targetRef.current;
        if (
          t?.id !== prev?.id ||
          (t?.kind === "node" && prev?.kind === "node" && t.left !== prev.left)
        ) {
          targetRef.current = t;
          setTarget(t);
        }
        // Keep the saved position fresh (not every frame).
        if (moving && now - lastSync.current > 3000) {
          lastSync.current = now;
          const r = act(g, { type: "move", pose: { ...posRef.current } }, Date.now());
          if (r.ok) {
            gameRef.current = r.state;
            saverRef.current?.save(r.state);
          }
        }
        if (now - fillTick > 500) {
          fillTick = now;
          for (const n of R.nodes) view.setNodeFill(n.id, nodeLeft(g, n, Date.now()) / n.uses);
        }
        const p = panelRef.current;
        view.frame(
          {
            player: { ...posRef.current, moving, working: performance.now() < workUntil.current },
            target: t ? { x: t.x, z: t.z } : null,
            talkingTo: p?.kind === "talk" ? p.villager : null,
            needsHelp: new Set(R.villagers.map((v) => v.id).filter((id) => !g.people[id]?.helped)),
          },
          dt,
        );
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [ready]);

  // ---- the action button ----
  const doAction = useCallback(() => {
    const t = targetRef.current;
    if (!t || panelRef.current) return;
    if (t.kind === "node") {
      const ev = run({ type: "gather", node: t.id });
      const got = ev?.find((e) => e.kind === "gathered");
      if (got && got.kind === "gathered") {
        workUntil.current = performance.now() + WORK_MS;
        sound("place");
        const info = RESOURCE_INFO[got.resource];
        showToast(`+${got.amount} ${info.label.toLowerCase()}${got.full ? " (basket full)" : ""}`);
      }
    } else if (t.kind === "villager") {
      const ev = run({ type: "talk", villager: t.id });
      const said = ev?.find((e) => e.kind === "said");
      if (said && said.kind === "said") {
        sound("move", 0.3);
        setPanel({ kind: "talk", villager: t.id, lines: said.lines, page: 0 });
        if (said.gift) showToast(`Gift: ${costText(said.gift)}`);
      }
    } else if (t.kind === "spot") {
      setPanel({ kind: "spot", label: t.label, href: t.href });
    } else {
      setPanel({ kind: "build", atHome: true });
    }
  }, [run, showToast, sound]);

  /** The build list; you can plan anywhere but only build at your plot. */
  const openBuild = useCallback(() => {
    const g = gameRef.current;
    if (!g) return;
    const R = getRegion(g.region);
    const p = posRef.current;
    setPanel({
      kind: "build",
      atHome: Math.hypot(p.x - R.home.x, p.z - R.home.z) < R.home.radius + 2,
    });
  }, []);
  const openBuildRef = useRef(openBuild);
  useEffect(() => {
    openBuildRef.current = openBuild;
  }, [openBuild]);
  useEffect(() => {
    actRef.current = doAction;
  }, [doAction]);

  // ---- keyboard ----
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      const k = e.key.toLowerCase();
      if (
        ["w", "a", "s", "d", "q", "e", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(
          k,
        )
      ) {
        keys.current.add(k);
        if (k.startsWith("arrow")) e.preventDefault();
      }
      if (k === " " || k === "enter" || k === "f") {
        if (!panelRef.current) {
          e.preventDefault();
          actRef.current();
        }
      }
      if (k === "escape") setPanel((p) => (p?.kind === "intro" ? p : null));
      if (k === "b" && !panelRef.current) openBuildRef.current();
      if (k === "j" && !panelRef.current) setPanel({ kind: "journal" });
      if (k === "+" || k === "=") viewRef.current?.zoom(-1);
      if (k === "-") viewRef.current?.zoom(1);
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    const blur = () => keys.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  // ---- drag to turn the camera, wheel to zoom ----
  useEffect(() => {
    const host = hostRef.current;
    if (!ready || !host) return;
    let dragging: number | null = null;
    let lastX = 0;
    const down = (e: PointerEvent) => {
      dragging = e.pointerId;
      lastX = e.clientX;
    };
    const move = (e: PointerEvent) => {
      if (dragging !== e.pointerId) return;
      viewRef.current?.rotate(-(e.clientX - lastX) * 0.008);
      lastX = e.clientX;
    };
    const up = (e: PointerEvent) => {
      if (dragging === e.pointerId) dragging = null;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      viewRef.current?.zoom(Math.sign(e.deltaY) * 0.8);
    };
    host.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    host.addEventListener("wheel", wheel, { passive: false });
    return () => {
      host.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      host.removeEventListener("wheel", wheel);
    };
  }, [ready]);

  // ---- panels ----
  const give = useCallback(
    (villager: string) => {
      const ev = run({ type: "give", villager });
      const h = ev?.find((e) => e.kind === "helped");
      if (h && h.kind === "helped") {
        sound("win", 0.5);
        setPanel({ kind: "talk", villager, lines: h.lines, page: 0, thanked: h.reward });
      }
    },
    [run, sound],
  );

  const build = useCallback(
    (part: Part) => {
      const ev = run({ type: "build", part });
      const b = ev?.find((e) => e.kind === "built");
      if (b && b.kind === "built") {
        sound("win", 0.5);
        const g = gameRef.current;
        if (g) posRef.current = { ...g.player };
        showToast(`You built: ${b.name}`);
      }
    },
    [run, showToast, sound],
  );

  const startOver = useCallback(async () => {
    if (
      !window.confirm(
        "Start Yatra over? Your home and everything the villagers remember will be gone.",
      )
    )
      return;
    await clearSave(GAME, signedIn);
    const g = newGame(Date.now());
    posRef.current = { ...g.player };
    commit(g);
    setPanel({ kind: "intro" });
  }, [commit, signedIn]);

  if (loading || !game)
    return <div className="h-[70vh] min-h-[420px] w-full animate-pulse rounded-md bg-surface" />;

  const cap = basketSize(game.home);

  return (
    <div className={full ? "flex min-h-0 flex-1 flex-col gap-2" : "space-y-3"}>
      <div
        className={
          full
            ? "relative min-h-[260px] w-full flex-1 select-none overflow-hidden rounded-md border border-line bg-surface"
            : "relative h-[72vh] min-h-[440px] max-h-[820px] w-full select-none overflow-hidden rounded-md border border-line bg-surface"
        }
        style={{ touchAction: "none" }}
      >
        <div ref={hostRef} className="absolute inset-0" />

        {noWebgl && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            <p>
              This browser can&apos;t draw 3D (WebGL is off or not supported), so Yatra can&apos;t
              run here. Try another browser or device.
            </p>
          </div>
        )}

        {/* Top bar: home and basket */}
        <div className="pointer-events-none absolute inset-x-2 top-2 flex flex-wrap items-start justify-between gap-2">
          <div className="pointer-events-auto rounded-[5px] bg-bg/80 px-3 py-2 text-sm shadow backdrop-blur">
            <div className="font-heading font-semibold">
              {homeTitle(game.home)} <span className="text-muted">· {region.name}</span>
            </div>
            <div className="text-xs text-muted">
              Home {homeScore(game.home)}/{MAX_HOME_SCORE}
            </div>
            <div className="mt-1 flex gap-3">
              {RESOURCES.map((r) => (
                <span
                  key={r}
                  title={`${RESOURCE_INFO[r].label} (${RESOURCE_INFO[r].np})`}
                  className="tabular-nums"
                >
                  <span className="text-muted">{RESOURCE_INFO[r].label}</span> {game.bag[r]}
                  <span className="text-muted">/{cap}</span>
                </span>
              ))}
            </div>
          </div>
          <div className="pointer-events-auto flex gap-2">
            <HudButton label="Build" onClick={openBuild}>
              Build
            </HudButton>
            <HudButton label="Journal" onClick={() => setPanel({ kind: "journal" })}>
              Journal
            </HudButton>
            <HudButton label="Help" onClick={() => setPanel({ kind: "intro" })}>
              Help
            </HudButton>
          </div>
        </div>

        {/* What you can do here */}
        {target && !panel && (
          <div className="pointer-events-none absolute inset-x-0 bottom-28 flex justify-center px-4 sm:bottom-6">
            <button
              type="button"
              onClick={doAction}
              className="pointer-events-auto rounded-[4px] bg-bg/85 px-4 py-2 text-sm font-medium shadow backdrop-blur"
            >
              {targetText(target)}
              {!touch && (
                <span className="ml-2 rounded border border-line px-1.5 text-xs text-muted">
                  Space
                </span>
              )}
            </button>
          </div>
        )}

        {toast && (
          <div className="pointer-events-none absolute inset-x-0 top-24 flex justify-center px-4">
            <div className="rounded-[4px] bg-accent px-4 py-1.5 text-sm font-medium text-accent-fg shadow">
              {toast}
            </div>
          </div>
        )}

        {/* Touch controls */}
        {touch && !panel && (
          <>
            <Joystick onMove={(x, y) => (stick.current = { x, y })} />
            <div className="absolute bottom-6 right-5 flex items-end gap-3">
              <div className="flex flex-col gap-2">
                <RoundButton
                  label="Turn camera left"
                  small
                  onPress={() => viewRef.current?.rotate(0.5)}
                >
                  ⟲
                </RoundButton>
                <RoundButton
                  label="Turn camera right"
                  small
                  onPress={() => viewRef.current?.rotate(-0.5)}
                >
                  ⟳
                </RoundButton>
              </div>
              <RoundButton
                label={target ? targetText(target) : "Nothing here"}
                onPress={doAction}
                disabled={!target}
              >
                {target ? targetIcon(target) : "…"}
              </RoundButton>
            </div>
          </>
        )}

        {panel && (
          <div
            className="absolute inset-0 flex items-end justify-center bg-black/25 p-2 sm:items-center sm:p-6"
            onClick={() => panel.kind !== "intro" && setPanel(null)}
          >
            <div
              className="max-h-[85%] w-full max-w-lg overflow-y-auto rounded-md border border-line bg-bg p-4 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              {panel.kind === "intro" && <Intro onStart={() => setPanel(null)} touch={touch} />}
              {panel.kind === "talk" && (
                <TalkPanel
                  panel={panel}
                  game={game}
                  onPage={(page) => setPanel({ ...panel, page })}
                  onGive={give}
                  onClose={() => setPanel(null)}
                />
              )}
              {panel.kind === "spot" && (
                <div className="space-y-3">
                  <h2 className="font-heading text-lg font-semibold">{panel.label}?</h2>
                  <p className="text-sm text-muted">
                    This opens another Khelghar game. Your village stays just as you left it.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      className="rounded-lg border border-line px-3 py-1.5"
                      onClick={() => setPanel(null)}
                    >
                      Not now
                    </button>
                    <Link
                      href={panel.href}
                      onClick={() => saverRef.current?.flush()}
                      className="rounded-lg bg-accent px-3 py-1.5 font-medium text-accent-fg"
                    >
                      Play
                    </Link>
                  </div>
                </div>
              )}
              {panel.kind === "build" && (
                <BuildPanel
                  game={game}
                  atHome={panel.atHome}
                  onBuild={build}
                  onClose={() => setPanel(null)}
                />
              )}
              {panel.kind === "journal" && (
                <Journal game={game} onClose={() => setPanel(null)} onStartOver={startOver} />
              )}
            </div>
          </div>
        )}
      </div>
      <p className="text-xs text-muted">
        {touch
          ? "Left stick to walk, drag the scene or the arrows to turn the camera, the round button to gather, talk or build."
          : "WASD or arrows to walk, Space to gather, talk or build, Q/E or drag to turn the camera, wheel to zoom, B to build, J for the journal."}{" "}
        {signedIn
          ? "Saved to your account."
          : "Saved in this browser. Sign in to keep it on your account."}
      </p>
    </div>
  );
}

function targetText(t: Target) {
  switch (t.kind) {
    case "node":
      return t.left > 0
        ? `Gather ${RESOURCE_INFO[t.resource].label.toLowerCase()} (${t.label.toLowerCase()})`
        : `${t.label}: empty for now`;
    case "villager":
      return `Talk to ${t.label}`;
    case "spot":
      return t.label;
    default:
      return "Build at home";
  }
}

/** One word for the round action button (no emoji). */
function targetIcon(t: Target) {
  if (t.kind === "node") return "Gather";
  if (t.kind === "villager") return "Talk";
  if (t.kind === "spot") return "Go";
  return "Build";
}

function HudButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid h-10 min-w-10 place-items-center rounded-[5px] bg-bg/80 px-2.5 text-sm font-semibold shadow backdrop-blur"
    >
      {children}
    </button>
  );
}

function RoundButton({
  label,
  onPress,
  children,
  small,
  disabled,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
  small?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onPointerDown={(e) => {
        e.stopPropagation();
        onPress();
      }}
      className={`grid place-items-center rounded-full bg-bg/80 shadow backdrop-blur disabled:opacity-50 ${small ? "h-11 w-11 text-lg" : "h-20 w-20 text-base font-semibold"}`}
    >
      {children}
    </button>
  );
}

function Joystick({ onMove }: { onMove: (x: number, y: number) => void }) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const centre = useRef<{ x: number; y: number; id: number } | null>(null);
  const R = 46;
  const update = (cx: number, cy: number) => {
    const c = centre.current;
    if (!c) return;
    let dx = cx - c.x,
      dy = cy - c.y;
    const d = Math.hypot(dx, dy);
    if (d > R) {
      dx = (dx / d) * R;
      dy = (dy / d) * R;
    }
    setKnob({ x: dx, y: dy });
    onMove(dx / R, dy / R);
  };
  const end = () => {
    centre.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };
  return (
    <div
      className="absolute bottom-6 left-5 h-32 w-32 rounded-full border border-line bg-bg/40 backdrop-blur-sm"
      onPointerDown={(e) => {
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        centre.current = { x: r.left + r.width / 2, y: r.top + r.height / 2, id: e.pointerId };
        e.currentTarget.setPointerCapture(e.pointerId);
        update(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => centre.current?.id === e.pointerId && update(e.clientX, e.clientY)}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <div
        className="absolute left-1/2 top-1/2 h-14 w-14 rounded-full bg-bg/90 shadow"
        style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
      />
    </div>
  );
}

function Intro({ onStart, touch }: { onStart: () => void; touch: boolean }) {
  return (
    <div className="space-y-3">
      <h2 className="font-heading text-xl font-semibold">
        Yatra <span className="font-normal text-muted">यात्रा</span>
      </h2>
      <p>
        You&apos;ve come to live in a hill village like Bandipur, with a little mud hut on the
        terrace below the bazaar street. Gather wood, stone, clay and straw, help your neighbours,
        and grow your home into a proud hill house.
      </p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
        <li>
          {touch
            ? "Walk with the stick, use the round button to gather and talk."
            : "Walk with WASD or the arrows; press Space to gather and talk."}
        </li>
        <li>
          People with a marker over their head need something. Helping them teaches you new ways to
          build.
        </li>
        <li>They remember you, so come back and visit.</li>
        <li>Build at your plot, where the wooden stakes are.</li>
      </ul>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onStart}
          className="rounded-lg bg-accent px-4 py-2 font-medium text-accent-fg"
        >
          Start
        </button>
      </div>
    </div>
  );
}

function TalkPanel({
  panel,
  game,
  onPage,
  onGive,
  onClose,
}: {
  panel: Extract<Panel, { kind: "talk" }>;
  game: YatraState;
  onPage: (page: number) => void;
  onGive: (id: string) => void;
  onClose: () => void;
}) {
  const def = VILLAGERS[panel.villager];
  const mem = game.people[panel.villager];
  const last = panel.page >= panel.lines.length - 1;
  const want = def.request.want;
  const has = RESOURCES.every((r) => game.bag[r] >= (want[r] ?? 0));
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-heading text-lg font-semibold">
          {def.name} <span className="text-sm font-normal text-muted">{def.np}</span>
        </h2>
        {mem && <span className="text-xs text-muted">{friendshipLabel(mem.friendship)}</span>}
      </div>
      <p className="text-xs text-muted">{def.role[0].toUpperCase() + def.role.slice(1)}</p>
      <p className="min-h-[3rem] text-base">&ldquo;{panel.lines[panel.page]}&rdquo;</p>
      {panel.thanked && last && <p className="text-sm text-accent">{panel.thanked}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {!last ? (
          <button
            type="button"
            autoFocus
            onClick={() => onPage(panel.page + 1)}
            className="rounded-lg bg-accent px-3 py-1.5 font-medium text-accent-fg"
          >
            Next
          </button>
        ) : (
          <>
            {mem && !mem.helped && (
              <button
                type="button"
                disabled={!has}
                onClick={() => onGive(def.id)}
                className="rounded-lg bg-accent px-3 py-1.5 font-medium text-accent-fg disabled:opacity-50"
                title={has ? undefined : `You need ${costText(want)}`}
              >
                Give {costText(want)}
              </button>
            )}
            <button
              type="button"
              autoFocus
              onClick={onClose}
              className="rounded-lg border border-line px-3 py-1.5"
            >
              Bye
            </button>
          </>
        )}
      </div>
      {last && mem && !mem.helped && !has && (
        <p className="text-right text-xs text-muted">You need {costText(want)}.</p>
      )}
    </div>
  );
}

function BuildPanel({
  game,
  atHome,
  onBuild,
  onClose,
}: {
  game: YatraState;
  atHome: boolean;
  onBuild: (p: Part) => void;
  onClose: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="font-heading text-lg font-semibold">Your home</h2>
        <button type="button" onClick={onClose} className="text-sm text-muted">
          Close
        </button>
      </div>
      {!atHome && (
        <p className="text-sm text-muted">
          Walk to your plot to build. You can plan from anywhere.
        </p>
      )}
      <ul className="space-y-2">
        {PARTS.map((p) => {
          const step = nextStep(p, game.home);
          const info = PART_INFO[p];
          const done = !step;
          const check = canBuild(game, p);
          const current = info.steps.find((s) => s.level === game.home[p]);
          return (
            <li key={p} className="rounded-[5px] border border-line p-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium">
                  {info.label} <span className="text-xs text-muted">{info.np}</span>
                </span>
                <span className="text-xs text-muted">{current ? current.name : "Not built"}</span>
              </div>
              {step ? (
                <>
                  <p className="mt-1 text-sm">
                    Next: <span className="font-medium">{step.name}</span>. {step.blurb}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-2 text-sm">
                    {RESOURCES.filter((r) => (step.cost[r] ?? 0) > 0).map((r) => (
                      <span
                        key={r}
                        className={game.bag[r] >= (step.cost[r] ?? 0) ? "" : "text-danger"}
                      >
                        {RESOURCE_INFO[r].label} {game.bag[r]}/{step.cost[r]}
                      </span>
                    ))}
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-xs text-muted">
                      {check.ok
                        ? atHome
                          ? "Ready to build."
                          : "Ready. Go to your plot."
                        : check.reason}
                    </span>
                    <button
                      type="button"
                      disabled={!check.ok || !atHome}
                      onClick={() => onBuild(p)}
                      className="shrink-0 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-fg disabled:opacity-40"
                    >
                      Build
                    </button>
                  </div>
                </>
              ) : (
                done && <p className="mt-1 text-sm text-muted">Finished.</p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Journal({
  game,
  onClose,
  onStartOver,
}: {
  game: YatraState;
  onClose: () => void;
  onStartOver: () => void;
}) {
  const region = getRegion(game.region);
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="font-heading text-lg font-semibold">Journal</h2>
        <button type="button" onClick={onClose} className="text-sm text-muted">
          Close
        </button>
      </div>
      <section>
        <h3 className="text-sm font-semibold">People</h3>
        <ul className="mt-1 space-y-1 text-sm">
          {region.villagers.map(({ id }) => {
            const v = VILLAGERS[id];
            const m = game.people[id];
            return (
              <li key={id} className="flex justify-between gap-2">
                <span>
                  {m ? v.name : "Someone you haven't met"}{" "}
                  <span className="text-muted">{m ? `· ${v.role}` : ""}</span>
                </span>
                <span className="text-muted">
                  {m ? `${friendshipLabel(m.friendship)}${m.helped ? " · helped" : ""}` : ""}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
      <section>
        <h3 className="text-sm font-semibold">What happened</h3>
        <ul className="mt-1 space-y-1 text-sm">
          {[...game.journal].reverse().map((j, i) => (
            <li key={i}>
              <span className="text-xs text-muted">{new Date(j.at).toLocaleDateString()} </span>
              {j.text}
            </li>
          ))}
        </ul>
      </section>
      <div className="flex justify-end">
        <button type="button" onClick={onStartOver} className="text-sm text-danger">
          Start over
        </button>
      </div>
    </div>
  );
}
