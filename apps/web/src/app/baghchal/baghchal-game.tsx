"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  GOATS_TO_CAPTURE,
  HOT_SEAT,
  TOTAL_GOATS,
  applyMove,
  createInitialState,
  goatsInHand,
  goatsOnBoard,
  isPlacementPhase,
  legalMoves,
  trappedTigers,
  type BaghchalTable,
  type GameState,
  type Move,
  type Players,
  type Side,
} from "@khelghar/baghchal";
import { useTheme } from "@/components/theme/theme-provider";
import { ThemeRow } from "@/components/theme/theme-picker";
import { playSound } from "@/lib/sound";
import type { BoardHighlights, BoardView } from "./board-view";

/** An online table: the server holds the game, this screen sends moves. */
export interface OnlineBaghchal {
  table: BaghchalTable;
  move: (m: Move) => void;
  playAgain: () => void;
}

export function BaghchalGame({
  players = HOT_SEAT,
  online,
  names,
}: {
  /** Who plays each side on this device (hot-seat, or against the computer). */
  players?: Players;
  /** Set for an online game; `players` is ignored then. */
  online?: OnlineBaghchal;
  /** Names to show for each side, if any. */
  names?: Partial<Record<Side, string>>;
}) {
  const [localState, setState] = useState<GameState>(createInitialState);
  const [selected, setSelected] = useState<number | null>(null);
  const [localLastMove, setLastMove] = useState<Move | null>(null);
  const state = online ? online.table.state : localState;
  const lastMove = online ? online.table.lastMove : localLastMove;
  const onlineRef = useRef(online);
  useEffect(() => {
    onlineRef.current = online;
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<BoardView | null>(null);
  const tapRef = useRef<(p: number) => void>(() => {});
  const [mounted, setMounted] = useState(0);

  const { theme, soundOn, setSoundOn } = useTheme();
  const themeRef = useRef(theme);
  const controller = players[state.turn];
  const humanToMove =
    !state.winner &&
    (online ? online.table.mySide === state.turn : controller.kind === "human");
  const sideName = (side: Side) =>
    online ? online.table.players[side]?.name : names?.[side];
  const moves = useMemo(() => legalMoves(state), [state]);

  const soundRef = useRef({ theme, soundOn });
  useEffect(() => {
    soundRef.current = { theme, soundOn };
  }, [theme, soundOn]);

  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const play = useCallback((move: Move) => {
    if (onlineRef.current) {
      // The server checks the move and sends the new position back.
      onlineRef.current.move(move);
      setSelected(null);
      return;
    }
    const next = applyMove(stateRef.current, move);
    stateRef.current = next;
    setState(next);
    setLastMove(move);
    setSelected(null);
    const { theme, soundOn } = soundRef.current;
    if (soundOn) {
      const sounds = theme.sounds;
      playSound(move.type === "place" ? sounds.place : move.type === "jump" ? sounds.capture : sounds.move);
      if (next.winner) setTimeout(() => playSound(sounds.win), 250);
    }
  }, []);

  // Online, sounds follow the moves the server sends.
  const heardRef = useRef(state.moveCount);
  useEffect(() => {
    if (!online || state.moveCount === heardRef.current) return;
    heardRef.current = state.moveCount;
    const { theme, soundOn } = soundRef.current;
    if (!soundOn || !lastMove || state.moveCount === 0) return;
    const sounds = theme.sounds;
    playSound(lastMove.type === "place" ? sounds.place : lastMove.type === "jump" ? sounds.capture : sounds.move);
    if (state.winner) setTimeout(() => playSound(sounds.win), 250);
  }, [online, state.moveCount, state.winner, lastMove]);

  const restart = () => {
    if (online) {
      online.playAgain();
      return;
    }
    const fresh = createInitialState();
    stateRef.current = fresh;
    setState(fresh);
    setSelected(null);
    setLastMove(null);
  };

  // Board taps from a human player. Kept in a ref so the PixiJS board,
  // created once, always calls the latest handler.
  const handleTap = (p: number) => {
    if (!humanToMove) return;
    if (state.turn === "goat" && isPlacementPhase(state)) {
      const m = moves.find((x) => x.type === "place" && x.to === p);
      if (m) play(m);
      return;
    }
    if (selected !== null) {
      const m = moves.find(
        (x) => x.type !== "place" && x.from === selected && x.to === p,
      );
      if (m) return play(m);
    }
    const canPick = moves.some((x) => x.type !== "place" && x.from === p);
    setSelected(canPick && p !== selected ? p : null);
  };
  useEffect(() => {
    tapRef.current = handleTap;
  });

  // A bot side (future AI) moves by itself.
  useEffect(() => {
    if (online || state.winner || controller.kind !== "bot") return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const move = await controller.bot.chooseMove(state);
      if (!cancelled) play(move);
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [state, controller, play, online]);

  // Create the PixiJS board once. pixi.js is only downloaded on this page.
  useEffect(() => {
    let view: BoardView | null = null;
    let disposed = false;
    import("./board-view").then(({ BoardView }) => {
      if (disposed || !containerRef.current) return;
      view = new BoardView(themeRef.current, (p) => tapRef.current(p));
      viewRef.current = view;
      view.mount(containerRef.current).then(() => setMounted((n) => n + 1));
    });
    return () => {
      disposed = true;
      view?.destroy();
      viewRef.current = null;
    };
  }, []);

  // Redraw the board when the theme changes.
  useEffect(() => {
    themeRef.current = theme;
    viewRef.current?.setTheme(theme);
  }, [theme, mounted]);

  // Push the current position and highlights to the board.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const placing = state.turn === "goat" && isPlacementPhase(state);
    const fromSelected =
      selected === null
        ? []
        : moves.filter((m) => m.type !== "place" && m.from === selected);
    const highlights: BoardHighlights = {
      selectable: humanToMove && !placing
        ? [...new Set(moves.flatMap((m) => (m.type === "place" ? [] : [m.from])))]
        : [],
      selected,
      targets: fromSelected.filter((m) => m.type === "move").map((m) => m.to),
      captureTargets: fromSelected
        .filter((m) => m.type === "jump")
        .map((m) => m.to),
      placeHints: humanToMove && placing ? moves.map((m) => m.to) : [],
      lastMove: lastMove
        ? {
            from: lastMove.type === "place" ? undefined : lastMove.from,
            over: lastMove.type === "jump" ? lastMove.over : undefined,
            to: lastMove.to,
          }
        : null,
      trapped: state.winner === "goat" ? trappedTigers(state) : [],
    };
    view.update(state.board, highlights, state.moveCount);
  }, [state, selected, moves, lastMove, humanToMove, mounted]);

  const waitingFor = !state.winner && !humanToMove ? sideName(state.turn) : undefined;
  const statusText = state.winner
    ? state.winner === "tiger"
      ? "Tigers win!"
      : "Goats win!"
    : waitingFor
      ? `${waitingFor} is thinking…`
      : state.turn === "goat"
      ? isPlacementPhase(state)
        ? "Goats: place a goat on any empty point"
        : "Goats: pick a goat, then where to move it"
      : "Tigers: pick a tiger, then move or jump";

  return (
    <div className="flex w-full flex-col items-center gap-6 lg:flex-row lg:items-start lg:justify-center">
      <div className="relative w-full max-w-[600px]">
        <div
          ref={containerRef}
          className="aspect-square w-full"
          aria-label="Baghchal board"
        />
        {state.winner && (
          <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/55 backdrop-blur-[2px]">
            <div className="rounded-2xl bg-surface px-8 py-6 text-center shadow-2xl ring-1 ring-line">
              <p className="text-4xl">{state.winner === "tiger" ? "🐯" : "🐐"}</p>
              <p className="mt-2 text-2xl font-bold">{statusText}</p>
              <p className="mt-1 text-sm text-muted">
                {state.winner === "tiger"
                  ? `${GOATS_TO_CAPTURE} goats were captured.`
                  : "No tiger can move."}
              </p>
              {online?.table.mySide && online.table.mySide === state.winner && (
                <p className="mt-2 font-semibold text-accent">You won!</p>
              )}
              <button
                onClick={restart}
                className="mt-5 rounded-full bg-accent px-6 py-2 font-semibold text-accent-fg hover:brightness-110"
              >
                {online ? "Play again (swap sides)" : "Play again"}
              </button>
            </div>
          </div>
        )}
      </div>

      <aside className="w-full max-w-[600px] space-y-4 lg:w-72">
        <div
          className={`rounded-2xl p-4 ring-1 ${
            state.turn === "tiger"
              ? "bg-accent/10 ring-accent/40"
              : "bg-surface ring-line"
          }`}
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">
            {state.winner ? "Game over" : "Turn"}
          </p>
          <p className="mt-1 text-lg font-semibold">
            {state.winner
              ? statusText
              : state.turn === "tiger"
                ? "🐯 Tigers"
                : "🐐 Goats"}
            {!state.winner && sideName(state.turn) && (
              <span className="text-sm font-normal text-muted"> · {sideName(state.turn)}</span>
            )}
          </p>
          {!state.winner && (
            <p className="mt-1 text-sm text-muted">{statusText}</p>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          <Stat label="In hand" value={goatsInHand(state)} of={TOTAL_GOATS} />
          <Stat label="On board" value={goatsOnBoard(state)} />
          <Stat
            label="Captured"
            value={state.goatsCaptured}
            of={GOATS_TO_CAPTURE}
            danger
          />
        </div>

        <div className="flex gap-1" aria-label="Goats captured">
          {Array.from({ length: GOATS_TO_CAPTURE }, (_, i) => (
            <span
              key={i}
              className={`h-2 flex-1 rounded-full ${
                i < state.goatsCaptured ? "bg-danger" : "bg-surface-2"
              }`}
            />
          ))}
        </div>

        {(online || names) && (
          <div className="grid grid-cols-2 gap-3 text-sm">
            {(["tiger", "goat"] as const).map((side) => {
              const p = online?.table.players[side];
              const you = online ? p?.isYou : names?.[side] === "You";
              return (
                <div
                  key={side}
                  className={`rounded-xl p-3 ring-1 ${you ? "bg-accent/10 ring-accent/40" : "bg-surface ring-line"}`}
                >
                  <p className="text-xs text-muted">{side === "tiger" ? "🐯 Tigers" : "🐐 Goats"}</p>
                  <p className="truncate font-semibold">
                    {sideName(side) ?? "Open seat"}
                    {online && you && <span className="font-normal text-muted"> (you)</span>}
                  </p>
                  {p && !p.connected && <p className="text-xs text-muted">reconnecting…</p>}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex gap-2">
          {!online && (
          <button
            onClick={restart}
            className="flex-1 rounded-full bg-surface-2 px-4 py-2 text-sm font-semibold ring-1 ring-line hover:brightness-110"
          >
            Restart game
          </button>
          )}
          <button
            onClick={() => setSoundOn(!soundOn)}
            aria-pressed={soundOn}
            className="rounded-full bg-surface-2 px-4 py-2 text-sm font-semibold ring-1 ring-line hover:brightness-110"
          >
            {soundOn ? "🔊 Sound on" : "🔇 Sound off"}
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Theme</p>
          <ThemeRow />
        </div>

        <details className="rounded-2xl bg-surface p-4 text-sm text-muted ring-1 ring-line">
          <summary className="cursor-pointer font-semibold text-fg">
            How to play
          </summary>
          <ul className="mt-3 list-disc space-y-1.5 pl-4">
            <li>Goats go first and place one goat per turn, 20 in all.</li>
            <li>Goats can only move once all 20 are placed.</li>
            <li>Pieces move one step along a line.</li>
            <li>A tiger captures by jumping over a goat to an empty point straight behind it.</li>
            <li>Tigers win by capturing {GOATS_TO_CAPTURE} goats.</li>
            <li>Goats win when no tiger can move.</li>
            <li>After all goats are placed, a move may not repeat an earlier position.</li>
          </ul>
        </details>
      </aside>
    </div>
  );
}

function Stat({
  label,
  value,
  of,
  danger,
}: {
  label: string;
  value: number;
  of?: number;
  danger?: boolean;
}) {
  return (
    <div className="rounded-xl bg-surface p-3 ring-1 ring-line">
      <p className={`text-2xl font-bold ${danger && value > 0 ? "text-danger" : ""}`}>
        {value}
        {of !== undefined && (
          <span className="text-sm font-normal text-muted">/{of}</span>
        )}
      </p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}
