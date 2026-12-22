"use client";

/**
 * Full screen for every game. The stage wraps the game; the button sits in the
 * page header. Browsers with the Fullscreen API (desktop, Android, iPad) use
 * it; Safari on iPhone has none for pages, so there the stage simply covers
 * the whole viewport and the site header and footer are hidden behind it.
 *
 * Inside full screen:
 * - The game gets the full viewport (no outer max-width box), with a compact
 *   top bar for the title, sidebar toggle (desktop) and Exit button.
 * - On desktop (lg+), chat/voice and game side panels live in a full-height
 *   right sidebar (either via StageSplit or by TableTalk portaling into
 *   sidebarEl).
 * - On phones/tablets (< lg), TableTalk's floating mic and chat dock portals
 *   into overlayEl on top of the full-screen game.
 * - A game that calls useImmersiveStage(true) gets every pixel: no top bar and
 *   no padding. It must then show its own way out (exit() from useGameStage).
 */
import {
  type CSSProperties,
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

export type StageMode = "off" | "native" | "fill";

type WebkitDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type WebkitElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
type LockableOrientation = ScreenOrientation & {
  lock?: (o: string) => Promise<void>;
  unlock?: () => void;
};

export interface GameStageContextValue {
  mode: StageMode;
  full: boolean;
  enter: () => void;
  exit: () => void;
  /** Desktop full-screen sidebar portal target (for standalone TableTalk). */
  sidebarEl: HTMLElement | null;
  /** Mobile full-screen floating overlay target (for TableTalk dock). */
  overlayEl: HTMLDivElement | null;
  /** Whether the desktop full-screen sidebar is collapsed by the user. */
  sidebarCollapsed: boolean;
  registerPortaledSidebar: () => () => void;
  registerInlineSidebar: () => () => void;
  registerImmersive: () => () => void;
}

const DEFAULT_STAGE: GameStageContextValue = {
  mode: "off",
  full: false,
  enter: () => {},
  exit: () => {},
  sidebarEl: null,
  overlayEl: null,
  sidebarCollapsed: false,
  registerPortaledSidebar: () => () => {},
  registerInlineSidebar: () => () => {},
  registerImmersive: () => () => {},
};

const GameStageContext = createContext<GameStageContextValue>(DEFAULT_STAGE);
const InsideStageSidebarContext = createContext(false);

export function useGameStage() {
  return useContext(GameStageContext);
}

export function useInsideStageSidebar() {
  return useContext(InsideStageSidebarContext);
}

/**
 * While `active`, full screen hides the stage's top bar and padding so the game
 * covers the whole screen. Only for games that draw their own exit button.
 */
export function useImmersiveStage(active: boolean) {
  const { registerImmersive } = useGameStage();
  useEffect(() => {
    if (!active) return;
    return registerImmersive();
  }, [active, registerImmersive]);
}

const fullscreenElement = () => {
  const d = document as WebkitDocument;
  return d.fullscreenElement ?? d.webkitFullscreenElement ?? null;
};

/** Canvases size themselves on resize; nudge twice so flex layout settles first. */
const nudgeResize = () =>
  requestAnimationFrame(() => {
    window.dispatchEvent(new Event("resize"));
    requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
  });

export function GameStage({
  title,
  header,
  landscape,
  width: _width,
  children,
}: {
  title: string;
  header: ReactNode;
  landscape: boolean;
  /** Max-width class used by GamePage outside full screen. */
  width: string;
  children: ReactNode;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<StageMode>("off");
  const [sidebarEl, setSidebarEl] = useState<HTMLElement | null>(null);
  const [overlayEl, setOverlayEl] = useState<HTMLDivElement | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [portaledCount, setPortaledCount] = useState(0);
  const [inlineCount, setInlineCount] = useState(0);
  const [immersiveCount, setImmersiveCount] = useState(0);

  const registerPortaledSidebar = useCallback(() => {
    setPortaledCount((n) => n + 1);
    return () => setPortaledCount((n) => Math.max(0, n - 1));
  }, []);

  const registerInlineSidebar = useCallback(() => {
    setInlineCount((n) => n + 1);
    return () => setInlineCount((n) => Math.max(0, n - 1));
  }, []);

  const registerImmersive = useCallback(() => {
    setImmersiveCount((n) => n + 1);
    return () => setImmersiveCount((n) => Math.max(0, n - 1));
  }, []);

  const exit = useCallback(() => {
    const d = document as WebkitDocument;
    if (fullscreenElement()) {
      (d.exitFullscreen ?? d.webkitExitFullscreen)?.call(d);
    }
    (screen.orientation as LockableOrientation | undefined)?.unlock?.();
    setMode("off");
  }, []);

  const enter = useCallback(async () => {
    const el = stage.current as WebkitElement | null;
    if (!el) return;
    setSidebarCollapsed(false);
    const d = document as WebkitDocument;
    const request = el.requestFullscreen ?? el.webkitRequestFullscreen;
    const allowed = d.fullscreenEnabled ?? d.webkitFullscreenEnabled ?? false;
    if (request && allowed) {
      try {
        await request.call(el, { navigationUI: "hide" });
        setMode("native");
        if (landscape) {
          await (screen.orientation as LockableOrientation | undefined)
            ?.lock?.("landscape")
            .catch(() => {});
        }
        return;
      } catch {
        // Refused (iframe, permissions): fall back to covering the viewport.
      }
    }
    setMode("fill");
  }, [landscape]);

  // Keep in step when the browser leaves full screen by itself (Esc, back gesture).
  useEffect(() => {
    const onChange = () => {
      if (!fullscreenElement()) setMode((m) => (m === "native" ? "off" : m));
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, []);

  // The fallback: stop the page behind from scrolling, and let Esc close it.
  useEffect(() => {
    if (mode !== "fill") return;
    const html = document.documentElement;
    html.classList.add("k-stage-fill");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMode("off");
    };
    window.addEventListener("keydown", onKey);
    // Let the stage reach under the notch and home bar; the game pads its controls.
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    const before = meta?.content;
    if (meta && before && !before.includes("viewport-fit")) {
      meta.content = `${before}, viewport-fit=cover`;
    }
    return () => {
      if (meta && before) meta.content = before;
      html.classList.remove("k-stage-fill");
      window.removeEventListener("keydown", onKey);
    };
  }, [mode]);

  const full = mode !== "off";
  const immersive = full && immersiveCount > 0;
  const hasPortaled = portaledCount > 0;
  const hasInline = inlineCount > 0;
  const hasSidebar = hasPortaled || hasInline;

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure canvases when layout changes
  useEffect(() => {
    nudgeResize();
  }, [mode, sidebarCollapsed, hasPortaled, hasInline, immersive]);

  const ctx = useMemo<GameStageContextValue>(
    () => ({
      mode,
      full,
      enter,
      exit,
      sidebarEl,
      overlayEl,
      sidebarCollapsed,
      registerPortaledSidebar,
      registerInlineSidebar,
      registerImmersive,
    }),
    [
      mode,
      full,
      enter,
      exit,
      sidebarEl,
      overlayEl,
      sidebarCollapsed,
      registerPortaledSidebar,
      registerInlineSidebar,
      registerImmersive,
    ],
  );

  return (
    <GameStageContext.Provider value={ctx}>
      <div className="mb-6 flex items-start justify-between gap-4">
        {header}
        <button
          type="button"
          onClick={enter}
          className="mt-7 hidden shrink-0 items-center gap-2 rounded-[5px] px-3 py-2 text-sm font-semibold text-fg ring-1 ring-inset ring-line transition-colors hover:bg-surface-2 sm:inline-flex"
          aria-label={`Play ${title} full screen`}
        >
          <CornersIcon out />
          Full screen
        </button>
      </div>

      {/* On phones the button sits just above the game, where a thumb finds it. */}
      <div className="mb-3 flex justify-end sm:hidden">
        <button
          type="button"
          onClick={enter}
          className="inline-flex items-center gap-2 rounded-[5px] px-3 py-1.5 text-sm font-semibold text-fg ring-1 ring-inset ring-line"
          aria-label={`Play ${title} full screen`}
        >
          <CornersIcon out />
          Full screen
        </button>
      </div>

      <div
        ref={stage}
        data-game-stage
        data-stage={mode}
        className={
          full
            ? `flex flex-col overflow-hidden bg-bg text-fg ${
                mode === "fill" ? "fixed inset-0 z-50 h-[100dvh] w-[100dvw]" : "h-full w-full"
              }`
            : ""
        }
        role={full ? "dialog" : undefined}
        aria-label={full ? `${title}, full screen` : undefined}
      >
        {full && !immersive && (
          <header
            className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-surface/95 px-3 py-1.5 backdrop-blur"
            style={{
              paddingTop: "max(0.375rem, env(safe-area-inset-top, 0px))",
              paddingLeft: "max(0.75rem, env(safe-area-inset-left, 0px))",
              paddingRight: "max(0.75rem, env(safe-area-inset-right, 0px))",
            }}
          >
            <span className="min-w-0 truncate font-heading text-base sm:text-lg">{title}</span>
            <div className="flex shrink-0 items-center gap-2">
              {hasSidebar && (
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed((c) => !c)}
                  className="hidden items-center gap-1.5 rounded-[5px] px-2.5 py-1 text-xs font-semibold text-fg ring-1 ring-inset ring-line hover:bg-surface-2 lg:inline-flex"
                  aria-pressed={!sidebarCollapsed}
                >
                  {sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}
                </button>
              )}
              <button
                type="button"
                onClick={exit}
                className="inline-flex items-center gap-1.5 rounded-[5px] bg-surface-2 px-2.5 py-1 text-xs font-semibold text-fg ring-1 ring-inset ring-line hover:bg-bg sm:text-sm"
              >
                <CornersIcon />
                <span>Exit full screen</span>
                <kbd className="hidden font-sans text-xs text-muted sm:inline">Esc</kbd>
              </button>
            </div>
          </header>
        )}

        <div className={full ? "relative flex min-h-0 flex-1 overflow-hidden" : undefined}>
          <div
            className={
              full
                ? `flex min-h-0 min-w-0 flex-1 flex-col overscroll-contain ${
                    immersive ? "overflow-hidden" : "overflow-y-auto"
                  } ${hasInline || immersive ? "" : "p-2 sm:p-3"}`
                : undefined
            }
            style={
              full && !immersive
                ? {
                    paddingBottom: hasInline
                      ? undefined
                      : "max(0.5rem, env(safe-area-inset-bottom, 0px))",
                    paddingLeft: hasInline
                      ? undefined
                      : "max(0.5rem, env(safe-area-inset-left, 0px))",
                    paddingRight: hasInline
                      ? undefined
                      : "max(0.5rem, env(safe-area-inset-right, 0px))",
                  }
                : undefined
            }
          >
            {children}
          </div>
          {full && (
            <aside
              ref={setSidebarEl}
              className={
                hasPortaled && !sidebarCollapsed
                  ? "hidden lg:flex lg:w-80 lg:shrink-0 lg:flex-col lg:gap-4 lg:overflow-y-auto lg:border-l lg:border-line lg:bg-surface lg:p-4"
                  : "hidden"
              }
              aria-label="Chat and voice"
            />
          )}
          {full && (
            <div
              ref={setOverlayEl}
              className="pointer-events-none absolute inset-0 z-40 overflow-hidden lg:hidden"
            />
          )}
        </div>
      </div>
    </GameStageContext.Provider>
  );
}

const ASIDE_GRID = {
  "18rem": "lg:grid-cols-[1fr_18rem]",
  "19rem": "lg:grid-cols-[1fr_19rem]",
  "20rem": "lg:grid-cols-[1fr_20rem]",
  "21rem": "lg:grid-cols-[1fr_21rem]",
  "22.5rem": "lg:grid-cols-[minmax(0,1fr)_22.5rem]",
} as const;

const ASIDE_WIDTH = {
  "18rem": "lg:w-72",
  "19rem": "lg:w-[19rem]",
  "20rem": "lg:w-80",
  "21rem": "lg:w-[21rem]",
  "22.5rem": "lg:w-[22.5rem]",
} as const;

export type AsideWidth = keyof typeof ASIDE_GRID;

/**
 * Standard game + side-panel split. Outside full screen it renders the usual
 * two-column grid; in full screen on desktop it fills the viewport height and
 * turns the aside into a full-height right sidebar.
 */
export function StageSplit({
  aside,
  asideWidth = "20rem",
  className,
  asideClassName = "space-y-4",
  mainClassName = "min-w-0 space-y-4",
  top,
  children,
}: {
  aside: ReactNode;
  asideWidth?: AsideWidth;
  className?: string;
  asideClassName?: string;
  mainClassName?: string;
  top?: ReactNode;
  children: ReactNode;
}) {
  const { full, sidebarCollapsed, registerInlineSidebar } = useGameStage();

  useEffect(() => {
    if (!full) return;
    return registerInlineSidebar();
  }, [full, registerInlineSidebar]);

  // Keep the DOM shape identical across `full` toggles so game canvases and
  // chat/voice panels never unmount or lose state on entering/exiting full screen.
  return (
    <div className={full ? "flex flex-col lg:min-h-0 lg:flex-1" : "space-y-4"}>
      {top && <div className={full ? "shrink-0 px-2 pt-2 sm:px-3" : undefined}>{top}</div>}
      <div
        className={
          full
            ? "flex flex-col lg:min-h-0 lg:flex-1 lg:flex-row"
            : (className ?? `grid gap-4 ${ASIDE_GRID[asideWidth]}`)
        }
      >
        <div
          className={
            full
              ? "flex min-h-[calc(100dvh-3rem)] shrink-0 flex-col gap-3 overscroll-contain p-2 sm:p-3 lg:h-full lg:min-h-0 lg:flex-1 lg:shrink lg:overflow-y-auto"
              : mainClassName
          }
        >
          {children}
        </div>
        <InsideStageSidebarContext.Provider value={full}>
          <aside
            className={
              full
                ? sidebarCollapsed
                  ? "space-y-4 border-t border-line p-3 lg:hidden"
                  : `space-y-4 border-t border-line p-3 lg:flex lg:min-h-0 lg:shrink-0 lg:flex-col lg:gap-4 lg:space-y-0 lg:overflow-y-auto lg:border-t-0 lg:border-l lg:border-line lg:bg-surface lg:p-4 ${ASIDE_WIDTH[asideWidth]}`
                : asideClassName
            }
          >
            {aside}
          </aside>
        </InsideStageSidebarContext.Provider>
      </div>
    </div>
  );
}

/**
 * Aspect-locked container for square boards and fixed-ratio canvases. Outside
 * full screen it keeps `normalClassName`; in full screen it expands to fill
 * the largest centered rectangle that fits the stage without overflowing.
 */
export function StageFit({
  ratio = 1,
  reserve,
  normalClassName,
  className = "",
  children,
}: {
  ratio?: number;
  reserve?: string;
  normalClassName: string;
  className?: string;
  children: ReactNode;
}) {
  const { full } = useGameStage();
  const style = full
    ? ({
        "--k-ratio": String(ratio),
        ...(reserve ? { "--k-fs-reserve": reserve } : {}),
      } as CSSProperties)
    : undefined;
  return (
    <div className={full ? "k-stage-fit-wrap" : undefined}>
      <div className={full ? `k-stage-fit-box ${className}` : normalClassName} style={style}>
        {children}
      </div>
    </div>
  );
}

/** Four corner marks, pointing out (enter) or in (exit). */
function CornersIcon({ out = false }: { out?: boolean }) {
  const d = out
    ? "M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"
    : "M6 2v4H2M14 6h-4V2M10 14v-4h4M2 10h4v4";
  return (
    <svg
      viewBox="0 0 16 16"
      width="14"
      height="14"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
    >
      <path d={d} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
