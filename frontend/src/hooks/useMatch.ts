import { useEffect, useState, useRef, useCallback } from "react";
import type { Match, Ball, Message, Rank, Recap } from "../types";
import { api, saved } from "../services/api";
export function useMatch() {
  const [game, setGame] = useState(() => saved<Match>("match"));
  const current = useRef(game);
  const [online, setOnline] = useState(false),
    [chat, setChat] = useState<Message[]>([]),
    [leaders, setLeaders] = useState<Rank[]>([]);
  const [floaters, setFloaters] = useState<
    { id: number; left: number; emoji: string }[]
  >([]);
  const [recap, setRecap] = useState<{
    title: string;
    data?: Recap;
    error?: boolean;
  } | null>(null);
  const request = useRef(0),
    alerts = useRef(false);
  const summarize = useCallback(
    async (since: number, until: number, missed = true) => {
      const id = ++request.current,
        title =
          (missed ? "While you were away" : "Match recap") +
          " · " +
          (until - since) +
          " deliveries";
      setRecap({ title });
      try {
        const data = await api<Recap>("recap", { since, until });
        if (id === request.current) setRecap({ title, data });
      } catch {
        if (id === request.current) setRecap({ title, error: true });
      }
    },
    [],
  );
  const apply = useCallback((s: Match) => {
    current.current = s;
    setGame(s);
    try {
      localStorage.match = JSON.stringify(s);
    } catch {
      /* Storage may be full. */
    }
  }, []);
  const refresh = useCallback(async () => {
    const s = await api<Match>("state");
    if (!current.current || s.seq >= current.current.seq) apply(s);
  }, [apply]);
  useEffect(() => {
    let disposed = false,
      socket: WebSocket | undefined,
      timer: number,
      serial = 0;
    const offline = () => {
      socket?.close();
      setOnline(false);
    };
    const retry = () => {
      if (!disposed) {
        setOnline(false);
        timer = window.setTimeout(connect, 1250);
      }
    };
    async function connect() {
      if (disposed) return;
      if (!navigator.onLine) return retry();
      try {
        const before = current.current?.seq;
        const snapshot = await api<Match>("state");
        if (disposed) return;
        apply(snapshot);
        if (before && before < snapshot.seq)
          void summarize(before, snapshot.seq);
        const cursor =
          before !== undefined && before <= snapshot.seq
            ? before
            : snapshot.seq;
        const ws = new WebSocket(
          location.origin.replace(/^http/, "ws") +
            "/ws?matchId=demo&since=" +
            cursor,
        );
        socket = ws;
        ws.onclose = retry;
        ws.onopen = () => {
          setOnline(true);
          api<{ leaderboard: Rank[] }>("leaderboard")
            .then((r) => setLeaders(r.leaderboard))
            .catch(() => ws.close());
          api<{ messages: Message[] }>("chat")
            .then((r) =>
              setChat((prev) =>
                [
                  ...r.messages,
                  ...prev.filter((x) => !r.messages.some((y) => y.id === x.id)),
                ].slice(-80),
              ),
            )
            .catch(() => ws.close());
        };
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data),
            s = current.current!;
          if (m.type === "ball") {
            if (m.seq <= s.seq) return;
            if (m.seq !== s.seq + 1 || !m.state) {
              ws.close();
              return;
            }
            const { state, ...delivery } = m;
            const pick =
              JSON.stringify(state.next) === JSON.stringify(s.next)
                ? s.pick
                : null;
            apply({
              ...state,
              seq: m.seq,
              pick,
              balls: [...(state.round === s.round ? s.balls : []), delivery],
            });
            if (m.wicket && alerts.current)
              navigator.serviceWorker.ready.then((r) =>
                r.showNotification("Wicket! " + m.batter, {
                  body: m.bowler + " · " + m.score + "/" + m.wickets,
                }),
              );
          } else if (m.type === "commentary" || m.type === "summary") {
            apply({
              ...s,
              balls: s.balls.map((b: Ball) =>
                b.seq === m.seq
                  ? {
                      ...b,
                      ...(m.type === "summary"
                        ? { highlights: m.highlights }
                        : { commentary: m.commentary }),
                    }
                  : b,
              ),
            });
          } else if (m.type === "chat")
            setChat((prev) =>
              prev.some((x) => x.id === m.id) ? prev : [...prev, m].slice(-80),
            );
          else if (m.type === "leaderboard") setLeaders(m.leaderboard);
          else if (m.type === "reaction") {
            const id = ++serial,
              left = 8 + Math.random() * 82;
            setFloaters((f) => [...f.slice(-11), { id, left, emoji: m.emoji }]);
            setTimeout(
              () => setFloaters((f) => f.filter((x) => x.id !== id)),
              2300,
            );
          }
        };
      } catch {
        retry();
      }
    }
    void connect();
    window.addEventListener("offline", offline);
    return () => {
      disposed = true;
      window.removeEventListener("offline", offline);
      clearTimeout(timer);
      socket?.close();
    };
  }, [apply, summarize]);
  return {
    game,
    online,
    chat,
    leaders,
    refresh,
    floaters,
    alerts,
    recap,
    closeRecap() {
      request.current++;
      setRecap(null);
    },
    summarize,
  };
}
