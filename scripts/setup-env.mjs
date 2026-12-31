// Creates the .env files from the examples (never overwrites) and generates the auth secret.
import fs from "node:fs";
import { randomBytes } from "node:crypto";

for (const [example, target] of [["apps/api/.env.example", "apps/api/.env"], ["apps/web/.env.example", "apps/web/.env.local"], ["packages/contracts/.env.example", "packages/contracts/.env"]]) {
  if (fs.existsSync(target)) { console.log(`kept    ${target}`); continue; }
  fs.writeFileSync(target, fs.readFileSync(example, "utf8").replace("BETTER_AUTH_SECRET=", `BETTER_AUTH_SECRET=${randomBytes(32).toString("base64")}`));
  console.log(`created ${target}`);
}
console.log("\nNext: put your Neon DATABASE_URL and DIRECT_URL into apps/api/.env");
