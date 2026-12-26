"use client";

import {
  isSave,
  LEVELS,
  newSave,
  type Result,
  reached,
  record,
  type Save,
} from "@khelghar/nova-shift";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useGameStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { clearSave, createSaver, loadSave } from "@/lib/game-save";
import { Comic, type SceneId, sceneBefore } from "./comic";
import { JourneyMap } from "./journey-map";
import { guessLevel, type Level, QUALITY } from "./look";
import { RoomPlay } from "./room-play";
import { Sound } from "./sound";
import "./nova-shift.css";

const GAME = "nova-shift";
const LEVEL_WORDS: Record<Level, string> = { low: "Low", medium: "Medium", high: "High" };

type Screen =
  | { at: "loading" }
  | { at: "map" }
  | { at: "room"; index: number }
  /** A scene, and the room it leads to. Without one it goes back to the map. */
  | { at: "scene"; scene: SceneId; to: number | null };

export function NovaShiftGame() {
  const { full } = useGameStage();
  const { soundOn, setSoundOn } = useTheme();
  const [save, setSave] = useState<Save>(newSave);
  const [screen, setScreen] = useState<Screen>({ at: "loading" });
  const [level, setLevel] = useState<Level>(guessLevel);
  const [asking, setAsking] = useState(false);
  const saver = useRef<ReturnType<typeof createSaver<Save>> | null>(null);
  const signedIn = useRef(false);
  const latest = useRef(save);
  const sound = useMemo(() => new Sound(), []);
  const quality = QUALITY[level];

  useEffect(() => () => sound.dispose(), [sound]);
  useEffect(() => sound.setOn(soundOn), [sound, soundOn]);
  useEffect(() => {
    const hide = () => sound.setHidden(document.hidden);
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [sound]);

  useEffect(() => {
    let gone = false;
    void loadSave(GAME, isSave).then((found) => {
      if (gone) return;
      signedIn.current = found.signedIn;
      saver.current = createSaver<Save>(GAME, { signedIn: found.signedIn });
      const data = found.save?.data;
      if (data) {
        latest.current = data;
        setSave(data);
      }
      // The first time there is no menu: he wakes up on the line.
      setScreen(data && Object.keys(data.done).length ? { at: "map" } : { at: "room", index: 0 });
    });
    return () => {
      gone = true;
      saver.current?.dispose();
    };
  }, []);

  const keep = useCallback((next: Save) => {
    latest.current = next;
    setSave(next);
    saver.current?.save(next);
  }, []);

  /** Into a room, by way of the scene that leads to its world if he hasn't seen it. */
  const enter = useCallback(
    (index: number, from: number | null) => {
      const to = LEVELS[index];
      const scene = from === null ? null : sceneBefore(LEVELS[from].world, to.world);
      keep({ ...latest.current, last: to.id });
      if (scene && !latest.current.scenes.includes(scene))
        setScreen({ at: "scene", scene, to: index });
      else setScreen({ at: "room", index });
    },
    [keep],
  );

  const solved = useCallback(
    (index: number, result: Result) => keep(record(latest.current, LEVELS[index], result)),
    [keep],
  );

  const next = useCallback(
    (index: number) => {
      if (index + 1 < LEVELS.length) enter(index + 1, index);
      else setScreen({ at: "scene", scene: "end", to: null });
    },
    [enter],
  );

  const quiet = screen.at === "map" || screen.at === "scene";
  useEffect(() => {
    if (!quiet) return;
    const at = LEVELS[Math.min(reached(latest.current), LEVELS.length - 1)];
    sound.feel({
      dim:
        screen.at === "scene"
          ? ({ flat: 2, deep: 3, open: 4, end: 4 }[screen.scene] as 2 | 3 | 4)
          : at.world,
      held: false,
      flipped: false,
      turn: 0,
      thin: false,
      boss: false,
      soft: true,
    });
  }, [quiet, screen, sound]);

  return (
    <div className={full ? "flex min-h-0 flex-1 flex-col" : "space-y-4"}>
      <section
        aria-label="Nova Shift"
        aria-describedby="nova-shift-keys"
        onPointerDown={() => sound.wake()}
        onKeyDown={() => sound.wake()}
        className={`relative overflow-hidden rounded-md bg-[#0b0c0a] text-[#e9e6da] ${
          full ? "min-h-0 flex-1" : "h-[min(80dvh,50rem)] min-h-[30rem]"
        }`}
      >
        {screen.at === "loading" && (
          <p className="absolute inset-0 grid place-items-center text-sm text-[#e9e6da]/70">
            Waking up…
          </p>
        )}
        {screen.at === "room" && (
          <RoomPlay
            key={`${LEVELS[screen.index].id}-${level}`}
            index={screen.index}
            quality={quality}
            sound={sound}
            best={save.done[LEVELS[screen.index].id] ?? null}
            onSolved={solved}
            onNext={next}
            onMap={() => setScreen({ at: "map" })}
          />
        )}
        {screen.at === "map" && (
          <JourneyMap
            save={save}
            scenes={save.scenes}
            onOpen={(index) => {
              sound.play("tap");
              enter(index, null);
            }}
            onScene={(scene) => setScreen({ at: "scene", scene, to: null })}
          />
        )}
        {screen.at === "scene" && (
          <Comic
            key={screen.scene}
            scene={screen.scene}
            onPage={() => sound.play("page")}
            onDone={() => {
              const { scene, to } = screen;
              const { scenes } = latest.current;
              if (!scenes.includes(scene)) keep({ ...latest.current, scenes: [...scenes, scene] });
              setScreen(to === null ? { at: "map" } : { at: "room", index: to });
            }}
          />
        )}
      </section>

      {!full && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <button
            type="button"
            className={lobbyUi.quietButton}
            onClick={() => {
              setSoundOn(!soundOn);
              if (!soundOn) sound.wake();
            }}
          >
            Sound {soundOn ? "on" : "off"}
          </button>
          <fieldset className="flex items-center gap-1.5">
            <legend className="sr-only">Picture quality</legend>
            <span className="mr-1 text-sm text-muted" aria-hidden="true">
              Picture
            </span>
            {(Object.keys(QUALITY) as Level[]).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={l === level}
                className={lobbyUi.chip(l === level)}
                onClick={() => setLevel(l)}
              >
                {LEVEL_WORDS[l]}
              </button>
            ))}
          </fieldset>
          {Object.keys(save.done).length > 0 &&
            (asking ? (
              <span className="flex flex-wrap items-center gap-2 text-sm">
                Forget every room and star?
                <button
                  type="button"
                  className={lobbyUi.quietButton}
                  onClick={() => {
                    setAsking(false);
                    saver.current?.dispose();
                    void clearSave(GAME, signedIn.current).then(() => {
                      saver.current = createSaver<Save>(GAME, { signedIn: signedIn.current });
                    });
                    latest.current = newSave();
                    setSave(latest.current);
                    setScreen({ at: "room", index: 0 });
                  }}
                >
                  Yes, start over
                </button>
                <button
                  type="button"
                  className={lobbyUi.quietButton}
                  onClick={() => setAsking(false)}
                >
                  Keep them
                </button>
              </span>
            ) : (
              <button type="button" className={lobbyUi.quietButton} onClick={() => setAsking(true)}>
                Start over
              </button>
            ))}
          <p id="nova-shift-keys" className="hidden w-full text-sm text-muted sm:block">
            Keys: arrows move, 1 to 4 change dimension (hold to look first), Space uses the power, Q
            and E go through the layers in 4D, the down arrow waits, Z undoes, R starts the room
            again, H gives a hint.
          </p>
        </div>
      )}
    </div>
  );
}
