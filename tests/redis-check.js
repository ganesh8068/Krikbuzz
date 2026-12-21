import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { db, uri, cleanup } from "./database.js";
const jobs = [];
try {
  for (const port of [3021, 3022]) {
    let p = spawn(
      process.execPath,
      ["--import", "tsx", import.meta.dirname + "/../backend/src/server.ts"],
      {
        env: {
          ...process.env,
          MONGODB_URI: uri,
          REDIS_URL: process.env.REDIS_URL || "redis://127.0.0.1:16379",
          PORT: port,
          NO_AI: "1",
        },
        stdio: ["ignore", "pipe", "inherit"],
      },
    );
    jobs.push(p);
    console.log(String((await once(p.stdout, "data"))[0]));
  }
  const post = async (path, data, token) =>
    await (
      await fetch("http://127.0.0.1:3021/api/" + path, {
        method: "POST",
        headers: { authorization: "Bearer " + token },
        body: JSON.stringify(data),
      })
    ).json();
  const { token } = await post("auth/signup", {
    email: "user@example.org",
    password: "1234567",
    name: "Test",
  });
  const [{ seq }] = await (
    await fetch("http://127.0.0.1:3021/api/matches")
  ).json();
  const listeners = await Promise.all(
    [3021, 3022].map(async (port) => {
      const w = new WebSocket(
        "ws://127.0.0.1:" + port + "/ws?matchId=demo&since=" + seq,
      );
      w.data = [];
      w.on("message", (m) => w.data.push(JSON.parse(m)));
      await once(w, "open");
      return w;
    }),
  );
  await post("matches/demo/chat", { text: "Great shot" }, token);
  await new Promise((r) => setTimeout(r, 5400));
  for (const w of listeners) {
    console.log(w.data.map((x) => x.seq || x.text));
    assert.equal(w.data.filter((x) => x.text === "Great shot").length, 1);
    assert.deepEqual(
      w.data
        .filter((x) => x.type === "ball")
        .slice(0, 2)
        .map((x) => x.seq),
      [seq + 1, seq + 2],
    );
    w.close();
  }
} finally {
  jobs.forEach((p) => p.kill());
  await cleanup();
}
