import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
export const root = fileURLToPath(new URL("../../../", import.meta.url));
dotenv.config({ path: root + ".env", quiet: true });
const e = process.env;
export const config = {
  port: Number(e.PORT ?? 3000),
  host: e.HOST || "127.0.0.1",
  mongo: e.MONGODB_URI || "mongodb://127.0.0.1:27018/krikbuzz?replicaSet=rs0",
  redis: e.REDIS_URL || "redis://127.0.0.1:16379",
  agent: e.AGENT_URL || "http://127.0.0.1:8000",
  interval: Number(e.TEST_INTERVAL) || 2500,
};
