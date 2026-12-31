import "dotenv/config";
import { z } from "zod";

const blank = (v: unknown) => (v === "" ? undefined : v);
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "must be a postgresql:// connection string"),
  BETTER_AUTH_SECRET: z.string().min(32, "must be at least 32 characters"),
  BETTER_AUTH_URL: z.url(),
  FRONTEND_URL: z.url().transform((u) => new URL(u).origin),
  CHAIN_ID: z.coerce.number().pipe(z.union([z.literal(31337), z.literal(11155111)])).default(31337),
  SEPOLIA_RPC_URL: z.preprocess(blank, z.url().optional()),
  LOCAL_RPC_URL: z.url().default("http://127.0.0.1:8545"),
  CONTRACT_ADDRESS: z.preprocess(blank, z.string().regex(/^0x[0-9a-fA-F]{40}$/, "must be a contract address").optional()),
  CONFIRMATIONS: z.coerce.number().int().min(1).max(64).default(1),
  TRUST_PROXY: z.coerce.number().int().min(0).default(1),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("\nConfiguration error. Fix apps/api/.env (see apps/api/.env.example):");
  for (const i of parsed.error.issues) console.error(`  - ${i.path.join(".")}: ${i.message}`);
  process.exit(1);
}
export const env = parsed.data;
if (env.CHAIN_ID === 11155111 && !env.SEPOLIA_RPC_URL) {
  console.error("Configuration error: SEPOLIA_RPC_URL is required when CHAIN_ID=11155111");
  process.exit(1);
}
export const isLocalChain = env.CHAIN_ID === 31337;
export const networkName = isLocalChain ? "Local Hardhat (development, not Sepolia)" : "Ethereum Sepolia";
