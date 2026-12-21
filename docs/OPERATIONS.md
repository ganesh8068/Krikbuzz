# Setup and operations

[Project home](../README.md) · [Tests](TESTING.md) · [Architecture](ARCHITECTURE.md)

## Runtime configuration

Use Node 24 and run commands from the repository root. The server reads process environment variables directly. It does not load a local environment file automatically.

| Variable | Default | Purpose |
| --- | --- | --- |
| HOST | 127.0.0.1 | Bind address. Use 0.0.0.0 on Render. |
| PORT | 3000 | Shared HTTP and WebSocket port |
| DB | live.sqlite | Writable SQLite path. Use an absolute path for persistent storage and shared local processes. |
| REDIS_URL | unset | Enable the optional publisher and subscriber. Leave unset for one instance. |
| OLLAMA_URL | http://127.0.0.1:11434 | Private Ollama base URL without /api/generate |
| MODEL | qwen3:4b | Ollama model. Prompts target Qwen3. |
| NO_AI | unset | Set to 1 for fallbacks. Unset to enable AI. Even the string 0 is truthy. |
| TEST_INTERVAL | 2500 | Milliseconds between scheduled deliveries. Leave unset outside isolated tests. |

Set variables before process launch. For example, `DB="$PWD/demo.sqlite" NO_AI=1 npm start` starts a separate demo database.

### Roles

Register the intended account in the app. From a trusted shell on the same host, promote that registered email with the same DB path used by the server.

```sh
DB="$PWD/live.sqlite" node backend/admin.js fan@example.com
```

No public route grants roles. An admin can advance play with POST /api/matches/demo/simulate. Avoid doing this during latency measurements. Log out revokes the current session when connected. An offline logout leaves the server token valid until expiry or revocation.

### Two local processes with Redis

Use a dedicated Redis instance on the same development machine. These example commands use separate terminals and an isolated SQLite file. Both Node processes must run from the same directory.

```sh
# Terminal 1
redis-server --bind 127.0.0.1 --port 16379

# Terminal 2
DB="$PWD/two.sqlite" REDIS_URL=redis://127.0.0.1:16379 PORT=3011 npm start

# Terminal 3
DB="$PWD/two.sqlite" REDIS_URL=redis://127.0.0.1:16379 PORT=3012 npm start
```

Open both local ports. Sign in on one, send a chat and watch the second. Both should receive the same ball sequence and one copy of the message. Stop these foreground processes with Ctrl+C. The automated Redis check uses another port and its own database. Never connect unrelated demos to the same channel.

## Render deployment plan

This is a setup guide. No public deployment or hosted capacity measurement is included.

1. Connect the repository to a [Render Web Service](https://render.com/docs/web-services). Select the repository root containing package.json, frontend and backend and use the Node runtime. Set the build command to `npm ci` and the start command to `npm start`.
2. Set [NODE_VERSION](https://render.com/docs/node-version) to a supported Node 24 release, for example `24.16.0`. Set `HOST=0.0.0.0` and use the platform-provided PORT. Set the health check path to `/api/health`.
3. Use one paid, always-on instance with a [persistent disk](https://render.com/docs/disks) mounted at `/var/data`. Set `DB=/var/data/live.sqlite`. The database directory must exist and be writable. The [free service](https://render.com/docs/free) spins down after 15 idle minutes and cannot attach a persistent disk.
4. Set OLLAMA_URL to an Ollama service reachable privately from the hosted app and configure MODEL. The host's loopback address cannot reach a laptop. If inference is unavailable, explicitly use NO_AI=1 for a fallback-only demo. An unrelated hosted LLM API needs an adapter.
5. Leave REDIS_URL unset for this single instance. A Render disk can serve only one instance. Adding Redis alone cannot make SQLite available to additional hosts. Migrate to a shared transactional database and coordinate simulation ownership before scaling out.
6. Verify health, signup, WSS delivery, reconnect and persistence across a service restart. Use [secure WebSockets](https://render.com/docs/websocket) through the same public hostname. Run the [load check](TESTING.md) from a separate machine with synchronized time before reporting capacity.

Before public traffic, protect inference and database access, add request limits for authentication, questions and history, configure backups and test restoration. Monitor disk growth, errors and p95 delivery latency. Avoid logging bearer tokens. The browser currently stores session tokens in local storage. Review script security and moderation fallback before production use.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| No new deliveries | Check /api/health, then the WebSocket upgrade, matchId and last sequence. A healthy HTTP response alone does not test the simulator. |
| Old browser UI | Restart Node after asset edits. Reload online and verify the service worker cache version. |
| AI recap shows Highlight | Verify Ollama is reachable, the model is pulled and warm, and NO_AI is unset. A model timeout preserves computed stats. |
| Chat missing on a second process | Check both DB paths, Redis URLs and subscriber connectivity. Different ports have separate browser storage. |
| Data disappears on restart | Check DB points inside the persistent mount. Back up with SQLite-aware tooling so WAL data is included. |
| Voice or alerts missing | Use localhost or HTTPS, check browser support and permissions, and keep the tab connected for alerts. |
