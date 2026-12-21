import { MongoClient } from "mongodb";
import { config } from "../config/env.js";
export const client = new MongoClient(config.mongo, {
  serverSelectionTimeoutMS: 5000,
});
export const db = client.db();
export const namespace = "krikbuzz-" + db.databaseName;
