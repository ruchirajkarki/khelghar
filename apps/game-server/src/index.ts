/**
 * Khelghar game server. Runs apart from the Next.js site because the site's
 * host can't hold long-lived connections. Browsers connect over WebSocket.
 * Rooms are listed in rooms/index.ts.
 */
import { defineServer } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { adminRoutes } from "./admin-api";
import { PORT } from "./config";
import { rooms } from "./rooms";

export const server = defineServer({
  transport: new WebSocketTransport(),
  rooms,
  express: adminRoutes,
});

server.listen(PORT).then(() => {
  console.log(`Game server listening on ws://localhost:${PORT}`);
});
