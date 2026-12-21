import { users, client } from "../models/index.js";
const email = process.argv[2]?.toLowerCase();
if (!email) throw Error("Provide a registered email");
try {
  const r = await users.updateOne({ email }, { $set: { role: "admin" } });
  if (!r.matchedCount) throw Error("Unknown account");
  console.log("Admin role granted");
} finally {
  await client.close();
}
