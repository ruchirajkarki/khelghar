"use client";

import {
  applyMove,
  type BaghchalTable,
  createInitialState,
  type GameState,
  GOATS_TO_CAPTURE,
  goatsInHand,
  goatsOnBoard,
  HOT_SEAT,
  isPlacementPhase,
  legalMoves,
  type Move,
  type Players,
  type Side,
  TOTAL_GOATS,
  trappedTigers,
} from "@khelghar/baghchal";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StageFit, StageSplit, useGameStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { ThemeRow } from "@/components/theme/theme-picker";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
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
  talk,
}: {
  /** Who plays each side on this device (hot-seat, or against the computer). */
  players?: Players;
  /** Set for an online game; `players` is ignored then. */
  online?: OnlineBaghchal;
  /** Names to show for each side, if any. */
  names?: Partial<Record<Side, string>>;
  /** Optional chat & voice panel (rendered in the sidebar on desktop, floating on phones). */
  talk?: ReactNode;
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
  const { full } = useGameStage();
  const themeRef = useRef(theme);
  const controller = players[state.turn];
  const humanToMove =
    !state.winner && (online ? online.table.mySide === state.turn : controller.kind === "human");
  const sideName = (side: Side) => (online ? online.table.players[side]?.name : names?.[side]);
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
    if (next.winner) countPlay("baghchal");
    const { theme, soundOn } = soundRef.current;
    if (soundOn) {
      const sounds = theme.sounds;
      playSound(
        move.type === "place" ? sounds.place : move.type === "jump" ? sounds.capture : sounds.move,
      );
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
    playSound(
      lastMove.type === "place"
        ? sounds.place
        : lastMove.type === "jump"
          ? sounds.capture
          : sounds.move,
    );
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
      const m = moves.find((x) => x.type !== "place" && x.from === selected && x.to === p);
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
      selected === null ? [] : moves.filter((m) => m.type !== "place" && m.from === selected);
    const highlights: BoardHighlights = {
      selectable:
        humanToMove && !placing
          ? [...new Set(moves.flatMap((m) => (m.type === "place" ? [] : [m.from])))]
          : [],
      selected,
      targets: fromSelected.filter((m) => m.type === "move").map((m) => m.to),
      captureTargets: fromSelected.filter((m) => m.type === "jump").map((m) => m.to),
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
    <StageSplit
      asideWidth="18rem"
      className="flex w-full flex-col items-center gap-6 lg:flex-row lg:items-start lg:justify-center"
      mainClassName={
        full
          ? "flex min-h-0 flex-1 flex-col items-center justify-center"
          : "relative w-full max-w-[600px]"
      }
      asideClassName="w-full max-w-[600px] lg:w-72"
      aside={
        <>
          <div className="border-b border-line pb-4">
            <p className={lobbyUi.label}>{state.winner ? "Game over" : "Now playing"}</p>
            <p className="mt-0.5 flex items-center gap-2">
              {!state.winner && (
                <span
                  aria-hidden
                  className={`inline-block h-3 w-3 rounded-[3px] ${state.turn === "tiger" ? "bg-accent" : "bg-fg"}`}
                />
              )}
              <span className="font-heading text-2xl">
                {state.winner ? statusText : state.turn === "tiger" ? "Tigers" : "Goats"}
              </span>
              {!state.winner && sideName(state.turn) && (
                <span className="text-sm text-muted">{sideName(state.turn)}</span>
              )}
            </p>
            {!state.winner && <p className="mt-1 text-sm text-muted">{statusText}</p>}
          </div>

          <dl className="grid grid-cols-3 border-b border-line py-4">
            <Stat label="In hand" value={goatsInHand(state)} of={TOTAL_GOATS} />
            <Stat label="On board" value={goatsOnBoard(state)} />
            <Stat label="Captured" value={state.goatsCaptured} of={GOATS_TO_CAPTURE} danger />
          </dl>

          <div
            className="flex gap-1 py-3"
            aria-label={`Goats captured: ${state.goatsCaptured} of ${GOATS_TO_CAPTURE}`}
          >
            {Array.from({ length: GOATS_TO_CAPTURE }, (_, i) => (
              <span
                key={i}
                className={`h-1.5 flex-1 rounded-[2px] transition-colors ${
                  i < state.goatsCaptured ? "bg-danger" : "bg-surface-2"
                }`}
              />
            ))}
          </div>

          {(online || names) && (
            <ul className="divide-y divide-line border-y border-line text-sm">
              {(["tiger", "goat"] as const).map((side) => {
                const p = online?.table.players[side];
                const you = online ? p?.isYou : names?.[side] === "You";
                return (
                  <li key={side} className="flex items-baseline justify-between gap-3 py-2.5">
                    <span className="text-muted">{side === "tiger" ? "Tigers" : "Goats"}</span>
                    <span className={`truncate font-semibold ${you ? "text-accent" : ""}`}>
                      {sideName(side) ?? "Open seat"}
                      {online && you && <span className="font-normal text-muted"> (you)</span>}
                      {p && !p.connected && (
                        <span className="font-normal text-muted"> reconnecting…</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="flex gap-2 py-4">
            {!online && (
              <button onClick={restart} className={`${lobbyUi.secondaryButton} flex-1`}>
                Restart game
              </button>
            )}
            <button
              onClick={() => setSoundOn(!soundOn)}
              aria-pressed={soundOn}
              className={lobbyUi.quietButton}
            >
              {soundOn ? "Sound on" : "Sound off"}
            </button>
          </div>

          <div className="space-y-2 border-t border-line py-4">
            <p className={lobbyUi.label}>Theme</p>
            <ThemeRow />
          </div>

          <details className="border-t border-line py-4 text-sm text-muted">
            <summary className="cursor-pointer font-semibold text-fg">How to play</summary>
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
          {talk}
        </>
      }
    >
      <StageFit
        ratio={1}
        reserve="9rem"
        normalClassName="relative w-full max-w-[600px]"
        className="relative"
      >
        <div
          ref={containerRef}
          className={full ? "h-full w-full" : "aspect-square w-full"}
          aria-label="Baghchal board"
        />
        {state.winner && (
          <div className="absolute inset-0 flex items-center justify-center rounded-md bg-bg/70">
            <div className="w-[min(20rem,90%)] rounded-md bg-surface px-6 py-5 shadow-2xl ring-1 ring-line">
              <p className="font-heading text-3xl">{statusText}</p>
              <p className="mt-1 text-sm text-muted">
                {state.winner === "tiger"
                  ? `${GOATS_TO_CAPTURE} goats were captured.`
                  : "No tiger can move."}
              </p>
              {online?.table.mySide && online.table.mySide === state.winner && (
                <p className="mt-2 font-semibold text-accent">You won.</p>
              )}
              <button onClick={restart} className={`${lobbyUi.button} mt-5 w-full`}>
                {online ? "Play again (swap sides)" : "Play again"}
              </button>
            </div>
          </div>
        )}
      </StageFit>
    </StageSplit>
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
    <div>
      <dd
        className={`text-2xl font-semibold tabular-nums ${danger && value > 0 ? "text-danger" : ""}`}
      >
        {value}
        {of !== undefined && <span className="text-sm font-normal text-muted">/{of}</span>}
      </dd>
      <dt className="text-xs text-muted">{label}</dt>
    </div>
  );
}
