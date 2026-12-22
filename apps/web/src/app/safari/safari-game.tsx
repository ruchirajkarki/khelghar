"use client";

import {
  CameraRoll,
  clampShot,
  DEFAULT_RULES,
  dailyNumber,
  dailySeed,
  describePhoto,
  FILM_CHOICES,
  getSpecies,
  LENGTH_CHOICES,
  makeTrail,
  nepalDateKey,
  type Photo,
  RARITY_LABEL,
  type Shot,
  SPECIES,
  scoreAlbum,
  TRAIL_CHOICES,
  type Trail,
  type TripRules,
  type TripView,
  VIEW_H,
  VIEW_W,
} from "@khelghar/safari";
/**
 * Chitwan Safari: ride through the jungle, photograph the animals.
 *
 * - Solo: today's safari (same trail for everyone, by the Kathmandu date)
 *   or a free ride on a new trail. Runs in the browser, no server.
 * - With friends (room code) or quick play: everyone rides the same trail
 *   at the same time and compares albums at the end. The server judges
 *   every photo with the same rules as the browser.
 *
 * Tap or click where you want the photo (or aim with the mouse or arrow
 * keys and press Space).
 */
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { StageFit, StageSplit, useGameStage } from "@/components/game-stage";
import { ChoiceRow, PlayModes } from "@/components/lobby/play-modes";
import { lobbyUi as ui } from "@/components/lobby/ui";
import { WaitingRoom } from "@/components/lobby/waiting-room";
import { TableTalk } from "@/components/talk/table-talk";
import { useTheme } from "@/components/theme/theme-provider";
import { countPlay } from "@/lib/count-play";
import type { JoinRequest } from "@/lib/game-server";
import { playSound } from "@/lib/sound";
import type { JungleView, ViewFrame } from "./jungle-view";
import { GREAT, SHUTTER } from "./look";
import { loadProgress, type SafariProgress, saveProgress } from "./progress";
import { useSafariRoom } from "./use-safari-room";

const COUNTDOWN_MS = 3000;

type ViewRef = RefObject<JungleView | null>;

export function SafariGame() {
  const [solo, setSolo] = useState<{ daily: boolean } | null>(null);
  const [soloDaily, setSoloDaily] = useState(true);
  const [rules, setRules] = useState<TripRules>(DEFAULT_RULES);
  const [progress, setProgress] = useState<SafariProgress>(() => loadProgress());
  const [today] = useState(() => nepalDateKey());

  const online = useOnline();
  const { conn } = online.room;

  if (conn.status === "in-room" && online.room.trip) return <OnlineSafari online={online} />;

  if (solo) {
    return (
      <SoloSafari
        daily={solo.daily}
        today={today}
        onDone={setProgress}
        onBack={() => setSolo(null)}
      />
    );
  }

  const todayBest = progress.daily[today];
  return (
    <div className="space-y-4">
      <PlayModes
        busy={conn.status === "connecting"}
        error={conn.status === "error" ? conn.message : null}
        onEnter={(req: JoinRequest, name) => {
          if (req.mode === "solo") setSolo({ daily: soloDaily });
          else void online.room.enter(req, name, rules);
        }}
        soloText="Just you and the jungle. Today's safari is the same trail for everyone in Nepal."
        quickText="Ride with whoever is online. If nobody joins within 20 seconds, bot photographers fill the jeep."
        soloOptions={
          <div className="space-y-2">
            <ChoiceRow
              label="Trail"
              value={soloDaily ? "daily" : "free"}
              choices={[
                { id: "daily", label: `Today's safari #${dailyNumber(today)}` },
                { id: "free", label: "Free ride" },
              ]}
              onChange={(v) => setSoloDaily(v === "daily")}
            />
            {todayBest && (
              <p className="text-sm text-muted">
                Your best today: {todayBest.score} points, {todayBest.species} animals.
              </p>
            )}
          </div>
        }
        friendsOptions={<RulesPicker rules={rules} onChange={setRules} />}
      />
      <div className="mx-auto max-w-5xl space-y-4">
        <HowToPlay />
        {progress.spotted.length > 0 && (
          <p className="text-sm text-muted">
            Animals you have photographed: {progress.spotted.length} of {SPECIES.length}.
          </p>
        )}
      </div>
    </div>
  );
}

