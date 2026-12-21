import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import WebSocket from "ws";
import { deliver, fresh, bucket, points } from "../backend/cricket.js";
const delay = (n) => new Promise((r) => setTimeout(r, n));
test("extras, strike, over boundaries, wicket and buckets", () => {
  const s = fresh();
  const balls = ["Wd", "Nb", 1, 2, 4, 6, 0, "W"].map((k, i) =>
    deliver(s, i + 1, k),
  );
  assert.equal(balls[2].batter, balls[0].batter);
  assert.notEqual(balls[3].batter, balls[2].batter);
  assert.equal(balls[7].overs, "1.0");
  assert.equal(balls[7].overRuns, 15);
  assert.equal(balls[7].wickets, 1);
  assert.deepEqual([5, 6, 10, 11].map(bucket), ["0-5", "6-10", "6-10", "11+"]);
  assert.deepEqual(
    ["0-5", "6-10", "11+"].map((k) => points("0-5", k)),
    [10, 3, 0],
  );
});
test(
  "API, fan-out, replay, prediction scoring, chat and auth",
  { timeout: 35000 },
  async (t) => {
    const dir = mkdtempSync(tmpdir() + "/krik-"),
      DB = dir + "/test.sqlite";
    const proc = spawn(process.execPath, [import.meta.dirname + "/../backend/server.js"], {
      env: {
        ...process.env,
        PORT: "0",
        DB,
        NO_AI: "1",
        REDIS_URL: "",
        TEST_INTERVAL: "2500",
      },
      stdio: ["ignore", "pipe", "inherit"],
    });
    const clients = [];
    t.after(() => {
      clients.forEach((x) => x.terminate());
      proc.kill();
      rmSync(dir, { recursive: true, force: true });
    });
    const port = (await once(proc.stdout, "data"))[0]
      .toString()
      .match(/port: (\d+)/)[1];
    const host = "127.0.0.1:" + port,
      base = "http://" + host + "/api/";
    let token;
    async function call(path, body, status = 200) {
      const r = await fetch(
        base + (path.startsWith("/") ? "matches/demo" + path : path),
        {
          method: body ? "POST" : "GET",
          headers: {
            Authorization: "Bearer " + (token || ""),
            "Content-Type": "application/json",
          },
          body: body && JSON.stringify(body),
        },
      );
      const data = await r.json();
      assert.equal(
        r.status,
        status,
        path + " " + JSON.stringify(data).slice(0, 90),
      );
      return data;
    }
    assert.deepEqual(await call("health"), { status: "ok" });
    await call("/simulate", {}, 401);
    const fan = {
      name: "Test",
      email: "a@b.co",
      password: "secret123",
      role: "admin",
    };
    const a = await call("auth/signup", fan);
    assert.equal(a.user.role, "fan");
    token = (await call("auth/login", fan)).token;
    await call("/simulate", {}, 403);
    const initial = (await call("matches"))[0];
    const connect = async (since) => {
      const ws = new WebSocket(
        "ws://" + host + "/ws?matchId=demo&since=" + since,
      );
      clients.push(ws);
      ws.balls = [];
      ws.on("message", (data) => {
        const b = JSON.parse(data);
        if (b.type === "ball")
          ws.balls.push({ ...b, delay: Date.now() - b.time });
        if (b.type === "chat") ws.chat = b;
      });
      await once(ws, "open");
      return ws;
    };
    const group = await Promise.all(
      Array.from({ length: 50 }, () => connect(initial.seq)),
    );
    while (group.some((w) => w.balls.length < 2)) await delay(25);
    const times = group.flatMap((w) => w.balls.slice(0, 2).map((b) => b.delay));
    console.log("100 deliveries across 50 sockets, max ms", Math.max(...times));
    assert.ok(Math.max(...times) < 1000);
    for (const w of group)
      assert.deepEqual(
        w.balls.slice(0, 2).map((b) => b.seq),
        [initial.seq + 1, initial.seq + 2],
      );
    group[0].close();
    const s = (await call("matches"))[0],
      pick = { ...s.next, bucket: "6-10" };
    await call("/predictions", pick);
    await call("/predictions", pick, 409);
    await call(
      "/predictions",
      { ...pick, over: Math.max(1, pick.over - 2) },
      409,
    );
    await call("/chat", { text: "idiot" }, 422);
    for (let i = 0; i < 4; i++) await call("/chat", { text: "Great game" });
    await call("/chat", { text: "Too fast" }, 429);
    assert.equal(group[1].chat.text, "Great game");
    assert.match(
      (await call("/ask", { question: "Who is the top scorer?" })).answer,
      /runs/,
    );
    assert.match(
      (await call("/ask", { question: "Predict tomorrow" })).answer,
      /only answer/,
    );
    const db = new DatabaseSync(DB);
    db.exec("UPDATE users SET role='admin'");
    db.close();
    let end;
    for (let n = 0; n < 30; n++) {
      const b = await call("/simulate", {});
      if (b.over === pick.over && b.innings === pick.innings && b.end) {
        end = b;
        break;
      }
      if (b.finished) break;
    }
    if (end)
      assert.equal(
        (await call("/leaderboard")).leaderboard[0].points,
        points(pick.bucket, bucket(end.overRuns)),
      );
    const { balls } = await call("/balls?since=" + initial.seq);
    const re = await connect(initial.seq);
    while (re.balls.length < balls.length) await delay(10);
    assert.deepEqual(
      re.balls.slice(0, balls.length).map((x) => x.seq),
      balls.map((x) => x.seq),
    );
  },
);
