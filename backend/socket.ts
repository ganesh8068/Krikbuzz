import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "node:http";
import { redis, channel } from "./config/redis.js";
import { current, replay } from "./models/index.js";
export async function attach(server: Server) {
  const hub = new WebSocketServer({ noServer: true, maxPayload: 2048 });
  const sockets = new Map<
    WebSocket,
    { seq: number; busy: boolean; alive: boolean }
  >();
  let latest = (await current()).seq;
  function send(ws: WebSocket, raw: string) {
    if (ws.bufferedAmount > 4e6) return ws.terminate();
    if (ws.readyState === 1) ws.send(raw);
  }
  async function catchUp(ws: WebSocket) {
    const c = sockets.get(ws);
    if (!c || c.busy || c.seq >= latest) return;
    c.busy = true;
    try {
      while (ws.readyState === 1 && c.seq < latest) {
        if (ws.bufferedAmount > 512000) {
          await new Promise((r) => setTimeout(r, 25));
          continue;
        }
        const batch = await replay(c.seq, Math.min(latest, c.seq + 256));
        if (!batch.length) throw Error("Missing sequence");
        for (const b of batch) {
          send(ws, JSON.stringify(b));
          c.seq = b.seq;
        }
      }
    } catch {
      ws.terminate();
    } finally {
      c.busy = false;
    }
  }
  const sub = redis.duplicate();
  sub.on("message", (_, raw) => {
    const event = JSON.parse(raw);
    if (event.type === "ball") latest = Math.max(latest, event.seq);
    for (const [ws, c] of sockets) {
      if (event.type === "ball") {
        if (c.busy || event.seq <= c.seq) continue;
        if (event.seq !== c.seq + 1) {
          void catchUp(ws);
          continue;
        }
        c.seq = event.seq;
      }
      send(ws, raw);
    }
  });
  await sub.subscribe(channel);
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url || "/", "http://localhost"),
      seq = Number(url.searchParams.get("since") || 0);
    if (
      url.pathname !== "/ws" ||
      url.searchParams.get("matchId") !== "demo" ||
      !Number.isSafeInteger(seq) ||
      seq < 0
    )
      return socket.destroy();
    hub.handleUpgrade(req, socket, head, (ws) => {
      const c = { seq, busy: false, alive: true };
      sockets.set(ws, c);
      ws.on("close", () => sockets.delete(ws));
      ws.on("error", () => ws.terminate());
      ws.on("pong", () => (c.alive = true));
      void catchUp(ws);
    });
  });
  // Repair missed Redis notifications directly from durable history.
  setInterval(
    () =>
      current()
        .then((g) => {
          if (g.seq > latest) {
            latest = g.seq;
            for (const ws of sockets.keys()) void catchUp(ws);
          }
        })
        .catch(console.error),
    450,
  );
  setInterval(() => {
    for (const [ws, c] of sockets) {
      if (!c.alive) ws.terminate();
      else {
        c.alive = false;
        ws.ping();
      }
    }
  }, 20000);
}
