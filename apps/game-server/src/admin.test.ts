// The game server's half of the admin area: seat tickets, saved reports and
// the /admin/rooms endpoints. A small HTTP server stands in for the site.
import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SECRET = "test-secret-0123456789abcdef";
const PORT = 5100 + Math.floor(Math.random() * 200);
const SITE_PORT = PORT + 300;
process.env.KHELGHAR_INTERNAL_SECRET = SECRET;
process.env.SITE_INTERNAL_URL = `http://localhost:${SITE_PORT}`;

// Imported after the env is set: config.ts reads it once.
const { defineServer } = await import("@colyseus/core");
const { Client } = await import("@colyseus/sdk");
const { WebSocketTransport } = await import("@colyseus/ws-transport");
const { ROOM_NAME: BAGHCHAL } = await import("@khelghar/baghchal");
const { rooms } = await import("./rooms");
const { onGameFinished } = await import("./hooks");
const { adminRoutes } = await import("./admin-api");
const { verifySeatTicket } = await import("./seat-ticket");

/** Same format as packages/platform/src/internal.ts. */
function ticket(uid: string, exp = Date.now() + 60_000, secret = SECRET, g = "") {
  const payload = Buffer.from(JSON.stringify({ uid, g, exp })).toString("base64url");
  const sig = createHmac("sha256", secret).update(`seat:${payload}`).digest("base64url");
  return `${payload}.${sig}`;
}

const reports: Record<string, unknown>[] = [];
const plays: Record<string, unknown>[] = [];
let playsFail = false;
/** What the stand-in site says about restricted games. */
let modes: Record<string, "groups" | "off"> = {};
let site: Server;
const server = defineServer({ transport: new WebSocketTransport(), rooms, express: adminRoutes });

beforeAll(async () => {
  site = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (
        req.url === "/api/internal/game-access" &&
        req.headers.authorization === `Bearer ${SECRET}`
      ) {
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ modes }));
      } else if (
        req.url === "/api/internal/reports" &&
        req.headers.authorization === `Bearer ${SECRET}`
      ) {
        reports.push(JSON.parse(body));
        res.writeHead(201).end("{}");
      } else if (
        req.url === "/api/internal/plays" &&
        req.headers.authorization === `Bearer ${SECRET}`
      ) {
        plays.push(JSON.parse(body));
        res.writeHead(playsFail ? 500 : 201).end("{}");
      } else res.writeHead(401).end();
    });
  });
  await new Promise<void>((r) => site.listen(SITE_PORT, r));
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
  site.close();
});

const admin = (path: string, init: RequestInit = {}, auth = `Bearer ${SECRET}`) =>
  fetch(`http://localhost:${PORT}${path}`, { ...init, headers: { authorization: auth } });

