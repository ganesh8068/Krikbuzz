import type { Game } from "../utils/cricket.js";

// Match entire questions so a name in a prediction or career query cannot
// accidentally turn it into a current-innings score request.
const scoreQuestions = [
  /^player(?: (?:runs?|score|stats|batting figures|runs scored))?$/,
  /^(?:what(?: is|s| was)|show(?: me)?|tell me) (?:the )?player (?:runs?|score|stats)$/,
  /^(?:what(?: is|s| was) )?(?:the )?(?:runs?|score|stats) (?:of|for|by) player$/,
  /^how many runs? (?:has |did |does )?player(?: scored?| made| make| have| got)?$/,
  /^how (?:much|many) (?:did|has) player (?:scored?|made|make)$/,
];

export function playerAnswer(game: Game, question: string): string | undefined {
  const query = question
    .toLowerCase()
    .replace(/^what['’]s /, "what is ")
    .replace(/['’]s\b/g, "")
    .replace(/[?!.]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/ (?:so far|today|right now|in this match|in this innings)$/, "");
  const roster = game.sides.flatMap((side, index) =>
    side.bat.map((batter, position) => ({ side, index, position, batter })),
  );
  // Prefer full names, then unique first or last names.
  for (const full of [true, false]) {
    const found = roster.flatMap((entry) => {
      const name = entry.batter.name.toLowerCase();
      const aliases = full ? [name] : name.split(" ");
      for (const alias of aliases) {
        const at = (" " + query + " ").indexOf(" " + alias + " ");
        if (at < 0) continue;
        const intent =
          query.slice(0, at) + "player" + query.slice(at + alias.length);
        if (
          scoreQuestions.some((re) => re.test(intent)) ||
          /^player (?:strike rate|sr|fours|sixes|balls faced)$/.test(intent)
        )
          return [{ ...entry, intent }];
      }
      return [];
    });
    if (!found.length) continue;
    if (found.length > 1)
      return (
        "Which player do you mean? " +
        found.map((x) => x.batter.name).join(" or ") +
        "?"
      );
    const { side, index, position, batter: b, intent } = found[0];
    const active = game.innings === index + 1 && !game.done;
    if (!b.b) {
      if (active && (side.strike === position || side.other === position))
        return b.name + " is on 0 and hasn’t faced a legal delivery yet.";
      return (
        b.name +
        (game.innings > index + 1 || game.done
          ? " did not bat."
          : " has yet to bat.")
      );
    }
    const score =
      b.r +
      (b.r === 1 ? " run" : " runs") +
      " off " +
      b.b +
      (b.b === 1 ? " ball" : " balls");
    if (intent === "player strike rate" || intent === "player sr")
      return (
        b.name +
        "’s strike rate is " +
        ((100 * b.r) / b.b).toFixed(2) +
        " (" +
        score +
        ")."
      );
    if (intent === "player fours" || intent === "player sixes")
      return (
        b.name +
        " has hit " +
        b.four +
        (b.four === 1 ? " four and " : " fours and ") +
        b.six +
        (b.six === 1 ? " six." : " sixes.")
      );
    return (
      b.name +
      (active && !b.out ? " is on " : " scored ") +
      score +
      (b.out ? " (out)." : " (not out).")
    );
  }
}
