import dotenv from "dotenv";
import { basename, dirname, resolve } from "node:path";
const base = resolve(import.meta.dirname, "..");
export const backendRoot = basename(base) === "dist" ? dirname(base) : base;
export const root = dirname(backendRoot);
dotenv.config({
  path: resolve(backendRoot, ".env"),
  quiet: true,
});
const e = process.env;
export const config = {
  port: Number(e.PORT ?? 3000),
  host: e.HOST || "127.0.0.1",
  mongo: e.MONGODB_URI || "mongodb://127.0.0.1:27018/krikbuzz?replicaSet=rs0",
  redis: e.REDIS_URL || "redis://127.0.0.1:16379",
  agent: e.AGENT_URL || "http://127.0.0.1:8000",
  noAI: /^(1|true|yes)$/i.test(e.NO_AI ?? ""),
  interval: Number(e.TEST_INTERVAL) || 2500,
};
