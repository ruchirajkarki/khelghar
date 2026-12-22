"use client";

import {
  type Action,
  type AwaySummary,
  act,
  advanceDay,
  awayDays,
  beds,
  catchUp,
  DASHAIN_BONUS_DAYS,
  dayOfSeason,
  type GameState,
  GEAR_COST,
  GOALS,
  isGameState,
  LOADS,
  type Lodge,
  MAX_ROOMS,
  newGame,
  type Porter,
  type PriceLevel,
  planLoad,
  porterBlocked,
  porterNeedsGear,
  rupees,
  SEASON_INFO,
  SEVERANCE_DAYS,
  STOPS,
  seasonOf,
  stockTarget,
  UPGRADES,
  type UpgradeKind,
  upgradeCost,
  WAGES,
  WEATHER_INFO,
  type Weather,
  yearOf,
} from "@khelghar/teahouse-trail";
import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { StageSplit, useGameStage } from "@/components/game-stage";
import { useTheme } from "@/components/theme/theme-provider";
import { countVisit } from "@/lib/count-play";
import { clearSave, createSaver, loadSave } from "@/lib/game-save";
import { playSound } from "@/lib/sound";
import type { TrailFrame, TrailView } from "./trail-view";

const GAME = "teahouse-trail";
/** One game day at normal speed. */
const DAY_MS = 10_000;
const SPEEDS = [
  { v: 0, label: "Pause", icon: "⏸" },
  { v: 1, label: "Normal speed", icon: "▶" },
  { v: 2, label: "Fast", icon: "▶▶" },
  { v: 4, label: "Very fast", icon: "▶▶▶" },
] as const;

