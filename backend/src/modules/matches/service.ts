import { client, games, balls, picks, current, board } from "../../infra/db.js";
import { queue, publish } from "../../infra/events.js";
import { config } from "../../config/env.js";
import {
  deliver,
  fresh,
  next,
  bucket,
  buckets,
  points,
  type Game,
  type Ball,
} from "./cricket.js";
import { fallback } from "../ai/grounding.js";
function delivery(s: Game, seq: number) {
  const b: Ball = { ...deliver(s, seq), commentary: "" };
  b.commentary = fallback(b);
  if (b.finished) {
    const t = s.sides[b.innings - 1],
      a = [...t.bat].sort((x, y) => y.r - x.r)[0];
    b.highlights = [
      t.team + " finished on " + t.runs + "/" + t.wickets,
      a.name + " led with " + a.r + " off " + a.b,
      t.bat.reduce((n, x) => n + x.six, 0) +
        " sixes and " +
        t.extras +
        " extras",
    ];
  }
  return b;
}
export async function seed() {
  if (await games.findOne({ _id: "demo" })) return;
  const s = fresh(),
    history: Ball[] = [];
  while (s.innings === 1 || (s.sides[1].legal < 44 && !s.done))
    history.push(delivery(s, history.length + 1));
  try {
    await client.withSession((session) =>
      session.withTransaction(async () => {
        await games.insertOne(
          {
            _id: "demo",
            s,
            seq: history.length,
            due: Date.now() + config.interval,
          },
          { session },
        );
        await balls.insertMany(history, { session });
      }),
    );
  } catch (err) {
    if (!(await games.findOne({ _id: "demo" }))) throw err;
  }
}
export async function tick(force = false) {
  if (!force && (await current()).due > Date.now()) return;
  const event = await client.withSession((session) =>
    session.withTransaction(async () => {
      const game = await games.findOne({ _id: "demo" }, { session });
      if (!game || (!force && game.due > Date.now())) return;
      const { s, seq } = game,
        b = delivery(s, seq + 1);
      await games.updateOne(
        { _id: "demo" },
        { $set: { s, seq: b.seq, due: Date.now() + config.interval } },
        { session },
      );
      await balls.insertOne({ ...b }, { session });
      if (b.end) {
        const { round, innings, over } = b;
        for (const k of buckets)
          await picks.updateMany(
            { round, innings, over, bucket: k },
            { $set: { points: points(k, bucket(b.overRuns)) } },
            { session },
          );
        if (b.finished)
          await picks.deleteMany({ round, innings, points: null }, { session });
      }
      return { ...b, state: { ...s, next: next(s) } };
    }),
  );
  if (!event) return;
  publish(event).catch(console.error);
  queue
    .add("enrich", { seq: event.seq }, { jobId: "ball-" + event.seq })
    .catch(console.error);
  if (event.end)
    publish({ type: "leaderboard", leaderboard: await board() }).catch(
      console.error,
    );
  return event;
}
export async function predict(
  user: { _id: string; name: string },
  input: { round?: number; innings: number; over: number; bucket: string },
) {
  await client.withSession((session) =>
    session.withTransaction(async () => {
      // Lock the same document as the delivery writer before checking the over.
      const game = await games.findOneAndUpdate(
        { _id: "demo" },
        { $inc: { revision: 1 } },
        { session, returnDocument: "after" },
      );
      const s = game!.s,
        { innings, over, bucket } = input,
        t = s.sides[innings - 1];
      if (
        s.done ||
        innings < s.innings ||
        (input.round !== undefined && input.round !== s.round) ||
        (innings === s.innings &&
          over <= Math.floor(t.legal / 6) + (t.current.length ? 1 : 0))
      )
        throw Object.assign(Error("Over locked."), { status: 409 });
      await picks.insertOne(
        {
          round: s.round,
          innings,
          over,
          uid: user._id,
          name: user.name,
          bucket,
          points: null,
        },
        { session },
      );
    }),
  );
  await publish({ type: "leaderboard", leaderboard: await board() });
}
