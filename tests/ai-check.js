import {
  blocked,
  commentary,
  ask,
} from "../backend/services/ai.service.ts";
import { fresh, deliver } from "../backend/utils/cricket.ts";
import assert from "node:assert/strict";
const s = fresh(),
  b = deliver(s, 1, 4);
const line = await commentary(b);
assert(
  line,
  "Enable the Python agent with GROQ_API_KEY before running this test",
);
console.log(line);
assert.match(
  await ask(s, "Who is the top scorer?", [b]),
  /Travis Head leads with 4 runs/,
);
assert.equal(await blocked("Great catch India!"), false);
assert.equal(await blocked("You are a pathetic waste of space"), true);
console.log("Model checks passed");
