import http from "node:http";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { WebSocketServer } from "ws";
import { fresh, deliver, next, buckets, bucket, points } from "./cricket.js";
import { recap, highlights, ask, commentary, fallback, blocked } from "./ai.js";
const db = new DatabaseSync(process.env.DB || new URL("../live.sqlite", import.meta.url));
db.exec(`PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,name TEXT,salt TEXT,hash TEXT,role TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid INTEGER,expires INTEGER);
CREATE TABLE IF NOT EXISTS balls(seq INTEGER PRIMARY KEY,data TEXT);
CREATE TABLE IF NOT EXISTS game(id INTEGER PRIMARY KEY,data TEXT,seq INTEGER,due INTEGER);
CREATE TABLE IF NOT EXISTS picks(round INTEGER,innings INTEGER,over INTEGER,uid INTEGER,bucket TEXT,points INTEGER,PRIMARY KEY(round,innings,over,uid));
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY,uid INTEGER,text TEXT,time INTEGER);
CREATE TABLE IF NOT EXISTS reactions(uid INTEGER,time INTEGER);
CREATE TABLE IF NOT EXISTS attempts(uid INTEGER,time INTEGER);`);
const run = (q, ...a) => db.prepare(q).run(...a),
  get = (q, ...a) => db.prepare(q).get(...a),
  all = (q, ...a) => db.prepare(q).all(...a);