function RulesPicker({ rules, onChange }: { rules: TripRules; onChange: (r: TripRules) => void }) {
  return (
    <div className="space-y-3">
      <ChoiceRow
        label="Ride"
        value={rules.length}
        choices={LENGTH_CHOICES}
        onChange={(length) => onChange({ ...rules, length })}
      />
      <ChoiceRow
        label="Film"
        value={rules.film}
        choices={FILM_CHOICES}
        onChange={(film) => onChange({ ...rules, film })}
      />
      <ChoiceRow
        label="Trail"
        value={rules.trail}
        choices={TRAIL_CHOICES}
        onChange={(trail) => onChange({ ...rules, trail })}
      />
    </div>
  );
}

function HowToPlay() {
  return (
    <details className={`${ui.panel} text-sm text-fg`}>
      <summary className="cursor-pointer font-semibold">How to play</summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5">
        <li>
          Your jeep rolls through Chitwan National Park. Animals step out of the grass, sit in the
          trees and bask by the river.
        </li>
        <li>
          Tap or click where you want the photo. On a computer you can also aim with the mouse or
          the arrow keys and press Space.
        </li>
        <li>
          The frame turns green when an animal is in it. At least half the animal must be in the
          photo.
        </li>
        <li>
          Each animal has a moment worth catching: the rhino lifts its head, the peacock fans its
          tail. Catch it for full points.
        </li>
        <li>
          Rarer animals score more: common 100, uncommon 250, rare 500, a tiger 1000. Film is
          limited.
        </li>
        <li>
          Your album score is your best photo of each different animal, added up. Variety wins.
        </li>
      </ul>
    </details>
  );
}

// ---- the ride (shared by solo and online) --------------------------------

/** performance.now(), refreshed every ms while on. */
function useNow(ms: number, on: boolean) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(performance.now()), ms);
    return () => clearInterval(t);
  }, [ms, on]);
  return now;
}

interface RideProps {
  trail: Trail | null;
  /** performance.now() of t = 0, or null when no ride is on. */
  startAt: number | null;
  canShoot: boolean;
  onShot: (shot: Shot) => void;
  viewRef: ViewRef;
  overlay?: ReactNode;
}

