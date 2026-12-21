# Krikbuzz Live

Follow a simulated Australia–India T20, inspect each delivery, predict the next over and catch up after a disconnect. The match ID is `demo`. The simulator supplies all scores and player events. It does not use an external sports feed.

## Start the match

Use Node.js 24 and npm. Run these commands in the directory containing `package.json`.

```sh
npm ci
npm start
```

Open [the match centre](http://127.0.0.1:3000/). The first launch creates `live.sqlite`, seeds the first innings and part of the chase, then schedules a delivery every 2.5 seconds while the process runs. Restart after editing browser assets because the server reads them at startup.

**AI is optional for startup.** For the full experience, install Ollama, start `ollama serve` if the service is stopped, then run `ollama pull qwen3:4b` and `ollama run qwen3:4b "Hello"` in another terminal. The server contacts Ollama locally by default. Use `NO_AI=1 npm start` for an explicit offline model fallback. Redis is optional for a single process.

## Explore the app

| What you want to do | Where to go |
| --- | --- |
| Inspect a ball | Tap a scoreboard chip or commentary row. Use Previous ball, Next ball or the arrow keys to compare deliveries. |
| Find an earlier over | Commentary shows one over. Select a chart bar, the over menu or Previous. Filters apply to that over. Back to live resumes automatic tracking. |
| Check batting stats | Open Scorecard. An asterisk marks the striker. The scorecard remains available from the last saved snapshot after a successful online visit. |
| Catch up | Reconnect to see the deliveries you missed. Dismiss the recap and tap AI Recap for up to 12 recent deliveries. |
| Ask a question | Try “Who is the top scorer?” or “What is the target?” Use the microphone in supported browsers. |
| Compete | Choose Sign in → Create account, then select a runs bucket in Predictions. Scores accumulate across demo rounds. |
| Cheer | Tap a reaction below the scoreboard to send it immediately. Emoji in Fan chat go into your draft until you send it. |
| Enable wicket alerts | Tap the bell and grant permission. Keep the page connected. Background push is not implemented. |
| End a session | Log out clears local credentials and revokes the current token when online. Other device sessions stay active. |

## Documentation

- [API and WebSocket reference](docs/API.md) covers endpoints, payloads, authentication, event ordering and errors.
- [Architecture and AI](docs/ARCHITECTURE.md) explains scoring, Redis, recovery, data storage and the 100,000-fan walkthrough.
- [Setup and Render deployment](docs/OPERATIONS.md) lists environment variables, admin access, two-process setup, hosting and troubleshooting.
- [Testing and demo checklist](docs/TESTING.md) includes reproducible checks, observed results and limits of the measurements.

## Project map

| File | Responsibility |
| --- | --- |
| [server.js](server.js) | HTTP, WebSockets, SQLite schema, sessions, simulation clock and optional Redis |
| [cricket.js](cricket.js) | Delivery rules, innings transitions and prediction scoring |
| [ai.js](ai.js) | Ollama prompts, factual constraints, moderation and fallbacks |
| [public/app.js](public/app.js) | Browser state, live updates, reconnect, navigation and interactions |
| [public/index.html](public/index.html) and [styles](public/style.css) | Responsive match centre |
| [public/sw.js](public/sw.js) | Offline asset cache |
| [admin.js](admin.js) | Local role promotion |

Run `npm test` for the isolated suite. The current deployment target is one always-on process with local persistent storage. The included Redis test uses two processes on the same machine.
