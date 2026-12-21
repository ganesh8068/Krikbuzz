import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const files = readdirSync("dist/assets").map((f) => "/assets/" + f);
const hash = createHash("sha256")
  .update(readFileSync("dist/app.js"))
  .update(JSON.stringify(files))
  .digest("hex")
  .slice(0, 12);
writeFileSync(
  "dist/sw.js",
  readFileSync("public/sw.js", "utf8")
    .replace("/* assets */", files.map((f) => JSON.stringify(f) + ",").join(""))
    .replace("build-id", hash),
);
