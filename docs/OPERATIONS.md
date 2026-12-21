# Setup and operations

[Project home](../README.md) · [Tests](TESTING.md) · [Architecture](ARCHITECTURE.md)

## Local Docker stack

Run `docker compose up -d --build` and inspect `docker compose ps`. Only the web service is published to the host, on 127.0.0.1:3000. The Mongo health check initializes a single-member replica set. The local database and Redis containers have no passwords and must remain isolated. Do not expose their ports.

The stack starts with fresh named volumes. The Python agent reads XAI_API_KEY and GROK_MODEL from its service environment. Supply these to Compose through a secure environment. Restart the agent after a secret change. Verify configuration with `docker compose exec agent python -c "import httpx;print(httpx.get('http://localhost:8000/health').json())"`. A configured flag only reports key presence.

## Native development

Use Node 24 and Python 3.12. Install MongoDB 8 with mongosh and Redis 7 or later, or supply equivalent private service URLs. Transactions require a MongoDB replica set. Start each long-running command in its own shell.

```sh
mkdir -p ../krikbuzz-data
mongod --dbpath ../krikbuzz-data --replSet rs0 --bind_ip 127.0.0.1 --port 27018
# On first use only, initialize the new local replica set.
mongosh --port 27018 --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27018"}]})'
redis-server --bind 127.0.0.1 --port 16379 --maxmemory-policy noeviction
```

From the repository root, install dependencies and build the production assets.

```sh
npm ci
npm run build
python3 -m venv agent/.venv
agent/.venv/bin/python -m pip install -r agent/requirements.txt
```

Start the three application processes separately.

```sh
agent/.venv/bin/uvicorn app.main:app --app-dir agent --host 127.0.0.1 --port 8000
npm run worker
npm start
```

Open http://127.0.0.1:3000. For React hot reload, replace npm start with `npm run dev`. Vite uses port 5173 and proxies /api and /ws to 3000. Rebuild the worker after changing its TypeScript sources. Serve the production build for offline testing.

### Configuration

For local configuration, copy each workspace template once. These commands preserve existing files.

    cp -n frontend/.env.example frontend/.env
    cp -n backend/.env.example backend/.env

### Frontend

Edit frontend/.env for browser and Vite settings. VITE_ values are public and embedded during build. Restart Vite for development or rebuild for production. The default same-origin setup uses the Vite proxy during development and Express in production. A separate API origin needs appropriate server CORS and content security policy configuration. Docker excludes local environment files from builds and uses the defaults.

| Variable | Default | Purpose |
| --- | --- | --- |
| VITE_API_URL | /api | API base including the API prefix |
| VITE_WS_URL | /ws | Relative socket path or full WebSocket URL |
| VITE_MATCH_ID | demo | Match used for both HTTP and socket requests. The server currently supports demo. |
| VITE_RECONNECT_MS | 1250 | Delay between connection attempts |
| VITE_VOICE_LANGUAGE | en-IN | Speech recognition locale |
| DEV_PORT | 5173 | Vite development server port |
| DEV_PROXY_TARGET | http://127.0.0.1:3000 | HTTP and WebSocket proxy target |

### Backend and Python agent

The API and worker use backend/.env only, with process variables taking precedence. When changing the local backend port also update DEV_PROXY_TARGET in frontend/.env. The Python service takes environment variables directly. Its example file is a reference, not automatically loaded. Keep the Grok key out of the frontend and Node environment.

| Variable | Default | Purpose |
| --- | --- | --- |
| MONGODB_URI | mongodb://127.0.0.1:27018/krikbuzz?replicaSet=rs0 | API and worker must use the same database |
| REDIS_URL | redis://127.0.0.1:16379 | API, workers and peer processes must share Redis |
| AGENT_URL | http://127.0.0.1:8000 | Internal Python service URL |
| HOST / PORT | 127.0.0.1 / 3000 | Express listener |
| XAI_API_KEY | absent | Python only. Missing key enables factual fallback behavior. |
| LOCAL_ASK_MODEL | unset | Optional Python-only fallback for unfamiliar match questions. With no Grok key, set to qwen3:4b and run Ollama on the same machine as the native agent. The model must already be installed. |
| GROK_MODEL | grok-4.6 | Python only. Choose a model available to the account. |
| NO_AI | 0 | Set to 1 on Node processes for explicit fallback mode |
| TEST_INTERVAL | 2500 | Delivery interval in ms, override only for isolated tests |

### Existing installations

For a one-time import, stop the old app, preserve the original SQLite file and build the new backend. Point MONGODB_URI to an empty database. Before starting the new API run `node backend/scripts/import-sqlite.mjs /absolute/path/live.sqlite` from the repository root. The script reads the source without modifying it and imports users, active sessions, scores, balls, chat and predictions in a transaction. It refuses populated targets. Rolling rate limits reset. Keep the backup until you verify the new state.

Promote an existing account with `npm run admin -w backend -- fan@example.com` from a trusted native shell. For Compose use `docker compose exec web node backend/dist/scripts/admin.js fan@example.com`. Sign-up always grants the fan role.

## Hosted deployment

For Render or another host, deploy the root Dockerfile as a public web service and a separate background worker using `node backend/dist/jobs/worker.js`. Deploy agent/Dockerfile with agent as its build context on a private Python service. Set HOST=0.0.0.0 for the web process and use the supplied PORT. Provide private MongoDB and Redis URLs, a shared database name and the agent's internal URL to both Node processes. Use TLS and a Redis no-eviction policy. This is a deployment plan, not an existing hosted environment.

Check /api/health, a WSS subscription, a prediction, worker completions and reconnect replay. Monitor Redis memory, Mongo transaction retries, lag, Grok costs, timeouts and fallback rates. A second web instance must use the same database and Redis channel. Place the agent behind private networking and authenticated ingress if the network is shared. Its /choose endpoint is designed for trusted callers only.

Before public traffic, configure backups, proxy-aware IP limits, secure secret rotation, abuse review, bounded history exports and retention. Verify failure behavior during Redis or Grok outages. Current moderation falls back to rules on inference failure. A single-member local replica set has no failover. Use a replicated database for production.
