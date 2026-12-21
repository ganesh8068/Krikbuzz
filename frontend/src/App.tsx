import { useEffect, useState } from "react";
import { api, saved } from "./services/api";
import { useMatch } from "./hooks/useMatch";
import { Login, Chat, Ask, reactions } from "./features/Fan";
import { Score, Scorecard, Details } from "./features/Score";
import { Commentary } from "./features/Commentary";
import type { Session } from "./types";
export default function App() {
  const {
    game: g,
    online,
    chat,
    leaders,
    refresh,
    floaters,
    recap,
    closeRecap,
    summarize,
    alerts,
  } = useMatch();
  const [session, setSession] = useState(() => saved<Session>("auth")),
    [login, setLogin] = useState(false),
    [notice, toast] = useState(""),
    [tab, setTab] = useState("feed"),
    [nav, setNav] = useState("live"),
    [detail, inspect] = useState(0),
    [notify, toggle] = useState(false);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => toast(""), 3200);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    const update = () => {
      setSession(saved("auth"));
      void refresh().catch(() => {});
    };
    const storage = (e: StorageEvent) => {
      if (e.key === "auth") update();
    };
    window.addEventListener("storage", storage);
    window.addEventListener("session", update);
    return () => {
      window.removeEventListener("storage", storage);
      window.removeEventListener("session", update);
    };
  }, [refresh]);
  function save(s: Session | null) {
    if (s) localStorage.auth = JSON.stringify(s);
    else localStorage.removeItem("auth");
    setSession(s);
    setLogin(false);
    void refresh().catch(() => {});
  }
  async function submit(path: string, body: object) {
    if (!session) {
      setLogin(true);
      return false;
    }
    try {
      await api(path, body);
      return true;
    } catch (err) {
      toast((err as Error).message);
      return false;
    }
  }
  const n = g?.next;
  return (
    <>
      <header>
        <div className="wrap bar">
          <a href="/" className="brand">
            <img src="/icon.svg" width="32" alt="" />
            Krikbuzz<span>Live</span>
          </a>
          <nav>
            {[
              ["live", "radio", "Match centre"],
              ["picks", "target", "Predictions"],
              ["chat", "chat", "Fan chat"],
            ].map(([go, icon, label]) => (
              <button
                key={go}
                data-go={go}
                className={nav === go ? "active" : ""}
                onClick={() => {
                  setNav(go);
                  if (go !== "picks") setTab(go === "chat" ? "chat" : "feed");
                  requestAnimationFrame(() =>
                    document
                      .querySelector(
                        go === "picks"
                          ? "#picks"
                          : go === "chat"
                            ? "#stream"
                            : "header",
                      )
                      ?.scrollIntoView({
                        block: go === "live" ? "start" : "center",
                        behavior: "smooth",
                      }),
                  );
                }}
              >
                <i className={icon} />
                {label}
              </button>
            ))}
          </nav>
          <button
            id="alerts"
            aria-label="Toggle wicket alerts"
            className={notify ? "enabled" : ""}
            onClick={async () => {
              if (
                !("Notification" in window) ||
                !navigator.serviceWorker ||
                (await Notification.requestPermission()) !== "granted"
              )
                return toast("Allow browser notifications for wicket alerts.");
              alerts.current = !notify;
              toggle(!notify);
              toast(notify ? "Alerts off" : "Wicket alerts on while open");
            }}
          >
            <i className="bell" />
          </button>
          {session && <span id="fan-name">{session.user.name}</span>}
          <button
            id="account"
            onClick={async () => {
              if (!session) return setLogin(true);
              const logout = api("auth/logout", {});
              save(null);
              try {
                await logout;
                toast("Signed out");
              } catch {
                toast("Signed out locally. Could not revoke server session.");
              }
            }}
          >
            {session ? "Log out" : "Sign in"}
          </button>
        </div>
      </header>
      <main className="wrap">
        {!g ? (
          <p role="status">Loading match… Retrying automatically.</p>
        ) : (
          <>
            <Score
              game={g}
              online={online}
              floaters={floaters}
              inspect={inspect}
            />
            <section id="actions">
              <button
                id="show-recap"
                aria-expanded={!!recap}
                onClick={() =>
                  recap
                    ? closeRecap()
                    : void summarize(
                        Math.max(g.balls[0].seq - 1, g.seq - 12),
                        g.seq,
                        false,
                      )
                }
              >
                <i className="spark" /> AI Recap
              </button>
              <div id="reactions">
                {reactions.map((emoji) => (
                  <button
                    key={emoji}
                    onClick={() => submit("reactions", { emoji })}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </section>
            {recap && (
              <section id="recap">
                <div className="recap-head">
                  <h2>{recap.title}</h2>
                  <button
                    id="hide-recap"
                    aria-label="Dismiss recap"
                    onClick={closeRecap}
                  >
                    ×
                  </button>
                </div>
                <div id="recap-text" role="status">
                  {recap.data ? (
                    <>
                      <p>
                        {recap.data.summary} {recap.data.score}
                      </p>
                      <b>{recap.data.ai ? "AI highlight" : "Highlight"}</b>{" "}
                      {recap.data.headline}
                    </>
                  ) : recap.error ? (
                    "Recap unavailable. Please reconnect."
                  ) : (
                    "Checking match history…"
                  )}
                </div>
              </section>
            )}
            <div className="grid">
              <section className="card" id="stream">
                <div className="tabs">
                  {[
                    ["feed", "Commentary"],
                    ["card", "Scorecard"],
                    ["chat", "Fan chat"],
                  ].map(([k, label]) => (
                    <button
                      key={k}
                      data-tab={k}
                      className={k === tab ? "active" : ""}
                      onClick={() => {
                        setTab(k);
                        setNav(k === "chat" ? "chat" : "live");
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div hidden={tab !== "feed"}>
                  <Commentary key={g.round} balls={g.balls} inspect={inspect} />
                </div>
                {tab === "card" && <Scorecard game={g} />}
                {tab === "chat" && (
                  <Chat
                    messages={chat}
                    send={(text) => submit("chat", { text })}
                  />
                )}
              </section>
              <aside>
                <Ask />
                <section className="card predict" id="picks">
                  <h2>
                    <i className="target" />
                    Over prediction
                  </h2>
                  <div id="options">
                    {n ? (
                      <>
                        <p>
                          How many runs in over <b>{n.over}</b> of{" "}
                          {n.innings === 1 ? "Australia" : "India"}’s innings?
                        </p>
                        <div className="choices">
                          {["0-5", "6-10", "11+"].map((bucket) => (
                            <button
                              key={bucket}
                              disabled={!online || !!g.pick}
                              className={bucket === g.pick ? "picked" : ""}
                              onClick={async () => {
                                if (
                                  await submit("predictions", { ...n, bucket })
                                ) {
                                  toast("Prediction saved");
                                  await refresh();
                                }
                              }}
                            >
                              {bucket}
                            </button>
                          ))}
                        </div>
                        <div className="hint">
                          {g.pick
                            ? "Prediction saved · " + g.pick
                            : "10 pts for correct · 3 pts for adjacent"}
                        </div>
                      </>
                    ) : (
                      <p>Predictions reopen next match.</p>
                    )}
                  </div>
                </section>
                <section className="card ranking">
                  <h2>
                    <i className="cup" />
                    Leaderboard
                  </h2>
                  <div id="leaders">
                    {leaders.length ? (
                      leaders.map((x) => (
                        <p key={x.id}>
                          <span>{x.rank}</span>
                          {x.name}
                          <b>{x.points} pts</b>
                        </p>
                      ))
                    ) : (
                      <p>Make the first prediction to join.</p>
                    )}
                  </div>
                </section>
              </aside>
            </div>
            <footer>Krikbuzz Live · Simulated T20 match</footer>
            {detail > 0 && (
              <Details balls={g.balls} id={detail} select={inspect} />
            )}
          </>
        )}
      </main>
      {login && <Login done={save} close={() => setLogin(false)} />}
      {notice && (
        <div id="toast" role="status">
          {notice}
        </div>
      )}
    </>
  );
}
