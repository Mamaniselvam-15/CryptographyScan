/**
 * Browser journey against the real frontend, API, PostgreSQL and a local Hardhat chain.
 * MetaMask itself cannot be automated here: a small test wallet shim forwards requests to
 * Hardhat's unlocked development accounts. It exists only inside this test.
 *
 * Needs: npm run build, an EMPTY-ABLE local database in E2E_DATABASE_URL, and Chromium
 * (npx playwright install chromium, or set CHROME_PATH).
 */
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import pg from "pg";
import { ContractFactory, JsonRpcProvider } from "ethers";

const root = fileURLToPath(new URL("..", import.meta.url));
const DB = process.env.E2E_DATABASE_URL;
if (!DB || !/@(localhost|127\.0\.0\.1)[:/]/.test(DB)) throw new Error("Set E2E_DATABASE_URL to a LOCAL throwaway database. Its contents are deleted.");
const RPC = "http://127.0.0.1:8545", WEB = "http://localhost:3000";
const shots = process.env.E2E_SHOTS ?? path.join(root, "test-results");
fs.mkdirSync(shots, { recursive: true });
const PASSWORD = "e2e-password-123456";
const children = [];
const start = (cmd, args, cwd, env = {}) => {
  const c = spawn(cmd, args, { cwd: path.join(root, cwd), env: { ...process.env, ...env }, stdio: "ignore", detached: process.platform !== "win32", shell: process.platform === "win32" });
  children.push(c);
};
const stop = () => children.forEach((c) => { try { if (process.platform === "win32") spawn("taskkill", ["/pid", String(c.pid), "/t", "/f"]); else process.kill(-c.pid); } catch { /* gone */ } });
async function up(url, init) {
  for (let i = 0; i < 120; i++) { try { const r = await fetch(url, init); if (r.status < 500) return; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 500)); }
  throw new Error(`${url} did not start`);
}

/** Minimal EIP-1193 test wallet. */
function shim({ rpc, account }) {
  let connected = false;
  const listeners = {};
  window.ethereum = {
    on: (e, f) => (listeners[e] ||= []).push(f),
    removeListener: (e, f) => { listeners[e] = (listeners[e] || []).filter((x) => x !== f); },
    async request({ method, params = [] }) {
      if (window.__rejectNext && /sign|sendTransaction/.test(method)) { window.__rejectNext = false; throw Object.assign(new Error("User rejected the request."), { code: 4001 }); }
      if (method === "eth_requestAccounts") { connected = true; return [account]; }
      if (method === "eth_accounts") return connected ? [account] : [];
      if (method === "wallet_switchEthereumChain") return null;
      if (method === "wallet_revokePermissions") { connected = false; return null; }
      const res = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      const json = await res.json();
      if (json.error) throw Object.assign(new Error(json.error.message), json.error);
      return json.result;
    },
  };
}

const problems = [];
const passed = [];
const step = async (name, fn) => {
  process.stdout.write(`- ${name} ... `);
  await fn().catch(async (e) => {
    // Save what each open page was showing, to make failures diagnosable.
    for (const [i, p] of (browser?.contexts().flatMap((c) => c.pages()) ?? []).entries()) {
      console.log(`\n[page ${i}] ${p.url()}\n${(await p.locator("main").innerText().catch(() => "")).slice(0, 300)}`);
      await p.screenshot({ path: path.join(shots, `failure-${i}.png`) }).catch(() => {});
    }
    throw e;
  });
  passed.push(name); console.log("ok");
};

