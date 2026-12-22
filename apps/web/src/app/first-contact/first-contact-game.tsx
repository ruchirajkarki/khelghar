"use client";

import {
  COLOURS,
  type Command,
  dailyNumber,
  dailySeed,
  evidenceBefore,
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
  NOUNS,
  nepalDateKey,
  newGame,
  play,
  type Signal,
  START_TRUST,
  type Statement,
  type Step,
  stepDone,
  VERBS,
} from "@khelghar/first-contact";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { StageSplit } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { GlyphMark } from "./glyph";
import { lastSeed, loadGame, saveGame } from "./progress";
import { type Mood, Scene } from "./scene";
import { type Cue, hush, perform, type Speaking } from "./sounds";
import { goalText, logLine, MEANING_LABEL, phrase, visitorDoes, youDo } from "./words";

const EXCHANGES = ["Listen", "It asks", "A new word", "Read", "Answer"];

/** The visitor's sentences on this step. */
const spoken = (step: Step): Glyph[][] =>
  step.kind === "speak" ? [] : step.kind === "read" ? step.glyphs : [step.glyphs];

/** What the scene shows for this moment. */
function sceneFor(step: Step, state: GameState) {
  const { reply, status } = state;
  if (status === "left") return { event: null, arm: null, mood: "gone" as Mood };
  if (step.kind === "show") return { event: step.said, arm: null, mood: "calm" as Mood };
  if (step.kind === "judge" && !reply) return { event: null, arm: step.arm, mood: "calm" as Mood };
  if (step.kind === "judge")
    return {
      event: { ...step.arm, not: step.stop },
      arm: null,
      mood: (reply?.kind === "right" ? "pleased" : "recoil") as Mood,
    };
  const mood: Mood =
    reply?.kind === "right"
      ? "pleased"
      : reply?.kind === "wrong"
        ? "recoil"
        : reply
          ? "puzzled"
          : "calm";
  const event = reply && "event" in reply ? reply.event : null;
  return { event, arm: null, mood };
}

const ARM: Record<Command["verb"], string> = {
  give: "hand over",
  open: "open",
  light: "light up",
};

/** The line under the scene: what's happening, or what came of your last move. */
function caption(step: Step, state: GameState): string {
  const { reply } = state;
  if (step.kind === "show") return visitorDoes(step.said);
  if (step.kind === "ask") {
    if (reply?.kind === "right") return `${youDo(step.said)} The visitor hums.`;
    if (reply) return "It recoils. That isn't what it asked for.";
    return "It wants something from you. What is it asking you to do?";
  }
  if (step.kind === "judge") {
    const t = `the ${step.arm.colour} ${step.arm.noun}`;
    const truth = step.stop
      ? `It was asking you not to ${phrase(step.arm)}.`
      : `It had no objection to the arm going near ${t}.`;
    if (reply?.kind === "right")
      return step.stop ? `You stop the arm in time. ${truth}` : `The arm carries on. ${truth}`;
    if (reply) return `That upset it. ${truth}`;
    return `The station arm is about to ${ARM[step.arm.verb]} ${t}. The visitor speaks up. Does it want the arm to stop?`;
  }
  if (step.kind === "read") {
    if (reply?.kind === "right") return "It nods along as you repeat it back. That's what it said.";
    if (reply) return "It shakes its head. At least one part is wrong.";
    return "Two sentences this time. Say both back in English.";
  }
  if (!reply) return goalText(step.goal);
  if (reply.kind === "gibberish")
    return `It tilts its head. That wasn't a sentence. ${goalText(step.goal)}`;
  if (reply.kind === "misunderstood") {
    const did = reply.event.not
      ? `It agrees not to ${phrase(reply.event)}.`
      : visitorDoes(reply.event);
    return `${did} That's what you said, but not what you meant. ${goalText(step.goal)}`;
  }
  return step.goal.not
    ? `It covers the ${step.goal.colour} ${step.goal.noun} and leaves it alone. It understood you.`
    : `${visitorDoes(step.goal)} It understood you.`;
}

