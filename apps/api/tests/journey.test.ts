/** End-to-end API tests against a real PostgreSQL database and a real local Hardhat chain. */
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { Contract, ContractFactory, HDNodeWallet, JsonRpcProvider, Mnemonic, NonceManager } from "ethers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registryAbi } from "@cs/shared";
import { registryBytecode } from "../../../packages/shared/abi/bytecode";

const RPC = "http://127.0.0.1:8555";
const ORIGIN = "http://localhost:3000";
const DB = process.env.TEST_DATABASE_URL ?? "postgresql://postgres@127.0.0.1:5433/cstest";
const contractsDir = fileURLToPath(new URL("../../../packages/contracts", import.meta.url));

let node: ChildProcess, provider: JsonRpcProvider, app: import("express").Express;
let prisma: typeof import("../src/db/prisma").prisma;
let setRpcUrl: (u: string) => void;
let adminW: NonceManager, makerW: NonceManager, makerAddr: string;
let registry: Contract;
type Agent = ReturnType<typeof request.agent>;
let admin: Agent, maker: Agent, rival: Agent, customer: Agent;
let manufacturerId = "", productId = "";
let units: { unitId: string; digest: string; productHash: string }[] = [];
let barcodes: Record<string, string> = {};

const post = (a: Agent, url: string, body: object = {}) => a.post(url).set("Origin", ORIGIN).send(body);
const patch = (a: Agent, url: string, body: object) => a.patch(url).set("Origin", ORIGIN).send(body);
const scan = (code: string, extra: object = {}, a: Agent = request.agent(app)) =>
  post(a, "/api/verify", { code, method: "MANUAL", sessionKey: randomUUID(), requestId: randomUUID(), ...extra });
const as = (w: NonceManager) => registry.connect(w) as Contract;
const productBody = (over: object = {}) => ({
  name: "Steel Bottle", brand: "Acme", category: "Kitchen", description: "750 ml bottle", modelNumber: "B750", sku: "AC-B750", price: 499, currency: "inr",
  batchNumber: "B-2026-01", manufacturingDate: "2026-01-10", expiryDate: "", location: "Chennai", quantity: 3, serialNumber: "SB", idempotencyKey: randomUUID(), ...over,
});

async function signup(email: string) {
  const a = request.agent(app);
  const r = await post(a, "/api/auth/sign-up/email", { email, name: email.split("@")[0], password: "correct-horse-battery", role: "ADMIN" });
  expect(r.status).toBe(200);
  return a;
}

