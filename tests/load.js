import WebSocket from "ws";
import { once } from "node:events";
import assert from "node:assert/strict";
const host = process.argv[2] || "http://127.0.0.1:3000";
const [match] = await (await fetch(host + "/api/matches")).json();
const clients = await Promise.all(
  Array.from({ length: 50 }, async () => {
    const ws = new WebSocket(
      host.replace(/^http/, "ws") + "/ws?matchId=demo&since=" + match.seq,
    );
    ws.balls = [];
    ws.on("message", (data) => {
      const msg = JSON.parse(data);
      if (msg.type === "ball") ws.balls.push([msg.seq, Date.now() - msg.time]);
    });
    await once(ws, "open");
    return ws;
  }),
);
const start = Date.now();
while (clients.some((c) => c.balls.length < 4) && Date.now() - start < 16000)
  await new Promise((r) => setTimeout(r, 10));
for (const c of clients) c.close();
for (const c of clients)
  assert.deepEqual(
    c.balls.slice(0, 4).map(([seq]) => seq),
    [1, 2, 3, 4].map((i) => match.seq + i),
  );
const ms = clients
  .flatMap((c) => c.balls.map((x) => x[1]))
  .sort((a, b) => a - b);
console.log(
  "50 clients, messages",
  ms.length,
  "p95 ms",
  ms[Math.floor(ms.length * 0.95)],
  "max ms",
  ms.at(-1),
);
assert(ms.at(-1) < 1000);
