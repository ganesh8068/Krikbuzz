# Krikbuzz Live

Follow a simulated Australia–India T20, inspect each delivery, predict the next over and catch up after a disconnect. The match ID is `demo`. The simulator supplies all scores and player events. It does not use an external sports feed.

## Start the stack

From the repository root, run `docker compose up --build -d` with Docker running. Open [the match centre](http://127.0.0.1:3000/). Compose starts MongoDB as a single-member replica set, Redis, the Python agent, a BullMQ worker and the Node web service. The browser and API use the same origin. Stop with `docker compose down`. Named volumes retain data.

The app works with deterministic fallbacks by default. To use Grok, supply `XAI_API_KEY` to Compose from a private environment or secret manager. Only the Python container receives the key. You can override `GROK_MODEL`. Never put the key in React or commit it. Enabling Grok sends prompts, including submitted questions and chat for moderation, to xAI and can incur charges.

Prefer native development? See [installation, local services and migration](docs/OPERATIONS.md). Use Node 24, Python 3.12, a MongoDB replica set and Redis. After `npm ci` and `npm run build`, run `npm start` and `npm run worker` in separate terminals alongside the Python service.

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

| Location | Responsibility |
| --- | --- |
| [frontend](frontend/) | React 19, TypeScript and Vite. Components, match features, hooks, API client and PWA assets |
| [backend/index.ts](backend/index.ts) and [socket.ts](backend/socket.ts) | Express entry point, WebSocket server, replay and live events |
| [config](backend/config/) | Environment variables, MongoDB, Redis and BullMQ |
| [routes](backend/routes/) | HTTP endpoints and middleware bindings |
| [controllers](backend/controllers/) | Request validation, service calls and JSON responses |
| [middlewares](backend/middlewares/) | Session lookup, fan and admin permissions, error responses |
| [models](backend/models/) | MongoDB user, session, game, delivery, prediction and chat collections and indexes |
| [services](backend/services/) | Match transactions, simulator and grounded AI decisions |
| [utils](backend/utils/) | Cricket scoring rules and shared checks |
| [jobs](backend/jobs/) | Independent commentary and summary worker |
| [public](backend/public/) | Server-owned static files. React assets stay in the frontend workspace. |
| [agent](agent/) | Python FastAPI service, constrained Grok Responses API calls and mocked tests |
| [tests](tests/) | Contract tests, load checks and Redis verification |
| [compose.yaml](compose.yaml) | Local service topology and persistent volumes |

The [verification workflow](.github/workflows/verify.yml) describes the CI checks. The Compose stack is for local use. Production requires protected databases, secrets, ingress, observability and load testing.

## Environment files

For native development, copy [frontend/.env.example](frontend/.env.example) to <code>frontend/.env</code> and [backend/.env.example](backend/.env.example) to <code>backend/.env</code>. Git ignores both local files. Restart Vite or rebuild the frontend after changing browser settings. Restart the API and worker after changing backend settings. Process variables override file values. Keep the Grok key in the Python agent environment. Both Node workspaces share the [root lockfile](package-lock.json).
