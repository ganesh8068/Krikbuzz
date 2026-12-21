import { useState, useEffect } from "react";
import type { Ball } from "../types";
const key = (b: Ball) => b.innings + "-" + b.over;
const team = (b: Ball) => (b.innings === 1 ? "AUS" : "IND");
export function Commentary({
  balls,
  inspect,
}: {
  balls: Ball[];
  inspect: (seq: number) => void;
}) {
  const [page, setPage] = useState(""),
    [filter, setFilter] = useState("All balls");
  const [count, setCount] = useState(innerWidth <= 600 ? 10 : 20);
  useEffect(() => {
    const resize = () => setCount(innerWidth <= 600 ? 10 : 20);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const overs = new Map(balls.map((b) => [key(b), b])),
    pages = [...overs.keys()],
    last = pages.length - 1;
  const index = overs.has(page) ? pages.indexOf(page) : last,
    active = overs.get(pages[index])!;
  const show = (i: number) => setPage(i === last ? "" : pages[i]);
  const deliveries = balls.filter((b) => key(b) === key(active));
  const visible = deliveries.filter(
    (b) =>
      filter === "All balls" ||
      (filter === "Boundaries" ? b.kind === 4 || b.kind === 6 : b.wicket),
  );
  const max = Math.max(12, ...[...overs.values()].map((b) => b.overRuns));
  const start = Math.max(1, Math.min(active.over - 5, 21 - count));
  return (
    <div id="feed">
      <div className="heading">
        <h2>
          Ball by ball{" "}
          {index !== last && (
            <button id="latest" onClick={() => show(last)}>
              Back to live
            </button>
          )}
        </h2>
        <select
          id="filter"
          aria-label="Filter deliveries"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          {["All balls", "Boundaries", "Wickets"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      <div className="run-panel">
        <div className="run-title">
          <b>Runs per over</b>
          <span id="over-info">
            {active.overRuns} runs · {deliveries.filter((b) => b.wicket).length}{" "}
            wkts
          </span>
          <select
            id="jump"
            aria-label="Jump to over"
            value={index}
            onChange={(e) => show(+e.target.value)}
          >
            {[...overs.values()].map((b, i) => (
              <option key={i} value={i}>
                {team(b)} · {b.over}
              </option>
            ))}
          </select>
        </div>
        <div id="run-chart">
          {Array.from({ length: count }, (_, i) => {
            const n = start + i,
              b = overs.get(active.innings + "-" + n);
            return (
              <button
                key={n}
                disabled={!b}
                title={"Over " + n + (b ? " · " + b.overRuns + " runs" : "")}
                aria-pressed={active.over === n}
                onClick={() => b && show(pages.indexOf(key(b)))}
              >
                <span
                  style={{
                    height: Math.max(3, (38 * (b?.overRuns || 0)) / max),
                  }}
                />
                <small>{n}</small>
              </button>
            );
          })}
        </div>
      </div>
      <div className="over-pages">
        <button id="older" disabled={!index} onClick={() => show(index - 1)}>
          ‹ Previous
        </button>
        <strong id="over-label">
          {team(active)} · Over {active.over}
        </strong>
        <button
          id="newer"
          disabled={index === last}
          onClick={() => show(index + 1)}
        >
          Next ›
        </button>
      </div>
      <div id="balls">
        {!visible.length && (
          <p className="empty">No matching deliveries yet.</p>
        )}
        {visible.reverse().map((b) => (
          <div key={b.seq}>
            {b.highlights ? (
              <div className="summary">
                {b.highlights.map((x) => (
                  <div key={x}>{x}</div>
                ))}
              </div>
            ) : b.end ? (
              <div className="end">
                End of over {b.over} · {b.overRuns} runs{" "}
                <b>
                  {team(b)} {b.score}/{b.wickets}
                </b>
              </div>
            ) : null}
            <article>
              <button
                className="inspect"
                aria-label={"View delivery " + b.seq}
                onClick={() => inspect(b.seq)}
              />
              <time>
                {b.over - 1}.{b.ball}
              </time>
              <span className={"chip k" + b.kind}>{b.kind}</span>
              <div>
                <b>
                  {b.bowler.split(" ").at(-1)} to {b.batter.split(" ").at(-1)}
                </b>
                <p>{b.commentary}</p>
              </div>
            </article>
          </div>
        ))}
      </div>
    </div>
  );
}