export function FirstContactGame() {
  const { soundOn } = useTheme();
  const [today] = useState(() => nepalDateKey());
  const [state, setState] = useState<GameState>(() => loadGame(lastSeed(today)));
  const signal = useMemo(() => makeSignal(state.seed), [state.seed]);
  const shapes = useMemo(() => makeGlyphs(state.seed), [state.seed]);
  /** The word being said out loud. */
  const [speaking, setSpeaking] = useState<Speaking>(null);
  /** The word being written about, and where its picker opens. */
  const [picking, setPicking] = useState<{ glyph: Glyph; at: "message" | "notebook" } | null>(null);

  // Leaving the page, or turning sound off, stops the visitor mid-word.
  useEffect(() => {
    if (!soundOn) hush();
    return hush;
  }, [soundOn]);

  const step = signal.steps[state.step];
  const isDaily = state.seed === dailySeed(today);
  const scene = sceneFor(step, state);
  const text =
    state.status === "left" ? "The visitor has had enough. It goes." : caption(step, state);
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
    // A visit counts once, when the player first moves on. Coming back to it doesn't.
    if (state.step === 0 && next.step > 0) countPlay("first-contact");
    if (next.step !== state.step) {
      setPicking(null);
      hear(spoken(signal.steps[next.step]));
    } else if (next.status === "done" && state.status !== "done") hear([], "goodbye");
    else if (next.reply && next.reply !== state.reply)
      hear(
        move.kind === "speak" ? [move.glyphs] : [],
        next.reply.kind === "right" ? "right" : "wrong",
      );
    update(next);
  };
  const start = (seed: string, fresh = false) => {
    setPicking(null);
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

  const lines = spoken(step);
  const words = heard(signal, state.step);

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
          <Trust left={state.trust} />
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
          <Log signal={signal} step={state.step} shapes={shapes} />
        </>
      }
    >
      <div className="overflow-hidden rounded-md bg-[#15120f] text-[#e9b85c]">
        <Scene {...scene} speaking={speaking !== null} label={text} />
        {lines.length > 0 && (
          <div className="space-y-3 border-t border-[#3b332a] px-4 py-4">
            {lines.map((line, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the sentences of a step never move
              <div key={i} className="flex flex-wrap gap-2">
                {line.map((g, j) => (
                  <WordButton
                    key={g}
                    large
                    spoken={speaking?.line === i && speaking.word === j}
                    shape={shapes[g]}
                    guess={state.notes[g]}
                    active={picking?.glyph === g && picking.at === "message"}
                    onClick={() => pick(g, "message")}
                  />
                ))}
              </div>
            ))}
            {soundOn && (
              <button
                type="button"
                className="rounded-[5px] py-2 text-sm font-semibold text-[#cfc3ad] underline underline-offset-4 hover:text-[#e9b85c]"
                onClick={() => hear(spoken(step))}
              >
                Hear it again
              </button>
            )}
          </div>
        )}
      </div>
      {picker("message")}

      <p aria-live="polite" className="max-w-[60ch] text-lg">
        {text}
      </p>

      {state.status === "playing" ? (
        <div className="flex flex-wrap items-end gap-3">
          {stepDone(signal, state) ? (
            <button type="button" className={lobbyUi.button} onClick={() => send({ kind: "next" })}>
              {state.step === signal.steps.length - 1 ? "Say goodbye" : "Go on"}
            </button>
          ) : (
            <Task
              key={state.step}
              step={step}
              words={words}
              shapes={shapes}
              notes={state.notes}
              send={send}
            />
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
      {state.status === "playing" && !isDaily && (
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

function Trust({ left }: { left: number }) {
  return (
    <p className="flex items-center gap-2 text-sm text-muted">
      Trust {left} of {START_TRUST}
      <span aria-hidden className="flex gap-1">
        {Array.from({ length: START_TRUST }, (_, i) => (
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
  spoken = false,
  onClick,
}: {
  shape: GlyphShape;
  guess: Meaning | undefined;
  active: boolean;
  large?: boolean;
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
      className={`flex flex-col items-center gap-1 rounded-[5px] px-2 py-2 ring-1 ring-inset ${
        spoken ? "bg-[#3b2f1c] text-[#ffe0a0]" : ""
      } ${
        large ? "min-w-[4.25rem]" : "w-full"
      } ${active ? "ring-current" : large ? "ring-[#3b332a]" : "ring-line hover:bg-surface-2"}`}
    >
      <GlyphMark shape={shape} className={large ? "h-14" : "h-10"} />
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

/** Everything the visitor has shown you, to compare sentences. */
function Log({ signal, step, shapes }: { signal: Signal; step: number; shapes: GlyphShape[] }) {
  return (
    <section>
      <h2 className="text-xl">What you've seen</h2>
      <ol className="mt-2 divide-y divide-line border-y border-line">
        {evidenceBefore(signal.steps, step + 1).map((e) => (
          <li key={e.glyphs.join()} className="flex items-center gap-3 py-2">
            <span className="flex shrink-0 gap-1.5">
              {e.glyphs.map((g) => (
                <GlyphMark key={g} shape={shapes[g]} className="h-8" />
              ))}
            </span>
            <span className="text-sm text-muted">{logLine(e.meant)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

type Draft = Partial<Command> & { not?: boolean };
const complete = (d: Draft): d is Draft & Command => Boolean(d.verb && d.colour && d.noun);

function Choices<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T | undefined;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="flex gap-1.5">
      <legend className="sr-only">{label}</legend>
      {options.map(([id, name]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          className={lobbyUi.chip(value === id)}
          onClick={() => onChange(id)}
        >
          {name}
        </button>
      ))}
    </fieldset>
  );
}

const named = <T extends Meaning>(items: readonly T[]) =>
  items.map((m) => [m, MEANING_LABEL[m]] as const);

/** Build an English sentence from chips. */
function SentencePicker({
  draft,
  onChange,
  polarity = false,
}: {
  draft: Draft;
  onChange: (draft: Draft) => void;
  polarity?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {polarity && (
        <Choices
          label="Do or do not"
          options={[
            ["do", "do"],
            ["not", "do not"],
          ]}
          value={draft.not === undefined ? undefined : draft.not ? "not" : "do"}
          onChange={(v) => onChange({ ...draft, not: v === "not" })}
        />
      )}
      <Choices
        label="Action"
        options={named(VERBS)}
        value={draft.verb}
        onChange={(verb) => onChange({ ...draft, verb })}
      />
      <Choices
        label="Colour"
        options={named(COLOURS)}
        value={draft.colour}
        onChange={(colour) => onChange({ ...draft, colour })}
      />
      <Choices
        label="Thing"
        options={named(NOUNS)}
        value={draft.noun}
        onChange={(noun) => onChange({ ...draft, noun })}
      />
    </div>
  );
}

function Task({
  step,
  words,
  shapes,
  notes,
  send,
}: {
  step: Step;
  words: Glyph[];
  shapes: GlyphShape[];
  notes: GameState["notes"];
  send: (move: Move) => void;
}) {
  if (step.kind === "ask") return <AskTask send={send} />;
  if (step.kind === "read") return <ReadTask send={send} />;
  if (step.kind === "speak")
    return <SpeakTask words={words} shapes={shapes} notes={notes} send={send} />;
  return (
    <>
      <button
        type="button"
        className={lobbyUi.secondaryButton}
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
  );
}

function AskTask({ send }: { send: (move: Move) => void }) {
  const [draft, setDraft] = useState<Draft>({});
  return (
    <div className="space-y-4">
      <SentencePicker draft={draft} onChange={setDraft} />
      <button
        type="button"
        className={lobbyUi.button}
        disabled={!complete(draft)}
        onClick={() => complete(draft) && send({ kind: "do", command: draft })}
      >
        Do it
      </button>
    </div>
  );
}

function ReadTask({ send }: { send: (move: Move) => void }) {
  const [drafts, setDrafts] = useState<[Draft, Draft]>([{}, {}]);
  const [a, b] = drafts;
  const ready = [a, b].every((d) => complete(d) && d.not !== undefined);
  return (
    <div className="space-y-4">
      <Numbered n={1}>
        <SentencePicker polarity draft={a} onChange={(d) => setDrafts([d, b])} />
      </Numbered>
      <Numbered n={2}>
        <SentencePicker polarity draft={b} onChange={(d) => setDrafts([a, d])} />
      </Numbered>
      <button
        type="button"
        className={lobbyUi.button}
        disabled={!ready}
        onClick={() => send({ kind: "read", meant: [a as Statement, b as Statement] })}
      >
        Say it back
      </button>
    </div>
  );
}

function Numbered({ n, children }: { n: number; children: ReactNode }) {
  return (
    <div>
      <p className={`${lobbyUi.label} mb-1.5`}>{n === 1 ? "First sentence" : "Second sentence"}</p>
      {children}
    </div>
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
          <p className="text-muted">You got through all five exchanges {score}. Its eight words:</p>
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
          Compare the sentences in What you've seen: a word that turns up only with jars means jar.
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
                  `${title}: learned the language ${score}.\n${location.href}`,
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
