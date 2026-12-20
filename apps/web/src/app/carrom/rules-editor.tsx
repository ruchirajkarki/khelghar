"use client";

/**
 * Pick the rules for a carrom table: a preset, then any option by hand.
 * Used before a solo game, when making a private table, and by the host in
 * the lobby. Everyone else sees the same rules as a read-only list.
 */
import {
  BOT_LEVELS,
  type BotLevel,
  type CarromRules,
  COIN_VALUE_MAX,
  describeRules,
  FOUL_PENALTY_CHOICES,
  POINTS_TO_WIN_CHOICES,
  PRESETS,
  presetOf,
  QUEEN_BONUS_CHOICES,
  TURN_SECONDS_CHOICES,
} from "@khelghar/carrom";
import type { ReactNode } from "react";

const chip = (on: boolean) =>
  `rounded-[4px] px-3 py-1.5 text-sm font-semibold ring-1 transition disabled:cursor-not-allowed disabled:opacity-40 ${
    on
      ? "bg-accent text-accent-fg ring-accent"
      : "bg-surface text-fg ring-line hover:ring-accent/60"
  }`;
const label = "text-sm font-medium text-muted";

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-line/60 py-3 first:border-t-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
      <div className="flex flex-wrap gap-1.5">{children}</div>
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

const BOT_LABEL: Record<BotLevel, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };

export function RulesEditor({
  rules,
  onChange,
  disabled,
  showBots = true,
  showClock = true,
}: {
  rules: CarromRules;
  onChange: (r: CarromRules) => void;
  disabled?: boolean;
  showBots?: boolean;
  showClock?: boolean;
}) {
  const set = <K extends keyof CarromRules>(k: K, v: CarromRules[K]) =>
    onChange({ ...rules, [k]: v });
  const preset = presetOf(rules);
  const classic = rules.variant === "classic";
  const num = (k: "whitePoints" | "blackPoints" | "queenPoints", title: string) => (
    <label className="flex items-center gap-1.5 text-sm">
      {title}
      <input
        type="number"
        min={0}
        max={COIN_VALUE_MAX}
        step={5}
        disabled={disabled}
        value={rules[k]}
        onChange={(e) => {
          const n = Math.round(Number(e.target.value));
          if (Number.isFinite(n)) set(k, Math.min(COIN_VALUE_MAX, Math.max(0, n)));
        }}
        className="w-16 rounded-lg bg-bg px-2 py-1 text-fg ring-1 ring-line outline-none focus:ring-accent"
      />
    </label>
  );

  return (
    <div className="space-y-3">
      <div>
        <p className={label}>Rules</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              title={p.blurb}
              className={chip(preset === p.id)}
              disabled={disabled}
              onClick={() => onChange({ ...p.rules, seats: rules.seats, botLevel: rules.botLevel })}
            >
              {p.name}
            </button>
          ))}
          {!preset && <span className={`${chip(true)} cursor-default`}>Custom</span>}
        </div>
        <p className="mt-1.5 text-sm text-muted">
          {preset
            ? PRESETS.find((p) => p.id === preset)!.blurb
            : "Your own mix. Change anything below."}
        </p>
      </div>

      <details className="rounded-[5px] bg-bg/60 px-3 ring-1 ring-line" open={!preset}>
        <summary className="cursor-pointer py-2.5 text-sm font-semibold">Change the rules</summary>
        <div className="pb-2">
          <Row
            title="Game"
            hint={classic ? "Whites against blacks." : "Every coin you sink is yours."}
          >
            <Choice
              value={rules.variant}
              options={[
                { v: "classic", label: "Classic" },
                { v: "points", label: "Point carrom" },
              ]}
              onPick={(v) => set("variant", v)}
              disabled={disabled}
            />
          </Row>
          <Row
            title="Players"
            hint={
              classic && rules.seats === 4
                ? "Doubles: partners sit opposite."
                : "Bots fill empty seats."
            }
          >
            <Choice
              value={rules.seats}
              options={[
                { v: 2, label: "2" },
                { v: 4, label: "4" },
              ]}
              onPick={(v) => set("seats", v)}
              disabled={disabled}
            />
          </Row>
          {classic && (
            <Row title="Match length" hint="One board is about five minutes.">
              <Choice
                value={rules.pointsToWin}
                options={POINTS_TO_WIN_CHOICES.map((v) => ({
                  v,
                  label: v === 0 ? "One board" : `First to ${v}`,
                }))}
                onPick={(v) => set("pointsToWin", v)}
                disabled={disabled}
              />
            </Row>
          )}
          {!classic && (
            <Row title="Coin points" hint="What each coin is worth.">
              {num("whitePoints", "White")}
              {num("blackPoints", "Black")}
              {num("queenPoints", "Queen")}
            </Row>
          )}
          <Row
            title="Cover the queen"
            hint="Sink another coin on your next shot, or the queen goes back."
          >
            <Choice
              value={rules.queenCover}
              options={onOff}
              onPick={(v) => set("queenCover", v)}
              disabled={disabled}
            />
          </Row>
          {classic && (
            <Row
              title="Own coin before the queen"
              hint="You can only take the queen after one of your coins."
            >
              <Choice
                value={rules.queenAfterOwnCoin}
                options={onOff}
                onPick={(v) => set("queenAfterOwnCoin", v)}
                disabled={disabled}
              />
            </Row>
          )}
          {classic && (
            <Row
              title="Queen bonus"
              hint="Extra points for the board winner if their side covered the queen."
            >
              <Choice
                value={rules.queenBonus}
                options={QUEEN_BONUS_CHOICES.map((v) => ({ v, label: String(v) }))}
                onPick={(v) => set("queenBonus", v)}
                disabled={disabled}
              />
            </Row>
          )}
          <Row title="Striker foul" hint="Coins you give back when the striker goes in a pocket.">
            <Choice
              value={rules.foulPenalty}
              options={FOUL_PENALTY_CHOICES.map((v) => ({
                v,
                label: v === 0 ? "None" : `${v} coin${v > 1 ? "s" : ""}`,
              }))}
              onPick={(v) => set("foulPenalty", v)}
              disabled={disabled}
            />
          </Row>
          <Row title="Shot direction">
            <Choice
              value={rules.forwardOnly}
              options={[
                { v: true, label: "Forward only" },
                { v: false, label: "Any way" },
              ]}
              onPick={(v) => set("forwardOnly", v)}
              disabled={disabled}
            />
          </Row>
          {showClock && (
            <Row title="Shot clock">
              <Choice
                value={rules.turnSeconds}
                options={TURN_SECONDS_CHOICES.map((v) => ({ v, label: v === 0 ? "Off" : `${v}s` }))}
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
export function RulesList({ rules }: { rules: CarromRules }) {
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
      {describeRules(rules).map((l) => (
        <li key={l}>{l}</li>
      ))}
      <li>Bots play {BOT_LABEL[rules.botLevel].toLowerCase()}.</li>
    </ul>
  );
}
