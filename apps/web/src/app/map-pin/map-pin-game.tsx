"use client";

import {
  DAILY_SETTINGS,
  DEFAULT_SETTINGS,
  dailyNumber,
  MAX_POINTS,
  nepalDateKey,
  type Settings,
} from "@khelghar/map-pin";
/**
 * Drop the Pin: Nepal. Three ways to play:
 * - the daily: ten places, the same for everyone on a Nepal date,
 * - practice: your own rules, as often as you like,
 * - online: friends by room code, or quick play with strangers.
 */
import { useState } from "react";
import { useGameStage } from "@/components/game-stage";
import { ui } from "./look";
import { OnlineGame } from "./online";
import { HowToPlay, SettingsForm } from "./parts";
import { dailyDone, dailyResult, shareText, streak } from "./progress";
import { SoloGame, type SoloKind } from "./solo";

export function MapPinGame() {
  const { full } = useGameStage();
  const [playing, setPlaying] = useState<SoloKind | null>(null);
  const [online, setOnline] = useState(false);
  const [practice, setPractice] = useState<Settings>(DEFAULT_SETTINGS);
  const [today] = useState(nepalDateKey);

  if (playing)
    return (
      <SoloGame key={JSON.stringify(playing)} game={playing} onExit={() => setPlaying(null)} />
    );
  if (online) {
    return (
      <div className={full ? "flex min-h-0 flex-1 flex-col gap-3" : "space-y-4"}>
        <div>
          <button className={ui.quietButton} onClick={() => setOnline(false)}>
            ← Daily and practice
          </button>
        </div>
        <OnlineGame />
        {!full && (
          <div className="mx-auto max-w-5xl">
            <HowToPlay />
          </div>
        )}
      </div>
    );
  }

  const done = dailyDone(today, DAILY_SETTINGS.count);
  const saved = dailyResult(today);
  const started = !!saved && !done;
  const total = saved?.points.reduce((a, b) => a + b, 0) ?? 0;
  const days = streak(today);

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <section className={`${ui.panel} flex flex-col gap-3`} aria-labelledby="mp-daily">
          <h2 id="mp-daily" className="text-xl font-bold">
            Daily #{dailyNumber(today)}
          </h2>
          <p className="text-sm text-muted">
            Ten places, the same for everyone in Nepal today. One go each.
          </p>
          {done && saved ? (
            <>
              <p className="text-2xl font-bold">
                {total.toLocaleString("en")}
                <span className="text-sm font-normal text-muted">
                  {" "}
                  / {(DAILY_SETTINGS.count * MAX_POINTS).toLocaleString("en")}
                </span>
              </p>
              <pre className="whitespace-pre-wrap font-sans text-lg">
                {shareText(today, saved).split("\n")[1]}
              </pre>
              {days > 1 && <p className="text-sm text-muted">{days} days in a row.</p>}
              <button
                className={`${ui.quietButton} mt-auto`}
                onClick={() => setPlaying({ kind: "daily", dateKey: today })}
              >
                See today&apos;s places
              </button>
            </>
          ) : (
            <button
              className={`${ui.button} mt-auto`}
              onClick={() => setPlaying({ kind: "daily", dateKey: today })}
            >
              {started
                ? `Carry on (${saved!.points.length} of ${DAILY_SETTINGS.count})`
                : "Play today's daily"}
            </button>
          )}
        </section>

        <section className={`${ui.panel} flex flex-col gap-3`} aria-labelledby="mp-practice">
          <h2 id="mp-practice" className="text-xl font-bold">
            Practice
          </h2>
          <p className="text-sm text-muted">
            Pick what to find and how fast. New places every time.
          </p>
          <SettingsForm value={practice} onChange={setPractice} />
          <button
            className={`${ui.button} mt-auto`}
            onClick={() => setPlaying({ kind: "practice", settings: practice })}
          >
            Start practice
          </button>
        </section>

        <section className={`${ui.panel} flex flex-col gap-3`} aria-labelledby="mp-online">
          <h2 id="mp-online" className="text-xl font-bold">
            Race online
          </h2>
          <p className="text-sm text-muted">
            Everyone gets the same places at the same time. Make a room for friends, or quick play
            with other players.
          </p>
          <button className={`${ui.button} mt-auto`} onClick={() => setOnline(true)}>
            Play online
          </button>
        </section>
      </div>
      <HowToPlay />
    </div>
  );
}
