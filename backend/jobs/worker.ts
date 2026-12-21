import { Worker } from "bullmq";
import { balls, connect } from "../models/index.js";
import { connection, queueName, publish } from "../config/redis.js";
import { commentary, highlights } from "../services/ai.service.js";
await connect();
const worker = new Worker<{ seq: number }>(
  queueName,
  async ({ data: { seq } }) => {
    const b = await balls.findOne({ seq });
    if (!b) return;
    const line = await commentary(b);
    if (line) {
      await balls.updateOne({ seq }, { $set: { commentary: line, ai: true } });
      await publish({ type: "commentary", seq, commentary: line });
    }
    if (b.highlights) {
      const history = await balls
        .find({ round: b.round, innings: b.innings })
        .toArray();
      const lines = await highlights(
        {
          runs: b.score,
          legal: history.filter((x) => x.legal).length,
          bat: history.map((x) => ({ four: Number(x.kind === 4) })),
        },
        b.highlights,
      );
      if (lines) {
        await balls.updateOne({ seq }, { $set: { highlights: lines } });
        await publish({ type: "summary", seq, highlights: lines });
      }
    }
  },
  { connection, concurrency: 3 },
);
worker.on("failed", (_, err) => console.error(err));
worker.on("error", console.error);
process.on("SIGTERM", async () => {
  await worker.close();
  process.exit(0);
});
