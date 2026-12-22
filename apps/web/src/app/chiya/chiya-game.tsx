"use client";

import {
  addOffline,
  buy,
  checkPurchase,
  drainEvents,
  ITEMS,
  maxUpgradeLevel,
  money,
  newProgress,
  type OfflineEarnings,
  offlineEarnings,
  offlineHours,
  openShop,
  type Progress,
  type Purchase,
  parseProgress,
  type Shop,
  STAGES,
  step,
  stoves,
  tap,
  UPGRADES,
  upgradeCost,
  withProgress,
} from "@khelghar/chiya";
import type { Theme } from "@khelghar/themes";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { StageSplit, useGameStage } from "@/components/game-stage";
import { useTheme } from "@/components/theme/theme-provider";
import { useSession } from "@/lib/auth-client";
import { countVisit } from "@/lib/count-play";
import { playSound } from "@/lib/sound";
import type { StallView } from "./stall-view";

const LOCAL_KEY = "khelghar-chiya";
const LOCAL_SAVE_MS = 5_000;
const SERVER_SAVE_MS = 20_000;
/** A pause longer than this (tab hidden, phone locked) counts as time away. */
const AWAY_GAP_S = 3;

type LocalSave = { progress: Progress; savedAt: number };
type Tab = "upgrades" | "menu" | "shop";

const rs = (n: number) => "Rs " + Math.floor(n).toLocaleString("en-IN");

function localKey(userId: string | null) {
  return userId ? `${LOCAL_KEY}:${userId}` : LOCAL_KEY;
}

function readLocal(userId: string | null): LocalSave | null {
  try {
    const raw = localStorage.getItem(localKey(userId));
    if (!raw) return null;
    const o = JSON.parse(raw) as { progress?: unknown; savedAt?: unknown };
    const progress = parseProgress(o.progress);
    if (!progress || typeof o.savedAt !== "number") return null;
    return { progress, savedAt: o.savedAt };
  } catch {
    return null;
  }
}

function writeLocal(userId: string | null, progress: Progress) {
  try {
    localStorage.setItem(localKey(userId), JSON.stringify({ progress, savedAt: Date.now() }));
  } catch {}
}

