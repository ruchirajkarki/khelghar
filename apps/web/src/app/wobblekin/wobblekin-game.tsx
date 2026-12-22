"use client";

import {
  bringBack,
  CAMP_SIZE,
  CLAY_GENES,
  CLAY_MAX,
  type ClayGene,
  campOf,
  clayCost,
  courseOf,
  GENE_INDEX,
  GENE_MAX,
  type Genome,
  genomeOf,
  ISLANDS,
  islandById,
  islandOf,
  isState,
  type Kin,
  kinById,
  meadowOf,
  nameText,
  nest,
  newGame,
  nextIsland,
  RELAY,
  type Result,
  readCode,
  recordRace,
  recordRelay,
  relayReady,
  reshape,
  retire,
  ribbonFor,
  type State,
  sail,
  standing,
  tideIsland,
  tideOfDay,
  traitsOf,
} from "@khelghar/wobblekin";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useGameStage } from "@/components/game-stage";
import { lobbyUi } from "@/components/lobby/ui";
import { useTheme } from "@/components/theme/theme-provider";
import { countVisit } from "@/lib/count-play";
import { clearSave, createSaver, loadSave } from "@/lib/game-save";
import coachStyle from "./coach.module.css";
import { coatOf, hex } from "./palette";
import {
  EndingSheet,
  FamilySheet,
  FriendsSheet,
  type Guest,
  IslandsSheet,
  metres,
  RIBBONS,
  Sheet,
  seconds,
} from "./panels";
import { loadProps } from "./props";
import { Sounds } from "./sounds";
import { type Member, Stage } from "./stage";

const GAME = "wobblekin";
const PAGE = 6;

type Screen = "camp" | "race" | "clay" | "meadow" | "relay";
type SheetName = "islands" | "family" | "friends" | "ending" | "restart" | null;

const member = (k: Kin): Member => ({ id: k.id, genome: genomeOf(k), name: nameText(k.name) });

/** Today in Nepal, so everyone gets the same tide island. */
const nepalDay = () => new Date(Date.now() + 5.75 * 3600_000).toISOString().slice(0, 10);

const HANDLES: Record<ClayGene, { label: string; axis: "x" | "y"; sign: 1 | -1; arrow: string }> = {
  length: { label: "Body length", axis: "x", sign: 1, arrow: "↔" },
  chest: { label: "Chest", axis: "y", sign: -1, arrow: "↕" },
  rump: { label: "Rump", axis: "y", sign: -1, arrow: "↕" },
  legFront: { label: "Front legs", axis: "y", sign: 1, arrow: "↕" },
  legRear: { label: "Back legs", axis: "y", sign: 1, arrow: "↕" },
  foot: { label: "Feet", axis: "x", sign: 1, arrow: "↔" },
  tail: { label: "Tail", axis: "x", sign: -1, arrow: "↔" },
};

