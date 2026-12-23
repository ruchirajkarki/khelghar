"use client";

import {
  addFinish,
  allMarks,
  countMarks,
  marksOf,
  openRooms,
  type Progress,
  packDance,
  ROOMS,
  type RoomDef,
  STOREYS,
  unpackDance,
} from "@khelghar/five-of-me";
import { useCallback, useEffect, useRef, useState } from "react";
import { useGameStage } from "@/components/game-stage";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import { Room } from "./room";
import { TowerSounds } from "./sounds";
import { loadProgress, saveProgress } from "./store";
import { TowerMap } from "./tower-map";
import { TowerView } from "./tower-view";

export const storeyOf = (def: RoomDef) => STOREYS.find((s) => s.rooms.includes(def))!.id;

/** What a finish was worth, for the results. */
export interface Finish {
  copies: number;
  ticks: number;
  /** Minutes the clock moved on. */
  gained: number;
  minutes: number;
}

export function FiveOfMeGame() {
  const { full } = useGameStage();
  const { soundOn } = useTheme();
  const [progress, setProgress] = useState(loadProgress);
  // A new player starts in the first room; everyone else sees the tower first.
  const [def, setDef] = useState<RoomDef | null>(() =>
    Object.keys(progress.rooms).length ? null : ROOMS[0],
  );
  const [finish, setFinish] = useState<Finish | null>(null);
  const [view, setView] = useState<TowerView | null>(null);
  const [failed, setFailed] = useState(false);
  const [sounds] = useState(() => new TowerSounds());
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(progress);

  useEffect(() => {
    if (!host.current) return;
    let v: TowerView;
    try {
      v = new TowerView(host.current);
    } catch {
      setFailed(true);
      return;
    }
    let gone = false;
    v.load().then(
      () => !gone && setView(v),
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
      v.dispose();
      setView(null);
    };
  }, []);
  useEffect(() => () => sounds.dispose(), [sounds]);
  useEffect(() => sounds.mute(soundOn), [sounds, soundOn]);

  const save = useCallback((p: Progress) => {
    latest.current = p;
    setProgress(p);
    saveProgress(p);
  }, []);

  const enter = (next: RoomDef) => {
    setFinish(null);
    setDef(next);
  };

  return (
    <div
      className={`relative overflow-hidden rounded-md bg-[#131b1c] text-[#fff6df] select-none ${
        full ? "min-h-0 flex-1" : "h-[82vh] max-h-[820px] min-h-[520px]"
      }`}
    >
      <div ref={host} className="absolute inset-0" />
      {failed ? (
        <p className="absolute inset-x-6 top-1/3 text-center">
          This game draws in 3D, and this browser can't. Try turning on hardware acceleration, or
          another browser.
        </p>
      ) : !view ? (
        <p className="absolute inset-x-0 top-1/3 text-center text-[#cfd6cd]">Climbing the stairs</p>
      ) : def ? (
        <Room
          key={def.id}
          def={def}
          storey={storeyOf(def)}
          view={view}
          sounds={sounds}
          alive={!!progress.rooms[def.id]}
          finish={finish}
          dance={progress.rooms[def.id]?.dance}
          readDance={unpackDance}
          onStart={() => countPlay("five-of-me")}
          onWin={(recordings, copies, ticks) => {
            const before = latest.current;
            const next = addFinish(before, def, { copies, ticks, dance: packDance(recordings) });
            const count = (p: Progress) => countMarks(marksOf(def, p.rooms[def.id]));
            setFinish({
              copies,
              ticks,
              gained: count(next) - count(before),
              minutes: allMarks(next),
            });
            save(next);
          }}
          onAgain={() => setFinish(null)}
          onTower={() => {
            setFinish(null);
            setDef(null);
          }}
          onNext={
            ROOMS.indexOf(def) + 1 < ROOMS.length
              ? () => enter(ROOMS[ROOMS.indexOf(def) + 1])
              : null
          }
        />
      ) : (
        <TowerMap progress={progress} open={openRooms(progress)} onEnter={enter} />
      )}
    </div>
  );
}
