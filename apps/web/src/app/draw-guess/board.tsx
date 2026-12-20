"use client";

import {
  BOARD_H,
  BOARD_W,
  type DrawOp,
  MAX_POINTS_PER_OP,
  type Stroke,
} from "@khelghar/draw-guess";
/**
 * The drawing board: a plain 2D canvas (a sketch pad needs no game engine).
 * Everyone sees the shared strokes; only the drawer can add to them.
 */
import { type PointerEvent, useEffect, useRef } from "react";
import { useGameStage } from "@/components/game-stage";
import { PAPER, PEN_COLORS } from "./look";
import type { SharedDrawing } from "./use-draw-guess-room";

function paint(ctx: CanvasRenderingContext2D, strokes: Stroke[], scale: number) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const s of strokes) {
    const color = PEN_COLORS[s.color]?.css ?? PEN_COLORS[1].css;
    const p = s.points;
    if (p.length === 2) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(p[0], p[1], s.size / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = s.size;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    ctx.stroke();
  }
}

export function Board({
  drawing,
  canDraw,
  color,
  size,
  onDraw,
  children,
}: {
  drawing: SharedDrawing;
  canDraw: boolean;
  color: number;
  size: number;
  onDraw: (op: DrawOp) => void;
  /** Shown on top of the board (turn results and so on). */
  children?: React.ReactNode;
}) {
  const { full } = useGameStage();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Redraw on every change, at most once a frame, and when the size changes.
  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const ctx = canvas.getContext("2d")!;
    let frame = 0;
    let scale = 1;
    const redraw = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => paint(ctx, drawing.strokes, scale));
    };
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = wrap.clientWidth;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round((w * BOARD_H * dpr) / BOARD_W);
      scale = canvas.width / BOARD_W;
      redraw();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();
    const off = drawing.subscribe(redraw);
    return () => {
      off();
      ro.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [drawing]);

  // Pointer input for the drawer. Points are batched and sent once a frame.
  const live = useRef<{ id: number; pending: number[]; frame: number } | null>(null);

  const toBoard = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      Math.round(((e.clientX - r.left) / r.width) * BOARD_W),
      Math.round(((e.clientY - r.top) / r.height) * BOARD_H),
    ] as const;
  };

  const flush = () => {
    const s = live.current;
    if (!s) return;
    s.frame = 0;
    while (s.pending.length) {
      const pts = s.pending.splice(0, MAX_POINTS_PER_OP * 2);
      onDraw({ t: "add", id: s.id, pts });
    }
  };

  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!canDraw || e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = toBoard(e);
    // New ids follow the highest on the board, so they stay unique after a reload too.
    const id = drawing.strokes.reduce((m, st) => Math.max(m, st.id), 0) + 1;
    live.current = { id, pending: [], frame: 0 };
    onDraw({ t: "start", id, color, size, x, y });
  };

  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const s = live.current;
    if (!s || !canDraw) return;
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    const r = e.currentTarget.getBoundingClientRect();
    for (const ev of events) {
      const x = Math.round(((ev.clientX - r.left) / r.width) * BOARD_W);
      const y = Math.round(((ev.clientY - r.top) / r.height) * BOARD_H);
      const n = s.pending.length;
      // Skip points that barely moved, to keep the stream small.
      if (n && Math.abs(s.pending[n - 2] - x) + Math.abs(s.pending[n - 1] - y) < 3) continue;
      s.pending.push(Math.min(BOARD_W, Math.max(0, x)), Math.min(BOARD_H, Math.max(0, y)));
    }
    if (!s.frame) s.frame = requestAnimationFrame(flush);
  };

  const up = () => {
    if (!live.current) return;
    cancelAnimationFrame(live.current.frame);
    flush();
    live.current = null;
  };

  return (
    <div
      ref={wrapRef}
      className={`relative w-full overflow-hidden rounded-md ring-1 ring-line ${full ? "h-full" : ""}`}
    >
      <canvas
        ref={canvasRef}
        className={`block touch-none ${full ? "h-full w-full" : "w-full"} ${canDraw ? "cursor-crosshair" : "cursor-default"}`}
        style={full ? undefined : { aspectRatio: `${BOARD_W} / ${BOARD_H}` }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        aria-label={canDraw ? "Drawing board: draw here" : "Drawing board"}
      />
      {children}
    </div>
  );
}
