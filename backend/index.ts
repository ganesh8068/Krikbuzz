import express from "express";
import helmet from "helmet";
import { createServer } from "node:http";
import { errors } from "./middlewares/errors.js";
import { resolve } from "node:path";
import { config, root, backendRoot } from "./config/env.js";
import { client, connect } from "./models/index.js";
import { redis, queue } from "./config/redis.js";
import { attach } from "./socket.js";
import { auth } from "./routes/auth.routes.js";
import { matches } from "./routes/match.routes.js";
import { seed, tick } from "./services/match.service.js";
await connect();
await seed();
const app = express();
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "upgrade-insecure-requests": null,
        "connect-src": ["'self'", "ws:", "wss:"],
      },
    },
  }),
  express.json({
    limit: "8kb",
    type: [
      "application/json",
      "text/plain",
      "application/x-www-form-urlencoded",
    ],
  }),
);
app.get("/api/health", (_, res) => {
  res.json({ status: "ok" });
});
app.use("/api/auth", auth);
app.use("/api/matches", matches);
app.use(express.static(resolve(backendRoot, "public")));
app.use(express.static(resolve(root, "frontend/dist")));
app.use((_, res) => {
  res.status(404).json({ error: "Not found" });
});
app.use(errors);
const server = createServer(app);
await attach(server);
let busy = false;
const timer = setInterval(async () => {
  if (busy) return;
  busy = true;
  try {
    await tick();
  } catch (err) {
    console.error(err);
  } finally {
    busy = false;
  }
}, 80);
server.listen(config.port, config.host, () =>
  console.log("Krikbuzz listening", server.address()),
);
process.on("SIGTERM", async () => {
  clearInterval(timer);
  server.close();
  await Promise.allSettled([client.close(), queue.close(), redis.quit()]);
  process.exit();
});
