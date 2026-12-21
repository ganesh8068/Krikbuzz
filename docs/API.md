# HTTP and WebSocket reference

[Project home](../README.md) · [Architecture](ARCHITECTURE.md)

HTTP and WebSocket traffic share one port. Examples use the local demo. Send JSON bodies, keep them under 8,192 characters and use `Authorization: Bearer <token>` for protected requests. Successful HTTP calls return JSON with status 200. The only match ID is `demo`.

## Health and sessions

| Method and route | Input | Result |
| --- | --- | --- |
| GET /api/health | None | `{"status":"ok"}`. This checks HTTP availability only. |
| POST /api/auth/signup | `email`, `password`, `name` | `token` and `user` with id, email, name and role. Role is always fan at signup. |
| POST /api/auth/login | `email`, `password` | A new token and user object |
| POST /api/auth/logout | Current bearer token, empty JSON object | `{"status":"ok"}`. Idempotent, even if the token was already absent. |

Emails are lowercased and limited to 254 characters. Passwords accept 6–256 characters. Names must contain a non-space character and fit within 40 characters. Sessions expire after seven days. The server looks up the role on each request.

```sh
BASE=http://127.0.0.1:3000
curl -s "$BASE/api/health"
curl -s -H 'Content-Type: application/json' -d '{"question":"Who is the top scorer?"}' "$BASE/api/matches/demo/ask"
curl -s "$BASE/api/matches/demo/state"
```

## Match routes

All paths in the table start with `/api/matches/demo`. Separately, `GET /api/matches` returns an array of match snapshots.

| Route | Access | Request and response |
| --- | --- | --- |
| GET /state | Public | Snapshot plus `balls`, filtered to the current round from the latest 300 stored deliveries |
| GET /balls?since=42 | Public | `{"balls":[...]}` ordered by sequence, strictly after 42 across rounds. Omitting since starts at zero. |
| GET /leaderboard | Public | `leaderboard` array with id, name, points, played and rank, up to 100 entries |
| GET /chat | Public | Last 80 `messages` in chronological order |
| POST /chat | Fan or admin | `{"text":"Great shot!"}` → saved chat event. Up to 280 characters, five attempts per rolling ten seconds. |
| POST /reactions | Fan or admin | `{"emoji":"🔥"}` → `{"status":"ok"}`. Choose 🔥 👏 ❤️ 😮 🇮🇳 🇦🇺. Six per rolling five seconds. |
| POST /predictions | Fan or admin | `{"round":2,"innings":1,"over":9,"bucket":"6-10"}` → innings, over and bucket. Supply the current round to reject stale submissions. |
| POST /ask | Public | `{"question":"Last ball?"}` → `answer` string. Maximum 300 characters. Unsupported questions receive a refusal. |
| POST /recap | Public | `{"since":10,"until":22}` → count, summary, score, headline and ai. Interval excludes since and includes until. Both must be safe integers with 0 ≤ since < until ≤ current seq. |
| POST /simulate | Admin | `{}` advances the simulation by one delivery immediately and returns that ball. The automatic clock continues. |

A snapshot contains `id`, `name`, `status`, `seq`, `round`, `innings`, `done`, `sides` and `next`. A signed-in fan can also receive `pick` for the suggested over. The two sides are Australia then India. Use the server-provided `next` object plus a bucket for predictions. When it is null the UI has no suggested over. Valid innings are 1 and 2, overs 1–20 and buckets `0-5`, `6-10` or `11+`. The round field is optional.

## Subscribe and resume

Read the snapshot first. Pass the last applied sequence as `since` to `/ws?matchId=demo&since=N`. Use `wss://` on HTTPS. This browser console example logs live events while the app is open.

```js
const snapshot = await fetch('/api/matches/demo/state').then(r => r.json())
let cursor = snapshot.seq
const socket = new WebSocket(location.origin.replace(/^http/, 'ws') +
  '/ws?matchId=demo&since=' + cursor)
socket.onmessage = ({ data }) => {
  const event = JSON.parse(data)
  if (event.type === 'ball') {
    if (event.seq <= cursor) return
    if (event.seq !== cursor + 1) return socket.close()
    console.log(event.overs, event.score, event.wickets)
    cursor = event.seq
  } else console.log(event)
}
```

For a reconnecting client, persist the cursor after applying a ball. Reopen with that cursor on close. The example stops on a gap. The [app](../frontend/app.js) also retries and reconciles state.

| Event type | Important fields | Client behavior |
| --- | --- | --- |
| ball | seq, round, innings, over, ball, kind, runs, legal, wicket, score, wickets, overs, runRate, overRuns, batter, bowler, commentary, time | Advance cursor once. Live frames may include `state`. Replayed records may omit it. |
| commentary | seq, commentary | Replace the line for the original ball. |
| summary | seq, highlights | Update the three innings highlights. |
| leaderboard | leaderboard | Replace the ranking. |
| chat | id, name, text, time | Append once by message ID. |
| reaction | emoji | Animate temporarily. No replay. |

Only ball events advance the cursor. `kind` is a numeric run value or `W`, `Wd` or `Nb`. A wide and the subsequent legal ball can share a displayed ball number. Identify deliveries by `seq`. Timestamps are Unix milliseconds. The server pings every 20 seconds. Only balls have durable replay. Refresh chat and leaderboard on reconnect.

## Handling errors

Failures use `{"error":"..."}`. Handle 400 for invalid data, 401 for missing or expired credentials, 403 for admin-only actions, 404 for unknown matches, 409 for duplicate email or duplicate/locked predictions, 413 for oversized input, 422 for blocked chat and 429 for throttling. After a prediction conflict, fetch a fresh snapshot before offering another pick.