function RideStage({ trail, startAt, canShoot, onShot, viewRef, overlay }: RideProps) {
  const { theme } = useTheme();
  const boxRef = useRef<HTMLDivElement | null>(null);
  const aim = useRef<{ x: number; y: number }>({ x: VIEW_W / 2, y: VIEW_H / 2 });
  const showAim = useRef(false);
  const props = useRef({ trail, startAt, canShoot, onShot });
  useEffect(() => {
    props.current = { trail, startAt, canShoot, onShot };
  });
  const themeRef = useRef(theme);

  useEffect(() => {
    let view: JungleView | null = null;
    let disposed = false;
    const frame = (): ViewFrame => {
      const p = props.current;
      const t = p.startAt === null ? null : performance.now() - p.startAt;
      return {
        t: t !== null && t >= 0 ? t : null,
        trail: p.trail,
        aim: p.canShoot && showAim.current ? aim.current : null,
      };
    };
    import("./jungle-view").then(({ JungleView }) => {
      if (disposed || !boxRef.current) return;
      view = new JungleView(themeRef.current, frame);
      viewRef.current = view;
      void view.mount(boxRef.current);
    });
    return () => {
      disposed = true;
      view?.destroy();
      viewRef.current = null;
    };
  }, [viewRef]);

  useEffect(() => {
    themeRef.current = theme;
    viewRef.current?.setTheme(theme);
  }, [theme, viewRef]);

  const toScene = (e: { clientX: number; clientY: number }) => {
    const r = boxRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * VIEW_W,
      y: ((e.clientY - r.top) / r.height) * VIEW_H,
    };
  };

  const shoot = useCallback(() => {
    const p = props.current;
    if (!p.canShoot || p.startAt === null) return;
    const t = performance.now() - p.startAt;
    if (t < 0) return;
    p.onShot(clampShot({ t, ...aim.current }));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!props.current.canShoot) return;
      const target = e.target as HTMLElement | null;
      if (target && /input|textarea|select|button/i.test(target.tagName)) return;
      const move: Record<string, [number, number]> = {
        ArrowLeft: [-40, 0],
        ArrowRight: [40, 0],
        ArrowUp: [0, -40],
        ArrowDown: [0, 40],
      };
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        showAim.current = true;
        shoot();
      } else if (move[e.key]) {
        e.preventDefault();
        showAim.current = true;
        const [dx, dy] = move[e.key];
        aim.current = clampShot({ t: 0, x: aim.current.x + dx, y: aim.current.y + dy });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shoot]);

  return (
    <StageFit
      ratio={VIEW_W / VIEW_H}
      reserve="11rem"
      normalClassName="relative mx-auto w-full overflow-hidden rounded-md ring-1 ring-line"
      className="relative overflow-hidden rounded-md ring-1 ring-line"
    >
      <div
        ref={boxRef}
        className="aspect-[5/3] w-full cursor-crosshair touch-none select-none bg-surface"
        role="application"
        aria-label="The jungle, seen from the jeep. Tap to take a photo."
        onPointerMove={(e) => {
          if (e.pointerType === "mouse") {
            showAim.current = true;
            aim.current = toScene(e);
          }
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") showAim.current = false;
        }}
        onPointerDown={(e) => {
          e.preventDefault();
          showAim.current = true;
          aim.current = toScene(e);
          shoot();
        }}
      />
      {overlay && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center p-4">
          {overlay}
        </div>
      )}
      <p className="hidden p-2 text-center text-xs text-muted portrait:block sm:portrait:hidden">
        Turn your phone sideways for a bigger jungle.
      </p>
    </StageFit>
  );
}

function Hud({
  timeLeft,
  film,
  score,
  toast,
}: {
  timeLeft: number;
  film: number;
  score: number;
  toast: string | null;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
      <span className="font-semibold tabular-nums">
        ⏱ {Math.max(0, Math.ceil(timeLeft / 1000))} s
      </span>
      <span className="font-semibold tabular-nums">{film} shots left</span>
      <span className="font-semibold tabular-nums">Album {score}</span>
      <span className="min-h-5 text-muted" aria-live="polite">
        {toast}
      </span>
    </div>
  );
}

function BigText({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-md bg-bg/75 px-5 py-3 text-center font-heading text-2xl font-bold text-fg sm:text-4xl">
      {children}
    </p>
  );
}

function toastFor(p: Photo) {
  if (!p.species) return "Missed: just grass and trees.";
  const sp = getSpecies(p.species);
  return `${sp.name} ${"★".repeat(p.stars)} +${p.score}${p.greatMoment ? `, ${sp.pose}!` : ""}`;
}

function useShutter() {
  const { soundOn } = useTheme();
  return useCallback(
    (p: Photo) => {
      if (!soundOn) return;
      playSound(SHUTTER, 0.8);
      if (p.greatMoment) playSound(GREAT, 0.8);
    },
    [soundOn],
  );
}

// ---- solo ------------------------------------------------------------------

function SoloSafari(props: {
  daily: boolean;
  today: string;
  onDone: (p: SafariProgress) => void;
  onBack: () => void;
}) {
  const [ride, setRide] = useState(0);
  return <SoloRide key={ride} {...props} onAgain={() => setRide((r) => r + 1)} />;
}

