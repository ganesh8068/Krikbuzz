import { config } from "../config/env";
import type { Session } from "../types";
export function saved<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}
export async function api<T = unknown>(
  path: string,
  body?: object,
): Promise<T> {
  const token = saved<Session>("auth")?.token;
  const response = await fetch(
    config.api +
      "/" +
      (path.startsWith("auth/")
        ? path
        : "matches/" + encodeURIComponent(config.matchId) + "/" + path),
    {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && token === saved<Session>("auth")?.token) {
      localStorage.removeItem("auth");
      window.dispatchEvent(new Event("session"));
    }
    throw Error(data.error || "Request failed");
  }
  return data;
}
