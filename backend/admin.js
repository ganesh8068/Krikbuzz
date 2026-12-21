import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(process.env.DB || new URL("../live.sqlite", import.meta.url));
const email = process.argv[2]?.trim().toLowerCase();
if (!email) throw Error("Usage: node backend/admin.js registered-email");
if (
  !db.prepare("UPDATE users SET role='admin' WHERE email=?").run(email).changes
)
  throw Error("Register this email first");
console.log("Admin access granted to", email);