export function WobblekinGame() {
  const [state, setState] = useState<State | null>(null);
  const [fault, setFault] = useState(false);
  const [ready, setReady] = useState(false);
  const [screen, setScreen] = useState<Screen>("camp");
  const [sheet, setSheet] = useState<SheetName>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [sitting, setSitting] = useState<number | null>(null);
  const [eggs, setEggs] = useState<number[]>([]);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [fast, setFast] = useState(false);
  const [news, setNews] = useState("");
  /** Set after a race that beat the island for the first time. */
  const [firstWin, setFirstWin] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [clay, setClay] = useState<{ id: number; genome: Genome } | null>(null);
  const [leg, setLeg] = useState(0);
  const [guestTimes, setGuestTimes] = useState<{ name: string; result: Result }[]>([]);
  const [follow, setFollow] = useState<number | null>(null);

  const { full } = useGameStage();
  const { soundOn } = useTheme();
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const sounds = useRef<Sounds | null>(null);
  const saver = useRef<ReturnType<typeof createSaver<State>> | null>(null);
  const signedIn = useRef(false);
  const live = useRef({ state, guests, screen });
  live.current = { state, guests, screen };
  const tags = useRef(new Map<number, HTMLButtonElement>());
  const dots = useRef(new Map<number, HTMLElement>());
  const knobs = useRef(new Map<ClayGene, HTMLButtonElement>());
  const coach = useRef<HTMLDivElement>(null);

  // The saved voyage, and a friend's creature if the link carried one.
  useEffect(() => {
    let gone = false;
    void loadSave<State>(GAME, isState).then((s) => {
      if (gone) return;
      signedIn.current = s.signedIn;
      saver.current = createSaver<State>(GAME, { signedIn: s.signedIn });
      setState(s.save?.data ?? newGame(Math.floor(Math.random() * 2 ** 31)));
    });
    const friend = readCode(window.location.search);
    if (friend) {
      setGuests([{ id: -1, genome: friend.genome, name: nameText(friend.name) }]);
      setNews(`${nameText(friend.name)} has come to visit and will join your races.`);
      window.history.replaceState(null, "", window.location.pathname);
    }
    return () => {
      gone = true;
      saver.current?.dispose();
      saver.current = null;
    };
  }, []);

  /** Every change to the voyage goes through here, so it is always saved. */
  const commit = useCallback((next: State) => {
    live.current.state = next;
    setState(next);
    saver.current?.save(next);
  }, []);

  const showCamp = useCallback((s: State, hatching: number[] = []) => {
    const island = islandOf(s);
    stage.current?.setIsland(island.id, island.look, courseOf(island));
    stage.current?.setCamp(campOf(s).map(member), hatching);
    setEggs(hatching);
    setScreen("camp");
    setPicked(null);
  }, []);

  const makeNest = useCallback(
    (mum: number, dad: number) => {
      const s = live.current.state;
      if (!s) return;
      const next = nest(s, mum, dad);
      if (next === s) return;
      commit(next);
      showCamp(next, next.camp.slice(2));
      setFirstWin(null);
      setGuestTimes([]);
      const [a, b] = [kinById(s, mum), kinById(s, dad)];
      setNews(
        a && b
          ? `${nameText(a.name)} and ${nameText(b.name)} laid four eggs. Tap to hatch them.`
          : "",
      );
    },
    [commit, showCamp],
  );

  const openClay = useCallback((id: number) => {
    const k = live.current.state && kinById(live.current.state, id);
    if (!k) return;
    setClay({ id, genome: genomeOf(k) });
    setPicked(null);
    setScreen("clay");
    stage.current?.startClay(id);
  }, []);

  const sendAway = useCallback(
    (id: number) => {
      const s = live.current.state;
      const k = s && kinById(s, id);
      if (!s || !k) return;
      const next = retire(s, id);
      if (next === s) setNews("Two must stay in camp, or there is no next generation.");
      else
        setNews(`${nameText(k.name)} has gone up to the meadow. You can fetch it back any time.`);
      commit(next);
      showCamp(next);
    },
    [commit, showCamp],
  );

  const raceOver = useCallback(
    (entries: { id: number; result: Result }[]) => {
      const { state: s, guests: visitors } = live.current;
      if (!s) return;
      const had = Boolean(s.wins[s.island]);
      const next = recordRace(
        s,
        entries.filter((e) => e.id > 0),
      );
      commit(next);
      showCamp(next);
      setGuestTimes(
        entries
          .filter((e) => e.id < 0)
          .map((e) => ({
            name: visitors.find((g) => g.id === e.id)?.name ?? "Guest",
            result: e.result,
          })),
      );
      const best = [...campOf(next)].sort(
        (a, b) => standing(b, s.island) - standing(a, s.island),
      )[0];
      const run = best?.runs[s.island];
      const win = next.wins[s.island];
      if (win && !had) {
        setFirstWin(s.island);
        setNews(
          `${nameText(win.name)} is home in ${seconds(win.time)}, the first ever on ${islandOf(s).name}.`,
        );
      } else if (run?.time) setNews(`${nameText(best.name)} got home in ${seconds(run.time)}.`);
      else if (run)
        setNews(
          `${nameText(best.name)} got furthest: ${metres(run.far)} of ${metres(courseOf(islandOf(s)).length)}.`,
        );
    },
    [commit, showCamp],
  );

  const relayOver = useCallback(
    (total: number | null) => {
      const s = live.current.state;
      if (!s) return;
      const next = total === null ? s : recordRelay(s, total);
      commit(next);
      showCamp(next);
      if (total !== null) setSheet("ending");
    },
    [commit, showCamp],
  );

  // The scene, once.
  const loaded = state !== null;
  useEffect(() => {
    const el = host.current;
    if (!loaded || !el) return;
    let gone = false;
    let made: Stage | null = null;
    const audio = new Sounds();
    sounds.current = audio;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    loadProps()
      .then((props) => {
        if (gone) return;
        made = new Stage(
          el,
          props,
          audio,
          {
            onPick: setPicked,
            onNest: makeNest,
            onSitting: setSitting,
            onClay: openClay,
            onRetire: sendAway,
            onHatched: (left) => {
              if (!left) {
                setEggs([]);
                setNews("All hatched. See how they run.");
              }
            },
            onRaceEnd: raceOver,
            onRelayLeg: setLeg,
            onRelayEnd: relayOver,
          },
          calm,
        );
        stage.current = made;
        made.onFrame = () => place(made as Stage);
        if (live.current.state) showCamp(live.current.state);
        setReady(true);
      })
      .catch((e) => {
        console.warn("Wobblekin could not start", e);
        if (!gone) setFault(true);
      });
    const place = (s: Stage) => {
      for (const [id, tag] of tags.current) {
        const p = s.tagAt(id);
        tag.style.visibility = p ? "visible" : "hidden";
        if (p)
          tag.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
      }
      for (const [gene, knob] of knobs.current) {
        const p = s.handleAt(gene);
        knob.style.visibility = p ? "visible" : "hidden";
        if (p)
          knob.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%)`;
      }
      if (dots.current.size)
        for (const r of s.progress()) {
          const dot = dots.current.get(r.id);
          if (!dot) continue;
          dot.style.left = `${(r.far * 100).toFixed(1)}%`;
          dot.dataset.done = r.done ?? "";
          dot.style.opacity = r.done && r.done !== "home" ? "0.45" : "1";
        }
      const c = coach.current;
      if (c) {
        const from = s.tagAt(Number(c.dataset.from));
        const to = s.placeAt("nest");
        if (from) {
          c.style.setProperty("--x0", `${from.x}px`);
          c.style.setProperty("--y0", `${from.y + 40}px`);
          c.style.setProperty("--x1", `${to.x}px`);
          c.style.setProperty("--y1", `${to.y}px`);
        }
      }
    };
    const watch = new ResizeObserver(() => window.dispatchEvent(new Event("resize")));
    watch.observe(el);
    return () => {
      gone = true;
      watch.disconnect();
      made?.dispose();
      audio.dispose();
      stage.current = null;
      sounds.current = null;
    };
  }, [loaded, makeNest, openClay, sendAway, raceOver, relayOver, showCamp]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: also when the scene (and its sounds) is made
  useEffect(() => {
    sounds.current?.setOn(soundOn);
  }, [soundOn, ready]);

  useEffect(() => {
    if (stage.current) stage.current.speed = fast ? 3 : 1;
  }, [fast]);

  const today = useMemo(() => tideIsland(tideOfDay(nepalDay())), []);

  if (!state)
    return (
      <div className="h-[76svh] min-h-[460px] w-full rounded-md bg-surface" aria-busy="true" />
    );

  const island = islandOf(state);
  const course = courseOf(island);
  const camp = campOf(state);
  const ranked = [...camp]
    .filter((k) => k.runs[island.id])
    .sort((a, b) => standing(b, island.id) - standing(a, island.id));
  const allRaced = ranked.length === camp.length;
  const win = state.wins[island.id];
  const next = nextIsland(state);
  const nests = state.nests[island.id] ?? 0;
  const chosen = picked === null ? null : kinById(state, picked);
  const folk = meadowOf(state);
  const pages = Math.max(1, Math.ceil(folk.length / PAGE));

  const race = () => {
    countVisit(GAME);
    sounds.current?.wake();
    setNews("");
    setFirstWin(null);
    setPicked(null);
    setFollow(null);
    setScreen("race");
    stage.current?.startRace([...camp.map(member), ...guests.map((g) => ({ ...g, guest: true }))]);
  };

  const go = (id: string) => {
    sounds.current?.wake();
    const before = state;
    const after = sail(before, id);
    if (after.island !== id) return;
    commit(after);
    setSheet(null);
    setFirstWin(null);
    setGuestTimes([]);
    showCamp(after);
    const place = islandById(id);
    const stray = after.kin.find((k) => !before.kin.some((b) => b.id === k.id));
    setNews(
      `${place?.ask ?? ""}${stray ? ` ${nameText(stray.name)} was waiting on the beach and has joined you.` : ""}`,
    );
  };

  const relay = () => {
    sounds.current?.wake();
    setSheet(null);
    setScreen("relay");
    setNews("");
    setLeg(0);
    stage.current?.startRelay(
      RELAY.map((r, i) => {
        const w = state.wins[r.id];
        return {
          member: { id: -100 - i, genome: genomeOf(w), name: nameText(w.name) },
          course: courseOf(r),
          look: r.look,
          id: r.id,
        };
      }),
    );
  };

  const showMeadow = (p: number) => {
    const at = Math.max(0, Math.min(pages - 1, p));
    setPage(at);
    setPicked(null);
    setScreen("meadow");
    stage.current?.setMeadow(folk.slice(at * PAGE, at * PAGE + PAGE).map(member), at);
  };

  const fetchBack = (k: Kin) => {
    // If camp is full, the one who did worst here swaps places.
    const leaving = [...camp].sort((a, b) => standing(a, island.id) - standing(b, island.id))[0];
    const after = bringBack(state, k.id, leaving?.id);
    commit(after);
    showCamp(after);
    setNews(
      camp.length < CAMP_SIZE
        ? `${nameText(k.name)} is back in camp.`
        : `${nameText(k.name)} is back in camp, and ${nameText(leaving.name)} has gone up to the meadow.`,
    );
  };

  const pull = (gene: ClayGene, to: number) => {
    if (!clay) return;
    const kin = kinById(state, clay.id);
    if (!kin) return;
    const i = GENE_INDEX[gene];
    const from = genomeOf(kin);
    const genome = [...clay.genome];
    const want = Math.max(0, Math.min(GENE_MAX, to));
    const dir = Math.sign(want - genome[i]);
    // Go as far as the clay lasts.
    while (dir && genome[i] !== want) {
      genome[i] += dir;
      if (clayCost(from, genome) > state.clay) {
        genome[i] -= dir;
        break;
      }
    }
    if (genome[i] === clay.genome[i]) return;
    setClay({ id: clay.id, genome });
    stage.current?.reshape(genome);
    sounds.current?.step("sand", 0.4, 0.14);
  };

  const endClay = (keep: boolean) => {
    let after = state;
    if (keep && clay) {
      const changes = Object.fromEntries(
        CLAY_GENES.map((g) => [g, clay.genome[GENE_INDEX[g]]]),
      ) as Record<ClayGene, number>;
      after = reshape(state, clay.id, changes);
      const k = kinById(state, clay.id);
      if (after !== state && k)
        setNews(`${nameText(k.name)} has a new shape. Its children can inherit it.`);
      commit(after);
    }
    setClay(null);
    showCamp(after);
  };

  const invite = (text: string): string | null => {
    const friend = readCode(text);
    if (!friend) return "That code doesn't read right. Check it was copied whole.";
    if (guests.length >= 2) return "Two visitors are plenty. Wave one goodbye first.";
    const id = Math.min(0, ...guests.map((g) => g.id)) - 1;
    setGuests([...guests, { id, genome: friend.genome, name: nameText(friend.name) }]);
    return null;
  };

  const startOver = async () => {
    await clearSave(GAME, signedIn.current);
    const fresh = newGame(Math.floor(Math.random() * 2 ** 31));
    commit(fresh);
    setSheet(null);
    setNews("");
    setFirstWin(null);
    showCamp(fresh);
  };

  // What to do next, in a line, and the one main button.
  let line = news;
  let main: { label: string; act: () => void } | null = null;
  let second: { label: string; act: () => void } | null = null;
  if (screen === "camp") {
    if (eggs.length) {
      line = news || "Tap the eggs.";
      main = { label: "Hatch them", act: () => stage.current?.hatchAll() };
    } else if (sitting !== null) {
      const k = kinById(state, sitting);
      line = `${k ? nameText(k.name) : "It"} is in the nest. Who should join it?`;
      second = { label: "Take it out", act: () => stage.current?.unsit() };
    } else if (state.races === 0) {
      line = line || "Six creatures, asleep on a beach. Not one has ever taken a step.";
      main = { label: "Send them off", act: race };
    } else if (win && island.id === RELAY[2].id && relayReady(state)) {
      main = { label: state.relay ? "Run the relay again" : "Carry the lantern home", act: relay };
      second = { label: "Race this stretch", act: race };
    } else if (win && next) {
      line = line || `${nameText(win.name)} has shown the way here.`;
      main = { label: `Sail to ${next.name}`, act: () => go(next.id) };
      second = { label: allRaced ? "Race again" : "Send them off", act: race };
    } else if (allRaced) {
      line = `${line || "They have all had a go here."} Drag two into the nest.`;
      second = { label: "Race again", act: race };
    } else {
      line = line || island.ask;
      main = { label: "Send them off", act: race };
    }
  }

  const guide =
    screen === "camp" &&
    allRaced &&
    !eggs.length &&
    nests === 0 &&
    state.races < 3 &&
    !chosen &&
    firstWin === null;
  const topTwo = new Set(ranked.slice(0, 2).map((k) => k.id));
  const tagged: {
    id: number;
    name: string;
    note?: string;
    best?: boolean;
    runner?: string;
  }[] =
    screen === "camp"
      ? camp
          .filter((k) => !eggs.includes(k.id))
          .map((k) => {
            const r = k.runs[island.id];
            return {
              id: k.id,
              name: nameText(k.name),
              note: r
                ? r.time
                  ? seconds(r.time)
                  : metres(r.far)
                : state.races
                  ? "new"
                  : undefined,
              best: topTwo.has(k.id),
            };
          })
      : screen === "meadow"
        ? folk
            .slice(page * PAGE, page * PAGE + PAGE)
            .map((k) => ({ id: k.id, name: nameText(k.name) }))
        : [];
  const racing =
    screen === "race"
      ? [...camp.map(member), ...guests]
      : screen === "relay"
        ? [
            {
              id: -100 - leg,
              genome: genomeOf(state.wins[RELAY[leg].id]),
              name: nameText(state.wins[RELAY[leg].id].name),
            },
          ]
        : [];

  for (const [i, r] of racing.entries())
    tagged.push({ id: r.id, name: screen === "race" ? `${i + 1}` : r.name, runner: r.name });

  const overlay = "bg-bg/92 text-fg shadow-sm ring-1 ring-line";

  return (
    <div
      className={
        full
          ? "relative min-h-0 w-full flex-1 overflow-hidden"
          : "relative h-[76svh] max-h-[760px] min-h-[460px] w-full overflow-hidden rounded-md"
      }
      style={{ background: "#9ed0d6" }}
    >
      <div ref={host} className="absolute inset-0 touch-none select-none" data-testid="wk-scene" />

      {fault && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-bg p-6 text-center">
          <div>
            <p>The island didn&apos;t load. Check your connection, then try again.</p>
            <button
              type="button"
              className={`${lobbyUi.button} mt-4`}
              onClick={() => window.location.reload()}
            >
              Try again
            </button>
          </div>
        </div>
      )}
      {!ready && !fault && (
        <p className="absolute inset-0 grid place-items-center text-[#2d3b33]" role="status">
          Rowing to the island…
        </p>
      )}

      {/* Names over heads: also how a keyboard picks a creature. */}
      {tagged.map((t) => (
        <button
          key={t.id}
          ref={(el) => {
            if (el) tags.current.set(t.id, el);
            else tags.current.delete(t.id);
          }}
          type="button"
          aria-pressed={picked === t.id}
          tabIndex={t.runner ? -1 : undefined}
          aria-hidden={t.runner ? true : undefined}
          onPointerDown={(e) => {
            e.preventDefault();
            stage.current?.grab(t.id, e.nativeEvent);
          }}
          onClick={(e) => {
            // Mouse and touch are handled by the scene; this is for keys.
            if (e.detail !== 0) return;
            if (stage.current) stage.current.selected = t.id;
            setPicked(t.id);
          }}
          className={`absolute top-0 left-0 z-[5] touch-none whitespace-nowrap rounded-[4px] px-1.5 py-0.5 text-[13px] leading-tight font-semibold will-change-transform ${
            picked === t.id
              ? "bg-fg text-bg"
              : t.best
                ? "bg-accent text-accent-fg"
                : "bg-bg/85 text-fg"
          }`}
          style={{ visibility: "hidden" }}
        >
          {t.name}
          {t.runner && t.runner !== t.name && (
            <span className="ml-1 hidden sm:inline">{t.runner}</span>
          )}
          {t.note && <span className="ml-1 font-normal tabular-nums">{t.note}</span>}
        </button>
      ))}

      {ready && guide && ranked[0] && (
        <div
          ref={coach}
          data-from={ranked[0].id}
          className={`${coachStyle.coach} pointer-events-none absolute top-0 left-0 z-[6]`}
          aria-hidden
        >
          <svg viewBox="0 0 40 48" className="h-14 w-12 drop-shadow" aria-hidden="true">
            <path
              d="M13 23V7.5a3.5 3.5 0 0 1 7 0V18l10 2.4c3 .8 4.6 3 4.4 6L33.6 38c-.3 4-3.200 7-7.200 7h-6c-2.600 0-4.600-1-6.200-3L5.600 30.500c-1.700-2.300.9-5.400 3.500-4.200z"
              fill="#fffaf0"
              stroke="#2b2320"
              strokeWidth="2.400"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      )}

      {/* Top bar */}
      {ready && (screen === "camp" || screen === "meadow") && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-[7] flex items-start justify-between gap-2 p-2 sm:p-3">
          <div className={`pointer-events-auto rounded-[5px] px-3 py-1.5 ${overlay}`}>
            <p className="font-heading text-lg leading-tight">
              {screen === "meadow" ? "The meadow" : island.name}
            </p>
            <p className="text-xs text-muted">
              {screen === "meadow"
                ? `${folk.length} living the quiet life`
                : win
                  ? `${RIBBONS[ribbonFor(island, win.time)]}, best ${seconds(win.time)}`
                  : nests
                    ? `${nests} ${nests === 1 ? "nest" : "nests"} so far`
                    : `${metres(course.length)} to the arch`}
            </p>
          </div>
          <div className="pointer-events-auto flex flex-wrap justify-end gap-1.5">
            {screen === "camp" ? (
              <>
                <TopButton onClick={() => setSheet("islands")}>Islands</TopButton>
                {folk.length > 0 && <TopButton onClick={() => showMeadow(0)}>Meadow</TopButton>}
                {state.races > 0 && (
                  <TopButton onClick={() => setSheet("friends")}>Friends</TopButton>
                )}
              </>
            ) : (
              <TopButton onClick={() => showCamp(state)}>Back to camp</TopButton>
            )}
          </div>
        </div>
      )}

      {/* Race strip: who is where, by portrait colour and by number */}
      {(screen === "race" || screen === "relay") && (
        <div className="absolute inset-x-0 top-0 z-[7] p-2 sm:p-3">
          <div className={`rounded-[5px] px-3 pt-2 pb-2.5 ${overlay}`}>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-semibold">
                {screen === "relay" ? `${RELAY[leg].name}, ${racing[0].name}` : island.name}
              </span>
              <span className="flex gap-1.5">
                <button
                  type="button"
                  className="min-h-9 rounded-[4px] px-2.5 text-sm font-semibold ring-1 ring-inset ring-line hover:bg-surface-2"
                  aria-pressed={fast}
                  onClick={() => setFast(!fast)}
                >
                  {fast ? "Slower" : "Faster"}
                </button>
                {screen === "race" && (
                  <button
                    type="button"
                    className="min-h-9 rounded-[4px] px-2.5 text-sm font-semibold ring-1 ring-inset ring-line hover:bg-surface-2"
                    onClick={() => stage.current?.skip()}
                  >
                    Skip to the end
                  </button>
                )}
              </span>
            </div>
            <div className="relative mx-2 mt-3 h-6">
              <Track
                course={course.length}
                pieces={screen === "relay" ? courseOf(RELAY[leg]) : course}
              />
              {racing.map((r, i) => (
                <button
                  key={r.id}
                  type="button"
                  ref={(el) => {
                    if (el) dots.current.set(r.id, el);
                    else dots.current.delete(r.id);
                  }}
                  aria-label={`Watch ${r.name}`}
                  aria-pressed={follow === r.id}
                  onClick={() => {
                    const to = follow === r.id ? null : r.id;
                    setFollow(to);
                    stage.current?.follow(to);
                  }}
                  className={`absolute top-0 -ml-3 grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold text-[#231a22] ring-2 ${follow === r.id ? "ring-fg" : "ring-bg"}`}
                  style={{
                    left: 0,
                    background: hex(coatOf(traitsOf(r.genome)).back),
                    zIndex: follow === r.id ? 2 : 1,
                  }}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          </div>
          {screen === "race" && follow !== null && (
            <p className={`mt-1.5 w-fit rounded-[4px] px-2 py-1 text-sm ${overlay}`}>
              Watching {racing.find((r) => r.id === follow)?.name}
            </p>
          )}
        </div>
      )}

      {/* Clay handles */}
      {screen === "clay" && clay && (
        <ClayHandles clay={clay.genome} knobs={knobs.current} onPull={pull} />
      )}

      {/* Bottom bar */}
      {ready && screen !== "race" && screen !== "relay" && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[7] flex justify-center p-2 sm:p-3">
          <div
            className={`pointer-events-auto w-full max-w-xl rounded-md px-3 py-2.5 sm:px-4 ${overlay}`}
          >
            {screen === "clay" && clay ? (
              <ClayBar
                left={state.clay - clayCost(genomeOf(kinById(state, clay.id) as Kin), clay.genome)}
                changed={clayCost(genomeOf(kinById(state, clay.id) as Kin), clay.genome) > 0}
                name={nameText((kinById(state, clay.id) as Kin).name)}
                onKeep={() => endClay(true)}
                onLeave={() => endClay(false)}
              />
            ) : chosen ? (
              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 truncate">
                    <span className="font-heading text-lg">{nameText(chosen.name)}</span>{" "}
                    <span className="text-sm text-muted">{about(chosen, state, island.id)}</span>
                  </p>
                  <button
                    type="button"
                    className="-mr-1 min-h-8 px-2 text-sm text-muted hover:text-fg"
                    onClick={() => {
                      if (stage.current) stage.current.selected = null;
                      setPicked(null);
                    }}
                  >
                    Done
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {screen === "camp" ? (
                    <>
                      <button
                        type="button"
                        className={lobbyUi.quietButton}
                        disabled={eggs.length > 0 || sitting === chosen.id}
                        onClick={() => {
                          setPicked(null);
                          if (stage.current) stage.current.selected = null;
                          stage.current?.sit(chosen.id);
                        }}
                      >
                        To the nest
                      </button>
                      <button
                        type="button"
                        className={lobbyUi.quietButton}
                        disabled={eggs.length > 0}
                        onClick={() => openClay(chosen.id)}
                      >
                        Shape in clay
                      </button>
                      <button
                        type="button"
                        className={lobbyUi.quietButton}
                        disabled={eggs.length > 0}
                        onClick={() => sendAway(chosen.id)}
                      >
                        To the meadow
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className={`${lobbyUi.button} col-span-1 py-2 text-sm`}
                      onClick={() => fetchBack(chosen)}
                    >
                      Bring to camp
                    </button>
                  )}
                  <button
                    type="button"
                    className={lobbyUi.quietButton}
                    onClick={() => setSheet("family")}
                  >
                    Family
                  </button>
                </div>
              </div>
            ) : screen === "meadow" ? (
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  className={lobbyUi.quietButton}
                  disabled={page === 0}
                  onClick={() => showMeadow(page - 1)}
                >
                  Newer
                </button>
                <p className="text-center text-sm text-muted">
                  Tap one to fetch it back or see its family. Field {page + 1} of {pages}.
                </p>
                <button
                  type="button"
                  className={lobbyUi.quietButton}
                  disabled={page >= pages - 1}
                  onClick={() => showMeadow(page + 1)}
                >
                  Older
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <div className="min-w-0 text-[15px] leading-snug" role="status">
                  <p>{line}</p>
                  {guestTimes.map((g) => (
                    <p key={g.name} className="text-sm text-muted">
                      {g.name} (visiting):{" "}
                      {g.result.time ? seconds(g.result.time) : metres(g.result.far)}
                    </p>
                  ))}
                </div>
                <div className="flex shrink-0 gap-2">
                  {second && (
                    <button
                      type="button"
                      className={`${lobbyUi.secondaryButton} flex-1 whitespace-nowrap px-4`}
                      onClick={second.act}
                    >
                      {second.label}
                    </button>
                  )}
                  {main && (
                    <button
                      type="button"
                      className={`${lobbyUi.button} flex-1 whitespace-nowrap px-4`}
                      onClick={main.act}
                    >
                      {main.label}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {sheet === "islands" && (
        <IslandsSheet
          state={state}
          tide={today}
          onSail={go}
          onEnding={state.relay === null ? null : () => setSheet("ending")}
          onRestart={() => setSheet("restart")}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === "family" && chosen && (
        <FamilySheet state={state} start={chosen.id} onClose={() => setSheet(null)} />
      )}
      {sheet === "friends" && (
        <FriendsSheet
          mine={ranked.length ? [...ranked, ...camp.filter((k) => !ranked.includes(k))] : camp}
          guests={guests}
          onAdd={invite}
          onRemove={(id) => setGuests(guests.filter((g) => g.id !== id))}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === "ending" && state.relay !== null && (
        <EndingSheet state={state} time={state.relay} onClose={() => setSheet(null)} />
      )}
      {sheet === "restart" && (
        <Sheet title="Start over?" onClose={() => setSheet(null)} close="Keep my family">
          <p>
            This lets the whole family go and starts again with the first six on {ISLANDS[0].name}.
            It can&apos;t be undone.
          </p>
          <button
            type="button"
            className={`${lobbyUi.secondaryButton} mt-4`}
            onClick={() => void startOver()}
          >
            Start over
          </button>
        </Sheet>
      )}
    </div>
  );
}

function about(k: Kin, s: State, island: string): string {
  const mum = kinById(s, k.mum);
  const dad = kinById(s, k.dad);
  const run = k.runs[island];
  const kin =
    mum && dad
      ? `child of ${nameText(mum.name)} and ${nameText(dad.name)}`
      : k.gen
        ? `generation ${k.gen}`
        : "first generation";
  return `${kin}${run ? `, ${run.time ? seconds(run.time) : metres(run.far)} here` : ""}`;
}

function TopButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-10 rounded-[5px] bg-bg/92 px-3 text-sm font-semibold text-fg shadow-sm ring-1 ring-line hover:bg-surface-2"
    >
      {children}
    </button>
  );
}

/** The course in miniature, drawn from the side. */
function Track({ course, pieces }: { course: number; pieces: ReturnType<typeof courseOf> }) {
  const path = useMemo(() => {
    const n = 120;
    const long = pieces.length;
    let d = "";
    for (let i = 0; i <= n; i++) {
      const x = (i / n) * long;
      const h = pieces.heights[Math.round((x + 8) / 0.05)] ?? 0;
      d += `${i ? "L" : "M"}${((i / n) * 100).toFixed(1)} ${(13 - h * 5).toFixed(1)}`;
    }
    return d;
  }, [pieces]);
  void course;
  return (
    <svg
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
      className="absolute inset-0 h-full w-full text-muted"
      aria-hidden
    >
      {pieces.zones
        .filter((z) => z.kind === "tunnel" || z.kind === "stream" || z.kind === "wind")
        .map((z) => (
          <rect
            key={z.from}
            x={(z.from / pieces.length) * 100}
            width={((z.to - z.from) / pieces.length) * 100}
            y={z.kind === "stream" ? 13 : 3}
            height={z.kind === "stream" ? 7 : z.kind === "tunnel" ? 4 : 10}
            className="fill-current"
            opacity={z.kind === "wind" ? 0.14 : 0.32}
          />
        ))}
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function ClayHandles({
  clay,
  knobs,
  onPull,
}: {
  clay: Genome;
  knobs: Map<ClayGene, HTMLButtonElement>;
  onPull: (gene: ClayGene, to: number) => void;
}) {
  const drag = useRef<{ gene: ClayGene; at: number; from: number } | null>(null);
  return CLAY_GENES.map((gene) => {
    const h = HANDLES[gene];
    const value = clay[GENE_INDEX[gene]];
    return (
      <button
        key={gene}
        type="button"
        role="slider"
        aria-label={h.label}
        aria-valuemin={0}
        aria-valuemax={GENE_MAX}
        aria-valuenow={value}
        ref={(el) => {
          if (el) knobs.set(gene, el);
          else knobs.delete(gene);
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { gene, at: h.axis === "x" ? e.clientX : e.clientY, from: value };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d?.gene !== gene) return;
          const moved = ((h.axis === "x" ? e.clientX : e.clientY) - d.at) * h.sign;
          onPull(gene, d.from + Math.round(moved / 9));
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onKeyDown={(e) => {
          const up = e.key === "ArrowUp" || e.key === "ArrowRight";
          const down = e.key === "ArrowDown" || e.key === "ArrowLeft";
          if (!up && !down) return;
          e.preventDefault();
          onPull(gene, value + (up ? 1 : -1));
        }}
        className="absolute top-0 left-0 z-[6] grid h-11 w-11 touch-none place-items-center"
        style={{ visibility: "hidden", cursor: h.axis === "x" ? "ew-resize" : "ns-resize" }}
      >
        <span className="grid h-8 w-8 place-items-center rounded-full bg-[#fff6e4] text-lg leading-none font-bold text-[#7a3f2c] shadow-md ring-2 ring-[#b8644a]">
          {h.arrow}
        </span>
      </button>
    );
  });
}

function ClayBar({
  left,
  changed,
  name,
  onKeep,
  onLeave,
}: {
  left: number;
  changed: boolean;
  name: string;
  onKeep: () => void;
  onLeave: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <p className="text-[15px] leading-snug">
          Pull {name} about. Every pull uses clay, and each race brings a little more.
        </p>
        <div
          className="mt-1.5 flex items-center gap-1"
          role="img"
          aria-label={`${left} of ${CLAY_MAX} lumps of clay left`}
        >
          {Array.from({ length: CLAY_MAX }, (_, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed row of lumps
              key={i}
              className={`h-3 rounded-[50%_50%_40%_40%] ${i < left ? "bg-[#c9785a]" : "ring-1 ring-inset ring-line"}`}
              style={{ width: 14 }}
            />
          ))}
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          className={`${lobbyUi.secondaryButton} flex-1 px-4`}
          onClick={onLeave}
        >
          Leave as it was
        </button>
        <button
          type="button"
          className={`${lobbyUi.button} flex-1 px-4`}
          disabled={!changed}
          onClick={onKeep}
        >
          Keep it
        </button>
      </div>
    </div>
  );
}
