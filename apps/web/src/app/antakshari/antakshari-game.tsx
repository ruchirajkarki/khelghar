"use client";

import {
  ALPHABETS,
  type Alphabet,
  type ClientMessages,
  DEFAULT_SETTINGS,
  type GameState,
  LETTERS,
  LIVES_CHOICES,
  lastLetter,
  letterLabel,
  MIN_PLAYERS,
  ROUND_CHOICES,
  type Settings,
  singerSeat,
  standings,
  type TableView,
  THINK_CHOICES,
  THRESHOLDS,
  TURN_TIMING,
  tally,
} from "@khelghar/antakshari";
/**
 * Antakshari screens: make or join a room, the lobby (host sets the rules),
 * the turn (think, sing, vote, result) and the final scores. Singing happens
 * over the table's voice chat; this page only shows the letter, the clock and
 * the votes. Nothing anyone sings is sent or stored.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { StageSplit } from "@/components/game-stage";
import { ChoiceRow, PlayModes } from "@/components/lobby/play-modes";
import { lobbyUi as ui } from "@/components/lobby/ui";
import { TableTalk } from "@/components/talk/table-talk";
import { useTheme } from "@/components/theme/theme-provider";
import { ArtPic } from "@/lib/art/pic";
import type { JoinRequest } from "@/lib/game-server";
import { playSound } from "@/lib/sound";
import { useAntakshariRoom } from "./use-antakshari-room";

type Send = <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => void;

export function AntakshariGame() {
  const room = useAntakshariRoom();
  const { conn, table } = room;

  useEffect(() => {
    if (!room.notice) return;
    const t = setTimeout(room.clearNotice, 3500);
    return () => clearTimeout(t);
  }, [room.notice, room.clearNotice]);

  if (conn.status === "in-room" && table) {
    const me = table.mySeat !== null ? table.seats[table.mySeat] : null;
    const banners = (
      <>
        {conn.dropped && <p className={ui.error}>Connection lost. Getting your seat back…</p>}
        {room.notice && <p className={ui.error}>{room.notice}</p>}
      </>
    );
    return (
      <StageSplit
        asideWidth="20rem"
        top={conn.dropped || room.notice ? banners : undefined}
        aside={
          <>
            <TableTalk
              lines={room.talk.lines}
              meId={room.talk.meId}
              onSay={room.talk.say}
              voice={room.voice}
              onReport={room.report}
            />
            {room.voice && !room.voice.enabled && (
              <p className="px-1 text-xs text-muted">
                No voice here? Start a phone or video call with your friends, or play in the same
                room, and use this page for the letters, the clock and the votes.
              </p>
            )}
            <Log lines={table.log} />
            {me?.isHost && table.game && table.game.phase !== "finished" && (
              <button
                className={`${ui.quietButton} w-full`}
                onClick={() => {
                  if (window.confirm("End the game now and show the scores?")) room.send("end", {});
                }}
              >
                End the game
              </button>
            )}
            <button className={`${ui.quietButton} w-full`} onClick={room.leave}>
              Leave the room
            </button>
          </>
        }
      >
        {table.game ? (
          <Play table={table} game={table.game} send={room.send} />
        ) : (
          <Lobby table={table} send={room.send} />
        )}
      </StageSplit>
    );
  }

  return (
    <Entry
      busy={conn.status === "connecting"}
      error={conn.status === "error" ? conn.message : null}
      onEnter={room.enter}
    />
  );
}

// ---- before joining -----------------------------------------------------

function Entry({
  busy,
  error,
  onEnter,
}: {
  busy: boolean;
  error: string | null;
  onEnter: (req: JoinRequest, name: string, settings: Settings) => void;
}) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  return (
    <div className="space-y-4">
      <PlayModes
        modes={["private"]}
        busy={busy}
        error={error}
        onEnter={(req, name) => onEnter(req, name, settings)}
        friendsOptions={<SettingsForm settings={settings} onChange={setSettings} />}
      />
      <div className="mx-auto max-w-5xl">
        <HowToPlay />
      </div>
    </div>
  );
}

function SettingsForm({
  settings,
  onChange,
  readOnly = false,
}: {
  settings: Settings;
  onChange: (s: Settings) => void;
  readOnly?: boolean;
}) {
  const set =
    <K extends keyof Settings>(key: K) =>
    (v: Settings[K]) => {
      if (!readOnly) onChange({ ...settings, [key]: v });
    };
  return (
    <fieldset className="space-y-3" disabled={readOnly}>
      <ChoiceRow<Alphabet>
        label="Letters"
        value={settings.alphabet}
        choices={ALPHABETS}
        onChange={set("alphabet")}
      />
      <ChoiceRow
        label="Time to start singing"
        value={settings.thinkSeconds}
        choices={THINK_CHOICES.map((n) => ({ id: n, label: `${n} s` }))}
        onChange={set("thinkSeconds")}
      />
      <ChoiceRow
        label="Lives"
        value={settings.lives}
        choices={LIVES_CHOICES.map((n) => ({ id: n, label: String(n) }))}
        onChange={set("lives")}
      />
      <ChoiceRow
        label="Rounds"
        value={settings.rounds}
        choices={ROUND_CHOICES.map((n) => ({ id: n, label: String(n) }))}
        onChange={set("rounds")}
      />
      <div>
        <ChoiceRow
          label="Votes a song needs"
          value={settings.threshold}
          choices={THRESHOLDS}
          onChange={set("threshold")}
        />
        <p className="mt-1 text-xs text-muted">
          {THRESHOLDS.find((t) => t.id === settings.threshold)?.blurb}. Anyone who doesn&apos;t vote
          in time counts as a yes.
        </p>
      </div>
    </fieldset>
  );
}

function HowToPlay() {
  return (
    <details className={`${ui.panel} text-sm text-fg`} open>
      <summary className="cursor-pointer font-semibold text-fg">How to play</summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5">
        <li>2 to 8 friends or family in one room. Make a room and share the code.</li>
        <li>
          On your turn you get a letter. Start singing a song that begins with it, over the
          room&apos;s voice chat, before the clock runs out (10 seconds unless the host changes it).
        </li>
        <li>
          When you finish, tap the letter your song ended on. Everyone else votes thumbs up or
          thumbs down. Repeats and made-up songs can be voted down.
        </li>
        <li>
          A song that counts scores 1, and its last letter goes to the next singer. No song in time,
          or voted down, costs a life, and the next singer gets the same letter.
        </li>
        <li>
          Out of lives, you&apos;re out. The last singer in wins; otherwise most songs after the
          last round, then most lives left.
        </li>
        <li>
          With देवनागरी letters it goes by sound: मा ends on म, मेरो on र, and स, श and ष count as one
          letter.
        </li>
        <li>Nothing you sing is recorded or saved. Voice only goes to the people in the room.</li>
      </ul>
    </details>
  );
}

// ---- lobby ---------------------------------------------------------------

function Lobby({ table, send }: { table: TableView; send: Send }) {
  const me = table.mySeat !== null ? table.seats[table.mySeat] : null;
  const isHost = !!me?.isHost;
  const people = table.seats.filter(Boolean).length;
  const [copied, setCopied] = useState(false);

  const share = async () => {
    const link = `${window.location.origin}${window.location.pathname}?room=${table.code}`;
    try {
      if (navigator.share) await navigator.share({ title: "Antakshari", url: link });
      else await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Share sheet closed: nothing to do.
    }
  };

  return (
    <>
      <div className={`${ui.panel} flex flex-wrap items-center justify-between gap-4`}>
        <div>
          <p className={ui.label}>Room code</p>
          <p className="font-mono text-5xl font-bold tracking-[0.3em] text-accent">{table.code}</p>
        </div>
        <button className={ui.quietButton} onClick={share}>
          {copied ? "Link copied" : "Share invite link"}
        </button>
      </div>

      <div className={ui.panel}>
        <p className={ui.label}>
          Singers ({people} of {table.seats.length})
        </p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {table.seats.map((s, i) =>
            s ? (
              <li
                key={i}
                className={`rounded-[4px] px-3 py-1 text-sm ring-1 ${s.isYou ? "bg-surface-2 ring-accent" : "ring-line"}`}
              >
                {s.name}
                {s.isHost && <span className="text-muted"> · host</span>}
                {!s.connected && <span className="text-muted"> · reconnecting…</span>}
              </li>
            ) : null,
          )}
        </ul>
      </div>

      <div className={ui.panel}>
        <p className={`${ui.label} mb-3`}>
          {isHost ? "Rules (you're the host)" : "Rules (the host picks)"}
        </p>
        <SettingsForm
          settings={table.settings}
          readOnly={!isHost}
          onChange={(s) => send("settings", s)}
        />
      </div>

      {isHost ? (
        <div className="space-y-2">
          <button
            className={`${ui.button} w-full py-3 text-lg`}
            disabled={people < MIN_PLAYERS}
            onClick={() => send("start", {})}
          >
            Start antakshari
          </button>
          {people < MIN_PLAYERS && (
            <p className="text-center text-sm text-muted">
              Waiting for at least one more singer. Share the code.
            </p>
          )}
        </div>
      ) : (
        <p className="text-center text-muted">Waiting for the host to start…</p>
      )}
      <HowToPlay />
    </>
  );
}

// ---- the game ------------------------------------------------------------

function useSecondsLeft(deadline: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [deadline]);
  return deadline ? Math.max(0, (deadline - now) / 1000) : null;
}

function stepSeconds(game: GameState) {
  if (game.phase === "think") return game.settings.thinkSeconds;
  if (game.phase === "sing") return TURN_TIMING.singMs / 1000;
  if (game.phase === "vote") return TURN_TIMING.voteMs / 1000;
  return TURN_TIMING.resultMs / 1000;
}

function Play({ table, game, send }: { table: TableView; game: GameState; send: Send }) {
  const { theme, soundOn } = useTheme();
  const singer = singerSeat(game);
  const mine = table.mySeat === singer;
  const name = (seat: number) => table.seats[seat]?.name ?? "A singer";
  const a = game.settings.alphabet;
  const left = useSecondsLeft(table.deadline);

  // A short sound when it's your turn, and at the end.
  const lastCue = useRef("");
  useEffect(() => {
    const cue = `${game.phase}:${game.turn}:${game.round}`;
    if (cue === lastCue.current) return;
    lastCue.current = cue;
    if (!soundOn) return;
    if (game.phase === "think" && mine) playSound(theme.sounds.place);
    if (game.phase === "finished") playSound(theme.sounds.win);
  }, [game.phase, game.turn, game.round, mine, soundOn, theme]);

  if (game.phase === "finished") {
    return <Finished table={table} game={game} send={send} />;
  }

  const letter = game.letter ?? (game.choices.length === 1 ? game.choices[0] : null);

  return (
    <div className="space-y-4">
      <div className={`${ui.panel} space-y-4 text-center`}>
        <p className={ui.label}>
          Round {game.round} of {game.settings.rounds} ·{" "}
          {mine ? "Your turn" : `${name(singer)}'s turn`}
        </p>
        <LetterCard alphabet={a} letters={letter ? [letter] : game.choices} />
        {left !== null && game.phase !== "result" && (
          <Clock left={left} total={stepSeconds(game)} urgent={game.phase === "think"} />
        )}
        <Step table={table} game={game} send={send} mine={mine} name={name} />
      </div>
      <Scores table={table} game={game} />
    </div>
  );
}

function LetterCard({ alphabet, letters }: { alphabet: Alphabet; letters: string[] }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      {letters.map((l, i) => (
        <span key={l} className="flex items-center gap-3">
          {i > 0 && <span className="text-muted">or</span>}
          <span
            className="inline-flex min-w-28 items-center justify-center rounded-md bg-surface-2 px-5 py-3 font-heading text-6xl font-bold text-accent ring-1 ring-line sm:text-7xl"
            lang={alphabet === "devanagari" ? "ne" : "en"}
          >
            {l}
          </span>
        </span>
      ))}
      {letters.length === 1 && letterLabel(alphabet, letters[0]) !== letters[0] && (
        <p className="w-full text-sm text-muted">Any of {letterLabel(alphabet, letters[0])}</p>
      )}
    </div>
  );
}

function Clock({ left, total, urgent }: { left: number; total: number; urgent: boolean }) {
  const pct = Math.max(0, Math.min(100, (left / total) * 100));
  const hot = urgent && left <= 3;
  return (
    <div className="mx-auto max-w-md" role="timer" aria-label={`${Math.ceil(left)} seconds left`}>
      <div className="h-2 overflow-hidden rounded-full bg-surface-2 ring-1 ring-line">
        <div
          className={`h-full transition-[width] duration-200 ${hot ? "bg-danger" : "bg-accent"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p
        className={`mt-1 text-sm tabular-nums ${hot ? "font-semibold text-danger" : "text-muted"}`}
      >
        {Math.ceil(left)} s
      </p>
    </div>
  );
}

function Step({
  table,
  game,
  send,
  mine,
  name,
}: {
  table: TableView;
  game: GameState;
  send: Send;
  mine: boolean;
  name: (seat: number) => string;
}) {
  const singer = name(singerSeat(game));
  const [picked, setPicked] = useState<string | null>(null);

  if (game.phase === "think") {
    if (!mine) return <p className="text-lg">{singer} is thinking of a song…</p>;
    const many = game.choices.length > 1;
    const choice = many
      ? picked && game.choices.includes(picked)
        ? picked
        : null
      : game.choices[0];
    return (
      <div className="space-y-3">
        {many && (
          <div className="space-y-2">
            <p className="text-sm text-muted">
              That ending can start a few ways. Pick your letter:
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {game.choices.map((l) => (
                <button key={l} className={ui.chip(choice === l)} onClick={() => setPicked(l)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
        )}
        <button
          className={`${ui.button} w-full max-w-sm py-4 text-xl`}
          disabled={!choice}
          onClick={() => send("sing", choice ? { letter: choice } : {})}
        >
          I&apos;m singing
        </button>
        <p className="flex items-center justify-center gap-2 text-sm text-muted">
          <ArtPic game="antakshari" name="mic" size={28} />
          Tap it as you start, then sing into your mic.
        </p>
      </div>
    );
  }

  if (game.phase === "sing") {
    if (!mine) {
      return <p className="text-lg">{singer} is singing. Listen in, then vote.</p>;
    }
    return (
      <EndLetterPad alphabet={game.settings.alphabet} onDone={(l) => send("done", { letter: l })} />
    );
  }

  if (game.phase === "vote") {
    const t = tally(game);
    const myVote = table.mySeat !== null ? game.votes[table.mySeat] : undefined;
    const canVote = table.mySeat !== null && game.voters.includes(table.mySeat);
    const ending = game.endLetter
      ? `Ended on ${letterLabel(game.settings.alphabet, game.endLetter)}.`
      : "No ending letter given.";
    return (
      <div className="space-y-3">
        <p className="text-lg">
          {mine ? "Your friends are voting on your song." : `Did ${singer}'s song count?`}
        </p>
        <p className="text-sm text-muted">{ending}</p>
        {canVote && (
          <div className="flex justify-center gap-3">
            <button
              className={`${ui.chip(myVote === true)} px-6 py-3 text-2xl`}
              aria-pressed={myVote === true}
              onClick={() => send("vote", { yes: true })}
            >
              <span className="text-base">Counts</span>
            </button>
            <button
              className={`${ui.chip(myVote === false)} px-6 py-3 text-2xl`}
              aria-pressed={myVote === false}
              onClick={() => send("vote", { yes: false })}
            >
              <span className="text-base">Doesn&apos;t</span>
            </button>
          </div>
        )}
        <p className="text-sm text-muted tabular-nums">
          {t.yes} yes · {t.no} no · {t.waiting} still to vote · needs {t.needed}
        </p>
      </div>
    );
  }

  // result
  const r = game.last;
  if (!r) return null;
  const who = name(r.seat);
  const next = game.choices.map((l) => letterLabel(game.settings.alphabet, l)).join(" or ");
  const text =
    r.outcome === "counted"
      ? `${who}'s song counts!`
      : r.outcome === "voted-down"
        ? `${who}'s song was voted down.`
        : r.outcome === "too-slow"
          ? `⏰ ${who} ran out of time.`
          : `${who} left the room.`;
  return (
    <div className="space-y-1">
      <p className="text-xl font-semibold">{text}</p>
      {r.knockedOut && <p className="text-danger">{who} is out of lives.</p>}
      <p className="text-sm text-muted">Next letter: {next}</p>
    </div>
  );
}

/**
 * The singer says which letter their song ended on: tap it, or type the
 * last word and let the page work it out. The word never leaves this page.
 */
