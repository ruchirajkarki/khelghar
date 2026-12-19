"use client";

/**
 * The shared lobby screen: three ways into any game.
 *
 *   Play solo          you against bots or the computer, no waiting
 *   Play with friends  make a room and share its code, or join with a code
 *   Quick play         matched with other players; bots fill in if it's quiet
 *
 * Each game passes its own extra settings (sides, difficulty, rounds) as
 * children of the card they belong to, and gets back a JoinRequest.
 */
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  MODE_LABELS,
  PLAY_MODES,
  QUICK_PLAY_WAIT_MS,
  type PlayMode,
} from "@khelghar/lobby";
import type { JoinRequest } from "@/lib/game-server";
import { lobbyUi as ui } from "./ui";

const NAME_KEY = "khelghar:name";
const NAME_MAX = 16;
const CODE_LENGTH = 4;
const CODE_LETTERS = /[^A-HJ-NP-Z]/g;

const cleanName = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
const cleanCode = (s: string) => s.toUpperCase().replace(CODE_LETTERS, "").slice(0, CODE_LENGTH);

export function PlayModes({
  modes = PLAY_MODES,
  busy,
  error,
  onEnter,
  soloOptions,
  friendsOptions,
  soloText,
  quickText,
}: {
  /** Which ways in this game offers. All three by default. */
  modes?: readonly PlayMode[];
  busy: boolean;
  error: string | null;
  /** Called with the player's name and how they want to play. */
  onEnter: (req: JoinRequest, name: string) => void;
  /** Extra settings shown on the solo card (e.g. side, difficulty). */
  soloOptions?: ReactNode;
  /** Extra settings shown on the friends card (e.g. rounds). */
  friendsOptions?: ReactNode;
  soloText?: string;
  quickText?: string;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");

  // Remembered name, and a code from a shared link (?room=ABCD).
  useEffect(() => {
    const saved = localStorage.getItem(NAME_KEY);
    const fromLink = new URLSearchParams(window.location.search).get("room");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading browser-only storage once
    if (saved) setName(saved);
    if (fromLink) setCode(cleanCode(fromLink));
  }, []);

  const clean = cleanName(name);
  const go = (req: JoinRequest) => {
    const n = clean || "Player";
    if (clean) localStorage.setItem(NAME_KEY, clean);
    onEnter(req, n);
  };
  const join = (e: FormEvent) => {
    e.preventDefault();
    if (code.length === CODE_LENGTH) go({ mode: "private", code });
  };
  const has = (m: PlayMode) => modes.includes(m);
  const needsName = has("private") || has("quick");

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      {needsName && (
        <div className={ui.panel}>
          <label className={ui.label} htmlFor="lobby-name">
            Your name
          </label>
          <input
            id="lobby-name"
            className={`${ui.input} mt-2 text-lg`}
            placeholder="What should other players call you?"
            maxLength={NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="nickname"
          />
        </div>
      )}

      <div className={`grid gap-4 ${modes.length === 3 ? "md:grid-cols-3" : "sm:grid-cols-2"}`}>
        {has("solo") && (
          <section className={`${ui.panel} flex flex-col gap-4`} aria-labelledby="mode-solo">
            <ModeHeading id="mode-solo" icon="🧘" mode="solo" text={soloText} />
            {soloOptions}
            <button
              className={`${ui.button} mt-auto`}
              disabled={busy}
              onClick={() => go({ mode: "solo" })}
            >
              Play solo
            </button>
          </section>
        )}

        {has("private") && (
          <section className={`${ui.panel} flex flex-col gap-4`} aria-labelledby="mode-private">
            <ModeHeading id="mode-private" icon="🤝" mode="private" />
            {friendsOptions}
            <button
              className={ui.button}
              disabled={busy}
              onClick={() => go({ mode: "private" })}
            >
              Make a room
            </button>
            <form className="mt-auto space-y-2 border-t border-line pt-4" onSubmit={join}>
              <p className="text-sm text-muted">Got a code from a friend?</p>
              <div className="flex gap-2">
                <input
                  aria-label="Room code"
                  className={`${ui.input} text-center font-mono text-xl tracking-[0.4em] uppercase`}
                  placeholder="ABCD"
                  value={code}
                  onChange={(e) => setCode(cleanCode(e.target.value))}
                  autoCapitalize="characters"
                  autoComplete="off"
                />
                <button
                  className={ui.quietButton}
                  disabled={busy || code.length !== CODE_LENGTH}
                >
                  Join
                </button>
              </div>
            </form>
          </section>
        )}

        {has("quick") && (
          <section className={`${ui.panel} flex flex-col gap-4`} aria-labelledby="mode-quick">
            <ModeHeading
              id="mode-quick"
              icon="⚡"
              mode="quick"
              text={
                quickText ??
                `Play with whoever is online. If nobody joins within ${Math.round(
                  QUICK_PLAY_WAIT_MS / 1000,
                )} seconds, bots fill the empty seats.`
              }
            />
            <button
              className={`${ui.button} mt-auto`}
              disabled={busy}
              onClick={() => go({ mode: "quick" })}
            >
              Find a game
            </button>
          </section>
        )}
      </div>

      {busy && <p className="text-center text-sm text-muted">Connecting…</p>}
      {error && <p className={`${ui.error} text-center`}>{error}</p>}
    </div>
  );
}

function ModeHeading({
  id,
  icon,
  mode,
  text,
}: {
  id: string;
  icon: string;
  mode: PlayMode;
  text?: string;
}) {
  return (
    <div>
      <h2 id={id} className="font-heading text-lg font-semibold">
        <span aria-hidden className="mr-2">
          {icon}
        </span>
        {MODE_LABELS[mode].title}
      </h2>
      <p className="text-sm text-muted">{text ?? MODE_LABELS[mode].blurb}</p>
    </div>
  );
}

/** A row of choice chips, for game settings inside a mode card. */
export function ChoiceRow<T extends string | number>({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: T;
  choices: readonly { id: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div>
      <p className={ui.label}>{label}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {choices.map((c) => (
          <button
            type="button"
            key={String(c.id)}
            className={ui.chip(value === c.id)}
            aria-pressed={value === c.id}
            onClick={() => onChange(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}
