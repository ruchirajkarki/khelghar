"use client";

import {
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  DEFAULT_GRADE,
  fmtTime,
  GRADE_INFO,
  GRADES,
  type Grade,
  GUIDE_WORDS,
  type Medal,
  makeCourse,
  type SideCall,
  type Snap,
  sectionAt,
  sideOf,
  type TableView,
} from "@khelghar/rafting";
import type { Theme } from "@khelghar/themes";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ChoiceRow, PlayModes } from "@/components/lobby/play-modes";
import { lobbyUi } from "@/components/lobby/ui";
import { WaitingRoom } from "@/components/lobby/waiting-room";
import { useTheme } from "@/components/theme/theme-provider";
import { VoiceChat } from "@/components/voice/voice-chat";
import type { JoinRequest } from "@/lib/game-server";
import { playSound } from "@/lib/sound";
import { css, raftLook, SOUNDS } from "./look";
import type { RiverView } from "./river-view";
import type { SnapStore } from "./snap-store";
import { useRaftTable } from "./use-raft-table";

type Send = <K extends keyof ClientMessages>(type: K, payload: ClientMessages[K]) => void;

const ui = {
  panel: lobbyUi.panel,
  button: lobbyUi.button,
  quietButton: lobbyUi.quietButton,
  input: lobbyUi.input,
  chip: (on: boolean) =>
    `rounded-[4px] px-4 py-1.5 text-sm font-semibold ring-1 transition ${
      on
        ? "bg-accent text-accent-fg ring-accent"
        : "bg-surface text-fg ring-line hover:ring-accent/60"
    }`,
  label: lobbyUi.label,
  notice: "rounded-[5px] bg-surface-2 px-4 py-2 text-sm text-fg ring-1 ring-accent/50",
  error: lobbyUi.error,
};

const SEAT_NAMES = ["Front left", "Front right", "Back left", "Back right"];

export function RaftingGame() {
  const t = useRaftTable();
  const { conn, table, notice, clearNotice } = t;

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(clearNotice, 3000);
    return () => clearTimeout(id);
  }, [notice, clearNotice]);

  if (conn.status === "in-room" && table) {
    const online = conn.mode === "online";
    const quickWait = table.phase === "lobby" && t.lobby && t.lobby.mode !== "private";
    return (
      <div className="space-y-4">
        {notice && <p className={ui.notice}>{notice}</p>}
        {conn.dropped && (
          <p className={ui.notice}>Connection lost. Getting you back in the raft…</p>
        )}
        {quickWait ? (
          <WaitingRoom
            lobby={t.lobby!}
            gameName="Trishuli Rafting"
            onStartWithBots={t.startWithBots}
          />
        ) : table.phase === "lobby" ? (
          <Lobby table={table} online={online} send={t.send} leave={t.leave} />
        ) : (
          <Run table={table} store={t.store} send={t.send} leave={t.leave} online={online} />
        )}
        {online && (
          <div className="grid gap-4 md:grid-cols-2">
            <VoiceChat grant={t.voice} onReport={t.report} />
            <Chat lines={t.chat} send={t.send} />
          </div>
        )}
        {quickWait && (
          <button className={ui.quietButton} onClick={t.leave}>
            Leave
          </button>
        )}
      </div>
    );
  }
  return (
    <Entry
      busy={conn.status === "connecting"}
      error={conn.status === "error" ? conn.message : null}
      onEnter={t.enter}
    />
  );
}

// ---- before the river ----------------------------------------------------------

function GradePicker({
  grade,
  onPick,
  disabled,
}: {
  grade: Grade;
  onPick: (g: Grade) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-2">
      <p className={ui.label}>River grade</p>
      <div className="flex flex-wrap gap-2">
        {GRADES.map((g) => (
          <button
            key={g}
            type="button"
            className={ui.chip(g === grade)}
            disabled={disabled}
            onClick={() => onPick(g)}
          >
            {GRADE_INFO[g].label}
          </button>
        ))}
      </div>
      <p className="text-sm text-muted">{GRADE_INFO[grade].blurb}</p>
    </div>
  );
}

