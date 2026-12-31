import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { env } from "../config/env";

// Opt in only on deployments using one Neon role for migrations and runtime.
// Derive the pooler hostname so both URLs always target the same branch and DB.
function runtimeUrl() {
  if (process.env.NEON_POOL_FROM_DIRECT !== "true") return env.DATABASE_URL;
  const url = URL.parse(process.env.DIRECT_URL || "");
  if (!url || !["postgres:", "postgresql:"].includes(url.protocol) ||
      !/^ep-[a-z0-9-]+\..+\.neon\.tech$/.test(url.hostname) || !url.password || url.pathname.length < 2) {
    throw new Error("NEON_POOL_FROM_DIRECT requires a Neon DIRECT_URL with database and credentials");
  }
  url.hostname = url.hostname.replace(/(-pooler)?\./, "-pooler.");
  url.searchParams.set("sslmode", "verify-full");
  return url.href;
}

const connectionString = runtimeUrl();
const runtime = URL.parse(connectionString);
if (runtime?.hostname.endsWith(".neon.tech") && runtime.password === "PASSWORD") {
  console.warn("Neon still uses the PASSWORD placeholder. Set DATABASE_URL and DIRECT_URL in apps/api/.env and restart the API.");
}

export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString, max: 10, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000 }),
});
export * from "../generated/prisma/client";