/** Small drawn weather marks (no emoji), in the text colour. */
function WeatherIcon({
  w,
  className = "inline-block size-4 align-[-2px]",
}: {
  w: Weather;
  className?: string;
}) {
  const cloud = (
    <path
      d="M6 15a4 4 0 0 1 .6-7.95A5 5 0 0 1 16 8.5a3.3 3.3 0 0 1 .5 6.5Z"
      fill="currentColor"
      opacity="0.85"
    />
  );
  return (
    <svg viewBox="0 0 24 24" className={className} aria-label={WEATHER_INFO[w].name} role="img">
      {w === "clear" && (
        <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none">
          <circle cx="12" cy="12" r="4.2" fill="currentColor" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
            <path key={a} d="M12 2.5v2.5" transform={`rotate(${a} 12 12)`} />
          ))}
        </g>
      )}
      {w === "cloudy" && (
        <>
          <circle cx="15.5" cy="7.5" r="3.5" fill="currentColor" opacity="0.5" />
          {cloud}
        </>
      )}
      {w === "rain" && (
        <>
          {cloud}
          <path
            d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </>
      )}
      {w === "snow" && (
        <>
          {cloud}
          {[8, 12, 16].map((x) => (
            <circle key={x} cx={x} cy="20" r="1.3" fill="currentColor" />
          ))}
        </>
      )}
      {w === "storm" && (
        <>
          {cloud}
          <path
            d="M12.5 15.5l-2.5 4h2.5l-1.5 3.5"
            stroke="currentColor"
            strokeWidth="1.6"
            fill="none"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}

type Tab = "lodge" | "porters" | "goals" | "diary";
type Modal = { kind: "intro" } | { kind: "away"; summary: AwaySummary } | null;

export function TeahouseGame() {
  const { theme, soundOn } = useTheme();
  const { full } = useGameStage();
  const [game, setGame] = useState<GameState | null>(null);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [selected, setSelected] = useState(0);
  const [tab, setTab] = useState<Tab>("lodge");
  const [modal, setModal] = useState<Modal>(null);
  const [toast, setToast] = useState<string | null>(null);

  const gameRef = useRef<GameState | null>(null);
  const fracRef = useRef(0);
  const speedRef = useRef(1);
  const modalRef = useRef<Modal>(null);
  const selectedRef = useRef(0);
  const soundRef = useRef(soundOn);
  const themeRef = useRef(theme);
  const saverRef = useRef<ReturnType<typeof createSaver<GameState>> | null>(null);
  const viewRef = useRef<TrailView | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hiddenAt = useRef<number | null>(null);

  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);
  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);
  useEffect(() => {
    modalRef.current = modal;
  }, [modal]);
  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  const commit = useCallback((next: GameState, prev: GameState | null) => {
    gameRef.current = next;
    setGame(next);
    saverRef.current?.save(next);
    if (prev && soundRef.current) {
      const t = themeRef.current;
      if (next.goals.length > prev.goals.length) playSound(t.sounds.win, 0.5);
      else if (next.stats.porterTrips > prev.stats.porterTrips) playSound(t.sounds.move, 0.35);
    }
  }, []);

  const showToast = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast((t) => (t === text ? null : t)), 2600);
  }, []);

  // ---- load the save (this browser or the account) ----
  useEffect(() => {
    let cancelled = false;
    void loadSave(GAME, isGameState).then(({ save, signedIn: si }) => {
      if (cancelled) return;
      setSignedIn(si);
      saverRef.current = createSaver<GameState>(GAME, { signedIn: si });
      if (save) {
        const days = awayDays(Date.now() - save.savedAt);
        if (days > 0) {
          const { state, summary } = catchUp(save.data, days);
          commit(state, null);
          setModal({ kind: "away", summary });
        } else {
          gameRef.current = save.data;
          setGame(save.data);
        }
      } else {
        setModal({ kind: "intro" });
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
      saverRef.current?.dispose();
    };
  }, [commit]);

  // ---- the clock ----
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(250, now - last);
      last = now;
      const g = gameRef.current;
      if (g && speedRef.current > 0 && !modalRef.current) {
        fracRef.current += (dt * speedRef.current) / DAY_MS;
        if (fracRef.current >= 1) {
          fracRef.current -= 1;
          commit(advanceDay(g), g);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [commit]);

  // ---- time passes while the tab is hidden ----
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt.current = Date.now();
        return;
      }
      const since = hiddenAt.current;
      hiddenAt.current = null;
      const g = gameRef.current;
      if (!since || !g || modalRef.current) return;
      const days = awayDays(Date.now() - since);
      if (days > 0) {
        const { state, summary } = catchUp(g, days);
        commit(state, null);
        setModal({ kind: "away", summary });
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [commit]);

  // ---- the PixiJS scene (pixi.js only downloads on this page) ----
  const hasGame = game !== null;
  useEffect(() => {
    if (!hasGame) return;
    let view: TrailView | null = null;
    let disposed = false;
    const frame = (): TrailFrame => ({
      state: gameRef.current as GameState,
      dayFrac: fracRef.current,
      selected: selectedRef.current,
    });
    import("./trail-view").then(({ TrailView }) => {
      if (disposed || !containerRef.current) return;
      view = new TrailView(themeRef.current, frame, (stop) => {
        const g = gameRef.current;
        if (!g) return;
        setSelected(Math.min(stop, g.lodges.length));
        setTab("lodge");
      });
      viewRef.current = view;
      void view.mount(containerRef.current);
    });
    return () => {
      disposed = true;
      view?.destroy();
      viewRef.current = null;
    };
  }, [hasGame]);

  useEffect(() => {
    themeRef.current = theme;
    viewRef.current?.setTheme(theme);
  }, [theme]);

  const doAct = useCallback(
    (a: Action) => {
      const g = gameRef.current;
      if (!g) return false;
      const r = act(g, a);
      if (!r.ok) {
        showToast(r.reason);
        return false;
      }
      countVisit("teahouse-trail");
      commit(r.state, g);
      if (
        soundRef.current &&
        (a.type === "upgrade" || a.type === "buildLodge" || a.type === "hire" || a.type === "gear")
      ) {
        playSound(themeRef.current.sounds.place, 0.5);
      }
      return true;
    },
    [commit, showToast],
  );

  const start = () => {
    const g = newGame();
    fracRef.current = 0;
    commit(g, null);
    setSelected(0);
    setTab("lodge");
    setModal(null);
    setSpeed(1);
  };

  const startOver = async () => {
    await clearSave(GAME, signedIn);
    gameRef.current = null;
    setGame(null);
    setModal({ kind: "intro" });
  };

  if (loading) {
    return (
      <div className="rounded-[5px] border border-line bg-surface p-8 text-center text-muted">
        Walking up to your teahouse…
      </div>
    );
  }

  const footerRow = game && (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
      <span>
        {signedIn ? (
          "Saved on this device and to your account."
        ) : (
          <>
            Saved on this device.{" "}
            <Link href="/sign-in" className="underline hover:text-fg">
              Log in
            </Link>{" "}
            to keep your lodges on your account too.
          </>
        )}{" "}
        Rupees here are play money only.
      </span>
      <ConfirmButton
        label="Start over"
        confirm="Sure? This wipes your lodges"
        onConfirm={() => void startOver()}
      />
    </div>
  );

  return (
    <StageSplit
      asideWidth="22.5rem"
      top={game && <TopBar game={game} speed={speed} setSpeed={setSpeed} />}
      mainClassName={full ? "flex min-h-0 flex-1 flex-col gap-3" : "min-w-0 space-y-3"}
      aside={
        <>
          {game && (
            <div
              className={`rounded-[5px] border border-line bg-surface ${
                full ? "flex min-h-0 flex-1 flex-col" : ""
              }`}
            >
              <div className="flex shrink-0 border-b border-line text-sm">
                {(["lodge", "porters", "goals", "diary"] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setTab(t)}
                    className={`flex-1 px-2 py-2.5 font-semibold capitalize ${tab === t ? "border-b-2 border-accent text-fg" : "text-muted hover:text-fg"}`}
                  >
                    {t === "lodge"
                      ? "Lodges"
                      : t === "porters"
                        ? `Porters (${game.porters.length})`
                        : t === "goals"
                          ? `Goals ${game.goals.length}/${GOALS.length}`
                          : "Diary"}
                  </button>
                ))}
              </div>
              <div
                className={
                  full ? "min-h-0 flex-1 overflow-y-auto p-3" : "max-h-[560px] overflow-y-auto p-3"
                }
              >
                {tab === "lodge" && (
                  <LodgesTab
                    game={game}
                    selected={selected}
                    setSelected={setSelected}
                    doAct={doAct}
                  />
                )}
                {tab === "porters" && <PortersTab game={game} doAct={doAct} />}
                {tab === "goals" && <GoalsTab game={game} />}
                {tab === "diary" && <DiaryTab game={game} />}
              </div>
            </div>
          )}
          <HowToPlay />
        </>
      }
    >
      <div
        className={
          full
            ? "relative flex min-h-[48dvh] flex-1 flex-col overflow-hidden rounded-[5px] border border-line bg-surface lg:min-h-[240px]"
            : "relative overflow-hidden rounded-[5px] border border-line bg-surface"
        }
      >
        <div
          ref={containerRef}
          className={
            full
              ? "min-h-[48dvh] w-full flex-1 lg:min-h-[240px]"
              : "aspect-[5/4] w-full sm:aspect-[16/10]"
          }
        />
        {game && <NightStrip game={game} />}
        {toast && (
          <div className="absolute inset-x-0 top-3 mx-auto w-fit max-w-[90%] rounded-[4px] bg-surface-2 px-4 py-1.5 text-sm shadow ring-1 ring-line">
            {toast}
          </div>
        )}
        {modal && (
          <div className="absolute inset-0 flex items-center justify-center bg-bg/70 p-4 backdrop-blur-[2px]">
            {modal.kind === "intro" ? (
              <Intro onStart={start} />
            ) : (
              <Away summary={modal.summary} onClose={() => setModal(null)} />
            )}
          </div>
        )}
      </div>
      {footerRow}
    </StageSplit>
  );
}

