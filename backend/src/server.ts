import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import { createServer } from "node:http";
import { ZodError } from "zod";
import { config, root } from "./config/env.js";
import { client, connect } from "./infra/db.js";
import { redis, queue } from "./infra/events.js";
import { attach } from "./realtime/hub.js";
import { auth } from "./modules/auth/routes.js";
import { matches } from "./modules/matches/routes.js";
import { seed, tick } from "./modules/matches/service.js";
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
app.use(express.static(root + "frontend/dist"));
app.use((_, res) => {
  res.status(404).json({ error: "Not found" });
});
const errors: ErrorRequestHandler = (err, _, res, _next) => {
  const status =
    err instanceof ZodError
      ? 400
      : err.code === 11000
        ? 409
        : err.status || 500;
  if (status >= 500) console.error(err);
  res
    .status(status)
    .json({
      error:
        status === 409
          ? "Already registered, predicted or over locked."
          : status === 400
            ? "Invalid request"
            : status >= 500
              ? "Service unavailable"
              : err.message,
    });
};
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
