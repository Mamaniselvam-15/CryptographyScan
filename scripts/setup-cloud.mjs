import { readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import "./setup-env.mjs";

const api = "apps/api/.env";
const contracts = "packages/contracts/.env";
const web = "apps/web/.env.local";
const config = parseEnv(readFileSync(api, "utf8"));
function fail(message) {
  console.error(message);
  process.exit(1);
}
function update(file, values) {
  let body = readFileSync(file, "utf8");
  for (const [key, value] of Object.entries(values)) {
    const line = new RegExp("^" + key + "=.*$", "m");
    if (!line.test(body)) fail("Missing " + key + " in " + file);
    body = body.replace(line, () => key + "=" + value);
  }
  writeFileSync(file, body);
}

const db = URL.parse(config.DATABASE_URL);
if (!db || !["postgres:", "postgresql:"].includes(db.protocol) ||
    !db.hostname.endsWith(".neon.tech") || !db.password || db.password === "PASSWORD" ||
    db.pathname.toLowerCase() !== "/cryptographyscan" || !["require", "verify-full"].includes(db.searchParams.get("sslmode"))) {
  fail("Set DATABASE_URL in apps/api/.env using the Neon cryptographyscan database URL with sslmode=require.");
}
const direct = new URL(db);
direct.hostname = db.hostname.replace(/-pooler\./, ".");
db.hostname = direct.hostname.replace(".", "-pooler.");
const rpc = URL.parse(config.SEPOLIA_RPC_URL);
if (rpc?.origin !== "https://eth-sepolia.g.alchemy.com" ||
    !/^\/v2\/[A-Za-z0-9_-]+$/.test(rpc.pathname) || rpc.pathname.includes("YOUR_ALCHEMY_KEY")) {
  fail("Set SEPOLIA_RPC_URL in apps/api/.env to the Alchemy Ethereum Sepolia HTTPS endpoint.");
}
async function call(method, params = []) {
  try {
    const res = await fetch(rpc, { method: "POST", redirect: "error", signal: globalThis.AbortSignal.timeout(15000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    if (res.ok) return (await res.json()).result;
  } catch { /* Never print an RPC URL containing a secret. */ }
  fail("Alchemy request failed. Check network access and the Sepolia endpoint.");
}
if (await call("eth_chainId") !== "0xaa36a7") fail("Expected Ethereum Sepolia.");
update(api, { DATABASE_URL: db.href, DIRECT_URL: direct.href });
update(contracts, { SEPOLIA_RPC_URL: rpc.href });
const address = config.CONTRACT_ADDRESS;
if (!address) fail("Database URLs and RPC saved. Set CONTRACT_ADDRESS in apps/api/.env after deploying ProductRegistry and rerun setup:cloud.");
if (!/^0x[a-f0-9]{40}$/i.test(address) || !/^0x[0-9a-f]{2,}$/i.test(await call("eth_getCode", [address, "latest"]))) {
  fail("No deployed code found at CONTRACT_ADDRESS on Sepolia.");
}
update(api, { CHAIN_ID: "11155111", CONFIRMATIONS: "3" });
update(web, { NEXT_PUBLIC_CHAIN_ID: "11155111", NEXT_PUBLIC_CONTRACT_ADDRESS: address });
console.log("Sepolia configured. Run npm run db:migrate to check database access.");