function EndLetterPad({
  alphabet,
  onDone,
}: {
  alphabet: Alphabet;
  onDone: (letter: string | null) => void;
}) {
  const [word, setWord] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const fromWord = useMemo(
    () => (word.trim() ? lastLetter(alphabet, word) : null),
    [alphabet, word],
  );
  const letter = picked ?? fromWord;

  return (
    <div className="space-y-3 text-left">
      <p className="text-center text-lg font-semibold">Sing now!</p>
      <p className="text-center text-sm text-muted">
        When you finish, tap the letter your song ended on, then Done.
        {alphabet === "devanagari" && " Go by sound: मा is म, मेरो is र."}
      </p>
      <label className="block">
        <span className={ui.label}>Or type the last word (it stays on your phone)</span>
        <input
          className={`${ui.input} mt-1`}
          value={word}
          onChange={(e) => {
            setWord(e.target.value);
            setPicked(null);
          }}
          lang={alphabet === "devanagari" ? "ne" : "en"}
          autoComplete="off"
          placeholder={alphabet === "devanagari" ? "जस्तै: माया" : "e.g. love"}
        />
      </label>
      <div className="flex flex-wrap justify-center gap-1.5" role="group" aria-label="Last letter">
        {LETTERS[alphabet].map((l) => (
          <button
            key={l}
            className={`min-w-10 rounded-lg px-2 py-1.5 text-lg font-semibold ring-1 transition ${
              letter === l
                ? "bg-accent text-accent-fg ring-accent"
                : "bg-surface text-fg ring-line hover:ring-accent/60"
            }`}
            aria-pressed={letter === l}
            onClick={() => setPicked(l)}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="flex flex-col items-center gap-2">
        <button
          className={`${ui.button} w-full max-w-sm py-3 text-lg`}
          disabled={!letter}
          onClick={() => onDone(letter)}
        >
          Done{letter ? `: ended on ${letterLabel(alphabet, letter)}` : ""}
        </button>
        <button className="text-sm text-muted hover:text-fg" onClick={() => onDone(null)}>
          Done, but I&apos;m not sure of the letter (the next one is picked at random)
        </button>
      </div>
    </div>
  );
}

function Hearts({ lives, max }: { lives: number; max: number }) {
  return (
    <span aria-label={`${lives} of ${max} lives`} className="tracking-tight">
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={i < lives ? "text-danger" : "text-muted/40"} aria-hidden>
          ♥
        </span>
      ))}
    </span>
  );
}

