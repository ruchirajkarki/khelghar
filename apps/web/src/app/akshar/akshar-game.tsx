"use client";

import { type AksharTiles, toHex } from "@khelghar/themes";
import {
  appendInput,
  backspace,
  CONSONANT_ROWS,
  canAdd,
  currentStreak,
  fitInput,
  type GameState,
  GUESS_ERROR_TEXT,
  type KeyState,
  keyStates,
  MAX_GUESSES,
  newGame,
  parseStats,
  recordGame,
  SIGN_KEYS,
  type Stats,
  shareText,
  signPreview,
  splitAksharas,
  submitGuess,
  type TileState,
  todaysPuzzle,
  VOWEL_KEYS,
  WORD_LENGTH,
  wordChecker,
} from "@khelghar/word-puzzle";
import Link from "next/link";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useGameStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { frameBackground, useAtlas } from "@/lib/art/dom";
import { countPlay } from "@/lib/count-play";
import { playSound } from "@/lib/sound";

const GAME_KEY = "khelghar-akshar-game";
const STATS_KEY = "khelghar-akshar-stats";

/** Kathmandu is UTC+5:45 all year. */
function msToNextPuzzle(now = Date.now()) {
  const offset = (5 * 60 + 45) * 60_000;
  const local = new Date(now + offset);
  const nextLocalMidnight = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate() + 1,
  );
  return nextLocalMidnight - offset - now;
}

function formatCountdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

/** Tiles look like small wooden blocks: a lit top edge and a darker base. */
const BLOCK =
  "inset 0 2px 0 rgb(255 255 255 / 0.16), inset 0 -4px 0 rgb(0 0 0 / 0.28), 0 2px 3px rgb(0 0 0 / 0.25)";

function tileStyle(state: TileState | undefined, tiles: AksharTiles): CSSProperties {
  if (!state) return {};
  return {
    background: toHex(tiles[state]),
    borderColor: toHex(tiles[state]),
    color: toHex(tiles.text),
    boxShadow: BLOCK,
  };
}

function keyStyle(state: KeyState | undefined, tiles: AksharTiles): CSSProperties {
  if (!state) return {};
  return { background: toHex(tiles[state]), color: toHex(tiles.text) };
}

