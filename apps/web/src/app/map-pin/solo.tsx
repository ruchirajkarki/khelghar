"use client";

import {
  DAILY_SETTINGS,
  dailyNumber,
  dailyTargets,
  inNepal,
  type LonLat,
  MAX_POINTS,
  type PinResult,
  pickTargets,
  resultEmoji,
  type Settings,
  scorePin,
  type Target,
} from "@khelghar/map-pin";
/**
 * Solo games, played in the browser with no server: the daily (the same ten
 * places for everyone on a Nepal date) and practice (your own rules).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { StageSplit, useGameStage } from "@/components/game-stage";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { playSound } from "@/lib/sound";
import { kmText, ui } from "./look";
import { MapBoard } from "./map-board";
import { PlacePrompt, useMsLeft } from "./parts";
import { type DailyResult, dailyResult, saveDaily, shareText, streak } from "./progress";

export type SoloKind =
  { kind: "daily"; dateKey: string } | { kind: "practice"; settings: Settings };

export function SoloGame({ game, onExit }: { game: SoloKind; onExit: () => void }) {
  const { theme, soundOn } = useTheme();
  const { full } = useGameStage();
  const settings = game.kind === "daily" ? DAILY_SETTINGS : game.settings;
  const [targets] = useState<Target[]>(() =>
    game.kind === "daily"
      ? dailyTargets(game.dateKey)
      : pickTargets(`practice:${Math.random()}`, settings.count, settings.categories),
  );
  // A daily you stopped part way carries on where you left it (no second tries).
  const [saved] = useState<PinResult[]>(() => {
    if (game.kind !== "daily") return [];
    const d = dailyResult(game.dateKey);
    return d ? d.points.map((points, i) => ({ points, km: d.km[i], pin: null })) : [];
  });
  const [round, setRound] = useState(saved.length);
  const [stage, setStage] = useState<"pinning" | "reveal" | "done">("pinning");
  const [endsAt, setEndsAt] = useState(() => Date.now() + settings.seconds * 1000);
  const [pending, setPending] = useState<LonLat | null>(null);
  const [results, setResults] = useState<PinResult[]>(saved);
  const [outside, setOutside] = useState(false);
  const msLeft = useMsLeft(stage === "pinning" ? endsAt : null);
  const target = targets[round];

  const sound = useCallback(
    (s: keyof typeof theme.sounds) => soundOn && playSound(theme.sounds[s], 0.6),
    [soundOn, theme],
  );

  const lockIn = useCallback(
    (pin: LonLat | null) => {
      if (stage !== "pinning") return;
      const r = scorePin(target, pin);
      const all = [...results, r];
      setResults(all);
      if (game.kind === "daily") {
        saveDaily(game.dateKey, { points: all.map((x) => x.points), km: all.map((x) => x.km) });
      }
      setStage("reveal");
      sound(r.points >= 900 ? "win" : r.points > 0 ? "capture" : "move");
    },
    [stage, target, sound, results, game],
  );

  // Out of time: a pin you placed still counts.
  const pendingRef = useRef(pending);
  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);
  useEffect(() => {
    if (stage === "pinning" && msLeft === 0) lockIn(pendingRef.current);
  }, [msLeft, stage, lockIn]);

  const next = () => {
    if (round + 1 >= targets.length) {
      countPlay("map-pin");
      setStage("done");
      return;
    }
    setRound(round + 1);
    setPending(null);
    setStage("pinning");
    setEndsAt(Date.now() + settings.seconds * 1000);
  };

  const pick = (at: LonLat) => {
    if (!inNepal(at)) {
      setOutside(true);
      return;
    }
    setOutside(false);
    setPending(at);
    sound("place");
  };

  if (stage === "done" || !target) {
    const r = { points: results.map((x) => x.points), km: results.map((x) => x.km) };
    return <Summary game={game} targets={targets} result={r} onExit={onExit} />;
  }

  const last = results[round];
  const total = results.reduce((a, b) => a + b.points, 0);

  return (
    <StageSplit
      asideWidth="18rem"
      mainClassName={full ? "flex min-h-0 flex-1 flex-col gap-3" : "space-y-3"}
      asideClassName={full ? "space-y-3" : `${ui.panel} h-fit space-y-3`}
      aside={
        <div className={full ? "space-y-3" : ""}>
          <p className={ui.label}>
            {game.kind === "daily" ? `Daily #${dailyNumber(game.dateKey)}` : "Practice"}
          </p>
          <p className="text-3xl font-bold">
            {total.toLocaleString("en")}
            <span className="text-base font-normal text-muted">
              {" "}
              / {(targets.length * MAX_POINTS).toLocaleString("en")}
            </span>
          </p>
          <ol className="space-y-1 text-sm">
            {results.map((r, i) => (
              <li key={i} className="flex justify-between gap-2">
                <span className="truncate">
                  {resultEmoji(r.points)} {targets[i].name}
                </span>
                <span className="text-muted">{r.points}</span>
              </li>
            ))}
          </ol>
          <button className={`${ui.quietButton} w-full`} onClick={onExit}>
            {game.kind === "daily" ? "Stop (carry on later today)" : "Stop practice"}
          </button>
        </div>
      }
    >
      <PlacePrompt
        name={target.name}
        category={target.category}
        round={round}
        rounds={targets.length}
        msLeft={stage === "pinning" ? msLeft : null}
        totalMs={settings.seconds * 1000}
      />
      <div className={`${ui.panel} p-2 ${full ? "flex min-h-0 flex-1 flex-col" : ""}`}>
        <MapBoard
          borders={settings.borders}
          pending={pending}
          answer={stage === "reveal" ? target : null}
          pins={stage === "reveal" && last?.pin ? [{ at: last.pin, label: "", kind: "you" }] : []}
          onPick={stage === "pinning" ? pick : undefined}
        />
      </div>
      {stage === "pinning" ? (
        <div className="flex flex-wrap items-center gap-3">
          <button className={ui.button} disabled={!pending} onClick={() => lockIn(pending)}>
            Drop pin
          </button>
          <p className="text-sm text-muted">
            {outside
              ? "That's outside Nepal. Tap on the map."
              : pending
                ? "Happy with it? Drop it."
                : "Tap the map to place your pin."}
          </p>
        </div>
      ) : (
        <div
          className={`${ui.panel} flex flex-wrap items-center justify-between gap-3`}
          role="status"
        >
          <p className="text-lg">
            <span className="mr-2">{resultEmoji(last.points)}</span>
            <strong>{target.name}</strong>: {kmText(last.km)} ·{" "}
            <strong className="text-accent">{last.points} points</strong>
          </p>
          <button className={ui.button} onClick={next} autoFocus>
            {round + 1 >= targets.length ? "See your score" : "Next place"}
          </button>
        </div>
      )}
    </StageSplit>
  );
}

function Summary({
  game,
  targets,
  result,
  onExit,
}: {
  game: SoloKind;
  targets: Target[];
  result: DailyResult;
  onExit: () => void;
}) {
  const total = result.points.reduce((a, b) => a + b, 0);
  const [copied, setCopied] = useState(false);
  const days = game.kind === "daily" ? streak(game.dateKey) : 0;
  const copy = async () => {
    if (game.kind !== "daily") return;
    try {
      await navigator.clipboard.writeText(shareText(game.dateKey, result));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: nothing to do.
    }
  };
  return (
    <div className={`${ui.panel} mx-auto max-w-xl space-y-4`}>
      <p className={ui.label}>
        {game.kind === "daily" ? `Daily #${dailyNumber(game.dateKey)} done` : "Practice done"}
      </p>
      <p className="text-4xl font-bold">
        {total.toLocaleString("en")}
        <span className="text-lg font-normal text-muted">
          {" "}
          / {(targets.length * MAX_POINTS).toLocaleString("en")}
        </span>
      </p>
      <p className="text-2xl tracking-widest" aria-hidden>
        {result.points.map(resultEmoji).join("")}
      </p>
      {days > 1 && <p className="text-muted">{days} days in a row.</p>}
      <ol className="space-y-1 text-sm">
        {targets.map((t, i) => (
          <li key={t.id} className="flex justify-between gap-3">
            <span>
              {resultEmoji(result.points[i])} {t.name}
            </span>
            <span className="text-muted">
              {kmText(result.km[i])} · {result.points[i]}
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {game.kind === "daily" && (
          <button className={ui.button} onClick={copy}>
            {copied ? "Copied" : "Copy my result"}
          </button>
        )}
        <button className={ui.quietButton} onClick={onExit}>
          Back
        </button>
      </div>
      {game.kind === "daily" && (
        <p className="text-sm text-muted">A new set of places comes at midnight, Nepal time.</p>
      )}
    </div>
  );
}