// ------------------------------------------------------------------ top bar

function TopBar({
  game,
  speed,
  setSpeed,
}: {
  game: GameState;
  speed: number;
  setSpeed: (n: number) => void;
}) {
  const season = seasonOf(game.day);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[5px] border border-line bg-surface px-3 py-2">
      <div className="text-sm">
        <div className="font-semibold">
          {SEASON_INFO[season].name}, day {dayOfSeason(game.day) + 1}
          <span className="font-normal text-muted"> · year {yearOf(game.day)}</span>
        </div>
        <div className="text-muted">
          <WeatherIcon w={game.weather} /> {WEATHER_INFO[game.weather].name}
          <span className="ml-2 text-xs">
            then{" "}
            {game.forecast.map((w, i) => (
              <WeatherIcon key={i} w={w} className="ml-0.5 inline-block size-3.5 align-[-2px]" />
            ))}
          </span>
        </div>
      </div>
      <div className="text-sm">
        <div className="text-xs text-muted">Money</div>
        <div className={`font-bold tabular-nums ${game.cash < 0 ? "text-danger" : ""}`}>
          {rupees(game.cash)}
        </div>
      </div>
      <div className="text-sm">
        <div className="text-xs text-muted">Porter morale</div>
        <Bar value={game.morale} max={100} warn={game.morale < 35} />
      </div>
      <div className="ml-auto flex overflow-hidden rounded-full ring-1 ring-line">
        {SPEEDS.map((s) => (
          <button
            key={s.v}
            aria-label={s.label}
            title={s.label}
            onClick={() => setSpeed(s.v)}
            className={`px-3 py-1.5 text-xs font-semibold ${speed === s.v ? "bg-accent text-accent-fg" : "bg-surface-2 text-muted hover:text-fg"}`}
          >
            {s.icon}
          </button>
        ))}
      </div>
    </div>
  );
}

