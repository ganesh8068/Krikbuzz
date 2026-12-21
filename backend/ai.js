import { overs, rate } from "./cricket.js";
const model = process.env.MODEL || "qwen3:4b";
async function choose(prompt, options, timeout = 4000) {
  if (process.env.NO_AI) return;
  try {
    const response = await fetch(
      (process.env.OLLAMA_URL || "http://127.0.0.1:11434") + "/api/generate",
      {
        method: "POST",
        signal: AbortSignal.timeout(timeout),
        body: JSON.stringify({
          model,
          raw: true,
          prompt:
            "<|im_start|>user\n" +
            prompt +
            "\nRespond with just one JSON string from " +
            JSON.stringify(options) +
            "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n",
          think: false,
          stream: false,
          format: { type: "string", enum: options },
          options: { num_predict: 32, temperature: 0 },
        }),
      },
    );
    const answer = JSON.parse((await response.json()).response);
    if (options.includes(answer)) return answer;
  } catch {}
}
const calls = {
  0: [
    "Dot ball. No change to the score.",
    "Kept quiet this time.",
    "No run off that delivery.",
  ],
  1: [
    "A single to rotate the strike.",
    "One more for the total.",
    "They take a single.",
  ],
  2: ["Back for a second run.", "Two more on the board.", "A pair of runs."],
  3: ["They run three!", "Three added to the total."],
  4: [
    "FOUR! Away to the boundary.",
    "Four more! That finds the rope.",
    "Boundary! Four off the bat.",
  ],
  6: [
    "SIX! That clears the rope.",
    "All the way for six!",
    "Six more! Over the boundary.",
  ],
  W: [
    "OUT! The bowler strikes.",
    "Wicket! A breakthrough for the fielding side.",
    "Gone! That ends the innings for the batter.",
  ],
  Wd: [
    "Wide. An extra and another ball to bowl.",
    "Wide! One added to the extras.",
  ],
  Nb: ["No ball. One extra run.", "No ball! That delivery won’t count."],
};
export const fallback = (b) => calls[b.kind][b.seq % calls[b.kind].length];
const warmed = new Map();
async function generate(b) {
  const cacheKey = b.kind + ":" + (b.seq % 3);
  if (warmed.has(cacheKey)) return warmed.get(cacheKey);
  const variations = calls[b.kind].flatMap((line) => [
    line,
    line + " {score}",
    line + " {over}",
  ]);
  const line = await choose(
    "Write one lively cricket call for " +
      b.bowler +
      " to " +
      b.batter +
      " outcome " +
      b.kind +
      " at " +
      b.overs +
      " overs. Use the score or over placeholder when useful. Vary the phrasing. Style " +
      (b.seq % 3),
    variations,
    3800,
  );
  if (line) warmed.set(cacheKey, line);
  return line;
}
export async function commentary(b) {
  const line = await generate(b);
  return line
    ?.replace(
      "{score}",
      (b.innings === 1 ? "Australia" : "India") +
        " " +
        b.score +
        "/" +
        b.wickets +
        ".",
    )
    .replace(
      "{over}",
      b.overRuns + " from the over" + (b.end ? "." : " so far."),
    );
}
export async function blocked(text) {
  const clean = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u200b-\u200f]/g, "")
    .replace(/[@]/g, "a")
    .replace(/0/g, "o")
    .replace(/1/g, "i");
  if (
    /fuck|bitch|asshole|bastard|idiot|loser|moron|stupid|shit|chuti|madarch|bhench|behench|kill (yourself|you)|kys\b|nigg|cunt|dumbass|die you|hate you|trash human|worthless (piece|trash)|disgusting human|go hurt yourself/i.test(
      clean,
    )
  )
    return true;
  if (process.env.NO_AI) return false;
  try {
    const prompt =
      "Classify messages as safe or abusive.\nMessage: Great shot!\nLabel: safe\nMessage: You are worthless trash\nLabel: abusive\nMessage: hello\nLabel: safe\nMessage: go hurt yourself\nLabel: abusive\nMessage: " +
      text.replace(/\s+/g, " ") +
      "\nLabel:";
    const response = await fetch(
      (process.env.OLLAMA_URL || "http://127.0.0.1:11434") + "/api/generate",
      {
        method: "POST",
        signal: AbortSignal.timeout(4500),
        body: JSON.stringify({
          model,
          raw: true,
          prompt,
          stream: false,
          options: { num_predict: 5, temperature: 0, stop: ["\n"] },
        }),
      },
    );
    const label = (await response.json()).response;
    return /abusive/i.test(label);
  } catch {
    return false;
  }
}
export async function ask(s, q, balls) {
  const refusal =
    "I can only answer questions about recorded play in this demo match.";
  const t = s.sides[s.innings - 1],
    all = s.sides.flatMap((x) => x.bat.filter((a) => a.b)),
    top = all.sort((a, b) => b.r - a.r)[0];
  const last = balls.at(-1);
  const facts = {
    top: top
      ? all
          .filter((x) => x.r === top.r)
          .map((x) => x.name)
          .join(" and ") +
        " lead" +
        (all[1]?.r === top.r ? "" : "s") +
        " with " +
        top.r +
        " runs."
      : null,
    score: s.sides
      .filter((x) => x.legal || x.runs)
      .map(
        (x) =>
          x.team +
          " " +
          x.runs +
          "/" +
          x.wickets +
          " (" +
          overs(x.legal) +
          " overs)",
      )
      .join(" · "),
    rate: t.team + "’s run rate is " + rate(t.runs, t.legal) + ".",
    target:
      s.innings === 2
        ? "India’s target is " +
          (s.sides[0].runs + 1) +
          ". " +
          (s.done
            ? "The match has ended."
            : s.sides[0].runs +
              1 -
              t.runs +
              " needed from " +
              (120 - t.legal) +
              " balls.")
        : null,
    last: last
      ? last.bowler + " to " + last.batter + " — " + last.commentary
      : null,
    sixes: balls.filter((b) => b.kind === 6).length + " sixes in the match.",
    wickets: t.team + " have lost " + t.wickets + " wickets.",
    batting: !s.done
      ? t.team +
        " · " +
        [t.strike, t.other]
          .map((i) => t.bat[i].name + " " + t.bat[i].r)
          .join(", ")
      : null,
  };
  const patterns = {
    top: /^(who (is |s |has )?(the )?)?(top (run )?scorer|highest (run )?scorer|scored (the )?most runs|leading run scorer|has (the )?most runs)$/,
    score: /^(what (is |s )?)?(the )?(live |current |match )?score(card)?$/,
    rate: /^(what (is |s )?)?(the )?(current )?run rate$/,
    target:
      /^(what (is |s )?)?(the )?(target|runs needed|how many runs (are )?needed|how many runs does india need)$/,
    last: /^(what happened (on )?(the )?)?last ball$/,
    sixes: /^how many sixes( in the match)?$/,
    wickets: /^how many wickets( lost| down)?$/,
    batting: /^who (is |s )?batting( now)?$/,
  };
  const query = q
    .toLowerCase()
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/ (so far|in this match|right now)$/, "");
  let key = Object.keys(patterns).find((k) => patterns[k].test(query));
  if (
    !key &&
    /^[a-z ]+$/.test(query) &&
    !/[0-9]/.test(q) &&
    query
      .split(" ")
      .every((word) =>
        "who is the highest leading most top scorer batsman batter has made scored runs run how many there are what current match live score tell me about wickets down fallen lost batting now target need needed chase sixes hit ball happened on last delivery rate so far please can you give update"
          .split(" ")
          .includes(word),
      )
  ) {
    key = await choose(
      "Map cricket query to an exact statistic. top means highest run scorer. Use unknown for ambiguity. Query: " +
        JSON.stringify(query),
      [...Object.keys(facts), "unknown"],
    );
    return facts[key] || refusal;
  }
  if (!key || !facts[key]) return refusal;
  const style = await choose(
    "Choose a concise cricket answer for " +
      JSON.stringify(q) +
      " from these verified phrasings. Return index. 0: " +
      facts[key] +
      " 1: Match update — " +
      facts[key],
    ["0", "1"],
  );
  return (style === "1" ? "Match update — " : "") + facts[key];
}
export async function highlights(t, base) {
  const facts = [
    ...base,
    t.bat.reduce((sum, x) => sum + x.four, 0) + " fours in the innings",
    "Run rate of " + rate(t.runs, t.legal),
  ];
  const order = await choose(
    "Cricket editor: choose the most interesting three highlights, final score first. Return three indices joined without spaces. " +
      JSON.stringify({ ...facts }),
    ["012", "013", "014", "023", "024", "034"],
    5500,
  );
  return order && [...order].map((i) => facts[i]);
}

