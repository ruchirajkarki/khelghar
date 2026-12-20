"use client";

/**
 * Pick the house rules for a Ludo table: a preset, then any rule by hand.
 * Used before a solo game, when making a private room, and by the host in
 * the lobby. Everyone else sees the rules as a plain list.
 */
import {
  BOT_LEVELS,
  type BotLevel,
  describeRules,
  type LudoRules,
  PRESETS,
  presetOf,
  sanitizeRules,
  TURN_SECONDS_CHOICES,
} from "@khelghar/ludo";
import type { ReactNode } from "react";
import { lobbyUi } from "@/components/lobby/ui";

const chip = (on: boolean) => `${lobbyUi.chip(on)} disabled:cursor-not-allowed disabled:opacity-50`;

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-line py-3 first:border-t-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        {hint && <p className="text-sm text-muted">{hint}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function Choice<T extends string | number | boolean>({
  value,
  options,
  onPick,
  disabled,
}: {
  value: T;
  options: readonly { v: T; label: string }[];
  onPick: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <>
      {options.map((o) => (
        <button
          key={String(o.v)}
          type="button"
          className={chip(o.v === value)}
          aria-pressed={o.v === value}
          disabled={disabled}
          onClick={() => onPick(o.v)}
        >
          {o.label}
        </button>
      ))}
    </>
  );
}

const onOff = [
  { v: true, label: "On" },
  { v: false, label: "Off" },
] as const;

export const BOT_LABEL: Record<BotLevel, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };

