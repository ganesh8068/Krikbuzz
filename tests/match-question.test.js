import test from "node:test";
import assert from "node:assert/strict";
import { fresh, deliver } from "../backend/utils/cricket.ts";
import { answerMatch } from "../backend/services/match-question.ts";

function fixture() {
  const game = fresh();
  const balls = [1, 6, "Wd", "W", 0, 4, 2].map((k, i) => ({
    ...deliver(game, i + 1, k),
    commentary: "Recorded delivery",
  }));
  return {
    game,
    balls,
    ask: (q) => answerMatch(game, q, balls, async () => undefined),
  };
}
test("typos, strike rotation, team, pair and partnership", async () => {
  const { ask } = fixture();
  for (const q of [
    "who is on bating",
    "who’s batting?",
    "who is at the crease",
    "who is on strike",
    "abhi kaun batting kar raha hai",
    "अभी कौन बल्लेबाजी कर रहा है?",
  ]) {
    const result = await ask(q);
    assert.match(result, /Travis Head is on strike/, q);
    assert.match(result, /Josh Inglis is at the non-striker/, q);
  }
  assert.match(await ask("current partnership?"), /6 runs off 3 balls/);
});
test("bowler, dismissal, over, scoreboard and innings totals", async () => {
  const { ask } = fixture();
  assert.match(
    await ask("who got Marsh out?"),
    /Jasprit Bumrah dismissed Mitchell Marsh/,
  );
  assert.match(await ask("Bumrah wickets"), /1 wicket for 14 runs/);
  assert.match(
    await ask("what happened in the 1st over?"),
    /14 runs, 1 wickets?/,
  );
  assert.match(await ask("runrate"), /14.00/);
  assert.match(await ask("how many sixes"), /1 six/);
  assert.match(await ask("India score"), /yet to bat/);
  assert.match(await ask("last wicket"), /Marsh/);
  assert.match(await ask("who is winning?"), /in progress/);
});
test("selecting an intent cannot inject model-generated numbers", async () => {
  const { game, balls } = fixture();
  assert.match(
    await answerMatch(
      game,
      "match situation please",
      balls,
      async () => "score",
    ),
    /Australia 14\/1/,
  );
  assert.match(
    await answerMatch(game, "match situation please", balls, async () => "999"),
    /only answer/,
  );
  assert.match(
    await answerMatch(game, "who will win", balls, async () => "score"),
    /only answer/,
  );
  game.done = true;
  assert.match(
    await answerMatch(game, "who is on bating", balls, async () => undefined),
    /No one is batting/,
  );
});

test("out-of-scope prompts cannot force the model to choose a match statistic", async () => {
  const { game, balls } = fixture();
  assert.match(
    await answerMatch(
      game,
      "What is the capital of France?",
      balls,
      async () => "batting",
    ),
    /only answer/,
  );
  assert.match(
    await answerMatch(
      game,
      "How's the game going?",
      balls,
      async () => "bowling",
    ),
    /Australia 14\/1/,
  );
});