function Entry({
  busy,
  error,
  onEnter,
}: {
  busy: boolean;
  error: string | null;
  onEnter: (req: JoinRequest, name: string, grade: Grade) => void;
}) {
  const [grade, setGrade] = useState<Grade>(DEFAULT_GRADE);
  const gradeRow = (
    <div className="space-y-1">
      <ChoiceRow
        label="River grade"
        value={grade}
        choices={GRADES.map((g) => ({ id: g, label: GRADE_INFO[g].label }))}
        onChange={setGrade}
      />
      <p className="text-sm text-muted">{GRADE_INFO[grade].blurb}</p>
    </div>
  );
  return (
    <div className="space-y-4">
      <PlayModes
        busy={busy}
        error={error}
        onEnter={(req, name) => onEnter(req, name, grade)}
        soloOptions={gradeRow}
        friendsOptions={gradeRow}
        soloText="You and 3 bot paddlers. No waiting."
        quickText="Share a raft with other players. Bots paddle any empty seat."
      />
      <HowToPlay />
    </div>
  );
}

function HowToPlay() {
  return (
    <div className={`${ui.panel} space-y-2 text-sm`}>
      <p className={ui.label}>How to paddle</p>
      <ul className="list-disc space-y-1 pl-5 text-muted">
        <li>
          <b className="text-fg">Forward</b> (Space, W or ↑) pushes the raft, and turns it away from
          your side.
        </li>
        <li>
          <b className="text-fg">Back</b> (S or ↓) slows it, and turns it toward your side.
        </li>
        <li>
          Paddle at the same moment as the other side for an in-sync stroke: it goes straight and
          harder.
        </li>
        <li>
          Hit holes and big waves straight and fast. Paddling keeps you braced, so you stay in the
          boat.
        </li>
        <li>
          Someone in the water? Get close and <b className="text-fg">Pull in</b> (E). In the water
          yourself, paddle to swim back.
        </li>
        <li>The guide calls what to do. Bots listen; you can too.</li>
      </ul>
    </div>
  );
}

