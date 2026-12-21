import { db } from "../config/database.js";
import type { Ball, Game } from "../utils/cricket.js";
export const games = db.collection<{
  _id: string;
  s: Game;
  seq: number;
  due: number;
  revision?: number;
}>("games");
export const balls = db.collection<Ball>("balls");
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
