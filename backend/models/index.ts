import { client } from "../config/database.js";
import { users, sessions } from "./user.model.js";
import { balls } from "./match.model.js";
import { picks } from "./prediction.model.js";
import { chat } from "./chat.model.js";
export { client };
export * from "./user.model.js";
export * from "./match.model.js";
export * from "./prediction.model.js";
export * from "./chat.model.js";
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