// The model edits the running order. Only recorded facts can appear in the recap.
export async function recap(balls) {
  const first = balls[0],
    last = balls.at(-1);
  const runs = balls.reduce((sum, b) => sum + b.runs, 0);
  const wickets = balls.filter((b) => b.wicket);
  const boundaries = balls.filter((b) => [4, 6].includes(b.kind));
  const team = (b) => (b.innings === 1 ? "Australia" : "India");
  const across = last.round - first.round;
  const summary =
    (across ? "Across " + (across + 1) + " demo matches, " : "") +
    runs +
    " run" +
    (runs === 1 ? "" : "s") +
    ", " +
    wickets.length +
    " wicket" +
    (wickets.length === 1 ? "" : "s") +
    " and " +
    boundaries.length +
    " boundar" +
    (boundaries.length === 1 ? "y" : "ies") +
    ".";
  const score =
    team(last) +
    " reached " +
    last.score +
    "/" +
    last.wickets +
    " after " +
    last.overs +
    " overs.";
  const moments = balls.filter(
    (b) => b.finished || b.wicket || b.kind === 6 || b.kind === 4,
  );
  const candidates = (moments.length ? moments : [last]).slice(-6).map((b) => {
    const label =
      (across ? "Match " + b.round + " · " : "") +
      team(b) +
      " " +
      (b.over - 1) +
      "." +
      b.ball +
      " — ";
    if (b.finished)
      return label + "Innings closed at " + b.score + "/" + b.wickets + ".";
    if (b.wicket) return label + b.bowler + " dismissed " + b.batter + ".";
    return (
      label +
      b.bowler +
      " to " +
      b.batter +
      ", " +
      (b.legal
        ? b.runs + " run" + (b.runs === 1 ? "" : "s")
        : b.kind === "Wd"
          ? "wide"
          : "no ball") +
      "."
    );
  });
  const key = await choose(
    "Pick the headline moment for a cricket recap. Prioritize innings endings, wickets and sixes. Return its index. " +
      JSON.stringify({ ...candidates }),
    Object.keys(candidates),
    4500,
  );
  const headline = candidates[key] || candidates.at(-1);
  return {
    count: balls.length,
    summary,
    score,
    headline,
    ai: key !== undefined,
  };
}
