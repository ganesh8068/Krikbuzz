import { MongoClient } from "mongodb";
import { config } from "../config/env.js";
import type { Ball, Game } from "../modules/matches/cricket.js";
export type User = {
  _id: string;
  name: string;
  email: string;
  salt: string;
  hash: string;
  role: "fan" | "admin";
};
export const client = new MongoClient(config.mongo, {
  serverSelectionTimeoutMS: 5000,
});
const db = client.db();
export const games = db.collection<{
  _id: string;
  s: Game;
  seq: number;
  due: number;
  revision?: number;
}>("games");
export const balls = db.collection<Ball>("balls");
export const users = db.collection<User>("users");
export const sessions = db.collection<{
  _id: string;
  uid: string;
  expires: Date;
}>("sessions");
export const picks = db.collection<{
  uid: string;
  name: string;
  round: number;
  innings: number;
  over: number;
  bucket: string;
  points: number | null;
}>("predictions");
export const chat = db.collection<{
  id: string;
  name: string;
  text: string;
  time: number;
  uid: string;
}>("chat");
export const namespace = "krikbuzz-" + db.databaseName;
export async function connect() {
  await client.connect();
  await Promise.all([
    users.createIndex({ email: 1 }, { unique: true }),
    sessions.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
    balls.createIndex({ seq: 1 }, { unique: true }),
    balls.createIndex({ round: 1, seq: 1 }),
    picks.createIndex(
      { round: 1, innings: 1, over: 1, uid: 1 },
      { unique: true },
    ),
    chat.createIndex({ time: -1 }),
  ]);
}
export async function current() {
  const g = await games.findOne({ _id: "demo" });
  if (!g) throw Error("Game not initialized");
  return g;
}
export const replay = (since: number, until = Number.MAX_SAFE_INTEGER) =>
  balls
    .find({ seq: { $gt: since, $lte: until } }, { projection: { _id: 0 } })
    .sort({ seq: 1 })
    .toArray();
export async function board() {
  const rows = await picks
    .aggregate([
      {
        $group: {
          _id: "$uid",
          name: { $first: "$name" },
          points: { $sum: "$points" },
          played: { $sum: { $cond: [{ $ne: ["$points", null] }, 1, 0] } },
        },
      },
      { $sort: { points: -1, played: 1, _id: 1 } },
      { $limit: 100 },
    ])
    .toArray();
  return rows.map(({ _id, ...r }, i) => ({ ...r, id: _id, rank: i + 1 }));
}