function SoloRide({
  daily,
  today,
  onDone,
  onBack,
  onAgain,
}: {
  daily: boolean;
  today: string;
  onDone: (p: SafariProgress) => void;
  onBack: () => void;
  onAgain: () => void;
}) {
  const [trail] = useState(() =>
    makeTrail(
      daily ? dailySeed(today) : `free:${Date.now().toString(36)}`,
      DEFAULT_RULES.length * 1000,
    ),
  );
  const [roll] = useState(() => new CameraRoll(trail, DEFAULT_RULES.film));
  const [startAt] = useState(() => performance.now() + COUNTDOWN_MS);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ best: number; isNew: boolean } | null>(null);
  const viewRef = useRef<JungleView | null>(null);
  const shutter = useShutter();
  const now = useNow(200, saved === null);
  const t = now - startAt;
  const phase = t < 0 ? "countdown" : saved === null ? "running" : "album";

  // When the ride ends, keep your best on this device.
  useEffect(() => {
    const wait = startAt + trail.lengthMs - performance.now();
    const timer = setTimeout(
      () => {
        countPlay("safari");
        const album = roll.album();
        const p = loadProgress();
        let best: number;
        let isNew: boolean;
        if (daily) {
          const prev = p.daily[today];
          isNew = !prev || album.total > prev.score;
          if (isNew) p.daily[today] = { score: album.total, species: album.species };
          best = p.daily[today].score;
        } else {
          isNew = album.total > p.bestFree;
          p.bestFree = Math.max(p.bestFree, album.total);
          best = p.bestFree;
        }
        p.spotted = [...new Set([...p.spotted, ...album.best.map((b) => b.species!)])];
        saveProgress(p);
        onDone(p);
        setSaved({ best, isNew: isNew && album.total > 0 });
      },
      Math.max(0, wait),
    );
    return () => clearTimeout(timer);
  }, [startAt, trail, roll, daily, today, onDone]);

  const onShot = useCallback(
    (shot: Shot) => {
      if (shot.t > trail.lengthMs) return;
      const photo = roll.take(shot);
      if (!photo) {
        setToast(roll.left <= 0 ? "Out of film." : null);
        return;
      }
      viewRef.current?.flash();
      shutter(photo);
      setToast(toastFor(photo));
      setPhotos([...roll.photos]);
    },
    [roll, shutter, trail.lengthMs],
  );

  const { full } = useGameStage();
  const album = scoreAlbum(photos);
  const tigerMissed =
    trail.sightings.some((s) => s.species === "tiger") &&
    !album.best.some((b) => b.species === "tiger");
  return (
    <div className={full ? "flex min-h-0 flex-1 flex-col gap-3" : "space-y-4"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          {daily ? `Today's safari #${dailyNumber(today)}` : "Free ride"}
        </p>
        <Hud
          timeLeft={phase === "album" ? 0 : trail.lengthMs - Math.max(0, t)}
          film={DEFAULT_RULES.film - photos.length}
          score={album.total}
          toast={phase === "album" ? null : toast}
        />
      </div>
      <RideStage
        trail={trail}
        startAt={phase === "album" ? null : startAt}
        canShoot={phase === "running"}
        onShot={onShot}
        viewRef={viewRef}
        overlay={
          phase === "countdown" ? (
            <BigText>The jeep leaves in {Math.ceil(-t / 1000)}…</BigText>
          ) : phase === "running" && photos.length >= DEFAULT_RULES.film ? (
            <BigText>Out of film. Enjoy the view.</BigText>
          ) : phase === "album" ? (
            <BigText>Back at the lodge</BigText>
          ) : null
        }
      />
      {phase === "album" && saved && (
        <div className="space-y-4">
          <div className={`${ui.panel} flex flex-wrap items-center justify-between gap-3`}>
            <div>
              <p className="font-heading text-2xl font-bold">
                {album.total} points, {album.species} {album.species === 1 ? "animal" : "animals"}
              </p>
              <p className="text-sm text-muted">
                {saved.isNew ? "A new best! " : ""}
                {daily ? `Your best today: ${saved.best}.` : `Your best free ride: ${saved.best}.`}
                {tigerMissed && " A tiger crossed this trail. Did you spot it?"}
              </p>
            </div>
            <div className="flex gap-2">
              <button className={ui.button} onClick={onAgain}>
                {daily ? "Ride again" : "New trail"}
              </button>
              <button className={ui.quietButton} onClick={onBack}>
                Back
              </button>
            </div>
          </div>
          <Album title="Your album" photos={photos} trail={trail} viewRef={viewRef} />
        </div>
      )}
    </div>
  );
}