export function AksharGame() {
  const { theme, soundOn } = useTheme();
  const { full } = useGameStage();
  const tiles = theme.games.akshar;
  // The painted wooden block (lib/art) behind letters being typed.
  const woodTile = frameBackground(useAtlas("akshar"), "tile");
  const [game, setGame] = useState<GameState | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [typed, setTyped] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [isWord, setIsWord] = useState<((w: string) => boolean) | null>(null);
  const [countdown, setCountdown] = useState("");
  const [copied, setCopied] = useState(false);
  const [shake, setShake] = useState(false);
  /** The row that was just checked, so only it turns over. */
  const [revealRow, setRevealRow] = useState<number | null>(null);
  const messageTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load today's puzzle, any saved progress and stats (this browser only for now).
  useEffect(() => {
    const today = todaysPuzzle();
    let saved: GameState | null = null;
    try {
      const raw = localStorage.getItem(GAME_KEY);
      const parsed = raw ? (JSON.parse(raw) as GameState) : null;
      if (parsed && parsed.puzzle === today.number && parsed.answer === today.answer)
        saved = parsed;
    } catch {}
    /* eslint-disable react-hooks/set-state-in-effect */
    setGame(saved ?? newGame(today.number, today.answer));
    setStats(parseStats(localStorage.getItem(STATS_KEY)));
    /* eslint-enable react-hooks/set-state-in-effect */
    // The big word list loads separately, so the board shows at once.
    void import("@khelghar/word-puzzle/guesses").then((m) =>
      setIsWord(() => wordChecker(m.GUESS_WORDS)),
    );
  }, []);

  useEffect(() => {
    const tick = () => setCountdown(formatCountdown(msToNextPuzzle()));
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, []);

  const flash = useCallback((text: string) => {
    setMessage(text);
    if (messageTimer.current) clearTimeout(messageTimer.current);
    messageTimer.current = setTimeout(() => setMessage(null), 2500);
  }, []);

  const keys = useMemo(() => (game ? keyStates(game.guesses, game.answer) : {}), [game]);
  const playing = game?.status === "playing";

  const press = useCallback(
    (key: string) => {
      if (!playing) return;
      setTyped((cur) => appendInput(cur, key) ?? cur);
    },
    [playing],
  );

  const erase = useCallback(() => setTyped((cur) => backspace(cur)), []);

  const enter = useCallback(() => {
    if (!game || game.status !== "playing") return;
    if (!isWord) {
      flash("Still loading the word list…");
      return;
    }
    const result = submitGuess(game, typed, isWord);
    if (!result.ok) {
      flash(GUESS_ERROR_TEXT[result.error]);
      setShake(true);
      setTimeout(() => setShake(false), 400);
      return;
    }
    const next = result.state;
    if (next.guesses.length === 1) countPlay("akshar");
    setRevealRow(next.guesses.length - 1);
    setGame(next);
    setTyped("");
    try {
      localStorage.setItem(GAME_KEY, JSON.stringify(next));
    } catch {}
    if (next.status !== "playing" && stats) {
      const s = recordGame(stats, next);
      setStats(s);
      try {
        localStorage.setItem(STATS_KEY, JSON.stringify(s));
      } catch {}
    }
    if (soundOn) playSound(next.status === "won" ? theme.sounds.win : theme.sounds.place, 0.6);
    if (next.status === "won")
      flash(
        ["Wow!", "Shabash!", "Ramro!", "Nice!", "Phew!", "Just in time!"][next.guesses.length - 1]!,
      );
  }, [game, typed, isWord, stats, soundOn, theme, flash]);

  // Physical keyboard: Enter and Backspace when the text box isn't focused.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "Enter") enter();
      else if (e.key === "Backspace") erase();
      else if (e.key.length >= 1 && /[\u0900-\u097F]/.test(e.key)) press(e.key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enter, erase, press]);

  async function share() {
    if (!game) return;
    const text = shareText(
      game,
      typeof window !== "undefined" ? `${window.location.origin}/akshar` : undefined,
    );
    try {
      if (navigator.share && /Mobi|Android/i.test(navigator.userAgent)) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      flash("Couldn't share. Try again.");
    }
  }

  if (!game || !stats) {
    return <div className="h-[32rem] animate-pulse rounded-md bg-surface" />;
  }

  const typedTiles = splitAksharas(typed);
  const rows = Array.from({ length: MAX_GUESSES }, (_, r) => {
    const g = game.guesses[r];
    if (g) return { tiles: g.tiles, states: g.states as (TileState | undefined)[], current: false };
    if (r === game.guesses.length && playing) {
      return { tiles: typedTiles, states: [] as (TileState | undefined)[], current: true };
    }
    return { tiles: [] as string[], states: [] as (TileState | undefined)[], current: false };
  });

  const streak = currentStreak(stats, game.puzzle);
  const winPct = stats.played ? Math.round((stats.won / stats.played) * 100) : 0;
  const maxDist = Math.max(1, ...stats.distribution);

  return (
    <div
      className={`flex flex-col gap-4 ${full ? "mx-auto my-auto w-full max-w-xl" : ""}`}
      lang="ne"
    >
      <div className="relative">
        {message && (
          <div
            role="status"
            className="absolute left-1/2 top-2 z-10 -translate-x-1/2 rounded-lg bg-fg px-3 py-2 text-sm font-medium text-bg shadow-lg"
            lang="en"
          >
            {message}
          </div>
        )}
        <div className="mx-auto grid w-full max-w-[16rem] gap-2" aria-label="Guesses" lang="ne">
          {rows.map((row, r) => (
            <div
              key={r}
              className={`grid grid-cols-3 gap-2 ${row.current && shake ? "animate-[akshar-shake_0.4s]" : ""} ${
                game.status === "won" && r === game.guesses.length - 1 && revealRow === r
                  ? "akshar-won"
                  : ""
              }`}
            >
              {Array.from({ length: WORD_LENGTH }, (_, i) => {
                const text = row.tiles[i] ?? "";
                const state = row.states[i];
                return (
                  <div
                    key={i}
                    aria-label={text ? `${text}${state ? `, ${stateLabel(state)}` : ""}` : "empty"}
                    className={`flex aspect-square items-center justify-center rounded-[6px] border-2 text-3xl sm:text-4xl font-semibold transition-colors duration-300 ${
                      state
                        ? r === revealRow
                          ? "akshar-flip"
                          : ""
                        : text
                          ? "akshar-pop border-muted bg-surface-2 shadow-[inset_0_2px_0_rgb(255_255_255/0.1),inset_0_-4px_0_rgb(0_0_0/0.25)]"
                          : "border-line bg-surface shadow-[inset_0_3px_4px_rgb(0_0_0/0.3)]"
                    }`}
                    style={{
                      ...(!state && text && woodTile
                        ? { ...woodTile, borderColor: "transparent", color: "#2b1d12" }
                        : tileStyle(state, tiles)),
                      animationDelay: state && r === revealRow ? `${i * 160}ms` : undefined,
                    }}
                  >
                    {text}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {playing ? (
        <>
          <label className="mx-auto flex w-full max-w-[18rem] flex-col gap-1 text-xs text-muted">
            <span lang="en">Or type with your Nepali keyboard</span>
            <input
              value={typed}
              onChange={(e) => setTyped(fitInput(e.target.value))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  enter();
                }
              }}
              lang="ne"
              inputMode="text"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="यहाँ टाइप गर्नुहोस्"
              className="rounded-lg border border-line bg-surface px-3 py-2 text-lg text-fg outline-none focus:border-accent"
            />
          </label>

          <Keyboard
            typed={typed}
            keys={keys}
            tiles={tiles}
            onKey={press}
            onEnter={enter}
            onBack={erase}
          />
        </>
      ) : (
        <section className="rounded-md bg-surface p-5 ring-1 ring-line" lang="en">
          <p className="font-heading text-xl">
            {game.status === "won" ? `You got it in ${game.guesses.length}!` : "Not this time."} The
            word was{" "}
            <span lang="ne" className="text-2xl text-accent">
              {game.answer}
            </span>
          </p>
          <div className="mt-4 grid grid-cols-4 gap-2 text-center">
            {[
              [stats.played, "Played"],
              [winPct, "Win %"],
              [streak, "Streak"],
              [stats.maxStreak, "Best streak"],
            ].map(([n, label]) => (
              <div key={label}>
                <div className="text-2xl font-semibold tabular-nums">{n}</div>
                <div className="text-xs text-muted">{label}</div>
              </div>
            ))}
          </div>
          <div className="mt-4 space-y-1">
            {stats.distribution.map((n, i) => (
              <div key={i} className="flex items-center gap-2 text-xs">
                <span className="w-3 text-muted">{i + 1}</span>
                <div
                  className="rounded-[3px] px-1.5 py-0.5 text-right font-semibold"
                  style={{
                    width: `${Math.max(8, (n / maxDist) * 100)}%`,
                    background: toHex(
                      game.status === "won" && game.guesses.length === i + 1
                        ? tiles.correct
                        : tiles.absent,
                    ),
                    color: toHex(tiles.text),
                  }}
                >
                  {n}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">Next word in {countdown}</p>
            <button onClick={share} className={lobbyUi.button}>
              {copied ? "Copied!" : "Share result"}
            </button>
          </div>
        </section>
      )}

      <HowToPlay tiles={tiles} />
      <style>{`@keyframes akshar-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
@keyframes akshar-flip{0%{transform:perspective(400px) rotateX(0)}45%{transform:perspective(400px) rotateX(90deg);filter:brightness(.7)}55%{transform:perspective(400px) rotateX(90deg)}100%{transform:perspective(400px) rotateX(0)}}
@keyframes akshar-pop{0%{transform:scale(.9)}60%{transform:scale(1.06)}100%{transform:scale(1)}}
@keyframes akshar-hop{0%,100%{transform:translateY(0)}40%{transform:translateY(-10px)}}
.akshar-flip{animation:akshar-flip .5s ease-out both}
.akshar-pop{animation:akshar-pop .14s ease-out}
.akshar-won>*{animation:akshar-hop .45s ease-out both}
.akshar-won>*:nth-child(1){animation-delay:.7s}.akshar-won>*:nth-child(2){animation-delay:.8s}.akshar-won>*:nth-child(3){animation-delay:.9s}
@media (prefers-reduced-motion:reduce){.akshar-flip,.akshar-pop,.akshar-won>*{animation:none}}`}</style>
    </div>
  );
}

function stateLabel(s: TileState) {
  return {
    correct: "right place",
    present: "in the word, other place",
    base: "right consonant, other vowel sign",
    absent: "not in the word",
  }[s];
}

function Keyboard({
  typed,
  keys,
  tiles,
  onKey,
  onEnter,
  onBack,
}: {
  typed: string;
  keys: Record<string, KeyState>;
  tiles: AksharTiles;
  onKey: (k: string) => void;
  onEnter: () => void;
  onBack: () => void;
}) {
  const btn =
    "flex h-11 min-w-0 flex-1 items-center justify-center rounded-[5px] bg-surface-2 text-lg font-medium text-fg ring-1 ring-inset ring-line shadow-[inset_0_-2px_0_rgb(0_0_0/0.2)] active:translate-y-px disabled:opacity-35 sm:h-12";
  // The first key of a conjunct like "क्ष" decides its colour.
  const stateOf = (k: string) => keys[k] ?? keys[[...k][0]!];
  // Vowel signs show on the akshara being typed: after क, the ि key reads कि.
  const signKey = (k: string) => (
    <button
      key={k}
      className={`${btn} text-base`}
      style={keyStyle(keys[k], tiles)}
      disabled={!canAdd(typed, k)}
      onClick={() => onKey(k)}
      aria-label={k === "्" ? "halant" : `sign ${k}`}
    >
      {signPreview(typed, k)}
    </button>
  );
  return (
    <div className="flex select-none flex-col gap-1.5" aria-label="Devanagari keyboard">
      <div className="flex gap-1">{SIGN_KEYS.slice(0, 10).map(signKey)}</div>
      <div className="flex gap-1">
        {VOWEL_KEYS.map((k) => (
          <button
            key={k}
            className={btn}
            style={keyStyle(stateOf(k), tiles)}
            disabled={!canAdd(typed, k)}
            onClick={() => onKey(k)}
          >
            {k}
          </button>
        ))}
      </div>
      {CONSONANT_ROWS.map((row, r) => (
        <div key={r} className="flex gap-1">
          {row.map((k) => (
            <button
              key={k}
              className={btn}
              style={keyStyle(stateOf(k), tiles)}
              disabled={!canAdd(typed, k)}
              onClick={() => onKey(k)}
            >
              {k}
            </button>
          ))}
        </div>
      ))}
      <div className="flex gap-1">
        <button className={`${btn} flex-[2] text-sm font-semibold`} onClick={onEnter} lang="en">
          Enter
        </button>
        {SIGN_KEYS.slice(10).map(signKey)}
        <button className={`${btn} flex-[2]`} onClick={onBack} aria-label="Backspace" lang="en">
          ⌫
        </button>
      </div>
    </div>
  );
}

function HowToPlay({ tiles }: { tiles: AksharTiles }) {
  return (
    <details className="rounded-md bg-surface p-4 text-sm ring-1 ring-line" lang="en">
      <summary className="cursor-pointer font-semibold">How to play</summary>
      <div className="mt-3 space-y-3 text-muted">
        <p>
          Guess the word in six tries. Every word has three aksharas (letters as you write them,
          like कि or स्ते). Build each one from a consonant, then a vowel sign. Use ् (halant) to join
          consonants.
        </p>
        <ul className="space-y-2">
          <li className="flex items-center gap-2">
            <SampleTile text="कि" state="correct" tiles={tiles} /> Right akshara, right place.
          </li>
          <li className="flex items-center gap-2">
            <SampleTile text="ता" state="present" tiles={tiles} /> In the word, somewhere else.
          </li>
          <li className="flex items-center gap-2">
            <SampleTile text="का" state="base" tiles={tiles} /> Right consonant here, but a
            different vowel sign (or ँ ं).
          </li>
          <li className="flex items-center gap-2">
            <SampleTile text="ग" state="absent" tiles={tiles} /> Not in the word.
          </li>
        </ul>
        <p>A new word comes every day at midnight, Nepal time.</p>
        <p>
          Words come from the Nepali spell-check dictionary compiled by Madan Puraskar Pustakalaya,
          used under the{" "}
          <Link href="/credits#akshar" className="underline hover:text-fg">
            GNU LGPL 2.1
          </Link>
          .
        </p>
      </div>
    </details>
  );
}

function SampleTile({
  text,
  state,
  tiles,
}: {
  text: string;
  state: TileState;
  tiles: AksharTiles;
}) {
  return (
    <span
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border-2 border-line text-lg font-semibold"
      style={tileStyle(state, tiles)}
      lang="ne"
    >
      {text}
    </span>
  );
}
