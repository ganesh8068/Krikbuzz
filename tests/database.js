import { MongoClient } from "mongodb";
import { randomUUID } from "node:crypto";
const url = new URL(
  process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27018/?replicaSet=rs0",
);
url.pathname = "/test_" + randomUUID();
export const uri = url.toString();
export const db = new MongoClient(uri);
export async function cleanup() {
  try {
    await db.db().dropDatabase();
  } finally {
    await db.close();
  }
}