// ---- album -------------------------------------------------------------------

function Album({
  title,
  photos,
  trail,
  viewRef,
}: {
  title: string;
  photos: Photo[];
  trail: Trail;
  viewRef: ViewRef;
}) {
  const best = scoreAlbum(photos).best;
  const bestSet = new Set(best);
  const rest = photos.filter((p) => !bestSet.has(p));
  return (
    <section className="space-y-3">
      <h2 className="font-heading text-lg font-semibold">{title}</h2>
      {best.length === 0 && <p className="text-sm text-muted">No animals in this album.</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {best.map((p) => (
          <PhotoCard
            key={`${p.t}:${p.x}:${p.y}`}
            photo={p}
            trail={trail}
            viewRef={viewRef}
            counts
          />
        ))}
      </div>
      {rest.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-muted">
            The other {rest.length} {rest.length === 1 ? "photo" : "photos"}
          </summary>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {rest.map((p) => (
              <PhotoCard key={`${p.t}:${p.x}:${p.y}`} photo={p} trail={trail} viewRef={viewRef} />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

const photoCache = new Map<string, string>();

function PhotoCard({
  photo,
  trail,
  viewRef,
  counts,
}: {
  photo: Photo;
  trail: Trail;
  viewRef: ViewRef;
  counts?: boolean;
}) {
  const key = `${trail.seed}:${photo.t}:${photo.x}:${photo.y}`;
  const [src, setSrc] = useState<string | null>(() => photoCache.get(key) ?? null);
  useEffect(() => {
    if (photoCache.has(key)) return;
    let gone = false;
    let tries = 0;
    const tryNow = () => {
      if (gone) return;
      const view = viewRef.current;
      if (!view) {
        if (tries++ < 30) setTimeout(tryNow, 150);
        return;
      }
      void view.photo(trail, photo).then((url) => {
        if (!url) return;
        photoCache.set(key, url);
        if (!gone) setSrc(url);
      });
    };
    tryNow();
    return () => {
      gone = true;
    };
  }, [key, trail, photo, viewRef]);

  const sp = photo.species ? getSpecies(photo.species) : null;
  return (
    <figure className="overflow-hidden rounded-[5px] bg-surface ring-1 ring-line">
      <div className="aspect-[13/9] w-full bg-surface-2">
        {src && (
          // eslint-disable-next-line @next/next/no-img-element -- a photo drawn in the browser
          <img src={src} alt={describePhoto(photo)} className="h-full w-full object-cover" />
        )}
      </div>
      <figcaption className="space-y-0.5 p-2 text-xs">
        {sp ? (
          <>
            <p className="font-semibold text-fg">
              {sp.name} {sp.nepali && <span className="font-normal text-muted">{sp.nepali}</span>}
            </p>
            <p className="text-muted">
              {"★".repeat(photo.stars)} {photo.score} · {RARITY_LABEL[sp.rarity]}
              {photo.greatMoment && ` · ${sp.pose}`}
            </p>
            {counts && <p className="text-muted">{sp.fact}</p>}
          </>
        ) : (
          <p className="text-muted">Just grass and trees</p>
        )}
      </figcaption>
    </figure>
  );
}

// ---- online --------------------------------------------------------------------

function useOnline() {
  /** performance.now() of t = 0 for the current ride. */
  const t0 = useRef<number | null>(null);
  const [startAt, setStartAt] = useState<number | null>(null);
  const tripNo = useRef(0);
  const onTrip = useCallback((v: TripView, receivedAt: number) => {
    if ((v.phase === "countdown" || v.phase === "running") && v.startsInMs !== undefined) {
      const guess = receivedAt + v.startsInMs;
      // Keep the clock steady: only move it on a new trip or a big jump.
      if (tripNo.current !== v.trip || t0.current === null || Math.abs(guess - t0.current) > 250) {
        t0.current = guess;
        setStartAt(guess);
      }
      tripNo.current = v.trip;
    } else if (v.phase === "lobby") {
      t0.current = null;
      setStartAt(null);
    }
  }, []);
  const room = useSafariRoom(onTrip);
  return { room, startAt };
}

function OnlineSafari({ online }: { online: ReturnType<typeof useOnline> }) {
  const { room, startAt } = online;
  const trip = room.trip!;
  const lobby = room.lobby;
  const me = trip.players.find((p) => p.isYou);
  const isHost = !!me?.isHost;
  const trail = useMemo(
    () => (trip.seed ? makeTrail(trip.seed, trip.lengthMs) : null),
    [trip.seed, trip.lengthMs],
  );
  const tripNo = trip.trip;
  const film = trip.rules.film;
  // A local roll for instant feedback; the server's judging is what counts.
  const roll = useMemo(
    () => (trail && tripNo > 0 ? new CameraRoll(trail, film) : null),
    [trail, tripNo, film],
  );
  const [toast, setToast] = useState<string | null>(null);
  const viewRef = useRef<JungleView | null>(null);
  const shutter = useShutter();
  const riding = trip.phase === "countdown" || trip.phase === "running";
  const now = useNow(200, riding);
  const t = riding && startAt !== null ? now - startAt : null;

  useEffect(() => {
    if (!room.notice) return;
    const timer = setTimeout(room.clearNotice, 3000);
    return () => clearTimeout(timer);
  }, [room.notice, room.clearNotice]);

  const send = room.send;
  const canRide = !!me?.riding;
  const onShot = useCallback(
    (shot: Shot) => {
      if (!roll || !canRide) return;
      const photo = roll.take(shot);
      if (!photo) {
        setToast(roll.left <= 0 ? "Out of film." : null);
        return;
      }
      send("shot", { t: shot.t, x: shot.x, y: shot.y });
      viewRef.current?.flash();
      shutter(photo);
      setToast(toastFor(photo));
    },
    [roll, canRide, send, shutter],
  );

  const { full } = useGameStage();
  const waiting = trip.phase === "lobby";
  const serverScore = scoreAlbum(trip.yourPhotos).total;
  const filmLeft = film - trip.yourPhotos.length;
  const banners = (
    <>
      {room.conn.status === "in-room" && room.conn.dropped && (
        <p className={ui.error}>Connection lost. Getting your seat back…</p>
      )}
      {room.notice && <p className={ui.error}>{room.notice}</p>}
    </>
  );

  return (
    <StageSplit
      asideWidth="18rem"
      top={
        (room.conn.status === "in-room" && room.conn.dropped) || room.notice ? banners : undefined
      }
      mainClassName={full ? "flex min-h-0 flex-1 flex-col gap-3" : "space-y-4"}
      aside={
        <>
          <Scoreboard trip={trip} />
          <TableTalk
            lines={room.talk.lines}
            meId={room.talk.meId}
            onSay={room.talk.say}
            voice={room.voice}
            onReport={room.report}
          />
          <button className={`${ui.quietButton} w-full`} onClick={room.leave}>
            Leave the jeep
          </button>
        </>
      }
    >
      {waiting && lobby && (lobby.mode === "quick" || isHost) && (
        <WaitingRoom lobby={lobby} gameName="Chitwan Safari" onStartWithBots={room.startWithBots} />
      )}
      {waiting && lobby?.mode !== "quick" && (
        <div className={`${ui.panel} space-y-3`}>
          {isHost ? (
            <>
              <RulesPicker rules={trip.rules} onChange={(r) => send("setRules", { rules: r })} />
              <button className={ui.button} onClick={() => send("start", {})}>
                Start the safari
              </button>
            </>
          ) : (
            <>
              <p className="text-sm text-muted">{rulesText(trip.rules)}</p>
              <p>Waiting for the host to start the safari…</p>
            </>
          )}
        </div>
      )}

      {!waiting && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">Safari {trip.trip}</p>
            <Hud
              timeLeft={t === null ? 0 : trip.lengthMs - Math.max(0, t)}
              film={Math.max(0, filmLeft)}
              score={serverScore}
              toast={toast}
            />
          </div>
          <RideStage
            trail={trail}
            startAt={riding ? startAt : null}
            canShoot={trip.phase === "running" && canRide && t !== null && t <= trip.lengthMs}
            onShot={onShot}
            viewRef={viewRef}
            overlay={
              trip.phase === "countdown" && t !== null && t < 0 ? (
                <BigText>The jeep leaves in {Math.ceil(-t / 1000)}…</BigText>
              ) : riding && !canRide ? (
                <BigText>You&apos;ll ride on the next safari</BigText>
              ) : riding && t !== null && t > trip.lengthMs ? (
                <BigText>Developing the photos…</BigText>
              ) : null
            }
          />
        </>
      )}

      {trip.phase === "results" && trail && (
        <Results
          trip={trip}
          trail={trail}
          viewRef={viewRef}
          isHost={isHost}
          onAgain={() => send("start", {})}
        />
      )}
    </StageSplit>
  );
}

function rulesText(r: TripRules) {
  const len = LENGTH_CHOICES.find((c) => c.id === r.length)?.label ?? "";
  const trail = r.trail === "daily" ? "today's safari" : "a new trail";
  return `Rules: ${len} ride, ${r.film} shots of film, ${trail}.`;
}

function Scoreboard({ trip }: { trip: TripView }) {
  return (
    <div className={`${ui.panel} space-y-2`}>
      <p className={ui.label}>In the jeep</p>
      <ul className="space-y-1.5 text-sm">
        {trip.players.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-2">
            <span className={p.connected ? "" : "text-muted"}>
              {p.place ? `${p.place}. ` : ""}
              {p.name}
              {p.isYou && " (you)"}
              {p.isBot && " · bot"}
              {p.isHost && " · host"}
            </span>
            {trip.phase !== "lobby" && (
              <span className="tabular-nums text-muted">
                {p.score} · {p.shotsTaken} shots
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Results({
  trip,
  trail,
  viewRef,
  isHost,
  onAgain,
}: {
  trip: TripView;
  trail: Trail;
  viewRef: ViewRef;
  isHost: boolean;
  onAgain: () => void;
}) {
  const winner = trip.players.find((p) => p.place === 1);
  const [open, setOpen] = useState<string | null>(
    () => trip.players.find((p) => p.isYou)?.id ?? null,
  );
  return (
    <div className="space-y-4">
      <div className={`${ui.panel} flex flex-wrap items-center justify-between gap-3`}>
        <p className="font-heading text-2xl font-bold">
          {winner
            ? `${winner.isYou ? "You have" : `${winner.name} has`} the best album: ${winner.score}`
            : "Safari over"}
        </p>
        {isHost ? (
          <button className={ui.button} onClick={onAgain}>
            Another safari
          </button>
        ) : (
          <p className="text-sm text-muted">The host can start another safari.</p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {trip.players
          .filter((p) => p.photos)
          .map((p) => (
            <button key={p.id} className={ui.chip(open === p.id)} onClick={() => setOpen(p.id)}>
              {p.place}. {p.isYou ? "You" : p.name} · {p.score}
            </button>
          ))}
      </div>
      {trip.players
        .filter((p) => p.id === open && p.photos)
        .map((p) => (
          <Album
            key={p.id}
            title={p.isYou ? "Your album" : `${p.name}'s album`}
            photos={p.photos!}
            trail={trail}
            viewRef={viewRef}
          />
        ))}
    </div>
  );
}
