"use client";

import { type FormEvent, type ReactNode, useEffect, useState } from "react";
// Few computers ship a Limbu (Sirijonga) font; this one is only loaded on this page.
import "@fontsource/noto-sans-limbu/400.css";
import {
  CATEGORIES,
  CATEGORY_INFO,
  type CategoryChoice,
  type ClientMessages,
  cleanName,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NAME_MAX,
  normalizeCode,
  type QuizView,
  type RoomView,
  type ScoreLine,
} from "@khelghar/quiz";
import { StageSplit } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { TableTalk } from "@/components/talk/table-talk";
import { ArtPic } from "@/lib/art/pic";
import { useQuizRoom } from "./use-quiz-room";

const NAME_KEY = "khelghar:name";
const LETTERS = ["A", "B", "C", "D"];

/** Colors come from the site theme (globals.css), never from the game. */
const ui = {
  panel: lobbyUi.panel,
  button: lobbyUi.button,
  quietButton: lobbyUi.quietButton,
  input: lobbyUi.input,
  chip: (on: boolean) =>
    `rounded-[4px] px-3.5 py-1.5 text-sm font-semibold ring-1 transition disabled:opacity-40 ${
      on
        ? "bg-accent text-accent-fg ring-accent"
        : "bg-surface text-fg ring-line hover:ring-accent/60"
    }`,
  label: lobbyUi.label,
  notice: "rounded-[5px] bg-surface-2 px-4 py-2 text-sm text-fg ring-1 ring-accent/50",
  error: lobbyUi.error,
};

const CHOICES: CategoryChoice[] = ["mixed", ...CATEGORIES];

const choiceLabel = (c: CategoryChoice) => (c === "mixed" ? "Mixed" : CATEGORY_INFO[c].name);

/** Fonts for samples whose script most computers don't have. */
const sampleFont = (lang?: string) =>
  lang === "lif" ? { fontFamily: "'Noto Sans Limbu', var(--k-font-body)" } : undefined;

type Send = <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => void;

export function QuizGame() {
  const room = useQuizRoom();
  const { conn, view, notice, clearNotice } = room;

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(clearNotice, 3000);
    return () => clearTimeout(t);
  }, [notice, clearNotice]);

  if (conn.status === "in-room" && view) {
    const banners = (
      <>
        {conn.dropped && <p className={ui.notice}>Connection lost. Getting your place back…</p>}
        {notice && <p className={ui.error}>{notice}</p>}
      </>
    );
    const talk = (
      <TableTalk
        lines={room.talk.lines}
        meId={room.talk.meId}
        onSay={room.talk.say}
        voice={room.voice}
        onReport={room.report}
      />
    );
    if (view.stage === "lobby") {
      return (
        <Lobby
          view={view}
          send={room.send}
          onLeave={room.leave}
          talk={talk}
          banners={conn.dropped || notice ? banners : undefined}
        />
      );
    }
    return (
      <Play
        view={view}
        skew={room.skew}
        send={room.send}
        onLeave={room.leave}
        talk={talk}
        banners={conn.dropped || notice ? banners : undefined}
      />
    );
  }

  return (
    <Entry
      busy={conn.status === "connecting"}
      error={conn.status === "error" ? conn.message : null}
      onCreate={room.create}
      onJoin={room.join}
    />
  );
}

// ---- before joining -----------------------------------------------------

