import { useEffect, useState } from "react";
import type { Match, Ball } from "../types";
import { Modal } from "../components/Modal";
const overs = (n: number) => Math.floor(n / 6) + "." + (n % 6);
const rate = (runs: number, n: number) =>
  n ? ((6 * runs) / n).toFixed(2) : "0.00";
export function Score({
  game: g,
  online,
  inspect,
  floaters,
}: {
  game: Match;
  online: boolean;
  inspect: (id: number) => void;
  floaters: { id: number; emoji: string; left: number }[];
}) {
  const [aus, ind] = g.sides,
    t = g.sides[g.innings - 1],
    need = aus.runs + 1 - ind.runs,
    left = 120 - ind.legal,
    last = g.balls.at(-1)!;
  const [flash, set] = useState(false);
  useEffect(() => {
    set(true);
    const timer = setTimeout(() => set(false), 1400);
    return () => clearTimeout(timer);
  }, [last.seq]);
  const line = g.done
    ? need <= 0
      ? "India won by " + (10 - ind.wickets) + " wickets"
      : need === 1
        ? "Match tied"
        : "Australia won by " + (need - 1) + " runs"
    : g.innings === 1
      ? "Australia elected to bat first"
      : "India need " + need + " runs from " + left + " balls";
  function side(i: number) {
    const x = g.sides[i];
    return (
      <div className="side">
        <div className="team">
          <span className="flag">{i ? "🇮🇳" : "🇦🇺"}</span>
          {x.team}
          {!g.done && g.innings === i + 1 && (
            <span className="bat" title="Batting" />
          )}
        </div>
        {i === 1 && g.innings === 1 ? (
          <div className="wait">Yet to bat</div>
        ) : (
          <div className="total">
            {x.runs}/{x.wickets} <span>({overs(x.legal)})</span>
          </div>
        )}
      </div>
    );
  }
  return (
    <section id="hero" aria-label="Live scoreboard">
      <div className="top">
        <div>
          <strong id="status" className={online ? "" : "off"}>
            {online ? "Live" : "Reconnecting"}
          </strong>
          <b>2nd T20I</b>
          <span className="series"> · Australia tour of India</span>
        </div>
        <div className="place">
          <i className="map" /> Wankhede Stadium, Mumbai
        </div>
      </div>
      <div id="score" aria-live="polite">
        {side(1)}
        <div
          key={last.seq}
          className={"vs " + (flash ? "result k" + last.kind : "")}
        >
          {!flash
            ? "VS"
            : last.wicket
              ? "OUT"
              : last.kind === 6
                ? "SIX"
                : last.kind === 4
                  ? "FOUR"
                  : typeof last.kind === "number"
                    ? "+" + last.kind
                    : last.kind}
        </div>
        {side(0)}
        <div className="line">{line}</div>
      </div>
      <div id="strip">
        <div>
          CRR <b>{rate(t.runs, t.legal)}</b>
        </div>
        {g.innings === 2 && !g.done && (
          <div>
            RRR <b>{rate(need, left)}</b>
          </div>
        )}
        <div className="recent">
          {last.end ? "Last over" : "This over"}
          {g.balls
            .filter((x) => x.innings === last.innings && x.over === last.over)
            .map((x) => (
              <button
                key={x.seq}
                className={"chip k" + x.kind}
                onClick={() => inspect(x.seq)}
              >
                {x.kind}
              </button>
            ))}
        </div>
      </div>
      <div id="floaters" aria-hidden>
        {floaters.map((f) => (
          <span key={f.id} style={{ left: f.left + "%" }}>
            {f.emoji}
          </span>
        ))}
      </div>
    </section>
  );
}
export function Scorecard({ game: g }: { game: Match }) {
  return (
    <div id="card">
      {g.sides
        .map((t, i) => (
          <section key={i}>
            <h3>
              {t.team} · {t.runs}/{t.wickets} ({overs(t.legal)})
            </h3>
            <table>
              <thead>
                <tr>
                  {["Batter", "R", "B", "4s", "6s", "SR"].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.bat.map((a, j) => (
                  <tr key={a.name}>
                    <td>
                      {a.name}
                      {g.innings === i + 1 && !g.done && j === t.strike
                        ? " *"
                        : ""}
                      {a.out ? " · out" : ""}
                    </td>
                    <td>{a.b ? a.r : "–"}</td>
                    <td>{a.b}</td>
                    <td>{a.four}</td>
                    <td>{a.six}</td>
                    <td>{a.b ? ((100 * a.r) / a.b).toFixed(1) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            Extras · {t.extras}
          </section>
        ))
        .reverse()}
    </div>
  );
}
export function Details({
  balls,
  id,
  select,
}: {
  balls: Ball[];
  id: number;
  select: (n: number) => void;
}) {
  const i = balls.findIndex((x) => x.seq === id),
    b = balls[i];
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" && i > 0) select(id - 1);
      if (e.key === "ArrowRight" && i < balls.length - 1) select(id + 1);
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [i, id, balls, select]);
  if (!b) return null;
  return (
    <Modal id="delivery" label="Delivery details" onClose={() => select(0)}>
      <div className="detail-head">
        <h2>
          {b.innings === 1 ? "Australia" : "India"} · Ball {b.over - 1}.{b.ball}
        </h2>
        <button
          id="dismiss"
          aria-label="Close details"
          onClick={() => select(0)}
        >
          ×
        </button>
      </div>
      <div className="duel">
        <span className={"chip k" + b.kind}>{b.kind}</span>
        <b>
          {b.bowler} to {b.batter}
        </b>
      </div>
      <p id="detail-line">{b.commentary}</p>
      <div className="stats">
        <div>
          Score
          <b>
            {b.score}/{b.wickets}
          </b>
        </div>
        <div>
          Over runs<b>{b.overRuns}</b>
        </div>
        <div>
          Run rate<b>{b.runRate}</b>
        </div>
      </div>
      <div className="detail-nav">
        <button id="prev-ball" disabled={!i} onClick={() => select(id - 1)}>
          ‹ Previous ball
        </button>
        <button
          id="next-ball"
          disabled={i === balls.length - 1}
          onClick={() => select(id + 1)}
        >
          Next ball ›
        </button>
      </div>
    </Modal>
  );
}
