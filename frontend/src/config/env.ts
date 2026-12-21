const env = import.meta.env;
const delay = Number(env.VITE_RECONNECT_MS);
export const config = {
  api: (env.VITE_API_URL || "/api").replace(/\/+$/, ""),
  socket: env.VITE_WS_URL || "/ws",
  matchId: env.VITE_MATCH_ID || "demo",
  reconnectMs: Number.isSafeInteger(delay) && delay > 0 ? delay : 1250,
  voiceLanguage: env.VITE_VOICE_LANGUAGE || "en-IN",
  production: env.PROD,
};

export function socketUrl(since: number) {
  const url = new URL(config.socket, location.origin);
  if (url.protocol === "https:") url.protocol = "wss:";
  if (url.protocol === "http:") url.protocol = "ws:";
  url.searchParams.set("matchId", config.matchId);
  url.searchParams.set("since", String(since));
  return url.href;
}