function Scores({ table, game }: { table: TableView; game: GameState }) {
  const singer = game.phase === "finished" ? null : singerSeat(game);
  const voters = new Set(game.voters);
  return (
    <div className={ui.panel}>
      <p className={ui.label}>Singers</p>
      <ul className="mt-2 divide-y divide-line">
        {game.players.map((p) => {
          const s = table.seats[p.seat];
          const voted = p.seat in game.votes;
          return (
            <li
              key={p.seat}
              className={`flex items-center gap-2 py-2 ${p.out ? "opacity-50" : ""}`}
            >
              <span className="w-5 text-center" aria-hidden>
                {p.seat === singer
                  ? "singing"
                  : game.phase === "vote" && voters.has(p.seat)
                    ? voted
                      ? "✓"
                      : "…"
                    : ""}
              </span>
              <span className="min-w-0 flex-1 truncate">
                {s?.name ?? "A singer"}
                {s?.isYou && <span className="text-muted"> (you)</span>}
                {p.left ? (
                  <span className="text-muted"> · left</span>
                ) : p.out ? (
                  <span className="text-muted"> · out</span>
                ) : (
                  s && !s.connected && <span className="text-muted"> · reconnecting…</span>
                )}
              </span>
              <Hearts lives={p.lives} max={game.settings.lives} />
              <span className="w-16 text-right text-sm tabular-nums">
                {p.songs} {p.songs === 1 ? "song" : "songs"}
              </span>
            </li>
          );
        })}
      </ul>
      {table.seats.some((s, i) => s && !s.inGame && !game.players.some((p) => p.seat === i)) && (
        <p className="mt-2 text-xs text-muted">
          Also here (voting, singing next game):{" "}
          {table.seats
            .filter((s, i) => s && !game.players.some((p) => p.seat === i))
            .map((s) => s!.name)
            .join(", ")}
        </p>
      )}
    </div>
  );
}