function hoursText(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  if (h === 0) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function ChiyaGame() {
  const { theme, soundOn } = useTheme();
  const { full } = useGameStage();
  const look = theme.games.chiya;
  const { data: session, isPending } = useSession();
  const userId = session?.user.id ?? null;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<StallView | null>(null);
  const shopRef = useRef<Shop | null>(null);
  const themeRef = useRef(theme);
  const soundRef = useRef(soundOn);
  const userRef = useRef<string | null>(null);
  const serverDirty = useRef(false);
  const lastServerSave = useRef(0);
  const earnLog = useRef<{ t: number; earned: number }[]>([]);

  const [progress, setProgress] = useState<Progress | null>(null);
  const [queueSize, setQueueSize] = useState(0);
  const [rate, setRate] = useState(0);
  const [away, setAway] = useState<OfflineEarnings | null>(null);
  const [tab, setTab] = useState<Tab>("upgrades");
  const [note, setNote] = useState<string | null>(null);
  const [mounted, setMounted] = useState(0);

  useEffect(() => {
    themeRef.current = theme;
    viewRef.current?.setTheme(theme);
    if (shopRef.current) viewRef.current?.setProgress(shopRef.current.progress);
  }, [theme, mounted]);
  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);

  const sfx = useCallback((name: keyof Theme["games"]["chiya"]["sounds"]) => {
    if (soundRef.current) playSound(themeRef.current.games.chiya.sounds[name]);
  }, []);

  // ---- saving ------------------------------------------------------------

  const saveToServer = useCallback(async (keepalive = false) => {
    const shop = shopRef.current;
    const uid = userRef.current;
    if (!shop || !uid || !serverDirty.current) return;
    serverDirty.current = false;
    lastServerSave.current = Date.now();
    try {
      const res = await fetch("/api/chiya", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ progress: shop.progress }),
        keepalive,
      });
      if (res.status === 409) {
        // The server didn't believe this save: go back to its copy.
        const body = (await res.json()) as { progress: unknown };
        const p = parseProgress(body.progress);
        if (p && shopRef.current) {
          shopRef.current = openShop(p);
          viewRef.current?.setProgress(p);
          setProgress(p);
          writeLocal(uid, p);
          setNote("Your shop was put back to its last saved state.");
        }
      } else if (!res.ok) {
        serverDirty.current = true;
      }
    } catch {
      serverDirty.current = true;
    }
  }, []);

  const commit = useCallback((p: Progress) => {
    if (!shopRef.current) return;
    shopRef.current = withProgress(shopRef.current, p);
    viewRef.current?.setProgress(p);
    setProgress(p);
    writeLocal(userRef.current, p);
    serverDirty.current = true;
  }, []);

  // ---- loading -------------------------------------------------------------

  useEffect(() => {
    if (isPending) return;
    let cancelled = false;
    const uid = userId;
    // Save what we had before switching accounts (or signing in).
    if (shopRef.current && userRef.current !== uid) {
      writeLocal(userRef.current, shopRef.current.progress);
      void saveToServer();
    }
    userRef.current = uid;

    async function load(): Promise<{ progress: Progress; awayMs: number }> {
      const local = readLocal(uid);
      if (!uid) {
        return local
          ? { progress: local.progress, awayMs: Date.now() - local.savedAt }
          : { progress: newProgress(Date.now()), awayMs: 0 };
      }
      try {
        const res = await fetch("/api/chiya", { cache: "no-store" });
        if (res.ok) {
          const body = (await res.json()) as { progress: unknown; awayMs: number };
          const saved = parseProgress(body.progress);
          if (saved) return { progress: saved, awayMs: body.awayMs };
          // No shop on the account yet: bring this browser's guest shop over, if any.
          const guest = readLocal(null);
          if (guest) {
            const put = await fetch("/api/chiya", {
              method: "PUT",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ progress: guest.progress }),
            });
            if (put.ok) {
              setNote("Your shop from this browser is now saved on your account.");
              return { progress: guest.progress, awayMs: Date.now() - guest.savedAt };
            }
            setNote(
              "Your guest shop was too far along to move to a new account, so this one starts fresh.",
            );
          }
          return { progress: newProgress(Date.now()), awayMs: 0 };
        }
      } catch {}
      // Server unreachable: play from this browser's copy and sync later.
      return local
        ? { progress: local.progress, awayMs: 0 }
        : { progress: newProgress(Date.now()), awayMs: 0 };
    }

    void load().then(({ progress: p, awayMs }) => {
      if (cancelled) return;
      const earned = offlineEarnings(p, awayMs);
      const withAway = earned.amount > 0 ? addOffline(p, earned) : p;
      shopRef.current = openShop(withAway);
      earnLog.current = [];
      viewRef.current?.setProgress(withAway);
      setProgress(withAway);
      setAway(earned.amount > 0 ? earned : null);
      writeLocal(uid, withAway);
      serverDirty.current = true;
      if (uid) void saveToServer();
    });
    return () => {
      cancelled = true;
    };
  }, [userId, isPending, saveToServer]);

  // ---- the PixiJS stall --------------------------------------------------

  const onTap = useCallback(() => {
    const shop = shopRef.current;
    if (!shop) return;
    countVisit("chiya");
    shopRef.current = tap(shop);
    viewRef.current?.pour();
    if (shop.queue.length > 0) sfx("pour");
  }, [sfx]);

  const onTapRef = useRef(onTap);
  useEffect(() => {
    onTapRef.current = onTap;
  }, [onTap]);

  useEffect(() => {
    let view: StallView | null = null;
    let disposed = false;
    import("./stall-view").then(({ StallView }) => {
      if (disposed || !containerRef.current) return;
      view = new StallView(themeRef.current, () => onTapRef.current());
      viewRef.current = view;
      view.mount(containerRef.current).then(() => {
        if (shopRef.current) view?.setProgress(shopRef.current.progress);
        setMounted((n) => n + 1);
      });
    });
    return () => {
      disposed = true;
      view?.destroy();
      viewRef.current = null;
    };
  }, []);

  // ---- game loop ----------------------------------------------------------

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastUi = 0;
    let lastLocal = Date.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const shop = shopRef.current;
      const dt = (now - last) / 1000;
      last = now;
      if (!shop) return;
      if (dt > AWAY_GAP_S) {
        // Tab was hidden or the phone slept: the stoves kept going.
        const e = offlineEarnings(shop.progress, dt * 1000);
        const p = e.amount > 0 ? addOffline(shop.progress, e) : shop.progress;
        shopRef.current = openShop(p);
        viewRef.current?.setProgress(p);
        if (e.amount > 0) setAway(e);
        serverDirty.current = true;
        return;
      }
      const before = shop.progress;
      const [next, events] = drainEvents(step(shop, dt));
      shopRef.current = next;
      viewRef.current?.sync(next.queue);
      if (events.length) {
        viewRef.current?.events(events);
        if (events.some((e) => e.kind === "served")) sfx("sale");
        if (events.some((e) => e.kind === "left")) sfx("leave");
      }
      if (next.progress !== before) serverDirty.current = true;
      if (now - lastUi > 200) {
        lastUi = now;
        setProgress(next.progress);
        setQueueSize(next.queue.length);
        const log = earnLog.current;
        log.push({ t: now, earned: next.progress.earned });
        while (log.length > 2 && now - log[0].t > 30_000) log.shift();
        const span = (log[log.length - 1].t - log[0].t) / 1000;
        setRate(span > 2 ? (log[log.length - 1].earned - log[0].earned) / span : 0);
      }
      if (Date.now() - lastLocal > LOCAL_SAVE_MS) {
        lastLocal = Date.now();
        writeLocal(userRef.current, next.progress);
      }
      if (userRef.current && Date.now() - lastServerSave.current > SERVER_SAVE_MS)
        void saveToServer();
    };
    raf = requestAnimationFrame(loop);
    const onHide = () => {
      if (document.visibilityState === "hidden" && shopRef.current) {
        writeLocal(userRef.current, shopRef.current.progress);
        void saveToServer(true);
      }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
    };
  }, [sfx, saveToServer]);

  // Space or Enter pours too.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === " " || e.key === "Enter") && e.target === document.body) {
        e.preventDefault();
        onTap();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onTap]);

  const purchase = (what: Purchase) => {
    const shop = shopRef.current;
    if (!shop) return;
    const p = buy(shop.progress, what);
    if (p === shop.progress) return;
    commit(p);
    sfx(what.kind === "stage" ? "stageUp" : "buy");
    if (what.kind === "stage") setNote(`Welcome to your ${STAGES[p.stage].name.toLowerCase()}!`);
    void saveToServer();
  };

  const startOver = () => {
    if (!window.confirm("Start a new tea stall from scratch? This shop's progress will be lost."))
      return;
    const p = newProgress(Date.now());
    shopRef.current = openShop(p);
    viewRef.current?.setProgress(p);
    setProgress(p);
    writeLocal(userRef.current, p);
    if (userRef.current) {
      // A new shop is a fresh start on the account too.
      void fetch("/api/chiya", { method: "DELETE" }).then(() => {
        serverDirty.current = true;
        void saveToServer();
      });
    }
  };

  const cash = progress ? money(progress) : 0;
  const stage = progress ? STAGES[progress.stage] : STAGES[0];

  const cashHeader = (
    <div className="flex flex-wrap items-end justify-between gap-2 rounded-[5px] border border-line bg-surface px-4 py-3">
      <div>
        <div className="text-xs uppercase tracking-wide text-muted">Cash box</div>
        <div
          className="font-heading text-3xl font-bold tabular-nums"
          style={{ color: `#${look.coin.toString(16).padStart(6, "0")}` }}
        >
          {rs(cash)}
        </div>
      </div>
      <div className="text-right text-sm">
        <div className="font-semibold">
          {stage.name} <span className="font-normal text-muted">{stage.nepali}</span>
        </div>
        <div className="text-muted tabular-nums">
          {rate > 0 ? `${rs(rate)} a second` : "Tap the stall to pour"} · {queueSize} waiting
        </div>
      </div>
    </div>
  );

  const stallBox = (
    <div
      ref={containerRef}
      role="button"
      aria-label="The tea stall. Tap to pour chiya for the next customer."
      className={
        full
          ? "relative min-h-[54dvh] w-full flex-1 select-none overflow-hidden rounded-[5px] border border-line bg-surface-2 lg:min-h-[240px]"
          : "relative aspect-[5/4] w-full sm:aspect-[16/10] select-none overflow-hidden rounded-[5px] border border-line bg-surface-2"
      }
    >
      {progress && progress.served === 0 && (
        <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-[4px] bg-surface/90 px-3 py-1 text-sm">
          Tap the stall to pour chiya
        </div>
      )}
    </div>
  );

  const alerts = (
    <>
      {away && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[5px] border border-line bg-surface px-4 py-3">
          <div className="text-sm">
            <div className="font-semibold">While you were away</div>
            <div className="text-muted">
              Your stoves served {away.customers.toLocaleString("en-IN")} customers in{" "}
              {hoursText(away.seconds)} and made {rs(away.amount)}.
              {away.capped && " The stall closed after that. Didi can keep it open longer."}
            </div>
          </div>
          <button
            onClick={() => setAway(null)}
            className="rounded-[4px] bg-accent px-4 py-1.5 font-semibold text-accent-fg hover:brightness-110"
          >
            Collect {rs(away.amount)}
          </button>
        </div>
      )}
      {note && (
        <div className="flex items-center justify-between gap-3 rounded-[5px] border border-line bg-surface px-4 py-2 text-sm">
          <span>{note}</span>
          <button
            onClick={() => setNote(null)}
            className="text-muted hover:text-fg"
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      )}
    </>
  );

  const shopTabs = (
    <div
      className={`rounded-[5px] border border-line bg-surface ${
        full ? "flex min-h-0 flex-1 flex-col" : ""
      }`}
    >
      <div className="flex shrink-0 border-b border-line" role="tablist">
        {(
          [
            ["upgrades", "Upgrades"],
            ["menu", "Menu"],
            ["shop", "Grow"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`flex-1 px-3 py-2 text-sm font-semibold ${tab === id ? "border-b-2 border-accent text-fg" : "text-muted hover:text-fg"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {progress && (
        <ul className={`divide-y divide-line ${full ? "min-h-0 flex-1 overflow-y-auto" : ""}`}>
          {tab === "upgrades" &&
            UPGRADES.map((u) => {
              const level = progress.upgrades[u.id];
              const check = checkPurchase(progress, { kind: "upgrade", id: u.id });
              const cap = maxUpgradeLevel(progress, u.id);
              const lockedText =
                u.stage > progress.stage
                  ? `Opens at the ${STAGES[u.stage].name.toLowerCase()}`
                  : u.id === "stove" && level >= cap && level < u.maxLevel
                    ? `No room for another stove until the ${STAGES[progress.stage + 1]?.name.toLowerCase()}`
                    : null;
              return (
                <Row
                  key={u.id}
                  title={u.id === "stove" ? `${u.name} (${stoves(progress)} now)` : u.name}
                  detail={u.effect}
                  level={u.maxLevel > 1 ? `${level}/${u.maxLevel}` : level ? "Done" : undefined}
                  cost={check.ok || check.reason === "money" ? upgradeCost(u.id, level) : undefined}
                  status={
                    check.ok
                      ? "buy"
                      : check.reason === "maxed"
                        ? "done"
                        : check.reason === "money"
                          ? "short"
                          : "locked"
                  }
                  lockedText={lockedText}
                  onBuy={() => purchase({ kind: "upgrade", id: u.id })}
                />
              );
            })}
          {tab === "menu" &&
            ITEMS.map((item) => {
              const owned = progress.menu.includes(item.id);
              const check = checkPurchase(progress, { kind: "item", id: item.id });
              return (
                <Row
                  key={item.id}
                  title={`${item.name} · ${item.nepali}`}
                  detail={`Sells for ${rs(item.price)}${item.prep >= 3 ? ", takes a while to make" : ""}`}
                  cost={owned ? undefined : item.unlock}
                  status={
                    owned
                      ? "owned"
                      : check.ok
                        ? "buy"
                        : check.reason === "money"
                          ? "short"
                          : "locked"
                  }
                  lockedText={
                    !owned && item.stage > progress.stage
                      ? `Opens at the ${STAGES[item.stage].name.toLowerCase()}`
                      : null
                  }
                  onBuy={() => purchase({ kind: "item", id: item.id })}
                />
              );
            })}
          {tab === "shop" &&
            STAGES.map((s, i) => {
              const check = checkPurchase(progress, { kind: "stage" });
              const status =
                i <= progress.stage
                  ? "owned"
                  : i === progress.stage + 1
                    ? check.ok
                      ? "buy"
                      : "short"
                    : "locked";
              return (
                <Row
                  key={s.id}
                  title={`${s.name} · ${s.nepali}`}
                  detail={`${s.blurb} Room for ${s.maxStoves} stove${s.maxStoves > 1 ? "s" : ""}.`}
                  cost={i > progress.stage ? s.cost : undefined}
                  status={status}
                  lockedText={
                    status === "locked"
                      ? `Grow into the ${STAGES[i - 1].name.toLowerCase()} first`
                      : null
                  }
                  onBuy={() => purchase({ kind: "stage" })}
                  buyLabel="Move up"
                />
              );
            })}
        </ul>
      )}
    </div>
  );

  const footer = progress && (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
      <span>
        {progress.served.toLocaleString("en-IN")} served · {progress.missed.toLocaleString("en-IN")}{" "}
        walked off · keeps earning for {offlineHours(progress)} hours while you&apos;re away
      </span>
      <span className="flex items-center gap-3">
        {!userId && !isPending && (
          <span>
            <Link href="/sign-in" className="underline hover:text-fg">
              Log in
            </Link>{" "}
            to keep your shop on your account
          </span>
        )}
        <button onClick={startOver} className="underline hover:text-fg">
          Start over
        </button>
      </span>
    </div>
  );

  if (full) {
    return (
      <StageSplit
        asideWidth="22.5rem"
        mainClassName="flex min-h-0 flex-1 flex-col gap-3"
        aside={
          <>
            {shopTabs}
            {footer}
          </>
        }
      >
        {cashHeader}
        {stallBox}
        {alerts}
      </StageSplit>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {cashHeader}
      {stallBox}
      {alerts}
      {shopTabs}
      {footer}
    </div>
  );
}

function Row(props: {
  title: string;
  detail: string;
  level?: string;
  cost?: number;
  status: "buy" | "short" | "locked" | "owned" | "done";
  lockedText?: string | null;
  buyLabel?: string;
  onBuy: () => void;
}) {
  const { title, detail, level, cost, status, lockedText, buyLabel = "Buy", onBuy } = props;
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">
          {title}{" "}
          {level && (
            <span className="ml-1 rounded bg-surface-2 px-1.5 py-0.5 text-xs font-normal text-muted">
              {level}
            </span>
          )}
        </div>
        <div className="text-xs text-muted">{lockedText ?? detail}</div>
      </div>
      {status === "owned" || status === "done" ? (
        <span className="text-xs font-semibold text-muted">
          {status === "owned" ? "Yours" : "All done"}
        </span>
      ) : status === "locked" ? (
        <span className="text-xs text-muted">{cost !== undefined ? rs(cost) : "Locked"}</span>
      ) : (
        <button
          onClick={onBuy}
          disabled={status !== "buy"}
          className="shrink-0 rounded-[4px] bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg tabular-nums hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {buyLabel} · {rs(cost ?? 0)}
        </button>
      )}
    </li>
  );
}