async function until(check: () => boolean, ms = 5000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe("seat tickets", () => {
  it("accept a fresh ticket and ignore old, forged or broken ones", () => {
    expect(verifySeatTicket(ticket("u1"))).toEqual({ userId: "u1", game: "" });
    expect(verifySeatTicket(ticket("u1", undefined, SECRET, "ludo"))).toEqual({
      userId: "u1",
      game: "ludo",
    });
    expect(verifySeatTicket(ticket("u1", Date.now() - 1))).toEqual({ userId: null, game: null });
    expect(verifySeatTicket(ticket("u1", undefined, "another-secret-xxxxxxxx"))).toEqual({
      userId: null,
      game: null,
    });
    const [payload, sig] = ticket("u1").split(".");
    const forged = Buffer.from(JSON.stringify({ uid: "admin", exp: Date.now() + 60_000 })).toString(
      "base64url",
    );
    expect(verifySeatTicket(`${forged}.${sig}`)).toEqual({ userId: null, game: null });
    expect(verifySeatTicket(payload)).toEqual({ userId: null, game: null });
    expect(verifySeatTicket(undefined)).toEqual({ userId: null, game: null });
  });
});

describe("admin endpoints", () => {
  it("refuse callers without the secret", async () => {
    expect((await admin("/admin/rooms", {}, "")).status).toBe(401);
    expect((await admin("/admin/rooms", {}, "Bearer wrong")).status).toBe(401);
  });

  it("list who is seated, save reports with accounts, and close a room", async () => {
    const host = await new Client(`ws://localhost:${PORT}`).create(BAGHCHAL, {
      mode: "private",
      name: "Sita",
      side: "tiger",
      seatTicket: ticket("user-sita"),
    });
    for (const t of ["table", "voice", "lobby", "chat", "chatHistory", "oops"])
      host.onMessage(t, () => {});
    const guest = await new Client(`ws://localhost:${PORT}`).joinById(host.roomId, {
      name: "Guest",
    });
    for (const t of ["table", "voice", "lobby", "chat", "chatHistory", "oops"])
      guest.onMessage(t, () => {});

    type Listed = {
      roomId: string;
      mode: string;
      players: { name: string; userId: string | null }[];
    };
    let listed: Listed | undefined;
    await until(() => {
      void admin("/admin/rooms")
        .then((r) => r.json())
        .then((b: { rooms: Listed[] }) => {
          listed = b.rooms.find((r) => r.roomId === host.roomId);
        });
      return (listed?.players.length ?? 0) === 2;
    });
    expect(listed?.mode).toBe("private");
    expect(listed?.players).toEqual(
      expect.arrayContaining([
        { name: "Sita", userId: "user-sita" },
        { name: "Guest", userId: null },
      ]),
    );

    // A guest reports the signed-in player: the site gets her account id.
    guest.send("report", { name: "Sita", reason: "rude in voice" });
    await until(() => reports.length > 0);
    expect(reports[0]).toMatchObject({
      game: BAGHCHAL,
      code: host.roomId,
      name: "Sita",
      reportedUserId: "user-sita",
      reporterName: "Guest",
      reporterUserId: null,
      reason: "rude in voice",
    });

    let closed = 0;
    host.onLeave(() => closed++);
    guest.onLeave(() => closed++);
    const res = await admin(`/admin/rooms/${host.roomId}/close`, { method: "POST" });
    expect(res.status).toBe(200);
    await until(() => closed === 2);
    expect((await admin("/admin/rooms/NOPE/close", { method: "POST" })).status).toBe(404);
  });
});

describe("play counts", () => {
  const player = (kind: "human" | "bot", seat: number) => ({ seat, name: "x", kind, score: 1 });

  it("count a finished game with its mode and people, without names", async () => {
    const host = await new Client(`ws://localhost:${PORT}`).create(BAGHCHAL, {
      mode: "private",
      name: "Sita",
    });
    host.onMessage("*", () => {});
    const game = { game: BAGHCHAL, code: host.roomId, rounds: 1, winners: [0] };
    await onGameFinished({ ...game, players: [player("human", 0), player("bot", 1)] });
    expect(plays).toEqual([{ game: BAGHCHAL, mode: "private", people: 1 }]);

    // Everyone left and the bots played on: nobody to count.
    await onGameFinished({ ...game, players: [player("bot", 0), player("bot", 1)] });
    expect(plays).toHaveLength(1);

    playsFail = true;
    await expect(
      onGameFinished({ ...game, players: [player("human", 0)] }),
    ).resolves.toBeUndefined();
    await host.leave();
  });
});

describe("game access", () => {
  const join = (opts: object) =>
    new Client(`ws://localhost:${PORT}`).create(BAGHCHAL, {
      mode: "solo",
      name: "P",
      side: "goat",
      ...opts,
    });
  const refresh = () => admin("/admin/access/refresh", { method: "POST" });

  it("a beta game takes only tickets for that game", async () => {
    modes = { [BAGHCHAL]: "groups" };
    await refresh();
    await expect(join({})).rejects.toThrow(/isn't open to you/);
    await expect(join({ seatTicket: ticket("tester") })).rejects.toThrow(/isn't open to you/);
    await expect(join({ seatTicket: ticket("tester", undefined, SECRET, "ludo") })).rejects.toThrow(
      /isn't open to you/,
    );
    const room = await join({ seatTicket: ticket("tester", undefined, SECRET, BAGHCHAL) });
    expect(room.roomId).toBeTruthy();
    await room.leave();
  });

  it("a switched-off game turns guests away, and opens again when switched on", async () => {
    modes = { [BAGHCHAL]: "off" };
    await refresh();
    await expect(join({})).rejects.toThrow(/isn't open to you/);
    modes = {};
    await refresh();
    const room = await join({});
    expect(room.roomId).toBeTruthy();
    await room.leave();
  });
});