function Entry({
  busy,
  error,
  onCreate,
  onJoin,
}: {
  busy: boolean;
  error: string | null;
  onCreate: (name: string, category: CategoryChoice) => void;
  onJoin: (name: string, code: string) => void;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [category, setCategory] = useState<CategoryChoice>("mixed");

  // Remembered name, and a code from a shared link (?room=ABCD).
  useEffect(() => {
    const saved = localStorage.getItem(NAME_KEY);
    const fromLink = new URLSearchParams(window.location.search).get("room");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading browser-only storage once
    if (saved) setName(saved);
    if (fromLink) setCode(normalizeCode(fromLink));
  }, []);

  const clean = cleanName(name);
  const remember = () => localStorage.setItem(NAME_KEY, clean);

  const create = (e: FormEvent) => {
    e.preventDefault();
    if (!clean) return;
    remember();
    onCreate(clean, category);
  };
  const join = (e: FormEvent) => {
    e.preventDefault();
    if (!clean || code.length !== 4) return;
    remember();
    onJoin(clean, code);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className={ui.panel}>
        <label className={ui.label} htmlFor="quiz-name">
          Your name
        </label>
        <input
          id="quiz-name"
          className={`${ui.input} mt-2`}
          value={name}
          maxLength={NAME_MAX}
          placeholder="What should friends call you?"
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      {error && <p className={ui.error}>{error}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        <form onSubmit={create} className={`${ui.panel} space-y-3`}>
          <h2 className="text-lg font-bold">Start a quiz</h2>
          <p className="text-sm text-muted">
            Pick a category, then share the code with up to 7 friends.
          </p>
          <div className="flex flex-wrap gap-2">
            {CHOICES.map((c) => (
              <button
                type="button"
                key={c}
                className={ui.chip(c === category)}
                onClick={() => setCategory(c)}
              >
                {choiceLabel(c)}
              </button>
            ))}
          </div>
          <button className={ui.button} disabled={!clean || busy}>
            {busy ? "Connecting…" : "Make a room"}
          </button>
        </form>
        <form onSubmit={join} className={`${ui.panel} space-y-3`}>
          <h2 className="text-lg font-bold">Join friends</h2>
          <p className="text-sm text-muted">Type the 4-letter code from your friend.</p>
          <input
            className={`${ui.input} text-center font-mono text-2xl tracking-[0.4em] uppercase`}
            value={code}
            placeholder="ABCD"
            aria-label="Room code"
            onChange={(e) => setCode(normalizeCode(e.target.value))}
          />
          <button className={ui.button} disabled={!clean || code.length !== 4 || busy}>
            {busy ? "Connecting…" : "Join"}
          </button>
        </form>
      </div>
    </div>
  );
}

// ---- lobby ----------------------------------------------------------------

function Lobby({
  view,
  send,
  onLeave,
  talk,
  banners,
}: {
  view: RoomView;
  send: Send;
  onLeave: () => void;
  talk: ReactNode;
  banners?: ReactNode;
}) {
  const me = view.players.find((p) => p.isYou);
  const isHost = !!me?.isHost;
  const here = view.players.filter((p) => p.connected).length;
  const [copied, setCopied] = useState(false);

  const share = async () => {
    const url = `${window.location.origin}/quiz?room=${view.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the code is on screen anyway */
    }
  };

  return (
    <StageSplit
      asideWidth="18rem"
      className="mx-auto grid max-w-5xl gap-4 lg:grid-cols-[1fr_18rem]"
      top={banners}
      aside={
        <>
          <div className={ui.panel}>
            <p className={ui.label}>
              Players {view.players.length}/{MAX_PLAYERS}
            </p>
            <ul className="mt-2 space-y-1.5">
              {view.players.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2">
                  <span className={p.connected ? "" : "text-muted"}>
                    {p.name}
                    {p.isYou && <span className="text-muted"> (you)</span>}
                  </span>
                  {p.isHost && <span className="text-xs text-muted">host</span>}
                </li>
              ))}
            </ul>
          </div>
          {talk}
          <button className={`${ui.quietButton} w-full`} onClick={onLeave}>
            Leave the room
          </button>
        </>
      }
    >
      <div className={`${ui.panel} flex flex-wrap items-center justify-between gap-3`}>
        <div>
          <p className={ui.label}>Room code</p>
          <p className="font-mono text-4xl font-bold tracking-[0.3em]">{view.code}</p>
        </div>
        <button className={ui.quietButton} onClick={share}>
          {copied ? "Link copied" : "Copy invite link"}
        </button>
      </div>
      <div className={`${ui.panel} space-y-3`}>
        <p className={ui.label}>Category {isHost ? "(you pick)" : "(the host picks)"}</p>
        <div className="flex flex-wrap gap-2">
          {CHOICES.map((c) => (
            <button
              key={c}
              className={ui.chip(c === view.category)}
              disabled={!isHost || view.counts[c] < 10}
              onClick={() => send("setCategory", { category: c })}
            >
              {choiceLabel(c)}
            </button>
          ))}
        </div>
        <p className="text-sm text-muted">
          {view.category === "mixed"
            ? "A bit of everything: places, history, festivals, food, sport, wildlife, daily life and languages."
            : CATEGORY_INFO[view.category].blurb}
          {" · "}10 questions, 15 seconds each.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {isHost ? (
          <button
            className={ui.button}
            disabled={here < MIN_PLAYERS}
            onClick={() => send("start", {})}
          >
            Start the quiz
          </button>
        ) : (
          <p className="text-muted">Waiting for the host to start…</p>
        )}
        {isHost && here < MIN_PLAYERS && (
          <p className="text-sm text-muted">
            Share the code: you need at least {MIN_PLAYERS} players.
          </p>
        )}
      </div>
    </StageSplit>
  );
}

// ---- playing --------------------------------------------------------------

/** Re-render every 100 ms while there's a countdown. */
function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

function Play({
  view,
  skew,
  send,
  onLeave,
  talk,
  banners,
}: {
  view: RoomView;
  skew: number;
  send: Send;
  onLeave: () => void;
  talk: ReactNode;
  banners?: ReactNode;
}) {
  const g = view.game!;
  const now = useNow(view.deadline !== null) + skew;
  const left = view.deadline ? Math.max(0, view.deadline - now) : 0;
  const isHost = view.players.some((p) => p.isYou && p.isHost);

  return (
    <StageSplit
      asideWidth="18rem"
      className="mx-auto grid max-w-5xl gap-4 lg:grid-cols-[1fr_18rem]"
      top={banners}
      aside={
        <>
          <Scoreboard game={g} you={view.you} />
          {talk}
          <button className={`${ui.quietButton} w-full`} onClick={onLeave}>
            Leave the room
          </button>
        </>
      }
    >
      {g.phase === "finished" ? (
        <Final game={g} isHost={isHost} send={send} />
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className={ui.label}>
              Question {g.index + 1} of {g.total} · {CATEGORY_INFO[g.category].name}
            </span>
            {g.phase === "question" && (
              <span className="text-lg font-bold tabular-nums">{Math.ceil(left / 1000)}</span>
            )}
          </div>
          {g.phase === "question" && <TimeBar left={left} />}
          {g.phase === "ready" ? (
            <GetReady game={g} />
          ) : (
            <QuestionCard game={g} you={view.you} send={send} />
          )}
        </>
      )}
    </StageSplit>
  );
}

function TimeBar({ left }: { left: number }) {
  const pct = Math.min(100, (left / 15_000) * 100);
  return (
    <div
      className="h-2 overflow-hidden rounded-full bg-surface-2"
      role="progressbar"
      aria-valuenow={Math.round(pct)}
    >
      <div
        className={`h-full rounded-full transition-[width] duration-100 ease-linear ${pct < 25 ? "bg-danger" : "bg-accent"}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function GetReady({ game }: { game: QuizView }) {
  const info = CATEGORY_INFO[game.category];
  return (
    <div className={`${ui.panel} py-16 text-center`}>
      <p className="font-heading text-4xl">{info.name}</p>
      <p className="mt-1 text-muted">Question {game.index + 1} is coming…</p>
    </div>
  );
}

function QuestionCard({ game, you, send }: { game: QuizView; you: string; send: Send }) {
  const q = game.question!;
  const revealed = game.answer !== null;
  const mine = game.scoreboard.find((r) => r.id === you);
  const answered = game.scoreboard.filter((r) => r.answered).length;

  const style = (i: number) => {
    const base =
      "flex w-full items-center gap-3 rounded-md px-4 py-3.5 text-left font-semibold ring-1 transition";
    if (revealed) {
      if (i === game.answer) return `${base} bg-accent text-accent-fg ring-accent`;
      if (i === game.myChoice) return `${base} bg-danger/15 text-danger ring-danger/60`;
      return `${base} bg-surface text-muted ring-line opacity-60`;
    }
    if (game.myChoice === i) return `${base} bg-accent/20 text-fg ring-accent`;
    if (game.myChoice !== null) return `${base} bg-surface text-muted ring-line opacity-60`;
    return `${base} bg-surface text-fg ring-line hover:ring-accent active:scale-[0.99]`;
  };

  return (
    <div className="space-y-4">
      <div className={`${ui.panel} space-y-4 text-center`}>
        <h2 className="text-xl font-bold sm:text-2xl">{q.prompt}</h2>
        {q.sample && (
          <p
            lang={q.sample.lang}
            style={sampleFont(q.sample.lang)}
            className="rounded-[5px] bg-bg px-4 py-6 text-3xl leading-relaxed ring-1 ring-line sm:text-4xl"
          >
            {q.sample.text}
          </p>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {q.options.map((opt, i) => (
          <button
            key={i}
            className={style(i)}
            disabled={revealed || game.myChoice !== null}
            onClick={() => send("answer", { index: game.index, choice: i })}
          >
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[4px] bg-bg/40 text-sm font-semibold">
              {LETTERS[i]}
            </span>
            <span>{opt}</span>
          </button>
        ))}
      </div>
      {revealed ? (
        <div className={`${ui.panel} space-y-1`}>
          <p className="flex items-center gap-2 text-lg font-bold">
            {mine?.last && (
              <ArtPic game="quiz" name={mine.last.correct ? "right" : "wrong"} size={32} />
            )}
            {mine?.last?.correct
              ? `Right! +${mine.last.points}`
              : mine?.last
                ? "Not this time."
                : "Time ran out."}
          </p>
          {game.note && <p className="text-sm text-muted">{game.note}</p>}
        </div>
      ) : (
        <p className="text-center text-sm text-muted">
          {game.myChoice !== null ? "Locked in. " : ""}
          {answered} of {game.scoreboard.length} answered
        </p>
      )}
    </div>
  );
}

function Scoreboard({ game, you }: { game: QuizView; you: string }) {
  const revealed = game.phase === "reveal";
  return (
    <div className={ui.panel}>
      <p className={ui.label}>Scores</p>
      <ol className="mt-2 space-y-1.5">
        {game.scoreboard.map((r: ScoreLine) => (
          <li
            key={r.id}
            className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 ${r.id === you ? "bg-accent/15" : ""}`}
          >
            <span className="truncate">
              <span className="text-muted">{r.rank}.</span> {r.name}
              {game.phase === "question" && r.answered && (
                <span className="ml-1 text-xs text-muted">✓</span>
              )}
            </span>
            <span className="font-semibold">
              {revealed && r.last?.points ? (
                <span className="mr-1 text-xs text-accent">+{r.last.points}</span>
              ) : null}
              {r.score}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Final({ game, isHost, send }: { game: QuizView; isHost: boolean; send: Send }) {
  const top = game.scoreboard.filter((r) => r.rank === 1);
  return (
    <div className={`${ui.panel} space-y-5 py-8 text-center`}>
      <div>
        <div className="mx-auto mb-2 w-fit">
          <ArtPic game="quiz" name="trophy" size={88} />
        </div>
        <p className={ui.label}>Winner{top.length > 1 ? "s" : ""}</p>
        <p className="font-heading text-4xl">{top.map((r) => r.name).join(" & ")}</p>
        <p className="text-muted">{top[0]?.score ?? 0} points</p>
      </div>
      <ol className="mx-auto max-w-sm space-y-1 text-left">
        {game.scoreboard.map((r) => (
          <li key={r.id} className="flex justify-between gap-2">
            <span>
              {r.rank}. {r.name}
            </span>
            <span className="font-mono">{r.score}</span>
          </li>
        ))}
      </ol>
      {isHost ? (
        <button className={ui.button} onClick={() => send("playAgain", {})}>
          Back to the room
        </button>
      ) : (
        <p className="text-sm text-muted">
          The host can take everyone back to the room for another round.
        </p>
      )}
    </div>
  );
}
