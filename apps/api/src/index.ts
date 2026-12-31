import { app } from "./app";
import { env, networkName } from "./config/env";
import { prisma } from "./db/prisma";
import { chainStatus } from "./blockchain/registry";

const server = app.listen(env.PORT, "0.0.0.0", async () => {
  console.log(`API listening on port ${env.PORT} (${networkName})`);
  const c = await chainStatus();
  if (!c.reachable) console.warn("Warning: the blockchain RPC is not reachable. Verification will report 'unavailable'.");
  else if (!c.contractDeployed) console.warn("Warning: no contract found at CONTRACT_ADDRESS.");
});
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => server.close(() => void prisma.$disconnect().finally(() => process.exit(0))));
