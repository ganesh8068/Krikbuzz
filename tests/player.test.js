import test from "node:test";
import assert from "node:assert/strict";
import { fresh, deliver } from "../backend/utils/cricket.ts";
import { ask } from "../backend/services/ai.service.ts";

test("Ask resolves player scores from the batting card across innings", async () => {
  const game = fresh();
  deliver(game, 1, 1);
  deliver(game, 2, 6);
  deliver(game, 3, 4);
  for (const question of [
    "Mitchell Marsh run",
    "marsh runs",
    "Mitchell Marsh’s score?",
    "How many runs has Mitchell Marsh scored so far?",
    "What's Marsh's score?",
    "Marsh balls faced",
  ]) {
    assert.match(
      await ask(game, question, []),
      /Mitchell Marsh is on 10 runs off 2 balls/,
      question,
    );
  }
  assert.match(await ask(game, "Marsh strike rate", []), /500.00/);
  assert.match(await ask(game, "Marsh sixes", []), /1 four and 1 six/);
  deliver(game, 4, "W");
  game.innings = 2;
  assert.match(
    await ask(game, "Mitchell Marsh run", []),
    /10 runs off 3 balls \(out\)/,
  );
  assert.match(await ask(game, "Mitchell Starc runs", []), /did not bat/);
  assert.match(await ask(game, "Bumrah score", []), /yet to bat/);
});
test("Ask clarifies ambiguous names and refuses unrelated statistics", async () => {
  const s = fresh();
  assert.match(
    await ask(s, "Mitchell runs", []),
    /Mitchell Marsh or Mitchell Starc/,
  );
  for (const q of [
    "Marsh career runs",
    "How many runs will Marsh score?",
    "Marsh runs in 2020",
    "Unknown player runs",
  ])
    assert.match(await ask(s, q, []), /only answer/);
});

test("Jaiswal dismissal questions distinguish batting, dismissed and yet to bat", async () => {
  const game = fresh();
  const q = "Yashasvi Jaiswal out or not?";
  assert.match(await ask(game, q, []), /has yet to bat/);
  game.innings = 2;
  game.sides[0].runs = 180;
  assert.match(await ask(game, q, []), /not out and hasn’t faced/);
  deliver(game, 1, 4);
  for (const question of [
    q,
    "Is Jaiswal out?",
    "Yashasvi not-out?",
    "Is Jaiswal still batting?",
    "Did Jaiswal get out?",
    "Jaiswal is out or not?",
  ]) {
    assert.match(
      await ask(game, question, []),
      /is not out on 4 runs off 1 ball/,
      question,
    );
  }
  const ended = structuredClone(game);
  ended.done = true;
  assert.match(await ask(ended, q, []), /finished not out/);
  deliver(game, 2, "W");
  assert.match(await ask(game, q, []), /is out. He scored 4 runs off 2 balls/);
  assert.match(await ask(game, "Will Jaiswal get out?", []), /only answer/);
});
