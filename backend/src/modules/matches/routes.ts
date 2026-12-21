import { Router, type Request } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { current, replay, board, picks, chat, balls } from "../../infra/db.js";
import { publish, allowed } from "../../infra/events.js";
import { check, identity } from "../auth/routes.js";
import { ask, blocked, recap } from "../ai/grounding.js";
import { next } from "./cricket.js";
import { tick, predict } from "./service.js";
export const matches = Router();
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
matches.get("/", async (req, res) => {
  res.json([await snapshot(req)]);
});
const demo = Router();
matches.use("/demo", demo);
demo.get("/state", async (req, res) => {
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
});
demo.get("/balls", async (req, res) => {
  res.json({
    balls: await replay(
      z.coerce
        .number()
        .int()
        .nonnegative()
        .parse(req.query.since ?? 0),
    ),
  });
});
demo.get("/leaderboard", async (_, res) => {
  res.json({ leaderboard: await board() });
});
demo.get("/chat", async (_, res) => {
  res.json({
    messages: (
      await chat
        .find({}, { projection: { uid: 0, _id: 0 } })
        .sort({ time: -1 })
        .limit(80)
        .toArray()
    ).reverse(),
  });
});
demo.post(["/ask", "/recap"], async (req, res) => {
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
});
demo.post(
  ["/simulate", "/chat", "/reactions", "/predictions"],
  async (req, res) => {
    const u = await identity(req);
    check(u, 401, "Sign in to continue.");
    switch (req.path) {
      case "/simulate":
        check(u.role === "admin", 403, "Admin only");
        res.json(await tick(true));
        break;
      case "/predictions": {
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
        break;
      }
      case "/chat": {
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
        break;
      }
      case "/reactions": {
        const emoji = z
          .enum(["🔥", "👏", "❤️", "😮", "🇮🇳", "🇦🇺"])
          .parse(req.body?.emoji);
        check(
          await allowed("reaction:" + u._id, 6, 5000),
          429,
          "Please slow down.",
        );
        await publish({ type: "reaction", emoji });
        res.json({ status: "ok" });
      }
    }
  },
);