function Lobby({
  table,
  online,
  send,
  leave,
}: {
  table: TableView;
  online: boolean;
  send: Send;
  leave: () => void;
}) {
  const me = table.mySeat;
  const isHost = me !== null && table.seats[me]?.isHost;
  const [copied, setCopied] = useState(false);
  return (
    <div className={`${ui.panel} space-y-4`}>
      {online && (
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <p className={ui.label}>Raft code</p>
            <p className="font-heading text-3xl font-bold tracking-[0.3em]">{table.code}</p>
          </div>
          <button
            className={ui.quietButton}
            onClick={() => {
              void navigator.clipboard?.writeText(table.code);
              setCopied(true);
            }}
          >
            {copied ? "Copied" : "Copy code"}
          </button>
          <p className="text-sm text-muted">
            Friends join from this page with the code. Bots take any empty paddle.
          </p>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        {table.seats.map((s, i) => (
          <div key={i} className="rounded-[5px] bg-bg px-3 py-2 ring-1 ring-line">
            <p className={ui.label}>{SEAT_NAMES[i]}</p>
            <p className="font-semibold">
              {s ? s.name : <span className="text-muted">Bot will paddle</span>}
              {s?.isYou && <span className="ml-1 text-sm text-muted">(you)</span>}
              {s?.isHost && <span className="ml-1 text-sm text-muted">· host</span>}
            </p>
          </div>
        ))}
      </div>
      <GradePicker
        grade={table.grade}
        disabled={!isHost}
        onPick={(g) => send("setGrade", { grade: g })}
      />
      <div className="flex flex-wrap gap-2">
        {isHost ? (
          <button className={ui.button} onClick={() => send("start", {})}>
            Push off
          </button>
        ) : (
          <p className="text-sm text-muted">Waiting for the host to push off…</p>
        )}
        <button className={ui.quietButton} onClick={leave}>
          Leave
        </button>
      </div>
    </div>
  );
}

// ---- on the river ------------------------------------------------------------------

function useSnap(store: SnapStore) {
  return useSyncExternalStore(store.subscribe, store.get, () => null);
}

function Run({
  table,
  store,
  send,
  leave,
  online,
}: {
  table: TableView;
  store: SnapStore;
  send: Send;
  leave: () => void;
  online: boolean;
}) {
  const { theme, soundOn } = useTheme();
  const course = useMemo(
    () => (table.seed === null ? null : makeCourse(table.seed, table.grade)),
    [table.seed, table.grade],
  );
  useRunSounds(store, table.mySeat, soundOn, theme);
  const finished = table.phase === "finished";
  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-md ring-1 ring-line">
        <RiverCanvas theme={theme} store={store} course={course} mySeat={table.mySeat} />
        <Hud store={store} table={table} course={course} />
      </div>
      {finished && table.result ? (
        <Results table={table} send={send} leave={leave} online={online} />
      ) : (
        <Controls store={store} mySeat={table.mySeat} send={send} theme={theme} leave={leave} />
      )}
    </div>
  );
}

function RiverCanvas({
  theme,
  store,
  course,
  mySeat,
}: {
  theme: Theme;
  store: SnapStore;
  course: ReturnType<typeof makeCourse> | null;
  mySeat: number | null;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<RiverView | null>(null);
  const [mounted, setMounted] = useState(0);
  const themeRef = useRef(theme);

  useEffect(() => {
    let view: RiverView | null = null;
    let disposed = false;
    import("./river-view").then(({ RiverView }) => {
      if (disposed || !boxRef.current) return;
      view = new RiverView(themeRef.current);
      viewRef.current = view;
      view.mount(boxRef.current).then(() => setMounted((n) => n + 1));
    });
    return () => {
      disposed = true;
      view?.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    themeRef.current = theme;
    viewRef.current?.setTheme(theme);
  }, [theme, mounted]);
  useEffect(() => {
    const v = viewRef.current;
    if (!v) return;
    v.setStore(store);
    v.setCourse(course);
    v.setSeat(mySeat);
  }, [store, course, mySeat, mounted]);

  return (
    <div
      ref={boxRef}
      className="h-[58vh] max-h-[640px] min-h-[360px] w-full touch-none select-none"
    />
  );
}

function Hud({
  store,
  table,
  course,
}: {
  store: SnapStore;
  table: TableView;
  course: ReturnType<typeof makeCourse> | null;
}) {
  const snap = useSnap(store);
  if (!snap || !course) return null;
  const counting = snap.t < 0;
  const progress = Math.max(0, Math.min(1, snap.raft.y / course.length));
  const section = sectionAt(course, snap.raft.y);
  const me = table.mySeat;
  const swimming = me !== null && !snap.paddlers[me]?.inRaft;
  const call = swimming
    ? "You're in the water! Paddle to swim to the raft."
    : GUIDE_WORDS[snap.guide.call];
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col p-2 sm:p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="rounded-[5px] bg-bg/80 px-3 py-1.5 text-sm ring-1 ring-line backdrop-blur">
          <p className="font-semibold">{section.name}</p>
          <div className="mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-surface-2 sm:w-40">
            <div className="h-full bg-accent" style={{ width: `${progress * 100}%` }} />
          </div>
        </div>
        <div className="rounded-[5px] bg-bg/80 px-3 py-1.5 text-right text-sm tabular-nums ring-1 ring-line backdrop-blur">
          <p className="font-heading text-lg font-bold">
            {fmtTime(Math.max(0, snap.t) + snap.penalty)}
          </p>
          <p className="text-muted">
            {GRADE_INFO[table.grade].label} · {snap.bumps} knocks
          </p>
        </div>
      </div>
      <div className="mt-2 flex justify-center">
        {counting ? (
          <p className="rounded-md bg-bg/85 px-6 py-2 font-heading text-4xl font-bold ring-1 ring-line">
            {Math.ceil(-snap.t) || "Go!"}
          </p>
        ) : (
          table.phase === "running" && (
            <p className="rounded-[4px] bg-bg/85 px-4 py-1.5 text-center text-base font-bold ring-1 ring-accent/60 sm:text-lg">
              {call}
            </p>
          )
        )}
      </div>
    </div>
  );
}

/** Light per side that flashes when that side paddles: hit yours with theirs to sync. */
function SideLight({ label, since, call }: { label: string; since: number; call: SideCall }) {
  const lit = since < 0.25;
  return (
    <div className="flex flex-col items-center gap-1">
      <span
        className={`h-3 w-3 rounded-full ring-1 ring-line transition ${lit ? "scale-125 bg-accent" : "bg-surface-2"}`}
      />
      <span className="text-[11px] text-muted">
        {label}: {call}
      </span>
    </div>
  );
}

function Controls({
  store,
  mySeat,
  send,
  theme,
  leave,
}: {
  store: SnapStore;
  mySeat: number | null;
  send: Send;
  theme: Theme;
  leave: () => void;
}) {
  const snap = useSnap(store);
  const me = mySeat ?? 0;
  const inRaft = snap?.paddlers[me]?.inRaft ?? true;
  const canPull = inRaft && (snap?.reach.length ?? 0) > 0;
  const running = !!snap && snap.t >= 0;
  const mySide = sideOf(me);
  const myCall: SideCall | null = snap ? (mySide < 0 ? snap.guide.left : snap.guide.right) : null;
  const look = useMemo(() => raftLook(theme), [theme]);
  const sinceSide = (side: -1 | 1) => {
    if (!snap) return 99;
    return Math.min(
      ...[0, 1, 2, 3].filter((s) => sideOf(s) === side).map((s) => snap.paddlers[s].since),
    );
  };

  const stroke = useCallback((dir: 1 | -1) => send("stroke", { dir }), [send]);
  const pull = useCallback(() => send("pull", {}), [send]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (k === " " || k === "w" || k === "arrowup") stroke(1);
      else if (k === "s" || k === "arrowdown") stroke(-1);
      else if (k === "e" || k === "f") pull();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stroke, pull]);

  const big =
    "select-none rounded-md px-4 py-5 text-lg font-bold transition active:scale-95 disabled:opacity-40";
  const hint = (c: SideCall) => (myCall === c ? "ring-4 ring-accent" : "ring-1 ring-line");

  return (
    <div className={`${ui.panel} space-y-3`}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm">
          You paddle <b>{SEAT_NAMES[me].toLowerCase()}</b>
          <span
            className="ml-2 inline-block h-3 w-3 rounded-full align-middle"
            style={{ background: css(look.seats[me]) }}
          />
        </p>
        <div className="flex gap-4">
          <SideLight label="Left" since={sinceSide(-1)} call={snap?.guide.left ?? "forward"} />
          <SideLight label="Right" since={sinceSide(1)} call={snap?.guide.right ?? "forward"} />
        </div>
      </div>
      {inRaft ? (
        <div className="grid grid-cols-[1fr_2fr] gap-2">
          <button
            className={`${big} bg-surface-2 text-fg ${hint("back")}`}
            disabled={!running}
            onPointerDown={(e) => {
              e.preventDefault();
              stroke(-1);
            }}
          >
            Back
          </button>
          <button
            className={`${big} bg-accent text-accent-fg ${hint("forward")}`}
            disabled={!running}
            onPointerDown={(e) => {
              e.preventDefault();
              stroke(1);
            }}
          >
            Forward
          </button>
          {canPull && (
            <button
              className={`${big} col-span-2 bg-danger text-accent-fg ring-1 ring-line`}
              onPointerDown={(e) => {
                e.preventDefault();
                pull();
              }}
            >
              Pull them in!
            </button>
          )}
        </div>
      ) : (
        <button
          className={`${big} w-full bg-accent text-accent-fg ring-4 ring-accent/40`}
          onPointerDown={(e) => {
            e.preventDefault();
            stroke(1);
          }}
        >
          Swim to the raft
        </button>
      )}
      <div className="flex items-center justify-between text-xs text-muted">
        <span>
          Keys: Space/W forward · S back · E pull in. Rest when your side&apos;s call says rest.
        </span>
        <button className="underline hover:text-fg" onClick={leave}>
          Leave
        </button>
      </div>
    </div>
  );
}

const MEDAL_WORDS: Record<Medal, string> = {
  gold: "Gold run!",
  silver: "Silver run",
  bronze: "Bronze run",
  none: "You made it down",
};

function Results({
  table,
  send,
  leave,
  online,
}: {
  table: TableView;
  send: Send;
  leave: () => void;
  online: boolean;
}) {
  const r = table.result!;
  const me = table.mySeat;
  const isHost = me !== null && table.seats[me]?.isHost;
  return (
    <div className={`${ui.panel} space-y-4`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className={ui.label}>{GRADE_INFO[r.grade].label} · Charaudi to Kuringhat</p>
          <p className="font-heading text-3xl font-bold">
            {r.outOfTime ? "Towed to the beach" : MEDAL_WORDS[r.medal]}
          </p>
        </div>
        <div className="text-right tabular-nums">
          <p className="font-heading text-3xl font-bold">{fmtTime(r.time)}</p>
          <p className="text-sm text-muted">
            {r.penalty > 0 ? `${fmtTime(r.raceTime)} + ${r.penalty} s kayak` : "no penalties"} ·{" "}
            {r.bumps} knocks · gold under {fmtTime(GRADE_INFO[r.grade].par)}
          </p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-muted">
            <tr>
              <th className="py-1 font-semibold">Paddler</th>
              <th className="font-semibold">Strokes</th>
              <th className="font-semibold">In sync</th>
              <th className="font-semibold">Swims</th>
              <th className="font-semibold">Pulled in</th>
            </tr>
          </thead>
          <tbody>
            {r.seats.map((s, i) => (
              <tr key={i} className={i === me ? "font-semibold" : ""}>
                <td className="py-1">
                  {s.name}
                  {s.kind === "bot" && <span className="text-muted"> (bot)</span>}
                </td>
                <td className="tabular-nums">{s.strokes}</td>
                <td className="tabular-nums">
                  {s.strokes ? Math.round((s.synced / s.strokes) * 100) : 0}%
                </td>
                <td className="tabular-nums">{s.swims}</td>
                <td className="tabular-nums">{s.rescues}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        {isHost ? (
          <button className={ui.button} onClick={() => send("playAgain", {})}>
            {online ? "Back to the put-in" : "Run it again"}
          </button>
        ) : (
          <p className="text-sm text-muted">The host can take you back up for another run.</p>
        )}
        <button className={ui.quietButton} onClick={leave}>
          Leave
        </button>
      </div>
    </div>
  );
}

// ---- sounds -------------------------------------------------------------------------

function useRunSounds(store: SnapStore, mySeat: number | null, soundOn: boolean, theme: Theme) {
  const ref = useRef({ soundOn, theme, mySeat, lastT: -99 });
  useEffect(() => {
    ref.current.soundOn = soundOn;
    ref.current.theme = theme;
    ref.current.mySeat = mySeat;
  });
  useEffect(
    () =>
      store.subscribe((s: Snap) => {
        const r = ref.current;
        if (!r.soundOn) {
          r.lastT = s.t;
          return;
        }
        // Countdown beeps and the start.
        if (s.t < 0 && Math.ceil(s.t) !== Math.ceil(r.lastT)) playSound(SOUNDS.beep);
        if (s.t >= 0 && r.lastT < 0) playSound(SOUNDS.go);
        r.lastT = s.t;
        for (const e of s.events) {
          if (e.kind === "stroke") {
            if (e.seat === r.mySeat) playSound(e.synced ? SOUNDS.synced : SOUNDS.stroke);
            else playSound(SOUNDS.stroke, 0.35);
          } else if (e.kind === "swim" && e.seat === r.mySeat) playSound(SOUNDS.stroke, 0.6);
          else if (e.kind === "bump") playSound(SOUNDS.bump, Math.min(1, e.power / 2.5));
          else if (e.kind === "wave") playSound(SOUNDS.wave, Math.min(1, e.power));
          else if (e.kind === "overboard") playSound(SOUNDS.overboard);
          else if (e.kind === "rescued" || e.kind === "kayak") playSound(SOUNDS.rescued);
          else if (e.kind === "finish") playSound(r.theme.sounds.win);
        }
      }),
    [store],
  );
}

// ---- chat ---------------------------------------------------------------------------

function Chat({ lines, send }: { lines: ChatLine[]; send: Send }) {
  const [text, setText] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    send("chat", { text: t });
    setText("");
  };
  return (
    <div className={`${ui.panel} space-y-2`}>
      <p className={ui.label}>Raft chat</p>
      <div className="max-h-36 space-y-0.5 overflow-y-auto text-sm">
        {lines.slice(-12).map((l) => (
          <p key={l.id} className={l.seat === null ? "text-muted italic" : ""}>
            {l.seat !== null && <b>{l.name}: </b>}
            {l.text}
          </p>
        ))}
      </div>
      <form onSubmit={submit} className="flex gap-2">
        <input
          className={ui.input}
          value={text}
          maxLength={CHAT_MAX}
          placeholder="Say something to the crew"
          onChange={(e) => setText(e.target.value)}
        />
        <button className={ui.quietButton}>Send</button>
      </form>
    </div>
  );
}
