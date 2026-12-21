import { Router, type Request } from "express";
import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { sessions, users, type User } from "../../infra/db.js";
import { allowed } from "../../infra/events.js";
const random = () => randomBytes(32).toString("hex");
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const token = (req: Request) =>
  req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1] || "";
const derive = (password: string, salt: string) =>
  promisify(scrypt)(password, salt, 64) as Promise<Buffer>;
export function check(
  ok: unknown,
  status = 400,
  message = "Invalid request",
): asserts ok {
  if (!ok) throw Object.assign(Error(message), { status });
}
export async function identity(req: Request) {
  if (!token(req)) return null;
  const session = await sessions.findOne({
    _id: digest(token(req)),
    expires: { $gt: new Date() },
  });
  return session ? users.findOne({ _id: session.uid }) : null;
}
export const auth = Router();
auth.post("/logout", async (req, res) => {
  await sessions.deleteOne({ _id: digest(token(req)) });
  res.json({ status: "ok" });
});
auth.post(["/signup", "/login"], async (req, res) => {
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
});
