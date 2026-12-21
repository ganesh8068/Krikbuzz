# Architecture and walkthrough

[Project home](../README.md) · [API](API.md) · [Operations](OPERATIONS.md)

## From simulator to phone

```text
Browser ── HTTP and WebSocket ── Node.js server ── local SQLite WAL
                                     │    │
                                     │    └── Ollama for constrained AI tasks
                                     └── optional Redis Pub/Sub ── second Node process
```

The browser uses HTML, CSS and JavaScript modules. Node serves the assets, handles HTTP and uses `ws` for delivery. There is one simulation clock per process. Each checks the deadline every 75 ms and checks it again under a SQLite write lock. The winning process stores the delivery and updated scoreboard together before broadcasting. The default interval is 2,500 ms. A stopped process produces no history for its downtime.

### Which data survives a restart?

| SQLite table | Meaning |
| --- | --- |
| users, sessions | Fan/admin accounts, salted scrypt password hashes, hashed random tokens and expiry |
| game | Current scoreboard JSON, highest sequence and next delivery deadline |
| balls | Ordered delivery JSON. Commentary and highlights may be enriched later. |
| picks | One bucket and optional score per round, innings, over and user |
| chat | Accepted text, author ID and timestamp |
| attempts, reactions | Per-user timestamps for separate rolling limits. Reaction emoji are transient. |

Keep the database on durable storage. The browser stores the last snapshot and session locally. A service worker caches interface assets for offline reading. Offline submissions are not queued.

### How is the score calculated?

Australia bats first. Legal deliveries advance the ball count. Wides and no-balls add one team extra without consuming a legal delivery. Odd runs swap batters, and a completed over swaps ends. The run rate is six times runs divided by legal deliveries. For example, 39 runs at 4.2 overs means 26 legal deliveries and a rate of 9.00. The simulator simplifies dismissals and omits byes, free hits and reviews.

An innings ends after 120 legal balls, ten wickets or a successful chase. The next demo round resets the teams and preserves the increasing sequence. Commentary groups by round, innings and over, so a page can contain more than six deliveries.

### How does a reconnecting fan catch up?

1. The client saves its latest applied sequence with the local score. Suppose it saved 81 and reconnects at 85.
2. The server reads records 82–85 in order. It reads up to 256 at a time and skips direct live ball sends to a socket during replay. New commits are included in subsequent reads or sent live after the final synchronous handoff.
3. The socket rejects duplicate sequences. Replay pauses above 512,000 buffered bytes. A live socket exceeding 4,000,000 buffered bytes is terminated so it can reconnect.
4. The browser separately refreshes the snapshot, chat and leaderboard. It requests a recap for the saved-to-snapshot gap, here `(81, 85]`. Its own cursor prevents duplicate application. A sequence gap triggers another reconnect.

### Why use Redis?

A WebSocket belongs to the process that accepted it. Each process sends events to its own clients and publishes them on `krikbuzz:demo`. Other subscribers broadcast to their clients. An origin marker prevents a publisher echo and ball sequences suppress duplicates. Redis carries balls, commentary, summaries, ranking updates, chat and reactions.

Redis Pub/Sub provides transient distribution. SQLite remains the source for replay and prediction locks. A periodic database cursor check can recover missed ball publications. Some recovered frames lack the full live state, so clients refresh the snapshot. During a Redis interruption other event types may be missed. Use a dedicated Redis instance because the channel is fixed. Both processes need the same local database. There is no Redis cache, sorted-set leaderboard or background job queue in this build.

### When does a prediction lock?

The UI suggests the next over. The API accepts any unstarted over in the current or future innings of the active round. The first delivery locks that over, even a wide. The write transaction checks the current state and a unique key prevents duplicates. Totals include extras. A correct bucket earns 10, an adjacent bucket 3 and the opposite bucket 0. For 12 runs, `11+` earns 10, `6-10` earns 3 and `0-5` earns 0. The final partial over is scored. Unplayed picks are removed at innings end. Rankings span rounds.

## How does AI avoid inventing stats?

The model cannot directly write the scoreboard or a numeric answer. [ai.js](../backend/ai.js) constrains choices and fills values from recorded events.

| Task | Model role | Fallback |
| --- | --- | --- |
| Commentary | Choose a valid outcome-specific phrase with optional score or over placeholders. Cache variations by outcome and sequence modulo three. | An immediate factual template accompanies every ball. An asynchronous update can replace it. Seed history uses templates. |
| Ask the match | Select a supported statistic or phrasing. Code computes the answer from stored state and recent current-round deliveries. | Direct supported questions still work. Unknown or unavailable facts receive a refusal. |
| Innings summary | Select three recorded highlights when the innings ends. | Three deterministic highlights |
| Recap | Choose one headline from up to six recent innings endings, wickets or boundaries, falling back to the last delivery when needed. | The server totals the full requested interval and uses the latest candidate. `ai=false` indicates no model selection. |
| Moderation | Classify text after a rule-based abuse check and before storage. | Only rules apply when the model times out or is unavailable. Review this behavior before public use. |

The supported questions cover score, top scorer, current rate, target, batting pair, wickets, sixes and last ball. This is a limited intent system. A model can still choose the wrong intent or misclassify chat. The rolling chat limit counts valid submissions even when moderation rejects them.

## What breaks first at 100,000 fans?

Socket writes, outbound bandwidth and simultaneous reconnects are likely early bottlenecks. A hypothetical 3 KB update sent to 100,000 clients is 300 MB per delivery before overhead. At 2.5 seconds per delivery that averages about 120 MB/s. This is sizing arithmetic, not a benchmark.

Measure event-loop delay, send queues, memory, reconnect bursts and end-to-end latency. Separate gateways, compact score deltas and staggered retries can reduce pressure. Before adding hosts, move durable data to shared storage, coordinate one writer per match and provide durable replay. Bound AI queues and archive old rounds. The current synchronous history queries, long recap requests, single SQLite writer and unbounded history remain constraints.