beforeAll(async () => {
  if (!/@(localhost|127\.0\.0\.1)[:/]/.test(DB) && process.env.ALLOW_DB_WIPE !== "yes") throw new Error("These tests DELETE all data. Point TEST_DATABASE_URL at a local or throwaway database (ALLOW_DB_WIPE=yes).");
  node = spawn("npx", ["hardhat", "node", "--port", "8555"], { cwd: contractsDir, stdio: "ignore", shell: process.platform === "win32", detached: process.platform !== "win32" });
  provider = new JsonRpcProvider(RPC, 31337, { staticNetwork: true, cacheTimeout: -1 });
  for (let i = 0; ; i++) {
    try { await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber"}' })).json(); break; }
    catch { if (i > 120) throw new Error("Hardhat node did not start"); await new Promise((r) => setTimeout(r, 500)); }
  }
  // Hardhat's published development mnemonic: these accounts only exist on the local chain.
  const phrase = Mnemonic.fromPhrase("test test test test test test test test test test test junk");
  const wallet = (i: number) => HDNodeWallet.fromMnemonic(phrase, `m/44'/60'/0'/0/${i}`).connect(provider);
  adminW = new NonceManager(wallet(0));
  makerW = new NonceManager(wallet(1));
  makerAddr = wallet(1).address;
  const deployed = await (await new ContractFactory(registryAbi, registryBytecode, adminW).deploy(wallet(0).address)).waitForDeployment();
  registry = new Contract(await deployed.getAddress(), registryAbi, provider);

  Object.assign(process.env, {
    NODE_ENV: "test", DATABASE_URL: DB, BETTER_AUTH_SECRET: "test-only-secret-0123456789abcdefghij", BETTER_AUTH_URL: ORIGIN,
    FRONTEND_URL: ORIGIN, CHAIN_ID: "31337", LOCAL_RPC_URL: RPC, CONTRACT_ADDRESS: registry.target as string, CONFIRMATIONS: "1",
  });
  ({ app } = await import("../src/app"));
  ({ prisma } = await import("../src/db/prisma"));
  ({ setRpcUrl } = await import("../src/blockchain/registry"));
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename NOT LIKE '\_prisma%'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(",")} CASCADE`);
});

afterAll(async () => {
  await prisma?.$disconnect();
  if (!node?.pid) return;
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(node.pid), "/t", "/f"]);
  else process.kill(-node.pid);
});

describe("authentication and roles", () => {
  it("signs up, signs in with an HttpOnly cookie, and ignores a requested admin role", async () => {
    admin = await signup("admin@test.local");
    maker = await signup("maker@test.local");
    rival = await signup("rival@test.local");
    customer = await signup("customer@test.local");
    const roles = await prisma.user.findMany({ select: { role: true } });
    expect(roles.every((r) => r.role === "CUSTOMER")).toBe(true);
    await prisma.user.update({ where: { email: "admin@test.local" }, data: { role: "ADMIN" } });
    const login = await post(request.agent(app), "/api/auth/sign-in/email", { email: "maker@test.local", password: "correct-horse-battery" });
    expect(login.status).toBe(200);
    expect(String(login.headers["set-cookie"])).toMatch(/HttpOnly/i);
    const wrong = await post(request.agent(app), "/api/auth/sign-in/email", { email: "maker@test.local", password: "wrong-password-123" });
    expect(wrong.status).toBe(401);
  });
  it("enforces permissions and origin checks", async () => {
    expect((await request(app).get("/api/admin/users")).status).toBe(401);
    expect((await customer.get("/api/admin/users")).status).toBe(403);
    expect((await post(customer, "/api/products", productBody())).status).toBe(403);
    expect((await customer.post("/api/reports").set("Origin", "https://evil.example").send({ code: "x", reason: "y" })).status).toBe(403);
  });
});

describe("manufacturer approval and wallet ownership", () => {
  const profile = (n: string) => ({ companyName: `${n} Industries`, registrationNumber: `REG-${n}`, businessAddress: "1 Test Road", contactPhone: "0000000000" });
  it("accepts an application", async () => {
    const r = await post(maker, "/api/manufacturers/apply", profile("Acme"));
    expect(r.status).toBe(201);
    manufacturerId = r.body.data.id;
    expect((await post(rival, "/api/manufacturers/apply", profile("Rival"))).status).toBe(201);
    expect((await patch(admin, `/api/admin/manufacturers/${manufacturerId}`, { action: "approve" })).status).toBe(409); // no wallet yet
  });
  it("requires a signature from the claimed wallet and does not allow replay", async () => {
    const c1 = await post(maker, "/api/wallet/challenge", { address: makerAddr });
    const forged = await post(maker, "/api/wallet/verify", { signature: await adminW.signMessage(c1.body.data.message) });
    expect(forged.status).toBe(400);
    const c2 = await post(maker, "/api/wallet/challenge", { address: makerAddr });
    const signature = await makerW.signMessage(c2.body.data.message);
    expect((await post(maker, "/api/wallet/verify", { signature })).status).toBe(200);
    expect((await post(maker, "/api/wallet/verify", { signature })).status).toBe(400);
    expect((await post(rival, "/api/wallet/challenge", { address: makerAddr })).status).toBe(409);
  });
  it("stays pending until the contract authorizes the wallet", async () => {
    const first = await patch(admin, `/api/admin/manufacturers/${manufacturerId}`, { action: "approve" });
    expect(first.body.data.status).toBe("PENDING_AUTHORIZATION");
    expect((await post(maker, "/api/products", productBody())).status).toBe(403);
    const tx = await as(adminW).getFunction("authorizeManufacturer")(makerAddr);
    await tx.wait();
    const done = await patch(admin, `/api/admin/manufacturers/${manufacturerId}`, { action: "approve", txHash: tx.hash });
    expect(done.body.data.status).toBe("APPROVED");
  });
});

describe("product and blockchain registration", () => {
  it("creates distinct serialized units, idempotently even when requests race", async () => {
    const body = productBody();
    const [a, b] = await Promise.all([post(maker, "/api/products", body), post(maker, "/api/products", body)]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(a.body.data.id).toBe(b.body.data.id);
    productId = a.body.data.id;
    const show = await maker.get(`/api/products/${productId}`);
    expect(show.body.data.units).toHaveLength(3);
    expect(new Set(show.body.data.units.map((u: { barcode: string }) => u.barcode)).size).toBe(3);
    barcodes = Object.fromEntries(show.body.data.units.map((u: { unitId: string; barcode: string }) => [u.unitId, u.barcode]));
    expect((await post(maker, "/api/products", productBody())).status).toBe(409); // serials already used
  });
  it("hides another manufacturer's products and refuses edits to hashed fields", async () => {
    expect((await rival.get(`/api/products/${productId}`)).status).toBe(404);
    expect((await patch(maker, `/api/products/${productId}`, { name: "Changed" })).status).toBe(422);
    expect((await patch(maker, `/api/products/${productId}`, { price: 599 })).status).toBe(200);
  });
  it("reports an unregistered unit as not authenticated", async () => {
    const r = await scan(Object.values(barcodes)[0]!);
    expect(r.body.data.status).toBe("FAILED");
    expect(r.body.data.reason).toContain("never registered");
  });
  it("rejects a wrong sender and a reverted transaction", async () => {
    units = (await post(maker, `/api/products/${productId}/register`)).body.data.units;
    expect(units).toHaveLength(3);
    const unitIds = units.map((u) => u.unitId);
    // admin authorizes itself and sends the right data from the wrong wallet
    await (await as(adminW).getFunction("authorizeManufacturer")(await adminW.getAddress())).wait();
    const other = await as(adminW).getFunction("registerProduct")("0x" + "11".repeat(32), "0x" + "22".repeat(32));
    await other.wait();
    const r = await post(maker, `/api/products/${productId}/confirm`, { txHash: other.hash, unitIds });
    expect(r.body.data.status).toBe("FAILED");
    expect((await prisma.productUnit.count({ where: { productId, status: "DRAFT" } }))).toBe(3);
  });
  it("releases units when a submitted transaction never appears", async () => {
    const unitIds = units.map((u) => u.unitId);
    const hash = "0x" + "ab".repeat(32);
    expect((await post(maker, `/api/products/${productId}/confirm`, { txHash: hash, unitIds })).status).toBe(202);
    expect((await post(maker, `/api/products/${productId}/register`)).body.data.units).toHaveLength(0);
    await prisma.blockchainTransaction.update({ where: { hash }, data: { createdAt: new Date(Date.now() - 31 * 60_000) } });
    expect((await post(maker, `/api/products/${productId}/register`)).body.data.units).toHaveLength(3);
  });
  it("registers on chain and confirms from the receipt", async () => {
    await expect(as(new NonceManager(HDNodeWallet.createRandom().connect(provider))).getFunction("registerProducts").staticCall(units.map((u) => u.digest), units.map((u) => u.productHash))).rejects.toThrow();
    const tx = await as(makerW).getFunction("registerProducts")(units.map((u) => u.digest), units.map((u) => u.productHash));
    await tx.wait();
    const body = { txHash: tx.hash, unitIds: units.map((u) => u.unitId) };
    const r = await post(maker, `/api/products/${productId}/confirm`, body);
    expect(r.body.data.status).toBe("CONFIRMED");
    expect((await post(maker, `/api/products/${productId}/confirm`, body)).body.data.status).toBe("CONFIRMED"); // retry is safe
    await expect(as(makerW).getFunction("registerProducts").staticCall([units[0]!.digest], [units[0]!.productHash])).rejects.toThrow();
  });
});

describe("verification and duplicate detection", () => {
  it("verifies a registered barcode and counts a repeated callback once", async () => {
    const code = barcodes[units[0]!.unitId]!;
    const sessionKey = randomUUID();
    const first = await scan(code, { sessionKey, platform: "AMAZON" });
    expect(first.body.data.status).toBe("VERIFIED");
    expect(first.body.data.product.serialNumber).toBe("SB-0001");
    expect(first.body.data.chain.transactionHash).toMatch(/^0x/);
    expect(first.body.data.chain.explorerUrl).toBeNull(); // local chain must never link to Etherscan
    await Promise.all([scan(code, { sessionKey }), scan(code, { sessionKey })]);
    expect(await prisma.scanHistory.count({ where: { code, result: "VERIFIED" } })).toBe(1);
  });
  it("raises an alert for repeated scans from many sessions", async () => {
    const code = barcodes[units[0]!.unitId]!;
    await scan(code); await scan(code);
    const r = await scan(code);
    expect(r.body.data.status).toBe("DUPLICATE");
    expect(r.body.data.duplicate.scanCount).toBe(4);
    expect(r.body.data.duplicate.reasons.length).toBeGreaterThan(0);
    expect(await prisma.duplicateAlert.count()).toBe(1);
    const alerts = await admin.get("/api/admin/alerts?status=OPEN");
    expect((await patch(admin, `/api/admin/alerts/${alerts.body.data.items[0].id}`, { status: "DISMISSED" })).status).toBe(200);
  });
  it("handles many simultaneous scans of one code without errors", async () => {
    const code = barcodes[units[0]!.unitId]!;
    const results = await Promise.all(Array.from({ length: 25 }, () => scan(code)));
    expect(results.map((r) => r.status)).toEqual(Array(25).fill(200));
    expect(await prisma.duplicateAlert.count({ where: { status: "OPEN" } })).toBeLessThanOrEqual(1);
  });
  it("fails unknown codes and modified records", async () => {
    expect((await scan("CSNOTAREALCODE00")).body.data.reason).toContain("Unknown");
    const code = barcodes[units[1]!.unitId]!;
    const unit = await prisma.productUnit.findUniqueOrThrow({ where: { unitUid: units[1]!.unitId } });
    await prisma.productUnit.update({ where: { id: unit.id }, data: { serialNumber: "TAMPERED" } });
    const r = await scan(code);
    expect(r.body.data.status).toBe("FAILED");
    expect(r.body.data.reason).toContain("hash mismatch");
    expect(r.body.data.product).toBeUndefined();
    await prisma.productUnit.update({ where: { id: unit.id }, data: { serialNumber: unit.serialNumber } });
  });
  it("says unavailable, never counterfeit, when the RPC is down", async () => {
    setRpcUrl("http://127.0.0.1:1");
    const r = await scan(barcodes[units[1]!.unitId]!);
    expect(r.status).toBe(503);
    expect(r.body.data.status).toBe("UNAVAILABLE");
    setRpcUrl(RPC);
    expect((await scan(barcodes[units[1]!.unitId]!)).body.data.status).toBe("VERIFIED");
  });
});

describe("revocation, reports, analytics and persistence", () => {
  it("revokes only with a matching on-chain transaction", async () => {
    const unitId = units[2]!.unitId;
    const url = `/api/products/${productId}/revoke`;
    expect((await post(maker, url, { unitId, reason: "Damaged in transit" })).status).toBe(400);
    expect((await post(rival, url, { unitId, reason: "Damaged in transit" })).status).toBe(404);
    const tx = await as(makerW).getFunction("revokeProduct")(units[2]!.digest);
    await tx.wait();
    const r = await post(maker, url, { unitId, reason: "Damaged in transit", publicReason: "Quality recall", txHash: tx.hash });
    expect(r.body.data.status).toBe("CONFIRMED");
    const v = await scan(barcodes[unitId]!);
    expect(v.body.data.status).toBe("REVOKED");
    expect(v.body.data.revocation.reason).toBe("Quality recall");
  });
  it("accepts reports, scopes analytics and history, and exports CSV", async () => {
    expect((await post(request.agent(app), "/api/reports", { code: "abc", reason: "Looks fake" })).status).toBe(201);
    const mine = await maker.get("/api/analytics/overview");
    expect(mine.body.data).toMatchObject({ products: 1, confirmed: 2, revoked: 1 });
    expect((await rival.get("/api/analytics/overview")).body.data.scans).toBe(0);
    const charts = await admin.get("/api/analytics/scans?from=2020-01-01");
    expect(charts.body.data.daily.length).toBeGreaterThan(0);
    expect((await admin.get("/api/analytics/products")).body.data.monthly[0].value).toBe(1);
    await scan(barcodes[units[1]!.unitId]!, {}, customer);
    expect((await customer.get("/api/scans/history")).body.data.total).toBe(1);
    const file = await admin.get("/api/admin/audit-logs?format=csv");
    expect(file.headers["content-type"]).toContain("text/csv");
    expect(file.text).toContain("PRODUCT_REVOKED");
    for (const p of ["users", "manufacturers", "reports", "revocations", "settings"]) expect((await admin.get(`/api/admin/${p}`)).status, p).toBe(200);
    expect((await maker.get("/api/blockchain/transactions")).body.data.total).toBeGreaterThan(0);
    expect((await request(app).get("/api/blockchain/status")).body.data.contractDeployed).toBe(true);
    expect((await request(app).get("/api/health")).body.data.database).toBe("up");
  });
  it("keeps data after the database connection is closed and reopened", async () => {
    await prisma.$disconnect();
    expect(await prisma.productUnit.count()).toBe(3);
  });
});
