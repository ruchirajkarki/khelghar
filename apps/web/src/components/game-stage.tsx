"use client";

/**
 * Full screen for every game. The stage wraps the game; the button sits in the
 * page header. Browsers with the Fullscreen API (desktop, Android, iPad) use
 * it; Safari on iPhone has none for pages, so there the stage simply covers
 * the whole viewport and the site header and footer are hidden behind it.
 * Esc or the exit button leaves either way.
 */
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

type Mode = "off" | "native" | "fill";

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

const fullscreenElement = () => {
  const d = document as WebkitDocument;
  return d.fullscreenElement ?? d.webkitFullscreenElement ?? null;
};

/** Canvases size themselves on resize; make sure they hear about the change. */
const nudgeResize = () => requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));

export function GameStage({
  title,
  header,
  landscape,
  width,
  children,
}: {
  title: string;
  header: ReactNode;
  landscape: boolean;
  /** Max-width class for the game inside the full-screen stage. */
  width: string;
  children: ReactNode;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>("off");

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
    return () => {
      html.classList.remove("k-stage-fill");
      window.removeEventListener("keydown", onKey);
    };
  }, [mode]);

  useEffect(() => {
    nudgeResize();
  }, [mode]);

  const full = mode !== "off";

  return (
    <>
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
            ? `flex flex-col overflow-auto bg-bg px-3 pt-12 pb-4 sm:px-6 ${
                mode === "fill" ? "fixed inset-0 z-50 h-[100dvh]" : "h-full w-full"
              }`
            : ""
        }
        role={full ? "dialog" : undefined}
        aria-label={full ? `${title}, full screen` : undefined}
      >
        {full && (
          <button
            type="button"
            onClick={exit}
            className="fixed top-2 right-2 z-10 inline-flex items-center gap-2 rounded-[5px] bg-surface px-3 py-1.5 text-sm font-semibold text-fg ring-1 ring-inset ring-line hover:bg-surface-2"
          >
            <CornersIcon />
            Exit full screen
            <kbd className="hidden font-sans text-xs text-muted sm:inline">Esc</kbd>
          </button>
        )}
        <div className={full ? `mx-auto my-auto w-full ${width}` : undefined}>{children}</div>
      </div>
    </>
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
