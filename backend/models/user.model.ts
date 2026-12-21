import { db } from "../config/database.js";
export type User = {
  _id: string;
  name: string;
  email: string;
  salt: string;
  hash: string;
  role: "fan" | "admin";
};
export const users = db.collection<User>("users");
export const sessions = db.collection<{
  _id: string;
  uid: string;
  expires: Date;
}>("sessions");
