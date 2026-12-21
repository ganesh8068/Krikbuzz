import { Redis } from "ioredis";
import { config } from "../config/env.js";
import { namespace } from "./db.js";
import { Queue } from "bullmq";
import { randomUUID } from "node:crypto";
export const redis = new Redis(config.redis, { maxRetriesPerRequest: 1 });
export const channel = namespace + ":demo";
export const queueName = namespace + "-commentary";
export const connection = {
  host: new URL(config.redis).hostname,
  port: Number(new URL(config.redis).port || 6379),
  username: decodeURIComponent(new URL(config.redis).username) || undefined,
  password: decodeURIComponent(new URL(config.redis).password) || undefined,
  db: Number(new URL(config.redis).pathname.slice(1) || 0),
  ...(config.redis.startsWith("rediss:") ? { tls: {} } : {}),
};
export const queue = new Queue(queueName, {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 1000 },
    removeOnComplete: 500,
    removeOnFail: 500,
  },
});
export const publish = (event: object) =>
  redis.publish(channel, JSON.stringify(event));
export async function allowed(key: string, limit: number, window: number) {
  const n = await redis.eval(
    `
 local k=KEYS[1]
 redis.call('ZREMRANGEBYSCORE',k,0,ARGV[1]-ARGV[2])
 if redis.call('ZCARD',k)>=tonumber(ARGV[3]) then return 0 end
 redis.call('ZADD',k,ARGV[1],ARGV[4])
 redis.call('PEXPIRE',k,ARGV[2])
 return 1`,
    1,
    channel + ":" + key,
    Date.now(),
    window,
    limit,
    randomUUID(),
  );
  return n === 1;
}
