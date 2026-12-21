# Krikbuzz Live

A mobile-first T20 match centre with a perpetual India–Australia simulation. The players, venue and series labels are demo content. No external sports feed is used.

## Run locally

Use Node 24 with built-in SQLite. In this directory run `npm ci`, then `npm start`. Open http://127.0.0.1:3000. The app serves the browser, HTTP API and WebSocket on one port. Static assets load at startup, so restart after edits.

For AI, start Ollama with `ollama serve` if needed and run `ollama pull qwen3:4b` once. Warm it with `ollama run qwen3:4b "Hello"` before measuring. No cloud credentials are needed. The default endpoint is http://127.0.0.1:11434. Set OLLAMA_URL and MODEL to override it. Prompts target Qwen3. NO_AI=1 selects deterministic fallbacks.

Sign up through **Sign in → Create account**. The server always assigns fan. Grant an existing user admin locally with `node admin.js fan@example.com`. Set DB consistently for both processes. An admin POST to simulate advances one delivery immediately. Passwords use salted scrypt, random session tokens are stored as digests and expire in seven days. Log out revokes this token on the server and clears it across local tabs. Other devices stay signed in. Offline logout clears the local token only.

## Walkthrough

- **Live score** — The first launch seeds an opening innings and part of a chase. Thereafter a delivery is due every 2.5 seconds while the process runs. The game table and immutable delivery sequence advance together in a SQLite WAL transaction. Wides and no-balls add one extra without advancing the legal count. Every wicket is a striker dismissal. This is a simplified simulator without free hits, byes or DRS. The next round starts on the next tick and the sequence never resets.
- **Replay** — GET /api/matches/demo/state gives the current round, its ball history and a consistent sequence. Connect to /ws?matchId=demo&since=N. The hub reads ordered batches of 256 after N and suppresses live sends to the socket until caught up. Incoming balls during replay appear in the next database batch. The last read and transition to live mode are synchronous. Per-socket sequence guards discard duplicates. A slow live socket over 4 MB of buffered data is disconnected to resume from its cursor. Live frames include the scoreboard. The browser reconciles the snapshot on reconnect and uses local storage plus a service worker for offline viewing. The offline score is the last successfully saved snapshot.
- **Predictions** — Innings and overs are one-based. The UI targets the following over. The API accepts any unstarted over in this round, including future innings. The first delivery locks it, even a wide. A unique round/innings/over/user key and a transaction guard concurrent submissions. Extras count toward the total. A partial final over is scored, unplayed picks are voided. The leaderboard accumulates across rounds. Exact, adjacent and opposite buckets earn 10, 3 and 0.
- **Grounding** — Every delivery carries an immediate factual line. Asynchronous Qwen generation uses a constrained set of valid phrases per outcome and optional placeholders filled from that delivery. Variations are cached by outcome and sequence modulo three. A later commentary event replaces the initial line. Historical seed balls use templates. For questions, supported intents include top scorer across both teams, score, batting pair, current rate, target, wickets, total sixes and last ball. Only server-computed facts can be rendered. The model chooses a verified phrasing or maps a limited paraphrase to a known intent. Unsupported questions get a refusal. A finished innings carries three factual highlights, with optional AI selection via a summary event.
- **Moderation** — Authenticated fans get five submissions per sliding ten seconds including rejected attempts. Rules catch common abuse, then Qwen classifies remaining text before persistence. Blocked messages return 422. Timeouts or an unavailable model leave rules-only moderation, template commentary, deterministic highlights and the supported direct questions. Moderation can make mistakes. A public deployment should queue uncertain chat for review.
- **Extras** — The microphone uses browser speech recognition when available. Wicket notifications require permission and an open connected page. There is no background push subscription. Service workers and voice features require localhost or HTTPS.

## Recaps and reactions

On reconnect the browser compares its saved delivery number with the fresh server snapshot. The recap counts runs, wickets and boundaries across that exact gap, even across demo rounds. Qwen selects a headline from up to six recorded moments. If the model cannot respond the latest candidate is used. The AI Recap button summarizes up to 12 recent deliveries in the current match when no automatic recap is open.

Signed-in fans can tap an emoji below the scoreboard to broadcast it to all connected viewers. These reactions are ephemeral and limited to six per five seconds per account. The emoji buttons inside chat still insert text into the draft.

## API

All request and response bodies use JSON. Use Authorization with a Bearer token for chat, predictions and admin simulation. The public demo allows questions.

| Method and path | Payload or response |
| --- | --- |
| GET /api/health | status ok |
| POST /api/auth/signup | email, password (6+ characters), name → token, user |
| POST /api/auth/login | email, password → token, user |
| POST /api/auth/logout | revoke current Bearer token |
| POST /api/matches/demo/recap | since (exclusive), until (inclusive) → count, summary, score, headline, ai |
| POST /api/matches/demo/reactions | emoji → broadcast reaction event |
| GET /api/matches | array of live snapshots including next prediction window |
| GET /api/matches/demo/balls?since=0 | balls array, exclusive lower bound across rounds |
| POST /api/matches/demo/predictions | innings, over, bucket (0-5, 6-10, 11+), optional round |
| GET /api/matches/demo/leaderboard | leaderboard array, top 100 |
| GET or POST /api/matches/demo/chat | latest 80 messages or submit text (280 characters max) |
| POST /api/matches/demo/ask | question → answer |
| POST /api/matches/demo/simulate | admin only, returns the inserted ball |

## Verification and deployment

- `npm test` runs scoring unit tests and an isolated HTTP/WebSocket suite with a temporary database, no model, 50 clients, replay, chat limits, auth, role checks, prediction locks and scoring.
- `node load.js` checks four consecutive balls on each of 50 sockets against the running server. Supply a base URL as an optional argument. Times compare server timestamps with the client clock, so synchronize clocks for remote measurements.
- `node ai-check.js` exercises a warm local model. This is an integration check and depends on hardware and model availability.
- For two local processes, start a dedicated Redis instance, set REDIS_URL to its URL, and launch two copies with different PORT values and the same absolute DB file on the same host. Both check the simulation deadline under a writer lock. Redis distributes live events and a SQLite cursor check repairs missed ball publications. Use a dedicated Redis instance per demo. Run `node redis-check.js` with a separate test Redis (defaults to port 16389) and free ports 3021 and 3022. It checks cross-process chat and delivery sequences.
- For hosting, configure HOST=0.0.0.0, PORT, a writable persistent DB path and private Ollama access. Terminate TLS at a reverse proxy that supports WebSocket upgrades and long idle timeouts. Keep one always-on host with local SQLite storage. Do not share SQLite over a network filesystem. Add edge limits for authentication, AI and replay, backups and monitoring before exposing to the public.

### At 100,000 fans

A single event loop and network interface will saturate on socket writes, especially full scoreboard frames or mass reconnects. Even 3 KB per delivery to 100,000 fans is about 300 MB per tick before transport overhead. Serve compact deltas, shard fan-out across gateways, cache recent replay ranges and stagger reconnects. Move the durable stream to a partitioned log with one writer per match and put account, prediction and chat writes in a shared database. Use worker pools and bounded queues for inference. The current SQLite write lock, synchronous history reads, unbounded disk history, local model throughput and leaderboard refresh per submission are further limits. The local test is not a 100,000-user capacity claim.