export function RulesEditor({
  rules,
  onChange,
  disabled,
  showBots = true,
  showClock = true,
}: {
  rules: LudoRules;
  onChange: (r: LudoRules) => void;
  disabled?: boolean;
  showBots?: boolean;
  showClock?: boolean;
}) {
  const set = <K extends keyof LudoRules>(k: K, v: LudoRules[K]) =>
    onChange(sanitizeRules({ ...rules, [k]: v }));
  const preset = presetOf(rules);

  return (
    <div className="space-y-3">
      <div>
        <p className={lobbyUi.label}>House rules</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              title={p.blurb}
              className={chip(preset === p.id)}
              aria-pressed={preset === p.id}
              disabled={disabled}
              onClick={() =>
                onChange(
                  sanitizeRules({
                    ...p.rules,
                    players: p.rules.teams ? 4 : rules.players,
                    botLevel: rules.botLevel,
                    turnSeconds: rules.turnSeconds,
                  }),
                )
              }
            >
              {p.name}
            </button>
          ))}
          {!preset && <span className={`${chip(true)} cursor-default`}>Your own</span>}
        </div>
        <p className="mt-1.5 text-sm text-muted">
          {preset
            ? PRESETS.find((p) => p.id === preset)!.blurb
            : "Your own mix. Change anything below."}
        </p>
      </div>

      <details className="rounded-[5px] px-3 ring-1 ring-line" open={!preset}>
        <summary className="cursor-pointer py-2.5 text-sm font-semibold">Change the rules</summary>
        <div className="pb-2">
          <Row
            title="Players"
            hint={rules.teams ? "Partners sit opposite." : "Bots take the seats people don't."}
          >
            <Choice
              value={rules.players}
              options={[
                { v: 2, label: "2" },
                { v: 3, label: "3" },
                { v: 4, label: "4" },
              ]}
              onPick={(v) => set("players", v)}
              disabled={disabled}
            />
          </Row>
          {rules.players === 4 && (
            <Row title="Partners" hint="Opposite sides play as a team and win together.">
              <Choice
                value={rules.teams}
                options={onOff}
                onPick={(v) => set("teams", v)}
                disabled={disabled}
              />
            </Row>
          )}
          <Row title="Tokens each" hint="Two is a game of about ten minutes.">
            <Choice
              value={rules.tokens}
              options={[
                { v: 2, label: "2" },
                { v: 3, label: "3" },
                { v: 4, label: "4" },
              ]}
              onPick={(v) => set("tokens", v)}
              disabled={disabled}
            />
          </Row>
          <Row title="Coming out" hint="The roll that brings a token out of the yard.">
            <Choice
              value={rules.enterOn}
              options={[
                { v: "six", label: "6 only" },
                { v: "oneOrSix", label: "1 or 6" },
              ]}
              onPick={(v) => set("enterOn", v)}
              disabled={disabled}
            />
          </Row>
          <Row title="Roll again on a 6">
            <Choice
              value={rules.sixAgain}
              options={onOff}
              onPick={(v) => set("sixAgain", v)}
              disabled={disabled}
            />
          </Row>
          {rules.sixAgain && (
            <Row title="Three 6s in a row" hint="The third 6 is not played and the turn passes.">
              <Choice
                value={rules.threeSixes}
                options={[
                  { v: true, label: "End the turn" },
                  { v: false, label: "Keep rolling" },
                ]}
                onPick={(v) => set("threeSixes", v)}
                disabled={disabled}
              />
            </Row>
          )}
          <Row title="Roll again after a capture">
            <Choice
              value={rules.captureBonus}
              options={onOff}
              onPick={(v) => set("captureBonus", v)}
              disabled={disabled}
            />
          </Row>
          <Row title="Roll again after reaching home">
            <Choice
              value={rules.homeBonus}
              options={onOff}
              onPick={(v) => set("homeBonus", v)}
              disabled={disabled}
            />
          </Row>
          <Row title="Safe squares" hint="Nobody is captured on a start square or a star.">
            <Choice
              value={rules.safeSquares}
              options={onOff}
              onPick={(v) => set("safeSquares", v)}
              disabled={disabled}
            />
          </Row>
          <Row title="Blocks" hint="Two tokens of one colour on a square: nobody else gets past.">
            <Choice
              value={rules.blocks}
              options={onOff}
              onPick={(v) => set("blocks", v)}
              disabled={disabled}
            />
          </Row>
          <Row title="Reaching home">
            <Choice
              value={rules.exactFinish}
              options={[
                { v: true, label: "Exact roll" },
                { v: false, label: "Any roll" },
              ]}
              onPick={(v) => set("exactFinish", v)}
              disabled={disabled}
            />
          </Row>
          <Row
            title="Capture before going home"
            hint="Until your side captures someone, your tokens go round again."
          >
            <Choice
              value={rules.captureToEnter}
              options={onOff}
              onPick={(v) => set("captureToEnter", v)}
              disabled={disabled}
            />
          </Row>
          {!rules.teams && (
            <Row title="When someone is home">
              <Choice
                value={rules.playForPlaces}
                options={[
                  { v: false, label: "Game over" },
                  { v: true, label: "Play for places" },
                ]}
                onPick={(v) => set("playForPlaces", v)}
                disabled={disabled}
              />
            </Row>
          )}
          {showClock && (
            <Row title="Turn clock" hint="When it runs out, a sensible move is made for you.">
              <Choice
                value={rules.turnSeconds}
                options={TURN_SECONDS_CHOICES.map((v) => ({
                  v,
                  label: v === 0 ? "Off" : `${v} s`,
                }))}
                onPick={(v) => set("turnSeconds", v)}
                disabled={disabled}
              />
            </Row>
          )}
          {showBots && (
            <Row title="Bots" hint="How well bots in empty seats play.">
              <Choice
                value={rules.botLevel}
                options={BOT_LEVELS.map((v) => ({ v, label: BOT_LABEL[v] }))}
                onPick={(v) => set("botLevel", v)}
                disabled={disabled}
              />
            </Row>
          )}
        </div>
      </details>
    </div>
  );
}

/** The rules as plain lines, for players who can't change them. */
export function RulesList({ rules }: { rules: LudoRules }) {
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
      {describeRules(rules).map((l) => (
        <li key={l}>{l}</li>
      ))}
      <li>Bots play {BOT_LABEL[rules.botLevel].toLowerCase()}.</li>
    </ul>
  );
}
