/**
 * Admin endpoints for the site's admin area (never for browsers):
 *   GET  /admin/rooms             open rooms with who is seated
 *   POST /admin/rooms/:id/close   disconnect everyone and close a room
 *   POST /admin/access/refresh    re-read which games are restricted
 * Both need `Authorization: Bearer <KHELGHAR_INTERNAL_SECRET>`. Caddy also
 * refuses /admin/* from the internet, so only the site (inside Docker) reaches them.
 */
import { timingSafeEqual } from "node:crypto";
import { type defineServer, matchMaker } from "@colyseus/core";
import { forgetRestrictedGames } from "./access";
import { INTERNAL_ENABLED, INTERNAL_SECRET } from "./config";

type ExpressApp = Parameters<NonNullable<Parameters<typeof defineServer>[0]["express"]>>[0];

// Just the parts of Express we use (its types aren't a dependency here).
interface Req {
  headers: { authorization?: string };
  params: Record<string, string | undefined>;
}
interface Res {
  status(code: number): Res;
  json(body: unknown): void;
}
type Handler = (req: Req, res: Res, next: () => void) => void | Promise<void>;
interface App {
  use(path: string, h: Handler): void;
  get(path: string, h: Handler): void;
  post(path: string, h: Handler): void;
}

interface Seated {
  name: string;
  userId: string | null;
}

function allowed(header: string | undefined): boolean {
  if (!INTERNAL_ENABLED) return false;
  const got = Buffer.from(header ?? "");
  const want = Buffer.from(`Bearer ${INTERNAL_SECRET}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export function adminRoutes(expressApp: ExpressApp) {
  const app = expressApp as unknown as App;
  app.use("/admin", (req, res, next) => {
    if (!allowed(req.headers.authorization)) {
      res.status(401).json({ error: "Not allowed" });
      return;
    }
    next();
  });

  app.get("/admin/rooms", async (_req, res) => {
    const rooms = await matchMaker.query({});
    res.json({
      rooms: rooms.map((r) => {
        const meta = (r.metadata ?? {}) as { mode?: string; players?: Seated[] };
        return {
          roomId: r.roomId,
          game: r.name,
          mode: meta.mode ?? "unknown",
          clients: r.clients,
          maxClients: r.maxClients,
          locked: Boolean(r.locked),
          createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : null,
          players: Array.isArray(meta.players) ? meta.players : [],
        };
      }),
    });
  });

  app.post("/admin/rooms/:id/close", async (req, res) => {
    const id = String(req.params.id ?? "");
    try {
      await matchMaker.getRoomById(id);
      await matchMaker.remoteRoomCall(id, "disconnect");
      res.json({ ok: true });
    } catch (e) {
      res.status(404).json({ error: e instanceof Error ? e.message : "No such room" });
    }
  });

  app.post("/admin/access/refresh", async (_req, res) => {
    forgetRestrictedGames();
    res.json({ ok: true });
  });
}