function Finished({ table, game, send }: { table: TableView; game: GameState; send: Send }) {
  const me = table.mySeat !== null ? table.seats[table.mySeat] : null;
  const name = (seat: number) => table.seats[seat]?.name ?? "A singer";
  const won = game.winners.map(name);
  return (
    <div className="space-y-4">
      <div className={`${ui.panel} space-y-3 text-center`}>
        {won.length > 0 && (
          <div className="mx-auto w-fit">
            <ArtPic game="antakshari" name="trophy" size={80} />
          </div>
        )}
        <p className={ui.label}>Game over</p>
        <p className="font-heading text-3xl font-bold">
          {won.length
            ? `${won.join(" and ")} ${won.length > 1 ? "win" : "wins"}!`
            : "Nobody's left singing."}
        </p>
        <ol className="mx-auto max-w-sm space-y-1 text-left">
          {standings(game).map((p, i) => (
            <li key={p.seat} className="flex items-center gap-2">
              <span className="w-6 text-muted">{i + 1}.</span>
              <span className="flex-1 truncate">{name(p.seat)}</span>
              <Hearts lives={p.lives} max={game.settings.lives} />
              <span className="w-16 text-right tabular-nums">
                {p.songs} {p.songs === 1 ? "song" : "songs"}
              </span>
            </li>
          ))}
        </ol>
        {me?.isHost ? (
          <button className={ui.button} onClick={() => send("playAgain", {})}>
            Play again
          </button>
        ) : (
          <p className="text-sm text-muted">The host can start another game.</p>
        )}
      </div>
    </div>
  );
}

function Log({ lines }: { lines: string[] }) {
  if (!lines.length) return null;
  return (
    <div className={`${ui.panel} text-sm`}>
      <p className={ui.label}>What just happened</p>
      <ul className="mt-2 space-y-1" aria-live="polite">
        {lines.slice(-6).map((l, i) => (
          <li key={i} className="text-muted last:text-fg">
            {l}
          </li>
        ))}
      </ul>
    </div>
  );
}
