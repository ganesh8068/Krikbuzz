# Architecture and walkthrough

[Project home](../README.md) · [API](API.md) · [Operations](OPERATIONS.md)

## From simulator to phone

```text
React + TypeScript ─── HTTP / ws ─── Express + TypeScript ─── MongoDB replica set
                                           │          │
                                      Redis Pub/Sub   └── Python agent ── Grok
                                           │                   ▲
                                    BullMQ queue ── worker ────┘
```

[Express](../backend/index.ts) serves the Vite build and API. Each Node process checks the simulation deadline about every 80 ms. Concurrent writers update the same game document in a MongoDB transaction. Write conflicts retry, rechecking the deadline. A committed tick stores its delivery, score and any completed prediction results together. The simulator schedules a ball every 2.5 seconds while running. No deliveries are generated while all servers are stopped.

### Persistence

| Collection or service | Contents |
| --- | --- |
| MongoDB users and sessions | Salted scrypt hashes, roles and hashed random session tokens with TTL expiry |
| games and balls | Current state, next deadline and a unique delivery sequence. The worker can enrich stored commentary and highlights. |
| predictions | Unique round, innings, over and user combination, bucket and score |
| chat | Accepted messages and author IDs |
| Redis | Sliding-window request limits, transient Pub/Sub events and BullMQ job data |

The browser stores its last snapshot and session locally. A service worker caches the production interface for offline reading. Offline submissions are not queued.

### How is the score calculated?

Australia bats first. Legal deliveries advance the ball count. Wides and no-balls add one team extra without consuming a legal delivery. Odd runs swap batters, and a completed over swaps ends. The run rate is six times runs divided by legal deliveries. For example, 39 runs at 4.2 overs means 26 legal deliveries and a rate of 9.00. The simulator simplifies dismissals and omits byes, free hits and reviews.

An innings ends after 120 legal balls, ten wickets or a successful chase. The next demo round resets the teams and preserves the increasing sequence. Commentary groups by round, innings and over, so a page can contain more than six deliveries.

### How does a reconnecting fan catch up?

1. Suppose the saved sequence is 81. The browser refreshes the match snapshot, now at 85, and requests a recap for (81, 85]. It subscribes using 81 and ignores replay records already represented by its snapshot.
2. The hub reads ordered batches of up to 256 from MongoDB. A socket catching up skips direct ball broadcasts. Its replay loop rechecks the latest sequence after each batch. Replay pauses above 512,000 buffered bytes. Live clients above 4,000,000 buffered bytes are disconnected.
3. Sequence guards suppress duplicate balls. Gaps or missing state cause the React hook to reconnect and reconcile. Chat and rankings are refreshed separately.

### Why Redis and BullMQ?

Each API instance subscribes to `krikbuzz-<database>:demo`, including the publisher. A committed delivery is published once for subscribers to forward locally. Other events carry chat, reactions, rankings, commentary and summaries. Redis Pub/Sub has no replay. A cursor check every 450 ms repairs missed ball events from MongoDB. Transient events can be lost.

BullMQ uses a separate queue named `krikbuzz-<database>-commentary`. Jobs carry the sequence and use a stable job ID. The worker loads recorded data, requests a decision from the Python agent, persists validated updates and publishes them. The simulator does not wait for inference. If Grok is unavailable the initial factual copy remains. Publication and job submission happen after the database commit, leaving a possible gap on process failure. A durable outbox would close that gap.

### When does a prediction lock?

The UI suggests the next over. The API accepts any unstarted over in the current or future innings of the active round. The first delivery locks that over, even a wide. The write transaction checks the current state and a unique key prevents duplicates. Totals include extras. A correct bucket earns 10, an adjacent bucket 3 and the opposite bucket 0. For 12 runs, `11+` earns 10, `6-10` earns 3 and `0-5` earns 0. The final partial over is scored. Unplayed picks are removed at innings end. Rankings span rounds.

## How does AI avoid inventing stats?

The model cannot directly write the scoreboard or a numeric answer. [The grounding module](../backend/services/ai.service.ts) constrains choices and fills values from recorded events.

| Task | Model role | Fallback |
| --- | --- | --- |
| Commentary | Choose a valid outcome-specific phrase with optional score or over placeholders. Cache variations by outcome and sequence modulo three. | An immediate factual template accompanies every ball. An asynchronous update can replace it. Seed history uses templates. |
| Ask the match | Select a supported statistic or phrasing. Code computes the answer from stored state and current-round deliveries. | Direct supported questions still work. Unknown or unavailable facts receive a refusal. |
| Innings summary | Select three recorded highlights when the innings ends. | Three deterministic highlights |
| Recap | Choose one headline from up to six recent innings endings, wickets or boundaries, falling back to the last delivery when needed. | The server totals the full requested interval and uses the latest candidate. `ai=false` indicates no model selection. |
| Moderation | Classify text after a rule-based abuse check and before storage. | Only rules apply when the model times out or is unavailable. Review this behavior before public use. |

Player queries such as “Mitchell Marsh run”, “How many runs did Marsh score?” and “Gill strike rate” use the current match batting card directly. Ambiguous names prompt clarification. Other supported questions cover score, top scorer, current rate, target, batting pair, wickets, sixes and last ball. This is a limited intent system. A model can still choose the wrong intent or misclassify chat. The rolling chat limit counts valid submissions even when moderation rejects them.

### How does a question become an answer?

[Match questions](../backend/services/match-question.ts) normalize common typos and some Hindi and Hinglish phrases. The server computes batting pair, strike, partnership, dismissals, bowling figures, run rates, over totals, boundaries, extras and chase requirements from the same match snapshot. For unfamiliar phrasing the agent selects a category. The backend ignores any category outside its factual answer map. With no Grok key, the native agent can optionally use a local model for question routing.

## What breaks first at 100,000 fans?

Socket writes, outbound bandwidth and simultaneous reconnects are likely early bottlenecks. A hypothetical 3 KB update sent to 100,000 clients is 300 MB per delivery before overhead. At 2.5 seconds per delivery that averages about 120 MB/s. This is sizing arithmetic, not a benchmark.

Measure event-loop delay, send queues, memory, reconnect bursts and end-to-end latency. Separate gateways, compact score deltas and staggered retries can reduce pressure. For more hosts, use a highly available shared replica set, isolate simulation from web traffic and monitor replay lag. Bound AI queues and archive old rounds. Large history and recap queries, contention on the game document, full scoreboard frames and unbounded history remain constraints.
