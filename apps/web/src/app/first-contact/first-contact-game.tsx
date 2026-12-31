"use client";

import {
  type Command,
  dailyNumber,
  dailySeed,
  type Evidence,
  exchangeOf,
  type GameState,
  type Glyph,
  type GlyphShape,
  heard,
  MEANINGS,
  type Meaning,
  type Move,
  makeGlyphs,
  makeSignal,
  nepalDateKey,
  newGame,
  play,
  SAMPLES,
  type Signal,
  START_TRUST,
  type Statement,
  type Step,
  seen,
  stepDone,
  type Verb,
} from "@khelghar/first-contact";
import { useEffect, useMemo, useState } from "react";
import { StageSplit, useGameStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { Bay } from "./bay";
import { type Action, type BayState, type Mood, THINGS, type ThingId } from "./bay-view";
import { GlyphMark } from "./glyph";
import { lastSeed, loadGame, saveGame } from "./progress";
import { type Cue, hush, perform, type Speaking } from "./sounds";
import { goalText, MEANING_LABEL, phrase, sentenceLine, visitorDoes, youDo } from "./words";

const EXCHANGES = ["Experiment", "It asks", "A new word", "Orders", "Answer"];

/** The visitor's sentences on this step. */
const spoken = (step: Step): Glyph[][] =>
  step.kind === "speak" || step.kind === "explore"
    ? []
    : step.kind === "orders"
      ? step.glyphs
      : [step.glyphs];

/** What the bay shows for this moment. */
function sceneFor(step: Step, state: GameState): Omit<BayState, "selected"> {
  const { reply, status } = state;
  const you = (c: Command): Action => ({ ...c, by: "you", refused: false, repeat: false });
  const visitor = (s: Statement, repeat = false): Action => ({
    ...s,
    by: "visitor",
    refused: s.not,
    repeat,
  });
  const nothing = { action: null, threat: null };
  if (status === "left") return { ...nothing, mood: "gone" };
  if (status === "done") return { ...nothing, mood: "gone" };
  if (reply?.kind === "named") return { ...nothing, action: you(reply.event), mood: "calm" };
  if (step.kind === "show") return { ...nothing, action: visitor(step.said, true), mood: "calm" };
  if (step.kind === "judge") {
    if (!reply) return { action: null, threat: step.arm, mood: "calm" };
    // What you chose is what happens.
    const right = reply.kind === "right";
    const stopped = right === step.stop;
    return {
      ...nothing,
      action: stopped ? null : you(step.arm),
      mood: right ? "pleased" : "recoil",
    };
  }
  if (!reply) return { ...nothing, mood: "calm" };
  const event = "event" in reply ? reply.event : null;
  const mood: Mood =
    reply.kind === "right" || reply.kind === "partly"
      ? "pleased"
      : reply.kind === "wrong"
        ? "recoil"
        : "puzzled";
  return {
    ...nothing,
    action: event && (step.kind === "speak" ? visitor(event) : you(event)),
    mood: step.kind === "speak" && event && mood === "pleased" ? "calm" : mood,
  };
}

const ARM: Record<Command["verb"], string> = {
  give: "hand over",
  open: "open",
  light: "light up",
};

/** The line under the bay: what's happening, or what came of your last move. */
function caption(step: Step, state: GameState): string {
  const { reply } = state;
  if (reply?.kind === "named")
    return `${youDo(reply.event)} The visitor tells you its words for that.`;
  switch (step.kind) {
    case "show":
      return visitorDoes(step.said);
    case "explore":
      return "Your turn. Tap something and do something to it, and the visitor will say it in its language.";
    case "ask":
      if (reply?.kind === "right")
        return `${youDo(step.said)} The visitor hums. That's what it wanted.`;
      if (reply?.kind === "wrong")
        return `${youDo(reply.event)} It recoils. That isn't what it asked for.`;
      return "It wants something from you. Do what it asks.";
    case "judge": {
      const t = `the ${step.arm.colour} ${step.arm.noun}`;
      const truth = step.stop
        ? `It was asking you not to ${phrase(step.arm)}.`
        : `It had no objection to the arm going near ${t}.`;
      if (reply?.kind === "right")
        return step.stop ? `You stop the arm in time. ${truth}` : `The arm carries on. ${truth}`;
      if (reply) return `That upset it. ${truth}`;
      return `The arm has started by itself. It's about to ${ARM[step.arm.verb]} ${t}, and the visitor speaks up. Does it want you to stop the arm?`;
    }
    case "orders":
      if (reply?.kind === "right") return `${youDo(reply.event)} That's everything it asked for.`;
      if (reply?.kind === "partly") return `${youDo(reply.event)} It hums. There's more to do.`;
      if (reply?.kind === "wrong") return `${youDo(reply.event)} It recoils. It didn't want that.`;
      return "Three sentences at once. Do everything it asks for, and leave alone what it doesn't want.";
    case "speak":
      if (!reply) return goalText(step.goal);
      if (reply.kind === "misunderstood") {
        const did = reply.event.not
          ? `It agrees not to ${phrase(reply.event)}.`
          : visitorDoes(reply.event);
        return `${did} That's what you said, but not what you meant. ${goalText(step.goal)}`;
      }
      if (reply.kind === "right")
        return step.goal.not
          ? `It covers the ${step.goal.colour} ${step.goal.noun} and leaves it alone. It understood you.`
          : `${visitorDoes(step.goal)} It understood you.`;
      return `It tilts its head. That wasn't a sentence. ${goalText(step.goal)}`;
  }
}

export function FirstContactGame() {
  const { soundOn } = useTheme();
  const { full } = useGameStage();
  const [today] = useState(() => nepalDateKey());
  const [state, setState] = useState<GameState>(() => loadGame(lastSeed(today)));
  const signal = useMemo(() => makeSignal(state.seed), [state.seed]);
  const shapes = useMemo(() => makeGlyphs(state.seed), [state.seed]);
  /** The word being said out loud. */
  const [speaking, setSpeaking] = useState<Speaking>(null);
  /** The word being written about, and where its picker opens. */
  const [picking, setPicking] = useState<{ glyph: Glyph; at: "message" | "notebook" } | null>(null);
  const [selected, setSelected] = useState<ThingId | null>(null);
  /** The next thing you do is an experiment, not your answer. */
  const [trying, setTrying] = useState(false);

  // Leaving the page, or turning sound off, stops the visitor mid-word.
  useEffect(() => {
    if (!soundOn) hush();
    return hush;
  }, [soundOn]);

  const step = signal.steps[state.step];
  const playing = state.status === "playing";
  const finished = stepDone(signal, state);
  const isDaily = state.seed === dailySeed(today);
  const left = SAMPLES - state.samples.length;
  const answering = playing && !finished;
  const experimenting = playing && (step.kind === "explore" || (answering && trying));
  const canAct = experimenting || (answering && (step.kind === "ask" || step.kind === "orders"));

  const scene = useMemo(() => ({ ...sceneFor(step, state), selected }), [step, state, selected]);
  const text =
    state.status === "left"
      ? "The visitor has had enough. It goes."
      : state.status === "done"
        ? "The visitor says goodbye and goes back to its ship."
        : experimenting && trying
          ? "This one won't count as your answer. Do something, and the visitor will say it."
          : caption(step, state);
  const hear = (sentences: Glyph[][], cue?: Cue) => {
    if (soundOn && (sentences.length > 0 || cue))
      void perform(state.seed, sentences, cue, setSpeaking);
  };

  const update = (next: GameState) => {
    setState(next);
    saveGame(next);
  };
  const send = (move: Move) => {
    const next = play(signal, state, move);
    if (next === state) return;
    // A visit counts once, when the player first moves on. Coming back to it doesn't.
    if (state.step === 0 && next.step > 0) countPlay("first-contact");
    const { reply } = next;
    if (next.step !== state.step) {
      setPicking(null);
      setSelected(null);
      hear(spoken(signal.steps[next.step]));
    } else if (next.status === "done" && state.status !== "done") hear([], "goodbye");
    else if (reply && reply !== state.reply) {
      if (reply.kind === "named") hear([reply.glyphs]);
      else
        hear(
          move.kind === "speak" ? [move.glyphs] : [],
          reply.kind === "right" || reply.kind === "partly" ? "right" : "wrong",
        );
    }
    update(next);
  };
  const act = (id: ThingId, verb: Verb) => {
    const thing = THINGS.find((t) => t.id === id);
    if (!thing) return;
    const command = { verb, colour: thing.colour, noun: thing.noun };
    send({ kind: experimenting ? "sample" : "do", command });
    setSelected(null);
    setTrying(false);
  };
  const start = (seed: string, fresh = false) => {
    setPicking(null);
    setSelected(null);
    setTrying(false);
    hush();
    update(fresh ? newGame(seed) : loadGame(seed));
  };
  const pick = (glyph: Glyph, at: "message" | "notebook") =>
    setPicking(picking?.glyph === glyph && picking.at === at ? null : { glyph, at });
  const picker = (at: "message" | "notebook") =>
    picking?.at === at && (
      <MeaningPicker
        glyph={picking.glyph}
        shapes={shapes}
        notes={state.notes}
        onPick={(meaning) => {
          send({ kind: "note", glyph: picking.glyph, meaning });
          setPicking(null);
        }}
      />
    );

  const named = state.reply?.kind === "named" ? state.reply.glyphs : null;
  const asked = spoken(step);
  // What it says about your experiment comes last, under the sentence you're working on.
  const lines = named ? [...asked, named] : asked;
  const speakingLine = named ? asked.length : 0;
  const words = heard(signal, state);

  return (
    <StageSplit
      top={
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <p>
            <span className="font-semibold">
              {isDaily ? `Signal ${dailyNumber(today)}` : "Practice signal"}
            </span>
            <span className="text-muted">
              {" "}
              · Exchange {exchangeOf(signal, state.step) + 1} of {EXCHANGES.length}:{" "}
              {EXCHANGES[exchangeOf(signal, state.step)]}
            </span>
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <Meter name="Experiments left" left={left} of={SAMPLES} />
            <Meter name="Trust" left={state.trust} of={START_TRUST} />
          </div>
        </div>
      }
      aside={
        <>
          <section>
            <h2 className="text-xl">Notebook</h2>
            <p className="mt-1 text-sm text-muted">
              Its language has eight words: {MEANINGS.map((m) => MEANING_LABEL[m]).join(", ")}. Tap
              a word to write down your guess. Nobody will tell you if it's right.
            </p>
            <ul className="mt-3 grid grid-cols-4 gap-2">
              {words.map((g) => (
                <li key={g}>
                  <WordButton
                    shape={shapes[g]}
                    guess={state.notes[g]}
                    active={picking?.glyph === g && picking.at === "notebook"}
                    onClick={() => pick(g, "notebook")}
                  />
                </li>
              ))}
            </ul>
            {picker("notebook")}
          </section>
          <Log evidence={seen(signal, state)} shapes={shapes} />
        </>
      }
    >
      <div
        className={`overflow-hidden rounded-md bg-[#15120f] text-[#e9b85c] ${
          full ? "flex min-h-[20rem] flex-1 flex-col" : ""
        }`}
      >
        <Bay
          key={state.seed}
          seed={state.seed}
          state={scene}
          speaking={speaking !== null}
          label={text}
          canAct={canAct}
          timed={answering && step.kind === "judge"}
          hold={picking !== null || trying}
          onSelect={setSelected}
          onAct={act}
          onLand={() => send({ kind: "judge", stop: false })}
          className={full ? "min-h-[16rem] flex-1" : "aspect-[6/5] w-full sm:aspect-[16/10]"}
        />
        <div className="px-3 pt-3 pb-4 sm:px-4">
          <p aria-live="polite" className="max-w-[60ch] text-lg text-[#f1e6d0]">
            {text}
          </p>
          {step.kind === "explore" && playing && (
            <p className="mt-1 max-w-[60ch] text-[#cfc3ad]">
              {state.samples.length === 0
                ? "You have six experiments for the whole visit, so choose ones that tell words apart."
                : "Change one thing at a time and only one word should change. Save an experiment or two for later if you can."}
            </p>
          )}
        </div>
        {playing && lines.length > 0 && (
          <div className="space-y-2 border-t border-[#3b332a] px-3 py-3 sm:px-4">
            {lines.map((line, i) => {
              const done = step.kind === "orders" && state.done.includes(i);
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: the sentences of a step never move
                <div key={i}>
                  {named && i === asked.length && (
                    <p className="mb-1.5 text-sm text-[#cfc3ad]">Its words for what you did</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    {line.map((g, j) => (
                      <WordButton
                        key={g}
                        large
                        small={lines.length > 2}
                        spoken={speaking?.word === j && speaking.line + speakingLine === i}
                        shape={shapes[g]}
                        guess={state.notes[g]}
                        active={picking?.glyph === g && picking.at === "message"}
                        onClick={() => pick(g, "message")}
                      />
                    ))}
                    {done && <span className="pl-1 text-sm font-semibold">Done</span>}
                  </div>
                </div>
              );
            })}
            {soundOn && (
              <button
                type="button"
                className="rounded-[5px] py-2 text-sm font-semibold text-[#cfc3ad] underline underline-offset-4 hover:text-[#e9b85c]"
                onClick={() => hear(named ? [named] : asked)}
              >
                Hear it again
              </button>
            )}
          </div>
        )}
      </div>
      {picker("message")}

      {playing ? (
        <div className="flex flex-wrap items-end gap-3">
          {finished && (
            <button type="button" className={lobbyUi.button} onClick={() => send({ kind: "next" })}>
              {step.kind === "explore"
                ? "I'm ready to talk"
                : state.step === signal.steps.length - 1
                  ? "Say goodbye"
                  : "Go on"}
            </button>
          )}
          {answering && step.kind === "judge" && !trying && (
            <>
              <button
                type="button"
                className={lobbyUi.button}
                onClick={() => send({ kind: "judge", stop: true })}
              >
                Stop the arm
              </button>
              <button
                type="button"
                className={lobbyUi.secondaryButton}
                onClick={() => send({ kind: "judge", stop: false })}
              >
                Let it carry on
              </button>
            </>
          )}
          {answering && step.kind === "speak" && !trying && (
            <SpeakTask
              key={state.step}
              words={words}
              shapes={shapes}
              notes={state.notes}
              send={send}
            />
          )}
          {answering && step.kind !== "explore" && (left > 0 || trying) && (
            <button
              type="button"
              className={lobbyUi.quietButton}
              onClick={() => {
                setTrying(!trying);
                setSelected(null);
              }}
            >
              {trying ? "Never mind" : `Try an experiment first (${left} left)`}
            </button>
          )}
        </div>
      ) : (
        <Ending
          signal={signal}
          state={state}
          shapes={shapes}
          title={isDaily ? `First Contact, signal ${dailyNumber(today)}` : null}
          onRetry={() => start(state.seed, true)}
          onPractice={() => start(`practice:${Date.now().toString(36)}`)}
        />
      )}
      {playing && !isDaily && (
        <button
          type="button"
          className={lobbyUi.quietButton}
          onClick={() => start(dailySeed(today))}
        >
          Back to today's signal
        </button>
      )}
    </StageSplit>
  );
}

function Meter({ name, left, of }: { name: string; left: number; of: number }) {
  return (
    <p className="flex items-center gap-2 text-sm text-muted">
      {name}: {left}
      <span aria-hidden className="flex gap-1">
        {Array.from({ length: of }, (_, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: identical fixed marks
            key={i}
            className={`h-4 w-1.5 rounded-[1px] ${i < left ? "bg-accent" : "bg-line"}`}
          />
        ))}
      </span>
    </p>
  );
}

function WordButton({
  shape,
  guess,
  active,
  large = false,
  small = false,
  spoken = false,
  onClick,
}: {
  shape: GlyphShape;
  guess: Meaning | undefined;
  active: boolean;
  large?: boolean;
  /** Tighter, when there are several sentences. */
  small?: boolean;
  /** Being said out loud right now. */
  spoken?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={guess ? `Word you think means ${MEANING_LABEL[guess]}` : "Unknown word"}
      onClick={onClick}
      className={`flex flex-col items-center rounded-[5px] ${small ? "gap-0.5 px-1.5 py-1" : "gap-1 px-2 py-2"} ring-1 ring-inset ${
        spoken ? "bg-[#3b2f1c] text-[#ffe0a0]" : ""
      } ${
        large ? "min-w-[4.25rem]" : "w-full"
      } ${active ? "ring-current" : large ? "ring-[#3b332a]" : "ring-line hover:bg-surface-2"}`}
    >
      <GlyphMark shape={shape} className={small ? "h-9" : large ? "h-14" : "h-10"} />
      <span className={`text-sm ${large ? "text-[#cfc3ad]" : "text-muted"}`}>
        {guess ? MEANING_LABEL[guess] : "?"}
      </span>
    </button>
  );
}

function MeaningPicker({
  glyph,
  shapes,
  notes,
  onPick,
}: {
  glyph: Glyph;
  shapes: GlyphShape[];
  notes: GameState["notes"];
  onPick: (meaning: Meaning | null) => void;
}) {
  const used = new Set(Object.values(notes));
  return (
    <div className="mt-3 border-l-2 border-accent pl-3">
      <p className="flex items-center gap-2 text-sm text-muted">
        <GlyphMark shape={shapes[glyph]} className="h-7 text-fg" /> I think this means
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {MEANINGS.map((m) => (
          <button
            key={m}
            type="button"
            className={`${lobbyUi.chip(notes[glyph] === m)} ${
              used.has(m) && notes[glyph] !== m ? "opacity-50" : ""
            }`}
            onClick={() => onPick(m)}
          >
            {MEANING_LABEL[m]}
          </button>
        ))}
        {notes[glyph] && (
          <button type="button" className={lobbyUi.quietButton} onClick={() => onPick(null)}>
            Clear
          </button>
        )}
      </div>
    </div>
  );
}

/** Every sentence whose meaning you've seen, to compare. */
function Log({ evidence, shapes }: { evidence: Evidence[]; shapes: GlyphShape[] }) {
  return (
    <section>
      <h2 className="text-xl">What you've seen</h2>
      <ol className="mt-2 divide-y divide-line border-y border-line">
        {evidence.map((e, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the list only grows
          <li key={i} className="flex items-center gap-3 py-2">
            <span className="flex shrink-0 gap-1.5">
              {e.glyphs.map((g) => (
                <GlyphMark key={g} shape={shapes[g]} className="h-8" />
              ))}
            </span>
            <span className="text-sm text-muted">{sentenceLine(e.meant)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function SpeakTask({
  words,
  shapes,
  notes,
  send,
}: {
  words: Glyph[];
  shapes: GlyphShape[];
  notes: GameState["notes"];
  send: (move: Move) => void;
}) {
  const [line, setLine] = useState<Glyph[]>([]);
  const rest = words.filter((g) => !line.includes(g));
  const row = (glyphs: Glyph[], onClick: (g: Glyph) => void) =>
    glyphs.map((g) => (
      <span key={g} className="w-[4.25rem]">
        <WordButton shape={shapes[g]} guess={notes[g]} active={false} onClick={() => onClick(g)} />
      </span>
    ));
  return (
    <div className="w-full space-y-4">
      <div>
        <p className={lobbyUi.label}>Your sentence. Word order matters.</p>
        <div className="mt-1.5 flex min-h-[5.75rem] flex-wrap items-center gap-2 border-b-2 border-line pb-2">
          {line.length > 0 ? (
            row(line, (g) => setLine(line.filter((x) => x !== g)))
          ) : (
            <span className="text-muted">Tap words below to add them.</span>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">{row(rest, (g) => setLine([...line, g]))}</div>
      <button
        type="button"
        className={lobbyUi.button}
        disabled={line.length === 0}
        onClick={() => send({ kind: "speak", glyphs: line })}
      >
        Say it
      </button>
    </div>
  );
}

function Ending({
  signal,
  state,
  shapes,
  title,
  onRetry,
  onPractice,
}: {
  signal: Signal;
  state: GameState;
  shapes: GlyphShape[];
  title: string | null;
  onRetry: () => void;
  onPractice: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const won = state.status === "done";
  const { mistakes } = state;
  const used = state.samples.length;
  const score =
    mistakes === 0
      ? "without a single mistake"
      : `with ${mistakes} ${mistakes === 1 ? "mistake" : "mistakes"}`;
  return (
    <section className="space-y-4">
      <h2 className="text-2xl">
        {won ? "You learned its language" : "It left before you understood each other"}
      </h2>
      {won ? (
        <>
          <p className="text-muted">
            You got through all five exchanges {score}, using {used} of {SAMPLES} experiments. Its
            eight words:
          </p>
          <ul className="grid max-w-md grid-cols-4 gap-x-4 gap-y-3">
            {MEANINGS.map((m) => (
              <li key={m} className="flex items-center gap-2">
                <GlyphMark shape={shapes[signal.language.words[m]]} className="h-9 shrink-0" />
                <span className="text-sm">{MEANING_LABEL[m]}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-muted">
          Try changing one thing at a time when you experiment. If you open the red jar and then the
          blue jar, the word that changes is the colour.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="button" className={lobbyUi.button} onClick={won ? onPractice : onRetry}>
          {won ? "Answer another signal" : "Try this signal again"}
        </button>
        {!won && (
          <button type="button" className={lobbyUi.secondaryButton} onClick={onPractice}>
            Answer another signal
          </button>
        )}
        {won && title && (
          <button
            type="button"
            className={lobbyUi.secondaryButton}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  `${title}: learned the language ${score}, ${used} of ${SAMPLES} experiments.\n${location.href}`,
                );
                setCopied(true);
              } catch {
                /* clipboard blocked */
              }
            }}
          >
            {copied ? "Copied" : "Copy result"}
          </button>
        )}
      </div>
    </section>
  );
}
