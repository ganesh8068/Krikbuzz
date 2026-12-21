import { type RequestHandler, type Request } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { current, replay, board, picks, chat, balls } from "../models/index.js";
import { publish, allowed } from "../config/redis.js";
import { check } from "../utils/check.js";
import { identity } from "../middlewares/auth.js";
import { ask, blocked, recap } from "../services/ai.service.js";
import { next } from "../utils/cricket.js";
import { tick, predict } from "../services/match.service.js";

async function snapshot(req: Request) {
  const { s, seq } = await current(),
    n = next(s),
    u = await identity(req);
  const pick = n && u ? await picks.findOne({ ...n, uid: u._id }) : null;
  return {
    id: "demo",
    name: "India vs Australia",
    status: "live",
    seq,
    ...s,
    next: n,
    pick: pick?.bucket ?? null,
  };
}
export const list: RequestHandler = async (req, res) => {
  res.json([await snapshot(req)]);
};

export const state: RequestHandler = async (req, res) => {
  const s = await snapshot(req);
  res.json({
    ...s,
    balls: await balls
      .find(
        { round: s.round, seq: { $lte: s.seq } },
        { projection: { _id: 0 } },
      )
      .sort({ seq: 1 })
      .toArray(),
  });
};
export const history: RequestHandler = async (req, res) => {
  res.json({
    balls: await replay(
      z.coerce
        .number()
        .int()
        .nonnegative()
        .parse(req.query.since ?? 0),
    ),
  });
};
export const leaderboard: RequestHandler = async (_, res) => {
  res.json({ leaderboard: await board() });
};
export const messages: RequestHandler = async (_, res) => {
  res.json({
    messages: (
      await chat
        .find({}, { projection: { uid: 0, _id: 0 } })
        .sort({ time: -1 })
        .limit(80)
        .toArray()
    ).reverse(),
  });
};
export const insights: RequestHandler = async (req, res) => {
  check(await allowed("ai:" + req.ip, 60, 60000), 429, "Try again shortly.");
  const { s, seq } = await current();
  if (req.path === "/ask") {
    const question = z
      .string()
      .trim()
      .min(1)
      .max(300)
      .parse(req.body?.question);
    res.json({
      answer: await ask(
        s,
        question,
        await balls
          .find({ round: s.round, seq: { $lte: seq } })
          .sort({ seq: 1 })
          .toArray(),
      ),
    });
  } else {
    const { since, until } = z
      .object({ since: z.int().nonnegative(), until: z.int().positive() })
      .parse(req.body);
    check(since < until && until <= seq);
    res.json(await recap(await replay(since, until)));
  }
};
export const simulate: RequestHandler = async (_, res) => {
  res.json(await tick(true));
};
export const predictOver: RequestHandler = async (req, res) => {
  const u = res.locals.user;
  const input = z
    .object({
      innings: z.int().min(1).max(2),
      round: z.int().positive().optional(),
      over: z.int().min(1).max(20),
      bucket: z.enum(["0-5", "6-10", "11+"]),
    })
    .parse(req.body);
  await predict(u, input);
  res.json(input);
};
export const postChat: RequestHandler = async (req, res) => {
  const u = res.locals.user;
  const text = z.string().trim().min(1).max(280).parse(req.body?.text);
  check(
    await allowed("chat:" + u._id, 5, 10000),
    429,
    "Five messages per ten seconds.",
  );
  check(!(await blocked(text)), 422, "Please keep the chat respectful.");
  const msg = {
    type: "chat",
    id: randomUUID(),
    name: u.name,
    time: Date.now(),
    text,
  };
  await chat.insertOne({ ...msg, uid: u._id });
  await publish(msg);
  res.json(msg);
};
export const react: RequestHandler = async (req, res) => {
  const u = res.locals.user;
  const emoji = z
    .enum(["🔥", "👏", "❤️", "😮", "🇮🇳", "🇦🇺"])
    .parse(req.body?.emoji);
  check(await allowed("reaction:" + u._id, 6, 5000), 429, "Please slow down.");
  await publish({ type: "reaction", emoji });
  res.json({ status: "ok" });
};