let browser;
try {
  start("npx", ["hardhat", "node"], "packages/contracts");
  await up(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber"}' });
  const provider = new JsonRpcProvider(RPC);
  const [adminSigner, makerSigner] = await Promise.all([provider.getSigner(0), provider.getSigner(1)]);
  const artifact = JSON.parse(fs.readFileSync(path.join(root, "packages/contracts/artifacts/contracts/ProductRegistry.sol/ProductRegistry.json"), "utf8"));
  const contract = await (await new ContractFactory(artifact.abi, artifact.bytecode, adminSigner).deploy(await adminSigner.getAddress())).waitForDeployment();

  const client = new pg.Client({ connectionString: DB });
  await client.connect();
  const { rows } = await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename NOT LIKE '\\_prisma%'");
  await client.query(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(",")} CASCADE`);
  await client.end();

  const env = { NODE_ENV: "development", DATABASE_URL: DB, BETTER_AUTH_SECRET: "e2e-only-secret-0123456789abcdefghijklmn", BETTER_AUTH_URL: WEB, FRONTEND_URL: WEB, CHAIN_ID: "31337", LOCAL_RPC_URL: RPC, CONTRACT_ADDRESS: await contract.getAddress(), PORT: "4000" };
  start("node", ["dist/index.js"], "apps/api", env);
  start("npx", ["next", "start", "-p", "3000"], "apps/web");
  await up("http://localhost:4000/api/health");
  await up(WEB);
  execFileSync("npx", ["tsx", "scripts/create-admin.ts"], { cwd: path.join(root, "apps/api"), env: { ...process.env, ...env, ADMIN_EMAIL: "admin@e2e.local", ADMIN_NAME: "E2E Admin", ADMIN_PASSWORD: PASSWORD }, shell: process.platform === "win32", stdio: "ignore" });

  const launch = (args = []) => chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args });
  browser = await launch();
  async function session(account, viewport = { width: 1280, height: 900 }) {
    const ctx = await browser.newContext({ viewport, acceptDownloads: true });
    ctx.on("response", (r) => { if (r.url().includes("/api/") && r.status() >= 429) console.log(`\n[api ${r.status()}] ${r.url()}`); });
    if (account) await ctx.addInitScript(shim, { rpc: RPC, account });
    const page = await ctx.newPage();
    page.setDefaultTimeout(30_000);
    page.on("pageerror", (e) => problems.push(`${page.url()} ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) problems.push(`${page.url()} ${m.text()}`); });
    return page;
  }
  const maker = await session(await makerSigner.getAddress());
  const admin = await session(await adminSigner.getAddress());
  const guest = await session();
  const shot = (page, name, fullPage = false) => page.screenshot({ path: path.join(shots, `${name}.png`), fullPage });

  await step("manufacturer signs up, applies and verifies a wallet", async () => {
    await maker.goto(`${WEB}/register?as=manufacturer`);
    await maker.getByLabel("Full name").fill("Maker Person");
    await maker.getByLabel("Email").fill("maker@e2e.local");
    await maker.getByLabel("Password").fill(PASSWORD);
    await maker.getByRole("button", { name: "Create account" }).click();
    await maker.waitForURL("**/dashboard/profile");
    // A new account is a customer until it submits an application.
  });
  await step("company application and wallet signature", async () => {
    await maker.goto(`${WEB}/dashboard/profile`);
    if (!maker.url().endsWith("/dashboard/profile")) throw new Error(`redirected to ${maker.url()}`);
    await maker.getByLabel("Company name").fill("Acme Test Works");
    await maker.getByLabel("Registration number").fill("E2E-REG-1");
    await maker.getByLabel("Contact phone").fill("0000000000");
    await maker.getByLabel("Business address").fill("1 Test Road, Chennai");
    await maker.getByRole("button", { name: "Submit application" }).click();
    await maker.waitForURL("**/dashboard/wallet");
    await maker.evaluate(() => { window.__rejectNext = true; });
    await maker.getByRole("button", { name: "Sign ownership proof" }).click();
    await maker.getByText("You rejected the request in your wallet").waitFor();
    await maker.getByRole("button", { name: "Sign ownership proof" }).click();
    await maker.getByText("Wallet ownership verified").waitFor();
  });
  await step("admin approves and authorizes the wallet on chain", async () => {
    await admin.goto(`${WEB}/login`);
    await admin.getByLabel("Email").fill("admin@e2e.local");
    await admin.getByLabel("Password").fill(PASSWORD);
    await admin.getByRole("button", { name: "Log in" }).click();
    await admin.waitForURL("**/admin");
    await admin.goto(`${WEB}/admin/manufacturers`);
    await admin.getByRole("button", { name: "Approve" }).click();
    await admin.getByRole("button", { name: "Confirm" }).click();
    await admin.getByText("Status: approved").waitFor();
  });
  await step("manufacturer registers two units on chain", async () => {
    await maker.goto(`${WEB}/dashboard/register`);
    const fill = async (values) => { for (const [k, v] of Object.entries(values)) await maker.locator(`main [name="${k}"]`).fill(v); };
    await fill({ name: "Steel Bottle", brand: "Acme", category: "Kitchen", description: "750 ml steel bottle", modelNumber: "B750", sku: "AC-B750", price: "499" });
    await maker.getByRole("button", { name: "Continue" }).click();
    await fill({ batchNumber: "B-01", manufacturingDate: "2026-01-10", location: "Chennai", quantity: "2", serialNumber: "SB" });
    await maker.getByRole("button", { name: "Continue" }).click();
    await maker.getByRole("button", { name: "Generate identities" }).click();
    await maker.getByRole("button", { name: "Connect MetaMask and estimate" }).click();
    await maker.getByRole("button", { name: "Sign and register 2 units" }).waitFor();
    await maker.evaluate(() => { window.__rejectNext = true; });
    await maker.getByRole("button", { name: "Sign and register 2 units" }).click();
    await maker.getByText("Nothing was sent").waitFor();
    await maker.getByRole("button", { name: "Check again" }).click();
    await maker.getByRole("button", { name: "Sign and register 2 units" }).click();
    await maker.getByText("Registration confirmed").waitFor();
    await maker.locator("svg[data-barcode] rect").first().waitFor();
    await shot(maker, "registration", true);
  });

  const codes = await maker.locator("svg[data-barcode]").evaluateAll((els) => els.map((e) => e.getAttribute("data-barcode")));
  assert.equal(new Set(codes).size, 2);
  const png = path.join(shots, "label.png");
  await step("barcode downloads as PNG and SVG", async () => {
    const [a] = await Promise.all([maker.waitForEvent("download"), maker.getByRole("button", { name: "PNG" }).first().click()]);
    await a.saveAs(png);
    const [b] = await Promise.all([maker.waitForEvent("download"), maker.getByRole("button", { name: "SVG" }).first().click()]);
    assert.ok(b.suggestedFilename().endsWith(".svg"));
    assert.ok(fs.statSync(png).size > 500);
  });
  const result = (page, status) => page.locator(`[data-testid="result"][data-status="${status}"]`).waitFor();

  await step("guest uploads the barcode image and gets a verified result", async () => {
    await guest.goto(`${WEB}/verify?platform=AMAZON`);
    await guest.getByRole("tab", { name: "Upload Image" }).click();
    await guest.locator('input[type="file"]').setInputFiles(png);
    await result(guest, "VERIFIED");
    await shot(guest, "result-verified", true);
  });
  await step("live camera scan of the same label (simulated camera feed)", async () => {
    // Chromium plays a video file as its webcam. The frames are drawn from the downloaded label.
    const y4m = path.join(os.tmpdir(), `cs-camera-${process.pid}.y4m`);
    const frame = await guest.evaluate(async (data) => {
      const img = new window.Image(); img.src = `data:image/png;base64,${data}`; await img.decode();
      const c = document.createElement("canvas"); c.width = 640; c.height = 480;
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 640, 480);
      const w = 600, h = (img.height * w) / img.width; g.drawImage(img, (640 - w) / 2, (480 - h) / 2, w, h);
      const px = g.getImageData(0, 0, 640, 480).data;
      return Array.from({ length: 640 * 480 }, (_, i) => px[i * 4]);
    }, fs.readFileSync(png).toString("base64"));
    const one = Buffer.concat([Buffer.from("FRAME\n"), Buffer.from(frame), Buffer.alloc(320 * 240 * 2, 128)]);
    fs.writeFileSync(y4m, Buffer.concat([Buffer.from("YUV4MPEG2 W640 H480 F10:1 Ip A1:1 C420jpeg\n"), ...Array(10).fill(one)]));
    const cam = await launch(["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${y4m}`]);
    const page = await (await cam.newContext({ permissions: ["camera"] })).newPage();
    let calls = 0;
    page.on("request", (r) => { if (r.url().endsWith("/api/verify")) calls++; });
    await page.goto(`${WEB}/verify`);
    await page.getByRole("button", { name: "Start camera" }).click();
    await page.locator('[data-testid="result"]').waitFor().catch(async (e) => { await shot(page, "camera-failure", true); throw e; });
    assert.equal(await page.getByText(`Code: ${codes[0]}`).count(), 1);
    await page.waitForTimeout(1500);
    assert.equal(calls, 1, "camera callbacks must create one verification request");
    assert.equal(await page.locator("video").count(), 0, "camera must stop after a scan");
    await cam.close();
    fs.rmSync(y4m, { force: true });
  });
  const manual = async (page, code) => {
    await page.goto(`${WEB}/verify`);
    await page.getByRole("tab", { name: "Enter Product ID" }).click();
    await page.getByLabel("Product ID or barcode value").fill(code);
    await page.getByRole("button", { name: "Check product" }).click();
  };
  await step("repeated scans raise a duplicate alert", async () => {
    for (let i = 0; i < 3; i++) await manual(await session(), codes[0]);
    const p = await session();
    await manual(p, codes[0]);
    await result(p, "DUPLICATE").catch(async (e) => { await shot(p, "duplicate-failure", true); console.log(await p.locator("main").innerText()); throw e; });
    await shot(p, "result-duplicate", true);
  });
  await step("unknown code fails and a suspicious report is sent", async () => {
    await manual(guest, "CSNOTAREALCODE");
    await result(guest, "FAILED");
    await guest.getByRole("button", { name: "Report suspicious product" }).click();
    await guest.getByLabel("What looks wrong?").fill("Code printed on a plain sticker");
    await guest.getByRole("button", { name: "Send report" }).click();
    await guest.getByText("Report sent").waitFor();
  });
  await step("manufacturer revokes a unit and customers see it", async () => {
    await maker.goto(`${WEB}/dashboard/products`);
    await maker.getByRole("link", { name: "Open" }).click();
    await maker.getByRole("button", { name: "Revoke unit" }).nth(1).click();
    await maker.getByLabel("Internal reason").fill("Damaged during transit");
    await maker.getByRole("button", { name: "Confirm revocation" }).click();
    await maker.getByText("Unit revoked").waitFor();
    await manual(guest, codes[1]);
    await result(guest, "REVOKED");
  });
  await step("every dashboard page loads on refresh", async () => {
    for (const [page, base, slugs] of [[maker, "dashboard", ["", "register", "products", "barcodes", "scans", "alerts", "transactions", "analytics", "wallet", "profile", "settings"]], [admin, "admin", ["", "users", "manufacturers", "products", "blockchain", "scans", "alerts", "reports", "revoked", "analytics", "audit", "settings"]]]) {
      for (const slug of slugs) {
        await page.goto(`${WEB}/${base}/${slug}`);
        await page.locator("main h1").waitFor();
        await page.waitForLoadState("networkidle");
        assert.equal(await page.locator('main [role="alert"]').count(), 0, `error shown on /${base}/${slug}`);
      }
    }
    await maker.goto(`${WEB}/dashboard`); await maker.waitForLoadState("networkidle"); await maker.waitForTimeout(1200); await shot(maker, "dashboard", true);
  });
  await step("phone and tablet layouts have no horizontal scrolling", async () => {
    for (const width of [360, 768]) {
      await maker.setViewportSize({ width, height: 800 });
      await guest.setViewportSize({ width, height: 800 });
      for (const [page, urls] of [[guest, ["/", "/verify", "/platforms", "/how-it-works", "/manufacturers", "/about", "/login", "/register"]], [maker, ["/dashboard", "/dashboard/products", "/dashboard/register", "/dashboard/wallet", "/dashboard/scans"]]]) {
        for (const url of urls) {
          await page.goto(WEB + url);
          await page.waitForLoadState("networkidle");
          const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          assert.ok(extra <= 0, `${url} overflows by ${extra}px at ${width}px`);
        }
      }
    }
    await guest.setViewportSize({ width: 390, height: 844 });
    await guest.goto(WEB); await guest.waitForLoadState("networkidle"); await shot(guest, "home-mobile");
    await guest.setViewportSize({ width: 1280, height: 900 });
    await guest.goto(WEB); await guest.waitForLoadState("networkidle"); await shot(guest, "home-light");
    await guest.getByRole("button", { name: "Switch to dark mode" }).click(); await guest.waitForTimeout(300); await shot(guest, "home-dark");
  });
  await step("no console or hydration errors", async () => assert.deepEqual(problems, []));
  console.log(`\n${passed.length} browser steps passed.`);
} catch (e) {
  console.log("FAILED\n", e.message);
  if (problems.length) console.log("Console problems:", problems.slice(0, 8));
  process.exitCode = 1;
} finally {
  await browser?.close();
  stop();
}
