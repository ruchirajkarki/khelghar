"use client";

import {
  type Battle,
  type Best,
  CAMPAIGN,
  type Daily,
  type FriendKind,
  marks,
  owned,
  PLACES,
  reached,
  score,
  type Voyage,
} from "@khelghar/tub-war";
import type { ReactNode } from "react";
import { lobbyUi } from "@/components/lobby/ui";
import { LEVELS } from "./quality";
import type { Settings } from "./settings";
import { clock, PLACE_ORDER, TOYS, TRICKS } from "./words";

/** A sheet over the water: low on a phone, to one side on a wide screen. */
export function Sheet({
  children,
  label,
  tall,
}: {
  children: ReactNode;
  label: string;
  tall?: boolean;
}) {
  return (
    <div className="absolute inset-0 flex items-end justify-center bg-black/25 sm:items-center">
      <section
        aria-label={label}
        className={`max-h-full w-full overflow-y-auto rounded-t-md bg-surface p-4 text-fg shadow-xl ring-1 ring-line sm:max-w-md sm:rounded-md sm:p-6 ${
          tall ? "h-[88%] sm:h-auto sm:max-h-[90%]" : ""
        }`}
      >
        {children}
      </section>
    </div>
  );
}

/** Three marks for a battle, told apart by letter as well as fill. */
export function Marks({ best, trick }: { best: Best | undefined; trick?: string }) {
  const list: [string, string, boolean][] = [
    ["A", "All afloat", !!best?.afloat],
    ["Q", "Quick", !!best?.quick],
    ["T", trick ?? "Trick", !!best?.trick],
  ];
  return (
    <span className="inline-flex gap-1">
      {list.map(([letter, name, got]) => (
        <span
          key={letter}
          title={`${name}: ${got ? "done" : "not yet"}`}
          className={`inline-flex h-6 w-6 items-center justify-center rounded-[4px] text-xs font-semibold ring-1 ring-inset ${
            got ? "bg-accent text-accent-fg ring-accent" : "text-muted ring-line"
          }`}
        >
          <span aria-hidden>{letter}</span>
          <span className="sr-only">{`${name}: ${got ? "done" : "not yet"}`}</span>
        </span>
      ))}
    </span>
  );
}

export function Portrait({ kind, className = "" }: { kind: FriendKind; className?: string }) {
  return (
    // biome-ignore lint/performance/noImgElement: a small local picture, shown at its own size
    <img
      src={`/art/tub-war/${kind}.webp`}
      alt=""
      width={160}
      height={120}
      className={className}
      loading="lazy"
    />
  );
}

