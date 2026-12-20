/**
 * Saving solo game progress: always in this browser (localStorage), and on
 * the player's account when they're signed in (/api/saves/<game>).
 * Any solo game can use it; the game decides what its save data looks like.
 *
 *   const saved = await loadSave("teahouse-trail", isMyState);
 *   const saver = createSaver("teahouse-trail");
 *   saver.save(state);            // local now, account a few seconds later
 */

export interface SaveEnvelope<T> {
  data: T;
  /** ms since 1970, from this browser's clock. */
  savedAt: number;
}

export type SaveSource = "local" | "account" | null;

const key = (game: string) => `khelghar-save:${game}`;

export function readLocal<T>(
  game: string,
  isValid: (x: unknown) => x is T,
): SaveEnvelope<T> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(key(game));
    if (!raw) return null;
    const env = JSON.parse(raw) as SaveEnvelope<unknown>;
    if (typeof env?.savedAt !== "number" || !isValid(env.data)) return null;
    return env as SaveEnvelope<T>;
  } catch {
    return null;
  }
}

export function writeLocal<T>(game: string, env: SaveEnvelope<T>) {
  try {
    localStorage.setItem(key(game), JSON.stringify(env));
  } catch {
    // Storage full or blocked: the account copy (if any) still works.
  }
}

/** The account copy, or "signed-out" when nobody is signed in. */
export async function readAccount<T>(
  game: string,
  isValid: (x: unknown) => x is T,
): Promise<SaveEnvelope<T> | null | "signed-out"> {
  try {
    const res = await fetch(`/api/saves/${game}`, { cache: "no-store" });
    if (res.status === 401) return "signed-out";
    if (!res.ok) return null;
    const body = (await res.json()) as { save: SaveEnvelope<unknown> | null };
    if (!body.save || !isValid(body.save.data)) return null;
    return body.save as SaveEnvelope<T>;
  } catch {
    return null;
  }
}

export async function writeAccount<T>(
  game: string,
  env: SaveEnvelope<T>,
  keepalive = false,
): Promise<boolean> {
  try {
    const res = await fetch(`/api/saves/${game}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(env),
      keepalive,
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Load the newest save from this browser or the account.
 * `signedIn` tells the game whether account saving is on.
 */
export async function loadSave<T>(
  game: string,
  isValid: (x: unknown) => x is T,
): Promise<{ save: SaveEnvelope<T> | null; source: SaveSource; signedIn: boolean }> {
  const local = readLocal(game, isValid);
  const account = await readAccount(game, isValid);
  const signedIn = account !== "signed-out";
  const remote = account === "signed-out" ? null : account;
  if (remote && (!local || remote.savedAt > local.savedAt)) {
    writeLocal(game, remote);
    return { save: remote, source: "account", signedIn };
  }
  return { save: local, source: local ? "local" : null, signedIn };
}

/** Saves locally at once and to the account after a short wait (and when the page is hidden). */
export function createSaver<T>(game: string, opts: { signedIn: boolean; delayMs?: number }) {
  const delay = opts.delayMs ?? 8000;
  let pending: SaveEnvelope<T> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const push = (keepalive = false) => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!pending || !opts.signedIn) return;
    const env = pending;
    pending = null;
    void writeAccount(game, env, keepalive);
  };

  const onHide = () => {
    if (document.visibilityState === "hidden") push(true);
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onHide);

  return {
    save(data: T) {
      const env = { data, savedAt: Date.now() };
      writeLocal(game, env);
      pending = env;
      if (opts.signedIn && !timer) timer = setTimeout(() => push(), delay);
    },
    flush() {
      push(true);
    },
    dispose() {
      push(true);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onHide);
    },
  };
}

/** Wipe a save everywhere (for "start over"). */
export async function clearSave(game: string, signedIn: boolean) {
  try {
    localStorage.removeItem(key(game));
  } catch {
    // ignore
  }
  if (signedIn) {
    try {
      await fetch(`/api/saves/${game}`, { method: "DELETE" });
    } catch {
      // ignore
    }
  }
}
