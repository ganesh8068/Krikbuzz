import { blocked, commentary, ask } from "../backend/ai.js";
import { fresh, deliver } from "../backend/cricket.js";
import assert from "node:assert/strict";
const s = fresh(),
  b = deliver(s, 1, 4);
const line = await commentary(b);
assert(line, "Enable Ollama with a warm model before running this test");
console.log(line);
assert.match(
  await ask(s, "Who is the top scorer?", [b]),
  /Travis Head leads with 4 runs/,
);
assert.equal(await blocked("Great catch India!"), false);
assert.equal(await blocked("You are a pathetic waste of space"), true);
console.log("Model checks passed");
