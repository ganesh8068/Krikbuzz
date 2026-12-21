import { DatabaseSync } from "node:sqlite";
import {
  client,
  connect,
  users,
  sessions,
  chat,
  picks,
  balls,
  games,
} from "../dist/models/index.js";
const source = new DatabaseSync(process.argv[2] || "live.sqlite", {
  readOnly: true,
});
const rows = (t) => source.prepare("SELECT * FROM " + t).all();
try {
  await connect();
  await client.withSession((session) =>
    session.withTransaction(async () => {
      for (const c of [users, sessions, chat, picks, balls, games])
        if (await c.findOne({}, { session }))
          throw Error("Refusing to overwrite an existing database");
      const names = new Map();
      for (const { id, ...user } of rows("users")) {
        names.set(id, user.name);
        await users.insertOne({ _id: String(id), ...user }, { session });
      }
      for (const { token, uid, expires } of rows("sessions"))
        if (expires > Date.now())
          await sessions.insertOne(
            { _id: token, uid: String(uid), expires: new Date(expires) },
            { session },
          );
      for (const { id, uid, ...msg } of rows("chat"))
        await chat.insertOne(
          { ...msg, id: String(id), uid: String(uid), name: names.get(uid) },
          { session },
        );
      for (const { uid, ...pick } of rows("picks"))
        await picks.insertOne(
          { ...pick, uid: String(uid), name: names.get(uid) },
          { session },
        );
      const history = rows("balls").map((x) => JSON.parse(x.data));
      const [{ data, seq }] = rows("game");
      if (history.length !== seq) throw Error("Incomplete history");
      await balls.insertMany(history, { session });
      const s = JSON.parse(data);
      for (const t of s.sides) {
        t.current ??= [];
        t.last ??= [];
      }
      await games.insertOne(
        { _id: "demo", seq, s, due: Date.now() + 2500 },
        { session },
      );
    }),
  );
  console.log("Imported deliveries:", await balls.countDocuments());
} finally {
  source.close();
  await client.close();
}