function NightStrip({ game }: { game: GameState }) {
  const nights = game.lodges.map((l) => l.last).filter(Boolean) as NonNullable<Lodge["last"]>[];
  if (nights.length === 0) return null;
  const guests = nights.reduce((n, r) => n + r.backpackers + r.comfort + r.group, 0);
  const income = nights.reduce((n, r) => n + r.income, 0);
  const away = nights.reduce((n, r) => n + r.turnedAway, 0);
  return (
    <div className="absolute bottom-2 left-2 rounded-lg bg-surface/85 px-2.5 py-1 text-xs ring-1 ring-line backdrop-blur-sm">
      Last night: <b>{guests}</b> guests, <b>{rupees(income)}</b>
      {away > 0 && <span className="text-muted"> · {away} turned away</span>}
      <span className="text-muted"> · {game.trekkersToday} trekkers set off today</span>
    </div>
  );
}

// ------------------------------------------------------------------ lodges

function LodgesTab({
  game,
  selected,
  setSelected,
  doAct,
}: {
  game: GameState;
  selected: number;
  setSelected: (n: number) => void;
  doAct: (a: Action) => boolean;
}) {
  const lodge = game.lodges[selected];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {game.lodges.map((l, i) => (
          <Chip key={i} on={selected === i} onClick={() => setSelected(i)}>
            {STOPS[l.stop].name}
          </Chip>
        ))}
        {game.lodges.length < STOPS.length && (
          <Chip
            on={selected === game.lodges.length}
            onClick={() => setSelected(game.lodges.length)}
          >
            + Next stop
          </Chip>
        )}
      </div>
      {lodge ? (
        <LodgePanel game={game} lodge={lodge} index={selected} doAct={doAct} />
      ) : (
        <BuildPanel game={game} doAct={doAct} />
      )}
    </div>
  );
}

