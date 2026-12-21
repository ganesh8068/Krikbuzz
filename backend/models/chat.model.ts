import { db } from "../config/database.js";
export const chat = db.collection<{
  id: string;
  name: string;
  text: string;
  time: number;
  uid: string;
}>("chat");
