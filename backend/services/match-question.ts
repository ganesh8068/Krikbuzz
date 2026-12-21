import { overs, rate, type Game, type Ball } from "../utils/cricket.js";
import { playerAnswer } from "./player-answer.js";

type Select = (
  prompt: string,
  options: string[],
  timeout: number,
) => Promise<string | undefined>;
const corrections: Record<string, string> = {
  bating: "batting",
  battin: "batting",
  battingg: "batting",
  battng: "batting",
  batsmen: "batters",
  batsman: "batter",
  batsmens: "batters",
  batman: "batter",
  balling: "bowling",
  bowlling: "bowling",
  bowlin: "bowling",
  boling: "bowling",
  bowlering: "bowling",
  wkt: "wicket",
  wkts: "wickets",
  wicktes: "wickets",
  wicketes: "wickets",
  wichet: "wicket",
  scor: "score",
  socre: "score",
  scroe: "score",
  runrate: "run rate",
  strikerate: "strike rate",
  whos: "who is",
  whats: "what is",
  rn: "now",
  ind: "india",
  aus: "australia",
  battingkar: "batting",
  बल्लेबाजी: "batting",
  बल्लेबाज़ी: "batting",
  गेंदबाजी: "bowling",
  स्कोर: "score",
  रन: "runs",
  विकेट: "wickets",
  अभी: "now",
  कौन: "who",
  कितने: "how many",
};
function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize("NFKC")
    .replace(/\b(who|what)['’]s\b/g, "$1 is")
    .replace(/['’]s\b/g, "")
    .replace(/[^\p{L}\p{M}\d]+/gu, " ")
    .trim()
    .split(/\s+/)
    .map((w) => (Object.hasOwn(corrections, w) ? corrections[w] : w))
    .join(" ");
}
const refusal =
  "I can only answer from this match’s records. Try “Who’s batting?”, “Last wicket?” or a player’s name and stat.";
const units = (n: number, label: string, plural = label + "s") =>
  n + " " + (n === 1 ? label : plural);
const figures = (r: number, b: number) =>
  r +
  " run" +
  (r === 1 ? "" : "s") +
  " off " +
  b +
  " ball" +
  (b === 1 ? "" : "s");
const dismissal = (b: Ball) =>
  b.bowler +
  " dismissed " +
  b.batter +
  " at " +
  (b.over - 1) +
  "." +
  b.ball +
  " (" +
  b.score +
  "/" +
  b.wickets +
  ").";
const sum = (balls: Ball[]) => balls.reduce((n, b) => n + b.runs, 0);
const legal = (balls: Ball[]) => balls.filter((b) => b.legal).length;
function bowling(name: string, balls: Ball[]) {
  const spells = balls.filter((b) => b.bowler === name);
  if (!spells.length) return name + " has not bowled in this match.";
  const n = legal(spells),
    w = spells.filter((b) => b.wicket).length;
  return (
    name +
    " took " +
    w +
    " wicket" +
    (w === 1 ? "" : "s") +
    " for " +
    sum(spells) +
    " runs in " +
    overs(n) +
    " overs." +
    (n ? " Economy " + rate(sum(spells), n) + "." : "")
  );
}
export async function answerMatch(
  s: Game,
  question: string,
  balls: Ball[],
  select: Select,
): Promise<string> {
  const q = normalize(question);
  if (
    !q ||
    /\b(career|future|tomorrow|yesterday|series|history|ipl|predict|prediction|forecast|will|would|could win|last match|previous match|ignore|pretend|invent|system prompt|weather|salary|age|born|height)\b|\b\d{4}\b/.test(
      q,
    )
  )
    return refusal;
  if (/\bunknown player\b/.test(q)) return refusal;
  const direct = playerAnswer(s, q);
  if (direct) return direct;
  const [aus, ind] = s.sides,
    t = s.sides[s.innings - 1],
    last = balls.at(-1);
  const roster = s.sides.flatMap((side) => side.bat);
  const full = roster.filter((a) =>
    (" " + q + " ").includes(" " + a.name.toLowerCase() + " "),
  );
  const names = full.length
    ? full
    : roster.filter((a) =>
        a.name
          .toLowerCase()
          .split(" ")
          .some((part) => q.split(" ").includes(part)),
      );
  if (names.length > 1) {
    if (/\b(compare|vs|versus|and|more)\b/.test(q) && names.length === 2)
      return names.map((a) => playerAnswer(s, a.name)).join(" ");
    return (
      "Which player do you mean? " + names.map((a) => a.name).join(" or ") + "?"
    );
  }
  const teamId = /\bindia(n)?\b/.test(q)
    ? 1
    : /\baustralia(n)?\b/.test(q)
      ? 0
      : -1;
  const side = s.sides[teamId] ?? t;
  const pool =
    teamId < 0 ? balls : balls.filter((x) => x.innings === teamId + 1);
  const current = balls.filter((b) => b.innings === s.innings);
  const pair = [t.bat[t.strike], t.bat[t.other]];
  const teamScore = (x: typeof t) =>
    x.team === ind.team && s.innings === 1
      ? "India have yet to bat"
      : x.team +
        " " +
        x.runs +
        "/" +
        x.wickets +
        " (" +
        overs(x.legal) +
        " overs)";
  const score =
    teamId < 0 ? s.sides.map(teamScore).join(" · ") : teamScore(side);
  const batters = (teamId < 0 ? roster : side.bat).filter((a) => a.b > 0);
  const top = (field: "r" | "six" | "four") => {
    const max = Math.max(...batters.map((a) => a[field]));
    if (!(max >= 0)) return "No batter has faced a legal ball yet.";
    const winners = batters.filter((a) => a[field] === max);
    return (
      winners.map((x) => x.name).join(" and ") +
      (winners.length === 1 ? " leads" : " lead") +
      " with " +
      max +
      " " +
      { r: "runs", six: "sixes", four: "fours" }[field] +
      "."
    );
  };
  const target = aus.runs + 1,
    needed = target - ind.runs,
    left = 120 - ind.legal;
  const outcome = !s.done
    ? "The match is still in progress. " + score
    : needed <= 0
      ? "India won by " + (10 - ind.wickets) + " wickets."
      : needed === 1
        ? "The match ended in a tie."
        : "Australia won by " + (needed - 1) + " runs.";
  const dismissed = pool.filter((b) => b.wicket),
    fall = dismissed.at(-1);
  const partnership = current.slice(current.findLastIndex((b) => b.wicket) + 1);
  const boundaryCount = (n: number) => pool.filter((x) => x.kind === n).length;
  const bowlers = [...new Set(pool.map((b) => b.bowler))];
  const best = Math.max(
    ...bowlers.map((name) => dismissed.filter((b) => b.bowler === name).length),
  );
  const activeBowler = current.at(-1);
  const facts: Record<string, string> = {
    batting: s.done
      ? "No one is batting. " + outcome
      : t.team +
        " are batting. " +
        pair[0].name +
        " is on strike (" +
        figures(pair[0].r, pair[0].b) +
        "). " +
        pair[1].name +
        " is at the non-striker’s end (" +
        figures(pair[1].r, pair[1].b) +
        ").",
    bowling: s.done
      ? "The match is over. " + outcome
      : activeBowler
        ? (activeBowler.end
            ? "The last over was bowled by "
            : "Bowling now: ") +
          activeBowler.bowler +
          ". " +
          bowling(activeBowler.bowler, balls)
        : "No ball has been bowled in this innings yet.",
    partnership: s.done
      ? outcome
      : pair.map((x) => x.name).join(" and ") +
        " have added " +
        figures(sum(partnership), legal(partnership)) +
        ".",
    top_scorer: top("r"),
    most_sixes: top("six"),
    most_fours: top("four"),
    best_bowler:
      best > 0
        ? bowlers
            .filter(
              (name) =>
                dismissed.filter((b) => b.bowler === name).length === best,
            )
            .map((name) => bowling(name, balls))
            .join(" ")
        : "No wickets recorded yet.",
    score,
    result: outcome,
    run_rate: side.legal
      ? side.team + "’s run rate is " + rate(side.runs, side.legal) + "."
      : "No legal delivery yet for " + side.team + ".",
    target:
      s.innings === 1
        ? "India’s target will be set when Australia finish batting. " +
          teamScore(aus)
        : "India’s target is " +
          target +
          ". " +
          (s.done
            ? outcome
            : "India need " +
              needed +
              " runs from " +
              left +
              " balls. Required run rate: " +
              rate(needed, left) +
              "."),
    balls_left: s.done
      ? "No balls remain. " + outcome
      : 120 - t.legal + " legal balls left in " + t.team + "’s innings.",
    wickets:
      side.team +
      " have lost " +
      units(side.wickets, "wicket") +
      ". " +
      (10 - side.wickets) +
      " in hand.",
    last_wicket: fall ? dismissal(fall) : "No wickets have fallen yet.",
    dismissals: dismissed.length
      ? dismissed.map(dismissal).join(" ")
      : "No wickets have fallen yet.",
    last_ball: last
      ? last.bowler + " to " + last.batter + " — " + last.commentary
      : "No delivery yet.",
    boundaries:
      (teamId < 0 ? "Match" : side.team) +
      " boundaries: " +
      units(boundaryCount(4), "four") +
      " and " +
      units(boundaryCount(6), "six", "sixes") +
      ".",
    extras:
      (teamId < 0 ? "Match" : side.team) +
      " extras: " +
      units(pool.filter((b) => b.kind === "Wd").length, "wide") +
      " and " +
      units(pool.filter((b) => b.kind === "Nb").length, "no-ball") +
      ".",
    dot_balls:
      pool.filter((b) => b.kind === 0).length +
      " dot balls " +
      (teamId < 0 ? "in the match" : "for " + side.team) +
      ".",
    openers:
      side.team +
      "’s opening pair: " +
      side.bat
        .slice(0, 2)
        .map((a) => a.name)
        .join(" and ") +
      ".",
    summary:
      score +
      ". " +
      (s.done ? outcome : last ? "Last ball: " + last.commentary : ""),
  };
  if (names.length) {
    const a = names[0],
      out = balls.find((b) => b.batter === a.name && b.wicket);
    facts.player_score = playerAnswer(s, a.name)!;
    facts.player_status = playerAnswer(s, a.name + " out")!;
    facts.player_strike_rate = playerAnswer(s, a.name + " strike rate")!;
    facts.player_boundaries = playerAnswer(s, a.name + " sixes")!;
    facts.player_bowling = bowling(a.name, balls);
    facts.player_dismissal = out ? dismissal(out) : facts.player_status;
    if (
      /\b(who|kisne)\b.*\b(out|dismissed|dismiss|got|took|wicket)\b|\bhow .*out\b/.test(
        q,
      )
    )
      return facts.player_dismissal;
    if (/\b(bowling|bowled|economy|wickets?|spell)\b/.test(q))
      return facts.player_bowling;
    if (/\b(sixes|fours|boundaries|six|four)\b/.test(q))
      return facts.player_boundaries;
    if (/\b(strike rate|sr)\b/.test(q)) return facts.player_strike_rate;
    if (/\b(out|dismissed|batting|crease)\b/.test(q))
      return facts.player_status;
    if (/\b(runs?|score|scored|faced|made|stats|bat)\b/.test(q))
      return facts.player_score;
  } else {
    const overMatch = q.match(/\bover (\d+)\b|\b(\d+)(?:st|nd|rd|th)? over\b/);
    if (overMatch || /\b(this|last|previous|current) over\b/.test(q)) {
      const innings = teamId < 0 ? s.innings : teamId + 1;
      const played = balls.filter((b) => b.innings === innings);
      const n = overMatch
        ? Number(overMatch[1] || overMatch[2])
        : /last|previous/.test(q)
          ? played.findLast((b) => b.end)?.over
          : played.at(-1)?.over;
      const deliveries = played.filter((b) => b.over === n);
      if (!deliveries.length)
        return "No recorded deliveries for that over yet.";
      return (
        side.team +
        " over " +
        n +
        ": " +
        units(sum(deliveries), "run") +
        ", " +
        units(deliveries.filter((b) => b.wicket).length, "wicket") +
        ". " +
        deliveries.map((b) => b.kind).join(" · ")
      );
    }
    if (/\b(last|previous|latest) (ball|delivery)\b/.test(q))
      return facts.last_ball;
    if (
      /\b(batting|batters?|crease|on strike)\b/.test(q) &&
      /\b(bowling|bowler)\b/.test(q)
    )
      return facts.batting + " " + facts.bowling;
    if (
      /\b(last|latest|recent|previous) (wicket|dismissal)|who (got|is|was) out last/.test(
        q,
      )
    )
      return facts.last_wicket;
    if (/\b(who|which players?)\b.*\b(out|dismissed)\b/.test(q))
      return facts.dismissals;
    if (/\b(best bowler|most wickets|top bowler|highest wicket)\b/.test(q))
      return facts.best_bowler;
    if (/\b(top|highest|most|leading|maximum)\b/.test(q)) {
      if (/\bsixes\b/.test(q)) return facts.most_sixes;
      if (/\bfours\b/.test(q)) return facts.most_fours;
      if (/\b(scorer|runs|score|batter|scored)\b/.test(q))
        return facts.top_scorer;
    }
    if (/\b(partnership|stand)\b/.test(q)) return facts.partnership;
    if (/\b(openers|opening pair|opened)\b/.test(q)) return facts.openers;
    if (/\b(target|chase|needed|required|rrr|need|chahiye)\b/.test(q))
      return facts.target;
    if (/\b(balls?|overs?) (are )?(left|remaining)\b/.test(q))
      return facts.balls_left;
    if (/\b(run rate|crr)\b/.test(q)) return facts.run_rate;
    if (/\b(won|wins|winner|result|winning)\b/.test(q)) return facts.result;
    if (/\b(dot balls?|dots)\b/.test(q)) return facts.dot_balls;
    if (/\b(wides?|extras?|no balls?)\b/.test(q)) return facts.extras;
    if (/\b(fours|sixes|boundaries)\b/.test(q)) return facts.boundaries;
    if (/\bwickets?\b/.test(q)) return facts.wickets;
    if (/\b(bowling|bowler|bowled|bowlers)\b/.test(q)) return facts.bowling;
    if (
      /\b(batting|batters?|crease|striker|on strike|at bat|bat pe|bat kar|facing)\b/.test(
        q,
      )
    )
      return facts.batting;
    if (
      /\b(summary|recap|update|happening|game going|match going|how is the game|how is the match)\b/.test(
        q,
      )
    )
      return facts.summary;
    if (
      /^(?:(?:what|is|the|current|match|live|show|me|tell|please|team|of|for|india|australia|how|many|kitna|hai|now|total|ka|kya) )*(?:scorecard|score|runs|overs)(?: (?:now|please|india|australia|for|of|ka|kya|hai|kitna|so far|in this match))*$/.test(
        q,
      )
    )
      return facts.score;
  }
  if (
    names.length &&
    /\b(when|how|what|which|why)\b/.test(q) &&
    /\b(injured|retired|caught|lbw|catch|fielding|selected)\b/.test(q)
  )
    return refusal;
  // Do not force unrelated queries into a match category.
  if (
    !names.length &&
    !/\b(cricket|innings|game|match|players?|middle|willow|pitch|bat|pads|deliveries|delivery|ball|balls|scoreboard|scorecard|chasing|scoring|chasing side|tightest|economical|runs|overs?|score|boundary|strike|partnership|bats|batters|scored|stumps|pavilion|out|dismissal|total)\b/.test(
      q,
    )
  )
    return refusal;
  const key = await select(
    "Match question: " +
      JSON.stringify(question) +
      ". Select the single matching statistic. Unknown player names, unsupported time periods, unrelated or ambiguous requests must return unknown.",
    ["unknown", ...Object.keys(facts)],
    9000,
  );
  if (key && Object.hasOwn(facts, key)) return facts[key];
  if (/\b(middle|willow|at the crease)\b/.test(q)) return facts.batting;
  return refusal;
}
