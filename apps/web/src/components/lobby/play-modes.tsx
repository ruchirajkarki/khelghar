"use client";

import { MODE_LABELS, PLAY_MODES, type PlayMode, QUICK_PLAY_WAIT_MS } from "@khelghar/lobby";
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
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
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

  const cols = modes.length;

  return (
    <div className="mx-auto max-w-5xl">
      {needsName && (
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
          <label className="shrink-0 font-heading text-lg" htmlFor="lobby-name">
            Your name
          </label>
          <input
            id="lobby-name"
            className={`${ui.input} max-w-sm text-lg`}
            placeholder="What should others call you?"
            maxLength={NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="nickname"
          />
        </div>
      )}

      {/* Three ways in, side by side, divided by rules rather than boxed in cards. */}
      <div
        className={`grid border-y border-line ${
          cols === 3 ? "md:grid-cols-3" : cols === 2 ? "sm:grid-cols-2" : ""
        } divide-y divide-line md:divide-y-0 ${cols > 1 ? "md:divide-x" : ""}`}
      >
        {has("solo") && (
          <section
            className="flex flex-col gap-4 py-5 md:px-5 md:first:pl-0"
            aria-labelledby="mode-solo"
          >
            <ModeHeading id="mode-solo" mode="solo" text={soloText} />
            {soloOptions}
            <button
              className={`${ui.button} mt-auto self-start`}
              disabled={busy}
              onClick={() => go({ mode: "solo" })}
            >
              Play solo
            </button>
          </section>
        )}

        {has("private") && (
          <section
            className="flex flex-col gap-4 py-5 md:px-5 md:first:pl-0"
            aria-labelledby="mode-private"
          >
            <ModeHeading id="mode-private" mode="private" />
            {friendsOptions}
            <button
              className={`${has("solo") ? ui.secondaryButton : ui.button} self-start`}
              disabled={busy}
              onClick={() => go({ mode: "private" })}
            >
              Make a room
            </button>
            <form className="mt-auto space-y-2 pt-2" onSubmit={join}>
              <label className={ui.label} htmlFor="lobby-code">
                Got a code from a friend?
              </label>
              <div className="flex max-w-xs gap-2">
                <input
                  id="lobby-code"
                  className={`${ui.input} text-center font-mono text-xl tracking-[0.4em] uppercase`}
                  placeholder="ABCD"
                  value={code}
                  onChange={(e) => setCode(cleanCode(e.target.value))}
                  autoCapitalize="characters"
                  autoComplete="off"
                />
                <button className={ui.quietButton} disabled={busy || code.length !== CODE_LENGTH}>
                  Join
                </button>
              </div>
            </form>
          </section>
        )}

        {has("quick") && (
          <section
            className="flex flex-col gap-4 py-5 md:px-5 md:first:pl-0"
            aria-labelledby="mode-quick"
          >
            <ModeHeading
              id="mode-quick"
              mode="quick"
              text={
                quickText ??
                `Play with whoever is online. If nobody joins within ${Math.round(
                  QUICK_PLAY_WAIT_MS / 1000,
                )} seconds, bots fill the empty seats.`
              }
            />
            <button
              className={`${has("solo") || has("private") ? ui.secondaryButton : ui.button} mt-auto self-start`}
              disabled={busy}
              onClick={() => go({ mode: "quick" })}
            >
              Find a game
            </button>
          </section>
        )}
      </div>

      {busy && <p className="mt-4 text-sm text-muted">Connecting…</p>}
      {error && <p className={`${ui.error} mt-4`}>{error}</p>}
    </div>
  );
}

function ModeHeading({ id, mode, text }: { id: string; mode: PlayMode; text?: string }) {
  return (
    <div>
      <h2 id={id} className="text-xl">
        {MODE_LABELS[mode].title}
      </h2>
      <p className="mt-1 text-sm text-muted">{text ?? MODE_LABELS[mode].blurb}</p>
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
      <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label={label}>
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