function tx(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const v = fn();
    db.exec("COMMIT");
    return v;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
const state = () => JSON.parse(get("SELECT data FROM game").data);
const replay = (since, until = Number.MAX_SAFE_INTEGER) =>
  all(
    "SELECT data FROM balls WHERE seq>? AND seq<=? ORDER BY seq",
    since,
    until,
  ).map((x) => JSON.parse(x.data));
const board = () =>
  all(
    "SELECT users.id,userS.name,sum(points) points,count(points) played FROM picks JOIN users ON users.id=uid GROUP BY uid ORDER BY points DESC,played,id LIMIT 100",
  ).map((x, i) => ({ ...x, points: x.points || 0, rank: i + 1 }));
const interval = Number(process.env.TEST_INTERVAL) || 2500;
function insert(s, seq) {
  const b = deliver(s, seq);
  b.commentary = fallback(b);
  if (b.finished) {
    const t = s.sides[b.innings - 1],
      a = [...t.bat].sort((a, b) => b.r - a.r)[0];
    b.highlights = [
      t.team + " finished on " + t.runs + "/" + t.wickets,
      a.name + " led with " + a.r + " off " + a.b,
      t.bat.reduce((n, x) => n + x.six, 0) +
        " sixes and " +
        t.extras +
        " extras",
    ];
  }
  run("INSERT INTO balls VALUES(?,?)", seq, JSON.stringify(b));
  return b;
}
tx(() => {
  if (get("SELECT id FROM game")) return;
  let s = fresh(),
    seq = 0;
  while (s.innings === 1 || (s.sides[1].legal < 44 && !s.done))
    insert(s, ++seq);
  run(
    "INSERT INTO game VALUES(1,?,?,?)",
    JSON.stringify(s),
    seq,
    Date.now() + interval,
  );
});
// One durable cursor per match. Replay reads the database until it reaches the live edge.
const wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
const origin = randomBytes(8).toString("hex");
let pub,
  seen = get("SELECT seq FROM game").seq;
function send(ws, data) {
  if (ws.readyState !== 1) return;
  if (ws.bufferedAmount > 4e6) return ws.terminate();
  ws.send(data);
}
function broadcast(msg) {
  const data = JSON.stringify(msg);
  for (const ws of wss.clients) {
    if (msg.type === "ball") {
      if (ws.replaying || ws.seq >= msg.seq) continue;
      ws.seq = msg.seq;
    }
    send(ws, data);
  }
}
function receive(msg) {
  if (msg.type === "ball") {
    if (msg.seq <= seen) return;
    if (msg.seq > seen + 1)
      for (const b of replay(seen, msg.seq - 1)) broadcast(b);
    seen = msg.seq;
  }
  broadcast(msg);
}
function emit(msg) {
  receive(msg);
  pub
    ?.publish("krikbuzz:demo", JSON.stringify({ ...msg, origin }))
    .catch(console.error);
}
if (process.env.REDIS_URL) {
  const { createClient } = await import("redis");
  pub = createClient({ url: process.env.REDIS_URL, disableOfflineQueue: true });
  const sub = pub.duplicate();
  for (const c of [pub, sub]) {
    c.on("error", console.error);
    await c.connect();
  }

  await sub.subscribe("krikbuzz:demo", (raw) => {
    const m = JSON.parse(raw);
    if (m.origin !== origin) receive(m);
  });
}
function tick(force = false) {
  const g = get("SELECT seq,due FROM game");
  if (g.seq > seen) for (const b of replay(seen, g.seq)) receive(b);
  if (!force && g.due > Date.now()) return;
  // Recheck the deadline with the writer lock held, including on Redis peers.
  const b = tx(() => {
    const { data, seq, due } = get("SELECT * FROM game");
    if (!force && due > Date.now()) return;
    const s = JSON.parse(data),
      b = insert(s, seq + 1);
    if (b.end) {
      for (const k of buckets)
        run(
          "UPDATE picks SET points=? WHERE round=? AND innings=? AND over=? AND bucket=?",
          points(k, bucket(b.overRuns)),
          b.round,
          b.innings,
          b.over,
          k,
        );
      if (b.finished)
        run(
          "DELETE FROM picks WHERE round=? AND innings=? AND points IS NULL",
          b.round,
          b.innings,
        );
    }
    run(
      "UPDATE game SET data=?,seq=?,due=?",
      JSON.stringify(s),
      b.seq,
      Date.now() + interval,
    );
    return b;
  });
  if (!b) return;
  const current = state();
  emit({ ...b, state: { ...current, next: next(current) } });
  if (b.end) emit({ type: "leaderboard", leaderboard: board() });
  if (b.finished)
    highlights(current.sides[b.innings - 1], b.highlights).then((lines) => {
      if (!lines) return;
      b.highlights = lines;
      run("UPDATE balls SET data=? WHERE seq=?", JSON.stringify(b), b.seq);
      emit({ type: "summary", seq: b.seq, highlights: lines });
    });
  commentary(b).then((line) => {
    if (!line) return;
    b.commentary = line;
    b.ai = true;
    run("UPDATE balls SET data=? WHERE seq=?", JSON.stringify(b), b.seq);
    emit({ type: "commentary", seq: b.seq, commentary: line });
  });
  return b;
}
setInterval(tick, 75);
const random = () => randomBytes(32).toString("hex"),
  digest = (t) => createHash("sha256").update(t).digest("hex");
const derive = (p, s) => promisify(scrypt)(p, s, 64);
function check(ok, status = 400, message = "Invalid request") {
  if (!ok) throw Object.assign(new Error(message), { status });
}
async function auth({ email, password, name }, signup) {
  check(
    typeof email === "string" &&
      /^\S+@\S+\.\S+$/.test(email) &&
      email.length <= 254 &&
      typeof password === "string" &&
      password.length >= 6 &&
      password.length <= 256,
    400,
    "Enter a valid email and at least 6 password characters.",
  );
  email = email.toLowerCase();
  if (signup) {
    check(typeof name === "string" && name.trim() && name.length <= 40);
    const salt = random(),
      hash = await derive(password, salt);
    check(
      run(
        "INSERT OR IGNORE INTO users(email,name,salt,hash,role) VALUES(?,?,?,?,'fan')",
        email,
        name.trim(),
        salt,
        hash.toString("hex"),
      ).changes,
      409,
      "Email already registered.",
    );
  }
  const u = get("SELECT * FROM users WHERE email=?", email);
  check(
    u &&
      timingSafeEqual(
        await derive(password, u.salt),
        Buffer.from(u.hash, "hex"),
      ),
    401,
    "Incorrect email or password.",
  );
  const token = random();
  run(
    "INSERT INTO sessions VALUES(?,?,?)",
    digest(token),
    u.id,
    Date.now() + 604800000,
  );
  return { token, user: { id: u.id, name: u.name, email, role: u.role } };
}
const since = (url) => {
  const n = Number(url.searchParams.get("since") || 0);
  check(Number.isSafeInteger(n) && n >= 0);
  return n;
};
const assets = new Map();
function asset(url, path, type) {
  assets.set(url, [readFileSync(new URL("../" + path, import.meta.url)), type]);
}
for (const [f, type] of Object.entries({
  "index.html": "text/html; charset=utf-8",
  "app.js": "text/javascript",
  "style.css": "text/css",
  "stadium.svg": "image/svg+xml",
  "sw.js": "text/javascript",
  "icon.svg": "image/svg+xml",
  "manifest.webmanifest": "application/manifest+json",
}))
  asset("/" + f, "frontend/" + f, type);
for (const w of [400, 500, 600, 700, 800])
  asset(
    "/" + w + ".woff2",
    "node_modules/@fontsource/inter/files/inter-latin-" + w + "-normal.woff2",
    "font/woff2",
  );
for (const icon of "bell bell-ring radio messages-square trophy sparkles send map-pin mic x user target chevron-right activity arrow-right log-out refresh-cw chart-no-axes-column".split(
  " ",
))
  asset(
    "/" + icon + ".svg",
    "node_modules/lucide-static/icons/" + icon + ".svg",
    "image/svg+xml",
  );
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost"),
      p = url.pathname,
      post = req.method === "POST";
    const file = assets.get(p === "/" ? "/index.html" : p);
    if (file) {
      res.setHeader("Content-Type", file[1]);
      return res.end(file[0]);
    }
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    const reply = (obj) => res.end(JSON.stringify(obj));
    let raw = "",
      body = {};
    if (post) {
      req.setEncoding("utf8");
      for await (const chunk of req) {
        raw += chunk;
        check(raw.length <= 8192, 413);
      }
      body = JSON.parse(raw || "{}");
      check(body && typeof body === "object");
    }
    if (p === "/api/health") return reply({ status: "ok" });
    if (post && /^\/api\/auth\/(signup|login)$/.test(p))
      return reply(await auth(body, p.endsWith("signup")));
    const u = get(
      "SELECT users.id,name,role FROM sessions JOIN users ON uid=users.id WHERE token=? AND expires>?",
      digest((req.headers.authorization || "").replace(/^Bearer /, "")),
      Date.now(),
    );
    if (post && p === "/api/auth/logout") {
      run(
        "DELETE FROM sessions WHERE token=?",
        digest((req.headers.authorization || "").replace(/^Bearer /, "")),
      );
      return reply({ status: "ok" });
    }
    function snapshot() {
      const { data, seq } = get("SELECT * FROM game"),
        s = JSON.parse(data),
        n = next(s);
      return {
        id: "demo",
        name: "India vs Australia",
        status: "live",
        seq,
        ...s,
        next: n,
        pick:
          u && n
            ? get(
                "SELECT bucket FROM picks WHERE round=? AND innings=? AND over=? AND uid=?",
                n.round,
                n.innings,
                n.over,
                u.id,
              )?.bucket
            : null,
      };
    }
    if (p === "/api/matches") return reply([snapshot()]);
    check(p.startsWith("/api/matches/demo/"), 404, "Match not found");
    const route = p.slice(18);
    if (!post) {
      if (route === "balls") return reply({ balls: replay(since(url)) });
      if (route === "leaderboard") return reply({ leaderboard: board() });
      if (route === "chat")
        return reply({
          messages: all(
            "SELECT chat.id,name,text,time FROM chat JOIN users ON uid=users.id ORDER BY chat.id DESC LIMIT 80",
          ).reverse(),
        });
      if (route === "state")
        return reply(
          tx(() => {
            const s = snapshot();
            return {
              ...s,
              balls: replay(Math.max(0, s.seq - 300), s.seq).filter(
                (b) => b.round === s.round,
              ),
            };
          }),
        );
    }
    if (post && route === "recap") {
      const { since, until } = body;
      check(
        Number.isSafeInteger(since) &&
          since >= 0 &&
          Number.isSafeInteger(until) &&
          until > since &&
          until <= get("SELECT seq FROM game").seq,
      );
      // Yield between batches so a long absence cannot block the live tick.
      const missed = [];
      for (let cursor = since; cursor < until; cursor += 500) {
        missed.push(...replay(cursor, Math.min(cursor + 500, until)));
        if (cursor + 500 < until)
          await new Promise((resolve) => setImmediate(resolve));
      }
      return reply(await recap(missed));
    }
    if (post && route === "ask") {
      check(
        typeof body.question === "string" &&
          body.question.trim() &&
          body.question.length <= 300,
      );
      const s = snapshot();
      return reply({
        answer: await ask(
          s,
          body.question,
          replay(Math.max(0, s.seq - 300), s.seq).filter(
            (b) => b.round === s.round,
          ),
        ),
      });
    }
    check(u, 401, "Sign in to continue.");
    check(post, 405);
    if (route === "reactions") {
      const emoji = body.emoji;
      check(["🔥", "👏", "❤️", "😮", "🇮🇳", "🇦🇺"].includes(emoji));
      tx(() => {
        run("DELETE FROM reactions WHERE time<=?", Date.now() - 5000);
        check(
          get("SELECT count(*) AS n FROM reactions WHERE uid=?", u.id).n < 6,
          429,
          "Give it a moment before reacting again.",
        );
        run("INSERT INTO reactions VALUES(?,?)", u.id, Date.now());
      });
      emit({ type: "reaction", emoji });
      return reply({ status: "ok" });
    }
    if (route === "simulate") {
      check(u.role === "admin", 403, "Admin only");
      return reply(tick(true));
    }
    if (route === "predictions") {
      const { innings, over, bucket: k } = body;
      check(
        buckets.includes(k) &&
          [1, 2].includes(innings) &&
          Number.isInteger(over) &&
          over >= 1 &&
          over <= 20,
      );
      tx(() => {
        const s = state(),
          t = s.sides[innings - 1];
        check(
          !s.done &&
            innings >= s.innings &&
            (innings > s.innings ||
              over > Math.floor(t.legal / 6) + (t.current?.length ? 1 : 0)) &&
            (!body.round || body.round === s.round),
          409,
          "Over locked.",
        );
        check(
          run(
            "INSERT OR IGNORE INTO picks VALUES(?,?,?,?,?,NULL)",
            s.round,
            innings,
            over,
            u.id,
            k,
          ).changes,
          409,
          "Already predicted.",
        );
      });
      emit({ type: "leaderboard", leaderboard: board() });
      return reply({ innings, over, bucket: k });
    }
    if (route === "chat") {
      check(
        typeof body.text === "string" &&
          body.text.trim() &&
          body.text.length <= 280,
      );
      tx(() => {
        run("DELETE FROM attempts WHERE time<=?", Date.now() - 10000);
        check(
          get("SELECT count(*) n FROM attempts WHERE uid=?", u.id).n < 5,
          429,
          "Slow down. Five messages per ten seconds.",
        );
        run("INSERT INTO attempts VALUES(?,?)", u.id, Date.now());
      });
      check(
        !(await blocked(body.text)),
        422,
        "Please keep the chat respectful.",
      );
      const time = Date.now(),
        text = body.text.trim(),
        id = run(
          "INSERT INTO chat(uid,text,time) VALUES(?,?,?)",
          u.id,
          text,
          time,
        ).lastInsertRowid;
      const msg = { type: "chat", id, name: u.name, text, time };
      emit(msg);
      return reply(msg);
    }
    check(false, 404);
  } catch (e) {
    res.statusCode = e.status || (e instanceof SyntaxError ? 400 : 500);
    if (res.statusCode === 500) console.error(e);
    res.end(JSON.stringify({ error: e.status ? e.message : "Request failed" }));
  }
});
server.on("upgrade", (req, socket, head) => {
  try {
    const url = new URL(req.url, "http://localhost"),
      n = since(url);
    check(url.pathname === "/ws" && url.searchParams.get("matchId") === "demo");
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.seq = n;
      ws.replaying = true;
      function pump() {
        if (ws.readyState !== 1) return;
        if (ws.bufferedAmount > 512000) return setTimeout(pump, 20);
        const batch = replay(
          ws.seq,
          Math.min(Number.MAX_SAFE_INTEGER, ws.seq + 256),
        );
        for (const b of batch) {
          send(ws, JSON.stringify(b));
          ws.seq = b.seq;
        }
        if (batch.length === 256) setImmediate(pump);
        else ws.replaying = false;
      }
      pump();
      ws.alive = true;
      ws.on("pong", () => (ws.alive = true));
      ws.on("error", () => ws.terminate());
    });
  } catch {
    socket.destroy();
  }
});
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) ws.terminate();
    else {
      ws.alive = false;
      ws.ping();
    }
  }
}, 20000);
server.listen(process.env.PORT || 3000, process.env.HOST || "127.0.0.1", () =>
  console.log("Krikbuzz listening", server.address()),
);