export function Harbour({
  voyage,
  index,
  fleet,
  choices,
  onPick,
  onGo,
  onBack,
}: {
  voyage: Voyage;
  index: number;
  fleet: FriendKind[];
  choices: FriendKind[];
  onPick: (k: FriendKind) => void;
  onGo: () => void;
  onBack: () => void;
}) {
  const { def, slots } = CAMPAIGN[index];
  const need = Math.min(slots, choices.length);
  return (
    <Sheet label={def.name}>
      <p className="text-sm text-muted">{PLACES[def.place].name}</p>
      <h2 className="mt-0.5 font-heading text-2xl">{def.name}</h2>
      <p className="mt-1">{def.brief}</p>
      {choices.length > slots ? (
        <>
          <p className="mt-4 text-sm font-medium text-muted">
            {`Take ${need === 1 ? "one" : need === 2 ? "two" : "three"} to sea`}
          </p>
          <ul className="mt-1 divide-y divide-line border-y border-line">
            {choices.map((k) => {
              const on = fleet.includes(k);
              return (
                <li key={k}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => onPick(k)}
                    className="flex w-full items-center gap-3 py-1.5 text-left"
                  >
                    <Portrait
                      kind={k}
                      className={`h-14 w-[74px] shrink-0 object-contain ${on ? "" : "opacity-45"}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{TOYS[k].name}</span>
                      <span className="block text-sm leading-snug text-muted">{TOYS[k].what}</span>
                    </span>
                    <span
                      className={`w-14 shrink-0 text-right text-sm font-medium ${on ? "text-fg" : "text-muted"}`}
                    >
                      {on ? "Going" : "Ashore"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <ul className="mt-3 flex gap-2">
          {[
            ...(def.lent ?? [])
              .filter((s) => s.kind !== "duckling")
              .map((s) => s.kind as FriendKind),
            ...fleet,
          ].map((k) => (
            <li key={k} className="text-center text-sm text-muted">
              <Portrait kind={k} className="h-16 w-[86px] object-contain" />
              {TOYS[k].name}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          className={`${lobbyUi.button} flex-1`}
          onClick={onGo}
          disabled={fleet.length < need}
        >
          Set sail
        </button>
        <button type="button" className={lobbyUi.secondaryButton} onClick={onBack}>
          Back
        </button>
      </div>
      <p className="sr-only">{`${owned(voyage).length} toys won`}</p>
    </Sheet>
  );
}

export function Result({
  battle,
  index,
  daily,
  wins,
  onNext,
  onAgain,
  onBack,
  copied,
  onCopy,
}: {
  battle: Battle;
  index: number | null;
  daily: Daily | null;
  /** A toy just won. */
  wins: FriendKind | null;
  onNext: () => void;
  onAgain: () => void;
  onBack: () => void;
  copied: boolean;
  onCopy: () => void;
}) {
  const won = battle.state === "won";
  const { def } = battle;
  const chapter = index === null ? null : CAMPAIGN[index];
  const ships = battle.ships.filter((s) => s.side === "tin" && s.kind !== "duckling").length;
  const wet =
    battle.ships
      .filter((s) => s.side === "tin" && s.kind !== "duckling" && !s.body.sunk)
      .reduce((n, s) => n + s.body.flood, 0) / Math.max(1, ships - battle.lost);
  const row = (name: string, got: boolean, detail: string) => (
    <li className="flex items-baseline gap-3 py-2">
      <span className={`w-14 shrink-0 text-sm font-semibold ${got ? "text-fg" : "text-muted"}`}>
        {got ? "Done" : "Not yet"}
      </span>
      <span className="flex-1">{name}</span>
      <span className="text-sm tabular-nums text-muted">{detail}</span>
    </li>
  );
  return (
    <Sheet label={won ? "Won" : "Lost"}>
      <h2 className="font-heading text-2xl">{won ? `${def.name}: won` : battle.why || "Sunk"}</h2>
      {won ? (
        <>
          {chapter?.after && <p className="mt-1 text-muted">{chapter.after}</p>}
          {wins && (
            <div className="mt-3 flex items-center gap-3 rounded-md bg-surface-2 p-2">
              <Portrait kind={wins} className="h-20 w-[107px] object-contain" />
              <p>
                <span className="block font-semibold">{TOYS[wins].name}</span>
                <span className="block text-sm text-muted">{TOYS[wins].what}</span>
              </p>
            </div>
          )}
          {daily && (
            <p className="mt-2 text-3xl tabular-nums">
              {score({
                won,
                time: battle.time,
                ships,
                lost: battle.lost,
                wet,
                trick: battle.trick,
              })}
              <span className="ml-2 text-base text-muted">points</span>
            </p>
          )}
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {row("Every ship afloat", battle.lost === 0, battle.lost ? `${battle.lost} lost` : "")}
            {row(`Inside ${clock(def.par)}`, battle.time <= def.par, clock(battle.time))}
            {row(TRICKS[def.trick], battle.trick, "")}
          </ul>
        </>
      ) : (
        <p className="mt-1 text-muted">
          {def.goal.type === "whale"
            ? "Wash the bombs into its mouth, and keep your ships back from it."
            : def.brief}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {won && !daily ? (
          <>
            <button type="button" className={`${lobbyUi.button} flex-1`} onClick={onNext} autoFocus>
              {index === CAMPAIGN.length - 1 ? "Go home" : "Next battle"}
            </button>
            <button type="button" className={lobbyUi.secondaryButton} onClick={onAgain}>
              Again
            </button>
          </>
        ) : (
          <button type="button" className={`${lobbyUi.button} flex-1`} onClick={onAgain} autoFocus>
            {won ? "Beat it" : "Try again"}
          </button>
        )}
        {won && daily && (
          <button type="button" className={lobbyUi.secondaryButton} onClick={onCopy}>
            {copied ? "Copied" : "Copy result"}
          </button>
        )}
        <button type="button" className={lobbyUi.secondaryButton} onClick={onBack}>
          Harbour
        </button>
      </div>
    </Sheet>
  );
}

export function Chart({
  voyage,
  onPick,
  onBack,
}: {
  voyage: Voyage;
  onPick: (i: number) => void;
  onBack: () => void;
}) {
  const open = reached(voyage);
  const total = Object.values(voyage.best).reduce((n, b) => n + marks(b), 0);
  return (
    <Sheet label="All battles" tall>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-heading text-2xl">All battles</h2>
        <span className="text-sm tabular-nums text-muted">{`${total} of ${CAMPAIGN.length * 3} marks`}</span>
      </div>
      <p className="mt-1 text-sm text-muted">
        A: every ship afloat. Q: quick. T: the battle's trick.
      </p>
      {PLACE_ORDER.map((p) => (
        <div key={p} className="mt-4">
          <h3 className="text-sm font-medium text-muted">{PLACES[p].name}</h3>
          <ul className="mt-1 divide-y divide-line border-y border-line">
            {CAMPAIGN.map((c, i) =>
              c.def.place !== p ? null : (
                <li key={c.def.id}>
                  <button
                    type="button"
                    disabled={i > open}
                    onClick={() => onPick(i)}
                    className="flex min-h-11 w-full items-center gap-3 py-1.5 text-left disabled:opacity-45"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{c.def.name}</span>
                      {i <= open && (
                        <span className="block text-sm text-muted">{TRICKS[c.def.trick]}</span>
                      )}
                    </span>
                    {i > open ? (
                      <span className="text-sm text-muted">Locked</span>
                    ) : (
                      <Marks best={voyage.best[c.def.id]} trick={TRICKS[c.def.trick]} />
                    )}
                  </button>
                </li>
              ),
            )}
          </ul>
        </div>
      ))}
      <button type="button" className={`${lobbyUi.secondaryButton} mt-4 w-full`} onClick={onBack}>
        Back
      </button>
    </Sheet>
  );
}

export function SettingsPanel({
  settings,
  picture,
  onChange,
  onBack,
}: {
  settings: Settings;
  /** The level in use now. */
  picture: string;
  onChange: (s: Settings) => void;
  onBack: () => void;
}) {
  return (
    <Sheet label="Settings">
      <h2 className="font-heading text-2xl">Settings</h2>
      <p className={`mt-4 ${lobbyUi.label}`}>Picture</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {(["auto", ...LEVELS] as const).map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={settings.picture === l}
            className={lobbyUi.chip(settings.picture === l)}
            onClick={() => onChange({ ...settings, picture: l })}
          >
            {{ auto: "Automatic", low: "Light", medium: "Medium", high: "Rich" }[l]}
          </button>
        ))}
      </div>
      <p className="mt-1 text-sm text-muted">{`Now: ${{ low: "light", medium: "medium", high: "rich" }[picture] ?? picture}`}</p>
      <p className={`mt-4 ${lobbyUi.label}`}>Camera</p>
      <div className="mt-1.5 flex gap-1.5">
        {[false, true].map((c) => (
          <button
            key={String(c)}
            type="button"
            aria-pressed={settings.calm === c}
            className={lobbyUi.chip(settings.calm === c)}
            onClick={() => onChange({ ...settings, calm: c })}
          >
            {c ? "Steady" : "Shakes with big waves"}
          </button>
        ))}
      </div>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t border-line pt-3 text-sm">
        <dt className="font-medium">Push a wave</dt>
        <dd className="text-muted">Drag. Keys: hold space and steer with the arrows</dd>
        <dt className="font-medium">Raise a swell</dt>
        <dd className="text-muted">Press, hold, let go. Keys: space on its own</dd>
        <dt className="font-medium">Look round</dt>
        <dd className="text-muted">Two fingers, right button and wheel, or Q and E</dd>
      </dl>
      <button type="button" className={`${lobbyUi.button} mt-5 w-full`} onClick={onBack}>
        Done
      </button>
    </Sheet>
  );
}
