# Verification and demo checklist

[Project home](../README.md) · [Operations](OPERATIONS.md) · [API](API.md)

## Repeatable checks

Native checks use Node 24, `npm ci` and the services in [Operations](OPERATIONS.md). Use a dedicated test replica set and Redis. `TEST_MONGO_URI` defaults to `mongodb://127.0.0.1:27018/?replicaSet=rs0`. A random test database is created and dropped. Tests need permissions for those operations. Set REDIS_URL explicitly for non-default Redis ports.

| Command | Scope | Local migration verification |
| --- | --- | --- |
| `npm run build` | Strict TypeScript checks and Vite production build | Passed |
| `npm test` | Temporary Mongo database, auth, roles, locks, chat, scoring, replay and 50 clients | Passed, 100 messages and 35 ms maximum |
| `node tests/redis-check.js` | Two local processes on ports 3021 and 3022, shared replica set and Redis | Both got the chat once and identical sequences |
| `node tests/load.js` | Four deliveries each on 50 sockets against the running web server | 200 messages, p95 and maximum 70 ms |
| `cd agent && .venv/bin/python -m unittest` | No-key fallback and mocked Responses API including invalid indices | Passed |
| `node --import tsx tests/ai-check.js` | Requires a running agent with a real key and can incur charges | Requires a working Groq account |

Compose users can run `docker compose run --rm --build verify` after starting the stack. The migration was tested using native services. Compose configuration was parsed but containers were not run. The browser walkthrough covered desktop and mobile interactions, reactions, logout and offline recovery.

For hosted testing run `node tests/load.js https://your-service.example` against your own deployment. Replace the example hostname. Synchronize clocks because latency is calculated using the server timestamp and client receipt time. The script checks ordered delivery and a maximum below one second. It is a short WebSocket check, not a browser rendering, sustained chat or AI throughput test. No Render concurrency limit was measured.

## Browser walkthrough

Use two browser profiles or separate private windows for independent sessions. Preload the app online before testing the offline cache.

1. **Live play.** Confirm both sessions receive the same score. Check that a wide or no-ball adds a run without increasing legal deliveries. Tap a ball to inspect the score at that moment.
2. **Commentary.** Select an earlier over, wait for a live delivery and verify that the selected over stays fixed. Filter boundaries or wickets. Return to live. Confirm pagination does not appear in Scorecard or Fan chat.
3. **Predictions.** Register a fan and choose a bucket. Check that a second pick for the same over fails. At over end verify 10, 3 or 0 points. Use the server-provided next over because time continues during the test.
4. **Chat and reactions.** Send a chat and verify that both profiles see it. Tap a reaction under the scoreboard and confirm it floats in both windows without adding a chat row. Verify that chat emoji only update the draft.
5. **Recovery.** Take one profile offline, reload and inspect the saved scorecard. Leave the server running for several deliveries. Reconnect and compare the recap with GET /api/matches/demo/balls?since=N, stopping at the sequence captured on reconnect. Dismiss the recap and request a manual one.
6. **Grounding.** Ask for the top scorer and compare with both batting tables. Ask for tomorrow’s weather and check for a refusal. Compare the recap totals with the stored deliveries. The fallback should retain the same totals.
7. **Logout.** Log out and confirm protected actions require sign-in. Reuse the revoked token only in an isolated test and verify HTTP 401. A signed-in fan calling simulate should receive 403.
8. **Mobile and accessibility.** Repeat at a narrow width. Check keyboard navigation, arrow keys in delivery details, Escape to dismiss and reduced motion for reactions. Verify notification and microphone permission handling where supported.

## Before claiming a larger capacity

Use a staging environment with realistic clients, authentication, predictions, chat and questions. Increase concurrent viewers in steps. Hold each level long enough to observe multiple overs and a reconnect burst. Record missing or duplicated sequences, maximum latency, p95 latency, CPU, memory, event-loop delay, disk usage and outbound bandwidth. Stop increasing load if a client misses a ball or the one-second target fails.
