# Verification and demo checklist

[Project home](../README.md) · [Operations](OPERATIONS.md) · [API](API.md)

## Repeatable checks

Run `npm ci` first. Use the project directory as the working directory. The measurements below are from a local documentation verification run. They describe separate checks and should not be combined into one latency figure.

| Command | Prerequisites and scope | Local result |
| --- | --- | --- |
| `npm test` | [Isolated suite](../tests/contract.test.js) with temporary SQLite and model disabled. Checks scoring, auth, roles, replay, chat, predictions and questions. | Two tests passed. 100 deliveries across 50 sockets, maximum 102 ms. |
| `node tests/load.js` | [Live load check](../tests/load.js) against an already running app on port 3000. Opens 50 sockets and checks four consecutive deliveries each. | 200 messages, p95 11 ms, maximum 11 ms. |
| `node tests/ai-check.js` | [Model smoke test](../tests/ai-check.js) with warm Qwen and NO_AI unset. Checks a boundary line, top scorer, a cheer and an insult. | Passed. This small sample does not establish moderation accuracy. |
| `node tests/redis-check.js` | [Two-process check](../tests/redis-check.js) with free ports 3021 and 3022 and dedicated test Redis on 16389. The script starts its own Node processes and temporary database. | Both received “Great shot” once and sequences 178 and 179. Sequence values vary by run. |

To prepare the Redis check, start `redis-server --bind 127.0.0.1 --port 16389` in a separate terminal. Leave REDIS_URL unset or point it to a dedicated test server. The check publishes demo events, so keep it separate from active users.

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