function LodgePanel({
  game,
  lodge,
  index,
  doAct,
}: {
  game: GameState;
  lodge: Lodge;
  index: number;
  doAct: (a: Action) => boolean;
}) {
  const stop = STOPS[lodge.stop];
  const t = stockTarget(lodge);
  const porters = game.porters.filter((p) => p.lodge === index);
  const last = lodge.last;
  return (
    <div className="space-y-3 text-sm">
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-heading text-lg font-bold">{lodge.name}</h3>
          <Stars value={lodge.rating} />
        </div>
        <div className="text-muted">
          {stop.name}, {stop.altitude.toLocaleString("en-US")} m · {beds(lodge)} beds ·{" "}
          {stop.daysUp} day{stop.daysUp > 1 ? "s" : ""} walk from the bazaar
        </div>
      </div>

      {last ? (
        <div className="rounded-lg bg-surface-2 p-2.5">
          <div className="font-semibold">
            Last night: {last.backpackers + last.comfort + last.group} of {beds(lodge)} beds,{" "}
            {rupees(last.income)}
          </div>
          <ul className="mt-1 space-y-0.5 text-xs text-muted">
            <li>
              {last.backpackers} backpacker{last.backpackers === 1 ? "" : "s"}, {last.comfort}{" "}
              comfort trekker{last.comfort === 1 ? "" : "s"}
              {last.group > 0 && `, a group of ${last.group}`}
            </li>
            {last.turnedAway > 0 && (
              <li>{last.turnedAway} more wanted a bed. More rooms would help.</li>
            )}
            {last.coldShowers > 0 && (
              <li>{last.coldShowers} wanted a hot shower and didn&apos;t get one.</li>
            )}
            {last.hungry > 0 && <li className="text-danger">{last.hungry} went to bed hungry.</li>}
            {last.backpackers + last.comfort + last.group > 0 && (
              <li>Guests rated their stay {last.happiness.toFixed(1)} out of 5.</li>
            )}
          </ul>
        </div>
      ) : (
        <div className="rounded-lg bg-surface-2 p-2.5 text-xs text-muted">
          No guests yet. The first trekkers arrive tonight.
        </div>
      )}

      <div className="space-y-1.5">
        <Stock label="Food (rice, lentils, flour)" value={lodge.food} target={t.food} />
        <Stock label="Gas for cooking and showers" value={lodge.fuel} target={t.fuel} />
        <div className="text-xs text-muted">
          {porters.length === 0 ? (
            <span className="text-danger">
              No porter brings supplies here. Assign one on the Porters tab.
            </span>
          ) : (
            <>Supplied by {porters.map((p) => p.name).join(", ")}.</>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <UpgradeRow
          game={game}
          lodge={lodge}
          index={index}
          kind="rooms"
          doAct={doAct}
          now={`${lodge.rooms} rooms`}
          next={lodge.rooms < MAX_ROOMS ? `Add room ${lodge.rooms + 1}` : "Full size"}
        />
        <UpgradeRow
          game={game}
          lodge={lodge}
          index={index}
          kind="kitchen"
          doAct={doAct}
          now={UPGRADES.kitchen.names[lodge.kitchen]}
          next={UPGRADES.kitchen.names[lodge.kitchen + 1]}
        />
        <UpgradeRow
          game={game}
          lodge={lodge}
          index={index}
          kind="shower"
          doAct={doAct}
          now={UPGRADES.shower.names[lodge.shower]}
          next={UPGRADES.shower.names[lodge.shower + 1]}
        />
        <UpgradeRow
          game={game}
          lodge={lodge}
          index={index}
          kind="comfort"
          doAct={doAct}
          now={UPGRADES.comfort.names[lodge.comfort]}
          next={UPGRADES.comfort.names[lodge.comfort + 1]}
        />
      </div>

      <div>
        <div className="mb-1 text-xs text-muted">Prices</div>
        <Segmented<PriceLevel>
          value={lodge.price}
          options={[
            { v: "low", label: "Low", hint: "More backpackers" },
            { v: "fair", label: "Fair" },
            { v: "high", label: "High", hint: "More per guest" },
          ]}
          onChange={(p) => doAct({ type: "price", lodge: index, price: p })}
        />
      </div>
    </div>
  );
}

function UpgradeRow({
  game,
  lodge,
  index,
  kind,
  now,
  next,
  doAct,
}: {
  game: GameState;
  lodge: Lodge;
  index: number;
  kind: UpgradeKind;
  now: string;
  next?: string;
  doAct: (a: Action) => boolean;
}) {
  const cost = upgradeCost(lodge, kind);
  const label =
    kind === "rooms"
      ? "Rooms"
      : kind === "kitchen"
        ? "Menu"
        : kind === "shower"
          ? "Shower"
          : "Comfort";
  return (
    <div className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-1.5">
      <div className="min-w-0 flex-1">
        <div className="text-xs text-muted">{label}</div>
        <div className="truncate">{now}</div>
      </div>
      {cost !== null && next ? (
        <button
          onClick={() => doAct({ type: "upgrade", lodge: index, kind })}
          disabled={game.cash < cost}
          className="shrink-0 rounded-md bg-accent px-2.5 py-1.5 text-left text-xs font-semibold text-accent-fg disabled:opacity-45"
          title={next}
        >
          <div className="max-w-[9.5rem] truncate">{next}</div>
          <div className="font-normal opacity-85">{rupees(cost)}</div>
        </button>
      ) : (
        <span className="text-xs text-muted">Best there is</span>
      )}
    </div>
  );
}

function BuildPanel({ game, doAct }: { game: GameState; doAct: (a: Action) => boolean }) {
  const stopIdx = game.lodges.length;
  const stop = STOPS[stopIdx];
  if (!stop)
    return <p className="text-sm text-muted">You have a lodge at every stop on the trail.</p>;
  return (
    <div className="space-y-2 text-sm">
      <h3 className="font-heading text-lg font-bold">{stop.name}</h3>
      <p className="text-muted">
        {stop.altitude.toLocaleString("en-US")} m, a {stop.daysUp}-day walk up from the bazaar.
        Fewer trekkers get this high, but each one spends more, and a hot shower means a lot up
        here.
      </p>
      {porterNeedsGear(stopIdx) && (
        <p className="rounded-lg bg-surface-2 p-2 text-xs">
          Porters need warm gear to carry this high. You can buy it on the Porters tab.
        </p>
      )}
      <p className="text-xs text-muted">
        A new lodge starts with 2 rooms and a little food. Send a porter with supplies straight
        away.
      </p>
      <button
        onClick={() => doAct({ type: "buildLodge" })}
        disabled={game.cash < stop.lodgeCost}
        className="w-full rounded-lg bg-accent px-3 py-2 font-semibold text-accent-fg disabled:opacity-45"
      >
        Open a lodge here for {rupees(stop.lodgeCost)}
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ porters

function porterStatus(game: GameState, p: Porter): { text: string; warn?: boolean } {
  const where = p.lodge !== null ? STOPS[game.lodges[p.lodge].stop].name : null;
  const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
  switch (p.phase) {
    case "home":
      return { text: `Home for Dashain, back in ${days(p.daysLeft)}` };
    case "up":
      return {
        text: `Carrying ${p.load.food} kg food and ${p.load.fuel} kg gas up to ${where}, ${days(p.daysLeft)} to go`,
      };
    case "down":
      return { text: `Walking back down to the bazaar, ${days(p.daysLeft)}` };
    default: {
      if (p.lodge === null) return { text: "Resting at the bazaar" };
      const blocked = porterBlocked(game, p);
      if (blocked) return { text: blocked, warn: true };
      const load = planLoad(game, p.lodge);
      if (load.food + load.fuel === 0)
        return { text: `Waiting: the store room at ${where} is full` };
      return { text: `At the bazaar, loading up for ${where}` };
    }
  }
}

function PortersTab({ game, doAct }: { game: GameState; doAct: (a: Action) => boolean }) {
  const { policy } = game;
  const needGear = game.porters.filter((p) => !p.gear).length;
  return (
    <div className="space-y-4 text-sm">
      <p className="text-xs text-muted">
        Porters carry everything up the trail. Fair pay, fair loads and warm gear keep them with
        you. Unhappy porters find other work.
      </p>
      <div>
        <div className="mb-1 flex items-center justify-between text-xs text-muted">
          <span>Team morale</span>
          <span>{Math.round(game.morale)} / 100</span>
        </div>
        <Bar value={game.morale} max={100} warn={game.morale < 35} wide />
      </div>

      <div>
        <div className="mb-1 text-xs text-muted">Daily wage per porter</div>
        <Segmented<number>
          value={policy.wage}
          options={WAGES.map((w) => ({ v: w.wage, label: w.name, hint: rupees(w.wage) }))}
          onChange={(v) => doAct({ type: "wage", wage: v })}
        />
      </div>
      <div>
        <div className="mb-1 text-xs text-muted">
          Load per porter (we never ask more than 30 kg)
        </div>
        <Segmented<number>
          value={policy.load}
          options={LOADS.map((l) => ({ v: l, label: `${l} kg` }))}
          onChange={(v) => doAct({ type: "load", load: v })}
        />
      </div>
      <div className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-2">
        <div className="flex-1">
          <div className="font-semibold">Warm gear</div>
          <div className="text-xs text-muted">
            Jackets, boots and sunglasses. Needed above 3,500 m.
          </div>
        </div>
        {policy.gear ? (
          <span className="text-xs font-semibold text-muted">Everyone has it</span>
        ) : (
          <button
            onClick={() => doAct({ type: "gear" })}
            disabled={game.cash < needGear * GEAR_COST}
            className="rounded-md bg-accent px-2.5 py-1.5 text-xs font-semibold text-accent-fg disabled:opacity-45"
          >
            Buy for all, {rupees(needGear * GEAR_COST)}
          </button>
        )}
      </div>
      <label className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-2">
        <input
          type="checkbox"
          checked={policy.dashainBonus}
          onChange={(e) => doAct({ type: "dashainBonus", on: e.target.checked })}
          className="size-4 accent-[var(--k-accent)]"
        />
        <span className="flex-1">
          <span className="font-semibold">Dashain bonus</span>
          <span className="block text-xs text-muted">
            {DASHAIN_BONUS_DAYS} days&apos; pay each when they go home for the festival in autumn.
          </span>
        </span>
      </label>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Your porters</h3>
          <button
            onClick={() => doAct({ type: "hire" })}
            disabled={game.hireable <= 0}
            className="rounded-md bg-accent px-2.5 py-1.5 text-xs font-semibold text-accent-fg disabled:opacity-45"
          >
            Hire ({game.hireable} looking for work)
          </button>
        </div>
        {game.porters.length === 0 && (
          <p className="text-xs text-danger">You have no porters. Nothing reaches your lodges.</p>
        )}
        {game.porters.map((p) => {
          const st = porterStatus(game, p);
          return (
            <div key={p.id} className="rounded-lg border border-line p-2.5">
              <div className="flex items-center gap-2">
                <span className="font-semibold">{p.name}</span>
                <span className="text-xs text-muted">{p.trips} trips</span>
                <select
                  value={p.lodge ?? ""}
                  onChange={(e) =>
                    doAct({
                      type: "assign",
                      porter: p.id,
                      lodge: e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                  disabled={p.phase === "up"}
                  className="ml-auto max-w-[11rem] rounded-md border border-line bg-surface-2 px-1.5 py-1 text-xs disabled:opacity-60"
                  aria-label={`Where ${p.name} carries supplies`}
                >
                  <option value="">Rest</option>
                  {game.lodges.map((l, i) => (
                    <option key={i} value={i}>
                      {STOPS[l.stop].name}
                    </option>
                  ))}
                </select>
              </div>
              <div className={`mt-1 text-xs ${st.warn ? "text-danger" : "text-muted"}`}>
                {st.text}
              </div>
              {p.phase !== "up" && (
                <div className="mt-1 text-right">
                  <ConfirmButton
                    label="Let go"
                    confirm={`Let ${p.name} go with ${SEVERANCE_DAYS} days' pay?`}
                    onConfirm={() => doAct({ type: "letGo", porter: p.id })}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ goals and diary

function GoalsTab({ game }: { game: GameState }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {GOALS.map((g) => {
        const done = game.goals.includes(g.id);
        return (
          <li
            key={g.id}
            className={`flex gap-2 rounded-lg border border-line px-2.5 py-1.5 ${done ? "bg-surface-2" : ""}`}
          >
            <span className={done ? "text-accent" : "text-muted"}>{done ? "✓" : "○"}</span>
            <span>
              <span className="font-semibold">{g.name}</span>
              <span className="block text-xs text-muted">{g.hint}</span>
            </span>
          </li>
        );
      })}
      <li className="pt-2 text-xs text-muted">
        So far: {game.stats.guests.toLocaleString("en-US")} guests, {rupees(game.stats.income)}{" "}
        taken in, {game.stats.porterTrips} porter trips.
      </li>
    </ul>
  );
}

function DiaryTab({ game }: { game: GameState }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {[...game.log].reverse().map((e, i) => (
        <li key={i} className="flex gap-2">
          <span className="w-12 shrink-0 text-xs text-muted">Day {e.day + 1}</span>
          <span
            className={e.tone === "bad" ? "text-danger" : e.tone === "good" ? "" : "text-muted"}
          >
            {e.text}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------------ modals and bits

function Intro({ onStart }: { onStart: () => void }) {
  return (
    <div className="max-w-md rounded-[5px] bg-surface p-5 text-sm shadow-lg ring-1 ring-line">
      <h2 className="font-heading text-xl font-bold">Your teahouse on the trail</h2>
      <p className="mt-2 text-muted">
        You have a two-room teahouse by the river, one porter and {rupees(25_000)}. Trekkers walk
        past every day wanting a bed, a plate of dal bhat and, if you can manage it, a hot shower.
      </p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-muted">
        <li>Add rooms, a better menu and hot water.</li>
        <li>Hire porters to carry food and gas up from the bazaar.</li>
        <li>Open lodges higher up, all the way to the glacier.</li>
        <li>Spring and autumn are busy. Plan for the monsoon and the winter snow.</li>
      </ul>
      <button
        onClick={onStart}
        className="mt-4 w-full rounded-lg bg-accent px-3 py-2 font-semibold text-accent-fg"
      >
        Open the teahouse
      </button>
    </div>
  );
}

function Away({ summary, onClose }: { summary: AwaySummary; onClose: () => void }) {
  return (
    <div className="max-w-sm rounded-[5px] bg-surface p-5 text-sm shadow-lg ring-1 ring-line">
      <h2 className="font-heading text-xl font-bold">While you were away</h2>
      <p className="mt-2 text-muted">
        {summary.days} day{summary.days === 1 ? "" : "s"} passed on the trail. Your lodges hosted{" "}
        {summary.guests} guests and took in {rupees(summary.income)}. After wages and supplies, your
        money changed by {summary.cashChange >= 0 ? "+" : ""}
        {rupees(summary.cashChange)}.
      </p>
      <button
        onClick={onClose}
        className="mt-4 w-full rounded-lg bg-accent px-3 py-2 font-semibold text-accent-fg"
      >
        Back to the trail
      </button>
    </div>
  );
}

function HowToPlay() {
  return (
    <details className="rounded-[5px] border border-line bg-surface p-3 text-sm">
      <summary className="cursor-pointer font-semibold">How to play</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
        <li>
          Each day trekkers set off up the trail. Each night some sleep at your lodges, if you have
          beds free.
        </li>
        <li>
          Guests eat food and you cook with gas. Porters buy both at the bazaar and carry them up.
          Higher lodges are days away, so keep stock.
        </li>
        <li>Solar showers only work on sunny days. Gas showers always work but burn gas.</li>
        <li>
          Guests rate their stay. Good food, hot water and warm rooms bring more of them; high
          prices put backpackers off.
        </li>
        <li>
          Porters won&apos;t carry above 3,500 m without warm gear. They go home for Dashain in
          autumn.
        </li>
        <li>
          Blizzards close the high trail and landslides slow the porters. Stock up before winter and
          the monsoon.
        </li>
        <li>
          Tap a lodge on the mountain to manage it. Time keeps moving while you&apos;re away (one
          day every 5 minutes, up to 10).
        </li>
      </ul>
    </details>
  );
}

function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-[4px] px-3 py-1 text-xs font-semibold ring-1 ring-line ${on ? "bg-accent text-accent-fg" : "bg-surface-2 text-muted hover:text-fg"}`}
    >
      {children}
    </button>
  );
}

function Segmented<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { v: T; label: string; hint?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex overflow-hidden rounded-lg ring-1 ring-line">
      {options.map((o) => (
        <button
          key={String(o.v)}
          onClick={() => onChange(o.v)}
          className={`flex-1 px-2 py-1.5 text-xs ${value === o.v ? "bg-accent font-semibold text-accent-fg" : "bg-surface-2 text-muted hover:text-fg"}`}
        >
          {o.label}
          {o.hint && <span className="block text-[10px] opacity-80">{o.hint}</span>}
        </button>
      ))}
    </div>
  );
}

function Bar({
  value,
  max,
  warn,
  wide,
}: {
  value: number;
  max: number;
  warn?: boolean;
  wide?: boolean;
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div
      className={`h-2 overflow-hidden rounded-full bg-surface-2 ring-1 ring-line ${wide ? "w-full" : "w-24"}`}
    >
      <div className={`h-full ${warn ? "bg-danger" : "bg-accent"}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function Stock({ label, value, target }: { label: string; value: number; target: number }) {
  const low = value < target * 0.3;
  return (
    <div>
      <div className="flex justify-between text-xs">
        <span className="text-muted">{label}</span>
        <span className={low ? "font-semibold text-danger" : "text-muted"}>
          {Math.round(value)} kg
        </span>
      </div>
      <Bar value={value} max={target * 2} warn={low} wide />
    </div>
  );
}

function Stars({ value }: { value: number }) {
  const full = Math.round(value * 2) / 2;
  return (
    <span
      className="whitespace-nowrap text-sm"
      aria-label={`${value.toFixed(1)} stars`}
      title={`${value.toFixed(1)} of 5`}
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className={
            i <= full
              ? "text-accent"
              : i - 0.5 === full
                ? "text-accent opacity-60"
                : "text-muted opacity-40"
          }
        >
          ★
        </span>
      ))}
      <span className="ml-1 text-xs text-muted">{value.toFixed(1)}</span>
    </span>
  );
}

function ConfirmButton({
  label,
  confirm,
  onConfirm,
}: {
  label: string;
  confirm: string;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const t = window.setTimeout(() => setAsking(false), 4000);
    return () => window.clearTimeout(t);
  }, [asking]);
  return asking ? (
    <span className="inline-flex items-center gap-2 text-xs">
      <span className="text-muted">{confirm}</span>
      <button
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
        className="rounded-md bg-danger px-2 py-1 font-semibold text-white"
      >
        Yes
      </button>
      <button
        onClick={() => setAsking(false)}
        className="rounded-md px-2 py-1 text-muted ring-1 ring-line"
      >
        No
      </button>
    </span>
  ) : (
    <button
      onClick={() => setAsking(true)}
      className="rounded-md px-2 py-1 text-xs text-muted ring-1 ring-line hover:text-fg"
    >
      {label}
    </button>
  );
}
