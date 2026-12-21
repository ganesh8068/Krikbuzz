import type { Request, RequestHandler } from "express";
import { createHash } from "node:crypto";
import { sessions, users } from "../models/index.js";
import { check } from "../utils/check.js";
export const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export const token = (req: Request) =>
  req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1] || "";
export async function identity(req: Request) {
  if (!token(req)) return null;
  const session = await sessions.findOne({
    _id: digest(token(req)),
    expires: { $gt: new Date() },
  });
  return session ? users.findOne({ _id: session.uid }) : null;
}

export const requireFan: RequestHandler = async (req, res, next) => {
  const user = await identity(req);
  check(user, 401, "Sign in to continue.");
  res.locals.user = user;
  next();
};
export const requireAdmin: RequestHandler = (_, res, next) => {
  check(res.locals.user?.role === "admin", 403, "Admin only");
  next();
};
