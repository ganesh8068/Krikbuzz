import type { RequestHandler } from "express";
import { check } from "../utils/check.js";
import { digest, token } from "../middlewares/auth.js";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { sessions, users, type User } from "../models/index.js";
import { allowed } from "../config/redis.js";
const random = () => randomBytes(32).toString("hex");
const derive = (password: string, salt: string) =>
  promisify(scrypt)(password, salt, 64) as Promise<Buffer>;
export const logout: RequestHandler = async (req, res) => {
  await sessions.deleteOne({ _id: digest(token(req)) });
  res.json({ status: "ok" });
};
export const authenticate: RequestHandler = async (req, res) => {
  check(await allowed("auth:" + req.ip, 30, 60000), 429, "Please retry later.");
  const { email, password } = z
    .object({
      email: z.email().max(254).toLowerCase(),
      password: z.string().min(6).max(256),
    })
    .parse(req.body);
  let u: User | null;
  if (req.path === "/signup") {
    const name = z.string().trim().min(1).max(40).parse(req.body.name),
      salt = random();
    u = {
      _id: random(),
      email,
      name,
      salt,
      role: "fan",
      hash: (await derive(password, salt)).toString("hex"),
    };
    await users.insertOne(u);
  } else {
    u = await users.findOne({ email });
    check(
      u &&
        timingSafeEqual(
          await derive(password, u.salt),
          Buffer.from(u.hash, "hex"),
        ),
      401,
      "Incorrect email or password.",
    );
  }
  const raw = random();
  await sessions.insertOne({
    _id: digest(raw),
    uid: u._id,
    expires: new Date(Date.now() + 604800000),
  });
  res.json({
    token: raw,
    user: { id: u._id, email, name: u.name, role: u.role },
  });
};
